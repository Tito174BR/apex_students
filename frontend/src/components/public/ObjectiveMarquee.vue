<script setup lang="ts">
// Faixa decorativa com os objetivos do catálogo público, em duas fileiras opostas.
// O deslize contínuo é CSS (a GPU compõe); a rolagem empurra as fileiras e a velocidade
// (Lenis no desktop, rolagem nativa no toque) inclina e acelera. Os links de verdade
// ficam na seção "Objetivos" logo abaixo, então aqui é só visual (aria-hidden).
import { ref } from 'vue'
import { PUBLIC_OBJECTIVES } from '@/content/public/objectives'
import { invalidateScenes, progressOf } from './motion/engine'
import { useScene } from './motion/useScene'
import { usePauseOffscreen } from './motion/useMedia'

const titles = PUBLIC_OBJECTIVES.map((objective) => objective.title)
const half = Math.ceil(titles.length / 2)
const rows = [titles.slice(0, half), titles.slice(half)]

const root = ref<HTMLElement | null>(null)
const rowEls = ref<HTMLElement[]>([])
usePauseOffscreen(root)

let skew = 0
useScene(root, {
  update(state, scene) {
    const p = progressOf(scene.box, state.scroll, state.viewport, 'through')
    // Inclinação segue a velocidade, suavizada e limitada.
    const target = Math.max(-8, Math.min(8, state.velocity * -0.35))
    skew += (target - skew) * 0.18
    if (Math.abs(skew) < 0.02) skew = 0
    // Ainda voltando ao reto: pede mais um quadro (senão o laço dormiria com a faixa torta).
    else if (target === 0) invalidateScenes()
    rowEls.value.forEach((row, index) => {
      const dir = index === 0 ? -1 : 1
      row.style.transform = `translate3d(${(dir * (p - 0.5) * 260).toFixed(1)}px, 0, 0) skewX(${skew.toFixed(2)}deg)`
    })
  },
  reset() {
    rowEls.value.forEach((row) => row.style.removeProperty('transform'))
  },
})
</script>

<template>
  <div ref="root" class="marquee band band--paper" aria-hidden="true">
    <div
      v-for="(row, index) in rows"
      :key="index"
      ref="rowEls"
      :class="['mq-row', { 'mq-row--alt': index === 1 }]"
    >
      <div class="mq-track">
        <template v-for="copy in 2" :key="copy">
          <span
            v-for="title in row"
            :key="`${copy}-${title}`"
            :class="['mq-item', { 'mq-dup': copy === 2 }]"
          >
            {{ title }}<span class="mq-dot" />
          </span>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.marquee {
  display: grid;
  gap: 6px;
  padding-block: clamp(22px, 3.4vw, 48px);
  overflow: clip;
}

.mq-row {
  will-change: transform;
}

.mq-track {
  display: flex;
  width: max-content;
  animation: slide 60s linear infinite;
}

.mq-row--alt .mq-track {
  animation-direction: reverse;
  animation-duration: 75s;
}

.marquee.is-off .mq-track {
  animation-play-state: paused;
}

@keyframes slide {
  to {
    transform: translate3d(-50%, 0, 0);
  }
}

.mq-item {
  display: inline-flex;
  align-items: center;
  gap: clamp(16px, 2.4vw, 36px);
  padding-right: clamp(16px, 2.4vw, 36px);
  color: var(--band-text);
  font-size: calc(clamp(28px, 5vw, 76px) * var(--font-scale, 1));
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.03em;
  white-space: nowrap;
}

.mq-row--alt .mq-item {
  color: transparent;
  -webkit-text-stroke: 1.5px color-mix(in srgb, var(--band-text) 55%, transparent);
}

.mq-dot {
  flex: none;
  width: 0.28em;
  height: 0.28em;
  border-radius: 50%;
  background: var(--band-em);
}

/* Sem movimento: uma fileira estática que quebra linha. */
@media (prefers-reduced-motion: reduce) {
  .mq-track {
    flex-wrap: wrap;
    width: auto;
    animation: none;
  }

  .mq-dup,
  .mq-row--alt {
    display: none;
  }
}
</style>
