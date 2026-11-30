<script setup lang="ts">
// "Como funciona": uma tela por etapa, em trilho lateral. Desktop com mouse: a seção
// fica presa e a rolagem (suave, Lenis) passa os painéis para o lado; cada painel tem
// fundo e textura próprios, então a cor da página muda conforme a etapa. Celular/toque ou
// reduced-motion: os painéis empilham na vertical.
// As animações de cada etapa (CSS, só transform/opacity) rodam apenas no painel ativo.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { HOW_IT_WORKS } from '@/content/public/howItWorks'
import { usePinnedTrack } from './motion/usePinnedTrack'

const steps = HOW_IT_WORKS
const root = ref<HTMLElement | null>(null)
const viewport = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const fill = ref<HTMLElement | null>(null)
const { enabled, current } = usePinnedTrack({ root, viewport, track, fill }, () => steps.length)

// Fora do modo preso, o painel ativo é o que está na tela (anima ao aparecer).
const visible = ref<number[]>([])
let observer: IntersectionObserver | null = null
const isActive = (index: number) =>
  enabled.value ? current.value === index : visible.value.includes(index)

const observePanels = () => {
  observer?.disconnect()
  observer = null
  if (enabled.value || typeof IntersectionObserver === 'undefined' || !track.value) return
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const index = Number((entry.target as HTMLElement).dataset.index)
        if (entry.isIntersecting && !visible.value.includes(index))
          visible.value = [...visible.value, index]
      }
    },
    { threshold: 0.3 },
  )
  Array.from(track.value.children).forEach((panel) => observer!.observe(panel))
}

onMounted(observePanels)
watch(enabled, observePanels)
onBeforeUnmount(() => observer?.disconnect())

// Objetivos em volta do alvo: os disponíveis e, apagados, os que chegam em breve.
const goals = [
  { label: 'ENEM', soon: false },
  { label: 'Concurso', soon: false },
  { label: 'Personalizado', soon: false },
  { label: 'Vestibular', soon: true },
  { label: 'Faculdade', soon: true },
  { label: 'Curso técnico', soon: true },
]
const days = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
// Blocos da semana ilustrativa: [dia, linha, tipo]. Só desenho, não é plano de ninguém.
const blocks: [number, number, 'study' | 'review'][] = [
  [0, 0, 'study'],
  [0, 1, 'review'],
  [1, 0, 'study'],
  [2, 0, 'study'],
  [2, 1, 'study'],
  [3, 0, 'review'],
  [4, 0, 'study'],
  [4, 1, 'review'],
  [5, 0, 'study'],
]
const bars = [0.82, 0.64, 0.9, 0.38, 0.55, 0.3]
</script>

<template>
  <section
    id="como-funciona"
    ref="root"
    :class="['hiw', { 'is-pinned': enabled }]"
    aria-labelledby="home-como"
  >
    <div class="hiw-stage">
      <div class="hiw-bar">
        <div class="pub-container hiw-bar-inner">
          <div>
            <p class="hiw-eyebrow"><b>02</b> · Como funciona</p>
            <h2 id="home-como" class="hiw-heading">Do objetivo ao progresso.</h2>
          </div>
          <div v-if="enabled" class="hiw-progress" aria-hidden="true">
            <span class="hiw-count"
              >0{{ current + 1 }} <span>/ 0{{ steps.length }}</span></span
            >
            <span class="hiw-track-bar"><span ref="fill" class="hiw-fill" /></span>
          </div>
        </div>
      </div>

      <div ref="viewport" class="hiw-viewport">
        <ol ref="track" class="hiw-track">
          <li
            v-for="(step, index) in steps"
            :key="step.title"
            :data-index="index"
            :class="['panel', `theme-${step.theme}`, { 'is-active': isActive(index) }]"
          >
            <span class="panel-texture" aria-hidden="true" />
            <div class="pub-container panel-grid">
              <div class="panel-copy">
                <span class="panel-num" aria-hidden="true">0{{ index + 1 }}</span>
                <h3 class="panel-title" :aria-label="step.title">
                  <span v-for="(line, i) in step.lines" :key="line" class="ln" aria-hidden="true"
                    ><span class="ln-in" :style="{ '--d': `${0.08 + i * 0.1}s` }">{{
                      line
                    }}</span></span
                  >
                </h3>
                <p class="panel-text">{{ step.text }}</p>
                <ul class="panel-points">
                  <li
                    v-for="(point, i) in step.points"
                    :key="point"
                    :style="{ '--d': `${0.35 + i * 0.08}s` }"
                  >
                    <i class="bi bi-check2" aria-hidden="true" /> {{ point }}
                  </li>
                </ul>
              </div>

              <!-- Ilustrações: decorativas, o texto ao lado já diz tudo. -->
              <div class="panel-visual" aria-hidden="true">
                <div v-if="step.visual === 'goal'" class="v-goal">
                  <span class="ring r1" /><span class="ring r2" /><span class="ring r3" />
                  <span class="target"><i class="bi bi-bullseye" /></span>
                  <span
                    v-for="(goal, i) in goals"
                    :key="goal.label"
                    :class="['chip', { 'chip--on': i === 1, 'chip--soon': goal.soon }]"
                    :style="{ '--i': i }"
                    >{{ goal.label }}</span
                  >
                </div>

                <div v-else-if="step.visual === 'plan'" class="v-plan">
                  <div class="week">
                    <span v-for="day in days" :key="day" class="day">{{ day }}</span>
                    <span
                      v-for="([day, row, kind], i) in blocks"
                      :key="i"
                      :class="['block', `block--${kind}`]"
                      :style="{ gridColumn: day + 1, gridRow: row + 2, '--i': i }"
                    />
                  </div>
                  <div class="legend">
                    <span><i class="dot dot--study" /> Estudo</span>
                    <span><i class="dot dot--review" /> Revisão</span>
                  </div>
                </div>

                <div v-else-if="step.visual === 'support'" class="v-support">
                  <div class="chat">
                    <span class="bubble bubble--me">Não entendi essa questão 😕</span>
                    <span class="bubble bubble--tutor typing"><i /><i /><i /></span>
                    <span class="bubble bubble--tutor answer">
                      <b><i class="bi bi-stars" /> Tutor</b>
                      <span class="sk" /><span class="sk" /><span class="sk short" />
                    </span>
                  </div>
                  <div class="card3d">
                    <div class="card3d-inner">
                      <span class="face front"><i class="bi bi-question-lg" /></span>
                      <span class="face back"><i class="bi bi-check2" /> Lembrei!</span>
                    </div>
                  </div>
                </div>

                <div v-else class="v-progress">
                  <div class="chart">
                    <span
                      v-for="(value, i) in bars"
                      :key="i"
                      :class="['bar', { 'bar--low': value < 0.5 }]"
                      :style="{ '--v': value, '--i': i }"
                    />
                  </div>
                  <div class="legend">
                    <span><i class="dot dot--ok" /> Já domina</span>
                    <span><i class="dot dot--low" /> Pede revisão</span>
                  </div>
                </div>
              </div>
            </div>
          </li>
        </ol>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* ---------- Paletas por painel (fixas nos dois temas, como faixas de cor) ---------- */
.theme-ink {
  --bg: #0b1226;
  --fg: #f4f6fb;
  --muted: rgba(244, 246, 251, 0.68);
  --accent: var(--pub-sun);
  --line: rgba(255, 255, 255, 0.14);
  --surface: #141d36;
}
.theme-paper {
  --bg: #f2ede3;
  --fg: #141821;
  --muted: rgba(20, 24, 33, 0.68);
  --accent: #c2410c;
  --line: rgba(20, 24, 33, 0.14);
  --surface: #fffdf8;
}
.theme-blue {
  --bg: #2456e6;
  --fg: #ffffff;
  --muted: rgba(255, 255, 255, 0.78);
  --accent: var(--pub-sun);
  --line: rgba(255, 255, 255, 0.22);
  --surface: #ffffff;
}
.theme-sun {
  --bg: #ffc23d;
  --fg: #141821;
  --muted: rgba(20, 24, 33, 0.72);
  --accent: #141821;
  --line: rgba(20, 24, 33, 0.18);
  --surface: #fffaf0;
}

.hiw {
  position: relative;
  overflow-x: clip;
  background: #0b1226;
}

/* ---------- Barra fixa do topo (legível em qualquer painel) ---------- */
.hiw-bar {
  padding-top: clamp(40px, 5vw, 72px);
  background: #0b1226;
  color: #f4f6fb;
}

.hiw-bar-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}

.hiw-eyebrow {
  margin: 0 0 8px;
  color: rgba(244, 246, 251, 0.7);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.hiw-eyebrow b {
  color: var(--pub-sun);
}

.hiw-heading {
  margin: 0;
  font-size: calc(clamp(20px, 2vw, 28px) * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: -0.02em;
}

.hiw-progress {
  display: grid;
  gap: 8px;
  justify-items: end;
}

.hiw-count {
  font-size: calc(22px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.04em;
}

.hiw-count span {
  opacity: 0.5;
}

.hiw-track-bar {
  width: 180px;
  height: 3px;
  border-radius: 3px;
  background: currentColor;
  overflow: hidden;
  opacity: 0.9;
}

.hiw-fill {
  display: block;
  height: 100%;
  background: var(--pub-sun);
  transform-origin: left;
  transform: scaleX(0.25);
}

/* ---------- Painéis ---------- */
.hiw-viewport {
  container-type: inline-size;
}

.hiw-track {
  margin: 0;
  padding: 0;
  list-style: none;
}

.panel {
  position: relative;
  display: grid;
  align-items: center;
  min-height: 100svh;
  padding-block: clamp(56px, 8vw, 110px);
  overflow: hidden;
  background: var(--bg);
  color: var(--fg);
}

/* Textura: grão (ruído SVG, rasterizado uma vez e repetido) + desenho próprio do tema. */
.panel-texture {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
  opacity: 0.22;
}

.theme-ink .panel-texture,
.theme-blue .panel-texture {
  opacity: 0.35;
}

.theme-paper .panel-texture {
  background-image:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"),
    radial-gradient(circle, rgba(20, 24, 33, 0.16) 1.2px, transparent 1.6px);
  background-size:
    180px 180px,
    24px 24px;
}

.theme-blue .panel-texture {
  background-image:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"),
    repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.07) 0 1px, transparent 1px 34px);
  background-size:
    180px 180px,
    auto;
}

.panel-grid {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: clamp(32px, 5vw, 96px);
  align-items: center;
}

.panel-copy {
  display: grid;
  gap: 22px;
  justify-items: start;
}

.panel-num {
  color: transparent;
  font-size: calc(clamp(56px, 7vw, 110px) * var(--font-scale, 1));
  font-weight: 800;
  line-height: 0.9;
  letter-spacing: -0.05em;
  -webkit-text-stroke: 2px var(--accent);
}

.panel-title {
  display: grid;
  margin: 0;
  font-size: calc(clamp(40px, 5.4vw, 88px) * var(--font-scale, 1));
  font-weight: 800;
  line-height: 0.98;
  letter-spacing: -0.04em;
}

/* Linhas reveladas por recorte, como num livro abrindo (texto sobe por dentro). */
.ln {
  display: block;
  clip-path: inset(-0.1em -0.4em -0.18em);
}

.ln-in {
  display: inline-block;
}

.panel-text {
  max-width: 520px;
  margin: 0;
  color: var(--muted);
  font-size: calc(clamp(16px, 1.3vw, 19px) * var(--font-scale, 1));
  line-height: 1.6;
}

.panel-points {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.panel-points li {
  display: flex;
  gap: 10px;
  align-items: center;
  font-size: calc(15px * var(--font-scale, 1));
  font-weight: 700;
}

.panel-points i {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--bg);
  font-size: calc(14px * var(--font-scale, 1));
}

.panel-visual {
  position: relative;
  display: grid;
  place-items: center;
  min-height: clamp(300px, 40vw, 520px);
}

/* ---------- Ilustração 1: objetivo ---------- */
.v-goal {
  /* Raio em que os objetivos ficam em volta do alvo (no anel do meio). */
  --orbit: clamp(110px, 13vw, 170px);
  position: relative;
  width: min(100%, 460px);
  aspect-ratio: 1;
}

.ring,
.target {
  position: absolute;
  inset: 0;
  margin: auto;
  border-radius: 50%;
}

.ring {
  border: 2px solid var(--line);
}
.r1 {
  width: 92%;
  height: 92%;
}
.r2 {
  width: 66%;
  height: 66%;
}
.r3 {
  width: 40%;
  height: 40%;
}

.target {
  display: grid;
  place-items: center;
  width: 22%;
  height: 22%;
  background: var(--accent);
  color: var(--bg);
  font-size: calc(clamp(28px, 3vw, 44px) * var(--font-scale, 1));
}

.chip {
  position: absolute;
  top: 50%;
  left: 50%;
  padding: 10px 18px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--fg);
  font-size: calc(14px * var(--font-scale, 1));
  font-weight: 800;
  white-space: nowrap;
  /* Seis posições em volta do alvo (60° entre elas). */
  transform: translate(-50%, -50%) rotate(calc(var(--i) * 60deg))
    translateY(calc(-1 * var(--orbit, 170px))) rotate(calc(var(--i) * -60deg));
}

.chip--soon {
  border-style: dashed;
  background: transparent;
  color: var(--muted);
}

.chip--on {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--bg);
}

/* ---------- Ilustração 2: semana ---------- */
.v-plan {
  display: grid;
  gap: 18px;
  width: min(100%, 520px);
}

.week {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  grid-template-rows: auto repeat(2, 64px);
  gap: 8px;
  padding: 20px;
  border-radius: 24px;
  background: var(--surface);
  box-shadow: 0 30px 60px -30px rgba(20, 24, 33, 0.35);
}

.day {
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
  text-align: center;
}

.block {
  border-radius: 12px;
  transform-origin: left;
}

.block--study {
  background: var(--pub-blue);
}

.block--review {
  background: var(--pub-mint);
}

.legend {
  display: flex;
  gap: 18px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 700;
}

.legend span {
  display: inline-flex;
  gap: 8px;
  align-items: center;
}

.dot {
  width: 12px;
  height: 12px;
  border-radius: 4px;
}
.dot--study {
  background: var(--pub-blue);
}
.dot--review,
.dot--ok {
  background: var(--pub-mint);
}
.dot--low {
  background: #e4572e;
}

/* ---------- Ilustração 3: tutor + flashcard ---------- */
.v-support {
  position: relative;
  display: grid;
  gap: 24px;
  width: min(100%, 480px);
}

.chat {
  display: grid;
  gap: 12px;
}

.bubble {
  max-width: 82%;
  padding: 14px 18px;
  border-radius: 20px;
  font-size: calc(15px * var(--font-scale, 1));
  font-weight: 700;
}

.bubble--me {
  justify-self: end;
  border-bottom-right-radius: 6px;
  background: var(--pub-sun);
  color: #141821;
}

.bubble--tutor {
  justify-self: start;
  border-bottom-left-radius: 6px;
  background: var(--surface);
  color: #141821;
}

.typing {
  display: inline-flex;
  gap: 6px;
}

.typing i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.4;
}

.answer {
  display: grid;
  gap: 8px;
  width: 82%;
}

.answer b {
  font-size: calc(12px * var(--font-scale, 1));
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.sk {
  height: 10px;
  border-radius: 5px;
  background: rgba(20, 24, 33, 0.18);
}

.sk.short {
  width: 55%;
}

.card3d {
  justify-self: end;
  width: 180px;
  height: 120px;
  perspective: 800px;
}

.card3d-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
}

.face {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: 18px;
  backface-visibility: hidden;
  font-size: calc(18px * var(--font-scale, 1));
  font-weight: 800;
}

.front {
  background: var(--pub-sun);
  color: #141821;
  font-size: calc(44px * var(--font-scale, 1));
}

.back {
  background: var(--pub-mint);
  color: #141821;
  transform: rotateY(180deg);
}

/* ---------- Ilustração 4: progresso ---------- */
.v-progress {
  display: grid;
  gap: 18px;
  width: min(100%, 480px);
}

.chart {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  align-items: end;
  gap: 12px;
  height: clamp(220px, 26vw, 320px);
  padding: 22px;
  border-radius: 24px;
  background: var(--surface);
  box-shadow: 0 30px 60px -30px rgba(20, 24, 33, 0.4);
}

.bar {
  height: calc(var(--v) * 100%);
  border-radius: 10px 10px 4px 4px;
  background: var(--pub-mint);
  transform-origin: bottom;
}

.bar--low {
  background: #e4572e;
}

/* ---------- Animações: só no painel ativo (estado inicial antes de ativar) ---------- */
@media (prefers-reduced-motion: no-preference) {
  .panel .ln-in {
    transform: translate3d(0, 110%, 0);
    transition: transform 0.9s cubic-bezier(0.16, 1, 0.3, 1) var(--d, 0s);
  }
  .panel .panel-text,
  .panel .panel-points li,
  .panel .panel-num {
    opacity: 0;
    transform: translate3d(0, 18px, 0);
    transition:
      opacity 0.7s ease var(--d, 0.25s),
      transform 0.7s cubic-bezier(0.16, 1, 0.3, 1) var(--d, 0.25s);
  }
  .panel .panel-num {
    --d: 0s;
  }
  .panel.is-active .ln-in,
  .panel.is-active .panel-text,
  .panel.is-active .panel-points li,
  .panel.is-active .panel-num {
    opacity: 1;
    transform: none;
  }

  /* Objetivo: anéis pulsam, chips entram girando para o lugar, um é escolhido. */
  .panel.is-active .ring {
    animation: pulse 3.2s ease-in-out infinite;
  }
  .panel.is-active .r2 {
    animation-delay: 0.4s;
  }
  .panel.is-active .r3 {
    animation-delay: 0.8s;
  }
  .panel .chip {
    opacity: 0;
    transition: opacity 0.5s ease calc(0.2s + var(--i) * 0.08s);
  }
  .panel.is-active .chip {
    opacity: 1;
  }
  .panel.is-active .chip--soon {
    border-style: dashed;
    background: transparent;
    color: var(--muted);
  }

  .chip--on {
    animation: choose 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) 1.1s backwards;
  }
  .panel.is-active .target {
    animation: pop 0.7s cubic-bezier(0.34, 1.56, 0.64, 1) 0.1s backwards;
  }

  /* Plano: blocos entram um a um na semana. */
  .panel .block {
    transform: scaleX(0);
    transition: transform 0.55s cubic-bezier(0.16, 1, 0.3, 1) calc(0.3s + var(--i) * 0.09s);
  }
  .panel.is-active .block {
    transform: scaleX(1);
  }

  /* Tutor: pergunta, digitando, resposta; o flashcard vira. */
  .panel .bubble,
  .panel .card3d {
    opacity: 0;
    transform: translate3d(0, 14px, 0);
  }
  .panel.is-active .bubble--me {
    animation: rise 0.5s ease 0.2s forwards;
  }
  .panel.is-active .typing {
    animation:
      rise 0.4s ease 0.8s forwards,
      vanish 0.3s ease 1.9s forwards;
  }
  .panel.is-active .typing i {
    animation: blink 0.9s ease-in-out infinite;
  }
  .panel.is-active .typing i:nth-child(2) {
    animation-delay: 0.15s;
  }
  .panel.is-active .typing i:nth-child(3) {
    animation-delay: 0.3s;
  }
  .panel.is-active .answer {
    animation: rise 0.5s ease 2.1s forwards;
  }
  .panel.is-active .card3d {
    animation: rise 0.5s ease 0.5s forwards;
  }
  .panel.is-active .card3d-inner {
    animation: flip 6s cubic-bezier(0.65, 0, 0.35, 1) 1.6s infinite;
  }

  /* Progresso: barras crescem. */
  .panel .bar {
    transform: scaleY(0);
    transition: transform 0.9s cubic-bezier(0.16, 1, 0.3, 1) calc(0.25s + var(--i) * 0.08s);
  }
  .panel.is-active .bar {
    transform: scaleY(1);
  }
}

@keyframes pulse {
  50% {
    transform: scale(1.04);
    opacity: 0.55;
  }
}
@keyframes choose {
  from {
    scale: 0.8;
  }
}
@keyframes pop {
  from {
    scale: 0.4;
    opacity: 0;
  }
}
@keyframes rise {
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes vanish {
  to {
    opacity: 0;
    height: 0;
    padding: 0;
    margin: -6px 0;
  }
}
@keyframes blink {
  50% {
    opacity: 1;
  }
}
@keyframes flip {
  0%,
  35% {
    transform: rotateY(0);
  }
  50%,
  85% {
    transform: rotateY(180deg);
  }
  100% {
    transform: rotateY(360deg);
  }
}

/* ---------- Desktop preso: os painéis passam para o lado ---------- */
.hiw.is-pinned {
  height: calc(100svh + var(--travel, 0px) * 1.15);
}

.is-pinned .hiw-stage {
  position: sticky;
  top: 0;
  display: grid;
  grid-template-rows: auto 1fr;
  height: 100svh;
  overflow: hidden;
}

.is-pinned .hiw-bar {
  position: absolute;
  z-index: 2;
  top: 0;
  right: 0;
  left: 0;
  padding-top: 84px;
  background: transparent;
  color: #ffffff;
  /* Por cima de painéis de cores diferentes: a diferença mantém a leitura em todos. */
  mix-blend-mode: difference;
}

.is-pinned .hiw-viewport {
  grid-row: 1 / -1;
  overflow: clip;
}

.is-pinned .hiw-track {
  display: flex;
  height: 100%;
  will-change: transform;
}

.is-pinned .panel {
  flex: 0 0 100cqw;
  min-height: 0;
  padding-top: 150px;
}

/* ---------- Responsivo ---------- */
@media (max-width: 899px) {
  .panel-grid {
    grid-template-columns: 1fr;
  }

  .panel {
    min-height: 0;
  }

  .panel-visual {
    min-height: 0;
  }

  .chip {
    padding: 8px 12px;
    font-size: calc(12px * var(--font-scale, 1));
  }
}

@media (prefers-reduced-motion: reduce) {
  .ring,
  .card3d-inner,
  .typing i {
    animation: none;
  }

  .typing {
    display: none;
  }
}
</style>
