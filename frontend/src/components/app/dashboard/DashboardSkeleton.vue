<script setup lang="ts">
// Esqueleto do painel enquanto o plano da conta chega do backend.
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
</script>

<template>
  <div role="status" aria-live="polite" aria-busy="true">
    <span class="sr-only">Carregando seu plano…</span>
    <SkeletonBlock class="h-5 w-48" />
    <div class="mt-4 flex gap-4 overflow-hidden">
      <SkeletonBlock
        v-for="n in 4"
        :key="n"
        tone="surface"
        class="h-[124px] w-[340px] shrink-0 rounded-2xl"
      />
    </div>
    <div class="mt-8 grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div class="space-y-4">
        <SkeletonBlock v-for="n in 3" :key="n" tone="surface" class="h-40" />
      </div>
      <div class="space-y-3 rounded-xl border border-border bg-surface p-5">
        <SkeletonBlock class="h-4 w-32" />
        <SkeletonBlock v-for="n in 4" :key="n" class="h-10 w-full" />
      </div>
    </div>
  </div>
</template>
