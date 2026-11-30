<script setup lang="ts">
// Trilha do objetivo: assuntos do plano em unidades por disciplina. A ordem,
// o agrupamento e o estado de cada assunto vêm do backend
// (core/study/learning-path.ts); aqui é só o desenho do caminho.
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import GoalNotConfigured from '@/components/app/GoalNotConfigured.vue'
import TrailGoalSelect from '@/components/app/TrailGoalSelect.vue'
import TopicChoiceModal from '@/components/app/TopicChoiceModal.vue'
import PersonalTopics from '@/components/app/PersonalTopics.vue'
import { PERSONAL_OBJECTIVE_FOCUS, isPersonalGoal } from '@/lib/personalTopics'
import ContentTag from '@/components/widgets/ContentTag.vue'
import { useUiStore } from '@/stores/ui'
import { bonusAfter } from '@/lib/trailBonus'
import { startPersonalObjective } from '@/composables/useStartPersonalObjective'
import { requestPlanTopics } from '@/composables/usePlanTopics'
import { useOnboardingStore } from '@/stores/onboarding'
import { useLearningStore } from '@/stores/learning'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import LoadError from '@/components/ui/LoadError.vue'
import { useAuthStore } from '@/stores/auth'
import { api } from '@/lib/api'
import { getSubjectVisual } from '@/lib/subjectVisuals'
import { relativeTime } from '@/lib/relativeTime'
import type { LearningPath, PathNode, PathNodeState } from '@/types/api'

const onboarding = useOnboardingStore()
const auth = useAuthStore()
const learning = useLearningStore()

// Cada objetivo tem a própria trilha; a página segue o objetivo ativo.
const objective = computed(() => onboarding.currentObjective)
const hasPlan = computed(() => onboarding.objectives.length > 0)
const ui = useUiStore()
const isConfigured = computed(() => Boolean(objective.value?.configured))
// Objetivo de conteúdo personalizado: sem currículo, a trilha é a lista dos conteúdos importados.
const hasPersonalObjective = computed(() =>
  onboarding.objectives.some((o) => o.focusId === PERSONAL_OBJECTIVE_FOCUS),
)
// O atalho é de quem escolheu "aprender por conta própria" ou "reforço escolar" no cadastro.
const wantsPersonal = computed(() => onboarding.answers.goals.some(isPersonalGoal))
async function startPersonal(): Promise<void> {
  const started = await startPersonalObjective()
  if (!started.ok) ui.toast(started.message)
}
const isPersonal = computed(() => objective.value?.focusId === PERSONAL_OBJECTIVE_FOCUS)
const objectiveLabel = computed(() => onboarding.objectiveLabel(objective.value))

const path = ref<LearningPath | null>(null)
const choosingTopics = ref(false)
const objectiveUuid = computed(() =>
  objective.value && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(objective.value.id)
    ? objective.value.id
    : undefined,
)

function topicsSaved(): void {
  choosingTopics.value = false
  void load()
}

const loading = ref(true)
const failed = ref(false)
// Assuntos "possíveis" do programa (BR-CONTENT-012): aposta, não confirmada no edital.
const possibleIds = ref(new Set<string>())

// Trilha = programa do objetivo só com os assuntos que o aluno escolheu
// (BR-STUDY-012), montado pelo backend.
async function load(): Promise<void> {
  const current = objective.value
  if (!current?.configured || isPersonal.value || learning.status !== 'ready') {
    loading.value = false
    return
  }
  loading.value = true
  failed.value = false
  try {
    const plan = await requestPlanTopics(current, onboarding.excludedFor(current.id))
    const topics = plan.items
    possibleIds.value = new Set(topics.filter((topic) => topic.possible).map((topic) => topic.id))
    // Registra todos os assuntos da trilha pra sessão de estudo achá-los.
    learning.rememberTopics(topics, current.id)
    const persistedPath = await api.getMyLearningPath({
      now: new Date().toISOString(),
      ...(plan.items.length && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(current.id)
        ? { objectiveId: current.id }
        : {}),
    })
    const frontendId = new Map(topics.map((topic) => [topic.id.split(':').slice(-1)[0], topic.id]))
    path.value = {
      ...persistedPath,
      nextTopicId: persistedPath.nextTopicId
        ? (frontendId.get(persistedPath.nextTopicId) ?? null)
        : null,
      units: persistedPath.units.map((unit) => ({
        ...unit,
        nodes: unit.nodes.map((node) => ({
          ...node,
          topicId: frontendId.get(node.topicId) ?? node.topicId,
        })),
      })),
    }
    sharedWith.value = {}
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

// --- Conteúdo em comum com os outros objetivos ----------------------------------
// topicId → nomes dos OUTROS objetivos que também têm o assunto. O cruzamento
// é do backend (core/study/shared-topics.ts); o progresso já é por assunto,
// então o que for estudado aqui aparece estudado lá também.
const sharedWith = ref<Record<string, string[]>>({})

const sharedCount = computed(() => Object.keys(sharedWith.value).length)
const sharedObjectiveNames = computed(() => [...new Set(Object.values(sharedWith.value).flat())])

onMounted(load)
watch(
  () => [objective.value?.id, objective.value?.configured, onboarding.planReady, learning.status],
  () => void load(),
)

const percent = computed(() =>
  path.value?.total ? Math.round((path.value.studied / path.value.total) * 100) : 0,
)

const STATE: Record<PathNodeState, { label: string; icon: string }> = {
  MASTERED: { label: 'Dominado', icon: 'bi-trophy-fill' },
  STUDIED: { label: 'Estudado', icon: 'bi-check-lg' },
  REVIEW_DUE: { label: 'Revisão pendente', icon: 'bi-arrow-repeat' },
  IN_PROGRESS: { label: 'Em andamento', icon: 'bi-play-fill' },
  NEXT: { label: 'Próximo', icon: 'bi-star-fill' },
  UPCOMING: { label: 'Na fila', icon: 'bi-circle' },
}

const NODE_CLASS: Record<PathNodeState, string> = {
  // Dominado cheio na cor de destaque do tema; revisão pendente só contornada nela.
  MASTERED: 'bg-pop text-on-pop shadow-lg shadow-pop/40 border-transparent',
  STUDIED: 'bg-accent text-on-accent border-transparent shadow-md shadow-accent/20',
  REVIEW_DUE: 'bg-surface text-pop-2 border-pop ring-4 ring-pop/20',
  IN_PROGRESS: 'bg-surface text-accent border-accent ring-4 ring-accent/20',
  NEXT: 'bg-surface text-accent border-accent ring-8 ring-pop/25',
  UPCOMING: 'bg-surface-2 text-muted border-border',
}

// Caminho em zigue-zague (deslocamento horizontal em px, repetido).
const ZIGZAG = [0, 56, 84, 56, 0, -56, -84, -56]

// O zigue-zague continua de uma unidade pra outra (índice global do nó).
const unitStart = computed(() => {
  const starts: number[] = []
  let count = 0
  for (const unit of path.value?.units ?? []) {
    starts.push(count)
    count += unit.nodes.length
  }
  return starts
})

function offset(unitIndex: number, index: number): string {
  const global = (unitStart.value[unitIndex] ?? 0) + index
  return `${ZIGZAG[global % ZIGZAG.length]}px`
}

function pathOf(topicId: string): string {
  const [disciplineId, slug] = topicId.split(':')
  return `/aprender/${disciplineId}/${slug}`
}

function detail(node: PathNode): string {
  if (node.state === 'REVIEW_DUE' && node.nextReviewAt)
    return `R${node.reviewStage} · venceu ${relativeTime(node.nextReviewAt)}`
  if (node.state === 'UPCOMING' || node.state === 'NEXT') return STATE[node.state].label
  if (node.state === 'IN_PROGRESS') return 'Sessão em andamento'
  return `${Math.round(node.mastery * 100)}% de domínio · ${Math.round(node.predictedAccuracy * 100)}% de acerto previsto`
}

const nextTopic = computed(() =>
  path.value?.nextTopicId ? learning.topics[path.value.nextTopicId] : null,
)
const nextAction = computed(() => {
  const id = path.value?.nextTopicId
  if (!id) return 'Trilha concluída'
  const state = path.value!.units.flatMap((u) => u.nodes).find((n) => n.topicId === id)?.state
  return state === 'REVIEW_DUE'
    ? 'Revisar agora'
    : state === 'IN_PROGRESS'
      ? 'Continuar'
      : 'Começar'
})

// Anel de progresso (r = 42).
const CIRCUMFERENCE = 2 * Math.PI * 42
</script>

<template>
  <LoadError
    v-if="onboarding.planError"
    message="Não foi possível carregar seu plano de estudos agora."
    :retrying="onboarding.planSyncing"
    @retry="auth.user && onboarding.syncWithAccount(auth.user.id)"
  />
  <LoadError
    v-else-if="learning.status === 'error'"
    message="Não foi possível carregar seu progresso de estudo."
    @retry="learning.load()"
  />
  <div
    v-else-if="!onboarding.planReady || learning.status !== 'ready'"
    class="space-y-4"
    role="status"
    aria-busy="true"
  >
    <span class="sr-only">Carregando trilha…</span>
    <SkeletonBlock class="h-6 w-56" />
    <SkeletonBlock v-for="n in 3" :key="n" tone="surface" class="h-32" />
  </div>

  <div v-else-if="!hasPlan" class="text-sm text-muted">
    Configure seu objetivo pra ver a trilha.
    <button type="button" class="font-bold text-accent" @click="ui.openNewObjective()">
      Começar
    </button>
  </div>

  <div v-else-if="isPersonal" class="mx-auto max-w-4xl" data-testid="personal-trail">
    <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Trilha</h1>
        <p class="mt-1 text-sm text-muted">
          {{ objectiveLabel }} · tudo o que você importou ou criou para estudar.
        </p>
      </div>
      <TrailGoalSelect class="w-full sm:w-auto" />
    </header>
    <PersonalTopics />
  </div>

  <div v-else class="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
    <div class="min-w-0">
      <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Trilha</h1>
          <p class="mt-1 text-sm text-muted">
            {{ objectiveLabel }} · os assuntos que você escolheu, unidade por unidade.
          </p>
        </div>
        <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <button
            v-if="isConfigured"
            type="button"
            class="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-bold text-text transition hover:bg-surface-2"
            data-testid="choose-topics"
            @click="choosingTopics = true"
          >
            <i class="bi bi-ui-checks" aria-hidden="true" />
            Escolher assuntos
          </button>
          <button
            v-if="wantsPersonal && !hasPersonalObjective"
            type="button"
            class="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-bold text-text transition hover:bg-surface-2"
            data-testid="start-personal-objective"
            @click="startPersonal"
          >
            <i class="bi bi-file-earmark-arrow-up" aria-hidden="true" />
            Estudar conteúdo próprio
          </button>
          <TrailGoalSelect class="w-full sm:w-auto" />
        </div>
      </header>
      <TopicChoiceModal
        :open="choosingTopics"
        :objective-id="objectiveUuid"
        @close="choosingTopics = false"
        @saved="topicsSaved"
      />

      <GoalNotConfigured
        v-if="!isConfigured && objective"
        :objective-id="objective.id"
        :goal-label="objectiveLabel"
      />

      <div v-else-if="loading" class="space-y-6" aria-busy="true">
        <div
          v-for="n in 2"
          :key="n"
          class="h-72 animate-pulse rounded-[18px] border border-border bg-surface"
        />
      </div>

      <LoadError
        v-else-if="failed || !path"
        message="Não foi possível montar a sua trilha agora."
        @retry="load"
      />

      <template v-else>
        <div
          v-if="sharedCount"
          class="mb-6 flex items-start gap-3 rounded-[18px] border border-accent/30 bg-accent/6 px-5 py-4"
          role="note"
        >
          <span
            class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/15 text-lg text-accent"
            aria-hidden="true"
          >
            <i class="bi bi-link-45deg" />
          </span>
          <p class="text-sm text-text">
            <strong
              >{{ sharedCount }} {{ sharedCount === 1 ? 'assunto' : 'assuntos' }} desta
              trilha</strong
            >
            também {{ sharedCount === 1 ? 'está' : 'estão' }} em
            {{ sharedObjectiveNames.join(' e ') }}.
            <span class="text-muted">
              Você estuda uma vez e o progresso vale nos dois — eles aparecem marcados com
              <i class="bi bi-link-45deg text-accent" aria-label="ícone de corrente" />.
            </span>
          </p>
        </div>
        <ol class="flex flex-col gap-10">
          <li v-for="(unit, unitIndex) in path.units" :key="unit.disciplineId">
            <section :aria-labelledby="`unit-${unit.disciplineId}`">
              <!-- Faixa da unidade com a foto da disciplina -->
              <header
                class="relative overflow-hidden rounded-[18px] border border-border bg-surface"
              >
                <img
                  loading="lazy"
                  decoding="async"
                  :src="getSubjectVisual(unit.disciplineId).imageUrl"
                  alt=""
                  class="absolute inset-0 h-full w-full object-cover opacity-25"
                />
                <div
                  class="absolute inset-0 bg-gradient-to-r from-surface via-surface/90 to-surface/40"
                />
                <div class="relative flex items-center gap-4 px-5 py-4 sm:px-6">
                  <div class="min-w-0 flex-1">
                    <p
                      class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-[0.14em] text-accent uppercase"
                    >
                      Unidade {{ unitIndex + 1 }}
                    </p>
                    <h2
                      :id="`unit-${unit.disciplineId}`"
                      class="mt-0.5 truncate text-lg font-extrabold text-text"
                    >
                      {{ unit.discipline }}
                    </h2>
                  </div>
                  <div class="text-right">
                    <p class="text-sm font-extrabold text-text tabular-nums">
                      {{ unit.studied }}/{{ unit.nodes.length }}
                    </p>
                    <p class="text-[length:calc(11px*var(--font-scale,1))] text-muted">assuntos</p>
                  </div>
                </div>
                <div class="relative h-1 bg-surface-2">
                  <div
                    class="h-full bg-gradient-to-r from-accent to-grow transition-[width] duration-500"
                    :style="{ width: `${(unit.studied / unit.nodes.length) * 100}%` }"
                  />
                </div>
              </header>

              <!-- Caminho -->
              <ol class="mt-8 flex flex-col items-center gap-7">
                <template v-for="(node, index) in unit.nodes" :key="node.topicId">
                  <li
                    class="flex flex-col items-center transition-transform"
                    :style="{ '--zig': offset(unitIndex, index) }"
                  >
                    <div class="flex flex-col items-center sm:translate-x-[var(--zig)]">
                      <span
                        v-if="node.state === 'NEXT' || node.state === 'REVIEW_DUE'"
                        class="relative mb-2 rounded-lg border border-border bg-surface px-2.5 py-1 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase shadow-sm"
                      >
                        {{ node.state === 'NEXT' ? 'Começar' : 'Revisar' }}
                        <span
                          class="absolute -bottom-[5px] left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r border-b border-border bg-surface"
                          aria-hidden="true"
                        />
                      </span>
                      <RouterLink
                        :to="pathOf(node.topicId)"
                        class="grid h-16 w-16 place-items-center rounded-full border-2 text-2xl no-underline transition hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/40"
                        :class="[
                          NODE_CLASS[node.state],
                          { 'animate-pulse': node.state === 'REVIEW_DUE' },
                        ]"
                        :aria-label="`${node.topic} — ${STATE[node.state].label}`"
                      >
                        <i :class="['bi', STATE[node.state].icon]" aria-hidden="true" />
                      </RouterLink>
                      <span
                        v-if="sharedWith[node.topicId]"
                        class="-mt-4 ml-10 grid h-6 w-6 place-items-center rounded-full border-2 border-surface bg-accent text-xs text-on-accent shadow"
                        :title="`Também em ${sharedWith[node.topicId]!.join(' e ')}`"
                        :aria-label="`Também em ${sharedWith[node.topicId]!.join(' e ')}`"
                      >
                        <i class="bi bi-link-45deg" aria-hidden="true" />
                      </span>
                      <p class="mt-2 max-w-[180px] text-center text-sm font-bold text-text">
                        {{ node.topic }}
                      </p>
                      <ContentTag
                        v-if="possibleIds.has(node.topicId)"
                        kind="possible"
                        focusable
                        class="mt-1"
                      />
                      <p
                        class="text-center text-[length:calc(11px*var(--font-scale,1))] text-muted"
                      >
                        {{ detail(node) }}
                      </p>
                      <p
                        v-if="sharedWith[node.topicId]"
                        class="max-w-[200px] truncate text-center text-[length:calc(10px*var(--font-scale,1))] font-bold text-accent"
                      >
                        também em {{ sharedWith[node.topicId]!.join(' e ') }}
                      </p>
                    </div>
                  </li>
                  <!-- Intervalo: jogo ou ferramenta entre os assuntos (não trava o próximo) -->
                  <li
                    v-if="bonusAfter(index, unitIndex, unit.nodes.length)"
                    class="flex flex-col items-center"
                    data-testid="trail-bonus"
                  >
                    <RouterLink
                      :to="bonusAfter(index, unitIndex, unit.nodes.length)!.to"
                      class="grid h-12 w-12 place-items-center rounded-full border-2 border-dashed border-pop/70 bg-pop/10 text-xl text-pop-2 no-underline transition hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-pop/40"
                      :aria-label="`Intervalo: ${bonusAfter(index, unitIndex, unit.nodes.length)!.title}`"
                    >
                      <i
                        :class="['bi', bonusAfter(index, unitIndex, unit.nodes.length)!.icon]"
                        aria-hidden="true"
                      />
                    </RouterLink>
                    <p class="mt-1.5 text-center text-xs font-bold text-text">
                      {{ bonusAfter(index, unitIndex, unit.nodes.length)!.title }}
                    </p>
                    <p
                      class="max-w-[200px] text-center text-[length:calc(10px*var(--font-scale,1))] text-muted"
                    >
                      Intervalo · {{ bonusAfter(index, unitIndex, unit.nodes.length)!.hint }}
                    </p>
                  </li>
                </template>
              </ol>
            </section>
          </li>
        </ol>
      </template>
    </div>

    <!-- Coluna lateral: resumo + legenda -->
    <aside
      v-if="isConfigured && path && !loading && !failed"
      class="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--app-header-h,101px)_+_24px)]"
    >
      <section class="rounded-[18px] border border-border bg-surface p-5">
        <div class="flex items-center gap-4">
          <div class="relative grid h-24 w-24 shrink-0 place-items-center">
            <svg viewBox="0 0 100 100" class="absolute inset-0 -rotate-90" aria-hidden="true">
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="var(--surface-2)"
                stroke-width="9"
              />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="var(--accent)"
                stroke-width="9"
                stroke-linecap="round"
                :stroke-dasharray="CIRCUMFERENCE"
                :stroke-dashoffset="CIRCUMFERENCE * (1 - percent / 100)"
              />
            </svg>
            <span class="text-lg font-extrabold text-text tabular-nums">{{ percent }}%</span>
          </div>
          <dl class="grid flex-1 gap-1.5 text-sm">
            <div class="flex justify-between gap-2">
              <dt class="text-muted">Estudados</dt>
              <dd class="font-extrabold text-text tabular-nums">
                {{ path.studied }}/{{ path.total }}
              </dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-muted">Dominados</dt>
              <dd class="font-extrabold text-text tabular-nums">{{ path.mastered }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-muted">Revisões</dt>
              <dd class="font-extrabold text-text tabular-nums">{{ path.dueReviews }}</dd>
            </div>
          </dl>
        </div>
        <RouterLink
          v-if="nextTopic"
          :to="pathOf(nextTopic.id)"
          class="primary-button compact mt-5 w-full !gap-2 overflow-hidden !px-4"
          :title="`${nextAction}: ${nextTopic.topic}`"
        >
          <!-- Nome do assunto pode ser longo: trunca em vez de vazar do card. -->
          <span class="min-w-0 truncate">{{ nextAction }}: {{ nextTopic.topic }}</span>
          <i class="bi bi-arrow-right shrink-0" />
        </RouterLink>
        <p v-else class="mt-5 text-center text-sm font-bold text-text">
          <i class="bi bi-trophy-fill text-pop-2" aria-hidden="true" /> Todos os assuntos estudados!
        </p>
      </section>

      <section class="rounded-[18px] border border-border bg-surface p-5">
        <h2 class="text-sm font-extrabold text-text">Legenda</h2>
        <ul class="mt-3 grid gap-2.5">
          <li
            v-for="(info, state) in STATE"
            :key="state"
            class="flex items-center gap-3 text-sm text-muted"
          >
            <span
              class="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-xs"
              :class="NODE_CLASS[state].replace(/ring-\d+|shadow-\S+/g, '')"
              aria-hidden="true"
            >
              <i :class="['bi', info.icon]" />
            </span>
            {{ info.label }}
          </li>
        </ul>
      </section>
    </aside>
  </div>
</template>
