<script setup lang="ts">
// Dois atalhos da tela de estudo: tela cheia (como F11; some o header do app) e modo foco (o olho;
// some a rotina e o card do assunto). Só emite; quem decide é a LearnView.
defineProps<{ fullscreen: boolean; focus: boolean; canFullscreen: boolean }>()
defineEmits<{ 'toggle-fullscreen': []; 'toggle-focus': [] }>()

const button =
  'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border bg-bg text-sm text-muted transition hover:border-accent/50 hover:text-accent'
</script>

<template>
  <span class="inline-flex items-center gap-2">
    <button
      v-if="canFullscreen"
      type="button"
      :class="[button, fullscreen ? 'border-accent text-accent' : '']"
      :aria-pressed="fullscreen"
      :aria-label="fullscreen ? 'Sair da tela cheia' : 'Tela cheia'"
      :title="fullscreen ? 'Sair da tela cheia (Esc)' : 'Tela cheia'"
      data-testid="learn-fullscreen"
      @click="$emit('toggle-fullscreen')"
    >
      <i
        class="bi"
        :class="fullscreen ? 'bi-fullscreen-exit' : 'bi-fullscreen'"
        aria-hidden="true"
      />
    </button>
    <button
      type="button"
      :class="[button, focus ? 'border-accent text-accent' : '']"
      :aria-pressed="focus"
      :aria-label="focus ? 'Sair do modo foco' : 'Modo foco'"
      :title="focus ? 'Sair do modo foco' : 'Modo foco: só a etapa de estudo'"
      data-testid="learn-focus"
      @click="$emit('toggle-focus')"
    >
      <i class="bi" :class="focus ? 'bi-eye-slash' : 'bi-eye'" aria-hidden="true" />
    </button>
  </span>
</template>
