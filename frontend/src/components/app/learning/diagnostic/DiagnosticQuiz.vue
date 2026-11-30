<script setup lang="ts">
// Uma questão por vez, com "Não sei" separado das alternativas e "Chutei"
// depois de escolher. Sem certo/errado durante o quiz (efeito do pré-teste):
// o gabarito aparece só no resultado. Sem cronômetro.
import { computed, nextTick, ref, watch } from 'vue'
import type { QuizResponse } from '@/lib/diagnosticAnswers'
import type { DiagnosticQuestion, OptionKey } from '@/types/api'

const props = defineProps<{ questions: DiagnosticQuestion[]; submitting: boolean; error: string }>()
const responses = defineModel<QuizResponse[]>('responses', { required: true })
const emit = defineEmits<{ finish: [] }>()

const index = ref(0)
const title = ref<HTMLElement | null>(null)
const question = computed(() => props.questions[index.value]!)
const response = computed(() => responses.value[index.value]!)
const isLast = computed(() => index.value === props.questions.length - 1)
const DIFFICULTY = { 1: 'Fácil', 2: 'Média', 3: 'Difícil' } as const

function choose(choice: OptionKey | 'DONT_KNOW'): void {
  const next = [...responses.value]
  // "Chutei" não combina com "Não sei".
  next[index.value] = { choice, guessed: choice === 'DONT_KNOW' ? false : response.value.guessed }
  responses.value = next
}

function setGuessed(guessed: boolean): void {
  const next = [...responses.value]
  next[index.value] = { ...response.value, guessed }
  responses.value = next
}

function go(delta: number): void {
  index.value = Math.max(0, Math.min(index.value + delta, props.questions.length - 1))
}

// Foco no enunciado a cada questão (leitor de tela acompanha a troca).
watch(index, async () => {
  await nextTick()
  title.value?.focus()
})

const groupName = computed(() => `diag-${question.value.id}`)
</script>

<template>
  <div class="mx-auto max-w-2xl">
    <div class="flex items-center justify-between gap-3 text-xs font-bold text-muted">
      <span>{{ index + 1 }} de {{ questions.length }}</span>
      <span class="rounded-full bg-surface-2 px-2 py-0.5">{{
        DIFFICULTY[question.difficulty]
      }}</span>
    </div>
    <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
      <div
        class="h-full rounded-full bg-accent transition-[width] duration-300"
        :style="{ width: `${((index + 1) / questions.length) * 100}%` }"
      />
    </div>

    <p
      v-if="question.concept"
      class="mt-5 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
    >
      {{ question.concept.name }}
    </p>
    <h2
      ref="title"
      data-stage-title
      tabindex="-1"
      class="text-base leading-relaxed font-bold text-text outline-none"
      :class="question.concept ? 'mt-1' : 'mt-5'"
    >
      {{ question.prompt }}
    </h2>

    <fieldset class="mt-4">
      <legend class="sr-only">Alternativas</legend>
      <div class="space-y-2" role="radiogroup">
        <label
          v-for="option in question.options"
          :key="option.key"
          class="flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-3 focus-within:ring-accent/25"
          :class="
            response.choice === option.key
              ? 'border-accent bg-accent/10'
              : 'border-border hover:border-accent/50'
          "
        >
          <input
            type="radio"
            class="sr-only"
            :name="groupName"
            :value="option.key"
            :checked="response.choice === option.key"
            @change="choose(option.key)"
          />
          <span
            class="grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs font-extrabold"
            :class="
              response.choice === option.key
                ? 'border-accent bg-accent text-on-accent'
                : 'border-border text-muted'
            "
            aria-hidden="true"
            >{{ option.key }}</span
          >
          <span class="text-sm text-text">{{ option.text }}</span>
        </label>

        <!-- "Não sei": mesma escolha única, mas separado das alternativas -->
        <label
          class="mt-3 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-4 py-3 transition focus-within:ring-3 focus-within:ring-accent/25"
          :class="
            response.choice === 'DONT_KNOW'
              ? 'border-accent bg-accent/10'
              : 'border-border hover:border-accent/50'
          "
        >
          <input
            type="radio"
            class="sr-only"
            :name="groupName"
            value="DONT_KNOW"
            :checked="response.choice === 'DONT_KNOW'"
            @change="choose('DONT_KNOW')"
          />
          <i class="bi bi-question-circle text-muted" aria-hidden="true" />
          <span class="text-sm font-bold text-text">Não sei</span>
        </label>
      </div>
    </fieldset>

    <!-- "Chutei": aparece depois de escolher uma alternativa -->
    <div
      v-if="response.choice"
      class="mt-4 rounded-xl border border-border bg-bg px-4 py-3"
      :class="{ 'opacity-50': response.choice === 'DONT_KNOW' }"
    >
      <label
        class="flex items-center gap-3"
        :class="response.choice === 'DONT_KNOW' ? 'cursor-not-allowed' : 'cursor-pointer'"
      >
        <input
          type="checkbox"
          role="switch"
          class="peer sr-only"
          :checked="response.guessed"
          :disabled="response.choice === 'DONT_KNOW'"
          :aria-checked="response.guessed"
          @change="setGuessed(($event.target as HTMLInputElement).checked)"
        />
        <span
          class="relative h-5 w-9 shrink-0 rounded-full transition peer-focus-visible:ring-3 peer-focus-visible:ring-accent/30"
          :class="response.guessed ? 'bg-accent' : 'bg-surface-2'"
          aria-hidden="true"
        >
          <span
            class="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-[left]"
            :class="response.guessed ? 'left-[18px]' : 'left-0.5'"
          />
        </span>
        <span class="text-sm font-bold text-text">Chutei</span>
      </label>
      <p class="mt-1 pl-12 text-xs text-muted">
        Marcar ajuda a não pular algo que você ainda não domina.
      </p>
    </div>

    <p v-if="error" class="mt-4 text-sm text-danger" role="alert">
      <i class="bi bi-exclamation-circle" aria-hidden="true" /> {{ error }}
    </p>

    <div class="mt-6 flex items-center justify-between gap-3">
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-muted transition hover:bg-surface-2 hover:text-text disabled:invisible"
        :disabled="index === 0"
        @click="go(-1)"
      >
        <i class="bi bi-arrow-left" aria-hidden="true" /> Anterior
      </button>
      <button
        v-if="!isLast"
        type="button"
        class="primary-button compact"
        :disabled="!response.choice"
        @click="go(1)"
      >
        Próxima <i class="bi bi-arrow-right" aria-hidden="true" />
      </button>
      <button
        v-else
        type="button"
        class="primary-button compact"
        :disabled="!response.choice || submitting"
        @click="emit('finish')"
      >
        {{ submitting ? 'Vendo de onde começar…' : 'Ver de onde começar' }}
        <i v-if="!submitting" class="bi bi-arrow-right" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
