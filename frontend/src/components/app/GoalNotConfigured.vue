<script setup lang="ts">
import { useUiStore } from '@/stores/ui'

defineProps<{ goalLabel: string; objectiveId: string }>()
const ui = useUiStore()
</script>

<template>
  <div
    class="flex max-w-[980px] flex-col items-start gap-2.5 rounded-[20px] border border-border bg-surface p-7 sm:p-11"
  >
    <i
      class="bi bi-signpost-2 text-[length:calc(28px*var(--font-scale,1))] text-accent"
      aria-hidden="true"
    />
    <h2 class="text-[length:calc(22px*var(--font-scale,1))] text-text">
      {{ goalLabel }} ainda não foi configurado
    </h2>
    <p class="max-w-[460px] text-muted">
      Escolha o curso, concurso ou matérias desse objetivo e a gente monta a trilha dele — separada
      dos seus outros objetivos.
    </p>
    <button
      type="button"
      class="primary-button mt-2.5"
      @click="ui.openConfigureObjective(objectiveId)"
    >
      Configurar {{ goalLabel }} <i class="bi bi-arrow-right" />
    </button>
  </div>
</template>
