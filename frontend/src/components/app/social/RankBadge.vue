<script setup lang="ts">
// Emblema do elo (estilo LoL). As cores são do elo — identidade fixa, como no
// jogo —, não do tema. O cálculo é do backend (core/social/rank.ts).
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import RankEmblem from './RankEmblem.vue'
import { tierGradient } from '@/lib/rankTiers'
import type { UserRank } from '@/types/api'

const props = withDefaults(
  defineProps<{ rank: UserRank; size?: 'chip' | 'card'; link?: boolean }>(),
  { size: 'chip', link: true },
)
const gradient = computed(() => tierGradient(props.rank.tier))

const missing = computed(() =>
  props.rank.nextAt === null ? 0 : Math.max(0, props.rank.nextAt - props.rank.points),
)
</script>

<template>
  <span
    v-if="size === 'chip'"
    class="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 py-0.5 pr-2.5 pl-1 text-xs font-extrabold text-text"
    :title="`${rank.label} · ${rank.points} pontos de domínio`"
  >
    <RankEmblem :tier="rank.tier" size="xs" />
    {{ rank.label }}
  </span>

  <div v-else class="flex items-center gap-4">
    <RankEmblem :tier="rank.tier" size="lg" />
    <div class="min-w-0 flex-1">
      <p class="text-lg font-extrabold text-text">{{ rank.label }}</p>
      <p class="text-xs text-muted tabular-nums">{{ rank.points }} pontos de domínio</p>
      <template v-if="rank.nextLabel">
        <div
          class="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          :aria-valuenow="Math.round(rank.progress * 100)"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="`Progresso até ${rank.nextLabel}`"
        >
          <div
            class="h-full rounded-full"
            :style="{ width: `${Math.max(3, rank.progress * 100)}%`, background: gradient }"
          />
        </div>
        <p class="mt-1 text-xs text-muted">
          Faltam <strong class="text-text tabular-nums">{{ missing }}</strong> pra
          {{ rank.nextLabel }}
        </p>
      </template>
      <p v-else class="mt-1 text-xs font-bold text-muted">Topo do ranking</p>
      <RouterLink
        v-if="link"
        to="/ranking"
        class="mt-1.5 inline-block text-xs font-bold text-accent no-underline hover:underline"
        >Entenda o ranking →</RouterLink
      >
    </div>
  </div>
</template>
