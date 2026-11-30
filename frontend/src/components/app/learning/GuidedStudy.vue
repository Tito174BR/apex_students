<script setup lang="ts">
// Estudo guiado (BR-STUDY-013): a primeira etapa da sessão e a mais importante. Questionário de
// 5 a 10 perguntas gerado pela IA a partir do material do assunto, correção feita no servidor e
// uma aula que começa pelo que a pessoa errou. O aluno pode reportar qualquer questão.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { scrollParentToTop } from '@/lib/scroll'
import FileDropZone from '@/components/app/FileDropZone.vue'
import GuidedLesson from './GuidedLesson.vue'
import HeartsBadge from './HeartsBadge.vue'
import TutorMessageContent from '@/components/app/TutorMessageContent.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import {
  ApiError,
  api,
  type StudyLessonPage,
  type StudyQuestion,
  type StudyQuizResult,
  type StudyReportReason,
} from '@/lib/api'
import { useHeartsStore } from '@/stores/hearts'
import { useLearningStore } from '@/stores/learning'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{
  topicId: string
  stepId: string
  topic: { id: string; topic: string; discipline: string }
  /**
   * Bloco de questões da etapa 3: o mesmo questionário do estudo guiado, sem a aula. Cada resposta
   * é corrigida no servidor e o resultado entra no placar e no caderno de erros sozinho.
   */
  practice?: boolean
  /** Aquecimento da 2ª sessão em diante: como a prática, mas sem a revisão dos erros (BR-STUDY-015). */
  recall?: boolean
  /**
   * 2ª sessão em diante: id do questionário do aquecimento (já respondido). Não há questionário
   * inicial; vai direto ao conteúdo, com os pontos que a pessoa errou lá em primeiro lugar.
   */
  followQuizId?: string
}>()

type Phase = 'intro' | 'generating' | 'quiz' | 'result'
const REASONS: { value: StudyReportReason; label: string }[] = [
  { value: 'WRONG_ANSWER', label: 'A resposta correta está errada' },
  { value: 'UNCLEAR', label: 'O enunciado está confuso ou ambíguo' },
  { value: 'OFF_TOPIC', label: 'A questão não é sobre este assunto' },
  { value: 'OTHER', label: 'Outro problema' },
]

const learning = useLearningStore()
const hearts = useHeartsStore()
const ui = useUiStore()
const notes = computed(() => learning.sessions[props.topicId]?.notes ?? {})
const quizKey = `${props.stepId}:quiz`
const answersKey = `${props.stepId}:answers`
const guessKey = `${props.stepId}:guess`

const root = ref<HTMLElement | null>(null)
const phase = ref<Phase>('intro')
const quizId = ref('')
const questions = ref<StudyQuestion[]>([])
const answers = ref<Record<string, string>>({})
/** Prática: perguntas marcadas como "chutei"; se acertar, voltam para revisão. */
const guessed = ref<Record<string, boolean>>({})
const result = ref<StudyQuizResult | null>(null)
const grading = ref(false)
const error = ref('')
const lesson = ref('')
// Aula em páginas (5 a 8) + 3 perguntas finais; `lesson` (texto único) só existe em sessões antigas.
const pages = ref<StudyLessonPage[] | null>(null)
const checks = ref<StudyQuestion[]>([])
const checksResult = ref<StudyQuizResult | null>(null)
const lessonLoading = ref(false)
const lessonError = ref('')

const answered = computed(() => questions.value.filter((q) => answers.value[q.id]).length)
const allAnswered = computed(
  () => questions.value.length > 0 && answered.value === questions.value.length,
)
const noHearts = computed(() => hearts.empty)
const questionOf = (id: string) => questions.value.find((q) => q.id === id)
const indexOf = (id: string) => questions.value.findIndex((q) => q.id === id) + 1

function saveNote(key: string, value: string): void {
  const session = learning.sessions[props.topicId]
  if (session) session.notes[key] = value
}

function failure(cause: unknown): string {
  if (cause instanceof ApiError && cause.message) return cause.message
  return 'Não foi possível concluir agora. Tente de novo em instantes.'
}

/** Conteúdo direto, sem questionário: a aula é gerada/aberta a partir das respostas do aquecimento. */
const follow = ref(false)
async function openFollowUp(quizToFollow: string): Promise<void> {
  phase.value = 'generating'
  try {
    const quiz = await api.getStudyQuiz(quizToFollow)
    // Aquecimento ainda sem respostas: segue o fluxo normal, com o questionário inicial.
    if (!quiz.result) {
      phase.value = 'intro'
      return
    }
    follow.value = true
    quizId.value = quiz.id
    questions.value = quiz.questions
    result.value = quiz.result
    phase.value = 'result'
    if (quiz.pages && quiz.checks) {
      pages.value = quiz.pages
      checks.value = quiz.checks
      checksResult.value = quiz.checksResult
    } else void requestLesson()
  } catch {
    phase.value = 'intro'
  }
}

onMounted(async () => {
  const saved = notes.value[quizKey]
  if (!saved && props.followQuizId) return openFollowUp(props.followQuizId)
  if (!saved) return
  phase.value = 'generating'
  try {
    const quiz = await api.getStudyQuiz(saved)
    quizId.value = quiz.id
    questions.value = quiz.questions
    try {
      answers.value = JSON.parse(notes.value[answersKey] ?? '{}') as Record<string, string>
      guessed.value = JSON.parse(notes.value[guessKey] ?? '{}') as Record<string, boolean>
    } catch {
      answers.value = {}
      guessed.value = {}
    }
    if (quiz.result) {
      result.value = quiz.result
      phase.value = 'result'
      // Sessão que já tinha respondido antes: monta placar e caderno de erros a partir do que o
      // servidor guardou (idempotente: `${etapa}:scored` evita somar duas vezes).
      scoreBlock(quiz.result)
      if (quiz.pages && quiz.checks) {
        pages.value = quiz.pages
        checks.value = quiz.checks
        checksResult.value = quiz.checksResult
      } else if (quiz.lesson) {
        lesson.value = quiz.lesson
        markLegacyLessonDone()
      } else if (!props.recall && (!props.practice || quiz.result.weak.length)) void requestLesson()
    } else phase.value = 'quiz'
  } catch {
    // Questionário apagado ou de outra conta: recomeça do início.
    saveNote(quizKey, '')
    phase.value = 'intro'
  }
})

/**
 * O servidor aceita uma chamada de IA por conta de cada vez e, nestas rotas, já espera a anterior
 * (ex.: a aula que seguiu gerando depois de um F5) terminar antes de responder (REG-STUDY-003).
 * Isto só cobre o 429 que ainda pode vir passado o teto de espera do servidor.
 */
async function whenFree<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await call()
    } catch (cause) {
      const busy = cause instanceof ApiError && cause.code === 'AI_CALL_IN_PROGRESS'
      if (!busy || attempt >= 40) throw cause
      await new Promise((resolve) => setTimeout(resolve, 3_000))
    }
  }
}

async function start(): Promise<void> {
  error.value = ''
  phase.value = 'generating'
  try {
    const quiz = await whenFree(() => api.createStudyQuiz(props.topic, props.practice))
    quizId.value = quiz.id
    questions.value = quiz.questions
    answers.value = {}
    guessed.value = {}
    result.value = null
    lesson.value = ''
    pages.value = null
    checks.value = []
    checksResult.value = null
    saveNote(quizKey, quiz.id)
    saveNote(answersKey, '{}')
    saveNote(guessKey, '{}')
    hearts.set(quiz.hearts)
    phase.value = 'quiz'
    void nextTick(() => scrollParentToTop(root.value))
  } catch (cause) {
    error.value = failure(cause)
    if (cause instanceof ApiError && cause.code === 'AI_HEARTS_EMPTY') void hearts.load()
    phase.value = 'intro'
  }
}

function choose(questionId: string, key: string): void {
  answers.value = { ...answers.value, [questionId]: key }
  saveNote(answersKey, JSON.stringify(answers.value))
  // "Não sei" não é chute: desmarca, se estava marcado.
  if (key === 'SKIP' && guessed.value[questionId]) toggleGuess(questionId)
}

/** Alternativa marcada, com o texto; `null` = "Não sei". */
function chosenText(questionId: string, key: string | null): string {
  if (!key) return 'Não sei'
  const option = questionOf(questionId)?.options.find((o) => o.key === key)
  return `${key}) ${option?.text ?? ''}`.trim()
}

function toggleGuess(questionId: string): void {
  guessed.value = { ...guessed.value, [questionId]: !guessed.value[questionId] }
  saveNote(guessKey, JSON.stringify(guessed.value))
}

/**
 * Erros e "não sei" contam como erro; acerto marcado como chute volta para revisão. Vale para o
 * questionário do estudo guiado e para os blocos de prática: correção ativa e caderno de erros
 * partem do que o servidor corrigiu.
 */
function scoreBlock(graded: StudyQuizResult): void {
  const entry = (item: StudyQuizResult['items'][number], answeredCorrectly: boolean) => {
    const question = questionOf(item.id)
    const text = (key: string | null) =>
      key ? `${key}) ${question?.options.find((o) => o.key === key)?.text ?? ''}`.trim() : ''
    return {
      // Enunciado inteiro: a correção ativa e o caderno mostram a questão como foi feita.
      question: (question?.prompt ?? '').slice(0, 600),
      // A regra é a explicação do gabarito; a resposta dada e a certa vão separadas.
      rule: item.explanation.slice(0, 300),
      given: item.chosenKey ? text(item.chosenKey) : 'Não sei',
      correctAnswer: text(item.correctKey),
      answeredCorrectly,
    }
  }
  const missed = graded.items.filter((item) => item.status !== 'CORRECT')
  const guesses = graded.items.filter((item) => item.status === 'CORRECT' && guessed.value[item.id])
  learning.recordPracticeBlock(props.topicId, props.stepId, {
    total: graded.items.length,
    correct: graded.summary.correct,
    guessed: guesses.length,
    // Pré-teste (estudo guiado) e aquecimento ficam só no caderno; a nota vem dos blocos de prática.
    countsForProgress: Boolean(props.practice) && !props.recall,
    entries: [...missed.map((i) => entry(i, false)), ...guesses.map((i) => entry(i, true))],
  })
}

async function submit(): Promise<void> {
  if (!allAnswered.value || grading.value) return
  grading.value = true
  error.value = ''
  try {
    result.value = await api.submitStudyAnswers(quizId.value, answers.value)
    phase.value = 'result'
    scoreBlock(result.value)
    // Prática só pede revisão se houve erro (o servidor também não gasta IA sem pontos fracos).
    if (!props.recall && (!props.practice || result.value.weak.length)) void requestLesson()
    // O resultado e a aula aparecem abaixo do formulário: sobe para o começo.
    void nextTick(() => scrollParentToTop(root.value))
  } catch (cause) {
    error.value = failure(cause)
  } finally {
    grading.value = false
  }
}

// Aula antiga (texto único) não tem páginas nem perguntas: não trava a conclusão da etapa.
function markLegacyLessonDone(): void {
  saveNote(`${props.stepId}:done`, '1')
  learning.persist()
}

async function requestLesson(): Promise<void> {
  lessonLoading.value = true
  lessonError.value = ''
  try {
    const response = await whenFree(() => api.getStudyLesson(quizId.value, props.practice))
    if ('pages' in response) {
      pages.value = response.pages
      checks.value = response.checks
      checksResult.value = response.checksResult
      // Páginas e perguntas dentro do resultado: não deixa a tela parada embaixo.
      void nextTick(() => scrollParentToTop(root.value))
    } else {
      lesson.value = response.content
      markLegacyLessonDone()
    }
  } catch (cause) {
    lessonError.value = failure(cause)
  } finally {
    lessonLoading.value = false
  }
}

// --- Reportar questão ---------------------------------------------------------------
const reporting = ref('')
const reason = ref<StudyReportReason>('WRONG_ANSWER')
const comment = ref('')
const sendingReport = ref(false)
const reportError = ref('')

// Captura de tela opcional: colada (Ctrl+V) ou escolhida. O servidor confere o tipo pelo conteúdo;
// aqui só se barra o óbvio (tipo e 2 MB) para o aluno saber antes de enviar.
const SCREENSHOT_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const SCREENSHOT_MAX_BYTES = 2 * 1024 * 1024
const screenshot = ref<File | null>(null)
const screenshotUrl = ref('')
const screenshotError = ref('')

function clearScreenshot(): void {
  if (screenshotUrl.value) URL.revokeObjectURL(screenshotUrl.value)
  screenshot.value = null
  screenshotUrl.value = ''
}

function setScreenshot(file: File | null): void {
  screenshotError.value = ''
  if (!file) return
  if (!SCREENSHOT_TYPES.includes(file.type) || file.size > SCREENSHOT_MAX_BYTES) {
    screenshotError.value = 'A captura deve ser PNG, JPEG ou WEBP de até 2 MB.'
    return
  }
  clearScreenshot()
  screenshot.value = file
  // A prévia é só conforto: se o navegador não conseguir gerá-la, a imagem segue anexada.
  try {
    screenshotUrl.value = URL.createObjectURL(file)
  } catch {
    screenshotUrl.value = ''
  }
}

/** Cola imagem da área de transferência; texto colado segue normal no comentário. */
function onPaste(event: ClipboardEvent): void {
  const item = [...(event.clipboardData?.items ?? [])].find(
    (entry) => entry.kind === 'file' && entry.type.startsWith('image/'),
  )
  const file = item?.getAsFile()
  if (!file) return
  event.preventDefault()
  setScreenshot(file)
}

onBeforeUnmount(clearScreenshot)

// Texto que o aluno escreveu no "pare e pense" (só no reporte de página da aula).
const reportRecall = ref('')
const reportingPage = computed(() => reporting.value.startsWith('p'))
const PAGE_REASONS: { value: StudyReportReason; label: string }[] = [
  { value: 'WRONG_ANSWER', label: 'A resposta esperada da IA está errada' },
  { value: 'UNCLEAR', label: 'A explicação está confusa' },
  { value: 'OFF_TOPIC', label: 'Não é sobre este assunto' },
  { value: 'OTHER', label: 'Outro problema' },
]

function openReport(questionId: string, recallText = ''): void {
  reportRecall.value = recallText
  reporting.value = questionId
  reason.value = 'WRONG_ANSWER'
  comment.value = ''
  reportError.value = ''
  clearScreenshot()
  screenshotError.value = ''
}

async function sendReport(): Promise<void> {
  if (!reporting.value || sendingReport.value) return
  sendingReport.value = true
  reportError.value = ''
  try {
    await api.reportStudyQuestion(quizId.value, reporting.value, {
      reason: reason.value,
      comment: comment.value.trim() || undefined,
      recall: reportRecall.value.trim() || undefined,
      screenshot: screenshot.value ?? undefined,
    })
    reporting.value = ''
    clearScreenshot()
    ui.toast(
      reportingPage.value
        ? 'Obrigado! A equipe vai revisar essa resposta.'
        : 'Obrigado! A equipe vai revisar essa questão.',
    )
  } catch (cause) {
    reportError.value = failure(cause)
  } finally {
    sendingReport.value = false
  }
}

const STATUS = {
  CORRECT: { label: 'Certa', icon: 'bi-check-circle-fill', tone: 'text-grow' },
  WRONG: { label: 'Errada', icon: 'bi-x-circle-fill', tone: 'text-danger' },
  SKIPPED: { label: 'Não sei', icon: 'bi-question-circle-fill', tone: 'text-muted' },
} as const
</script>

<template>
  <div ref="root" class="space-y-5" data-testid="guided-study">
    <!-- Introdução -->
    <section v-if="phase === 'intro'" class="mx-auto max-w-xl py-6 text-center">
      <span
        class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent/12 text-2xl text-accent"
        aria-hidden="true"
        ><i class="bi bi-mortarboard"
      /></span>
      <h3 class="mt-4 text-xl font-extrabold text-text">
        {{
          recall
            ? 'O que ficou da última vez?'
            : practice
              ? 'Hora de praticar'
              : 'Vamos ver o que você já sabe'
        }}
      </h3>
      <p v-if="recall" class="mt-2 text-sm text-muted">
        Um questionário rápido sobre <strong class="text-text">{{ topic.topic }}</strong
        >, só com o que você já estudou, sem consultar nada. Responder de memória é o que fixa.
        Depois você escreve o que mais lembra e o que ainda não ficou claro.
      </p>
      <p v-else-if="practice" class="mt-2 text-sm text-muted">
        Questões novas sobre <strong class="text-text">{{ topic.topic }}</strong
        >, sem consulta e sem repetir as que você já viu. Marque <em>Chutei</em> quando acertar sem
        ter certeza: o app guarda essas para revisão. O que você errar já vai para o caderno de
        erros, com a regra certa.
      </p>
      <p v-else class="mt-2 text-sm text-muted">
        São perguntas sobre <strong class="text-text">{{ topic.topic }}</strong
        >, feitas a partir do seu material. Responda sem consultar: se não souber, marque
        <em>Não sei</em>. Depois você estuda o conteúdo começando pelo que errou e reforça o que já
        domina. A aula tem de 5 a 8 páginas (30 a 50 minutos), com um “pare e pense” em cada uma e 3
        perguntas no final.
      </p>
      <p v-if="error" role="alert" class="mt-4 text-sm text-danger">
        <i class="bi bi-exclamation-circle" aria-hidden="true" /> {{ error }}
      </p>
      <p class="mt-4 flex items-center justify-center gap-3 text-xs text-muted">
        <HeartsBadge /> Gerar o questionário gasta 1 coração (só quando há perguntas novas).
      </p>
      <button
        type="button"
        class="primary-button compact mt-5"
        :disabled="noHearts"
        data-testid="guided-start"
        @click="start"
      >
        <i class="bi bi-play-fill" aria-hidden="true" /> Começar o questionário
      </button>
    </section>

    <!-- Gerando: esqueleto -->
    <section
      v-else-if="phase === 'generating'"
      role="status"
      aria-busy="true"
      class="space-y-4"
      data-testid="guided-generating"
    >
      <p class="flex items-center gap-2 text-sm font-bold text-accent">
        <i class="bi bi-arrow-repeat animate-spin motion-reduce:animate-none" aria-hidden="true" />
        {{ followQuizId ? 'Abrindo o conteúdo…' : `Montando o questionário sobre ${topic.topic}…` }}
      </p>
      <div
        v-for="n in 3"
        :key="n"
        class="space-y-2 rounded-2xl border border-border bg-surface p-4"
      >
        <SkeletonBlock class="h-4 w-4/5" />
        <SkeletonBlock class="h-9 w-full" />
        <SkeletonBlock class="h-9 w-full" />
        <SkeletonBlock class="h-9 w-3/4" />
      </div>
    </section>

    <!-- Questionário -->
    <form v-else-if="phase === 'quiz'" class="space-y-4" @submit.prevent="submit">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-bold text-text">
          {{ answered }} de {{ questions.length }} respondidas
        </p>
        <div
          class="h-1.5 w-40 overflow-hidden rounded-full bg-border"
          role="progressbar"
          aria-label="Perguntas respondidas"
          aria-valuemin="0"
          :aria-valuemax="questions.length"
          :aria-valuenow="answered"
        >
          <div
            class="h-full rounded-full bg-accent transition-all"
            :style="{ width: `${(answered / Math.max(1, questions.length)) * 100}%` }"
          />
        </div>
      </div>

      <fieldset
        v-for="(question, index) in questions"
        :key="question.id"
        class="border-b border-border pb-5 last:border-b-0"
        :data-testid="`guided-question-${question.id}`"
      >
        <legend class="sr-only">Pergunta {{ index + 1 }} de {{ questions.length }}</legend>
        <div class="flex items-start justify-between gap-3">
          <p class="text-sm font-bold text-text">
            <span class="text-muted">{{ index + 1 }}.</span> {{ question.prompt }}
          </p>
          <span class="flex shrink-0 items-center gap-3">
            <!-- Chute: mesmo acertando, o ponto volta para revisão e não conta como domínio. -->
            <button
              type="button"
              class="cursor-pointer text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40"
              :class="guessed[question.id] ? 'text-accent' : 'text-muted hover:text-accent'"
              :aria-pressed="Boolean(guessed[question.id])"
              :disabled="answers[question.id] === 'SKIP'"
              title="Chutei ou não tenho certeza: se eu acertar, volta para revisão"
              :data-testid="`guided-guess-${question.id}`"
              @click="toggleGuess(question.id)"
            >
              <i
                :class="['bi', guessed[question.id] ? 'bi-dice-3-fill' : 'bi-dice-3']"
                aria-hidden="true"
              />
              Chute
            </button>
            <button
              type="button"
              class="cursor-pointer text-xs font-bold text-muted hover:text-danger"
              :data-testid="`guided-report-${question.id}`"
              @click="openReport(question.id)"
            >
              <i class="bi bi-flag" aria-hidden="true" /> Reportar
            </button>
          </span>
        </div>
        <div class="mt-3 grid gap-2">
          <label
            v-for="option in question.options"
            :key="option.key"
            class="flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition focus-within:border-accent"
            :class="
              answers[question.id] === option.key
                ? 'border-accent bg-accent/10 text-text'
                : 'border-border text-text hover:border-accent/50'
            "
          >
            <input
              type="radio"
              class="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
              :name="question.id"
              :value="option.key"
              :checked="answers[question.id] === option.key"
              @change="choose(question.id, option.key)"
            />
            <span class="min-w-0 break-words"
              ><strong class="text-muted">{{ option.key }})</strong> {{ option.text }}</span
            >
          </label>
          <label
            class="flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm transition focus-within:border-accent"
            :class="
              answers[question.id] === 'SKIP'
                ? 'border-accent bg-accent/10 text-text'
                : 'border-dashed border-border text-muted hover:border-accent/50'
            "
          >
            <input
              type="radio"
              class="h-4 w-4 shrink-0 accent-[var(--accent)]"
              :name="question.id"
              value="SKIP"
              :checked="answers[question.id] === 'SKIP'"
              @change="choose(question.id, 'SKIP')"
            />
            Não sei (sem chutar)
          </label>
        </div>
      </fieldset>

      <p v-if="error" role="alert" class="text-sm text-danger">{{ error }}</p>
      <button
        type="submit"
        class="primary-button compact"
        :disabled="!allAnswered || grading"
        :aria-busy="grading"
        data-testid="guided-submit"
      >
        <i
          class="bi"
          :class="grading ? 'bi-arrow-repeat animate-spin' : 'bi-check2-circle'"
          aria-hidden="true"
        />
        {{ grading ? 'Corrigindo…' : 'Ver resultado' }}
      </button>
    </form>

    <!-- Resultado + aula -->
    <template v-else-if="phase === 'result' && result">
      <!-- 2ª sessão em diante: sem questionário; só o foco que veio do aquecimento. -->
      <section v-if="follow" class="border-b border-border pb-5" data-testid="guided-focus">
        <h3 class="text-base font-extrabold text-text">Foco desta aula</h3>
        <ul v-if="result.weak.length" class="mt-2 flex flex-wrap gap-1.5">
          <li
            v-for="concept in result.weak"
            :key="concept"
            class="rounded-full border border-danger/40 bg-danger/10 px-2.5 py-0.5 text-xs text-text"
          >
            {{ concept }}
          </li>
        </ul>
        <p class="mt-2 text-xs text-muted">
          {{
            result.weak.length
              ? 'Você errou ou não soube estes pontos no aquecimento: as páginas deles vêm primeiro.'
              : 'Você foi bem no aquecimento: a aula segue a ordem normal, para aprofundar.'
          }}
        </p>
      </section>
      <section v-else class="border-b border-border pb-5" data-testid="guided-result">
        <h3 class="text-base font-extrabold text-text">
          Você acertou {{ result.summary.correct }} de {{ result.summary.total }}
        </h3>
        <p class="mt-0.5 text-xs text-muted">
          {{ result.summary.wrong }} erradas · {{ result.summary.skipped }} “não sei”. Errar faz
          parte: é por aí que você aprende.
        </p>
        <p v-if="practice" class="mt-2 text-xs text-muted" data-testid="practice-note">
          <i class="bi bi-check2-circle text-grow" aria-hidden="true" /> Já entrou no placar da
          sessão. Os erros e os acertos no chute foram para o caderno de erros, com a regra certa.
        </p>
        <div class="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <h4 class="text-xs font-extrabold tracking-wide text-danger uppercase">
              Vamos reforçar
            </h4>
            <ul v-if="result.weak.length" class="mt-2 flex flex-wrap gap-1.5">
              <li
                v-for="concept in result.weak"
                :key="concept"
                class="rounded-full border border-danger/40 bg-danger/10 px-2.5 py-0.5 text-xs text-text"
              >
                {{ concept }}
              </li>
            </ul>
            <p v-else class="mt-2 text-xs text-muted">Nada por enquanto. Muito bem!</p>
          </div>
          <div>
            <h4 class="text-xs font-extrabold tracking-wide text-grow uppercase">Você já sabe</h4>
            <ul v-if="result.strong.length" class="mt-2 flex flex-wrap gap-1.5">
              <li
                v-for="concept in result.strong"
                :key="concept"
                class="rounded-full border border-grow/40 bg-grow/10 px-2.5 py-0.5 text-xs text-text"
              >
                {{ concept }}
              </li>
            </ul>
            <p v-else class="mt-2 text-xs text-muted">Ainda sem pontos 100% certos.</p>
          </div>
        </div>

        <details class="group mt-4 border-t border-border pt-3" :open="practice">
          <summary
            class="flex cursor-pointer list-none items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase"
          >
            <i
              class="bi bi-chevron-right transition group-open:rotate-90 motion-reduce:transition-none"
              aria-hidden="true"
            />
            Ver a correção de cada pergunta
          </summary>
          <ol class="mt-3 space-y-3">
            <li
              v-for="item in result.items"
              :key="item.id"
              class="border-b border-border/60 pb-3 last:border-b-0"
            >
              <div class="flex items-start justify-between gap-3">
                <p class="text-sm font-bold text-text">
                  {{ indexOf(item.id) }}. {{ questionOf(item.id)?.prompt }}
                </p>
                <button
                  type="button"
                  class="shrink-0 cursor-pointer text-xs font-bold text-muted hover:text-danger"
                  :data-testid="`guided-report-${item.id}`"
                  @click="openReport(item.id)"
                >
                  <i class="bi bi-flag" aria-hidden="true" /> Reportar
                </button>
              </div>
              <p
                class="mt-1 flex items-center gap-1.5 text-xs font-bold"
                :class="STATUS[item.status].tone"
              >
                <i :class="['bi', STATUS[item.status].icon]" aria-hidden="true" />
                {{ STATUS[item.status].label }}
                <span v-if="guessed[item.id]" class="font-normal text-muted">· chute</span>
              </p>
              <p class="mt-1 text-xs text-text" :data-testid="`guided-chosen-${item.id}`">
                <span class="font-bold text-muted">Sua resposta:</span>
                {{ chosenText(item.id, item.chosenKey) }}
              </p>
              <p v-if="item.status !== 'CORRECT'" class="mt-0.5 text-xs text-text">
                <span class="font-bold text-muted">Resposta certa:</span>
                {{ chosenText(item.id, item.correctKey) }}
              </p>
              <p class="mt-1 text-xs text-muted">{{ item.explanation }}</p>
            </li>
          </ol>
        </details>
      </section>

      <section
        v-if="!recall && (!practice || result.weak.length)"
        aria-labelledby="guided-lesson-title"
        data-testid="guided-lesson"
      >
        <h3
          id="guided-lesson-title"
          class="flex items-center gap-2 text-base font-extrabold text-text"
        >
          <i class="bi bi-book text-accent" aria-hidden="true" />
          {{
            practice
              ? 'Revisão rápida dos seus erros'
              : follow
                ? 'Conteúdo novo, com foco no que você errou'
                : 'Sua aula, começando pelo que você errou'
          }}
        </h3>
        <div v-if="lessonLoading" role="status" aria-busy="true" class="mt-4 space-y-3">
          <p class="flex items-center gap-2 text-sm font-bold text-accent">
            <i
              class="bi bi-arrow-repeat animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            {{
              practice
                ? 'Montando a revisão rápida (1 a 3 páginas) dos seus erros…'
                : 'Montando a aula (5 a 8 páginas) a partir do seu material. Isso pode levar cerca de 1 minuto…'
            }}
          </p>
          <SkeletonBlock class="h-5 w-1/3" />
          <SkeletonBlock class="h-3 w-full" />
          <SkeletonBlock class="h-3 w-11/12" />
          <SkeletonBlock class="h-3 w-4/5" />
          <SkeletonBlock class="mt-4 h-5 w-1/4" />
          <SkeletonBlock class="h-3 w-full" />
          <SkeletonBlock class="h-3 w-2/3" />
        </div>
        <div v-else-if="lessonError" class="mt-3" role="alert">
          <p class="text-sm text-danger">{{ lessonError }}</p>
          <button type="button" class="secondary-button compact mt-2" @click="requestLesson">
            Tentar de novo
          </button>
        </div>
        <div v-else-if="pages && pages.length" class="mt-3">
          <GuidedLesson
            :topic-id="topicId"
            :step-id="stepId"
            :quiz-id="quizId"
            :pages="pages"
            :checks="checks"
            :initial-result="checksResult"
            :review="practice"
            :topic="topic"
            @report="(page, recallText) => openReport(`p${page}`, recallText)"
          />
        </div>
        <div v-else-if="lesson" class="mt-3">
          <TutorMessageContent :content="lesson" />
          <p class="mt-4 text-xs text-muted">
            Quando terminar de estudar, conclua a etapa. Depois vêm as questões, para praticar.
          </p>
        </div>
      </section>
    </template>

    <!-- Reportar questão -->
    <div
      v-if="reporting"
      class="fixed inset-0 z-[110] grid place-items-center bg-black/60 px-4"
      @mousedown.self="reporting = ''"
    >
      <form
        class="w-full max-w-md rounded-3xl border border-border bg-surface p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        data-testid="guided-report-dialog"
        @submit.prevent="sendReport"
        @paste="onPaste"
        @keydown.esc="reporting = ''"
      >
        <h3 id="report-title" class="text-lg font-extrabold text-text">
          {{ reportingPage ? 'Reportar resposta da IA' : 'Reportar questão' }}
        </h3>
        <p class="mt-1 text-sm text-muted">
          {{
            reportingPage
              ? 'Achou que a resposta esperada está errada? A equipe revisa, junto com o que você escreveu.'
              : 'Você tem direito de dizer que uma questão está errada. A equipe revisa o que chegar.'
          }}
        </p>
        <fieldset class="mt-4 space-y-2">
          <legend class="sr-only">Motivo</legend>
          <label
            v-for="item in reportingPage ? PAGE_REASONS : REASONS"
            :key="item.value"
            class="flex cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 text-sm text-text transition focus-within:border-accent"
          >
            <input
              v-model="reason"
              type="radio"
              class="h-4 w-4 accent-[var(--accent)]"
              name="report-reason"
              :value="item.value"
            />
            {{ item.label }}
          </label>
        </fieldset>
        <label
          for="report-comment"
          class="mt-4 block text-xs font-extrabold tracking-wide text-muted uppercase"
        >
          Quer explicar? (opcional)
        </label>
        <textarea
          id="report-comment"
          v-model="comment"
          rows="3"
          maxlength="500"
          class="mt-1 w-full resize-none rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text outline-none focus:border-accent"
        />
        <div class="mt-4" data-testid="guided-report-screenshot">
          <p class="text-xs font-extrabold tracking-wide text-muted uppercase">
            Captura de tela (opcional)
          </p>
          <div v-if="screenshot" class="mt-2 flex items-start gap-3">
            <img
              v-if="screenshotUrl"
              :src="screenshotUrl"
              alt="Captura de tela anexada"
              class="max-h-32 max-w-[60%] rounded-lg border border-border object-contain"
              data-testid="guided-report-preview"
            />
            <span v-else class="text-xs text-text">Imagem anexada.</span>
            <button
              type="button"
              class="cursor-pointer text-xs font-bold text-danger hover:underline"
              data-testid="guided-report-remove-screenshot"
              @click="clearScreenshot"
            >
              Remover
            </button>
          </div>
          <template v-else>
            <FileDropZone
              class="mt-2"
              plain
              compact
              accept="image/png,image/jpeg,image/webp"
              note="PNG, JPEG ou WEBP, até 2 MB"
              testid="guided-report-drop"
              input-testid="guided-report-file"
              @file="setScreenshot"
              @reject="screenshotError = $event"
            />
            <p class="mt-1 text-xs text-muted">
              <i class="bi bi-clipboard-image" aria-hidden="true" /> Ou cole a imagem com
              <kbd class="rounded border border-border px-1 font-mono">Ctrl</kbd> +
              <kbd class="rounded border border-border px-1 font-mono">V</kbd>.
            </p>
          </template>
          <p v-if="screenshotError" role="alert" class="mt-1 text-xs text-danger">
            {{ screenshotError }}
          </p>
        </div>
        <p v-if="reportError" role="alert" class="mt-2 text-xs text-danger">{{ reportError }}</p>
        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            class="cursor-pointer rounded-xl border border-border px-4 py-2 text-sm font-bold text-text"
            @click="reporting = ''"
          >
            Cancelar
          </button>
          <button
            type="submit"
            class="primary-button compact"
            :disabled="sendingReport"
            :aria-busy="sendingReport"
            data-testid="guided-report-send"
          >
            {{ sendingReport ? 'Enviando…' : 'Enviar reporte' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
