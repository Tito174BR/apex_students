<script setup lang="ts">
// Cartões de publicação "fantasmas" enquanto o feed carrega.
import SkeletonBlock from './SkeletonBlock.vue'

withDefaults(defineProps<{ count?: number; label?: string }>(), {
  count: 3,
  label: 'Carregando publicações…',
})
</script>

<template>
  <div class="space-y-4" role="status" aria-busy="true">
    <span class="sr-only">{{ label }}</span>
    <div
      v-for="n in count"
      :key="n"
      class="rounded-[18px] border border-border bg-surface p-5"
      aria-hidden="true"
    >
      <div class="flex items-center gap-3">
        <SkeletonBlock class="h-10 w-10 shrink-0 rounded-full" />
        <div class="flex-1 space-y-2">
          <SkeletonBlock class="h-3.5 w-40" />
          <SkeletonBlock class="h-3 w-24" />
        </div>
      </div>
      <div class="mt-4 space-y-2">
        <SkeletonBlock class="h-3.5 w-full" />
        <SkeletonBlock class="h-3.5 w-11/12" />
        <SkeletonBlock class="h-3.5 w-2/3" />
      </div>
      <div class="mt-4 flex gap-3">
        <SkeletonBlock class="h-7 w-20 rounded-lg" />
        <SkeletonBlock class="h-7 w-24 rounded-lg" />
      </div>
    </div>
  </div>
</template>
