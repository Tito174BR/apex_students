<script setup lang="ts">
// "Seu começo": a faixa quente se abre até ocupar a tela e vira o começo do cadastro.
// Nome → objetivo → horas → prazo, uma pergunta por vez, com o "Seu plano" se montando ao
// lado. No fim, as respostas vão para o mesmo store do cadastro (/comecar) e a pessoa
// continua de onde parou lá (provas, curso, conta). O cadastro completo segue existindo.
// Nada aqui decide plano: só coleta escolhas (a regra fica no backend).
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { StudyGoal, TimeToAchieve, WeeklyHours } from '@/stores/onboarding'
import { useOnboardingStore } from '@/stores/onboarding'
import {
  GOAL_OPTIONS,
  PICKABLE_GOALS,
  TIME_TO_ACHIEVE_OPTIONS,
  WEEKLY_HOURS_OPTIONS,
} from '@/lib/onboardingOptions'
import { CONTINUE_QUERY } from '@/lib/startQuery'
import { clamp01, prefersReducedMotion, progressOf, refreshScenes } from './motion/engine'
import { DESKTOP, useScene } from './motion/useScene'
import { useMedia, usePauseOffscreen } from './motion/useMedia'

type Step = 'intro' | 'name' | 'goal' | 'hours' | 'time' | 'ready'
const QUESTIONS: Step[] = ['name', 'goal', 'hours', 'time']

const router = useRouter()
const onboarding = useOnboardingStore()

const step = ref<Step>('intro')
const direction = ref<'forward' | 'back'>('forward')
const name = ref('')
const goal = ref<StudyGoal | null>(null)
const hours = ref<WeeklyHours | null>(null)
const time = ref<TimeToAchieve | null>(null)

const firstName = computed(() => name.value.trim().split(/\s+/)[0] ?? '')
const questionIndex = computed(() => QUESTIONS.indexOf(step.value))
const goalLabel = computed(() => GOAL_OPTIONS.find((o) => o.id === goal.value)?.label)
const goalIcon = computed(() => GOAL_OPTIONS.find((o) => o.id === goal.value)?.icon)
const hoursLabel = computed(() => WEEKLY_HOURS_OPTIONS.find((o) => o.id === hours.value)?.label)
const timeLabel = computed(() => TIME_TO_ACHIEVE_OPTIONS.find((o) => o.id === time.value)?.label)
const answeredCount = computed(
  () => [name.value.trim(), goal.value, hours.value, time.value].filter(Boolean).length,
)

const heading = ref<HTMLElement | null>(null)
async function go(next: Step, dir: 'forward' | 'back' = 'forward') {
  direction.value = dir
  step.value = next
  // A pergunta nova recebe o foco (leitor de tela anuncia; o teclado continua dali).
  await nextTick()
  await nextTick()
  heading.value?.focus({ preventScroll: true })
}

function back() {
  const index = questionIndex.value
  if (step.value === 'ready') return go('time', 'back')
  if (index <= 0) return go('intro', 'back')
  go(QUESTIONS[index - 1] as Step, 'back')
}

// Escolher uma opção já avança (com uma pausa curta para ver a marcação).
let advanceTimer = 0
function choose<T>(setter: (value: T) => void, value: T, next: Step) {
  setter(value)
  window.clearTimeout(advanceTimer)
  advanceTimer = window.setTimeout(() => go(next), prefersReducedMotion() ? 0 : 260)
}

function submitName() {
  if (name.value.trim()) go('goal')
}

/** Leva as respostas para o cadastro e continua na primeira etapa que falta. */
function continueSignup() {
  if (!goal.value) return
  onboarding.reset()
  onboarding.setField('name', name.value.trim())
  onboarding.toggleGoal(goal.value)
  onboarding.setField('primaryGoal', goal.value)
  if (hours.value) onboarding.setField('weeklyHours', hours.value)
  if (time.value) onboarding.setField('timeToAchieve', time.value)
  void router.push({ path: '/comecar', query: { [CONTINUE_QUERY]: '1' } })
}

// Desktop: a seção fica presa; o painel nasce como um cartão no centro, cresce até ocupar
// a tela, fica cheio enquanto a pessoa responde e, na saída, recua enquanto a próxima
// seção sobe por cima (continuidade). Celular: só cresce um pouco ao entrar (a jornada
// é mais alta que a tela, não cabe presa). Tudo em transform, medido pela rolagem.
const root = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const pinned = useMedia(DESKTOP)
watch(pinned, () => refreshScenes())
usePauseOffscreen(root)

const ease = (t: number) => t * t * (3 - 2 * t)
const { enabled } = useScene(root, {
  update(state, scene) {
    const el = panel.value
    if (!el) return
    if (!pinned.value) {
      const p = progressOf(scene.box, state.scroll, state.viewport, 'enter', 0.2)
      el.style.transform = `scale(${(0.88 + p * 0.12).toFixed(4)})`
      el.style.borderRadius = `${((1 - p) * 40).toFixed(1)}px`
      return
    }
    const p = progressOf(scene.box, state.scroll, state.viewport, 'pinned')
    const grow = ease(clamp01(p / 0.3))
    const leave = ease(clamp01((p - 0.8) / 0.2))
    const scale = 0.56 + 0.44 * grow - 0.08 * leave
    const y = -leave * state.viewport * 0.04
    // Raio dividido pela escala: o canto parece igual em qualquer tamanho do cartão.
    const radius = ((1 - grow) * 36 + leave * 32) / scale
    el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`
    el.style.borderRadius = `${radius.toFixed(1)}px`
  },
  reset() {
    panel.value?.style.removeProperty('transform')
    panel.value?.style.removeProperty('border-radius')
  },
})

// Posição de cada objetivo em órbita (colunas alternadas à direita do painel).
const orbit = PICKABLE_GOALS.map((option, index) => ({
  ...option,
  index,
  style: { '--k': index, '--col': index % 3 },
}))
</script>

<template>
  <section
    id="seu-comeco"
    ref="root"
    :class="['journey', { 'is-pinned': enabled && pinned }]"
    aria-labelledby="journey-title"
  >
    <div class="journey-stage">
      <div ref="panel" class="band band--sun journey-panel">
        <!-- Fundo animado: os objetivos orbitam; o escolhido acende. Só decoração. -->
        <div class="orbit" aria-hidden="true">
          <span
            v-for="item in orbit"
            :key="item.id"
            :class="['orb', { 'is-on': goal === item.id }]"
            :style="item.style"
            ><i :class="['bi', item.icon]"
          /></span>
        </div>

        <div class="pub-container journey-grid">
          <div class="journey-main">
            <p class="pub-eyebrow journey-eyebrow">
              <b>04</b> · Seu começo
              <span v-if="questionIndex >= 0" class="journey-step"
                >Pergunta {{ questionIndex + 1 }} de {{ QUESTIONS.length }}</span
              >
            </p>

            <Transition :name="direction === 'forward' ? 'q-forward' : 'q-back'" mode="out-in">
              <!-- Abertura -->
              <div v-if="step === 'intro'" key="intro" class="q">
                <h2 id="journey-title" ref="heading" tabindex="-1" class="q-title">
                  Monte o seu começo <em>em quatro perguntas.</em>
                </h2>
                <p class="q-lead">
                  A gente leva as respostas para o cadastro e você continua de onde parou.
                </p>
                <button type="button" class="primary-button q-cta" @click="go('name')">
                  Vamos lá <i class="bi bi-arrow-right" />
                </button>
              </div>

              <!-- Nome -->
              <form v-else-if="step === 'name'" key="name" class="q" @submit.prevent="submitName">
                <h2 id="journey-title" ref="heading" tabindex="-1" class="q-title">
                  Como podemos <em>te chamar?</em>
                </h2>
                <label class="sr-only" for="journey-name">Seu nome</label>
                <input
                  id="journey-name"
                  v-model="name"
                  class="q-input"
                  type="text"
                  autocomplete="given-name"
                  maxlength="80"
                  placeholder="Seu nome"
                />
                <div class="q-actions">
                  <button type="button" class="q-back" @click="back">
                    <i class="bi bi-arrow-left" /> Voltar
                  </button>
                  <button type="submit" class="primary-button" :disabled="!name.trim()">
                    Continuar <i class="bi bi-arrow-right" />
                  </button>
                </div>
              </form>

              <!-- Objetivo -->
              <div v-else-if="step === 'goal'" key="goal" class="q">
                <h2 id="journey-title" ref="heading" tabindex="-1" class="q-title">
                  <template v-if="firstName">{{ firstName }}, </template>para o que você está
                  <em>estudando?</em>
                </h2>
                <div class="q-options q-options--goals" role="group" aria-label="Objetivo">
                  <button
                    v-for="option in PICKABLE_GOALS"
                    :key="option.id"
                    type="button"
                    :class="['q-option', { 'is-soon': option.comingSoon }]"
                    :aria-pressed="goal === option.id"
                    :disabled="option.comingSoon"
                    @click="choose((v) => (goal = v), option.id, 'hours')"
                  >
                    <i :class="['bi', option.icon]" aria-hidden="true" />
                    {{ option.label }}
                    <span v-if="option.comingSoon" class="q-soon">Em breve</span>
                  </button>
                </div>
                <div class="q-actions">
                  <button type="button" class="q-back" @click="back">
                    <i class="bi bi-arrow-left" /> Voltar
                  </button>
                </div>
              </div>

              <!-- Horas -->
              <div v-else-if="step === 'hours'" key="hours" class="q">
                <h2 id="journey-title" ref="heading" tabindex="-1" class="q-title">
                  Quanto tempo por semana <em>dá para estudar?</em>
                </h2>
                <div class="q-options" role="group" aria-label="Horas por semana">
                  <button
                    v-for="option in WEEKLY_HOURS_OPTIONS"
                    :key="option.id"
                    type="button"
                    class="q-option q-option--big"
                    :aria-pressed="hours === option.id"
                    @click="choose((v) => (hours = v), option.id, 'time')"
                  >
                    <b>{{ option.label }}</b> <span>{{ option.hint }}</span>
                  </button>
                </div>
                <div class="q-actions">
                  <button type="button" class="q-back" @click="back">
                    <i class="bi bi-arrow-left" /> Voltar
                  </button>
                </div>
              </div>

              <!-- Prazo -->
              <div v-else-if="step === 'time'" key="time" class="q">
                <h2 id="journey-title" ref="heading" tabindex="-1" class="q-title">
                  Em quanto tempo quer <em>chegar lá?</em>
                </h2>
                <div class="q-options" role="group" aria-label="Prazo">
                  <button
                    v-for="option in TIME_TO_ACHIEVE_OPTIONS"
                    :key="option.id"
                    type="button"
                    class="q-option q-option--big"
                    :aria-pressed="time === option.id"
                    @click="choose((v) => (time = v), option.id, 'ready')"
                  >
                    <b>{{ option.label }}</b>
                  </button>
                </div>
                <div class="q-actions">
                  <button type="button" class="q-back" @click="back">
                    <i class="bi bi-arrow-left" /> Voltar
                  </button>
                </div>
              </div>

              <!-- Pronto -->
              <div v-else key="ready" class="q">
                <h2 id="journey-title" ref="heading" tabindex="-1" class="q-title">
                  Pronto<template v-if="firstName">, {{ firstName }}</template
                  >.
                  <em>Seu começo está montado.</em>
                </h2>
                <p class="q-lead">
                  No cadastro você escolhe os detalhes do seu objetivo e cria a conta. É grátis.
                </p>
                <div class="q-actions">
                  <button type="button" class="q-back" @click="back">
                    <i class="bi bi-arrow-left" /> Voltar
                  </button>
                  <button type="button" class="primary-button q-cta" @click="continueSignup">
                    Continuar meu cadastro <i class="bi bi-arrow-up-right" />
                  </button>
                </div>
              </div>
            </Transition>
          </div>

          <!-- O plano se montando ao lado -->
          <aside class="plan" aria-live="polite" aria-label="Seu plano até agora">
            <div class="plan-head">
              <span class="plan-ring" :style="{ '--done': answeredCount / QUESTIONS.length }">
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <circle class="ring-bg" cx="20" cy="20" r="17" />
                  <circle class="ring-fg" cx="20" cy="20" r="17" />
                </svg>
                <b>{{ answeredCount }}/{{ QUESTIONS.length }}</b>
              </span>
              <span class="plan-title">Seu plano</span>
            </div>
            <ul class="plan-list">
              <li :class="{ 'is-set': name.trim() }">
                <i class="bi bi-person" aria-hidden="true" />
                <span>{{ firstName || 'Seu nome' }}</span>
              </li>
              <li :class="{ 'is-set': goal }">
                <i :class="['bi', goalIcon ?? 'bi-bullseye']" aria-hidden="true" />
                <span>{{ goalLabel ?? 'Objetivo' }}</span>
              </li>
              <li :class="{ 'is-set': hours }">
                <i class="bi bi-clock" aria-hidden="true" />
                <span>{{ hoursLabel ? `${hoursLabel} por semana` : 'Horas por semana' }}</span>
              </li>
              <li :class="{ 'is-set': time }">
                <i class="bi bi-flag" aria-hidden="true" />
                <span>{{ timeLabel ?? 'Prazo' }}</span>
              </li>
            </ul>
          </aside>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.journey {
  padding-block: clamp(12px, 2vw, 28px);
  overflow: clip;
}

.journey-panel {
  display: grid;
  align-items: center;
  min-height: min(100svh, 860px);
  padding-block: clamp(56px, 8vw, 110px);
  transform-origin: center top;
  will-change: transform;
}

/* ---------- Desktop: presa, de cartão a tela cheia ---------- */
.journey.is-pinned {
  height: 240svh;
  padding-block: 0;
}

.is-pinned .journey-stage {
  position: sticky;
  top: 0;
  display: grid;
  height: 100svh;
}

.is-pinned .journey-panel {
  height: 100svh;
  min-height: 0;
  padding-block: 96px 56px;
  transform-origin: center center;
  box-shadow: 0 40px 80px -40px rgba(10, 17, 40, 0.55);
}

.journey-grid {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(260px, 0.6fr);
  gap: clamp(28px, 5vw, 80px);
  align-items: center;
}

/* ---------- Fundo: objetivos em órbita (CSS puro, a GPU compõe) ---------- */
.orbit {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.orb {
  position: absolute;
  top: calc(10% + var(--k) * 12%);
  left: calc(66% + var(--col) * 11%);
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.22);
  color: rgba(10, 17, 40, 0.5);
  font-size: calc(22px * var(--font-scale, 1));
  animation: drift 10s ease-in-out calc(var(--k) * -1.4s) infinite;
  transition:
    background-color 0.4s,
    color 0.4s,
    scale 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.orb.is-on {
  background: var(--pub-ink);
  color: var(--pub-sun);
  scale: 1.35;
}

@keyframes drift {
  50% {
    transform: translate3d(0, -18px, 0) rotate(6deg);
  }
}

.journey.is-off .orb {
  animation-play-state: paused;
}

/* ---------- Pergunta ---------- */
.journey-main {
  position: relative;
  display: grid;
  gap: 20px;
}

.journey-eyebrow {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}

.journey-step {
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(10, 17, 40, 0.12);
  color: var(--band-text);
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: none;
}

.q {
  display: grid;
  gap: clamp(18px, 2.4vw, 28px);
  justify-items: start;
}

.q-title {
  margin: 0;
  color: var(--band-text);
  font-size: calc(clamp(34px, 5vw, 72px) * var(--font-scale, 1));
  font-weight: 800;
  line-height: 1.02;
  letter-spacing: -0.035em;
  text-wrap: balance;
}

.q-title:focus {
  outline: none;
}

.q-title em {
  font-style: italic;
}

.q-lead {
  max-width: 560px;
  margin: 0;
  color: var(--band-muted);
  font-size: calc(clamp(16px, 1.4vw, 19px) * var(--font-scale, 1));
  line-height: 1.55;
}

.q-input {
  width: min(100%, 560px);
  padding: 10px 2px;
  border: 0;
  border-bottom: 3px solid var(--pub-ink);
  background: transparent;
  color: var(--band-text);
  font: inherit;
  font-size: calc(clamp(28px, 3.4vw, 44px) * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: -0.02em;
}

.q-input::placeholder {
  color: rgba(10, 17, 40, 0.35);
}

.q-input:focus {
  outline: none;
  border-bottom-color: #ffffff;
}

.q-options {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.q-option {
  display: inline-flex;
  gap: 10px;
  align-items: center;
  min-height: 52px;
  padding: 12px 20px;
  border: 2px solid rgba(10, 17, 40, 0.22);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.28);
  color: var(--pub-ink);
  font: inherit;
  font-size: calc(16px * var(--font-scale, 1));
  font-weight: 800;
  cursor: pointer;
  transition:
    transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1),
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.q-option:hover {
  transform: translate3d(0, -3px, 0);
  border-color: var(--pub-ink);
}

.q-option:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.q-option:disabled:hover {
  transform: none;
  border-color: rgba(10, 17, 40, 0.22);
}

.q-soon {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--pub-ink);
  color: var(--pub-sun);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.q-option[aria-pressed='true'] {
  border-color: var(--pub-ink);
  background: var(--pub-ink);
  color: var(--pub-sun);
}

.q-option:focus-visible {
  outline: 3px solid var(--pub-ink);
  outline-offset: 3px;
}

.q-option--big {
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 150px;
  padding: 16px 22px;
}

.q-option--big b {
  font-size: calc(22px * var(--font-scale, 1));
}

.q-option--big span {
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 700;
  opacity: 0.75;
}

.q-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
}

.q-back {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  padding: 10px 4px;
  border: 0;
  background: none;
  color: var(--band-text);
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.q-back:hover {
  text-decoration: underline;
}

/* Troca de pergunta: só transform/opacity. */
.q-forward-enter-active,
.q-forward-leave-active,
.q-back-enter-active,
.q-back-leave-active {
  transition:
    opacity 0.32s ease,
    transform 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}

.q-forward-enter-from,
.q-back-leave-to {
  opacity: 0;
  transform: translate3d(0, 40px, 0);
}

.q-forward-leave-to,
.q-back-enter-from {
  opacity: 0;
  transform: translate3d(0, -40px, 0);
}

/* ---------- Seu plano ---------- */
.plan {
  position: relative;
  display: grid;
  gap: 18px;
  padding: clamp(22px, 2.4vw, 30px);
  border-radius: 28px;
  background: var(--pub-ink);
  color: var(--pub-on-ink, #fff);
  box-shadow: 0 30px 60px -30px rgba(10, 17, 40, 0.6);
}

.plan-head {
  display: flex;
  gap: 14px;
  align-items: center;
}

.plan-title {
  font-size: calc(20px * var(--font-scale, 1));
  font-weight: 800;
}

.plan-ring {
  position: relative;
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
}

.plan-ring svg {
  position: absolute;
  inset: 0;
  rotate: -90deg;
}

.plan-ring b {
  font-size: calc(13px * var(--font-scale, 1));
}

.ring-bg,
.ring-fg {
  fill: none;
  stroke-width: 4;
}

.ring-bg {
  stroke: rgba(255, 255, 255, 0.15);
}

.ring-fg {
  stroke: var(--pub-sun);
  stroke-linecap: round;
  stroke-dasharray: 106.8;
  stroke-dashoffset: calc(106.8 * (1 - var(--done, 0)));
  transition: stroke-dashoffset 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}

.plan-list {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.plan-list li {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 14px;
  border: 1px dashed rgba(255, 255, 255, 0.2);
  border-radius: 14px;
  color: rgba(255, 255, 255, 0.5);
  font-weight: 700;
  transition:
    background-color 0.3s,
    border-color 0.3s,
    color 0.3s;
}

.plan-list li.is-set {
  border-style: solid;
  border-color: color-mix(in srgb, var(--pub-sun) 60%, transparent);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  animation: pop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.plan-list li.is-set i {
  color: var(--pub-sun);
}

@keyframes pop {
  40% {
    transform: scale(1.04);
  }
}

/* ---------- Responsivo ---------- */
@media (max-width: 899px) {
  .journey {
    padding-block: 0;
  }

  .journey-grid {
    grid-template-columns: 1fr;
  }

  /* No celular a pergunta ocupa a largura toda: a órbita passaria por trás das opções. */
  .orbit {
    display: none;
  }
}

@media (max-width: 560px) {
  .q-option--big {
    flex: 1 1 calc(50% - 10px);
    min-width: 0;
  }

  .q-actions > .primary-button {
    flex: 1 1 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .orb,
  .plan-list li.is-set {
    animation: none;
  }

  .q-forward-enter-active,
  .q-forward-leave-active,
  .q-back-enter-active,
  .q-back-leave-active {
    transition: none;
  }
}
</style>
