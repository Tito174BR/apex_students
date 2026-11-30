<script setup lang="ts">
// Resultado do diagnóstico: entrada sugerida em linguagem simples (sem nota
// nem porcentagem), o motivo, o que já sabe / o que reforçar, troca de
// entrada e gabarito comentado. Quem calculou foi o backend.
import { computed } from 'vue'
import type { QuizResponse } from '@/lib/diagnosticAnswers'
import type { DiagnosticQuestion, EntryPoint, Placement } from '@/types/api'

const props = defineProps<{
  placement: Placement
  chosenEntry: EntryPoint | undefined
  questions: DiagnosticQuestion[]
  responses: QuizResponse[]
}>()
const emit = defineEmits<{ choose: [entry: EntryPoint]; start: [] }>()

const ENTRY: Record<
  EntryPoint,
  { title: string; text: string; icon: string; switchLabel: string }
> = {
  FOUNDATIONS: {
    title: 'Começar pela base',
    text: 'Vamos começar pela base, com explicação e exemplos passo a passo.',
    icon: 'bi-bricks',
    switchLabel: 'Prefiro começar do início',
  },
  PARTIAL: {
    title: 'Focar no que faltou',
    text: 'Você já conhece parte do assunto. Vamos focar no que faltou.',
    icon: 'bi-bullseye',
    switchLabel: 'Quero focar só no que faltou',
  },
  ADVANCED: {
    title: 'Ir direto à prática',
    text: 'Você já domina a base. Vamos direto para problemas e questões mais difíceis.',
    icon: 'bi-rocket-takeoff',
    switchLabel: 'Quero ir direto às questões',
  },
}

const entry = computed(() => props.chosenEntry ?? props.placement.entry)
const others = computed(() => (Object.keys(ENTRY) as EntryPoint[]).filter((e) => e !== entry.value))

const GAP_NOTE = {
  WRONG: '',
  DONT_KNOW: 'você marcou "não sei"',
  GUESSED: 'você acertou, mas marcou como chute',
} as const

function answerLabel(index: number): string {
  const response = props.responses[index]
  if (!response?.choice) return 'Sem resposta'
  if (response.choice === 'DONT_KNOW') return 'Não sei'
  const text = props.questions[index]!.options.find((o) => o.key === response.choice)?.text ?? ''
  return `${response.choice}) ${text}${response.guessed ? ' — chute' : ''}`
}

function correctLabel(question: DiagnosticQuestion): string {
  return `${question.correctKey}) ${question.options.find((o) => o.key === question.correctKey)?.text ?? ''}`
}
</script>

<template>
  <div class="mx-auto max-w-2xl">
    <div class="flex flex-col items-center text-center">
      <span
        class="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-accent to-accent-3 text-2xl text-on-accent shadow-lg shadow-accent/25"
        aria-hidden="true"
      >
        <i :class="['bi', ENTRY[entry].icon]" />
      </span>
      <h2 data-stage-title tabindex="-1" class="mt-4 text-xl font-extrabold text-text outline-none">
        {{ ENTRY[entry].title }}
      </h2>
      <p class="mt-1.5 text-sm text-text">{{ ENTRY[entry].text }}</p>
      <p v-if="!chosenEntry" class="mt-1 text-xs text-muted">{{ placement.reason }}</p>
      <p v-else class="mt-1 text-xs text-muted">
        Você escolheu essa entrada. A sugestão era outra — tudo bem.
      </p>
    </div>

    <!-- Conceitos (só quando o catálogo tem conceitos) -->
    <div
      v-if="placement.known.length || placement.gaps.length"
      class="mt-6 grid gap-3 sm:grid-cols-2"
    >
      <section class="rounded-xl border border-border bg-bg p-4">
        <h3 class="flex items-center gap-2 text-sm font-extrabold text-text">
          <i class="bi bi-check-circle text-accent" aria-hidden="true" /> Você já sabe
        </h3>
        <ul v-if="placement.known.length" class="mt-2 space-y-1 text-sm text-text">
          <li v-for="concept in placement.known" :key="concept.id ?? concept.name">
            {{ concept.name }}
          </li>
        </ul>
        <p v-else class="mt-2 text-xs text-muted">Ainda nada por aqui — e tudo bem.</p>
      </section>
      <section class="rounded-xl border border-border bg-bg p-4">
        <h3 class="flex items-center gap-2 text-sm font-extrabold text-text">
          <i class="bi bi-arrow-repeat text-accent" aria-hidden="true" /> Vamos reforçar
        </h3>
        <ul v-if="placement.gaps.length" class="mt-2 space-y-1.5 text-sm text-text">
          <li v-for="gap in placement.gaps" :key="gap.concept.id ?? gap.concept.name">
            {{ gap.concept.name }}
            <span v-if="GAP_NOTE[gap.reason]" class="block text-xs text-muted">{{
              GAP_NOTE[gap.reason]
            }}</span>
          </li>
        </ul>
        <p v-else class="mt-2 text-xs text-muted">Nenhum ponto fraco apareceu.</p>
      </section>
    </div>

    <p
      v-if="placement.reliability === 'LOW' && questions.length"
      class="mt-4 flex items-start gap-2 text-xs text-muted"
    >
      <i class="bi bi-info-circle mt-px" aria-hidden="true" /> Perguntas geradas automaticamente;
      podem conter imprecisões.
    </p>

    <!-- Trocar a entrada (autonomia do aluno) -->
    <div class="mt-6">
      <p class="text-xs font-extrabold tracking-wide text-muted uppercase">
        Prefere outro caminho?
      </p>
      <div class="mt-2 flex flex-wrap gap-2">
        <button
          v-for="option in others"
          :key="option"
          type="button"
          class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-bold text-text transition hover:border-accent/50"
          @click="emit('choose', option)"
        >
          <i :class="['bi text-accent', ENTRY[option].icon]" aria-hidden="true" />
          {{ ENTRY[option].switchLabel }}
        </button>
      </div>
    </div>

    <!-- Gabarito comentado -->
    <details v-if="questions.length" class="group mt-6 rounded-xl border border-border bg-surface">
      <summary
        class="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-extrabold text-text"
      >
        <span
          ><i class="bi bi-journal-check text-accent" aria-hidden="true" /> Gabarito comentado</span
        >
        <i
          class="bi bi-chevron-down text-muted transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <ol class="divide-y divide-border border-t border-border">
        <li v-for="(question, index) in questions" :key="question.id" class="px-4 py-3 text-sm">
          <p class="font-bold text-text">{{ index + 1 }}. {{ question.prompt }}</p>
          <p class="mt-1.5 text-muted">
            <span class="font-bold">Sua resposta:</span> {{ answerLabel(index) }}
          </p>
          <p class="text-muted">
            <span class="font-bold">Resposta certa:</span> {{ correctLabel(question) }}
          </p>
          <p class="mt-1.5 text-text">{{ question.explanation }}</p>
        </li>
      </ol>
    </details>

    <div class="mt-8 flex justify-center">
      <button type="button" class="primary-button compact" @click="emit('start')">
        Começar sessão <i class="bi bi-arrow-right" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
