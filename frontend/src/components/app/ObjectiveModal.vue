<script setup lang="ts">
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
// Criar um objetivo novo (tipo + foco) ou configurar um que veio do
// onboarding sem plano. Quem decide se pode (limite, duplicado, foco
// obrigatório, foco existente no catálogo) é o backend
// (core/study/objectives.ts via POST /onboarding/objectives/validate).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useOnboardingStore, type ObjectivePalette, type StudyGoal } from '@/stores/onboarding'
import { useUiStore } from '@/stores/ui'
import { useAuthStore } from '@/stores/auth'
import PalettePicker from '@/components/app/PalettePicker.vue'
import { planRequest } from '@/composables/usePlanTopics'
import { api } from '@/lib/api'
import {
  PERSONAL_OBJECTIVE_FOCUS,
  PERSONAL_OBJECTIVE_LABEL,
  isPersonalGoal,
} from '@/lib/personalTopics'
import { onboardingCatalog } from '@/lib/onboardingCatalog'
import { GOAL_OPTIONS, PICKABLE_GOALS, isComingSoonGoal } from '@/lib/onboardingOptions'
import ContentTag from '@/components/widgets/ContentTag.vue'
import type { CatalogOption, SharedTopic, SubjectTopics, SubscriptionPlan } from '@/types/api'

const onboarding = useOnboardingStore()
const ui = useUiStore()
const auth = useAuthStore()

const PLAN_LABEL: Record<SubscriptionPlan, string> = { free: 'Gratuito', pro: 'Pro', apex: 'Apex' }
const router = useRouter()

// Tipos que podem se repetir com focos diferentes (espelha a regra do backend
// só pra marcar na tela o que já existe; a decisão continua lá).
const REPEATABLE: StudyGoal[] = ['tecnico', 'faculdade-pos', 'concurso', 'vestibular']

const GOAL_HINT: Record<StudyGoal, string> = {
  enem: 'Todas as áreas do ENEM',
  vestibular: 'Uma prova específica',
  concurso: 'Um concurso ou carreira',
  'faculdade-pos': 'Um curso superior ou pós',
  tecnico: 'Um curso técnico',
  reforco: 'Matérias da escola',
  livre: 'Seus próprios materiais e matérias',
}

const open = computed(() => ui.objectiveModal !== null)
const configuringId = computed(() =>
  ui.objectiveModal?.mode === 'configure' ? ui.objectiveModal.objectiveId : null,
)
const configuring = computed(
  () => onboarding.objectives.find((o) => o.id === configuringId.value) ?? null,
)

const step = ref<1 | 2>(1)
const goal = ref<StudyGoal | null>(null)
const focusId = ref<string | null>(null)
const query = ref('')
const enemAreas = ref<string[]>([])
const subjects = ref<string[]>([])
const options = ref<CatalogOption[]>([])
const enemCatalog = ref<SubjectTopics[]>([])
const loadingOptions = ref(false)
const optionsFailed = ref(false)
const saving = ref(false)
const error = ref('')
const palette = ref<ObjectivePalette>('sky')

// --- Limite do plano (vem do backend; ele também barra no salvar) ---------------
const limits = ref<Record<SubscriptionPlan, number> | null>(null)
const limit = computed(() => limits.value?.[auth.plan] ?? null)
const atLimit = computed(
  () => !configuring.value && limit.value !== null && onboarding.objectives.length >= limit.value,
)

async function loadLimits(): Promise<void> {
  if (limits.value) return
  try {
    limits.value = (await api.getObjectiveLimits()).limits
  } catch {
    limits.value = null
  }
}

function goToPlans(): void {
  ui.closeObjectiveModal()
  void router.push('/planos')
}

// Esc fecha de qualquer lugar (o foco nem sempre está dentro do modal).
function onEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape') ui.closeObjectiveModal()
}
watch(open, (value) => {
  if (value) window.addEventListener('keydown', onEscape)
  else window.removeEventListener('keydown', onEscape)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onEscape)
  if (overlapTimer) clearTimeout(overlapTimer)
})

watch(open, (value) => {
  if (!value) return
  void loadLimits()
  overlap.value = []
  error.value = ''
  query.value = ''
  focusId.value = null
  subjects.value = []
  enemAreas.value = []
  palette.value = configuring.value?.palette ?? 'sky'
  if (configuring.value) {
    goal.value = configuring.value.goal
    step.value = 2
    void loadOptions()
  } else {
    goal.value = null
    step.value = 1
  }
})

// --- Conteúdo em comum com os outros objetivos (prévia) --------------------------
// O backend monta a trilha do candidato e dos objetivos já configurados e
// cruza os assuntos (core/study/shared-topics.ts).
const overlap = ref<{ label: string; topics: SharedTopic[] }[]>([])
let overlapTimer: ReturnType<typeof setTimeout> | null = null

function candidateRequest() {
  if (!goal.value) return null
  return {
    id: 'candidate',
    goal: goal.value,
    focusId: focusId.value,
    subjects: focusKind.value === 'subjects' ? subjects.value : [],
    subjectTopics:
      focusKind.value === 'enem' ? Object.fromEntries(enemAreas.value.map((id) => [id, []])) : {},
  }
}

async function loadOverlap(): Promise<void> {
  const candidate = candidateRequest()
  const others = onboarding.objectives.filter((o) => o.configured && o.id !== configuringId.value)
  if (!candidate || !others.length || !canSubmit.value) {
    overlap.value = []
    return
  }
  try {
    const result = await api.getSharedTopics([
      candidate,
      ...others.map((o) => ({ id: o.id, ...planRequest(o, onboarding.excludedFor(o.id)) })),
    ])
    overlap.value = others
      .map((o) => ({
        label: onboarding.objectiveLabel(o),
        topics: result.shared.filter(
          (t) => t.objectiveIds.includes('candidate') && t.objectiveIds.includes(o.id),
        ),
      }))
      .filter((item) => item.topics.length)
  } catch {
    overlap.value = []
  }
}

watch([goal, focusId, enemAreas, subjects], () => {
  if (overlapTimer) clearTimeout(overlapTimer)
  overlapTimer = setTimeout(() => void loadOverlap(), 250)
})

function alreadyHas(id: StudyGoal): boolean {
  return (
    !REPEATABLE.includes(id) &&
    onboarding.objectives.some((o) => o.goal === id && o.id !== configuringId.value)
  )
}

function pickGoal(id: StudyGoal): void {
  if (alreadyHas(id) || isComingSoonGoal(id)) return
  goal.value = id
  focusId.value = null
  step.value = 2
  void loadOptions()
}

// --- Opções do passo 2 (vêm do catálogo do backend) ------------------------------
const focusKind = computed<'course' | 'list' | 'enem' | 'subjects' | 'none'>(() => {
  switch (goal.value) {
    case 'tecnico':
    case 'faculdade-pos':
      return 'course'
    case 'concurso':
    case 'vestibular':
      return 'list'
    case 'enem':
      return 'enem'
    default:
      return 'none'
  }
})

const focusTitle = computed(() => {
  switch (goal.value) {
    case 'tecnico':
      return 'Qual curso técnico?'
    case 'faculdade-pos':
      return 'Qual curso?'
    case 'concurso':
      return 'Qual concurso?'
    case 'vestibular':
      return 'Qual vestibular?'
    case 'enem':
      return 'Quais áreas do ENEM?'
    case 'livre':
    case 'reforco':
      return 'Seu conteúdo próprio'
    default:
      return 'Quais matérias?'
  }
})

async function loadOptions(): Promise<void> {
  loadingOptions.value = true
  optionsFailed.value = false
  try {
    if (goal.value === 'tecnico') options.value = await onboardingCatalog.courses('tecnico')
    else if (goal.value === 'faculdade-pos')
      options.value = await onboardingCatalog.courses('superior')
    else if (goal.value === 'concurso') options.value = await onboardingCatalog.concursoGrades()
    else if (goal.value === 'vestibular')
      options.value = await onboardingCatalog.examTargets('vestibular')
    else if (goal.value === 'enem') {
      enemCatalog.value = await onboardingCatalog.enemSubjects()
      enemAreas.value = enemCatalog.value.map((a) => a.id)
    } else options.value = []
  } catch {
    optionsFailed.value = true
  } finally {
    loadingOptions.value = false
  }
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

const filteredOptions = computed(() => {
  const term = normalize(query.value.trim())
  return term
    ? options.value.filter((o) => normalize(`${o.label} ${o.group ?? ''}`).includes(term))
    : options.value
})

// Opções já usadas em outros objetivos do mesmo tipo aparecem marcadas.
function taken(optionId: string): boolean {
  return onboarding.objectives.some(
    (o) => o.goal === goal.value && o.focusId === optionId && o.id !== configuringId.value,
  )
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

// Faculdade e vestibular aceitam "ainda não sei"; técnico e concurso não
// (o backend recusa — a gente só deixa o botão coerente com isso).
const optionalFocus = computed(() => goal.value === 'faculdade-pos' || goal.value === 'vestibular')

const canSubmit = computed(() => {
  if (!goal.value || saving.value) return false
  if (focusKind.value === 'enem') return enemAreas.value.length > 0
  if (focusKind.value === 'subjects') return subjects.value.length > 0
  if (focusKind.value === 'course' || focusKind.value === 'list')
    return Boolean(focusId.value) || optionalFocus.value
  return true
})

async function submit(): Promise<void> {
  if (!goal.value || !canSubmit.value) return
  saving.value = true
  error.value = ''
  // Aprender por conta própria e reforço escolar são o conteúdo próprio (BR-PERSONAL-009).
  const personal = isPersonalGoal(goal.value)
  const focus = personal ? PERSONAL_OBJECTIVE_FOCUS : focusId.value
  const existing = onboarding.objectives
    .filter((o) => o.id !== configuringId.value)
    .map((o) => ({ goal: o.goal, focusId: o.focusId }))
  try {
    const result = await api.validateObjective(existing, {
      goal: goal.value,
      focusId: focus,
    })
    if (!result.ok) {
      error.value = result.message
      return
    }
    const payload = {
      focusId: focus,
      focusLabel: personal
        ? PERSONAL_OBJECTIVE_LABEL
        : (options.value.find((o) => o.id === focusId.value)?.label ?? ''),
      subjects: focusKind.value === 'subjects' ? subjects.value : [],
      // ENEM: área marcada sem assunto específico = primeiro assunto de cada
      // disciplina da área (regra do backend).
      subjectTopics:
        focusKind.value === 'enem' ? Object.fromEntries(enemAreas.value.map((id) => [id, []])) : {},
      palette: palette.value,
    }
    if (configuring.value) {
      onboarding.configureObjective(configuring.value.id, payload)
      onboarding.setActiveObjective(configuring.value.id)
    } else {
      onboarding.addObjective({ goal: goal.value, ...payload })
    }
    ui.closeObjectiveModal()
    void router.push('/trilha')
  } catch {
    error.value = 'Não foi possível salvar agora. Tente de novo.'
  } finally {
    saving.value = false
  }
}

const goalInfo = computed(() => GOAL_OPTIONS.find((g) => g.id === goal.value))
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-150"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-[72] grid place-items-center bg-black/50 p-2 sm:p-4"
        @click.self="ui.closeObjectiveModal()"
      >
        <div
          class="flex h-[min(640px,calc(100dvh-1rem))] w-full max-w-2xl flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="objective-title"
        >
          <header class="flex items-center gap-3 border-b border-border px-5 py-4 sm:px-6">
            <button
              v-if="step === 2 && !configuring"
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Voltar"
              @click="step = 1"
            >
              <i class="bi bi-arrow-left" aria-hidden="true" />
            </button>
            <div class="min-w-0 flex-1">
              <p
                class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
              >
                {{ configuring ? 'Configurar objetivo' : `Novo objetivo · passo ${step} de 2` }}
              </p>
              <div class="flex min-w-0 items-center gap-2.5">
                <ModalTitleIcon icon="bi-flag-fill" tone="accent" />
                <h2 id="objective-title" class="truncate text-lg font-extrabold text-text">
                  {{ step === 1 ? 'O que você quer estudar?' : focusTitle }}
                </h2>
              </div>
            </div>
            <button
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Fechar"
              @click="ui.closeObjectiveModal()"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </header>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            <!-- Passo 1: tipo -->
            <div
              v-if="step === 1 && limit !== null"
              class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-4 py-3 text-sm"
              :class="atLimit ? 'border-accent/40 bg-accent/8' : 'border-border bg-bg'"
              role="status"
            >
              <i class="bi bi-layers text-accent" aria-hidden="true" />
              <span class="min-w-0 flex-1 text-text">
                <strong>{{ onboarding.objectives.length }} de {{ limit }}</strong> objetivos no
                plano {{ PLAN_LABEL[auth.plan] }}.
                <template v-if="atLimit">
                  Remova um objetivo pra liberar espaço ou conheça os planos com mais objetivos.
                </template>
              </span>
              <button
                v-if="atLimit || auth.plan === 'free'"
                type="button"
                class="cursor-pointer text-xs font-extrabold text-accent hover:underline"
                @click="goToPlans"
              >
                Ver planos →
              </button>
            </div>
            <ul
              v-if="step === 1"
              class="grid gap-3 sm:grid-cols-2"
              :class="{ 'pointer-events-none opacity-50': atLimit }"
              :aria-disabled="atLimit"
            >
              <li v-for="option in PICKABLE_GOALS" :key="option.id">
                <button
                  type="button"
                  class="flex w-full items-center gap-3 rounded-xl border p-4 text-left transition"
                  :class="
                    alreadyHas(option.id) || option.comingSoon
                      ? 'cursor-not-allowed border-border opacity-55'
                      : 'cursor-pointer border-border hover:border-accent/60 hover:bg-surface-2'
                  "
                  :disabled="alreadyHas(option.id) || option.comingSoon"
                  @click="pickGoal(option.id)"
                >
                  <span
                    class="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent/12 text-xl text-accent"
                    aria-hidden="true"
                  >
                    <i :class="['bi', option.icon]" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block text-sm font-extrabold text-text">{{ option.label }}</span>
                    <span class="block text-xs text-muted">
                      {{
                        option.comingSoon
                          ? 'Em breve'
                          : alreadyHas(option.id)
                            ? 'Você já tem esse objetivo'
                            : GOAL_HINT[option.id]
                      }}
                    </span>
                  </span>
                  <i
                    v-if="!alreadyHas(option.id) && !option.comingSoon"
                    class="bi bi-chevron-right text-muted"
                    aria-hidden="true"
                  />
                </button>
              </li>
            </ul>

            <!-- Passo 2: foco -->
            <div v-else class="space-y-4">
              <p class="flex items-center gap-2 text-sm text-muted">
                <i :class="['bi text-accent', goalInfo?.icon]" aria-hidden="true" />
                {{ goalInfo?.label }}
              </p>

              <div v-if="loadingOptions" class="space-y-2" aria-busy="true">
                <div v-for="n in 5" :key="n" class="h-12 animate-pulse rounded-xl bg-surface-2" />
              </div>
              <div
                v-else-if="optionsFailed"
                class="rounded-xl border border-border px-4 py-6 text-center text-sm text-muted"
              >
                Não conseguimos carregar as opções.
                <button
                  type="button"
                  class="ml-1 cursor-pointer font-bold text-accent"
                  @click="loadOptions"
                >
                  Tentar de novo
                </button>
              </div>

              <!-- Curso / concurso / vestibular: lista com busca -->
              <template v-else-if="focusKind === 'course' || focusKind === 'list'">
                <label class="relative block">
                  <span class="sr-only">Buscar</span>
                  <i
                    class="bi bi-search pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted"
                    aria-hidden="true"
                  />
                  <input
                    v-model="query"
                    type="search"
                    placeholder="Buscar…"
                    class="w-full rounded-xl border border-border bg-bg py-2.5 pr-3 pl-9 text-sm text-text outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
                  />
                </label>
                <ul class="grid gap-2 sm:grid-cols-2" role="radiogroup" :aria-label="focusTitle">
                  <li v-if="optionalFocus && !query">
                    <button
                      type="button"
                      role="radio"
                      :aria-checked="focusId === null"
                      class="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed px-3.5 py-3 text-left transition"
                      :class="
                        focusId === null
                          ? 'border-accent bg-accent/10'
                          : 'border-border hover:border-accent/50'
                      "
                      @click="focusId = null"
                    >
                      <i class="bi bi-question-circle text-muted" aria-hidden="true" />
                      <span class="text-sm font-bold text-text">Ainda não sei</span>
                    </button>
                  </li>
                  <li v-for="option in filteredOptions" :key="option.id">
                    <button
                      type="button"
                      role="radio"
                      :aria-checked="focusId === option.id"
                      :disabled="taken(option.id)"
                      class="flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition"
                      :class="[
                        taken(option.id) ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
                        focusId === option.id
                          ? 'border-accent bg-accent/10'
                          : 'border-border hover:border-accent/50',
                      ]"
                      @click="focusId = option.id"
                    >
                      <span class="min-w-0 flex-1">
                        <span
                          class="block truncate text-sm font-bold"
                          :class="focusId === option.id ? 'text-accent' : 'text-text'"
                          >{{ option.label }}</span
                        >
                        <span
                          v-if="option.group || taken(option.id)"
                          class="block truncate text-[length:calc(11px*var(--font-scale,1))] text-muted"
                        >
                          {{ taken(option.id) ? 'Você já tem esse objetivo' : option.group }}
                        </span>
                      </span>
                      <ContentTag v-if="option.partial" kind="partial" />
                      <i
                        v-if="focusId === option.id"
                        class="bi bi-check-circle-fill text-accent"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                </ul>
                <!-- No celular não há "passar o cursor": a explicação aparece ao escolher. -->
                <p
                  v-if="options.find((o) => o.id === focusId)?.partial"
                  class="rounded-xl border border-border bg-surface-2/50 px-3.5 py-3 text-sm text-text"
                  role="note"
                >
                  Esse concurso ainda está com conteúdo parcial: falta parte do programa. Achou um
                  bom material (edital, apostila, resumo)? Contribua enviando pelo Feedback, dentro
                  do app.
                </p>
                <p v-if="!filteredOptions.length" class="py-6 text-center text-sm text-muted">
                  Nada encontrado.
                </p>
              </template>

              <!-- ENEM: áreas -->
              <ul v-else-if="focusKind === 'enem'" class="grid gap-2 sm:grid-cols-2">
                <li v-for="area in enemCatalog" :key="area.id">
                  <label
                    class="flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition"
                    :class="
                      enemAreas.includes(area.id)
                        ? 'border-accent bg-accent/10'
                        : 'border-border hover:border-accent/50'
                    "
                  >
                    <input
                      type="checkbox"
                      class="h-4 w-4 accent-[var(--accent)]"
                      :checked="enemAreas.includes(area.id)"
                      @change="enemAreas = toggle(enemAreas, area.id)"
                    />
                    <span class="text-sm font-bold text-text">{{ area.label }}</span>
                  </label>
                </li>
              </ul>

              <!-- Reforço / livre: matérias -->
              <ul v-else-if="focusKind === 'subjects'" class="flex flex-wrap gap-2">
                <li v-for="subject in options" :key="subject.id">
                  <button
                    type="button"
                    :aria-pressed="subjects.includes(subject.id)"
                    class="cursor-pointer rounded-full border px-3.5 py-2 text-sm font-bold transition"
                    :class="
                      subjects.includes(subject.id)
                        ? 'border-accent bg-accent/12 text-accent'
                        : 'border-border text-muted hover:text-text'
                    "
                    @click="subjects = toggle(subjects, subject.id)"
                  >
                    {{ subject.label }}
                  </button>
                </li>
              </ul>
              <!-- Livre / reforço: conteúdo próprio, sem matérias (BR-PERSONAL-009) -->
              <p
                v-else-if="goal && isPersonalGoal(goal)"
                class="rounded-xl border border-border px-4 py-4 text-sm text-muted"
              >
                Esse objetivo reúne o conteúdo que você subir: PDFs, anotações e assuntos que você
                mesmo escolher. Depois de criar, envie seus materiais no Agent.
              </p>
              <!-- Conteúdo em comum com os outros objetivos -->
              <div
                v-for="item in overlap"
                :key="item.label"
                class="rounded-xl border border-accent/30 bg-accent/6 px-4 py-3"
              >
                <p class="flex items-start gap-2 text-sm text-text">
                  <i class="bi bi-link-45deg mt-0.5 text-accent" aria-hidden="true" />
                  <span>
                    <strong>{{ item.topics.length }} assuntos em comum</strong> com
                    {{ item.label }}. Você estuda uma vez e vale pros dois.
                  </span>
                </p>
                <p class="mt-1.5 pl-6 text-xs text-muted">
                  {{
                    item.topics
                      .slice(0, 4)
                      .map((t) => t.topic)
                      .join(' · ')
                  }}<template v-if="item.topics.length > 4">
                    · +{{ item.topics.length - 4 }}</template
                  >
                </p>
              </div>

              <div class="border-t border-border pt-4">
                <p class="mb-2.5 text-xs font-extrabold tracking-wide text-muted uppercase">
                  Tema desse objetivo
                </p>
                <PalettePicker v-model="palette" label="Tema desse objetivo" />
              </div>
            </div>
          </div>

          <footer
            v-if="step === 2"
            class="flex items-center justify-end gap-2 border-t border-border px-5 py-4 sm:px-6"
          >
            <p
              v-if="error"
              class="mr-auto flex items-center gap-1.5 text-sm text-danger"
              role="alert"
            >
              <i class="bi bi-exclamation-circle" aria-hidden="true" /> {{ error }}
            </p>
            <button
              type="button"
              class="cursor-pointer rounded-lg px-4 py-2.5 text-sm font-bold text-muted hover:text-text"
              @click="ui.closeObjectiveModal()"
            >
              Cancelar
            </button>
            <button
              type="button"
              class="primary-button compact"
              :disabled="!canSubmit"
              @click="submit"
            >
              {{ saving ? 'Salvando…' : configuring ? 'Salvar e montar trilha' : 'Criar objetivo' }}
            </button>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
