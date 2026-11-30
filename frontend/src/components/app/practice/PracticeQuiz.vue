<script setup lang="ts">
// Quiz individual com o material do próprio aluno. Diferente do diagnóstico,
// aqui é prática: a correção vem logo depois de cada resposta, com o "por
// quê". "Não sei" e "Chutei" seguem a mesma ideia — ensinar, não passar.
// Não mexe no progresso (docs/pedagogia/formatos.md).
import { computed, nextTick, ref, watch } from 'vue'
import { buildQuizRound, seededRandom, type PracticePair, type QuizItem } from '@/lib/practiceDeck'

const props = defineProps<{ pairs: PracticePair[]; topicName: (topicId: string) => string }>()
const emit = defineEmits<{ exit: [] }>()

interface Answer {
  choice: number | 'DONT_KNOW'
  guessed: boolean
}

const round = ref<QuizItem[]>([])
const answers = ref<Answer[]>([])
const index = ref(0)
const choice = ref<number | 'DONT_KNOW' | null>(null)
const guessed = ref(false)
const confirmed = ref(false)
const title = ref<HTMLElement | null>(null)

function newRound(): void {
  round.value = buildQuizRound(props.pairs, seededRandom(Date.now()))
  answers.value = []
  index.value = 0
  resetQuestion()
}

function resetQuestion(): void {
  choice.value = null
  guessed.value = false
  confirmed.value = false
}

const item = computed(() => round.value[index.value] ?? null)
const finished = computed(
  () => round.value.length > 0 && answers.value.length === round.value.length,
)
const isCorrect = computed(() => choice.value === item.value?.correctIndex)
const groupName = computed(() => `quiz-${index.value}`)

function pick(value: number | 'DONT_KNOW'): void {
  if (confirmed.value) return
  choice.value = value
  if (value === 'DONT_KNOW') guessed.value = false
}

function confirm(): void {
  if (choice.value === null) return
  confirmed.value = true
  answers.value.push({ choice: choice.value, guessed: guessed.value })
}

function next(): void {
  index.value += 1
  resetQuestion()
}

const summary = computed(() => {
  let sure = 0
  let lucky = 0
  const review: QuizItem[] = []
  answers.value.forEach((answer, i) => {
    const quizItem = round.value[i]!
    const right = answer.choice === quizItem.correctIndex
    if (right && !answer.guessed) sure += 1
    else {
      if (right) lucky += 1
      review.push(quizItem)
    }
  })
  return { sure, lucky, review }
})

watch(index, async () => {
  await nextTick()
  title.value?.focus()
})

newRound()

const KEYS = ['A', 'B', 'C', 'D']
</script>

<template>
  <div class="mx-auto max-w-2xl">
    <!-- Resultado -->
    <div v-if="finished" class="flex flex-col gap-5">
      <div class="text-center">
        <span
          class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-pop/20 text-2xl text-pop-2"
          aria-hidden="true"
        >
          <i class="bi bi-patch-check" />
        </span>
        <h2
          ref="title"
          tabindex="-1"
          class="mt-3 text-lg font-extrabold text-text outline-none"
          data-stage-title
        >
          Rodada concluída
        </h2>
        <p class="mt-1 text-sm text-muted">
          {{ summary.sure }} de {{ round.length }} com certeza<template v-if="summary.lucky">
            · {{ summary.lucky }} no chute</template
          >. É só treino — não muda seu progresso.
        </p>
      </div>

      <div v-if="summary.review.length" class="rounded-xl border border-border bg-bg p-4">
        <p class="text-sm font-extrabold text-text">Vale revisar ({{ summary.review.length }})</p>
        <p class="text-xs text-muted">Erros, "não sei" e acertos no chute.</p>
        <ul class="mt-3 space-y-3">
          <li v-for="reviewItem in summary.review" :key="reviewItem.pair.id" class="text-sm">
            <p class="font-bold text-text">{{ reviewItem.pair.prompt }}</p>
            <p class="mt-0.5 text-muted">
              <i class="bi bi-arrow-return-right text-accent" aria-hidden="true" />
              {{ reviewItem.pair.answer }}
            </p>
          </li>
        </ul>
      </div>

      <div class="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          class="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm font-bold text-text transition hover:border-accent/50"
          @click="emit('exit')"
        >
          Voltar
        </button>
        <button type="button" class="primary-button compact" @click="newRound">
          <i class="bi bi-arrow-repeat" aria-hidden="true" /> Nova rodada
        </button>
      </div>
    </div>

    <!-- Questão -->
    <template v-else-if="item">
      <div class="flex items-center justify-between gap-3 text-xs font-bold text-muted">
        <span>{{ index + 1 }} de {{ round.length }}</span>
        <span class="truncate rounded-full bg-surface-2 px-2 py-0.5">
          {{ topicName(item.pair.topicId) }} ·
          {{ item.pair.source === 'erro' ? 'Caderno de erros' : 'Sua teoria' }}
        </span>
      </div>
      <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <div
          class="h-full rounded-full bg-accent transition-[width] duration-300"
          :style="{ width: `${((index + 1) / round.length) * 100}%` }"
        />
      </div>

      <p
        class="mt-5 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
      >
        {{
          item.pair.source === 'erro' ? 'Qual é a regra certa?' : 'Qual exemplo é desse conceito?'
        }}
      </p>
      <h2
        ref="title"
        data-stage-title
        tabindex="-1"
        class="mt-1 text-base leading-relaxed font-bold text-text outline-none"
      >
        {{ item.pair.prompt }}
      </h2>

      <fieldset class="mt-4" :disabled="confirmed">
        <legend class="sr-only">Alternativas</legend>
        <div class="space-y-2">
          <label
            v-for="(option, i) in item.options"
            :key="i"
            class="flex items-start gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-3 focus-within:ring-accent/25"
            :class="[
              confirmed ? 'cursor-default' : 'cursor-pointer',
              confirmed && i === item.correctIndex
                ? 'border-accent bg-accent/10'
                : confirmed && choice === i
                  ? 'border-danger bg-danger/10'
                  : choice === i
                    ? 'border-accent bg-accent/10'
                    : 'border-border hover:border-accent/50',
            ]"
          >
            <input
              type="radio"
              class="sr-only"
              :name="groupName"
              :value="i"
              :checked="choice === i"
              @change="pick(i)"
            />
            <span
              class="grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs font-extrabold"
              :class="
                choice === i && !confirmed
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-border text-muted'
              "
              aria-hidden="true"
              >{{ KEYS[i] }}</span
            >
            <span class="min-w-0 flex-1 text-sm text-text">{{ option }}</span>
            <i
              v-if="confirmed && i === item.correctIndex"
              class="bi bi-check-circle-fill text-accent"
              aria-label="Resposta certa"
            />
            <i
              v-else-if="confirmed && choice === i"
              class="bi bi-x-circle-fill text-danger"
              aria-label="Sua resposta"
            />
          </label>

          <label
            class="mt-3 flex items-center gap-3 rounded-xl border border-dashed px-4 py-3 transition focus-within:ring-3 focus-within:ring-accent/25"
            :class="[
              confirmed ? 'cursor-default' : 'cursor-pointer',
              choice === 'DONT_KNOW'
                ? 'border-accent bg-accent/10'
                : 'border-border hover:border-accent/50',
            ]"
          >
            <input
              type="radio"
              class="sr-only"
              :name="groupName"
              value="DONT_KNOW"
              :checked="choice === 'DONT_KNOW'"
              @change="pick('DONT_KNOW')"
            />
            <i class="bi bi-question-circle text-muted" aria-hidden="true" />
            <span class="text-sm font-bold text-text">Não sei</span>
          </label>
        </div>
      </fieldset>

      <!-- Chutei (antes de confirmar) -->
      <label
        v-if="choice !== null && choice !== 'DONT_KNOW' && !confirmed"
        class="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-bg px-4 py-3"
      >
        <input v-model="guessed" type="checkbox" role="switch" class="peer sr-only" />
        <span
          class="relative h-5 w-9 shrink-0 rounded-full transition peer-focus-visible:ring-3 peer-focus-visible:ring-accent/30"
          :class="guessed ? 'bg-accent' : 'bg-surface-2'"
          aria-hidden="true"
        >
          <span
            class="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-[left]"
            :class="guessed ? 'left-[18px]' : 'left-0.5'"
          />
        </span>
        <span class="text-sm font-bold text-text">Chutei</span>
      </label>

      <!-- Correção -->
      <div
        v-if="confirmed"
        class="mt-4 rounded-xl border px-4 py-3 text-sm"
        :class="isCorrect && !guessed ? 'border-accent/40 bg-accent/8' : 'border-border bg-bg'"
        role="status"
      >
        <p class="font-extrabold text-text">
          <template v-if="isCorrect && !guessed">Isso!</template>
          <template v-else-if="isCorrect">Acertou no chute — vale revisar.</template>
          <template v-else-if="choice === 'DONT_KNOW'">Sem problema, agora você viu.</template>
          <template v-else>Ainda não. A certa é a {{ KEYS[item.correctIndex] }}.</template>
        </p>
        <p v-if="item.pair.why" class="mt-1 text-muted">
          <strong>{{ item.pair.source === 'erro' ? 'Por quê:' : 'Cuidado com:' }}</strong>
          {{ item.pair.why }}
        </p>
      </div>

      <div class="mt-6 flex items-center justify-between gap-3">
        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-muted transition hover:bg-surface-2 hover:text-text"
          @click="emit('exit')"
        >
          Sair
        </button>
        <button
          v-if="!confirmed"
          type="button"
          class="primary-button compact"
          :disabled="choice === null"
          @click="confirm"
        >
          Responder
        </button>
        <button v-else type="button" class="primary-button compact" @click="next">
          {{ index + 1 === round.length ? 'Ver resultado' : 'Próxima' }}
          <i class="bi bi-arrow-right" aria-hidden="true" />
        </button>
      </div>
    </template>
  </div>
</template>
