<script setup lang="ts">
// Camada sobre foto ou capa enquanto a imagem é preparada ou enviada (moderação incluída).
defineProps<{ active: boolean; label?: string; round?: boolean }>()
</script>

<template>
  <div
    v-if="active"
    class="absolute inset-0 z-[1] grid place-items-center bg-black/45 text-white backdrop-blur-[1px]"
    :class="{ 'rounded-full': round }"
    role="status"
    aria-live="polite"
  >
    <span class="flex flex-col items-center gap-1 text-xs font-bold">
      <i class="bi bi-arrow-repeat animate-spin text-xl" aria-hidden="true" />
      <span :class="{ 'sr-only': round }">{{ label ?? 'Enviando…' }}</span>
    </span>
  </div>
</template>
