<script setup lang="ts">
import StudyTimeCard from '@/components/app/dashboard/StudyTimeCard.vue'
import { PERSONAL_OBJECTIVE_FOCUS, personalTopicRef } from '@/lib/personalTopics'
import PersonalContentsCard from '@/components/app/home/PersonalContentsCard.vue'
import { ref, computed, onMounted, watch } from 'vue'
import TopicCarousel, { type CarouselTopic } from '@/components/app/dashboard/TopicCarousel.vue'
import RecommendationsCard from '@/components/app/dashboard/RecommendationsCard.vue'
import PlanProgressCard, {
  type PlanProgress,
} from '@/components/app/dashboard/PlanProgressCard.vue'
import HomeSidebar from '@/components/app/home/HomeSidebar.vue'
import StudyFeed from '@/components/app/home/StudyFeed.vue'
import GoalNotConfigured from '@/components/app/GoalNotConfigured.vue'
import DashboardSkeleton from '@/components/app/dashboard/DashboardSkeleton.vue'
import LoadError from '@/components/ui/LoadError.vue'
import { useAuthStore } from '@/stores/auth'
import { useOnboardingStore } from '@/stores/onboarding'
import { useUiStore } from '@/stores/ui'
import { useLearningStore } from '@/stores/learning'
import { api, type PersonalTopic } from '@/lib/api'
import { requestPlanTopics } from '@/composables/usePlanTopics'
import { TIME_TO_ACHIEVE_OPTIONS } from '@/lib/onboardingOptions'
import { STUDY_ACTIVITY_INFO } from '@/lib/studyActivities'
import { getSubjectVisual } from '@/lib/subjectVisuals'
import type { LearningPath, StarterTopic, StudyDecision } from '@/types/api'

const onboarding = useOnboardingStore()
const ui = useUiStore()
const learning = useLearningStore()
const auth = useAuthStore()

// Tudo aqui segue o objetivo ativo (cada objetivo tem plano próprio).
const objective = computed(() => onboarding.currentObjective)
const hasPlan = computed(() => onboarding.objectives.length > 0)
const isConfigured = computed(() => Boolean(objective.value?.configured))
// O conteúdo importado é um objetivo próprio: só ele mostra os assuntos pessoais, e ele não tem
// plano de matérias (não há currículo para montar).
const isPersonal = computed(() => objective.value?.focusId === PERSONAL_OBJECTIVE_FOCUS)
const viewingGoalLabel = computed(() => onboarding.objectiveLabel(objective.value))
const timeToAchieveLabel = computed(
  () => TIME_TO_ACHIEVE_OPTIONS.find((t) => t.id === onboarding.answers.timeToAchieve)?.label ?? '',
)
// Objetivo salvo no servidor tem id UUID; o do onboarding local ainda não.
const OBJECTIVE_UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i

// --- Próxima atividade -----------------------------------------------------
// A recomendação vem do progresso persistido do usuário. Enquanto retenção,
// pré-requisitos e misconceptions não forem persistidos, o backend usa
// fallbacks determinísticos explícitos e prioriza revisão vencida/mastery.
const decision = ref<StudyDecision | null>(null)
const nextTopicId = ref<string | null>(null)
const activityFailed = ref(false)
const activityInfo = computed(() =>
  decision.value ? STUDY_ACTIVITY_INFO[decision.value.activity] : null,
)

async function loadNextActivity(): Promise<void> {
  const current = objective.value
  if (!current?.configured) return
  try {
    const response = await api.getMyNextActivity({
      now: new Date().toISOString(),
      ...(OBJECTIVE_UUID.test(current.id) ? { objectiveId: current.id } : {}),
    })
    decision.value = response.decision
    nextTopicId.value = response.topicId
    activityFailed.value = false
  } catch {
    decision.value = null
    activityFailed.value = true
  }
}

// --- Assuntos de início (backend) e catálogos do resumo --------------------
// Quem decide os assuntos de início de cada plano é o backend
// (core/study/starter-topics.ts): sempre assunto + disciplina, mesmo pra
// objetivos que não coletam matérias no onboarding (concurso, faculdade...).
const starterTopics = ref<StarterTopic[]>([])
const curriculumTopics = ref<StarterTopic[]>([])
// Conteúdo importado pelo aluno (assuntos pessoais, BR-PERSONAL-007): entra no carrossel e
// no feed como os do plano, estudado no mesmo passo a passo.
const personalTopics = ref<StarterTopic[]>([])
// Lista completa (com documento de origem e progresso) para os cartões do objetivo personalizado.
const personalItems = ref<PersonalTopic[]>([])
const personalContents = ref<{ importId: string; name: string }[]>([])
const personalLimit = ref<number | null>(null)
async function loadPersonal(): Promise<void> {
  try {
    const response = await api.listPersonalTopics()
    learning.rememberPersonalTopics(response.items)
    personalTopics.value = response.items.map(personalTopicRef)
    personalItems.value = response.items
    personalContents.value = response.contents ?? []
    personalLimit.value = response.contentLimit ?? null
  } catch {
    // Sem a lista, a Home segue só com o plano.
    personalTopics.value = []
    personalItems.value = []
  }
}
const feedTopics = computed(() =>
  isPersonal.value ? personalTopics.value : curriculumTopics.value,
)
const planLoading = ref(true)
const planFailed = ref(false)

async function loadPlan(): Promise<void> {
  const current = objective.value
  if (!current?.configured || isPersonal.value) {
    starterTopics.value = []
    curriculumTopics.value = []
    planLoading.value = false
    return
  }
  planLoading.value = true
  planFailed.value = false
  try {
    const plan = await requestPlanTopics(current, onboarding.excludedFor(current.id))
    curriculumTopics.value = plan.items
    starterTopics.value = plan.items.slice(0, 5)
    learning.rememberTopics(starterTopics.value, current.id)
    learning.rememberTopics(curriculumTopics.value, current.id)
  } catch {
    starterTopics.value = []
    curriculumTopics.value = []
    planFailed.value = true
  } finally {
    planLoading.value = false
  }
}

function toCarouselTopic(topic: StarterTopic): Omit<CarouselTopic, 'badge'> {
  const topicId = topic.id.split(':')[1]
  return {
    id: topic.id,
    title: topic.topic,
    subtitle: topic.discipline,
    visual: getSubjectVisual(topic.disciplineId, topicId),
    to: `/aprender/${topic.disciplineId}/${topicId}`,
  }
}

// Selo do card a partir do que o backend já calculou pro assunto (sessão em
// andamento ou progresso salvo); sem histórico, segue a ordem do plano.
function topicBadge(
  topic: StarterTopic,
  index: number,
): Partial<CarouselTopic> & { badge: string } {
  const session = learning.sessionFor(topic.id)
  if (session) {
    const done = session.completedSteps.length
    const total = session.plan.steps.length
    return {
      badge: `${session.status === 'PAUSED' ? 'Pausado' : 'Em andamento'} · ${done}/${total}`,
      progress: Math.round((done / total) * 100),
      highlight: true,
    }
  }
  const progress = learning.progressFor(topic.id)
  if (progress?.nextReviewAt) {
    const days = Math.ceil((Date.parse(progress.nextReviewAt) - Date.now()) / 86_400_000)
    if (days <= 0) return { badge: 'Revisar hoje', highlight: true }
    if (progress.status === 'MASTERED') return { badge: 'Dominado' }
    return { badge: days === 1 ? 'Revisão amanhã' : `Revisão em ${days} dias` }
  }
  return index === 0
    ? { badge: activityInfo.value?.label ?? 'Próximo', highlight: true }
    : { badge: 'Na fila' }
}

// "Continue de onde parou": assunto = título, disciplina = subtítulo. Ainda
// não existe histórico de sessões, então a ordem é a do plano e só o primeiro
// card leva a próxima atividade sugerida.
const carouselItems = computed<CarouselTopic[]>(() =>
  // Sessões em andamento vêm primeiro — é literalmente "de onde parou".
  [...(isPersonal.value ? personalTopics.value.slice(0, 6) : []), ...starterTopics.value]
    .sort(
      (a, b) =>
        Number(Boolean(learning.sessionFor(b.id))) - Number(Boolean(learning.sessionFor(a.id))),
    )
    .map((topic, index) => ({ ...toCarouselTopic(topic), ...topicBadge(topic, index) })),
)

// --- "Seu plano": o que fazer agora e como o objetivo anda --------------------
// Trilha e ritmo vêm do servidor (BR-STUDY-019). O objetivo de conteúdo próprio não tem trilha
// do catálogo: conta os assuntos pessoais pelo progresso que o servidor já mandou.
const path = ref<LearningPath | null>(null)
const pathLoading = ref(true)
async function loadPath(): Promise<void> {
  const current = objective.value
  if (!current?.configured || isPersonal.value) {
    path.value = null
    pathLoading.value = false
    return
  }
  pathLoading.value = true
  try {
    path.value = await api.getMyLearningPath({
      now: new Date().toISOString(),
      ...(OBJECTIVE_UUID.test(current.id) ? { objectiveId: current.id } : {}),
    })
  } catch {
    path.value = null
  } finally {
    pathLoading.value = false
  }
}

const planProgress = computed<PlanProgress | null>(() => {
  if (isPersonal.value) {
    const all = personalTopics.value.map((topic) => learning.progressFor(topic.id))
    const now = Date.now()
    return {
      total: all.length,
      studied: all.filter((p) => p?.sessions).length,
      mastered: all.filter((p) => p?.status === 'MASTERED').length,
      dueReviews: all.filter((p) => p?.nextReviewAt && Date.parse(p.nextReviewAt) <= now).length,
      pace: null,
    }
  }
  if (!path.value) return null
  const { studied, total, mastered, dueReviews, pace } = path.value
  return { studied, total, mastered, dueReviews, pace: pace ?? null }
})

const planNext = computed(() => {
  const topic = curriculumTopics.value.find(
    (t) => t.id.split(':').slice(-1)[0] === nextTopicId.value,
  )
  if (isPersonal.value || !topic) return null
  const { disciplineId, discipline } = topic
  return {
    topicRef: topic.id,
    title: topic.topic,
    detail: activityInfo.value ? `${activityInfo.value.label} · ${discipline}` : discipline,
    to: `/aprender/${disciplineId}/${topic.id.split(':').slice(-1)[0]}`,
  }
})

function retryPlanSync(): void {
  if (auth.user) void onboarding.syncWithAccount(auth.user.id)
}

onMounted(() => {
  void loadNextActivity()
  void loadPlan()
  void loadPath()
  void loadPersonal()
})
// Recarrega quando troca o objetivo ou quando o plano da conta chega do backend.
watch([() => objective.value?.id, () => onboarding.planReady], () => {
  void loadPlan()
  void loadPath()
  void loadNextActivity()
})
</script>

<template>
  <!-- Layout da home do GitHub: sidebar fixa à esquerda (só em telas largas —
       no celular o menu segue no drawer do ☰), conteúdo no centro e o plano
       como coluna complementar à direita. -->
  <div
    class="lg:grid lg:min-h-[calc(100dvh_-_var(--app-header-h,101px))] lg:grid-cols-[296px_minmax(0,1fr)]"
  >
    <aside
      data-app-sidebar
      class="hidden border-r border-border bg-surface lg:block"
      aria-label="Conta e assuntos"
    >
      <div
        class="sticky top-[var(--app-header-h,101px)] max-h-[calc(100dvh_-_var(--app-header-h,101px))] overflow-y-auto px-4 py-6"
      >
        <HomeSidebar />
      </div>
    </aside>

    <div class="w-full min-w-0 px-4 pt-6 pb-28 sm:px-6 lg:pr-8 lg:pl-6">
      <LoadError
        v-if="onboarding.planError"
        class="max-w-[980px]"
        message="Não foi possível carregar seu plano de estudos agora."
        :retrying="onboarding.planSyncing"
        @retry="retryPlanSync"
      />
      <DashboardSkeleton v-else-if="!onboarding.planReady" />

      <div
        v-else-if="!hasPlan"
        class="flex max-w-[980px] flex-col items-start gap-2.5 rounded-[20px] border border-border bg-surface p-7 sm:p-11"
      >
        <i
          class="bi bi-compass text-[length:calc(28px*var(--font-scale,1))] text-pop-2"
          aria-hidden="true"
        />
        <h2 class="text-[length:calc(22px*var(--font-scale,1))] text-text">
          Você ainda não tem um plano configurado
        </h2>
        <p class="max-w-[460px] text-muted">
          Responda algumas perguntas rápidas pra gente personalizar sua próxima atividade.
        </p>
        <button type="button" class="primary-button mt-2.5" @click="ui.openNewObjective()">
          Configurar meu objetivo <i class="bi bi-arrow-right" />
        </button>
      </div>

      <GoalNotConfigured
        v-else-if="!isConfigured && objective"
        :objective-id="objective.id"
        :goal-label="viewingGoalLabel"
      />

      <template v-else>
        <LoadError
          v-if="learning.status === 'error'"
          compact
          class="mb-4"
          message="Não foi possível carregar seu progresso de estudo."
          @retry="learning.load()"
        />
        <LoadError
          v-if="planFailed"
          message="Não foi possível carregar os assuntos do seu plano."
          :retrying="planLoading"
          @retry="loadPlan()"
        />
        <!-- Topo minimalista: só o "Continue de onde parou". -->
        <TopicCarousel v-else :items="carouselItems" :loading="planLoading" />

        <div class="mt-8 grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div v-if="!planFailed" class="min-w-0">
            <PersonalContentsCard
              v-if="isPersonal && personalItems.length"
              :topics="personalItems"
              :contents="personalContents"
              :limit="personalLimit"
            />
            <StudyFeed :topics="feedTopics" :loading="planLoading" />
          </div>
          <div v-else />
          <div class="xl:sticky xl:top-[calc(var(--app-header-h,101px)_+_24px)]">
            <StudyTimeCard class="mb-4" />
            <PlanProgressCard
              :goal-label="viewingGoalLabel"
              :loading="isPersonal ? planLoading : pathLoading"
              :progress="planProgress"
              :next="planNext"
              :deadline-label="timeToAchieveLabel"
            />
            <RecommendationsCard
              v-if="planNext"
              class="mt-4"
              :topic-ref="planNext.topicRef"
              :topic-title="planNext.title"
            />
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
