<script setup lang="ts">
// Tour do app: um aviso com "Iniciar" e depois um destaque por vez (barra superior, cada aba,
// o menu lateral ☰ item a item e as laterais da Home e do Feed). Abre sozinho na primeira
// entrada da conta neste navegador (depois das boas-vindas e do objetivo) e pode ser refeito em
// Configurações. Passos (lib/appTour.ts) navegam até a página que tem o elemento e abrem o menu
// ☰ quando preciso; no celular, onde as laterais não existem, apontam o menu ☰.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { markTourSeen, tourSeen, TOUR_FINAL_HINT, TOUR_STEPS } from '@/lib/appTour'
import { useAuthStore } from '@/stores/auth'
import { useConsentStore } from '@/stores/consent'
import { useOnboardingStore } from '@/stores/onboarding'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const onboarding = useOnboardingStore()
const ui = useUiStore()
const consent = useConsentStore()
const route = useRoute()
const router = useRouter()

const index = ref(0)
const intro = ref(true)
const startButton = ref<HTMLButtonElement | null>(null)
const rect = ref<DOMRect | null>(null)
const text = ref('')
const nextButton = ref<HTMLButtonElement | null>(null)
const viewport = ref({ width: window.innerWidth, height: window.innerHeight })
let startRoute = ''
let target: Element | null = null
let run = 0

const step = computed(() => TOUR_STEPS[index.value])
const isLast = computed(() => index.value === TOUR_STEPS.length - 1)
const compact = computed(() => viewport.value.width < 640)

// --- Abre sozinho na primeira vez ------------------------------------------------------------
const ready = computed(
  () =>
    !!auth.user?.id &&
    !auth.closedBetaLocked &&
    !auth.betaWelcomePending &&
    !auth.closedBetaWelcomePending &&
    !consent.bannerVisible &&
    !!onboarding.currentObjective &&
    ui.objectiveModal === null &&
    !ui.settingsOpen &&
    !ui.immersive,
)
let autoTried = false
let autoTimer: ReturnType<typeof setTimeout> | undefined
watch(
  ready,
  (value) => {
    const id = auth.user?.id
    clearTimeout(autoTimer)
    if (!value || !id || autoTried || ui.tourOpen || tourSeen(id)) return
    autoTimer = setTimeout(() => {
      if (!ready.value) return
      autoTried = true
      markTourSeen(id) // marcado ao abrir: recarregar no meio não repete o tour
      ui.startTour()
    }, 800)
  },
  { immediate: true },
)

// --- Passos ----------------------------------------------------------------------------------
async function waitFor(selector: string, timeout = 2000): Promise<Element | null> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    // Na troca de página a antiga ainda está no DOM: vale a última.
    const found = [...document.querySelectorAll(selector)].pop()
    if (found) return found
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
  return null
}

function measure(): void {
  viewport.value = { width: window.innerWidth, height: window.innerHeight }
  rect.value = target?.getBoundingClientRect() ?? null
}

async function show(i: number): Promise<void> {
  const current = ++run
  index.value = i
  const wanted = TOUR_STEPS[i]
  if (!wanted) return finish()
  const useFallback = !!wanted.fallback && window.innerWidth < 1024
  let element: Element | null = null
  // O menu ☰ só fica aberto nos passos dele (a transição leva ~300 ms).
  const wantDrawer = !!wanted.drawer
  if (ui.tourDrawer !== wantDrawer) {
    ui.tourDrawer = wantDrawer
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
  if (useFallback && wanted.fallback) {
    element = await waitFor(wanted.fallback.target)
    text.value = wanted.fallback.text
  } else {
    if (wanted.route && !route.path.startsWith(wanted.route)) await router.push(wanted.route)
    // No menu, item ausente (ex.: conta sem objetivos) é pulado sem espera longa.
    element = await waitFor(wanted.target, wanted.drawer ? 600 : 2000)
    text.value = wanted.text
  }
  if (current !== run || !ui.tourOpen) return
  if (!element) return void (isLast.value ? finish() : show(i + 1))
  target = element
  // Abas rolam na horizontal e o menu na vertical: traz o destaque para a tela.
  element.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  measure()
  await nextTick()
  nextButton.value?.focus()
  // A página nova ainda anima a entrada: mede de novo quando assenta.
  setTimeout(() => current === run && measure(), 400)
}

function finish(): void {
  run++
  intro.value = false
  target = null
  rect.value = null
  ui.closeTour()
  if (auth.user?.id) markTourSeen(auth.user.id)
  if (startRoute && route.fullPath !== startRoute) void router.push(startRoute)
}

function start(): void {
  intro.value = false
  void show(0)
}

function next(): void {
  if (isLast.value) finish()
  else void show(index.value + 1)
}

function back(): void {
  if (index.value > 0) void show(index.value - 1)
}

watch(
  () => ui.tourOpen,
  (open) => {
    if (!open) return
    startRoute = route.fullPath
    window.addEventListener('resize', measure)
    // Primeiro o aviso; o tour só começa em "Iniciar tour".
    intro.value = true
    rect.value = null
    void nextTick(() => startButton.value?.focus())
  },
  { immediate: true },
)
watch(
  () => ui.tourOpen,
  (open) => {
    if (!open) window.removeEventListener('resize', measure)
  },
)
onBeforeUnmount(() => {
  clearTimeout(autoTimer)
  window.removeEventListener('resize', measure)
})

const PAD = 6
const spotlight = computed(() => {
  const r = rect.value
  if (!r) return {}
  return {
    top: `${r.top - PAD}px`,
    left: `${r.left - PAD}px`,
    width: `${r.width + PAD * 2}px`,
    height: `${r.height + PAD * 2}px`,
  }
})

const POPOVER_W = 340
const POPOVER_H = 260 // altura aproximada do cartão, para não sair da tela
const popover = computed(() => {
  const r = rect.value
  if (!r) return {}
  const { width, height } = viewport.value
  // Celular: faixa fixa; vai para cima quando o destaque está na metade de baixo.
  if (compact.value) {
    return r.top + r.height / 2 > height / 2 ? { top: '12px' } : { bottom: '12px' }
  }
  const clamp = (value: number) => Math.max(16, Math.min(value, width - POPOVER_W - 16))
  // Menu e barras laterais: o cartão fica ao lado do destaque; o resto, logo abaixo.
  if (step.value?.placement === 'right') {
    const top = Math.max(16, Math.min(r.top, height - POPOVER_H - 16))
    return { top: `${top}px`, left: `${clamp(r.right + PAD + 16)}px` }
  }
  // Dentro do header o cartão desce abaixo dele todo, sem cobrir a outra linha.
  const bottom = Math.max(r.bottom, target?.closest('header')?.getBoundingClientRect().bottom ?? 0)
  return { top: `${bottom + PAD + 12}px`, left: `${clamp(r.left)}px` }
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="ui.tourOpen && (intro || (rect && step))"
      class="fixed inset-0 z-[140]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-tour-title"
      data-testid="app-tour"
      @keydown.esc.stop="finish"
    >
      <!-- Bloqueia cliques no app por baixo; o recorte escurece tudo menos o destaque. -->
      <div class="absolute inset-0" :class="intro ? 'bg-black/60' : ''" />

      <div
        v-if="intro"
        class="absolute top-1/2 left-1/2 w-[min(420px,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-surface p-6 shadow-2xl"
        data-testid="tour-intro"
      >
        <span
          class="grid h-12 w-12 place-items-center rounded-2xl bg-accent/15 text-2xl text-accent"
          aria-hidden="true"
        >
          <i class="bi bi-compass" />
        </span>
        <h2 id="app-tour-title" class="mt-4 text-xl font-extrabold text-text">
          Quer conhecer o app?
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-muted">
          Um tour rápido mostra para que serve cada parte: a barra superior, as abas e o menu
          lateral. Você pode pular a qualquer momento e refazer depois em Configurações.
        </p>
        <div class="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            class="cursor-pointer rounded-xl px-4 py-2.5 text-sm font-bold text-muted hover:text-text"
            data-testid="tour-later"
            @click="finish"
          >
            Agora não
          </button>
          <button
            ref="startButton"
            type="button"
            class="cursor-pointer rounded-xl bg-accent px-5 py-2.5 text-sm font-extrabold text-on-accent"
            data-testid="tour-start"
            @click="start"
          >
            Iniciar tour
          </button>
        </div>
      </div>

      <template v-else-if="step">
        <div
          class="pointer-events-none absolute rounded-xl shadow-[0_0_0_9999px_rgb(0_0_0/0.6)] ring-2 ring-accent transition-all duration-300"
          :style="spotlight"
          aria-hidden="true"
        />

        <div
          class="absolute w-[min(340px,calc(100vw-1.5rem))] rounded-2xl border border-border bg-surface p-4 shadow-2xl"
          :class="compact ? 'inset-x-3 !w-auto' : ''"
          :style="popover"
        >
          <p class="text-xs font-bold text-muted">
            Passo {{ index + 1 }} de {{ TOUR_STEPS.length }}
          </p>
          <h2 id="app-tour-title" class="mt-1 text-base font-extrabold text-text">
            {{ step.title }}
          </h2>
          <p class="mt-1.5 text-sm leading-relaxed text-muted">{{ text }}</p>
          <p v-if="isLast" class="mt-2 text-xs leading-relaxed text-muted">{{ TOUR_FINAL_HINT }}</p>

          <div class="mt-4 flex items-center justify-between gap-2">
            <button
              type="button"
              class="cursor-pointer text-sm font-bold text-muted hover:text-text"
              data-testid="tour-skip"
              @click="finish"
            >
              {{ isLast ? 'Fechar' : 'Pular tour' }}
            </button>
            <div class="flex gap-2">
              <button
                v-if="index > 0"
                type="button"
                class="cursor-pointer rounded-xl border border-border px-3 py-2 text-sm font-bold text-text hover:bg-surface-2"
                @click="back"
              >
                Voltar
              </button>
              <button
                ref="nextButton"
                type="button"
                class="cursor-pointer rounded-xl bg-accent px-4 py-2 text-sm font-extrabold text-on-accent"
                data-testid="tour-next"
                @click="next"
              >
                {{ isLast ? 'Concluir' : 'Próximo' }}
              </button>
            </div>
          </div>
        </div>
      </template>
    </div>
  </Teleport>
</template>
