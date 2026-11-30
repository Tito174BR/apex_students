// Depois de enviar um formulário a página de estudo continua rolada para baixo: sobe o primeiro
// ancestral que rola (o miolo da etapa em telas grandes) ou a própria janela (no celular).
export function scrollParentToTop(element: HTMLElement | null): void {
  try {
    for (let node = element?.parentElement; node; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node)
      if (
        (overflowY === 'auto' || overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight
      ) {
        node.scrollTop = 0
        return
      }
    }
    window.scrollTo(0, 0)
  } catch {
    // ambiente sem rolagem (testes): nada a fazer
  }
}
