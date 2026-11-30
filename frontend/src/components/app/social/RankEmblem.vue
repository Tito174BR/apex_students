<script setup lang="ts">
import { RANK_TIERS, tierGradient } from '@/lib/rankTiers'
import type { RankTier } from '@/types/api'

withDefaults(defineProps<{ tier: RankTier; size?: 'xs' | 'md' | 'lg' }>(), { size: 'md' })

const SIZES = {
  xs: 'h-5 w-5 rounded-full text-[length:calc(10px*var(--font-scale,1))]',
  md: 'h-12 w-12 rounded-xl text-2xl',
  lg: 'h-16 w-16 rounded-2xl text-3xl shadow-lg',
}
</script>

<template>
  <span
    class="grid shrink-0 place-items-center text-white"
    :class="SIZES[size]"
    :style="{ background: tierGradient(tier) }"
    aria-hidden="true"
  >
    <i :class="['bi', RANK_TIERS[tier].icon]" />
  </span>
</template>
