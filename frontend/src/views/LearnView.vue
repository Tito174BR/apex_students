<script setup lang="ts">
// Página de aprendizagem de um assunto (aberta pelos cards de "Continue de
// onde parou"). O roteiro da sessão e o cálculo do progresso vêm do backend
// (core/study/session-plan.ts e topic-progress.ts); o estado da sessão fica
// no store `learning` — que hoje persiste no localStorage.
import FlashcardSuggestions from '@/components/app/learning/FlashcardSuggestions.vue'
import { api, type StudyTimeStatus } from '@/lib/api'
import { formatStudyDuration, rechargeLabel } from '@/lib/studyTime'
import { PERSONAL_DISCIPLINE_ID } from '@/lib/personalTopics'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import StepContent from '@/components/app/learning/StepContent.vue'
import { stepIsReady } from '@/lib/stepReady'
import DiagnosticFlow from '@/components/app/learning/diagnostic/DiagnosticFlow.vue'
import FocusTimer from '@/components/app/learning/FocusTimer.vue'
import { progressScore, useLearningStore } from '@/stores/learning'
import { useTutorStore } from '@/stores/tutor'
import { useUiStore } from '@/stores/ui'
import LearnTools from '@/components/app/learning/LearnTools.vue'
import ReasoningCoach from '@/components/study/ReasoningCoach.vue'
import { BASE_METHOD } from '@/lib/teachingMethods'
import { getSubjectVisual } from '@/lib/subjectVisuals'
import type { Confidence, SessionStepKind, TopicProgress, TopicStatus } from '@/types/api'
import LoadError from '@/components/ui/LoadError.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'

const route = useRoute()
const router = useRouter()
const learning = useLearningStore()
const tutor = useTutorStore()

const topicId = computed(() => `${route.params.disciplineId}:${route.params.topicSlug}`)
const topic = computed(() => learning.topics[topicId.value] ?? null)
const session = computed(() => learning.sessions[topicId.value] ?? null)
const progress = computed(() => learning.progress[topicId.value] ?? null)

const visual = computed(() =>
  topic.value ? getSubjectVisual(topic.value.disciplineId, String(route.params.topicSlug)) : null,
)
const methodLabel = BASE_METHOD.label

const steps = computed(() => session.value?.plan.steps ?? [])

// Ao trocar de etapa, o miolo (que rola por dentro) volta pro topo.
const stepScroller = ref<HTMLElement | null>(null)
const ui = useUiStore()

// Tela cheia (F11) e modo foco: mais área para ler e agir. O foco lembra a escolha neste navegador.
const FOCUS_KEY = 'apex-learn-focus'
const canFullscreen = typeof document !== 'undefined' && document.fullscreenEnabled === true
const focusMode = ref(readFocus())

function readFocus(): boolean {
  try {
    return localStorage.getItem(FOCUS_KEY) === '1'
  } catch {
    return false
  }
}

function toggleFocus(): void {
  focusMode.value = !focusMode.value
  try {
    localStorage.setItem(FOCUS_KEY, focusMode.value ? '1' : '0')
  } catch {
    // sem armazenamento: vale só nesta visita
  }
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    // o navegador pode negar (iframe, política): o botão simplesmente não muda nada
  }
}

// Esc e F11 do navegador também saem da tela cheia: o estado segue o navegador.
function syncFullscreen(): void {
  ui.immersive = Boolean(document.fullscreenElement)
}
onMounted(() => document.addEventListener('fullscreenchange', syncFullscreen))
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreen)
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
  ui.immersive = false
})
const stepIndex = computed(() => session.value?.stepIndex ?? 0)
const currentStep = computed(() => steps.value[stepIndex.value] ?? null)
const stepReady = computed(() => {
  const step = currentStep.value
  const current = session.value
  return !step || !current || stepIsReady(step, current.notes, current.completedSteps)
})
// Encerrar a sessão só com todas as etapas concluídas: na última etapa, as que faltam bloqueiam o botão.
const score = computed(() =>
  session.value ? progressScore(session.value) : { total: 0, correct: 0, guessed: 0 },
)
const isLastStep = computed(() => stepIndex.value === steps.value.length - 1)
const pendingBeforeClosing = computed(() =>
  session.value ? learning.pendingSteps(topicId.value, currentStep.value?.id) : [],
)
const closingBlocked = computed(() => isLastStep.value && pendingBeforeClosing.value.length > 0)
const closeLocked = computed(() =>
  Boolean(session.value && learning.pendingSteps(topicId.value).length),
)
const isClosing = computed(() => session.value !== null && stepIndex.value >= steps.value.length)
const percent = computed(() =>
  steps.value.length
    ? Math.round((session.value!.completedSteps.length / steps.value.length) * 100)
    : 0,
)

const KIND_ICON: Record<SessionStepKind, string> = {
  RECALL: 'bi-lightning-charge',
  GUIDED_STUDY: 'bi-mortarboard',
  THEORY: 'bi-book',
  EXAMPLES: 'bi-lightbulb',
  BREAK: 'bi-cup-hot',
  QUESTIONS: 'bi-ui-checks',
  CORRECTION: 'bi-pencil-square',
  ERROR_LOG: 'bi-journal-x',
  SPACED_REVIEW: 'bi-arrow-repeat',
}

function minutes(min: number, max: number): string {
  return min === max ? `${min} min` : `${min}–${max} min`
}

function duration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`
}

// --- Carregamento ------------------------------------------------------------
const loading = ref(false)
const loadError = ref(false)

// Diagnóstico inicial: na primeira abertura do assunto ele vem antes da
// sessão (docs/pedagogia/diagnostico-inicial.md). A sessão só começa quando o
// fluxo termina (fez, declarou "nunca vi" ou pulou).
const diagnosing = ref(false)

// Assunto pessoal (BR-PERSONAL-007): título e progresso vêm do servidor, também num reload.
const personalLoading = ref(false)
async function loadPersonal(): Promise<void> {
  personalLoading.value = true
  try {
    learning.rememberPersonalTopics([await api.getPersonalTopic(String(route.params.topicSlug))])
  } catch {
    // Apagado ou de outra conta: sem o assunto na memória, a página mostra "não encontramos".
  } finally {
    personalLoading.value = false
  }
}

async function load(): Promise<void> {
  result.value = null
  // O estado de estudo vem da conta; a página espera ele chegar.
  if (learning.status !== 'ready') return
  if (route.params.disciplineId === PERSONAL_DISCIPLINE_ID) await loadPersonal()
  if (!topic.value) return
  // O pré-teste agora é a primeira etapa da sessão (estudo guiado, BR-STUDY-013): o questionário
  // gerado a partir do material do assunto substitui o diagnóstico que vinha antes da sessão.
  await beginSession()
}

async function beginSession(): Promise<void> {
  diagnosing.value = false
  loading.value = true
  loadError.value = false
  try {
    await learning.start(topicId.value)
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

watch(topicId, load)
watch(() => learning.status, load)
onMounted(load)
watch(
  () => session.value?.stepIndex,
  () => stepScroller.value?.scrollTo({ top: 0 }),
)

// "Refazer diagnóstico": enquanto não houver sessão concluída do assunto.
// Refazer descarta a sessão em andamento (ela foi montada com a entrada antiga).
const canRedoDiagnostic = computed(
  () =>
    !diagnosing.value &&
    !result.value &&
    learning.diagnosticFor(topicId.value) !== null &&
    !(progress.value?.sessions ?? 0),
)
const confirmingRedo = ref(false)

function redoDiagnostic(): void {
  if (!learning.resetDiagnostic(topicId.value)) return
  confirmingRedo.value = false
  diagnosing.value = true
}

// --- Cronômetro (só conta com a sessão ativa e a aba visível) ---------------
let ticks = 0
// Segundos já enviados ao servidor: o resto (menos de um pulso) sai ao deixar a tela, senão
// até 29 s de cada sessão ficavam de fora do tempo de estudo.
let sentTicks = 0
const clock = setInterval(() => {
  if (!session.value || isClosing.value || document.visibilityState !== 'visible') return
  if (paused.value || studyBlocked.value) return
  ticks += 1
  learning.tick(topicId.value, 1, ticks % 5 === 0)
  if (ticks - sentTicks >= HEARTBEAT_SECONDS) flushHeartbeat()
}, 1000)

// BR-STUDY-011: o servidor conta o tempo de estudo pelos pulsos; esgotado, a sessão pausa.
const HEARTBEAT_SECONDS = 30
const studyTime = ref<StudyTimeStatus | null>(null)
const studyBlocked = computed(() => studyTime.value?.blocked === true)
function flushHeartbeat(): void {
  const seconds = ticks - sentTicks
  if (seconds <= 0) return
  sentTicks = ticks
  void sendHeartbeat(seconds)
}
async function sendHeartbeat(seconds: number): Promise<void> {
  try {
    studyTime.value = await api.studyTimeHeartbeat(seconds)
    if (studyTime.value.blocked) learning.setPaused(topicId.value, true)
  } catch {
    // Sem rede o estudo segue; o servidor ainda recusa gerar conteúdo com o tempo esgotado.
  }
}
onMounted(async () => {
  try {
    studyTime.value = await api.getStudyTime()
  } catch {
    // idem
  }
})

// Edições nos campos da etapa mexem direto no estado do store; salva com um
// pequeno atraso pra não escrever no localStorage a cada tecla.
let saveTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => [
    session.value?.notes,
    session.value?.skeleton,
    session.value?.errors,
    session.value?.assists,
  ],
  () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => learning.persist(), 400)
  },
  { deep: true },
)

onBeforeUnmount(() => {
  clearInterval(clock)
  flushHeartbeat()
  if (saveTimer) clearTimeout(saveTimer)
  learning.persist()
})

const elapsed = computed(() => {
  const s = session.value?.elapsedSeconds ?? 0
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(sec).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
})

// --- Ações ---------------------------------------------------------------------
const paused = computed(() => session.value?.status === 'PAUSED')

function togglePause(): void {
  learning.setPaused(topicId.value, !paused.value)
}

function askTutor(): void {
  if (!topic.value) return
  // Deixa a pergunta começada pro estudante completar a dúvida.
  tutor.openWithDraft(
    `Estou estudando ${topic.value.topic} (${topic.value.discipline}) e tenho uma dúvida: `,
    { topicId: topic.value.id, topic: topic.value.topic, discipline: topic.value.discipline },
  )
}

const leaveOpen = ref(false)

function pauseAndLeave(): void {
  learning.setPaused(topicId.value, true)
  leaveOpen.value = false
  router.push('/dashboard')
}

function discard(): void {
  learning.abandon(topicId.value)
  leaveOpen.value = false
  router.push('/dashboard')
}

// --- Encerramento ----------------------------------------------------------------
const CONFIDENCE: { value: Confidence; label: string; icon: string }[] = [
  { value: 1, label: 'Perdido', icon: 'bi-emoji-dizzy' },
  { value: 2, label: 'Inseguro', icon: 'bi-emoji-neutral' },
  { value: 3, label: 'Seguro', icon: 'bi-emoji-smile' },
  { value: 4, label: 'Dominei', icon: 'bi-emoji-sunglasses' },
]
const confidence = ref<Confidence | null>(null)
const finishing = ref(false)
const finishError = ref(false)
const result = ref<TopicProgress | null>(null)
const resultMinutes = ref(0)

async function finish(): Promise<void> {
  if (!confidence.value || finishing.value) return
  finishing.value = true
  finishError.value = false
  resultMinutes.value = Math.max(1, Math.round((session.value?.elapsedSeconds ?? 0) / 60))
  try {
    result.value = await learning.finish(topicId.value, confidence.value)
    confidence.value = null
  } catch {
    finishError.value = true
  } finally {
    finishing.value = false
  }
}

const STATUS_COPY: Record<TopicStatus, { label: string; icon: string }> = {
  NOT_STARTED: { label: 'Não iniciado', icon: 'bi-circle' },
  LEARNING: { label: 'Aprendendo', icon: 'bi-flower1' },
  REVIEWING: { label: 'Em revisão', icon: 'bi-arrow-repeat' },
  MASTERED: { label: 'Dominado', icon: 'bi-trophy' },
}

function reviewLabel(iso: string | null): string {
  if (!iso) return '—'
  const days = Math.round((Date.parse(iso) - Date.now()) / 86_400_000)
  if (days <= 0) return 'hoje'
  if (days === 1) return 'amanhã'
  return `em ${days} dias (${new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })})`
}

// Próximo assunto do plano que ainda não foi estudado.
const nextTopicPath = computed(() => {
  const next = Object.values(learning.topics).find(
    (t) => t.id !== topicId.value && !learning.progress[t.id],
  )
  if (!next) return null
  const [disciplineId, slug] = next.id.split(':')
  return `/aprender/${disciplineId}/${slug}`
})
</script>

<template>
  <div v-if="learning.status === 'error'" class="mx-4 mt-10 max-w-lg sm:mx-auto">
    <LoadError
      message="Não foi possível carregar seus estudos agora."
      detail="Sua sessão e seu progresso ficam salvos na conta — assim que a conexão voltar, é só tentar de novo."
      @retry="learning.load()"
    />
  </div>
  <div
    v-else-if="learning.status !== 'ready' || (personalLoading && !topic)"
    class="mx-4 mt-10 flex max-w-3xl flex-col gap-4 sm:mx-auto"
    role="status"
    aria-busy="true"
  >
    <span class="sr-only">Carregando sessão de estudo…</span>
    <SkeletonBlock tone="surface" class="h-28 rounded-[18px]" />
    <SkeletonBlock tone="surface" class="h-72 rounded-[18px]" />
  </div>

  <!-- Assunto desconhecido (link antigo ou plano trocado) -->
  <div
    v-else-if="!topic"
    class="mx-4 mt-10 flex max-w-lg flex-col items-center gap-3 rounded-[18px] border border-border bg-surface px-8 py-12 text-center sm:mx-auto"
  >
    <i class="bi bi-signpost-2 text-3xl text-accent" aria-hidden="true" />
    <h1 class="text-xl font-extrabold text-text">Não encontramos esse assunto</h1>
    <p class="text-sm text-muted">
      Ele pode ter saído do seu plano. Escolha um assunto pelo painel.
    </p>
    <RouterLink to="/dashboard" class="primary-button compact mt-2">Voltar ao painel</RouterLink>
  </div>

  <!-- Desenho "I=": rotina fixa à esquerda (I); à direita, o card do assunto
       em cima e o conteúdo da etapa ocupando o resto, rolando por dentro (=).
       No celular vira uma coluna só, com a rotina como faixa no topo. -->
  <div
    v-else
    class="lg:grid lg:h-[calc(100dvh_-_var(--app-header-h,101px))] lg:overflow-hidden"
    :class="focusMode ? 'lg:grid-cols-1' : 'lg:grid-cols-[288px_minmax(0,1fr)]'"
  >
    <!-- I: rotina da sessão -->
    <aside
      v-if="!focusMode"
      data-app-sidebar
      class="scrollbar-theme border-b border-border bg-surface lg:overflow-y-auto lg:border-r lg:border-b-0"
      aria-label="Rotina da sessão"
    >
      <div class="px-4 py-4 lg:px-5 lg:py-6">
        <div class="flex items-baseline justify-between gap-2 lg:block">
          <p
            class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-[0.14em] text-accent uppercase"
          >
            Rotina
          </p>
          <p class="text-xs font-semibold text-muted lg:mt-1">
            {{ methodLabel }}
            <template v-if="session">
              · {{ duration(session.plan.minMinutes) }}–{{
                duration(session.plan.maxMinutes)
              }}</template
            >
          </p>
        </div>

        <!-- Etapas (vertical no desktop, faixa de ícones no celular) -->
        <ol
          v-if="session && !result"
          class="mt-3 flex gap-1 overflow-x-auto [scrollbar-width:none] lg:mt-5 lg:flex-col lg:overflow-visible [&::-webkit-scrollbar]:hidden"
          aria-label="Etapas da sessão"
        >
          <li v-for="(step, index) in steps" :key="step.id" class="shrink-0 lg:shrink">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left transition"
              :class="index === stepIndex ? 'bg-accent/10' : 'hover:bg-surface-2'"
              :aria-current="index === stepIndex ? 'step' : undefined"
              @click="learning.goToStep(topicId, index)"
            >
              <span
                class="grid h-8 w-8 shrink-0 place-items-center rounded-full border text-sm"
                :class="
                  session.completedSteps.includes(step.id)
                    ? 'border-accent bg-accent text-on-accent'
                    : index === stepIndex
                      ? 'border-accent text-accent'
                      : 'border-border text-muted'
                "
              >
                <i
                  :class="[
                    'bi',
                    session.completedSteps.includes(step.id) ? 'bi-check-lg' : KIND_ICON[step.kind],
                  ]"
                  aria-hidden="true"
                />
              </span>
              <span class="hidden min-w-0 lg:block">
                <span
                  class="block truncate text-[length:calc(13px*var(--font-scale,1))] font-bold"
                  :class="index === stepIndex ? 'text-text' : 'text-muted'"
                  >{{ step.title }}</span
                >
                <span class="block text-[length:calc(11px*var(--font-scale,1))] text-muted">{{
                  minutes(step.minMinutes, step.maxMinutes)
                }}</span>
              </span>
              <span class="sr-only lg:hidden">{{ step.title }}</span>
            </button>
          </li>
          <li class="shrink-0 lg:shrink">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left transition"
              :class="[
                isClosing ? 'bg-accent/10' : 'hover:bg-surface-2',
                closeLocked ? 'cursor-not-allowed opacity-60' : '',
              ]"
              :aria-disabled="closeLocked"
              :title="closeLocked ? 'Conclua todas as etapas para encerrar' : undefined"
              data-testid="goto-closing"
              @click="!closeLocked && learning.goToStep(topicId, steps.length)"
            >
              <span
                class="grid h-8 w-8 shrink-0 place-items-center rounded-full border text-sm"
                :class="isClosing ? 'border-accent text-accent' : 'border-border text-muted'"
              >
                <i class="bi bi-flag" aria-hidden="true" />
              </span>
              <span
                class="hidden text-[length:calc(13px*var(--font-scale,1))] font-bold lg:block"
                :class="isClosing ? 'text-text' : 'text-muted'"
                >Encerramento</span
              >
              <span class="sr-only lg:hidden">Encerramento</span>
            </button>
          </li>
        </ol>

        <!-- Antes da sessão existir (diagnóstico) ou depois dela -->
        <p
          v-else-if="diagnosing"
          class="mt-3 rounded-xl border border-dashed border-border px-3 py-3 text-xs text-muted lg:mt-5"
        >
          <i class="bi bi-compass text-accent" aria-hidden="true" /> A rotina é montada depois do
          diagnóstico — ou do jeito de sempre, se você pular.
        </p>
        <p
          v-else-if="result"
          class="mt-3 flex items-center gap-2 rounded-xl bg-accent/8 px-3 py-3 text-xs font-bold text-text lg:mt-5"
        >
          <i class="bi bi-check2-circle text-accent" aria-hidden="true" /> Rotina concluída
        </p>
        <div v-else-if="loading" class="mt-5 hidden space-y-2 lg:block" aria-hidden="true">
          <div v-for="n in 6" :key="n" class="h-10 animate-pulse rounded-xl bg-surface-2" />
        </div>
      </div>
    </aside>

    <!-- =: assunto em cima, conteúdo embaixo -->
    <div class="flex min-w-0 flex-col gap-4 p-4 sm:p-6 lg:min-h-0">
      <!-- Modo foco: sem o card do assunto, fica só esta barra com o essencial -->
      <div v-if="focusMode" class="flex shrink-0 items-center justify-end gap-2">
        <template v-if="session && !result">
          <span
            class="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-bg px-3 font-mono text-xs font-bold text-text tabular-nums"
            :class="{ 'opacity-60': paused }"
            role="timer"
            aria-label="Tempo de estudo"
          >
            <i class="bi bi-stopwatch text-accent" aria-hidden="true" /> {{ elapsed }}
          </span>
          <button
            v-if="!isClosing"
            type="button"
            class="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border bg-bg text-sm text-text transition hover:border-accent/50"
            :aria-label="paused ? 'Retomar sessão' : 'Pausar sessão'"
            @click="togglePause"
          >
            <i class="bi" :class="paused ? 'bi-play-fill' : 'bi-pause-fill'" aria-hidden="true" />
          </button>
        </template>
        <LearnTools
          :fullscreen="ui.immersive"
          :focus="focusMode"
          :can-fullscreen="canFullscreen"
          @toggle-fullscreen="toggleFullscreen"
          @toggle-focus="toggleFocus"
        />
      </div>

      <!-- Card do assunto: título, ícone, cronômetro e ações da sessão -->
      <header v-else class="shrink-0 rounded-[18px] border border-border bg-surface p-4 sm:p-5">
        <div class="flex flex-wrap items-center gap-4">
          <img
            loading="lazy"
            decoding="async"
            v-if="visual"
            :src="visual.imageUrl"
            alt=""
            class="h-14 w-14 shrink-0 rounded-xl object-cover sm:h-16 sm:w-16"
          />
          <div class="min-w-0 flex-1">
            <p
              class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-[0.14em] text-accent uppercase"
            >
              {{ topic.discipline }}
            </p>
            <h1
              class="text-xl font-extrabold tracking-[-0.03em] text-text sm:truncate sm:text-2xl"
              :title="topic.topic"
            >
              {{ topic.topic }}
            </h1>
            <div
              class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted"
            >
              <span v-if="progress"
                ><i
                  :class="[
                    'bi',
                    STATUS_COPY[progress.status].icon,
                    progress.status === 'MASTERED' ? 'text-pop-2' : '',
                  ]"
                  aria-hidden="true"
                />
                {{ STATUS_COPY[progress.status].label }} · {{ progress.sessions }}
                {{ progress.sessions === 1 ? 'sessão' : 'sessões' }}</span
              >
              <span v-else>Primeira vez neste assunto</span>
              <template v-if="canRedoDiagnostic">
                <button
                  v-if="!confirmingRedo"
                  type="button"
                  class="cursor-pointer font-bold text-accent hover:underline"
                  @click="confirmingRedo = true"
                >
                  <i class="bi bi-arrow-counterclockwise" aria-hidden="true" /> Refazer diagnóstico
                </button>
                <span v-else class="inline-flex flex-wrap items-center gap-2" role="alert">
                  <span class="text-text">Isso descarta a sessão em andamento.</span>
                  <button
                    type="button"
                    class="cursor-pointer font-bold text-accent hover:underline"
                    @click="redoDiagnostic"
                  >
                    Refazer
                  </button>
                  <button
                    type="button"
                    class="cursor-pointer font-bold text-muted hover:text-text"
                    @click="confirmingRedo = false"
                  >
                    Cancelar
                  </button>
                </span>
              </template>
            </div>
          </div>

          <!-- Cronômetro, pausar e encerrar no mesmo card do assunto -->
          <div
            v-if="session && !result"
            class="flex w-full items-center justify-end gap-2 sm:w-auto"
          >
            <FocusTimer v-if="!isClosing" />
            <LearnTools
              :fullscreen="ui.immersive"
              :focus="focusMode"
              :can-fullscreen="canFullscreen"
              @toggle-fullscreen="toggleFullscreen"
              @toggle-focus="toggleFocus"
            />
            <span
              class="inline-flex items-center gap-2 rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm font-bold text-text tabular-nums"
              :class="{ 'opacity-60': paused }"
              role="timer"
              aria-label="Tempo de estudo"
            >
              <i class="bi bi-stopwatch text-accent" aria-hidden="true" /> {{ elapsed }}
            </span>
            <button
              v-if="!isClosing"
              type="button"
              class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-bold text-text transition hover:border-accent/50"
              :aria-label="paused ? 'Retomar sessão' : 'Pausar sessão'"
              @click="togglePause"
            >
              <i class="bi" :class="paused ? 'bi-play-fill' : 'bi-pause-fill'" aria-hidden="true" />
              <span class="hidden xl:inline">{{ paused ? 'Retomar' : 'Pausar' }}</span>
            </button>
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-bold text-muted transition hover:border-danger/50 hover:text-danger"
              aria-label="Encerrar sessão"
              @click="leaveOpen = true"
            >
              <i class="bi bi-box-arrow-right" aria-hidden="true" />
              <span class="hidden xl:inline">Encerrar</span>
            </button>
          </div>
        </div>
        <div v-if="session && !result" class="mt-4 flex items-center gap-3">
          <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
            <div
              class="h-full rounded-full bg-gradient-to-r from-accent to-accent-2 transition-[width] duration-500"
              :style="{ width: `${percent}%` }"
            />
          </div>
          <span class="text-xs font-bold text-muted tabular-nums">{{ percent }}%</span>
        </div>
      </header>

      <!-- Conteúdo: ocupa o espaço principal e rola por dentro -->
      <div class="flex min-h-0 flex-1 flex-col">
        <!-- Diagnóstico inicial (primeira abertura do assunto) -->
        <div v-if="diagnosing" class="scrollbar-theme min-h-0 flex-1 lg:overflow-y-auto">
          <DiagnosticFlow :topic-id="topicId" :topic="topic.topic" @start="beginSession" />
        </div>

        <div
          v-else-if="loading"
          class="min-h-[60vh] flex-1 animate-pulse rounded-[18px] border border-border bg-surface"
          aria-busy="true"
        />

        <div
          v-else-if="loadError"
          class="flex flex-1 flex-col items-center justify-center gap-3 rounded-[18px] border border-border bg-surface px-8 py-12 text-center"
        >
          <i class="bi bi-cloud-slash text-3xl text-accent" aria-hidden="true" />
          <p class="text-sm font-bold text-text">Não conseguimos montar o roteiro da sessão.</p>
          <button type="button" class="primary-button compact" @click="load">Tentar de novo</button>
        </div>

        <!-- Resultado da sessão concluída -->
        <div v-else-if="result" class="scrollbar-theme min-h-0 flex-1 lg:overflow-y-auto">
          <section
            class="flex min-h-full flex-col items-center justify-center gap-5 rounded-[18px] border border-border bg-surface px-6 py-10 text-center sm:px-10"
          >
            <span
              class="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-accent to-accent-3 text-3xl text-on-accent shadow-lg shadow-accent/25"
              aria-hidden="true"
            >
              <i :class="['bi', STATUS_COPY[result.status].icon]" />
            </span>
            <div>
              <h2 class="text-2xl font-extrabold tracking-[-0.02em] text-text">
                Sessão concluída!
              </h2>
              <p class="mt-1 text-sm text-muted">
                {{ resultMinutes }} min de estudo em {{ topic.topic }}.
              </p>
            </div>
            <dl class="grid w-full max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
              <div class="border-l-2 border-accent/40 pl-3">
                <dt
                  class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
                >
                  Situação
                </dt>
                <dd class="mt-1 text-sm font-extrabold text-text">
                  {{ STATUS_COPY[result.status].label }}
                </dd>
              </div>
              <div class="border-l-2 border-accent/40 pl-3">
                <dt
                  class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
                >
                  Domínio
                </dt>
                <dd class="mt-1 flex items-center gap-2 text-sm font-extrabold text-text">
                  {{ Math.round(result.mastery * 100) }}%
                  <span class="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <span
                      class="block h-full rounded-full bg-accent"
                      :style="{ width: `${Math.round(result.mastery * 100)}%` }"
                    />
                  </span>
                </dd>
              </div>
              <div class="border-l-2 border-accent/40 pl-3">
                <dt
                  class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
                >
                  Próxima revisão (R{{ result.reviewStage }})
                </dt>
                <dd class="mt-1 text-sm font-extrabold text-text">
                  {{ reviewLabel(result.nextReviewAt) }}
                </dd>
              </div>
            </dl>
            <FlashcardSuggestions
              :topic-id="topic.id"
              :topic="topic.topic"
              :discipline="topic.discipline"
            />
            <div class="flex flex-wrap justify-center gap-3">
              <RouterLink v-if="nextTopicPath" :to="nextTopicPath" class="primary-button compact">
                Próximo assunto <i class="bi bi-arrow-right" />
              </RouterLink>
              <RouterLink to="/dashboard" class="secondary-button compact"
                >Voltar ao painel</RouterLink
              >
            </div>
          </section>
        </div>

        <!-- Etapa atual: rodapé fixo, cabeçalho e conteúdo rolando -->
        <section
          v-else-if="session && currentStep"
          class="relative flex min-h-0 flex-1 flex-col rounded-[18px] border border-border bg-surface"
          :aria-labelledby="`step-title-${currentStep.id}`"
        >
          <!-- O cabeçalho da etapa rola junto com o conteúdo: mais área para ler e agir -->
          <div ref="stepScroller" class="scrollbar-theme min-h-0 flex-1 lg:overflow-y-auto">
            <header class="flex items-start gap-4 border-b border-border p-5 sm:px-6">
              <span
                class="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent/12 text-xl text-accent"
                aria-hidden="true"
              >
                <i :class="['bi', KIND_ICON[currentStep.kind]]" />
              </span>
              <div class="min-w-0 flex-1">
                <p
                  class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
                >
                  Etapa {{ stepIndex + 1 }} de {{ steps.length }} ·
                  {{ minutes(currentStep.minMinutes, currentStep.maxMinutes) }}
                  <template v-if="currentStep.topic.id !== topicId">
                    · {{ currentStep.topic.discipline }}</template
                  >
                </p>
                <h2
                  :id="`step-title-${currentStep.id}`"
                  class="mt-1 text-lg font-extrabold tracking-[-0.01em] text-text"
                >
                  {{ currentStep.title }}
                </h2>
                <p class="mt-1 text-sm text-muted">{{ currentStep.description }}</p>
              </div>
              <button
                type="button"
                class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-bold text-text transition hover:border-accent/50 hover:text-accent"
                aria-label="Tirar dúvida com o tutor"
                @click="askTutor"
              >
                <i class="bi bi-chat-dots" aria-hidden="true" />
                <span class="hidden sm:inline">Tirar dúvida</span>
              </button>
            </header>
            <div class="p-5 sm:p-6">
              <StepContent :key="currentStep.id" :topic-id="topicId" :step="currentStep" />
            </div>
          </div>

          <footer
            class="flex shrink-0 items-center justify-between gap-3 border-t border-border p-4 sm:px-6"
          >
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-muted transition hover:bg-surface-2 hover:text-text disabled:invisible"
              :disabled="stepIndex === 0"
              @click="learning.goToStep(topicId, stepIndex - 1)"
            >
              <i class="bi bi-arrow-left" aria-hidden="true" /> Anterior
            </button>
            <p
              v-if="!stepReady"
              class="min-w-0 flex-1 text-center text-xs text-muted"
              role="status"
              data-testid="step-locked-hint"
            >
              Termine a aula e as 3 perguntas para liberar a etapa.
            </p>
            <p
              v-else-if="closingBlocked"
              class="min-w-0 flex-1 text-center text-xs text-muted"
              role="status"
              data-testid="closing-locked-hint"
            >
              Para encerrar, conclua antes:
              {{ pendingBeforeClosing.map((step) => step.title).join(', ') }}.
            </p>
            <button
              type="button"
              class="primary-button compact"
              :disabled="!stepReady || closingBlocked"
              data-testid="complete-step"
              @click="learning.completeStep(topicId)"
            >
              {{ stepIndex === steps.length - 1 ? 'Ir para o encerramento' : 'Concluir etapa' }}
              <i class="bi bi-arrow-right" aria-hidden="true" />
            </button>
          </footer>

          <!-- Pausada: cobre a etapa até retomar -->
          <div
            v-if="paused"
            class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-[18px] bg-surface/85 backdrop-blur-sm"
          >
            <i class="bi bi-pause-circle text-4xl text-accent" aria-hidden="true" />
            <p class="text-base font-extrabold text-text">Sessão pausada</p>
            <p class="text-sm text-muted">O cronômetro está parado. Volte quando quiser.</p>
            <button type="button" class="primary-button compact mt-1" @click="togglePause">
              <i class="bi bi-play-fill" aria-hidden="true" /> Retomar
            </button>
          </div>
        </section>

        <!-- Encerramento: autoavaliação e envio do resultado -->
        <div v-else-if="session" class="scrollbar-theme min-h-0 flex-1 lg:overflow-y-auto">
          <section class="min-h-full rounded-[18px] border border-border bg-surface p-5 sm:p-7">
            <h2 class="text-lg font-extrabold text-text">Encerramento</h2>
            <p class="mt-1 text-sm text-muted">
              Confira o resumo e diga como você se sente sobre {{ topic.topic }}. Isso define quando
              ele volta pra revisão.
            </p>
            <dl class="mt-5 grid grid-cols-3 gap-3">
              <div class="border-l-2 border-accent/40 pl-3">
                <dt
                  class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
                >
                  Tempo
                </dt>
                <dd class="mt-1 font-mono text-base font-extrabold text-text tabular-nums">
                  {{ elapsed }}
                </dd>
              </div>
              <div class="border-l-2 border-accent/40 pl-3">
                <dt
                  class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
                >
                  Acertos
                </dt>
                <dd class="mt-1 text-base font-extrabold text-text">
                  {{ score.correct }}/{{ score.total }}
                  <span
                    v-if="score.guessed"
                    class="block text-[length:calc(11px*var(--font-scale,1))] font-semibold text-muted"
                    >{{ score.guessed }} no chute</span
                  >
                </dd>
              </div>
              <div class="border-l-2 border-accent/40 pl-3">
                <dt
                  class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
                >
                  Etapas
                </dt>
                <dd class="mt-1 text-base font-extrabold text-text">
                  {{ session.completedSteps.length }}/{{ steps.length }}
                </dd>
              </div>
            </dl>

            <p class="mt-6 text-xs font-extrabold tracking-wide text-muted uppercase">
              Como você se sente sobre o assunto?
            </p>
            <div
              class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4"
              role="radiogroup"
              aria-label="Confiança"
            >
              <button
                v-for="option in CONFIDENCE"
                :key="option.value"
                type="button"
                role="radio"
                :aria-checked="confidence === option.value"
                class="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-3 py-4 text-sm font-bold transition"
                :class="
                  confidence === option.value
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-border text-muted hover:border-accent/40 hover:text-text'
                "
                @click="confidence = option.value"
              >
                <i :class="['bi text-2xl', option.icon]" aria-hidden="true" />
                {{ option.label }}
              </button>
            </div>

            <p
              v-if="finishError"
              class="mt-4 flex items-center gap-2 text-sm text-danger"
              role="alert"
            >
              <i class="bi bi-exclamation-circle" aria-hidden="true" /> Não conseguimos registrar a
              sessão. Tente de novo.
            </p>

            <div class="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                class="inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-muted transition hover:bg-surface-2 hover:text-text"
                @click="learning.goToStep(topicId, steps.length - 1)"
              >
                <i class="bi bi-arrow-left" aria-hidden="true" /> Voltar às etapas
              </button>
              <button
                type="button"
                class="primary-button compact"
                :disabled="!confidence || finishing"
                @click="finish"
              >
                {{ finishing ? 'Registrando…' : 'Concluir sessão' }}
                <i v-if="!finishing" class="bi bi-check2-circle" aria-hidden="true" />
              </button>
            </div>
            <!-- Coach de raciocínio: opcional, conta na cota de apoio ao estudo. -->
            <details
              class="mt-6 rounded-2xl border border-border bg-bg p-4"
              data-testid="learn-reasoning-coach"
            >
              <summary class="cursor-pointer text-sm font-extrabold text-text">
                Errou alguma questão? Descubra onde o raciocínio travou
              </summary>
              <ReasoningCoach class="mt-3" />
            </details>
          </section>
        </div>
      </div>
    </div>
  </div>

  <!-- Confirmação ao encerrar no meio da sessão -->
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-150"
      leave-to-class="opacity-0"
    >
      <div
        v-if="leaveOpen"
        class="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-4"
        @click.self="leaveOpen = false"
      >
        <div
          class="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-[18px] border border-border bg-surface p-6 shadow-2xl"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="leave-title"
        >
          <h2 id="leave-title" class="text-lg font-extrabold text-text">Encerrar a sessão?</h2>
          <p class="mt-1.5 text-sm text-muted">
            Se pausar, tudo o que você escreveu fica salvo e o card mostra de onde continuar.
          </p>
          <div class="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
            <button type="button" class="primary-button compact" @click="pauseAndLeave">
              Pausar e sair
            </button>
            <button
              type="button"
              class="inline-flex cursor-pointer items-center justify-center rounded-lg border border-border px-4 py-2.5 text-sm font-bold text-danger transition hover:bg-danger/10"
              @click="discard"
            >
              Descartar sessão
            </button>
            <button
              type="button"
              class="inline-flex cursor-pointer items-center justify-center rounded-lg px-4 py-2.5 text-sm font-bold text-muted transition hover:text-text sm:mr-auto"
              @click="leaveOpen = false"
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>

  <!-- BR-STUDY-011: tempo de estudo seguido esgotado -->
  <div
    v-if="studyBlocked && studyTime"
    class="fixed inset-0 z-[110] grid place-items-center bg-black/60 px-4"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="study-time-title"
    data-testid="study-time-blocked"
  >
    <div
      class="w-full max-w-sm rounded-3xl border border-border bg-surface p-6 text-center shadow-2xl"
    >
      <span
        class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-accent/12 text-2xl text-accent"
        aria-hidden="true"
        ><i class="bi bi-battery-charging"
      /></span>
      <h2 id="study-time-title" class="mt-3 text-lg font-extrabold text-text">
        Hora de recarregar
      </h2>
      <p class="mt-1 text-sm text-muted">
        Você estudou {{ formatStudyDuration(studyTime.usedSeconds) }} seguidas, o máximo do seu
        plano. Descansar ajuda a fixar o conteúdo: o tempo recarrega
        {{ rechargeLabel(studyTime) || 'em 3 horas' }}. Sua sessão fica salva.
      </p>
      <div class="mt-5 flex flex-wrap justify-center gap-2">
        <RouterLink to="/dashboard" class="secondary-button compact">Voltar ao painel</RouterLink>
        <RouterLink to="/planos" class="primary-button compact">Estudar mais com o Pro</RouterLink>
      </div>
    </div>
  </div>
</template>
