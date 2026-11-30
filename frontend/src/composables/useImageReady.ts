import { ref, watch, type Ref } from 'vue'

/**
 * `true` quando a imagem da URL já baixou (ou não há imagem): serve para mostrar skeleton
 * enquanto foto ou capa carregam, inclusive capa em `background-image`, que não tem `@load`.
 * Erro de rede também encerra a espera (a tela mostra o fundo/iniciais de sempre).
 */
export function useImageReady(url: () => string | null | undefined): Ref<boolean> {
  const ready = ref(true)
  watch(
    url,
    (value, _old, onCleanup) => {
      if (!value) {
        ready.value = true
        return
      }
      ready.value = false
      let active = true
      onCleanup(() => {
        active = false
      })
      const image = new Image()
      const done = () => {
        if (active) ready.value = true
      }
      image.onload = done
      image.onerror = done
      image.src = value
      // Já em cache: o navegador pode concluir antes do onload.
      if (image.complete && image.naturalWidth > 0) done()
    },
    { immediate: true },
  )
  return ready
}
