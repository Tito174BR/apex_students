<script setup lang="ts">
import { PALETTE_SWATCHES } from '@/lib/objectivePalettes'
import type { ObjectivePalette } from '@/stores/onboarding'

withDefaults(defineProps<{ label?: string; size?: 'sm' | 'md' }>(), { label: 'Tema', size: 'md' })
const model = defineModel<ObjectivePalette>({ required: true })
</script>

<template>
  <div class="flex flex-wrap gap-2.5" role="radiogroup" :aria-label="label">
    <button
      v-for="swatch in PALETTE_SWATCHES"
      :key="swatch.id"
      type="button"
      role="radio"
      :aria-checked="model === swatch.id"
      class="grid flex-none place-items-center rounded-full border-2 text-white transition-transform"
      :class="[
        size === 'sm' ? 'h-8 w-8' : 'h-10 w-10',
        swatch.locked ? 'cursor-not-allowed opacity-45' : 'cursor-pointer hover:scale-110',
        model === swatch.id ? 'border-text ring-3 ring-accent/25' : 'border-border',
      ]"
      :style="swatch.style"
      :disabled="swatch.locked"
      :aria-label="swatch.locked ? `${swatch.label} (em breve)` : swatch.label"
      :title="swatch.locked ? `${swatch.label} — em breve` : swatch.label"
      @click="!swatch.locked && (model = swatch.id as ObjectivePalette)"
    >
      <i v-if="swatch.locked" class="bi bi-lock-fill text-xs" aria-hidden="true" />
      <i v-else-if="model === swatch.id" class="bi bi-check-lg text-sm" aria-hidden="true" />
    </button>
  </div>
</template>
