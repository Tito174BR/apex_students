import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { addScene, type FrameState, type Scene } from './engine'

interface SceneOptions {
  /**
   * Media query que precisa valer para a cena animar. Reduced-motion sempre desliga.
   * Reage a mudanças (girar o tablet, redimensionar, ligar reduced-motion).
   */
  media?: string
  update: (state: FrameState, scene: Scene) => void
  measure?: (scene: Scene) => void
  /** Desfaz o que a cena escreveu quando ela desliga (volta ao estado estático). */
  reset?: (el: HTMLElement) => void
}

/** Cena ligada à rolagem. `enabled` falso = mostrar o estado final, estático. */
export function useScene(target: Ref<HTMLElement | null>, options: SceneOptions) {
  const enabled = ref(false)
  const queries: MediaQueryList[] = []
  let remove: (() => void) | null = null

  const sync = () => {
    const el = target.value
    const [reduce, media] = queries
    const want = Boolean(el) && !reduce?.matches && (!media || media.matches)
    if (want === enabled.value) return
    enabled.value = want
    if (want && el) {
      remove = addScene({ el, update: options.update, measure: options.measure })
    } else {
      remove?.()
      remove = null
      if (el) options.reset?.(el)
    }
  }

  onMounted(() => {
    if (typeof window.matchMedia !== 'function' || typeof ResizeObserver === 'undefined') return
    queries.push(window.matchMedia('(prefers-reduced-motion: reduce)'))
    if (options.media) queries.push(window.matchMedia(options.media))
    queries.forEach((q) => q.addEventListener?.('change', sync))
    sync()
  })

  onBeforeUnmount(() => {
    queries.forEach((q) => q.removeEventListener?.('change', sync))
    remove?.()
  })

  return { enabled }
}

/** Desktop com mouse/trackpad e altura suficiente (numa tela baixa o hero preso não cabe):
 *  onde vale prender seções e fazer cenas longas. */
export const DESKTOP =
  '(min-width: 900px) and (min-height: 700px) and (hover: hover) and (pointer: fine)'
