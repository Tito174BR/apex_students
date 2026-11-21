<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  useOnboardingStore,
  type StudyGoal,
  type WeeklyHours,
  type TimeToAchieve,
} from '@/stores/onboarding'
import { useAuthStore } from '@/stores/auth'
import { onboardingCatalog } from '@/lib/onboardingCatalog'
import SearchableSelect from '@/components/widgets/SearchableSelect.vue'
import SubjectTopicsPicker from '@/components/widgets/SubjectTopicsPicker.vue'
import HCaptchaWidget from '@/components/widgets/HCaptchaWidget.vue'
import type { CatalogOption, CourseLevel, SubjectTopics } from '@/types/api'
import { api } from '@/lib/api'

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
const router = useRouter()

const direction = ref<'forward' | 'back'>('forward')
const nameInput = ref<HTMLInputElement | null>(null)

const email = ref('')
const password = ref('')
const passwordConfirmation = ref('')
const showPassword = ref(false)
const showPasswordConfirmation = ref(false)
const accountError = ref('')
const captchaRequired = Boolean(import.meta.env.VITE_HCAPTCHA_SITE_KEY)
const hcaptchaWidget = ref<InstanceType<typeof HCaptchaWidget> | null>(null)
const captchaToken = ref('')

const examTargetOptions = ref<CatalogOption[]>([])
const courseOptions = ref<CatalogOption[]>([])
const concursoOptions = ref<CatalogOption[]>([])
const enemSubjectsCatalog = ref<SubjectTopics[]>([])
const catalogLoading = ref(false)

const goalOptions: Array<{ id: StudyGoal; label: string; icon: string }> = [
  { id: 'enem', label: 'ENEM', icon: 'bi-mortarboard' },
  {
    id: 'vestibular',
    label: 'Vestibular específico (FUVEST, UNESP...)',
    icon: 'bi-journal-bookmark',
  },
  { id: 'concurso', label: 'Concurso público', icon: 'bi-bank' },
  { id: 'faculdade-pos', label: 'Faculdade, pós, mestrado ou doutorado', icon: 'bi-building' },
  { id: 'tecnico', label: 'Curso técnico', icon: 'bi-tools' },
  { id: 'reforco', label: 'Reforço escolar', icon: 'bi-journal-text' },
  { id: 'livre', label: 'Aprender por conta própria', icon: 'bi-lightbulb' },
]

// Dá pra marcar mais de um objetivo (tipo escolher vários idiomas no
// Duolingo), mas só configuramos o principal agora — os outros ficam
// guardados em `answers.goals` pra uma tela futura de "adicionar ambiente".
// Com um só selecionado, ele já é o principal sem precisar de um passo extra.
const effectivePrimaryGoal = computed<StudyGoal | null>(() =>
  onboarding.answers.goals.length === 1
    ? (onboarding.answers.goals[0] ?? null)
    : onboarding.answers.primaryGoal,
)

const hoursOptions: Array<{ id: WeeklyHours; label: string; hint: string }> = [
  { id: 'ate3', label: 'Até 3h', hint: 'por semana' },
  { id: '3a7', label: '3h a 7h', hint: 'por semana' },
  { id: '7a14', label: '7h a 14h', hint: 'por semana' },
  { id: 'mais14', label: 'Mais de 14h', hint: 'por semana' },
]

const timeToAchieveOptions: Array<{ id: TimeToAchieve; label: string }> = [
  { id: 'menos1mes', label: 'Menos de 1 mês' },
  { id: '1a3meses', label: '1 a 3 meses' },
  { id: '3a6meses', label: '3 a 6 meses' },
  { id: '6a12meses', label: '6 meses a 1 ano' },
  { id: 'mais1ano', label: 'Mais de 1 ano' },
]

const subjectOptions = [
  'Matemática',
  'Português',
  'Redação',
  'Física',
  'Química',
  'Biologia',
  'História',
  'Geografia',
  'Inglês',
  'Filosofia e Sociologia',
]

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
const needsSubjects = computed(() => {
  const goal = effectivePrimaryGoal.value
  return goal === 'reforco' || goal === 'livre'
})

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

const currentStepId = computed<StepId>(() => steps.value[onboarding.step] ?? 'account')
const isLastStep = computed(() => onboarding.step === steps.value.length - 1)
const progressPct = computed(() => Math.round(((onboarding.step + 1) / steps.value.length) * 100))

const primaryGoalLabel = computed(
  () => goalOptions.find((g) => g.id === effectivePrimaryGoal.value)?.label ?? '',
)
const otherGoalsLabel = computed(() =>
  onboarding.answers.goals
    .filter((goal) => goal !== effectivePrimaryGoal.value)
    .map((goal) => goalOptions.find((g) => g.id === goal)?.label ?? goal)
    .join(', '),
)
const hoursLabel = computed(
  () => hoursOptions.find((h) => h.id === onboarding.answers.weeklyHours)?.label ?? '',
)
const timeToAchieveLabel = computed(
  () => timeToAchieveOptions.find((t) => t.id === onboarding.answers.timeToAchieve)?.label ?? '',
)
const targetGoalLabel = computed(
  () =>
    examTargetOptions.value.find((o) => o.id === onboarding.answers.targetGoalOption)?.label ?? '',
)
const courseLabel = computed(
  () => courseOptions.value.find((o) => o.id === onboarding.answers.courseOption)?.label ?? '',
)
const concursoGradeLabel = computed(
  () => concursoOptions.value.find((o) => o.id === onboarding.answers.focusOption)?.label ?? '',
)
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
const subjectTopicsSummary = computed(() =>
  Object.entries(onboarding.answers.subjectTopics).map(([subjectId, topicIds]) => {
    const subject = enemSubjectsCatalog.value.find((s) => s.id === subjectId)
    const subjectLabel = subject?.label ?? subjectId
    if (!topicIds.length) return subjectLabel
    const topicLabels = topicIds.map(
      (topicId) => subject?.topics.find((t) => t.id === topicId)?.label ?? topicId,
    )
    return `${subjectLabel} (${topicLabels.join(', ')})`
  }),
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

watch(currentStepId, async (id) => {
  if (id === 'target-goal' && onboarding.answers.hasTargetGoal) await loadExamTargets()
  if (id === 'course') await loadCourseOptions()
  if (id === 'subject-topics') await loadEnemSubjects()
  if (id === 'focus' && needsConcursoGrade.value) await loadConcursoGrades()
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
    if (password.value.length < 8) {
      accountError.value = 'A senha deve ter pelo menos 8 caracteres.'
      return
    }
    if (password.value !== passwordConfirmation.value) {
      accountError.value = 'As senhas não coincidem.'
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
      captchaToken: captchaToken.value,
    })
    if (!ok) {
      accountError.value = auth.registerError
      hcaptchaWidget.value?.reset()
      captchaToken.value = ''
      return
    }
    try {
      await api.updateProfile({
        name: onboarding.answers.name,
        preferences: onboarding.answers,
      })
    } catch {
      accountError.value =
        'Sua conta foi criada, mas não salvamos suas preferências. Tente novamente.'
      return
    }
    onboarding.finish()
    return
  }

  direction.value = 'forward'
  onboarding.goToStep(onboarding.step + 1)
  await focusFirstField()
}

async function back(): Promise<void> {
  direction.value = 'back'
  onboarding.goToStep(onboarding.step - 1)
  await focusFirstField()
}

async function focusFirstField(): Promise<void> {
  await nextTick()
  nameInput.value?.focus()
}

function handleTextEnter(): void {
  if (canAdvance.value) advance()
}

function goHome(): void {
  onboarding.reset()
  router.push('/')
}

onMounted(async () => {
  onboarding.restore()
  if (onboarding.completed) onboarding.reset()
  if (onboarding.prefillEmail) email.value = onboarding.prefillEmail
  if (currentStepId.value === 'target-goal' && onboarding.answers.hasTargetGoal)
    await loadExamTargets()
  if (currentStepId.value === 'course') await loadCourseOptions()
  if (currentStepId.value === 'subject-topics') await loadEnemSubjects()
  if (currentStepId.value === 'focus' && needsConcursoGrade.value) await loadConcursoGrades()
  focusFirstField()
})
</script>

<template>
  <main id="conteudo-principal" class="onboarding-page" tabindex="-1">
    <div v-if="!onboarding.completed" class="wizard">
      <div class="wizard-progress">
        <div class="wizard-progress-track">
          <div class="wizard-progress-fill" :style="{ width: `${progressPct}%` }" />
        </div>
        <span class="wizard-step-label">Passo {{ onboarding.step + 1 }} de {{ steps.length }}</span>
      </div>

      <div class="wizard-card">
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
              mais de um idioma no Duolingo). Por hora a gente configura só o seu foco principal; os
              outros ficam guardados pra você liberar depois, dentro do app.</span
            >
            <div class="choice-grid">
              <button
                v-for="goal in goalOptions"
                :key="goal.id"
                type="button"
                class="choice-card"
                :class="{ selected: onboarding.answers.goals.includes(goal.id) }"
                @click="onboarding.toggleGoal(goal.id)"
              >
                <i :class="['bi', goal.icon]" />
                <span>{{ goal.label }}</span>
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
            <span class="wizard-hint">Isso ajuda a calibrar o ritmo do seu plano de estudos.</span>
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
                >Procure e filtre pra achar rapidinho — isso ajusta todo o conteúdo pra você.</span
              >
              <SearchableSelect
                :options="concursoOptions"
                :loading="catalogLoading"
                show-group-filter
                :model-value="onboarding.answers.focusOption"
                placeholder="Pesquisar cargo ou órgão..."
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
                  :key="subject"
                  type="button"
                  class="chip"
                  :class="{ selected: onboarding.answers.subjects.includes(subject) }"
                  @click="onboarding.toggleSubject(subject)"
                >
                  <i class="bi bi-check2" />
                  {{ subject }}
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
                      <i class="bi" :class="showPasswordConfirmation ? 'bi-eye-slash' : 'bi-eye'" />
                    </button>
                  </div>
                </div>
              </div>
              <HCaptchaWidget
                ref="hcaptchaWidget"
                @verified="captchaToken = $event"
                @expired="captchaToken = ''"
              />
              <small v-if="accountError" class="field-error"
                ><i class="bi bi-exclamation-circle" /> {{ accountError }}</small
              >
            </form>
          </section>
        </Transition>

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

    <div v-else class="wizard-success">
      <span class="success-badge"><i class="bi bi-patch-check-fill" /></span>
      <p class="eyebrow">Tudo pronto</p>
      <h1>Valeu, {{ onboarding.answers.name }}! Seu plano já está tomando forma.</h1>
      <ul class="success-summary">
        <li v-if="primaryGoalLabel">
          <i class="bi bi-check2-circle" /> Foco principal: {{ primaryGoalLabel }}
        </li>
        <li v-if="otherGoalsLabel">
          <i class="bi bi-hourglass-split" /> Também quer estudar (configure quando quiser):
          {{ otherGoalsLabel }}
        </li>
        <li v-if="targetGoalLabel">
          <i class="bi bi-check2-circle" /> Mirando em: {{ targetGoalLabel }}
        </li>
        <li v-if="courseLabel"><i class="bi bi-check2-circle" /> Curso: {{ courseLabel }}</li>
        <li v-if="hoursLabel"><i class="bi bi-check2-circle" /> {{ hoursLabel }} por semana</li>
        <li v-if="timeToAchieveLabel">
          <i class="bi bi-check2-circle" /> Prazo: {{ timeToAchieveLabel }}
        </li>
        <li v-if="concursoGradeLabel">
          <i class="bi bi-check2-circle" /> Grade: {{ concursoGradeLabel }}
        </li>
        <li v-if="subjectTopicsSummary.length">
          <i class="bi bi-check2-circle" /> Pontos de atenção:
          {{ subjectTopicsSummary.join('; ') }}
        </li>
        <li v-if="onboarding.answers.subjects.length">
          <i class="bi bi-check2-circle" /> Prioridades:
          {{ onboarding.answers.subjects.join(', ') }}
        </li>
      </ul>
      <RouterLink to="/" class="primary-button" @click="onboarding.reset()">
        Ir para a plataforma <i class="bi bi-arrow-right" />
      </RouterLink>
      <button type="button" class="ghost-button" @click="goHome">Recomeçar depois</button>
    </div>
  </main>
</template>

<style scoped>
.onboarding-page {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px clamp(20px, 5vw, 56px) 64px;
}

.wizard,
.wizard-success {
  width: min(600px, 100%);
}

.wizard-progress {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
  padding: 0 4px;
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
  background: linear-gradient(90deg, var(--accent-3), var(--accent));
  transition: width 0.35s ease;
}

.wizard-step-label {
  flex: none;
  color: var(--muted);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.wizard-card {
  border: 1px solid var(--border);
  border-radius: 22px;
  background: var(--surface);
  box-shadow: 0 30px 70px color-mix(in srgb, var(--backdrop) 22%, transparent);
  padding: clamp(28px, 4vw, 44px);
}

.wizard-step {
  min-height: 260px;
}

.eyebrow {
  text-transform: uppercase;
  letter-spacing: 0.18em;
  color: var(--accent);
  font-size: 12px;
  font-weight: 800;
}

.wizard-step h1 {
  margin-top: 10px;
  font-size: clamp(24px, 3.2vw, 32px);
  line-height: 1.15;
  letter-spacing: -0.03em;
}

.wizard-hint {
  display: block;
  margin-top: 12px;
  color: var(--muted);
  font-size: 14px;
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
  font-size: 18px;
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
  font-size: 16px !important;
  color: var(--accent) !important;
}

.choice-card i {
  font-size: 22px;
  color: var(--accent);
}

.choice-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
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
  font-size: 17px;
}

.choice-grid-hours small {
  color: var(--muted);
  font-weight: 600;
  font-size: 12px;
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
  font-size: 15px;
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
  font-size: 13px;
  cursor: pointer;
  transition:
    border-color 0.2s,
    color 0.2s,
    background-color 0.2s;
}

.chip i {
  font-size: 13px;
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
  font-size: 12px;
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
  font-size: 14px;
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
  font-size: 14px;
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

.field-error {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 14px;
  color: var(--danger);
  font-size: 12px;
}

.wizard-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 36px;
}

.ghost-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
}

.ghost-button:hover {
  color: var(--text);
}

.wizard-success {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  border: 1px solid var(--border);
  border-radius: 22px;
  background: var(--surface);
  box-shadow: 0 30px 70px color-mix(in srgb, var(--backdrop) 22%, transparent);
  padding: clamp(32px, 5vw, 52px);
}

.success-badge {
  display: grid;
  place-items: center;
  width: 84px;
  height: 84px;
  margin-bottom: 20px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--detail) 16%, var(--surface));
  color: var(--detail);
  font-size: 38px;
  box-shadow: 0 0 0 10px color-mix(in srgb, var(--detail) 8%, transparent);
}

.wizard-success h1 {
  margin-top: 10px;
  font-size: clamp(24px, 3.2vw, 34px);
  letter-spacing: -0.03em;
  line-height: 1.2;
}

.success-summary {
  display: grid;
  gap: 10px;
  margin: 26px 0 34px;
  padding: 0;
  list-style: none;
  color: var(--muted);
  font-size: 14px;
  text-align: left;
}

.success-summary li {
  display: flex;
  align-items: center;
  gap: 10px;
}

.success-summary i {
  color: var(--detail);
}

.wizard-success .ghost-button {
  margin-top: 16px;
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
  .choice-grid {
    grid-template-columns: 1fr;
  }

  .form-grid {
    grid-template-columns: 1fr;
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
