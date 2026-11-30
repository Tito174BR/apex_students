import type { Directive } from 'vue'

/**
 * `v-reveal` ou `v-reveal="120"` (atraso em ms, para escalonar cards): o elemento
 * sobe devagar ao entrar na tela. Sem IntersectionObserver, já nasce visível.
 */
export const vReveal: Directive<HTMLElement, number | undefined> = {
  mounted(el, binding) {
    el.classList.add('pub-reveal')
    if (binding.value) el.style.setProperty('--reveal-delay', `${binding.value}ms`)
    if (typeof IntersectionObserver === 'undefined') {
      el.classList.add('is-visible')
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        el.classList.add('is-visible')
        observer.disconnect()
      },
      { threshold: 0.12 },
    )
    observer.observe(el)
  },
}
