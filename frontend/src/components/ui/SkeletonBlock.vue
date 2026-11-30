<script setup lang="ts">
// Placeholder animado enquanto uma requisição carrega. Tamanho e forma vêm
// por classe (ex.: class="h-10 w-full rounded-xl").
withDefaults(defineProps<{ tone?: 'surface' | 'muted' }>(), { tone: 'muted' })
</script>

<template>
  <div
    class="animate-pulse motion-reduce:animate-none"
    :class="
      tone === 'surface' ? 'rounded-xl border border-border bg-surface' : 'rounded-md bg-surface-2'
    "
    aria-hidden="true"
  />
</template>
