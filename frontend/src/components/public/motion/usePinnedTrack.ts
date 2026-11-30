import { ref, type Ref } from 'vue'
import { progressOf } from './engine'
import { DESKTOP, useScene } from './useScene'

interface PinnedTrackRefs {
  /** Seção alta (fica presa); recebe `--travel` para a altura. */
  root: Ref<HTMLElement | null>
  /** Janela fixa que recorta a pista. */
  viewport: Ref<HTMLElement | null>
  /** A fileira que anda na horizontal. */
  track: Ref<HTMLElement | null>
  /** Barra de progresso opcional (escala em X). */
  fill?: Ref<HTMLElement | null>
}

/**
 * Seção presa em que a rolagem vertical anda uma fileira na horizontal (desktop com mouse).
 * A distância é medida só quando o tamanho muda; na rolagem escreve apenas transforms.
 * Fora do desktop (ou com reduced-motion) `enabled` fica falso e o CSS mostra a versão
 * nativa (lista ou carrossel com scroll-snap).
 */
export function usePinnedTrack(refs: PinnedTrackRefs, count: () => number) {
  const current = ref(0)
  let travel = 0

  const { enabled } = useScene(refs.root, {
    media: DESKTOP,
    measure() {
      const win = refs.viewport.value
      const list = refs.track.value
      const root = refs.root.value
      if (!win || !list || !root) return
      const next = Math.max(0, list.scrollWidth - win.clientWidth)
      if (next === travel) return
      travel = next
      root.style.setProperty('--travel', `${travel}px`)
    },
    update(state, scene) {
      const p = progressOf(scene.box, state.scroll, state.viewport, 'pinned')
      const list = refs.track.value
      if (list) list.style.transform = `translate3d(${(-p * travel).toFixed(1)}px, 0, 0)`
      const n = Math.max(1, count())
      const fill = refs.fill?.value
      if (fill) fill.style.transform = `scaleX(${(1 / n + p * (1 - 1 / n)).toFixed(4)})`
      const index = Math.min(n - 1, Math.round(p * (n - 1)))
      if (index !== current.value) current.value = index
    },
    reset(el) {
      travel = 0
      current.value = 0
      el.style.removeProperty('--travel')
      refs.track.value?.style.removeProperty('transform')
      refs.fill?.value?.style.removeProperty('transform')
    },
  })

  return { enabled, current }
}
