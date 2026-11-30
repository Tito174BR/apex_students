<script setup lang="ts">
// Conduz o diagnóstico inicial de um assunto: intro → quiz → resultado. O
// frontend coleta as respostas e mostra o que o backend decidiu; nenhum
// limiar de posicionamento mora aqui. As respostas do diagnóstico NÃO vão
// pro caderno de erros (o aluno ainda não estudou o assunto).
import { nextTick, ref, watch } from 'vue'
import DiagnosticIntro from './DiagnosticIntro.vue'
import DiagnosticQuiz from './DiagnosticQuiz.vue'
import DiagnosticResult from './DiagnosticResult.vue'
import { ApiError } from '@/lib/api'
import { useHeartsStore } from '@/stores/hearts'
import { useLearningStore } from '@/stores/learning'
import { buildDiagnosticAnswers, type QuizResponse } from '@/lib/diagnosticAnswers'
import type { DiagnosticQuestion, EntryPoint } from '@/types/api'

const props = defineProps<{ topicId: string; topic: string }>()
const emit = defineEmits<{ start: [] }>()

const learning = useLearningStore()
const stage = ref<'intro' | 'quiz' | 'result'>('intro')
const busy = ref<'questions' | 'never-seen' | null>(null)
const submitting = ref(false)
const questionsFailed = ref(false)
const error = ref('')
const questions = ref<DiagnosticQuestion[]>([])
const responses = ref<QuizResponse[]>([])
const root = ref<HTMLElement | null>(null)

// Foco no título de cada etapa quando ela muda (F4).
watch(stage, async () => {
  await nextTick()
  root.value?.querySelector<HTMLElement>('[data-stage-title]')?.focus()
})

async function startQuiz(): Promise<void> {
  busy.value = 'questions'
  error.value = ''
  try {
    questions.value = await learning.loadDiagnosticQuestions(props.topicId)
    responses.value = questions.value.map(() => ({ choice: null, guessed: false }))
    stage.value = 'quiz'
  } catch (failure) {
    questionsFailed.value = true
    if (failure instanceof ApiError && failure.code === 'AI_HEARTS_EMPTY') {
      error.value = failure.message
      void useHeartsStore().load()
    } else if (failure instanceof ApiError && failure.code === 'AI_CALL_IN_PROGRESS') {
      error.value = 'Já há uma resposta de IA sendo gerada. Espere terminar e tente de novo.'
    }
  } finally {
    busy.value = null
  }
}

async function neverSeen(): Promise<void> {
  busy.value = 'never-seen'
  error.value = ''
  try {
    await learning.declareNeverSeen(props.topicId)
    questions.value = []
    responses.value = []
    stage.value = 'result'
  } catch {
    error.value = 'Não deu pra registrar agora. Você pode pular e começar a sessão.'
  } finally {
    busy.value = null
  }
}

function skip(): void {
  learning.skipDiagnostic(props.topicId)
  emit('start')
}

async function finishQuiz(): Promise<void> {
  submitting.value = true
  error.value = ''
  try {
    await learning.submitDiagnostic(props.topicId, {
      kind: 'ANSWERED',
      answers: buildDiagnosticAnswers(questions.value, responses.value),
    })
    stage.value = 'result'
  } catch {
    error.value = 'Não deu pra ver o resultado agora. Tente de novo ou pule o diagnóstico.'
  } finally {
    submitting.value = false
  }
}

function choose(entry: EntryPoint): void {
  learning.chooseEntry(props.topicId, entry)
}
</script>

<template>
  <section
    ref="root"
    class="rounded-[18px] border border-border bg-surface px-5 py-8 sm:px-8 sm:py-10"
    aria-label="Diagnóstico inicial"
  >
    <DiagnosticIntro
      v-if="stage === 'intro'"
      :topic="topic"
      :busy="busy"
      :questions-failed="questionsFailed"
      :error="error"
      @start="startQuiz"
      @never-seen="neverSeen"
      @skip="skip"
    />
    <template v-else-if="stage === 'quiz'">
      <DiagnosticQuiz
        v-model:responses="responses"
        :questions="questions"
        :submitting="submitting"
        :error="error"
        @finish="finishQuiz"
      />
      <p v-if="error" class="mt-3 text-center">
        <button
          type="button"
          class="cursor-pointer text-sm font-bold text-muted hover:text-text"
          @click="skip"
        >
          Pular o diagnóstico
        </button>
      </p>
    </template>
    <DiagnosticResult
      v-else-if="learning.diagnosticFor(topicId)?.placement"
      :placement="learning.diagnosticFor(topicId)!.placement!"
      :chosen-entry="learning.diagnosticFor(topicId)!.chosenEntry"
      :questions="questions"
      :responses="responses"
      @choose="choose"
      @start="emit('start')"
    />
  </section>
</template>
