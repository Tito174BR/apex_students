import Lenis from 'lenis'

/**
 * Motor de movimento da página pública: um único laço por quadro que
 * 1. avança o Lenis (rolagem suave com inércia, só roda/trackpad; toque fica nativo), e
 * 2. atualiza as cenas ligadas à rolagem.
 *
 * Para não travar: nenhuma cena lê layout durante a rolagem. A posição de cada cena é
 * medida de uma vez (ao montar, ao mudar tamanho, ao carregar fontes) e o progresso sai
 * só de `scrollY`. As cenas escrevem apenas `transform`/`opacity`/variáveis em elementos
 * pequenos.
 */

export interface SceneBox {
  /** Topo da cena na página (px, já somado o scroll). */
  top: number
  height: number
}

export interface Scene {
  el: HTMLElement
  box: SceneBox
  /** Chamada só quando o scroll muda e a cena está perto da tela. */
  update: (state: FrameState, scene: Scene) => void
  measure?: (scene: Scene) => void
}

export interface FrameState {
  scroll: number
  viewport: number
  /** px por quadro, com sinal (positivo descendo). Vem do Lenis ou da diferença nativa. */
  velocity: number
}

const scenes = new Set<Scene>()
let lenis: Lenis | null = null
let lenisUsers = 0
let bodyLock: MutationObserver | null = null
let frame = 0
let lastScroll = -1
let dirty = true
let resizeObserver: ResizeObserver | null = null
let viewport = 0

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Progresso de 0 a 1 de uma cena.
 * - `pinned`: 0 quando o topo chega ao topo da tela, 1 quando o fim chega ao fim
 *   (seções altas com palco `position: sticky`).
 * - `enter`: 0 quando o topo aparece embaixo, 1 quando o topo chega a `endAt` da tela.
 * - `through`: 0 quando o topo aparece embaixo, 1 quando o fim sai por cima (parallax).
 */
export function progressOf(
  box: SceneBox,
  scroll: number,
  vh: number,
  mode: 'pinned' | 'enter' | 'through' = 'enter',
  endAt = 0.3,
) {
  if (mode === 'pinned') {
    const distance = box.height - vh
    return distance <= 0 ? 0 : clamp01((scroll - box.top) / distance)
  }
  if (mode === 'through') return clamp01((scroll + vh - box.top) / (box.height + vh))
  return clamp01((scroll + vh - box.top) / (vh * (1 - endAt)))
}

const measureAll = () => {
  viewport = window.innerHeight
  const scroll = window.scrollY
  // Todas as leituras juntas, antes de qualquer escrita.
  for (const scene of scenes) {
    const rect = scene.el.getBoundingClientRect()
    scene.box = { top: rect.top + scroll, height: rect.height }
  }
  for (const scene of scenes) scene.measure?.(scene)
  dirty = true
  wake()
}

let measureQueued = false
const queueMeasure = () => {
  if (measureQueued) return
  measureQueued = true
  requestAnimationFrame(() => {
    measureQueued = false
    measureAll()
  })
}

/*
 * O laço DORME quando nada se mexe. Um requestAnimationFrame pedido em todo quadro faz o
 * navegador rodar o ciclo inteiro da thread principal a cada quadro (estilo de todas as
 * animações CSS incluso), mesmo com a página parada — medido: 60 recálculos de estilo por
 * segundo à toa. Ele acorda com rolagem, roda, toque, clique, tecla ou quando
 * uma cena pede, e volta a dormir depois de alguns quadros parados.
 */
const IDLE_FRAMES_BEFORE_SLEEP = 3
let active = false
let idleFrames = 0
let sleeping = true
// Dentro do tick, quem pede quadro (ex.: parallax do mouse) só marca `dirty`: o próprio tick
// reagenda no fim. Sem isso nasceria uma segunda cadeia de rAF, dobrando a cada quadro.
let inTick = false

const wake = () => {
  idleFrames = 0
  if (!active || frame || inTick) return
  // O Lenis mede o tempo entre quadros; depois de dormir, o intervalo seria enorme e ele
  // pularia direto para o destino em vez de deslizar.
  if (sleeping && lenis) lenis.time = 0
  sleeping = false
  frame = requestAnimationFrame(tick)
}

const tick = (time: number) => {
  frame = 0
  inTick = true
  lenis?.raf(time)
  const scroll = window.scrollY
  const changed = dirty || scroll !== lastScroll
  if (changed) {
    const state: FrameState = {
      scroll,
      viewport,
      velocity: lenis ? lenis.velocity : lastScroll < 0 ? 0 : scroll - lastScroll,
    }
    lastScroll = scroll
    dirty = false
    for (const scene of scenes) {
      // Cena longe da tela (mais de uma tela de distância) não faz nada.
      if (
        scroll + viewport * 2 < scene.box.top ||
        scroll - viewport > scene.box.top + scene.box.height
      )
        continue
      scene.update(state, scene)
    }
  }
  const moving = changed || dirty || Boolean(lenis?.isScrolling)
  idleFrames = moving ? 0 : idleFrames + 1
  inTick = false
  if (active && !frame && idleFrames < IDLE_FRAMES_BEFORE_SLEEP) frame = requestAnimationFrame(tick)
  else if (!frame) sleeping = true
}

const WAKE_EVENTS = ['scroll', 'wheel', 'touchstart', 'touchmove', 'click', 'keydown'] as const

const start = () => {
  if (active) return
  active = true
  viewport = window.innerHeight
  resizeObserver = new ResizeObserver(queueMeasure)
  resizeObserver.observe(document.documentElement)
  window.addEventListener('resize', queueMeasure)
  window.addEventListener('load', queueMeasure)
  WAKE_EVENTS.forEach((type) =>
    window.addEventListener(type, wake, { passive: true, capture: true }),
  )
  document.fonts?.ready.then(queueMeasure).catch(() => {})
  wake()
}

const stopIfIdle = () => {
  if (scenes.size || lenis || !active) return
  active = false
  if (frame) cancelAnimationFrame(frame)
  frame = 0
  sleeping = true
  lastScroll = -1
  resizeObserver?.disconnect()
  resizeObserver = null
  window.removeEventListener('resize', queueMeasure)
  window.removeEventListener('load', queueMeasure)
  WAKE_EVENTS.forEach((type) => window.removeEventListener(type, wake, { capture: true }))
}

export function addScene(scene: Omit<Scene, 'box'>) {
  const full: Scene = { ...scene, box: { top: 0, height: 0 } }
  scenes.add(full)
  start()
  queueMeasure()
  return () => {
    scenes.delete(full)
    stopIfIdle()
  }
}

/** Marca para recalcular as cenas no próximo quadro (ex.: o layout de uma cena mudou). */
export const refreshScenes = () => queueMeasure()

/** Roda as cenas no próximo quadro mesmo sem rolagem (ex.: suavizar o parallax do mouse). */
export const invalidateScenes = () => {
  dirty = true
  wake()
}

/**
 * Liga o Lenis enquanto houver quem peça (a Home). Respeita reduced-motion, inclusive se
 * a pessoa ligar no meio da visita; não mexe no toque (celular rola nativo, sem atraso).
 * Rolagens internas (modais, listas) seguem funcionando (`allowNestedScroll`).
 * Âncoras (#secao) ficam com o router/navegador: o Lenis acompanha a rolagem nativa, e
 * tratar nos dois lugares disparava três rolagens por clique.
 */
let reduceQuery: MediaQueryList | null = null
let lockedByBody = false

// Os modais do app travam a página com `overflow: hidden` no body (o autoToggle do Lenis
// só olha o html). Sem isto a roda rolaria a página por trás do modal. Também lê o estado
// na criação: o modal de login pode já estar aberto quando a Home monta.
const syncBodyLock = () => {
  const locked = document.body.style.overflow === 'hidden'
  if (locked && !lockedByBody) {
    lockedByBody = true
    lenis?.stop()
  } else if (!locked && lockedByBody) {
    lockedByBody = false
    lenis?.start()
  }
}

const createLenis = () => {
  if (lenis || prefersReducedMotion()) return
  lenis = new Lenis({
    lerp: 0.085,
    wheelMultiplier: 0.9,
    smoothWheel: true,
    syncTouch: false,
    autoToggle: true,
    allowNestedScroll: true,
    stopInertiaOnNavigate: true,
  })
  ;(window as unknown as { lenis?: Lenis }).lenis = lenis
  lockedByBody = false
  bodyLock = new MutationObserver(syncBodyLock)
  bodyLock.observe(document.body, { attributes: true, attributeFilter: ['style'] })
  syncBodyLock()
  start()
  wake()
}

const destroyLenis = () => {
  if (!lenis) return
  bodyLock?.disconnect()
  bodyLock = null
  lenis.destroy()
  lenis = null
  lockedByBody = false
  delete (window as unknown as { lenis?: Lenis }).lenis
  stopIfIdle()
}

const onReduceChange = () => (reduceQuery?.matches ? destroyLenis() : createLenis())

export function acquireSmoothScroll() {
  lenisUsers++
  if (lenisUsers === 1 && typeof window.matchMedia === 'function') {
    reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduceQuery.addEventListener?.('change', onReduceChange)
  }
  createLenis()
  let released = false
  return () => {
    if (released) return
    released = true
    lenisUsers--
    if (lenisUsers > 0) return
    reduceQuery?.removeEventListener?.('change', onReduceChange)
    reduceQuery = null
    destroyLenis()
  }
}
