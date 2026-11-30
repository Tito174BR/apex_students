import { onBeforeUnmount, onMounted, ref } from 'vue'

/** Media query reativa (atualiza ao redimensionar/girar). Sem matchMedia, fica `false`. */
export function useMedia(query: string) {
  const matches = ref(false)
  let list: MediaQueryList | null = null
  const sync = () => (matches.value = Boolean(list?.matches))

  onMounted(() => {
    if (typeof window.matchMedia !== 'function') return
    list = window.matchMedia(query)
    list.addEventListener?.('change', sync)
    sync()
  })
  onBeforeUnmount(() => list?.removeEventListener?.('change', sync))

  return matches
}

/** Liga a classe `is-off` enquanto o elemento está fora da tela: o CSS pausa as animações
 *  infinitas dele (`animation-play-state: paused`), que senão rodariam para sempre. */
export function usePauseOffscreen(target: { value: HTMLElement | null }) {
  let observer: IntersectionObserver | null = null
  onMounted(() => {
    const el = target.value
    if (!el || typeof IntersectionObserver === 'undefined') return
    observer = new IntersectionObserver(([entry]) =>
      el.classList.toggle('is-off', !entry?.isIntersecting),
    )
    observer.observe(el)
  })
  onBeforeUnmount(() => observer?.disconnect())
}
