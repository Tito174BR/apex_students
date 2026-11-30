<script setup lang="ts">
// Aviso amigável quando uma informação não carregou (backend fora do ar ou
// recurso ainda não disponível). Com `retry`, mostra "Tentar de novo".
withDefaults(
  defineProps<{
    message?: string
    detail?: string
    compact?: boolean
    retrying?: boolean
    /** Sem botão quando tentar de novo não faz sentido. */
    retryable?: boolean
  }>(),
  {
    message: 'Não foi possível carregar essa informação agora.',
    detail: 'Pode ser algo passageiro. Tente de novo em instantes.',
    compact: false,
    retrying: false,
    retryable: true,
  },
)
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div
    role="alert"
    class="flex items-center gap-3 border border-dashed border-border bg-surface text-left"
    :class="
      compact ? 'rounded-xl px-3 py-2.5' : 'flex-col rounded-[18px] px-6 py-8 text-center sm:px-10'
    "
  >
    <span
      class="grid shrink-0 place-items-center rounded-xl bg-accent/10 text-accent"
      :class="compact ? 'h-8 w-8 text-base' : 'h-12 w-12 text-2xl'"
      aria-hidden="true"
    >
      <i class="bi bi-cloud-slash" />
    </span>
    <div class="min-w-0" :class="compact ? 'flex-1' : ''">
      <p class="font-bold text-text" :class="compact ? 'text-xs' : 'text-sm'">{{ message }}</p>
      <p v-if="detail && !compact" class="mt-1 text-xs text-muted">{{ detail }}</p>
    </div>
    <button
      v-if="retryable"
      type="button"
      class="shrink-0 cursor-pointer rounded-lg border border-border font-bold text-text transition hover:border-accent hover:text-accent disabled:cursor-wait disabled:opacity-60"
      :class="compact ? 'px-2.5 py-1 text-xs' : 'mt-1 px-4 py-2 text-sm'"
      :disabled="retrying"
      @click="emit('retry')"
    >
      <i class="bi bi-arrow-clockwise" aria-hidden="true" />
      {{ retrying ? 'Tentando…' : 'Tentar de novo' }}
    </button>
  </div>
</template>
