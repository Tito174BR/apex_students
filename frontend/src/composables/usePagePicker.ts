import { onBeforeUnmount, ref } from 'vue'

// Seletor de elemento no estilo do Vue DevTools: destaca o que está sob o ponteiro e,
// no clique, devolve o texto visível daquele pedaço da tela para dar contexto ao tutor.
// Só lê texto (nunca HTML) e ignora o que estiver dentro de [data-picker-ignore].
// O servidor sanitiza e limita de novo (BR-AI-013); aqui o corte é só para a prévia.

export const PICK_TEXT_MAX = 1_500

/** Texto visível do elemento, em uma linha por bloco, sem espaços repetidos. */
export function extractElementText(el: Element, max = PICK_TEXT_MAX): string {
  const html = el as HTMLElement
  const raw =
    (typeof html.innerText === 'string' && html.innerText) ||
    el.textContent ||
    el.getAttribute('aria-label') ||
    el.getAttribute('alt') ||
    el.getAttribute('title') ||
    ''
  return raw
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, max)
}

/** Rótulo curto do alvo, como o DevTools mostra: tag e tamanho. */
export function describeElement(el: Element): string {
  const box = el.getBoundingClientRect()
  return `${el.tagName.toLowerCase()} · ${Math.round(box.width)}×${Math.round(box.height)}`
}

export function usePagePicker(onPick: (text: string) => void) {
  const picking = ref(false)
  let box: HTMLDivElement | null = null
  let label: HTMLDivElement | null = null
  let current: Element | null = null

  function pickable(target: EventTarget | null): Element | null {
    if (!(target instanceof Element)) return null
    if (target.closest('[data-picker-ignore]')) return null
    if (target === document.body || target === document.documentElement) return null
    return target
  }

  function paint(el: Element): void {
    if (!box || !label) return
    const rect = el.getBoundingClientRect()
    Object.assign(box.style, {
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      display: 'block',
    })
    label.textContent = describeElement(el)
    Object.assign(label.style, {
      top: `${Math.max(4, rect.top - 26)}px`,
      left: `${Math.max(4, rect.left)}px`,
      display: 'block',
    })
  }

  function onMove(event: PointerEvent): void {
    const el = pickable(event.target)
    if (!el || el === current) return
    current = el
    paint(el)
  }

  function onClick(event: MouseEvent): void {
    const el = pickable(event.target)
    if (!el) return
    // O clique é do seletor: não navega, não abre nada da página.
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    const text = extractElementText(el)
    stop()
    if (text) onPick(text)
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      stop()
    }
  }

  function start(): void {
    if (picking.value) return
    picking.value = true
    box = document.createElement('div')
    box.setAttribute('data-picker-ignore', '')
    box.className = 'page-picker-box'
    label = document.createElement('div')
    label.setAttribute('data-picker-ignore', '')
    label.className = 'page-picker-label'
    document.body.append(box, label)
    document.documentElement.classList.add('page-picking')
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('click', onClick, true)
    window.addEventListener('keydown', onKey, true)
  }

  function stop(): void {
    if (!picking.value) return
    picking.value = false
    current = null
    box?.remove()
    label?.remove()
    box = label = null
    document.documentElement.classList.remove('page-picking')
    window.removeEventListener('pointermove', onMove, true)
    window.removeEventListener('click', onClick, true)
    window.removeEventListener('keydown', onKey, true)
  }

  onBeforeUnmount(stop)
  return { picking, start, stop }
}
