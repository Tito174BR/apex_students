<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getInitials } from '@/lib/avatar'
import type { SocialAuthor } from '@/types/social'

const props = withDefaults(
  defineProps<{ author: SocialAuthor; size?: 'sm' | 'md' | 'lg' | 'xl' }>(),
  {
    size: 'md',
  },
)

const SIZES = {
  sm: 'h-8 w-8 text-[length:calc(11px*var(--font-scale,1))]',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-24 w-24 text-2xl sm:h-32 sm:w-32 sm:text-3xl',
}
// Cor estável por pessoa (variações do próprio tema, sem cores novas).
const TONES = [
  'from-accent to-accent-3',
  'from-accent-2 to-accent',
  'from-accent-3 to-accent-2',
] as const
// Skeleton enquanto a foto baixa; pelo @load da própria imagem, para manter o lazy no feed.
const ready = ref(!props.author.avatarUrl)
watch(
  () => props.author.avatarUrl,
  (url) => (ready.value = !url),
)
const tone = computed(() => {
  let hash = 0
  for (const char of props.author.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return TONES[hash % TONES.length]
})
</script>

<template>
  <span
    class="grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br font-extrabold text-on-accent"
    :class="[SIZES[size], ready ? tone : 'animate-pulse bg-surface-2 bg-none']"
    aria-hidden="true"
  >
    <img
      loading="lazy"
      decoding="async"
      v-if="author.avatarUrl"
      :src="author.avatarUrl"
      alt=""
      class="h-full w-full object-cover transition-opacity"
      :class="ready ? 'opacity-100' : 'opacity-0'"
      @load="ready = true"
      @error="ready = true"
    />
    <template v-else>{{ getInitials(author.name) }}</template>
  </span>
</template>
