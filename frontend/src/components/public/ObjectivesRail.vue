<script setup lang="ts">
// Objetivos mais procurados em trilho lateral. Desktop com mouse: a seção fica presa e a
// rolagem vertical (suave, Lenis) anda os cartões para o lado. Celular/toque ou
// reduced-motion: carrossel nativo com scroll-snap (desliza com o dedo).
// Cada cartão leva ao cadastro com o objetivo já marcado.
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import { OBJECTIVE_CATEGORIES, popularObjectives, startLink } from '@/content/public/objectives'
import { isComingSoonGoal } from '@/lib/onboardingOptions'
import { usePinnedTrack } from './motion/usePinnedTrack'

const objectives = popularObjectives()
const categoryLabel = (id: string) =>
  OBJECTIVE_CATEGORIES.find((category) => category.id === id)?.label ?? ''

const root = ref<HTMLElement | null>(null)
const viewport = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const fill = ref<HTMLElement | null>(null)
// +1: o cartão final "ver todos" também conta como parada.
const { enabled, current } = usePinnedTrack(
  { root, viewport, track, fill },
  () => objectives.length + 1,
)
</script>

<template>
  <section
    id="objetivos"
    ref="root"
    :class="['band', 'band--paper', 'rail-section', { 'is-pinned': enabled }]"
    aria-labelledby="home-objetivos"
  >
    <div class="rail-stage">
      <div class="pub-container rail-head">
        <slot />
        <div class="rail-meta">
          <span v-if="enabled" class="rail-count" aria-hidden="true"
            >{{ String(Math.min(current + 1, objectives.length)).padStart(2, '0') }} /
            {{ String(objectives.length).padStart(2, '0') }}</span
          >
          <span v-if="enabled" class="rail-bar" aria-hidden="true"
            ><span ref="fill" class="rail-bar-fill"
          /></span>
          <span v-else class="rail-hint" aria-hidden="true"
            ><i class="bi bi-arrow-left-right" /> Deslize</span
          >
        </div>
      </div>

      <div ref="viewport" class="rail-viewport">
        <ul ref="track" class="rail-track" role="list">
          <li v-for="(objective, index) in objectives" :key="objective.slug" class="rail-item">
            <RouterLink
              :to="startLink(objective.goal)"
              :class="['tile', `tone-${objective.tone}`]"
              :aria-label="
                isComingSoonGoal(objective.goal)
                  ? `${objective.title}: em breve. Criar conta`
                  : `Começar com ${objective.title}`
              "
            >
              <span class="tile-top">
                <span class="tile-num" aria-hidden="true">{{
                  String(index + 1).padStart(2, '0')
                }}</span>
                <span v-if="isComingSoonGoal(objective.goal)" class="tile-soon">Em breve</span>
                <span v-else class="tile-cat">{{ categoryLabel(objective.category) }}</span>
              </span>
              <span class="tile-icon" aria-hidden="true"
                ><i :class="['bi', objective.icon]"
              /></span>
              <span class="tile-title">{{ objective.title }}</span>
              <span class="tile-text">{{ objective.blurb }}</span>
              <span v-if="objective.tags.length" class="tile-tags">
                <span v-for="tag in objective.tags.slice(0, 4)" :key="tag">{{ tag }}</span>
              </span>
              <span class="tile-go">
                {{ isComingSoonGoal(objective.goal) ? 'Criar conta' : 'Começar com este' }}
                <span class="tile-arrow" aria-hidden="true"
                  ><i class="bi bi-arrow-up-right"
                /></span>
              </span>
            </RouterLink>
          </li>
          <li class="rail-item">
            <RouterLink to="/objetivos" class="tile tile--all">
              <span class="tile-all-icon" aria-hidden="true"><i class="bi bi-grid" /></span>
              <span class="tile-title">Ver todos os objetivos</span>
              <span class="tile-text"
                >Concursos, ENEM, vestibulares e cursos. Busque pelo seu e comece por ele.</span
              >
              <span class="tile-go">
                Explorar
                <span class="tile-arrow" aria-hidden="true"
                  ><i class="bi bi-arrow-up-right"
                /></span>
              </span>
            </RouterLink>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
.rail-section {
  padding-block: clamp(48px, 6vw, 96px);
}

.rail-stage {
  display: grid;
  /* Sem isto a janela do trilho cresce até a largura de todos os cartões (item de grid
     com largura mínima automática) e não sobra caminho para andar. */
  grid-template-columns: minmax(0, 1fr);
  gap: clamp(24px, 3vw, 40px);
}

.rail-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}

.rail-meta {
  display: grid;
  gap: 10px;
  justify-items: end;
  min-width: 160px;
}

.rail-count,
.rail-hint {
  color: var(--band-muted);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.08em;
}

.rail-hint {
  display: none;
}

.rail-bar {
  width: 160px;
  height: 3px;
  border-radius: 3px;
  background: var(--band-line);
  overflow: hidden;
}

.rail-bar-fill {
  display: block;
  height: 100%;
  background: var(--band-em);
  transform-origin: left;
  transform: scaleX(0.12);
}

/* ---------- Trilho nativo (celular, toque, reduced-motion) ---------- */
.rail-viewport {
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
  scroll-padding-inline: max(16px, (100% - var(--pub-width, 1200px)) / 2);
  scrollbar-width: none;
}

.rail-viewport::-webkit-scrollbar {
  display: none;
}

.rail-track {
  display: flex;
  gap: clamp(14px, 1.6vw, 22px);
  width: max-content;
  margin: 0;
  padding: 8px max(16px, (100vw - var(--pub-width, 1200px)) / 2) 24px;
  list-style: none;
}

.rail-item {
  scroll-snap-align: start;
}

/* ---------- Cartão ---------- */
.tile {
  --tone: var(--pub-blue);
  --tone-ink: #ffffff;
  position: relative;
  display: grid;
  grid-template-rows: auto auto auto 1fr auto auto;
  gap: 14px;
  width: clamp(270px, 26vw, 340px);
  height: clamp(400px, 52svh, 460px);
  padding: clamp(22px, 2.2vw, 30px);
  overflow: hidden;
  border: 1px solid var(--band-line);
  border-radius: calc(var(--pub-radius, 24px) + 4px);
  background:
    radial-gradient(
      120% 70% at 100% 0%,
      color-mix(in srgb, var(--tone) 22%, transparent),
      transparent 60%
    ),
    var(--band-card);
  color: var(--band-text);
  text-decoration: none;
  transition:
    transform 0.35s cubic-bezier(0.22, 1, 0.36, 1),
    border-color 0.35s,
    box-shadow 0.35s;
}

.tone-sun {
  --tone: var(--pub-sun);
  --tone-ink: var(--pub-ink);
}
.tone-orange {
  --tone: var(--pub-orange);
  --tone-ink: var(--pub-ink);
}
.tone-mint {
  --tone: var(--pub-mint);
  --tone-ink: var(--pub-ink);
}

.tile:hover,
.tile:focus-visible {
  transform: translate3d(0, -6px, 0);
  border-color: color-mix(in srgb, var(--tone) 60%, var(--band-line));
  box-shadow: 0 26px 50px -24px color-mix(in srgb, var(--tone) 55%, transparent);
}

.tile:focus-visible {
  outline: 3px solid var(--tone);
  outline-offset: 3px;
}

.tile-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.tile-num {
  color: transparent;
  font-size: calc(44px * var(--font-scale, 1));
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.04em;
  -webkit-text-stroke: 1.5px color-mix(in srgb, var(--band-text) 40%, transparent);
}

.tile-cat {
  color: var(--band-muted);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.1em;
  text-align: right;
  text-transform: uppercase;
}

.tile-soon {
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--tone);
  color: var(--tone-ink);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.tile-icon,
.tile-all-icon {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border-radius: 20px;
  background: var(--tone);
  color: var(--tone-ink);
  font-size: calc(28px * var(--font-scale, 1));
  transition: transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.tile:hover .tile-icon {
  transform: rotate(-8deg) scale(1.08);
}

.tile-title {
  font-size: calc(clamp(22px, 2vw, 28px) * var(--font-scale, 1));
  font-weight: 800;
  line-height: 1.12;
  letter-spacing: -0.02em;
}

.tile-text {
  color: var(--band-muted);
  font-size: calc(14px * var(--font-scale, 1));
  line-height: 1.55;
}

.tile-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tile-tags span {
  padding: 4px 10px;
  border: 1px solid var(--band-line);
  border-radius: 999px;
  color: var(--band-muted);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
}

.tile-go {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 14px;
  border-top: 1px solid var(--band-line);
  color: var(--band-text);
  font-size: calc(14px * var(--font-scale, 1));
  font-weight: 800;
}

.tile-arrow {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--band-line);
  border-radius: 50%;
  transition:
    background-color 0.3s,
    color 0.3s,
    transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.tile:hover .tile-arrow {
  border-color: var(--tone);
  background: var(--tone);
  color: var(--tone-ink);
  transform: rotate(45deg);
}

.tile--all {
  --tone: var(--band-em);
  grid-template-rows: auto auto 1fr auto;
  align-content: start;
  border-style: dashed;
  background: transparent;
}

.tile-all-icon {
  color: var(--band-bg, #fff);
}

/* ---------- Desktop preso: a rolagem vertical anda o trilho ---------- */
.rail-section.is-pinned {
  height: calc(100svh + var(--travel, 0px) * 1.2);
  padding-block: 0;
}

.is-pinned .rail-stage {
  position: sticky;
  top: 0;
  align-content: center;
  height: 100svh;
  padding-top: 66px;
}

.is-pinned .rail-viewport {
  overflow-x: clip;
  overflow-clip-margin: 24px;
  scroll-snap-type: none;
}

.is-pinned .rail-track {
  will-change: transform;
}

@media (max-width: 899px), (hover: none) {
  .rail-meta {
    justify-items: start;
  }

  .rail-hint {
    display: inline-flex;
    gap: 8px;
    align-items: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tile,
  .tile-icon,
  .tile-arrow {
    transition: none;
  }
}
</style>
