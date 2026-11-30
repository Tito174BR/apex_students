<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

interface StudyIcon {
  icon: string
  top: number
  left?: number
  right?: number
  size: number
  rotate: number
  wide?: boolean
  glow?: boolean
}

// Posições em % da altura da página. A mesma lista serve páginas curtas
// (onboarding) e longas (home): em vez de hard-codar densidades diferentes
// por página, medimos a altura real renderizada e afastamos os ícones que
// ficariam perto demais uns dos outros (ver `visibleIcons`), mantendo a
// contagem cheia só onde há espaço de verdade.
const studyIcons: StudyIcon[] = [
  { icon: 'bi-book', top: 6, left: 0.8, size: 34, rotate: -12 },
  { icon: 'bi-lightbulb', top: 9, right: 1.7, size: 30, rotate: 10 },
  { icon: 'bi-pencil', top: 17, left: 2.6, size: 26, rotate: 28, wide: true },
  { icon: 'bi-calculator', top: 22, right: 0.8, size: 32, rotate: -8 },
  { icon: 'bi-mortarboard', top: 29, left: 1.1, size: 38, rotate: 6, glow: true },
  { icon: 'bi-rulers', top: 35, right: 2.6, size: 28, rotate: -22, wide: true },
  { icon: 'bi-flask', top: 41, left: 2.0, size: 30, rotate: -6 },
  { icon: 'bi-globe-americas', top: 47, right: 1.1, size: 36, rotate: 0, glow: true },
  { icon: 'bi-highlighter', top: 53, left: 0.8, size: 26, rotate: 34, wide: true },
  { icon: 'bi-journal-bookmark', top: 58, right: 2.3, size: 30, rotate: 8 },
  { icon: 'bi-stopwatch', top: 64, left: 2.3, size: 28, rotate: -14 },
  { icon: 'bi-translate', top: 70, right: 0.8, size: 28, rotate: 6, wide: true },
  { icon: 'bi-compass', top: 76, left: 1.1, size: 32, rotate: 18 },
  { icon: 'bi-backpack', top: 82, right: 2.0, size: 34, rotate: -10, glow: true },
  { icon: 'bi-beaker', top: 88, left: 2.6, size: 26, rotate: 12, wide: true },
  { icon: 'bi-clipboard-check', top: 93, right: 1.1, size: 28, rotate: -6 },
  { icon: 'bi-journal-text', top: 13, left: 43, size: 24, rotate: 14, wide: true },
  { icon: 'bi-pen', top: 24, left: 61, size: 22, rotate: -18, wide: true },
  { icon: 'bi-easel', top: 39, left: 49, size: 30, rotate: 9, wide: true, glow: true },
  { icon: 'bi-paperclip', top: 50, left: 37, size: 20, rotate: 30, wide: true },
  { icon: 'bi-bookmark-star', top: 61, left: 59, size: 24, rotate: -12, wide: true },
  { icon: 'bi-alarm', top: 72, left: 45, size: 26, rotate: 11, wide: true },
  { icon: 'bi-journals', top: 84, left: 57, size: 22, rotate: -20, wide: true },
]

const MIN_GAP_PX = 150

function side(item: StudyIcon): 'left' | 'right' | 'center' {
  if (item.left !== undefined && item.left > 30 && item.left < 70) return 'center'
  return item.left !== undefined ? 'left' : 'right'
}

const root = ref<HTMLElement | null>(null)
const containerHeight = ref(0)
let observer: ResizeObserver | null = null

// Afasta visualmente ícones do mesmo lado que ficariam a menos de MIN_GAP_PX
// de distância na altura real da página — em vez de uma lista fixa por
// página, a mesma densidade "base" se adapta ao espaço disponível.
const visibleIcons = computed(() => {
  const height = containerHeight.value
  if (!height) return studyIcons

  const lastTopBySide: Record<string, number> = {}
  return studyIcons.filter((item) => {
    const key = side(item)
    const topPx = (item.top / 100) * height
    const last = lastTopBySide[key]
    if (last !== undefined && topPx - last < MIN_GAP_PX) return false
    lastTopBySide[key] = topPx
    return true
  })
})

function measure(): void {
  containerHeight.value = root.value?.offsetHeight ?? 0
}

onMounted(() => {
  measure()
  observer = new ResizeObserver(() => measure())
  if (root.value) observer.observe(root.value)
  window.addEventListener('resize', measure)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', measure)
})
</script>

<template>
  <div ref="root" class="ambient-background" aria-hidden="true">
    <span class="ambient-glow" />
    <span class="ambient-line ambient-line-one" />
    <span class="ambient-line ambient-line-two" />
    <span class="ambient-dot ambient-dot-one" />
    <span class="ambient-dot ambient-dot-two" />
    <span class="ambient-dot ambient-dot-three" />
    <i
      v-for="(item, index) in visibleIcons"
      :key="item.icon"
      :class="['bi', item.icon, 'study-icon', { wide: item.wide, glow: item.glow }]"
      :style="{
        top: `${item.top}%`,
        left: item.left !== undefined ? `${item.left}%` : undefined,
        right: item.right !== undefined ? `${item.right}%` : undefined,
        fontSize: `${item.size}px`,
        '--rotate': `${item.rotate}deg`,
        animationDelay: `${-index * 1.7}s`,
      }"
    />
  </div>
</template>

<style scoped>
.ambient-glow {
  position: absolute;
  top: -260px;
  left: 50%;
  width: min(1100px, 140vw);
  height: 620px;
  transform: translateX(-50%);
  background: radial-gradient(
    ellipse at center,
    color-mix(in srgb, var(--accent) 16%, transparent),
    color-mix(in srgb, var(--accent-3) 6%, transparent) 45%,
    transparent 70%
  );
  filter: blur(10px);
}

.study-icon {
  position: absolute;
  color: var(--study-ink);
  line-height: 1;
  transform: rotate(var(--rotate));
  animation: study-float 14s ease-in-out infinite;
}

.study-icon.glow {
  color: color-mix(in srgb, var(--accent) 55%, var(--study-ink));
  text-shadow: 0 0 18px var(--study-glow);
}

@keyframes study-float {
  0%,
  100% {
    transform: translateY(0) rotate(var(--rotate));
  }
  50% {
    transform: translateY(-14px) rotate(calc(var(--rotate) + 4deg));
  }
}

@media (max-width: 1100px) {
  .study-icon.wide {
    display: none;
  }
}

@media (max-width: 720px) {
  .study-icon {
    font-size: calc(22px * var(--font-scale, 1)) !important;
    opacity: 0.7;
  }
}

@media (prefers-reduced-motion: reduce) {
  .study-icon {
    animation: none;
  }
}
</style>
