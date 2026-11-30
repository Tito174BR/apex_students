<script setup lang="ts">
// Aula do estudo guiado (BR-STUDY-013): de 5 a 8 páginas, cada uma com recuperação ativa (o aluno
// escreve de memória antes de ver a resposta), e 3 perguntas no fim para saber se absorveu. Só
// depois disso a etapa pode ser concluída (LearnView lê `${stepId}:done` das anotações da sessão).
import { computed, nextTick, ref } from 'vue'
import TutorMessageContent from '@/components/app/TutorMessageContent.vue'
import {
  ApiError,
  api,
  type StudyLessonPage,
  type StudyQuestion,
  type StudyQuizResult,
} from '@/lib/api'
import { useLearningStore } from '@/stores/learning'
import { useTutorStore } from '@/stores/tutor'
import { scrollParentToTop } from '@/lib/scroll'

const props = defineProps<{
  topicId: string
  stepId: string
  quizId: string
  pages: StudyLessonPage[]
  checks: StudyQuestion[]
  initialResult: StudyQuizResult | null
  /** Revisão rápida do bloco de questões: sem as perguntas finais; a última página conclui. */
  review?: boolean
  /** Assunto da aula: contexto da conversa com o tutor. */
  topic?: { id: string; topic: string; discipline: string }
}>()
const emit = defineEmits<{
  done: []
  /** Reportar a resposta esperada da página (com o que o aluno escreveu). */
  report: [pageIndex: number, recall: string]
}>()

/** O aluno só vê a resposta depois de tentar: poucas letras não é tentativa. */
const RECALL_MIN = 15
/** Leitura de estudo (~130 palavras/min) e uns 2 min e meio por "pare e pense". */
const WORDS_PER_MINUTE = 130
const RECALL_MINUTES = 2.5

type Stage = 'pages' | 'checks' | 'done'
const STATUS = {
  CORRECT: { label: 'Certa', icon: 'bi-check-circle-fill', tone: 'text-grow' },
  WRONG: { label: 'Errada', icon: 'bi-x-circle-fill', tone: 'text-danger' },
  SKIPPED: { label: 'Não sei', icon: 'bi-question-circle-fill', tone: 'text-muted' },
} as const

const learning = useLearningStore()
const notesOf = () => learning.sessions[props.topicId]?.notes
const read = (key: string) => notesOf()?.[`${props.stepId}:${key}`] ?? ''
function write(key: string, value: string): void {
  const notes = notesOf()
  if (notes) notes[`${props.stepId}:${key}`] = value
}

const clampPage = (value: number) => Math.min(Math.max(0, value), props.pages.length - 1)
const pageIndex = ref(clampPage(Number(read('page')) || 0))
const stage = ref<Stage>(read('done') ? 'done' : 'pages')
const result = ref<StudyQuizResult | null>(props.initialResult)
const answers = ref<Record<string, string>>({})
const grading = ref(false)
const error = ref('')

const root = ref<HTMLElement | null>(null)
const page = computed(() => props.pages[pageIndex.value]!)
const isLast = computed(() => pageIndex.value === props.pages.length - 1)
const recall = computed({
  get: () => read(`recall:${pageIndex.value}`),
  set: (value: string) => write(`recall:${pageIndex.value}`, value),
})
const revealed = computed(() => read(`revealed:${pageIndex.value}`) === '1')
const canReveal = computed(() => recall.value.trim().length >= RECALL_MIN)
// Página sem "pare e pense" (a IA pode não mandar a resposta) não trava o aluno.
const canContinue = computed(() => !page.value.answer || revealed.value)

const totalMinutes = computed(() => {
  const words = props.pages.reduce((sum, p) => sum + p.content.split(/\s+/).length, 0)
  return Math.round(words / WORDS_PER_MINUTE + props.pages.length * RECALL_MINUTES)
})
const allAnswered = computed(() => props.checks.every((q) => answers.value[q.id]))
const questionOf = (id: string) => props.checks.find((q) => q.id === id)

function goTo(index: number): void {
  pageIndex.value = clampPage(index)
  void nextTick(() => scrollParentToTop(root.value))
  write('page', String(pageIndex.value))
  learning.persist()
}
function reveal(): void {
  if (!canReveal.value) return
  write(`revealed:${pageIndex.value}`, '1')
  learning.persist()
}
// Tutor ao lado do "Mostrar a resposta": abre com a página (e, depois de revelar, a comparação
// entre o que o aluno escreveu e a resposta esperada) já escrita, sem enviar.
const tutor = useTutorStore()
function askTutor(): void {
  const title = page.value.title
  const draft = revealed.value
    ? `Na página "${title}", eu escrevi: "${recall.value.trim()}". A resposta esperada era: "${page.value.answer ?? ''}". Pode me explicar o que faltou ou o que errei?`
    : `Estou na página "${title}" e quero ajuda para entender: `
  tutor.openWithDraft(
    draft,
    props.topic
      ? { topicId: props.topic.id, topic: props.topic.topic, discipline: props.topic.discipline }
      : undefined,
  )
}

/** Alternativa marcada, com o texto; `null` = "Não sei". */
function chosenText(questionId: string, key: string | null): string {
  if (!key) return 'Não sei'
  const option = questionOf(questionId)?.options.find((o) => o.key === key)
  return `${key}) ${option?.text ?? ''}`.trim()
}

function next(): void {
  if (!canContinue.value) return
  if (isLast.value) {
    if (props.review || props.checks.length === 0) return finish()
    stage.value = 'checks'
    void nextTick(() => scrollParentToTop(root.value))
    return
  }
  goTo(pageIndex.value + 1)
}
function backToPages(): void {
  stage.value = 'pages'
  goTo(0)
}

function choose(questionId: string, key: string): void {
  answers.value = { ...answers.value, [questionId]: key }
}
async function submit(): Promise<void> {
  if (!allAnswered.value || grading.value) return
  grading.value = true
  error.value = ''
  try {
    result.value = await api.submitStudyChecks(props.quizId, answers.value)
  } catch (cause) {
    error.value =
      cause instanceof ApiError && cause.message
        ? cause.message
        : 'Não foi possível corrigir agora. Tente de novo em instantes.'
  } finally {
    grading.value = false
  }
}
function finish(): void {
  write('done', '1')
  learning.persist()
  stage.value = 'done'
  emit('done')
}
</script>

<template>
  <div ref="root" class="space-y-4" data-testid="guided-lesson-pages">
    <!-- Páginas -->
    <section v-if="stage === 'pages'" class="space-y-4" aria-labelledby="lesson-page-title">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-xs font-extrabold tracking-wide text-muted uppercase">
          Página {{ pageIndex + 1 }} de {{ pages.length }} · {{ review ? 'revisão' : 'aula' }} de
          cerca de {{ totalMinutes }} min
        </p>
        <div
          class="h-1.5 w-40 overflow-hidden rounded-full bg-border"
          role="progressbar"
          aria-label="Páginas da aula"
          aria-valuemin="1"
          :aria-valuemax="pages.length"
          :aria-valuenow="pageIndex + 1"
        >
          <div
            class="h-full rounded-full bg-accent transition-all"
            :style="{ width: `${((pageIndex + 1) / pages.length) * 100}%` }"
          />
        </div>
      </div>

      <article>
        <h3 id="lesson-page-title" class="text-base font-extrabold text-text">
          {{ page.title }}
        </h3>
        <div class="mt-3" data-testid="lesson-page-content">
          <TutorMessageContent :content="page.content" />
        </div>

        <div
          v-if="page.answer"
          class="mt-5 rounded-xl border border-dashed border-accent/50 bg-accent/5 p-3"
          data-testid="lesson-recall"
        >
          <label
            for="lesson-recall-input"
            class="block text-xs font-extrabold tracking-wide text-accent uppercase"
          >
            Escreva de memória, sem voltar ao texto
          </label>
          <textarea
            id="lesson-recall-input"
            v-model="recall"
            rows="4"
            :readonly="revealed"
            class="mt-2 w-full resize-y rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text outline-none focus:border-accent"
            placeholder="O que você lembra e acha que é a resposta?"
          />
          <div class="mt-2 flex flex-wrap items-center gap-3">
            <button
              v-if="!revealed"
              type="button"
              class="secondary-button compact"
              :disabled="!canReveal"
              data-testid="lesson-reveal"
              @click="reveal"
            >
              <i class="bi bi-eye" aria-hidden="true" /> Mostrar a resposta
            </button>
            <button
              type="button"
              class="secondary-button compact"
              data-testid="lesson-ask-tutor"
              @click="askTutor"
            >
              <i class="bi bi-chat-dots" aria-hidden="true" /> Perguntar ao tutor
            </button>
            <p v-if="!revealed && !canReveal" class="text-xs text-muted">
              Escreva ao menos algumas palavras para liberar a resposta: tentar lembrar é o que
              fixa.
            </p>
          </div>
          <div v-if="revealed" class="mt-3 border-t border-border pt-3" data-testid="lesson-answer">
            <div class="flex items-center justify-between gap-3">
              <p class="text-xs font-extrabold tracking-wide text-grow uppercase">
                Resposta esperada
              </p>
              <button
                type="button"
                class="cursor-pointer text-xs font-bold text-muted hover:text-danger"
                title="A resposta da IA está errada? Reporte para a equipe revisar."
                data-testid="lesson-report-answer"
                @click="emit('report', pageIndex, recall)"
              >
                <i class="bi bi-flag" aria-hidden="true" /> Reportar
              </button>
            </div>
            <div class="mt-1"><TutorMessageContent :content="page.answer" /></div>
          </div>
        </div>
      </article>

      <div class="flex items-center justify-between gap-3">
        <button
          type="button"
          class="secondary-button compact"
          :disabled="pageIndex === 0"
          data-testid="lesson-prev"
          @click="goTo(pageIndex - 1)"
        >
          <i class="bi bi-arrow-left" aria-hidden="true" /> Voltar
        </button>
        <button
          type="button"
          class="primary-button compact"
          :disabled="!canContinue"
          data-testid="lesson-next"
          @click="next"
        >
          {{ isLast ? (review ? 'Concluir a revisão' : 'Ir para as 3 perguntas') : 'Seguir' }}
          <i class="bi bi-arrow-right" aria-hidden="true" />
        </button>
      </div>
    </section>

    <!-- Perguntas de verificação -->
    <section v-else-if="stage === 'checks'" class="space-y-4" data-testid="lesson-checks">
      <div>
        <h3 class="text-base font-extrabold text-text">Agora, 3 perguntas para fixar</h3>
        <p class="mt-0.5 text-xs text-muted">
          Sem consultar as páginas. Se não souber, marque <em>Não sei</em>.
        </p>
      </div>

      <template v-if="!result">
        <form class="space-y-4" @submit.prevent="submit">
          <fieldset
            v-for="(question, index) in checks"
            :key="question.id"
            class="border-b border-border pb-5 last:border-b-0"
            :data-testid="`lesson-check-${question.id}`"
          >
            <legend class="sr-only">Pergunta {{ index + 1 }} de {{ checks.length }}</legend>
            <p class="text-sm font-bold text-text">
              <span class="text-muted">{{ index + 1 }}.</span> {{ question.prompt }}
            </p>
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
          <div class="flex items-center justify-between gap-3">
            <button type="button" class="secondary-button compact" @click="backToPages">
              <i class="bi bi-arrow-left" aria-hidden="true" /> Rever a aula
            </button>
            <button
              type="submit"
              class="primary-button compact"
              :disabled="!allAnswered || grading"
              :aria-busy="grading"
              data-testid="lesson-checks-submit"
            >
              {{ grading ? 'Corrigindo…' : 'Ver resultado' }}
            </button>
          </div>
        </form>
      </template>

      <template v-else>
        <div data-testid="lesson-checks-result">
          <h4 class="text-base font-extrabold text-text">
            Você acertou {{ result.summary.correct }} de {{ result.summary.total }}
          </h4>
          <ol class="mt-3 space-y-3">
            <li
              v-for="item in result.items"
              :key="item.id"
              class="border-b border-border/60 pb-3 last:border-b-0"
            >
              <p class="text-sm font-bold text-text">{{ questionOf(item.id)?.prompt }}</p>
              <p
                class="mt-1 flex items-center gap-1.5 text-xs font-bold"
                :class="STATUS[item.status].tone"
              >
                <i :class="['bi', STATUS[item.status].icon]" aria-hidden="true" />
                {{ STATUS[item.status].label }}
              </p>
              <p class="mt-1 text-xs text-text">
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
        </div>
        <div class="flex items-center justify-between gap-3">
          <button type="button" class="secondary-button compact" @click="backToPages">
            <i class="bi bi-arrow-left" aria-hidden="true" /> Rever a aula
          </button>
          <button
            type="button"
            class="primary-button compact"
            data-testid="lesson-finish"
            @click="finish"
          >
            <i class="bi bi-check2-circle" aria-hidden="true" /> Concluir o estudo guiado
          </button>
        </div>
      </template>
    </section>

    <!-- Concluído -->
    <section
      v-else
      class="rounded-2xl border border-grow/40 bg-grow/10 p-4 sm:p-5"
      role="status"
      data-testid="lesson-done"
    >
      <h3 class="flex items-center gap-2 text-base font-extrabold text-text">
        <i class="bi bi-check-circle-fill text-grow" aria-hidden="true" />
        {{ review ? 'Revisão concluída' : 'Estudo guiado concluído' }}
      </h3>
      <p v-if="review" class="mt-1 text-sm text-muted">
        Você revisou os pontos que errou. Siga para a próxima etapa.
      </p>
      <p v-else class="mt-1 text-sm text-muted">
        Você leu a aula, tentou lembrar de cada ponto e respondeu as perguntas. Agora pode concluir
        a etapa. Depois vêm as questões, para praticar.
      </p>
      <button type="button" class="secondary-button compact mt-3" @click="backToPages">
        <i class="bi bi-arrow-counterclockwise" aria-hidden="true" /> Rever a aula
      </button>
    </section>
  </div>
</template>
