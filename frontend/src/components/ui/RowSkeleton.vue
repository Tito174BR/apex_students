<script setup lang="ts">
// Linhas (avatar + texto) enquanto uma lista carrega: pessoas, conversas,
// notificações, grupos.
import SkeletonBlock from './SkeletonBlock.vue'

withDefaults(defineProps<{ count?: number; label?: string; square?: boolean }>(), {
  count: 4,
  label: 'Carregando…',
  square: false,
})
</script>

<template>
  <ul class="space-y-3" role="status" aria-busy="true">
    <li class="sr-only">{{ label }}</li>
    <li v-for="n in count" :key="n" class="flex items-center gap-3" aria-hidden="true">
      <SkeletonBlock class="h-10 w-10 shrink-0" :class="square ? 'rounded-xl' : 'rounded-full'" />
      <div class="min-w-0 flex-1 space-y-2">
        <SkeletonBlock class="h-3.5" :class="n % 2 ? 'w-2/3' : 'w-1/2'" />
        <SkeletonBlock class="h-3 w-5/6" />
      </div>
    </li>
  </ul>
</template>
