<script setup lang="ts">
// Tela inicial do diagnóstico: três saídas, tom de "vamos ver de onde
// começar" (nunca prova/nota). Ver docs/pedagogia/diagnostico-inicial.md.
defineProps<{
  topic: string
  busy: 'questions' | 'never-seen' | null
  questionsFailed: boolean
  error: string
}>()
const emit = defineEmits<{ start: []; neverSeen: []; skip: [] }>()
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col items-center text-center">
    <span
      class="grid h-14 w-14 place-items-center rounded-2xl bg-accent/12 text-2xl text-accent"
      aria-hidden="true"
    >
      <i class="bi bi-compass" />
    </span>
    <h2 data-stage-title tabindex="-1" class="mt-4 text-xl font-extrabold text-text outline-none">
      Vamos ver de onde começar
    </h2>
    <p class="mt-2 text-sm text-muted">
      5 perguntas rápidas sobre <strong class="text-text">{{ topic }}</strong> para ajustar a
      primeira sessão ao que você já sabe. Errar faz parte e até ajuda a aprender.
    </p>

    <p
      v-if="questionsFailed"
      class="mt-5 flex items-start gap-2 rounded-xl border border-border bg-bg px-4 py-3 text-left text-sm text-muted"
      role="status"
    >
      <i class="bi bi-wifi-off mt-0.5 text-accent" aria-hidden="true" />
      Não conseguimos preparar as perguntas agora. Você pode dizer que nunca viu o assunto ou pular
      e começar do jeito de sempre.
    </p>
    <p v-if="error" class="mt-4 text-sm text-danger" role="alert">
      <i class="bi bi-exclamation-circle" aria-hidden="true" /> {{ error }}
    </p>

    <div class="mt-6 flex w-full flex-col gap-2 sm:w-auto">
      <button
        v-if="!questionsFailed"
        type="button"
        class="primary-button compact"
        :disabled="busy !== null"
        @click="emit('start')"
      >
        <i
          class="bi"
          :class="busy === 'questions' ? 'bi-arrow-repeat animate-spin' : 'bi-play-fill'"
          aria-hidden="true"
        />
        {{ busy === 'questions' ? 'Preparando as perguntas…' : 'Fazer diagnóstico (~3 min)' }}
      </button>
      <div class="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <button
          type="button"
          class="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-bold text-text transition hover:border-accent/50 disabled:opacity-50"
          :disabled="busy !== null"
          @click="emit('neverSeen')"
        >
          <i class="bi bi-stars" aria-hidden="true" />
          {{ busy === 'never-seen' ? 'Registrando…' : 'Nunca vi esse assunto' }}
        </button>
        <button
          type="button"
          class="inline-flex cursor-pointer items-center justify-center rounded-lg px-4 py-2.5 text-sm font-bold text-muted transition hover:text-text disabled:opacity-50"
          :disabled="busy !== null"
          @click="emit('skip')"
        >
          Pular
        </button>
      </div>
    </div>
  </div>
</template>
