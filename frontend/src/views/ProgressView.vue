<script setup lang="ts">
// Progresso do estudante. Totais, sequência, atividade diária e domínio por
// disciplina são calculados pelo backend (core/study/progress-summary.ts) a
// partir do histórico guardado no store de aprendizagem.
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import LoadError from '@/components/ui/LoadError.vue'
import { useAuthStore } from '@/stores/auth'
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import GoalNotConfigured from '@/components/app/GoalNotConfigured.vue'
import ErrorFlashcards from '@/components/app/learning/ErrorFlashcards.vue'
import { useOnboardingStore } from '@/stores/onboarding'
import { useUiStore } from '@/stores/ui'
import { useLearningStore, type ErrorType } from '@/stores/learning'
import { useProgressSummary } from '@/composables/useProgressSummary'
import { relativeTime } from '@/lib/relativeTime'
import type { DailyActivity, TopicStatus } from '@/types/api'

const onboarding = useOnboardingStore()
const ui = useUiStore()
const auth = useAuthStore()
const learning = useLearningStore()

// Progresso do objetivo ativo (cada objetivo tem trilha própria).
const objective = computed(() => onboarding.currentObjective)
const hasPlan = computed(() => onboarding.objectives.length > 0)
const isConfigured = computed(() => Boolean(objective.value?.configured))
const objectiveLabel = computed(() => onboarding.objectiveLabel(objective.value))

// Um ano, como o quadro de contribuições do GitHub.
const HEATMAP_DAYS = 364
const heatmapScroller = ref<HTMLElement | null>(null)

// No celular o quadro rola na horizontal: começa mostrando a semana atual.
// (O quadro só existe depois do carregamento, então espera o elemento.)
watch(heatmapScroller, (el) => el?.scrollTo({ left: el.scrollWidth }))

const {
  summary,
  loading,
  failed,
  load: loadSummary,
} = useProgressSummary(HEATMAP_DAYS, 'objective')

async function load(): Promise<void> {
  if (hasPlan.value && isConfigured.value && learning.status === 'ready') await loadSummary()
}

onMounted(load)
watch(
  [() => objective.value?.id, () => onboarding.planReady, () => learning.status],
  () => void load(),
)

// --- Cartões de resumo -----------------------------------------------------------
function hoursLabel(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m} min`
}

const tiles = computed(() => {
  const s = summary.value
  if (!s) return []
  return [
    {
      label: 'Tempo de estudo',
      value: hoursLabel(s.totalMinutes),
      icon: 'bi-stopwatch',
      hint: `${s.activeDays} ${s.activeDays === 1 ? 'dia ativo' : 'dias ativos'}`,
    },
    {
      label: 'Sessões concluídas',
      value: String(s.sessions),
      icon: 'bi-check2-circle',
      hint: 'no total',
    },
    {
      label: 'Sequência',
      value: `${s.currentStreak} ${s.currentStreak === 1 ? 'dia' : 'dias'}`,
      icon: 'bi-fire',
      hint: `recorde: ${s.bestStreak}`,
    },
    {
      label: 'Acerto nas questões',
      value: s.accuracy === null ? '—' : `${Math.round(s.accuracy * 100)}%`,
      icon: 'bi-bullseye',
      hint: s.accuracy === null ? 'sem questões ainda' : 'de todas as sessões',
    },
  ]
})

// --- Heatmap de atividade (como o de contribuições do GitHub) --------------------
const WEEKDAYS = ['Dom', '', 'Ter', '', 'Qui', '', 'Sáb']

function parseDay(date: string): Date {
  return new Date(`${date}T12:00:00`)
}

// Colunas = semanas (domingo a sábado); a primeira semana é completada com
// células vazias antes do primeiro dia.
const weeks = computed(() => {
  const days = summary.value?.daily ?? []
  if (!days.length) return []
  const padded: (DailyActivity | null)[] = [
    ...Array<null>(parseDay(days[0]!.date).getDay()).fill(null),
    ...days,
  ]
  const result: (DailyActivity | null)[][] = []
  for (let i = 0; i < padded.length; i += 7) result.push(padded.slice(i, i + 7))
  return result
})

const monthLabels = computed(() =>
  weeks.value.map((week, index) => {
    const first = week.find((d) => d !== null)
    if (!first) return ''
    const month = parseDay(first.date).getMonth()
    const prev = weeks.value[index - 1]?.find((d) => d !== null)
    return !prev || parseDay(prev.date).getMonth() !== month
      ? parseDay(first.date).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')
      : ''
  }),
)

// Faixas fixas de minutos por dia (escala sequencial de um tom só: o de progresso do tema).
const LEVELS = [
  { max: 0, class: 'bg-surface-2' },
  { max: 15, class: 'bg-grow/25' },
  { max: 30, class: 'bg-grow/50' },
  { max: 60, class: 'bg-grow/75' },
  { max: Infinity, class: 'bg-grow' },
]

function levelClass(day: DailyActivity): string {
  return LEVELS.find((l) => day.minutes <= l.max)!.class
}

function dayLabel(day: DailyActivity): string {
  const date = parseDay(day.date).toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  })
  if (!day.sessions) return `${date}: sem estudo`
  return `${date}: ${hoursLabel(day.minutes)} em ${day.sessions} ${day.sessions === 1 ? 'sessão' : 'sessões'}`
}

const hovered = ref<DailyActivity | null>(null)

// Ícones do resumo: o destaque da paleta primeiro, depois as cores de apoio dela.
const TILE_TONES = [
  'bg-accent/12 text-accent',
  'bg-pop/18 text-pop-2',
  'bg-grow/12 text-grow',
  'bg-accent-2/12 text-accent-2',
]

// --- Assuntos e caderno de erros ------------------------------------------------
const STATUS: Record<TopicStatus, { label: string; icon: string }> = {
  NOT_STARTED: { label: 'Não iniciado', icon: 'bi-circle' },
  LEARNING: { label: 'Aprendendo', icon: 'bi-flower1' },
  REVIEWING: { label: 'Em revisão', icon: 'bi-arrow-repeat' },
  MASTERED: { label: 'Dominado', icon: 'bi-trophy' },
}

const topicRows = computed(() =>
  Object.values(learning.progress)
    .flatMap((p) => {
      const topic = learning.topics[p.topicId]
      return topic ? [{ progress: p, topic }] : []
    })
    .sort((a, b) => (a.progress.nextReviewAt ?? '9').localeCompare(b.progress.nextReviewAt ?? '9')),
)

function pathOf(topicId: string): string {
  const [disciplineId, slug] = topicId.split(':')
  return `/aprender/${disciplineId}/${slug}`
}

function reviewLabel(iso: string | null): string {
  if (!iso) return '—'
  return Date.parse(iso) <= Date.now() ? 'pendente' : relativeTime(iso)
}

const ERROR_TYPES: { id: ErrorType; label: string }[] = [
  { id: 'nao-sabia', label: 'Não sabia' },
  { id: 'interpretei', label: 'Interpretei errado' },
  { id: 'distracao', label: 'Distração' },
  { id: 'chute', label: 'Chute' },
]

// "Chute" separa acerto no chute de erro no chute (ensinar, não passar:
// o acerto no chute também é algo a revisar).
const errorCounts = computed(() => {
  const log = learning.errorLog
  const total = log.length
  const rows = ERROR_TYPES.flatMap((type) => {
    if (type.id !== 'chute') {
      return [
        { id: type.id, label: type.label, count: log.filter((e) => e.type === type.id).length },
      ]
    }
    const guesses = log.filter((e) => e.type === 'chute')
    return [
      {
        id: 'chute-acertou',
        label: 'Chute (acertou)',
        count: guesses.filter((e) => e.answeredCorrectly).length,
      },
      {
        id: 'chute-errou',
        label: 'Chute (errou)',
        count: guesses.filter((e) => !e.answeredCorrectly).length,
      },
    ]
  })
  return rows.map((row) => ({ ...row, share: total ? row.count / total : 0 }))
})
const flashcardsOpen = ref(false)

const untypedErrors = computed(() => learning.errorLog.filter((e) => !e.type).length)

const card = 'rounded-[18px] border border-border bg-surface p-5 sm:p-6'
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
    <span class="sr-only">Carregando progresso…</span>
    <SkeletonBlock class="h-6 w-56" />
    <SkeletonBlock v-for="n in 3" :key="n" tone="surface" class="h-32" />
  </div>

  <div v-else-if="!hasPlan" class="text-sm text-muted">
    Configure seu objetivo pra acompanhar o progresso.
    <button type="button" class="font-bold text-accent" @click="ui.openNewObjective()">
      Começar
    </button>
  </div>

  <GoalNotConfigured
    v-else-if="!isConfigured && objective"
    :objective-id="objective.id"
    :goal-label="objectiveLabel"
  />

  <div v-else class="flex flex-col gap-6">
    <header>
      <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Progresso</h1>
      <p class="mt-1 text-sm text-muted">
        {{ objectiveLabel }} · seu ritmo, sua constância e o que já ficou.
      </p>
    </header>

    <div v-if="loading" class="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-busy="true">
      <div
        v-for="n in 4"
        :key="n"
        class="h-28 animate-pulse rounded-[18px] border border-border bg-surface"
      />
    </div>

    <LoadError
      v-else-if="failed || !summary"
      message="Não foi possível calcular o seu progresso agora."
      @retry="load"
    />

    <template v-else>
      <!-- Resumo -->
      <dl class="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div v-for="(tile, index) in tiles" :key="tile.label" :class="[card, '!p-5']">
          <dt class="flex items-center gap-2 text-xs font-bold text-muted">
            <span
              :class="[
                'grid h-7 w-7 place-items-center rounded-lg',
                TILE_TONES[index % TILE_TONES.length],
              ]"
              aria-hidden="true"
              ><i :class="['bi', tile.icon]"
            /></span>
            {{ tile.label }}
          </dt>
          <dd class="mt-2 text-2xl font-extrabold tracking-[-0.02em] text-text tabular-nums">
            {{ tile.value }}
          </dd>
          <dd class="mt-0.5 text-xs text-muted">{{ tile.hint }}</dd>
        </div>
      </dl>

      <!-- Atividade diária -->
      <section :class="card" aria-labelledby="activity-title">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="activity-title" class="text-base font-extrabold text-text">Atividade</h2>
          <p class="text-xs text-muted">Últimas {{ weeks.length }} semanas · minutos por dia</p>
        </div>

        <div ref="heatmapScroller" class="mt-4 overflow-x-auto pb-1">
          <div class="inline-flex gap-2">
            <div
              class="sticky left-0 z-10 grid grid-rows-[16px_repeat(7,14px)] gap-[3px] bg-surface pr-1 text-[length:calc(10px*var(--font-scale,1))] text-muted"
            >
              <span />
              <span v-for="(day, i) in WEEKDAYS" :key="i" class="leading-[14px]">{{ day }}</span>
            </div>
            <div class="flex gap-[3px]" role="grid" aria-label="Minutos de estudo por dia">
              <div
                v-for="(week, w) in weeks"
                :key="w"
                class="grid grid-rows-[16px_repeat(7,14px)] gap-[3px]"
                role="row"
              >
                <span
                  class="text-[length:calc(10px*var(--font-scale,1))] leading-4 whitespace-nowrap text-muted"
                  >{{ monthLabels[w] }}</span
                >
                <template v-for="(day, d) in week" :key="d">
                  <span
                    v-if="day"
                    role="gridcell"
                    tabindex="0"
                    class="h-[14px] w-[14px] cursor-default rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    :class="levelClass(day)"
                    :aria-label="dayLabel(day)"
                    :title="dayLabel(day)"
                    @mouseenter="hovered = day"
                    @focus="hovered = day"
                    @mouseleave="hovered = null"
                    @blur="hovered = null"
                  />
                  <span v-else class="h-[14px] w-[14px]" aria-hidden="true" />
                </template>
              </div>
            </div>
          </div>
        </div>

        <div class="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
          <p aria-live="polite" class="min-h-4 font-semibold text-text">
            {{ hovered ? dayLabel(hovered) : '' }}
          </p>
          <div class="flex items-center gap-1.5">
            Menos
            <span
              v-for="level in LEVELS"
              :key="level.max"
              class="h-[12px] w-[12px] rounded-[3px]"
              :class="level.class"
              aria-hidden="true"
            />
            Mais
          </div>
        </div>

        <p v-if="!summary.sessions" class="mt-3 text-sm text-muted">
          Conclua sua primeira sessão de estudo e o quadro começa a se preencher.
        </p>
      </section>

      <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <!-- Domínio por disciplina -->
        <section :class="card" aria-labelledby="mastery-title">
          <h2 id="mastery-title" class="text-base font-extrabold text-text">
            Domínio por disciplina
          </h2>
          <p class="mt-0.5 text-xs text-muted">Média dos assuntos já estudados.</p>
          <ul v-if="summary.byDiscipline.length" class="mt-5 grid gap-4">
            <li v-for="item in summary.byDiscipline" :key="item.disciplineId">
              <div class="flex items-baseline justify-between gap-3 text-sm">
                <span class="truncate font-bold text-text">{{ item.discipline }}</span>
                <span class="shrink-0 text-muted tabular-nums">
                  <strong class="text-text">{{ Math.round(item.mastery * 100) }}%</strong> ·
                  {{ item.topics }} {{ item.topics === 1 ? 'assunto' : 'assuntos' }}
                </span>
              </div>
              <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
                <div
                  class="h-full rounded-full bg-gradient-to-r from-accent to-grow"
                  :style="{ width: `${Math.max(2, item.mastery * 100)}%` }"
                />
              </div>
            </li>
          </ul>
          <p v-else class="mt-4 text-sm text-muted">Nenhum assunto estudado ainda.</p>
        </section>

        <!-- Caderno de erros por tipo -->
        <section :class="card" aria-labelledby="errors-title">
          <div class="flex items-start justify-between gap-3">
            <h2 id="errors-title" class="text-base font-extrabold text-text">Seus erros</h2>
            <button
              type="button"
              class="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-bold text-accent transition hover:border-accent/50"
              @click="flashcardsOpen = true"
            >
              <i class="bi bi-card-text" aria-hidden="true" /> Revisar com cartões
            </button>
          </div>
          <p class="mt-0.5 text-xs text-muted">
            {{ learning.errorLog.length }} no caderno<template v-if="untypedErrors">
              · {{ untypedErrors }} sem tipo</template
            >
          </p>
          <ul class="mt-5 grid gap-3">
            <li v-for="item in errorCounts" :key="item.id" class="text-sm">
              <div class="flex justify-between gap-3">
                <span class="font-bold text-text">{{ item.label }}</span>
                <span class="text-muted tabular-nums">{{ item.count }}</span>
              </div>
              <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div
                  class="h-full rounded-full bg-pop"
                  :style="{ width: `${item.share * 100}%` }"
                />
              </div>
            </li>
          </ul>
        </section>
      </div>

      <!-- Assuntos estudados -->
      <section :class="[card, '!px-0 !pb-2']" aria-labelledby="topics-title">
        <div class="flex items-baseline justify-between gap-3 px-5 sm:px-6">
          <h2 id="topics-title" class="text-base font-extrabold text-text">Assuntos estudados</h2>
          <RouterLink to="/trilha" class="text-xs font-bold text-accent no-underline">
            Ver trilha →
          </RouterLink>
        </div>
        <div v-if="topicRows.length" class="mt-4 overflow-x-auto">
          <table class="w-full min-w-[640px] text-left text-sm">
            <thead
              class="text-[length:calc(11px*var(--font-scale,1))] tracking-wide text-muted uppercase"
            >
              <tr class="border-b border-border">
                <th class="px-5 py-2 font-extrabold sm:px-6">Assunto</th>
                <th class="px-3 py-2 font-extrabold">Situação</th>
                <th class="px-3 py-2 font-extrabold">Domínio</th>
                <th class="px-3 py-2 font-extrabold">Sessões</th>
                <th class="px-5 py-2 font-extrabold sm:px-6">Próxima revisão</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr
                v-for="{ progress, topic } in topicRows"
                :key="topic.id"
                class="hover:bg-surface-2/50"
              >
                <td class="px-5 py-3 sm:px-6">
                  <RouterLink
                    :to="pathOf(topic.id)"
                    class="font-bold text-text no-underline hover:text-accent"
                    >{{ topic.topic }}</RouterLink
                  >
                  <p class="text-xs text-muted">{{ topic.discipline }}</p>
                </td>
                <td class="px-3 py-3">
                  <span
                    class="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-bold text-text"
                  >
                    <i
                      :class="[
                        'bi',
                        progress.status === 'MASTERED' ? 'text-pop-2' : 'text-accent',
                        STATUS[progress.status].icon,
                      ]"
                      aria-hidden="true"
                    />
                    {{ STATUS[progress.status].label }}
                  </span>
                </td>
                <td class="px-3 py-3">
                  <div class="flex items-center gap-2">
                    <span class="h-1.5 w-20 overflow-hidden rounded-full bg-surface-2">
                      <span
                        class="block h-full rounded-full bg-gradient-to-r from-accent to-grow"
                        :style="{ width: `${progress.mastery * 100}%` }"
                      />
                    </span>
                    <span class="text-xs font-bold text-text tabular-nums"
                      >{{ Math.round(progress.mastery * 100) }}%</span
                    >
                  </div>
                </td>
                <td class="px-3 py-3 text-text tabular-nums">{{ progress.sessions }}</td>
                <td class="px-5 py-3 sm:px-6">
                  <span
                    :class="
                      reviewLabel(progress.nextReviewAt) === 'pendente'
                        ? 'rounded-full bg-pop px-2 py-0.5 font-bold text-on-pop'
                        : 'text-muted'
                    "
                    >R{{ progress.reviewStage }} · {{ reviewLabel(progress.nextReviewAt) }}</span
                  >
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="mt-4 px-5 pb-4 text-sm text-muted sm:px-6">
          Os assuntos aparecem aqui depois da primeira sessão concluída.
        </p>
      </section>
    </template>
  </div>
  <ErrorFlashcards v-model:open="flashcardsOpen" />
</template>
