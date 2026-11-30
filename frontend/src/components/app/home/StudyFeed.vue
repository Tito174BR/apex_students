<script setup lang="ts">
// Feed do painel (no molde do feed do GitHub): revisões vencidas,
// recomendações do plano, atividade recente e o caderno de erros. Nada aqui
// decide regra — status, domínio e datas de revisão vêm do backend
// (core/study/topic-progress.ts) via store de aprendizagem.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useLearningStore, type ErrorType, type KnownTopic } from '@/stores/learning'
import ErrorFlashcards from '@/components/app/learning/ErrorFlashcards.vue'
import { getSubjectVisual } from '@/lib/subjectVisuals'
import { relativeTime } from '@/lib/relativeTime'
import type { StarterTopic, TopicStatus } from '@/types/api'

const props = defineProps<{ topics: StarterTopic[]; loading?: boolean }>()

type FeedSection = 'reviews' | 'recommended' | 'activity' | 'errors'

const SECTIONS: { id: FeedSection; label: string; icon: string }[] = [
  { id: 'reviews', label: 'Revisões', icon: 'bi-arrow-repeat' },
  { id: 'recommended', label: 'Recomendados', icon: 'bi-stars' },
  { id: 'activity', label: 'Atividade recente', icon: 'bi-activity' },
  { id: 'errors', label: 'Caderno de erros', icon: 'bi-journal-x' },
]

const STATUS_LABEL: Record<TopicStatus, string> = {
  NOT_STARTED: 'Não iniciado',
  LEARNING: 'Aprendendo',
  REVIEWING: 'Em revisão',
  MASTERED: 'Dominado',
}

const ERROR_LABEL: Record<ErrorType, string> = {
  'nao-sabia': 'Não sabia',
  interpretei: 'Interpretei errado',
  distracao: 'Distração',
  chute: 'Chute',
}

const learning = useLearningStore()

// --- Filtro (preferência local de quem está vendo) ---------------------------
const FILTER_KEY = 'apex-student-feed-filter'

function loadFilter(): FeedSection[] {
  try {
    const saved = JSON.parse(localStorage.getItem(FILTER_KEY) ?? 'null') as FeedSection[] | null
    if (Array.isArray(saved)) return saved.filter((id) => SECTIONS.some((s) => s.id === id))
  } catch {
    // preferência corrompida/indisponível: mostra tudo
  }
  return SECTIONS.map((s) => s.id)
}

const enabled = ref<FeedSection[]>(loadFilter())
watch(enabled, (value) => {
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify(value))
  } catch {
    // sem localStorage o filtro só vale nesta visita
  }
})

function toggleSection(id: FeedSection): void {
  enabled.value = enabled.value.includes(id)
    ? enabled.value.filter((s) => s !== id)
    : [...enabled.value, id]
}

const filterOpen = ref(false)
const filterRef = ref<HTMLElement | null>(null)

function onOutsideClick(event: MouseEvent): void {
  if (filterRef.value && !filterRef.value.contains(event.target as Node)) filterOpen.value = false
}
onMounted(() => window.addEventListener('click', onOutsideClick))
onBeforeUnmount(() => window.removeEventListener('click', onOutsideClick))

// --- Dados das seções ----------------------------------------------------------
function pathOf(id: string): string {
  const [disciplineId, slug] = id.split(':')
  return `/aprender/${disciplineId}/${slug}`
}

function imageOf(id: string, disciplineId: string): string {
  return getSubjectVisual(disciplineId, id.split(':')[1]).imageUrl
}

function topicOf(id: string): KnownTopic | null {
  return learning.topics[id] ?? null
}

const now = new Date()

const reviews = computed(() =>
  learning
    .dueReviewIds(now)
    .map((id) => ({ topic: topicOf(id), progress: learning.progressFor(id)! }))
    .filter((r) => r.topic !== null),
)

// Assuntos da trilha ainda não começados, na ordem da trilha. Os 3 primeiros
// são o "Recomendado"; o resto vai entrando em "Mais da sua trilha" conforme a
// pessoa rola a página (o feed cresce como numa rede social).
const notStarted = computed(() =>
  props.topics.filter((t) => !learning.progressFor(t.id) && !learning.sessionFor(t.id)),
)
const recommended = computed(() => notStarted.value.slice(0, 3))

const PAGE_SIZE = 5
const streamLimit = ref(PAGE_SIZE)
const stream = computed(() => notStarted.value.slice(3, 3 + streamLimit.value))
const streamDone = computed(() => 3 + streamLimit.value >= notStarted.value.length)

// Rolagem infinita: quando o fim do feed aparece na tela, carrega a próxima
// página da trilha.
const sentinel = ref<HTMLElement | null>(null)
// O IntersectionObserver só avisa quando a visibilidade MUDA: se depois de
// carregar o marcador continuar na tela, ele não dispararia de novo. Por isso,
// a cada carga, o marcador é re-observado (gera uma checagem nova).
const observer =
  typeof IntersectionObserver === 'undefined'
    ? null
    : new IntersectionObserver(
        (entries) => {
          const entry = entries.find((e) => e.isIntersecting)
          if (!entry || streamDone.value) return
          streamLimit.value += PAGE_SIZE
          observer?.unobserve(entry.target)
          requestAnimationFrame(() => observer?.observe(entry.target))
        },
        { rootMargin: '400px 0px' },
      )

watch(sentinel, (el, previous) => {
  if (previous) observer?.unobserve(previous)
  if (el) observer?.observe(el)
})
onBeforeUnmount(() => observer?.disconnect())
watch(
  () => props.topics,
  () => {
    streamLimit.value = PAGE_SIZE
  },
)

const activity = computed(() =>
  Object.values(learning.progress)
    .filter((p) => p.lastStudiedAt && topicOf(p.topicId))
    .sort((a, b) => (b.lastStudiedAt ?? '').localeCompare(a.lastStudiedAt ?? ''))
    .slice(0, 5)
    .map((progress) => ({ progress, topic: topicOf(progress.topicId)! })),
)

const errors = computed(() => learning.errorLog.slice(0, 4))
const flashcardsOpen = ref(false)

function shows(id: FeedSection): boolean {
  return enabled.value.includes(id)
}

const isEmpty = computed(
  () =>
    !(shows('reviews') && reviews.value.length) &&
    !(shows('recommended') && recommended.value.length) &&
    !(shows('activity') && activity.value.length) &&
    !(shows('errors') && errors.value.length),
)

const card = 'overflow-hidden rounded-xl border border-border bg-surface'
const cardHeader = 'flex items-center gap-2 px-4 pt-3.5 pb-1 text-sm text-muted'
const row = 'flex gap-3 px-4 py-3.5'
const action =
  'inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-bold text-text no-underline transition hover:border-accent/50 hover:text-accent'
</script>

<template>
  <section aria-labelledby="feed-title" class="flex flex-col gap-4">
    <div class="flex items-center justify-between gap-3">
      <h2 id="feed-title" class="text-xl font-extrabold tracking-[-0.02em] text-text">Feed</h2>
      <div ref="filterRef" class="relative">
        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-bold text-text transition hover:bg-surface-2"
          :aria-expanded="filterOpen"
          aria-haspopup="true"
          @click="filterOpen = !filterOpen"
        >
          <i class="bi bi-funnel" aria-hidden="true" /> Filtrar
          <span
            v-if="enabled.length < SECTIONS.length"
            class="rounded-full bg-pop px-1.5 text-[length:calc(10px*var(--font-scale,1))] font-extrabold text-on-pop"
            >{{ enabled.length }}</span
          >
        </button>
        <Transition
          enter-active-class="transition duration-150 ease-out"
          enter-from-class="scale-95 opacity-0"
          leave-active-class="transition duration-100 ease-in"
          leave-to-class="scale-95 opacity-0"
        >
          <div
            v-if="filterOpen"
            class="absolute right-0 z-30 mt-2 w-60 origin-top-right rounded-xl border border-border bg-surface p-1.5 shadow-xl"
            role="group"
            aria-label="Seções do feed"
          >
            <p
              class="px-2.5 pt-1.5 pb-1 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
            >
              Mostrar no feed
            </p>
            <label
              v-for="section in SECTIONS"
              :key="section.id"
              class="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-text hover:bg-surface-2"
            >
              <input
                type="checkbox"
                class="h-4 w-4 accent-[var(--accent)]"
                :checked="enabled.includes(section.id)"
                @change="toggleSection(section.id)"
              />
              <i :class="['bi text-muted', section.icon]" aria-hidden="true" />
              {{ section.label }}
            </label>
          </div>
        </Transition>
      </div>
    </div>

    <div v-if="loading" class="space-y-4" aria-busy="true">
      <div
        v-for="n in 2"
        :key="n"
        class="h-40 animate-pulse rounded-xl border border-border bg-surface"
      />
    </div>

    <template v-else>
      <!-- Revisões vencidas -->
      <article v-if="shows('reviews') && reviews.length" :class="card">
        <header :class="cardHeader">
          <i class="bi bi-arrow-repeat" aria-hidden="true" /> Revisões para hoje
          <span
            class="rounded-full bg-pop px-1.5 text-[length:calc(11px*var(--font-scale,1))] font-extrabold text-on-pop"
            >{{ reviews.length }}</span
          >
        </header>
        <ul class="divide-y divide-border">
          <li v-for="{ topic, progress } in reviews" :key="topic!.id" :class="row">
            <img
              loading="lazy"
              decoding="async"
              :src="imageOf(topic!.id, topic!.disciplineId)"
              alt=""
              class="mt-0.5 h-6 w-6 shrink-0 rounded-md object-cover"
            />
            <div class="min-w-0 flex-1">
              <RouterLink
                :to="pathOf(topic!.id)"
                class="text-[length:calc(15px*var(--font-scale,1))] font-extrabold text-text no-underline hover:text-accent"
                >{{ topic!.topic }}</RouterLink
              >
              <p class="mt-1 text-sm text-muted">
                Hora da revisão R{{ progress.reviewStage }} — recupere sem consultar antes de rever.
              </p>
              <p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span class="inline-flex items-center gap-1.5"
                  ><span class="h-2.5 w-2.5 rounded-full bg-accent" />{{ topic!.discipline }}</span
                >
                <span
                  ><i class="bi bi-bullseye" aria-hidden="true" />
                  {{ Math.round(progress.mastery * 100) }}% de domínio</span
                >
                <span v-if="progress.nextReviewAt"
                  ><i class="bi bi-clock" aria-hidden="true" /> venceu
                  {{ relativeTime(progress.nextReviewAt) }}</span
                >
              </p>
            </div>
            <RouterLink :to="pathOf(topic!.id)" :class="action">
              <i class="bi bi-play-fill" aria-hidden="true" /> Revisar
            </RouterLink>
          </li>
        </ul>
      </article>

      <!-- Recomendados do plano -->
      <article v-if="shows('recommended') && recommended.length" :class="card">
        <header :class="cardHeader">
          <i class="bi bi-stars" aria-hidden="true" /> Recomendado para você
        </header>
        <ul class="divide-y divide-border">
          <li v-for="(topic, index) in recommended" :key="topic.id" :class="row">
            <img
              loading="lazy"
              decoding="async"
              :src="imageOf(topic.id, topic.disciplineId)"
              alt=""
              class="mt-0.5 h-6 w-6 shrink-0 rounded-md object-cover"
            />
            <div class="min-w-0 flex-1">
              <RouterLink
                :to="pathOf(topic.id)"
                class="text-[length:calc(15px*var(--font-scale,1))] font-extrabold text-text no-underline hover:text-accent"
                >{{ topic.topic }}</RouterLink
              >
              <p class="mt-1 text-sm text-muted">
                {{
                  index === 0
                    ? 'Próximo assunto do seu plano — comece pela teoria focada.'
                    : 'Na fila do seu plano de estudos.'
                }}
              </p>
              <p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span class="inline-flex items-center gap-1.5"
                  ><span class="h-2.5 w-2.5 rounded-full bg-accent-2" />{{ topic.discipline }}</span
                >
                <span><i class="bi bi-circle" aria-hidden="true" /> Não iniciado</span>
              </p>
            </div>
            <RouterLink :to="pathOf(topic.id)" :class="action">
              <i class="bi bi-play-fill" aria-hidden="true" /> Estudar
            </RouterLink>
          </li>
        </ul>
      </article>

      <!-- Atividade recente -->
      <article v-if="shows('activity') && activity.length" :class="card">
        <header :class="cardHeader">
          <i class="bi bi-activity" aria-hidden="true" /> Atividade recente
        </header>
        <ol class="px-4 pt-2 pb-4">
          <li
            v-for="{ progress, topic } in activity"
            :key="progress.topicId"
            class="relative border-l border-border pb-4 pl-5 last:pb-0"
          >
            <span
              class="absolute top-1 -left-[5px] h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent"
              aria-hidden="true"
            />
            <p class="text-sm text-text">
              Você estudou
              <RouterLink
                :to="pathOf(topic.id)"
                class="font-extrabold text-text no-underline hover:text-accent"
                >{{ topic.topic }}</RouterLink
              >
              <span class="text-muted"> · {{ topic.discipline }}</span>
            </p>
            <p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span>{{ relativeTime(progress.lastStudiedAt!) }}</span>
              <span class="rounded-full bg-surface-2 px-2 py-0.5 font-bold">{{
                STATUS_LABEL[progress.status]
              }}</span>
              <span>{{ Math.round(progress.mastery * 100) }}% de domínio</span>
              <span
                >{{ progress.sessions }} {{ progress.sessions === 1 ? 'sessão' : 'sessões' }}</span
              >
            </p>
          </li>
        </ol>
      </article>

      <!-- Caderno de erros -->
      <article v-if="shows('errors') && errors.length" :class="card">
        <header :class="cardHeader">
          <i class="bi bi-journal-x" aria-hidden="true" /> Do seu caderno de erros
          <button
            type="button"
            class="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold text-accent hover:bg-accent/10"
            @click="flashcardsOpen = true"
          >
            <i class="bi bi-card-text" aria-hidden="true" /> Revisar com cartões
          </button>
        </header>
        <ul class="divide-y divide-border">
          <li v-for="error in errors" :key="error.id" :class="row">
            <i class="bi bi-x-octagon mt-0.5 text-danger" aria-hidden="true" />
            <div class="min-w-0 flex-1">
              <p class="text-sm font-bold text-text">
                {{ error.rule || error.why || error.question }}
              </p>
              <p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span v-if="error.question && (error.rule || error.why)">{{ error.question }}</span>
                <span v-if="topicOf(error.topicId)">{{ topicOf(error.topicId)!.topic }}</span>
                <span v-if="error.type" class="rounded-full bg-surface-2 px-2 py-0.5 font-bold">{{
                  error.type === 'chute'
                    ? error.answeredCorrectly
                      ? 'Chute (acertou)'
                      : 'Chute (errou)'
                    : ERROR_LABEL[error.type]
                }}</span>
              </p>
            </div>
          </li>
        </ul>
      </article>

      <!-- Mais da sua trilha (rolagem infinita) -->
      <article v-if="shows('recommended') && stream.length" :class="card">
        <header :class="cardHeader">
          <i class="bi bi-signpost-split" aria-hidden="true" /> Mais da sua trilha
        </header>
        <ul class="divide-y divide-border">
          <li v-for="topic in stream" :key="topic.id" :class="row">
            <img
              :src="imageOf(topic.id, topic.disciplineId)"
              alt=""
              loading="lazy"
              class="mt-0.5 h-6 w-6 shrink-0 rounded-md object-cover"
            />
            <div class="min-w-0 flex-1">
              <RouterLink
                :to="pathOf(topic.id)"
                class="text-[length:calc(15px*var(--font-scale,1))] font-extrabold text-text no-underline hover:text-accent"
                >{{ topic.topic }}</RouterLink
              >
              <p class="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span class="inline-flex items-center gap-1.5"
                  ><span class="h-2.5 w-2.5 rounded-full bg-accent-2" />{{ topic.discipline }}</span
                >
                <span><i class="bi bi-circle" aria-hidden="true" /> Não iniciado</span>
              </p>
            </div>
            <RouterLink :to="pathOf(topic.id)" :class="action">
              <i class="bi bi-play-fill" aria-hidden="true" /> Estudar
            </RouterLink>
          </li>
        </ul>
      </article>

      <!-- Marcador da rolagem infinita -->
      <div ref="sentinel" class="h-px" aria-hidden="true" />

      <!-- Fim do feed: espaço reservado pra camada social -->
      <article
        v-if="!isEmpty && streamDone"
        class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center"
      >
        <span
          class="grid h-11 w-11 place-items-center rounded-full bg-accent/12 text-xl text-accent"
          aria-hidden="true"
        >
          <i class="bi bi-people" />
        </span>
        <p class="text-sm font-bold text-text">Quer ver o que a comunidade está estudando?</p>
        <p class="max-w-md text-xs text-muted">
          Dúvidas, materiais e discussões de quem você segue, dos seus grupos e das suas comunidades
          ficam no Feed.
        </p>
        <RouterLink to="/feed" class="primary-button compact mt-1">Abrir o Feed</RouterLink>
      </article>

      <div
        v-if="isEmpty"
        class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center"
      >
        <i class="bi bi-inbox text-2xl text-muted" aria-hidden="true" />
        <p class="text-sm font-bold text-text">Nada por aqui</p>
        <p class="max-w-sm text-xs text-muted">
          {{
            enabled.length
              ? 'Conclua uma sessão de estudo e o feed começa a se encher.'
              : 'Todas as seções estão escondidas — ajuste em Filtrar.'
          }}
        </p>
      </div>
    </template>
    <ErrorFlashcards v-model:open="flashcardsOpen" />
  </section>
</template>
