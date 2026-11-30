<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useOnboardingStore, type StudyGoal } from '@/stores/onboarding'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { onboardingCatalog } from '@/lib/onboardingCatalog'
import { isPersonalGoal } from '@/lib/personalTopics'
import {
  PICKABLE_GOALS,
  isComingSoonGoal,
  WEEKLY_HOURS_OPTIONS,
  TIME_TO_ACHIEVE_OPTIONS,
} from '@/lib/onboardingOptions'
import SearchableSelect from '@/components/widgets/SearchableSelect.vue'
import SubjectTopicsPicker from '@/components/widgets/SubjectTopicsPicker.vue'
import HCaptchaWidget from '@/components/widgets/HCaptchaWidget.vue'
import { captchaRequired } from '@/lib/env'
import { CONTINUE_QUERY, firstPendingStep, parseStartQuery } from '@/lib/startQuery'
import type { CatalogOption, CourseLevel, SubjectTopics } from '@/types/api'

type StepId =
  | 'name'
  | 'goals'
  | 'primary-goal'
  | 'target-goal'
  | 'weekly-hours'
  | 'time-to-achieve'
  | 'course'
  | 'subject-topics'
  | 'focus'
  | 'account'

const onboarding = useOnboardingStore()
const auth = useAuthStore()
const ui = useUiStore()
const router = useRouter()
const route = useRoute()

const direction = ref<'forward' | 'back'>('forward')
const nameInput = ref<HTMLInputElement | null>(null)
// O card é quem rola (não a página): a cada passo o corpo volta ao topo.
const bodyEl = ref<HTMLElement | null>(null)

const email = ref('')
const birthDate = ref('')
const acceptedTerms = ref(false)
const password = ref('')
const passwordConfirmation = ref('')
const showPassword = ref(false)
const showPasswordConfirmation = ref(false)
const accountError = ref('')
const hcaptchaWidget = ref<InstanceType<typeof HCaptchaWidget> | null>(null)
const captchaToken = ref('')

const examTargetOptions = ref<CatalogOption[]>([])
const courseOptions = ref<CatalogOption[]>([])
const concursoOptions = ref<CatalogOption[]>([])
const enemSubjectsCatalog = ref<SubjectTopics[]>([])
const subjectOptions = ref<CatalogOption[]>([])
const catalogLoading = ref(false)

const goalOptions = PICKABLE_GOALS

// Dá pra marcar mais de um objetivo (tipo escolher vários idiomas no
// Duolingo), mas só configuramos o principal agora — os outros ficam
// guardados em `answers.goals` pra uma tela futura de "adicionar ambiente".
// Com um só selecionado, ele já é o principal sem precisar de um passo extra.
const effectivePrimaryGoal = computed<StudyGoal | null>(() =>
  onboarding.answers.goals.length === 1
    ? (onboarding.answers.goals[0] ?? null)
    : onboarding.answers.primaryGoal,
)

const hoursOptions = WEEKLY_HOURS_OPTIONS
const timeToAchieveOptions = TIME_TO_ACHIEVE_OPTIONS

// ENEM já é um objetivo conhecido — não faz sentido perguntar "tem uma prova
// específica em mente" pra quem já escolheu ENEM. Vestibular (específico),
// concurso, faculdade/pós e técnico ainda têm um processo seletivo próprio
// pra identificar.
const needsTargetGoal = computed(() => {
  const goal = effectivePrimaryGoal.value
  return (
    goal === 'vestibular' || goal === 'concurso' || goal === 'faculdade-pos' || goal === 'tecnico'
  )
})
// Curso técnico não deve aparecer pra quem mira faculdade/ENEM, e vice-versa
// — por isso o catálogo de cursos é filtrado por nível.
const needsCourse = computed(() => {
  const goal = effectivePrimaryGoal.value
  return goal === 'enem' || goal === 'vestibular' || goal === 'faculdade-pos' || goal === 'tecnico'
})
const courseLevel = computed<CourseLevel>(() =>
  effectivePrimaryGoal.value === 'tecnico' ? 'tecnico' : 'superior',
)
const needsSubjectTopics = computed(() => effectivePrimaryGoal.value === 'enem')
const needsConcursoGrade = computed(() => effectivePrimaryGoal.value === 'concurso')
// "Aprender por conta própria" e "Reforço escolar" não escolhem matérias: o conteúdo vem do Agent.
const isPersonalPlan = computed(() => isPersonalGoal(effectivePrimaryGoal.value))
const needsSubjects = computed(() => false)

// A sequência de passos muda conforme os objetivos escolhidos no passo 2 (e
// qual deles vira o principal) — cada objetivo carrega só as perguntas que
// fazem sentido pra ele.
const steps = computed<StepId[]>(() => {
  const list: StepId[] = ['name', 'goals']
  if (onboarding.answers.goals.length > 1) list.push('primary-goal')
  if (needsTargetGoal.value) list.push('target-goal')
  list.push('weekly-hours', 'time-to-achieve')
  if (needsCourse.value) list.push('course')
  if (needsSubjectTopics.value) list.push('subject-topics')
  else if (needsConcursoGrade.value || needsSubjects.value) list.push('focus')
  list.push('account')
  return list
})

// O passo salvo pode passar da lista (ex.: o passo "account" some ao entrar na conta). Sem isto o
// wizard caía no formulário de conta, nunca chegava ao "último" passo e o contador subia sem fim.
watch(
  () => [onboarding.step, steps.value.length] as const,
  ([step, length]) => {
    if (step > length - 1) onboarding.goToStep(length - 1)
  },
  { immediate: true },
)

const currentStepId = computed<StepId>(() => steps.value[onboarding.step] ?? 'account')
const isLastStep = computed(() => onboarding.step >= steps.value.length - 1)
const progressPct = computed(() => Math.round(((onboarding.step + 1) / steps.value.length) * 100))

const courseQuestion = computed(() => {
  switch (effectivePrimaryGoal.value) {
    case 'enem':
      return 'Qual curso você quer fazer depois do ENEM?'
    case 'vestibular':
      return 'Qual curso você pretende cursar?'
    case 'tecnico':
      return 'Qual curso técnico você está fazendo?'
    default:
      return 'Qual curso você está fazendo?'
  }
})
const courseHint = computed(() =>
  effectivePrimaryGoal.value === 'enem'
    ? 'Opcional — assim já vamos puxando conteúdo relacionado pra te manter animado(a).'
    : 'Procure e filtre pra achar rapidinho — isso ajusta todo o conteúdo pra você.',
)
async function loadExamTargets(): Promise<void> {
  if (!effectivePrimaryGoal.value) return
  catalogLoading.value = true
  examTargetOptions.value = await onboardingCatalog.examTargets(effectivePrimaryGoal.value)
  catalogLoading.value = false
}

async function loadCourseOptions(): Promise<void> {
  catalogLoading.value = true
  courseOptions.value = await onboardingCatalog.courses(courseLevel.value)
  catalogLoading.value = false
}

async function loadConcursoGrades(): Promise<void> {
  catalogLoading.value = true
  concursoOptions.value = await onboardingCatalog.concursoGrades()
  catalogLoading.value = false
}

async function loadEnemSubjects(): Promise<void> {
  catalogLoading.value = true
  enemSubjectsCatalog.value = await onboardingCatalog.enemSubjects()
  catalogLoading.value = false
}

async function loadSubjects(): Promise<void> {
  if (!effectivePrimaryGoal.value) return
  catalogLoading.value = true
  subjectOptions.value = await onboardingCatalog.subjects(effectivePrimaryGoal.value)
  catalogLoading.value = false
}

watch(currentStepId, async (id) => {
  if (id === 'target-goal' && onboarding.answers.hasTargetGoal) await loadExamTargets()
  if (id === 'course') await loadCourseOptions()
  if (id === 'subject-topics') await loadEnemSubjects()
  if (id === 'focus' && needsConcursoGrade.value) await loadConcursoGrades()
  if (id === 'focus' && needsSubjects.value) await loadSubjects()
})

watch(
  () => onboarding.answers.hasTargetGoal,
  async (value) => {
    if (value && currentStepId.value === 'target-goal') await loadExamTargets()
  },
)

function setHasTargetGoal(value: boolean): void {
  onboarding.setField('hasTargetGoal', value)
  if (!value) onboarding.setField('targetGoalOption', null)
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function isValidPastDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return !Number.isNaN(date.getTime()) && date.getTime() < Date.now()
}

const canAdvance = computed(() => {
  switch (currentStepId.value) {
    case 'name':
      return onboarding.answers.name.trim().length > 0
    case 'goals':
      return onboarding.answers.goals.length > 0
    case 'primary-goal':
      return onboarding.answers.primaryGoal !== null
    case 'target-goal':
      if (onboarding.answers.hasTargetGoal === null) return false
      return (
        onboarding.answers.hasTargetGoal === false || onboarding.answers.targetGoalOption !== null
      )
    case 'weekly-hours':
      return onboarding.answers.weeklyHours !== null
    case 'time-to-achieve':
      return onboarding.answers.timeToAchieve !== null
    case 'course':
      return effectivePrimaryGoal.value === 'enem' ? true : onboarding.answers.courseOption !== null
    case 'focus':
      return needsConcursoGrade.value ? onboarding.answers.focusOption !== null : true
    default:
      return true
  }
})

async function advance(): Promise<void> {
  if (!canAdvance.value) return

  if (isLastStep.value) {
    accountError.value = ''
    // Garante que o objetivo principal fique persistido mesmo quando só um
    // objetivo foi marcado (nesse caso o passo "primary-goal" nem aparece).
    if (onboarding.answers.primaryGoal !== effectivePrimaryGoal.value)
      onboarding.setField('primaryGoal', effectivePrimaryGoal.value)
    if (!isValidEmail(email.value)) {
      accountError.value = 'Informe um e-mail válido.'
      return
    }
    if (!isValidPastDate(birthDate.value)) {
      accountError.value = 'Informe uma data de nascimento válida.'
      return
    }
    if (password.value.length < 8) {
      accountError.value = 'A senha deve ter pelo menos 8 caracteres.'
      return
    }
    if (password.value !== passwordConfirmation.value) {
      accountError.value = 'As senhas não coincidem.'
      return
    }
    if (!acceptedTerms.value) {
      accountError.value = 'Você precisa aceitar os Termos de Uso e a Política de Privacidade.'
      return
    }
    if (captchaRequired && !captchaToken.value) {
      accountError.value = 'Confirme que você não é um robô.'
      return
    }
    const ok = await auth.register({
      name: onboarding.answers.name,
      email: email.value,
      password: password.value,
      passwordConfirmation: passwordConfirmation.value,
      birthDate: birthDate.value,
      acceptedTerms: acceptedTerms.value,
      captchaToken: captchaToken.value || undefined,
    })
    if (!ok) {
      accountError.value = auth.registerError
      hcaptchaWidget.value?.reset()
      captchaToken.value = ''
      return
    }
    // Logado, o resto é dentro do app. Com objetivo escolhido, o plano vai pra conta recém-criada
    // (PUT /study/plan); se pulou, o app abre o modal de objetivo pra terminar por lá.
    if (effectivePrimaryGoal.value) {
      const saved = await onboarding.finish(auth.user?.id ?? null)
      if (!saved) ui.toast('Conta criada, mas o plano não foi salvo ainda. Tentaremos de novo.')
    }
    void router.replace(isPersonalPlan.value ? '/agent' : '/dashboard')
    return
  }

  direction.value = 'forward'
  onboarding.goToStep(onboarding.step + 1)
  await focusFirstField()
}

// Etapas de objetivo são opcionais no cadastro: pular descarta as respostas dadas (menos o nome)
// e vai direto pra conta; o objetivo é configurado depois, dentro do app.
const canSkip = computed(() => currentStepId.value !== 'name' && currentStepId.value !== 'account')
async function skipPlan(): Promise<void> {
  const name = onboarding.answers.name
  const prefillEmail = onboarding.prefillEmail
  onboarding.reset()
  onboarding.setField('name', name)
  onboarding.prefillEmail = prefillEmail
  direction.value = 'forward'
  onboarding.goToStep(steps.value.length - 1)
  await focusFirstField()
}

async function back(): Promise<void> {
  direction.value = 'back'
  onboarding.goToStep(onboarding.step - 1)
  await focusFirstField()
}

async function focusFirstField(): Promise<void> {
  await nextTick()
  if (bodyEl.value) bodyEl.value.scrollTop = 0
  nameInput.value?.focus()
}

function handleTextEnter(): void {
  if (canAdvance.value) advance()
}

// Links das páginas públicas (?objetivo=&horas=&prazo=) só pré-selecionam em plano novo;
// nada sobrescreve respostas já dadas e a pessoa continua podendo trocar tudo.
// Rascunho salvo de antes pode ter objetivo que agora é "em breve" ou o antigo "reforço".
function dropUnavailableGoals(): void {
  const answers = onboarding.answers
  const goals: StudyGoal[] = [
    ...new Set(answers.goals.map((goal): StudyGoal => (goal === 'reforco' ? 'livre' : goal))),
  ].filter((goal) => !isComingSoonGoal(goal))
  if (goals.length === answers.goals.length && !answers.goals.includes('reforco')) return
  onboarding.setField('goals', goals)
  if (answers.primaryGoal && !goals.includes(answers.primaryGoal))
    onboarding.setField('primaryGoal', null)
}

function applyPublicPrefill(): void {
  const prefill = parseStartQuery(route.query)
  const answers = onboarding.answers
  if (onboarding.step !== 0 || answers.goals.length || answers.primaryGoal) return
  // Link antigo de "reforço" cai no Personalizado; objetivo "em breve" não pré-seleciona.
  const goal = prefill.goal === 'reforco' ? 'livre' : prefill.goal
  if (goal && !isComingSoonGoal(goal)) {
    onboarding.toggleGoal(goal)
    onboarding.setField('primaryGoal', goal)
  }
  if (prefill.weeklyHours && !answers.weeklyHours)
    onboarding.setField('weeklyHours', prefill.weeklyHours)
  if (prefill.timeToAchieve && !answers.timeToAchieve)
    onboarding.setField('timeToAchieve', prefill.timeToAchieve)
}

// Veio do "Seu começo" da home (/comecar?continuar=1): nome, objetivo, horas e prazo já
// estão no store; abre direto na primeira etapa que falta (prova, curso, foco ou a conta).
function resumeFromHome(): void {
  if (route.query[CONTINUE_QUERY] !== '1') return
  void router.replace({ query: { ...route.query, [CONTINUE_QUERY]: undefined } })
  if (onboarding.step !== 0) return
  const answers = onboarding.answers
  const answered = new Set<StepId>()
  if (answers.name.trim()) answered.add('name')
  if (answers.goals.length) answered.add('goals')
  if (answers.goals.length === 1 || answers.primaryGoal) answered.add('primary-goal')
  if (answers.weeklyHours) answered.add('weekly-hours')
  if (answers.timeToAchieve) answered.add('time-to-achieve')
  onboarding.goToStep(firstPendingStep(steps.value, answered))
}

onMounted(async () => {
  onboarding.restore()
  // Só chega aqui sem sessão (o router manda quem está logado pro app): plano de antes é descartado.
  if (onboarding.completed) onboarding.reset()
  dropUnavailableGoals()
  if (onboarding.prefillEmail) email.value = onboarding.prefillEmail
  applyPublicPrefill()
  resumeFromHome()
  if (currentStepId.value === 'target-goal' && onboarding.answers.hasTargetGoal)
    await loadExamTargets()
  if (currentStepId.value === 'course') await loadCourseOptions()
  if (currentStepId.value === 'subject-topics') await loadEnemSubjects()
  if (currentStepId.value === 'focus' && needsConcursoGrade.value) await loadConcursoGrades()
  if (currentStepId.value === 'focus' && needsSubjects.value) await loadSubjects()
  focusFirstField()
})
</script>

<template>
  <main id="conteudo-principal" class="onboarding-page" tabindex="-1">
    <div class="wizard">
      <div class="wizard-card">
        <div class="wizard-progress">
          <div class="wizard-progress-track">
            <div class="wizard-progress-fill" :style="{ width: `${progressPct}%` }" />
          </div>
          <span class="wizard-step-label"
            >Passo {{ onboarding.step + 1 }} de {{ steps.length }}</span
          >
        </div>
        <div ref="bodyEl" class="wizard-body">
          <Transition :name="direction === 'forward' ? 'step-forward' : 'step-back'" mode="out-in">
            <section v-if="currentStepId === 'name'" key="name" class="wizard-step">
              <p class="eyebrow">Vamos começar</p>
              <h1>Como podemos te chamar?</h1>
              <span class="wizard-hint"
                >Usamos isso pra deixar as conversas com a IA mais pessoais.</span
              >
              <input
                ref="nameInput"
                class="wizard-input"
                type="text"
                :value="onboarding.answers.name"
                placeholder="Seu nome"
                autocomplete="given-name"
                @input="onboarding.setField('name', ($event.target as HTMLInputElement).value)"
                @keydown.enter="handleTextEnter"
              />
            </section>

            <section v-else-if="currentStepId === 'goals'" key="goals" class="wizard-step">
              <p class="eyebrow">Objetivo</p>
              <h1>O que você está estudando agora, {{ onboarding.answers.name || 'tudo bem' }}?</h1>
              <span class="wizard-hint"
                >Pode marcar mais de um — dá pra estudar pra coisas diferentes ao mesmo tempo (tipo
                mais de um idioma no Duolingo). Por hora a gente configura só o seu foco principal;
                os outros ficam guardados pra você liberar depois, dentro do app.</span
              >
              <div class="choice-grid">
                <button
                  v-for="goal in goalOptions"
                  :key="goal.id"
                  type="button"
                  class="choice-card"
                  :class="{
                    selected: onboarding.answers.goals.includes(goal.id),
                    'is-soon': goal.comingSoon,
                  }"
                  :disabled="goal.comingSoon"
                  :data-testid="`goal-${goal.id}`"
                  @click="onboarding.toggleGoal(goal.id)"
                >
                  <i :class="['bi', goal.icon]" />
                  <span>{{ goal.label }}</span>
                  <small v-if="goal.hint && !goal.comingSoon" class="goal-hint">{{
                    goal.hint
                  }}</small>
                  <span v-if="goal.comingSoon" class="soon-badge">Em breve</span>
                  <i
                    v-if="onboarding.answers.goals.includes(goal.id)"
                    class="bi bi-check-circle-fill goal-check"
                  />
                </button>
              </div>
            </section>

            <section
              v-else-if="currentStepId === 'primary-goal'"
              key="primary-goal"
              class="wizard-step"
            >
              <p class="eyebrow">Foco principal</p>
              <h1>Qual desses é o seu foco principal agora?</h1>
              <span class="wizard-hint"
                >Os outros ficam salvos — você configura cada um quando quiser, sem perder esse
                aqui.</span
              >
              <div class="choice-list">
                <button
                  v-for="goalId in onboarding.answers.goals"
                  :key="goalId"
                  type="button"
                  class="choice-row"
                  :class="{ selected: onboarding.answers.primaryGoal === goalId }"
                  @click="onboarding.setField('primaryGoal', goalId)"
                >
                  {{ goalOptions.find((g) => g.id === goalId)?.label ?? goalId }}
                  <i class="bi bi-check-circle-fill" />
                </button>
              </div>
            </section>

            <section
              v-else-if="currentStepId === 'target-goal'"
              key="target-goal"
              class="wizard-step"
            >
              <p class="eyebrow">Meta específica</p>
              <h1>Tem alguma prova ou meta específica em mente?</h1>
              <span class="wizard-hint">Isso ajuda a priorizar o conteúdo certo pra você.</span>
              <div class="choice-grid choice-grid-yesno">
                <button
                  type="button"
                  class="choice-card"
                  :class="{ selected: onboarding.answers.hasTargetGoal === true }"
                  @click="setHasTargetGoal(true)"
                >
                  <i class="bi bi-check-circle" /><span>Sim</span>
                </button>
                <button
                  type="button"
                  class="choice-card"
                  :class="{ selected: onboarding.answers.hasTargetGoal === false }"
                  @click="setHasTargetGoal(false)"
                >
                  <i class="bi bi-x-circle" /><span>Não</span>
                </button>
              </div>
              <SearchableSelect
                v-if="onboarding.answers.hasTargetGoal"
                :options="examTargetOptions"
                :loading="catalogLoading"
                :model-value="onboarding.answers.targetGoalOption"
                placeholder="Pesquisar..."
                @update:model-value="onboarding.setField('targetGoalOption', $event)"
              />
            </section>

            <section
              v-else-if="currentStepId === 'weekly-hours'"
              key="weekly-hours"
              class="wizard-step"
            >
              <p class="eyebrow">Rotina</p>
              <h1>Quanto tempo você tem para estudar?</h1>
              <span class="wizard-hint"
                >Seu plano de estudos se encaixa no tempo que você realmente tem.</span
              >
              <div class="choice-grid choice-grid-hours">
                <button
                  v-for="hours in hoursOptions"
                  :key="hours.id"
                  type="button"
                  class="choice-card"
                  :class="{ selected: onboarding.answers.weeklyHours === hours.id }"
                  @click="onboarding.setField('weeklyHours', hours.id)"
                >
                  <strong>{{ hours.label }}</strong>
                  <small>{{ hours.hint }}</small>
                </button>
              </div>
            </section>

            <section
              v-else-if="currentStepId === 'time-to-achieve'"
              key="time-to-achieve"
              class="wizard-step"
            >
              <p class="eyebrow">Prazo</p>
              <h1>Quanto tempo você tem para atingir seu objetivo?</h1>
              <span class="wizard-hint"
                >Isso ajuda a calibrar o ritmo do seu plano de estudos.</span
              >
              <div class="choice-list">
                <button
                  v-for="time in timeToAchieveOptions"
                  :key="time.id"
                  type="button"
                  class="choice-row"
                  :class="{ selected: onboarding.answers.timeToAchieve === time.id }"
                  @click="onboarding.setField('timeToAchieve', time.id)"
                >
                  {{ time.label }}
                  <i class="bi bi-check-circle-fill" />
                </button>
              </div>
            </section>

            <section v-else-if="currentStepId === 'course'" key="course" class="wizard-step">
              <p class="eyebrow">Curso</p>
              <h1>{{ courseQuestion }}</h1>
              <span class="wizard-hint">{{ courseHint }}</span>
              <SearchableSelect
                :options="courseOptions"
                :loading="catalogLoading"
                show-group-filter
                :model-value="onboarding.answers.courseOption"
                placeholder="Pesquisar curso..."
                @update:model-value="onboarding.setField('courseOption', $event)"
              />
            </section>

            <section
              v-else-if="currentStepId === 'subject-topics'"
              key="subject-topics"
              class="wizard-step"
            >
              <p class="eyebrow">Pontos de atenção</p>
              <h1>Em quais matérias e assuntos do ENEM você sente mais dificuldade?</h1>
              <span class="wizard-hint"
                >Opcional, mas é o que mais ajuda a priorizar o conteúdo certo pra você.</span
              >
              <SubjectTopicsPicker
                :subjects="enemSubjectsCatalog"
                :loading="catalogLoading"
                :model-value="onboarding.answers.subjectTopics"
                @update:model-value="onboarding.setField('subjectTopics', $event)"
              />
            </section>

            <section v-else-if="currentStepId === 'focus'" key="focus" class="wizard-step">
              <template v-if="needsConcursoGrade">
                <p class="eyebrow">Foco</p>
                <h1>Qual a grade do concurso?</h1>
                <span class="wizard-hint"
                  >Procure e filtre pra achar rapidinho — isso ajusta todo o conteúdo pra
                  você.</span
                >
                <SearchableSelect
                  :options="concursoOptions"
                  :loading="catalogLoading"
                  show-group-filter
                  :model-value="onboarding.answers.focusOption"
                  placeholder="Pesquisar órgão ou estado..."
                  @update:model-value="onboarding.setField('focusOption', $event)"
                />
              </template>
              <template v-else>
                <p class="eyebrow">Prioridades</p>
                <h1>Quais matérias merecem mais atenção?</h1>
                <span class="wizard-hint"
                  >Opcional — escolha quantas quiser. Dá pra ajustar depois.</span
                >
                <div class="chip-grid">
                  <button
                    v-for="subject in subjectOptions"
                    :key="subject.id"
                    type="button"
                    class="chip"
                    :class="{ selected: onboarding.answers.subjects.includes(subject.id) }"
                    @click="onboarding.toggleSubject(subject.id)"
                  >
                    <i class="bi bi-check2" />
                    {{ subject.label }}
                  </button>
                </div>
              </template>
            </section>

            <section v-else key="account" class="wizard-step">
              <p class="eyebrow">Quase lá</p>
              <h1>Crie sua conta pra guardar esse plano</h1>
              <span class="wizard-hint"
                >Leva alguns segundos — e seu progresso fica salvo a partir daqui.</span
              >
              <form class="account-form" @submit.prevent="advance">
                <label for="onboarding-email">E-mail</label>
                <div class="input-control">
                  <i class="bi bi-envelope" aria-hidden="true" />
                  <input
                    id="onboarding-email"
                    v-model="email"
                    type="email"
                    autocomplete="email"
                    placeholder="voce@exemplo.com"
                  />
                </div>

                <label for="onboarding-birthdate">Data de nascimento</label>
                <div class="input-control">
                  <i class="bi bi-calendar-heart" aria-hidden="true" />
                  <input
                    id="onboarding-birthdate"
                    v-model="birthDate"
                    type="date"
                    autocomplete="bday"
                    :max="new Date().toISOString().slice(0, 10)"
                  />
                </div>

                <div class="form-grid">
                  <div>
                    <label for="onboarding-password">Senha</label>
                    <div class="input-control">
                      <i class="bi bi-lock" aria-hidden="true" />
                      <input
                        id="onboarding-password"
                        v-model="password"
                        :type="showPassword ? 'text' : 'password'"
                        autocomplete="new-password"
                        placeholder="Mínimo 8 caracteres"
                      />
                      <button
                        type="button"
                        :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
                        @click="showPassword = !showPassword"
                      >
                        <i class="bi" :class="showPassword ? 'bi-eye-slash' : 'bi-eye'" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label for="onboarding-password-confirmation">Confirmar senha</label>
                    <div class="input-control">
                      <i class="bi bi-shield-lock" aria-hidden="true" />
                      <input
                        id="onboarding-password-confirmation"
                        v-model="passwordConfirmation"
                        :type="showPasswordConfirmation ? 'text' : 'password'"
                        autocomplete="new-password"
                        placeholder="Repita a senha"
                      />
                      <button
                        type="button"
                        :aria-label="showPasswordConfirmation ? 'Ocultar senha' : 'Mostrar senha'"
                        @click="showPasswordConfirmation = !showPasswordConfirmation"
                      >
                        <i
                          class="bi"
                          :class="showPasswordConfirmation ? 'bi-eye-slash' : 'bi-eye'"
                        />
                      </button>
                    </div>
                  </div>
                </div>
                <label class="terms-check">
                  <input v-model="acceptedTerms" type="checkbox" />
                  <span class="terms-box" aria-hidden="true"><i class="bi bi-check-lg" /></span>
                  <span class="terms-text">
                    Li e concordo com os
                    <button type="button" @click.prevent="ui.openLegal('terms')">
                      Termos de Uso
                    </button>
                    e a
                    <button type="button" @click.prevent="ui.openLegal('privacy')">
                      Política de Privacidade e Cookies</button
                    >.
                  </span>
                </label>
                <HCaptchaWidget
                  ref="hcaptchaWidget"
                  @verified="captchaToken = $event"
                  @expired="captchaToken = ''"
                />
              </form>
            </section>
          </Transition>
        </div>

        <div class="wizard-footer">
          <small v-if="accountError" class="field-error" role="alert"
            ><i class="bi bi-exclamation-circle" /> {{ accountError }}</small
          >
          <button v-if="canSkip" type="button" class="skip-button" @click="skipPlan">
            Pular por agora — configuro meu objetivo depois, no app
          </button>

          <div class="wizard-actions">
            <button v-if="onboarding.step > 0" class="ghost-button" type="button" @click="back">
              <i class="bi bi-arrow-left" /> Voltar
            </button>
            <span v-else />
            <button
              class="primary-button"
              type="button"
              :disabled="!canAdvance || auth.isSubmitting"
              @click="advance"
            >
              {{
                auth.isSubmitting
                  ? 'Criando conta...'
                  : isLastStep
                    ? 'Criar minha conta'
                    : 'Continuar'
              }}
              <i v-if="!auth.isSubmitting" class="bi bi-arrow-right" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.onboarding-page {
  flex: 1;
  /* Sem min-height 0 o card cresce com o conteúdo e a página rola em vez do card. */
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px clamp(12px, 5vw, 56px) clamp(12px, 3vh, 32px);
}

.wizard {
  display: flex;
  flex-direction: column;
  width: min(600px, 100%);
  min-height: 0;
  max-height: 100%;
}

.wizard-progress {
  display: flex;
  flex: none;
  align-items: center;
  gap: 16px;
  padding: clamp(16px, 3vh, 26px) clamp(18px, 4vw, 40px) 0;
}

.wizard-progress-track {
  flex: 1;
  height: 6px;
  border-radius: 99px;
  background: var(--surface-2);
  overflow: hidden;
}

.wizard-progress-fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent-3), #f59e0b, #ff7a1a);
  transition: width 0.5s cubic-bezier(0.22, 1, 0.36, 1);
}

.wizard-step-label {
  flex: none;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
  white-space: nowrap;
}

.wizard-card {
  /* Borda em degradê azul → amarelo → laranja, sem mexer no fundo do cartão. */
  border: 1px solid transparent;
  border-radius: 22px;
  background:
    linear-gradient(var(--surface), var(--surface)) padding-box,
    linear-gradient(
        135deg,
        color-mix(in srgb, var(--accent-3) 60%, transparent),
        rgba(245, 158, 11, 0.55),
        rgba(255, 122, 26, 0.45)
      )
      border-box;
  box-shadow: 0 30px 70px color-mix(in srgb, var(--backdrop) 22%, transparent);
  /* Progresso no topo, botões embaixo e só o miolo rola. */
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: 100%;
  overflow: hidden;
}

.wizard-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: clamp(14px, 3vh, 28px) clamp(18px, 4vw, 40px);
}

.wizard-footer {
  flex: none;
  padding: 12px clamp(18px, 4vw, 40px) clamp(14px, 2.5vh, 22px);
  border-top: 1px solid var(--border);
}

.wizard-step {
  min-height: 0;
}

.eyebrow {
  text-transform: uppercase;
  letter-spacing: 0.18em;
  color: var(--accent);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
}

.wizard-step h1 {
  margin-top: 10px;
  font-family: Manrope, Inter, sans-serif;
  font-size: clamp(24px, 3.2vw, 32px);
  line-height: 1.15;
  letter-spacing: -0.03em;
}

.wizard-hint {
  display: block;
  margin-top: 12px;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
  line-height: 1.5;
}

.wizard-input {
  width: 100%;
  margin-top: 30px;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: calc(18px * var(--font-scale, 1));
  outline: 0;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.wizard-input:focus {
  border-color: var(--accent-2);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-2) 15%, transparent);
}

.choice-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 28px;
}

.choice-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--bg);
  color: var(--text);
  text-align: left;
  font-weight: 700;
  cursor: pointer;
  transition:
    border-color 0.2s,
    transform 0.2s,
    background-color 0.2s;
}

.goal-check {
  position: absolute;
  top: 14px;
  right: 14px;
  font-size: calc(16px * var(--font-scale, 1)) !important;
  color: var(--accent) !important;
}

.choice-card i {
  font-size: calc(22px * var(--font-scale, 1));
  color: var(--accent);
}

.choice-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}

.choice-card:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
.choice-card:disabled:hover {
  transform: none;
  border-color: var(--border);
}
.soon-badge {
  padding: 2px 9px;
  border: 1px dashed var(--border);
  border-radius: 99px;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.goal-hint {
  margin-top: -6px;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 600;
}
.choice-card.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--bg));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent);
}

.choice-grid-yesno {
  max-width: 320px;
}

.choice-grid-yesno .choice-card {
  flex-direction: row;
  align-items: center;
  justify-content: center;
}

.choice-grid-hours .choice-card {
  flex-direction: row;
  align-items: baseline;
  gap: 8px;
}

.choice-grid-hours strong {
  font-size: calc(17px * var(--font-scale, 1));
}

.choice-grid-hours small {
  color: var(--muted);
  font-weight: 600;
  font-size: calc(12px * var(--font-scale, 1));
}

.choice-list {
  display: grid;
  gap: 10px;
  margin-top: 28px;
}

.choice-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
  color: var(--text);
  font-weight: 700;
  font-size: calc(15px * var(--font-scale, 1));
  cursor: pointer;
  transition:
    border-color 0.2s,
    background-color 0.2s;
}

.choice-row:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}

.choice-row i {
  color: var(--accent);
  opacity: 0;
  transition: opacity 0.15s;
}

.choice-row.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--bg));
}

.choice-row.selected i {
  opacity: 1;
}

.chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 28px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 11px 16px;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: var(--bg);
  color: var(--muted);
  font-weight: 700;
  font-size: calc(13px * var(--font-scale, 1));
  cursor: pointer;
  transition:
    border-color 0.2s,
    color 0.2s,
    background-color 0.2s;
}

.chip i {
  font-size: calc(13px * var(--font-scale, 1));
  opacity: 0;
  color: var(--accent);
  transition: opacity 0.15s;
}

.chip.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--bg));
  color: var(--text);
}

.chip.selected i {
  opacity: 1;
}

.account-form {
  margin-top: 28px;
}

.account-form label {
  display: block;
  margin: 15px 0 7px;
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
}

.account-form label:first-of-type {
  margin-top: 0;
}

.input-control {
  position: relative;
  display: flex;
  align-items: center;
}

.input-control > i {
  position: absolute;
  left: 14px;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
  pointer-events: none;
}

.input-control input {
  width: 100%;
  height: 48px;
  padding: 0 42px;
  border: 1px solid var(--border);
  border-radius: 10px;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: calc(14px * var(--font-scale, 1));
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.input-control input:focus {
  border-color: var(--accent-2);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-2) 15%, transparent);
}

.input-control > button {
  position: absolute;
  right: 5px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

/* `.account-form` no seletor pra vencer o `.account-form label` genérico. */
.account-form .terms-check {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 18px 0 0;
  cursor: pointer;
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 600;
}

.terms-check input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.terms-box {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  flex: none;
  margin-top: 1px;
  border: 1.5px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: transparent;
  font-size: calc(13px * var(--font-scale, 1));
  transition:
    background-color 0.15s,
    border-color 0.15s;
}

.terms-check input:checked + .terms-box {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.terms-check input:focus-visible + .terms-box {
  outline: 2px solid var(--accent-2);
  outline-offset: 2px;
}

.terms-text {
  color: var(--muted);
  line-height: 1.5;
}

.terms-text button {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-weight: 700;
  cursor: pointer;
}

.terms-text button:hover {
  text-decoration: underline;
}

.field-error {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 14px;
  color: var(--danger);
  font-size: calc(12px * var(--font-scale, 1));
}

.wizard-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.ghost-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-weight: 700;
  font-size: calc(14px * var(--font-scale, 1));
  cursor: pointer;
}

.ghost-button:hover {
  color: var(--text);
}

.skip-button {
  display: block;
  margin: 0 auto 10px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
  text-decoration: underline;
  cursor: pointer;
}

.skip-button:hover {
  color: var(--text);
}

.step-forward-enter-active,
.step-forward-leave-active,
.step-back-enter-active,
.step-back-leave-active {
  transition:
    transform 0.26s ease,
    opacity 0.22s ease;
}

.step-forward-enter-from {
  opacity: 0;
  transform: translateX(28px);
}

.step-forward-leave-to {
  opacity: 0;
  transform: translateX(-28px);
}

.step-back-enter-from {
  opacity: 0;
  transform: translateX(-28px);
}

.step-back-leave-to {
  opacity: 0;
  transform: translateX(28px);
}

@media (max-width: 560px) {
  .wizard-card {
    border-radius: 18px;
  }

  .wizard-actions .primary-button {
    flex: 1;
    justify-content: center;
  }

  .choice-grid {
    grid-template-columns: 1fr;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }
}

/* Celular estreito (360 px): o texto longo do botão final não cabe com o "Voltar" ao lado. */
@media (max-width: 400px) {
  .wizard-progress,
  .wizard-body,
  .wizard-footer {
    padding-inline: 14px;
  }

  .wizard-actions {
    gap: 8px;
  }

  .wizard-actions .primary-button {
    min-width: 0;
    padding-inline: 12px;
    font-size: calc(14px * var(--font-scale, 1));
  }
}

/* Tela baixa (celular deitado, teclado aberto): menos respiro para sobrar espaço ao conteúdo. */
@media (max-height: 640px) {
  .wizard-step h1 {
    font-size: calc(22px * var(--font-scale, 1));
  }

  .choice-grid {
    margin-top: 16px;
    gap: 8px;
  }

  .choice-card {
    padding: 14px;
  }
}

/* Celular deitado: faixas de cima e de baixo comem metade da tela. Rodapé em uma linha só
   (pular ao lado dos botões) e progresso mais fino deixam o miolo com folga. */
@media (max-height: 500px) {
  .wizard-progress {
    padding-top: 10px;
  }

  .wizard-body {
    padding-block: 10px;
  }

  .wizard-footer {
    display: flex;
    align-items: center;
    gap: 12px;
    padding-block: 8px;
  }

  .skip-button {
    flex: 1;
    min-width: 0;
    margin: 0;
    text-align: left;
    font-size: calc(12px * var(--font-scale, 1));
  }

  .wizard-actions {
    flex: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .step-forward-enter-active,
  .step-forward-leave-active,
  .step-back-enter-active,
  .step-back-leave-active {
    transition: opacity 0.15s ease;
  }

  .step-forward-enter-from,
  .step-forward-leave-to,
  .step-back-enter-from,
  .step-back-leave-to {
    transform: none;
  }
}
</style>
