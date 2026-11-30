<script setup lang="ts">
// Hero da Home. Desktop: a seção fica presa enquanto a rolagem (suave, Lenis) tira o título
// de cena e "desmonta" a janela do app em camadas de profundidade; o mouse inclina as
// camadas. Celular/toque: sem prender, só a entrada e um parallax leve, rolagem nativa.
// Tudo em transform/opacity de elementos HTML (a GPU compõe; nada de repintar SVG).
import { ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { clamp01, invalidateScenes, progressOf, refreshScenes } from './motion/engine'
import { DESKTOP, useScene } from './motion/useScene'
import { useMedia, usePauseOffscreen } from './motion/useMedia'

const root = ref<HTMLElement | null>(null)
const copy = ref<HTMLElement | null>(null)
const visual = ref<HTMLElement | null>(null)
const cue = ref<HTMLElement | null>(null)

const pinned = useMedia(DESKTOP)
// Saiu do modo preso (girou o tablet, encolheu a janela): limpa o que só existe nele.
watch(pinned, (now) => {
  if (!now) {
    for (const el of [copy.value, visual.value, cue.value]) {
      el?.style.removeProperty('transform')
      el?.style.removeProperty('opacity')
    }
    if (copy.value) copy.value.inert = false
  }
  refreshScenes()
})
usePauseOffscreen(root)

// Mouse: alvo e valor suavizado, de -1 a 1.
const mouse = { x: 0, y: 0, tx: 0, ty: 0 }
const onPointer = (event: PointerEvent) => {
  if (event.pointerType !== 'mouse' || !root.value) return
  mouse.tx = (event.clientX / window.innerWidth) * 2 - 1
  mouse.ty = (event.clientY / window.innerHeight) * 2 - 1
  invalidateScenes()
}

// Quanto a arte anda até o centro da tela: metade da coluna do texto + o espaço entre as
// colunas. Medido só no resize (larguras de layout não mudam com transform).
let centerShift = 0
const ease = (t: number) => t * t * (3 - 2 * t)

const { enabled } = useScene(root, {
  measure() {
    const text = copy.value
    const grid = text?.parentElement
    if (!text || !grid) return
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0
    centerShift = (text.offsetWidth + gap) / 2
  },
  update(state, scene) {
    const p = progressOf(
      scene.box,
      state.scroll,
      state.viewport,
      pinned.value ? 'pinned' : 'through',
    )
    mouse.x += (mouse.tx - mouse.x) * 0.08
    mouse.y += (mouse.ty - mouse.y) * 0.08
    if (Math.abs(mouse.tx - mouse.x) > 0.001 || Math.abs(mouse.ty - mouse.y) > 0.001)
      invalidateScenes()

    if (pinned.value) {
      // Título sai primeiro (até 55% da cena); a arte se abre durante toda a cena.
      const out = clamp01(p / 0.55)
      if (copy.value) {
        copy.value.style.transform = `translate3d(0, ${(-out * 110).toFixed(1)}px, 0)`
        copy.value.style.opacity = (1 - out).toFixed(3)
        // Sumido = fora do Tab e do clique (senão "Começar grátis" invisível ganharia foco).
        const gone = out >= 0.98
        if (copy.value.inert !== gone) copy.value.inert = gone
      }
      if (cue.value) cue.value.style.opacity = (1 - clamp01(p / 0.12)).toFixed(3)
      // Com o título saindo, a arte vai para o centro e cresce: vira a protagonista.
      if (visual.value) {
        const t = ease(clamp01(p / 0.6))
        const value = `translate3d(${(-centerShift * t).toFixed(1)}px, 0, 0) scale(${(1 + t * 0.14).toFixed(3)})`
        if (visual.value.style.transform !== value) visual.value.style.transform = value
      }
    }
    // Cada camada recebe o próprio transform (sem variável no contêiner, que faria o
    // navegador recalcular o estilo de todos os filhos a cada quadro), e só se mudou.
    const depth = pinned.value ? p : (p - 0.35) * 0.6
    LAYERS.forEach((layer, index) => {
      const el = layerEls[index]
      if (!el) return
      // No celular só profundidade vertical: na horizontal as camadas sairiam da tela.
      const x = pinned.value ? depth * layer.dx + mouse.x * layer.dm : 0
      const y = depth * layer.dy * (pinned.value ? 1 : 0.5) + mouse.y * layer.dm
      const scale = layer.grow ? ` scale(${(1 + depth * layer.grow).toFixed(3)})` : ''
      const value = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)${scale}`
      if (written[index] === value) return
      written[index] = value
      el.style.transform = value
    })
  },
  reset() {
    copy.value?.style.removeProperty('transform')
    copy.value?.style.removeProperty('opacity')
    if (copy.value) copy.value.inert = false
    cue.value?.style.removeProperty('opacity')
    visual.value?.style.removeProperty('transform')
    layerEls.forEach((el) => el?.style.removeProperty('transform'))
    written.length = 0
  },
})

// Profundidade de cada camada: quanto anda com a rolagem (dx/dy, px no fim da cena) e com o
// mouse (dm, px). A ordem é a do template.
const LAYERS = [
  { dx: 0, dy: 60, dm: 0, grow: 0.5 }, // brilho
  { dx: 0, dy: -40, dm: 10 }, // janela do plano
  { dx: 140, dy: -170, dm: 26 }, // anel de progresso
  { dx: -170, dy: 150, dm: 34 }, // chat do tutor
  { dx: 190, dy: 120, dm: 22 }, // flashcard
] as { dx: number; dy: number; dm: number; grow?: number }[]
const layerEls: (HTMLElement | null)[] = []
const written: string[] = []
const setLayer = (index: number) => (el: unknown) => {
  layerEls[index] = el as HTMLElement | null
}

const lines = ['Seu objetivo', 'tem um caminho.']
const pills = ['Tutor de IA', 'Plano que se adapta', 'Flashcards com revisão']
</script>

<template>
  <section
    ref="root"
    :class="['band', 'band--ink', 'hero', { 'is-pinned': enabled && pinned }]"
    @pointermove="onPointer"
  >
    <div class="hero-stage">
      <div class="pub-container hero-grid">
        <div ref="copy" class="hero-copy">
          <p class="pub-eyebrow hero-in" style="--d: 0.05s"><b>Apex Student</b> · estudos com IA</p>
          <h1 class="pub-h1 hero-title">
            <span v-for="(line, i) in lines" :key="line" class="ln"
              ><span class="ln-in" :style="{ '--d': `${0.12 + i * 0.12}s` }">{{ line }}</span></span
            >
            <span class="ln"><em class="ln-in" style="--d: 0.36s">A gente estuda junto.</em></span>
          </h1>
          <p class="pub-lead hero-in" style="--d: 0.55s">
            Organize suas dúvidas, seu plano de estudos e seu progresso em um só lugar. O Apex
            Student aprende com você a cada sessão para responder cada vez melhor.
          </p>
          <div class="hero-actions hero-in" style="--d: 0.68s">
            <RouterLink to="/comecar" class="primary-button">
              Começar grátis <i class="bi bi-arrow-up-right" />
            </RouterLink>
            <RouterLink to="/objetivos" class="secondary-button">
              Ver objetivos <i class="bi bi-arrow-down" />
            </RouterLink>
          </div>
          <ul class="hero-pills hero-in" style="--d: 0.8s">
            <li v-for="pill in pills" :key="pill">{{ pill }}</li>
          </ul>
        </div>

        <div
          ref="visual"
          class="hero-visual"
          role="img"
          aria-label="Plano de estudos, tutor de IA e flashcards"
        >
          <span :ref="setLayer(0)" class="glow" aria-hidden="true" />
          <div :ref="setLayer(1)" class="layer l-window" style="--i: 0">
            <div class="float">
              <div class="window">
                <div class="win-dots"><i /><i /><i /></div>
                <span class="sk sk-title" />
                <div v-for="row in 3" :key="row" class="win-row">
                  <span :class="['chk', `chk-${row}`]"
                    ><i v-if="row < 3" class="bi bi-check-lg"
                  /></span>
                  <span class="win-lines"
                    ><span class="sk" :style="{ width: `${88 - row * 14}%` }" /><span
                      class="sk soft"
                      :style="{ width: `${60 - row * 8}%` }"
                  /></span>
                </div>
                <span class="win-track"><span class="win-fill" /></span>
              </div>
            </div>
          </div>
          <div :ref="setLayer(2)" class="layer l-ring" style="--i: 1">
            <div class="float" style="--f: -2s">
              <div class="ring-card">
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <circle class="ring-track" cx="50" cy="50" r="36" />
                  <circle class="ring-fill" cx="50" cy="50" r="36" />
                </svg>
                <i class="bi bi-stars" />
              </div>
            </div>
          </div>
          <div :ref="setLayer(3)" class="layer l-chat" style="--i: 2">
            <div class="float" style="--f: -5s">
              <div class="chat">
                <span class="chat-who"><i class="bi bi-chat-dots" /> Tutor</span>
                <span class="sk" style="width: 92%" />
                <span class="sk" style="width: 70%" />
                <span class="sk soft" style="width: 44%" />
              </div>
            </div>
          </div>
          <div :ref="setLayer(4)" class="layer l-flash" style="--i: 3">
            <div class="float" style="--f: -8s">
              <div class="flash">
                <span class="flash-tag">Revisar hoje</span>
                <span class="sk ink" style="width: 64%" />
                <span class="sk ink soft" style="width: 82%" />
                <span class="sk ink soft" style="width: 46%" />
              </div>
            </div>
          </div>
        </div>
      </div>
      <span ref="cue" class="hero-cue" aria-hidden="true">Role <i class="bi bi-arrow-down" /></span>
    </div>
  </section>
</template>

<style scoped>
.hero {
  padding-block: clamp(28px, 4vw, 64px);
}

.hero-stage {
  position: relative;
}

.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: clamp(24px, 4vw, 64px);
  align-items: center;
}

.hero-copy {
  display: grid;
  gap: 22px;
  justify-items: start;
  will-change: transform, opacity;
}

/* ---------- Entrada (só transform/opacity) ---------- */
.hero-title {
  display: grid;
  margin: 0;
  font-size: calc(clamp(40px, min(5vw, 8svh), 84px) * var(--font-scale, 1));
  line-height: 0.98;
  letter-spacing: -0.035em;
}

.ln {
  display: block;
  overflow: clip;
  overflow-clip-margin: 0.12em;
  padding-bottom: 0.06em;
}

.ln-in {
  display: inline-block;
  animation: line-up 1.1s cubic-bezier(0.16, 1, 0.3, 1) var(--d, 0s) both;
}

.hero-in {
  animation: fade-up 1s cubic-bezier(0.16, 1, 0.3, 1) var(--d, 0s) both;
}

@keyframes line-up {
  from {
    transform: translate3d(0, 105%, 0);
  }
}

@keyframes fade-up {
  from {
    opacity: 0;
    transform: translate3d(0, 24px, 0);
  }
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
}

.hero-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hero-pills li {
  padding: 8px 16px;
  border: 1px solid var(--band-line);
  border-radius: 999px;
  color: var(--band-text);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 700;
}

/* ---------- Arte em camadas ---------- */
.hero-visual {
  position: relative;
  aspect-ratio: 1 / 0.92;
  width: 100%;
  max-width: 600px;
  justify-self: center;
}

.is-pinned .hero-visual {
  will-change: transform;
}

.glow {
  position: absolute;
  inset: 4% 6%;
  border-radius: 50%;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--pub-sun) 30%, transparent),
    transparent
  );
  will-change: transform;
}

.layer {
  position: absolute;
  will-change: transform;
  animation: pop-in 0.9s cubic-bezier(0.34, 1.4, 0.64, 1) calc(0.5s + var(--i) * 0.12s) backwards;
}

@keyframes pop-in {
  from {
    opacity: 0;
    scale: 0.85;
  }
}

.float {
  animation: float 9s ease-in-out var(--f, 0s) infinite;
}

@keyframes float {
  50% {
    transform: translate3d(0, -12px, 0);
  }
}

/* Fora da tela, nada fica animando à toa. */
.hero.is-off .float {
  animation-play-state: paused;
}

.l-window {
  inset: 12% 22% 14% 8%;
}
.l-window .float,
.window {
  height: 100%;
}
.l-ring {
  top: 0;
  right: 0;
  width: 30%;
}
.l-chat {
  bottom: 2%;
  left: 0;
  width: 52%;
}
.l-flash {
  right: 2%;
  bottom: 12%;
  width: 34%;
  rotate: 7deg;
}

.window,
.ring-card,
.chat {
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: var(--pub-ink-2);
  box-shadow: 0 24px 60px rgba(4, 8, 22, 0.35);
}

.window {
  display: grid;
  align-content: start;
  gap: 18px;
  padding: clamp(18px, 2.4vw, 30px);
  border-radius: 26px;
}

.win-dots {
  display: flex;
  gap: 8px;
}
.win-dots i {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #ff6b6b;
}
.win-dots i:nth-child(2) {
  background: var(--pub-sun);
}
.win-dots i:nth-child(3) {
  background: var(--pub-mint);
}

.sk {
  display: block;
  height: 11px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.26);
}
.sk.soft {
  background: rgba(255, 255, 255, 0.13);
}
.sk-title {
  width: 48%;
  height: 14px;
}

.win-row {
  display: grid;
  grid-template-columns: 30px 1fr;
  gap: 14px;
  align-items: center;
}

.win-lines {
  display: grid;
  gap: 8px;
}

.chk {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 2px solid rgba(255, 255, 255, 0.26);
  border-radius: 50%;
  color: var(--pub-ink);
  font-size: calc(16px * var(--font-scale, 1));
}
.chk-1 {
  border: 0;
  background: var(--pub-mint);
}
.chk-2 {
  border: 0;
  background: var(--pub-sun);
}

.win-track {
  display: block;
  height: 9px;
  margin-top: auto;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}
.win-fill {
  display: block;
  width: 100%;
  height: 100%;
  background: var(--pub-sun);
  transform-origin: left;
  animation: grow 2.2s cubic-bezier(0.16, 1, 0.3, 1) 0.9s both;
}
@keyframes grow {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(0.68);
  }
}

.ring-card {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border-radius: 24px;
  color: var(--pub-sun);
  font-size: calc(clamp(18px, 2vw, 26px) * var(--font-scale, 1));
}
.ring-card svg {
  position: absolute;
  inset: 14%;
  rotate: -90deg;
}
.ring-track,
.ring-fill {
  fill: none;
  stroke-width: 9;
}
.ring-track {
  stroke: rgba(255, 255, 255, 0.14);
}
.ring-fill {
  stroke: var(--pub-mint);
  stroke-linecap: round;
  stroke-dasharray: 226;
  stroke-dashoffset: 70;
}

.chat {
  display: grid;
  gap: 9px;
  padding: 18px 20px 22px;
  border-radius: 22px 22px 22px 6px;
}
.chat-who {
  color: var(--pub-on-ink-muted, rgba(255, 255, 255, 0.7));
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.04em;
}

.flash {
  display: grid;
  gap: 9px;
  padding: 18px;
  border-radius: 20px;
  background: var(--pub-sun);
  box-shadow: 0 24px 50px rgba(4, 8, 22, 0.3);
}
.flash-tag {
  color: var(--pub-ink);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 900;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.sk.ink {
  background: rgba(10, 17, 40, 0.55);
}
.sk.ink.soft {
  background: rgba(10, 17, 40, 0.25);
}

.hero-cue {
  display: none;
}

/* ---------- Desktop preso ---------- */
.hero.is-pinned {
  height: 170svh;
  padding-block: 0;
}

.is-pinned .hero-stage {
  /* O cabeçalho (sticky, 82px) fica acima: o palco ocupa exatamente o resto da tela. */
  position: sticky;
  top: var(--hero-header, 82px);
  display: grid;
  align-items: center;
  height: calc(100svh - var(--hero-header, 82px));
}

.is-pinned .hero-cue {
  position: absolute;
  bottom: 24px;
  left: 50%;
  display: inline-flex;
  gap: 8px;
  translate: -50% 0;
  color: var(--band-muted);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.is-pinned .hero-cue i {
  display: inline-block;
  animation: nudge 1.6s ease-in-out infinite;
}

@keyframes nudge {
  50% {
    transform: translate3d(0, 5px, 0);
  }
}

.hero.is-off .hero-cue i {
  animation-play-state: paused;
}

/* ---------- Responsivo ---------- */
@media (max-width: 899px) {
  .hero-grid {
    grid-template-columns: 1fr;
  }

  .hero-visual {
    max-width: 440px;
    justify-self: start;
  }
}

@media (max-width: 560px) {
  .hero-actions > * {
    flex: 1 1 100%;
  }

  .hero-visual {
    max-width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ln-in,
  .hero-in,
  .layer,
  .float,
  .win-fill,
  .hero-cue i {
    animation: none;
  }

  .win-fill {
    transform: scaleX(0.68);
  }
}
</style>
