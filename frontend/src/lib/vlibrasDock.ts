import { DOCK_SIZE, dockPosition, dockTopPx, parseDock, type DockPosition } from '@/lib/dragDock'

declare global {
  interface Window {
    /** O plugin expõe o botão flutuante (dentro de um shadow DOM) depois de iniciar. */
    VLibrasWidget?: { access?: HTMLElement; initBtn?: HTMLElement }
  }
}

const DOCK_KEY = 'apex-vlibras-dock'
const DRAG_THRESHOLD = 6

function readDock(): DockPosition | null {
  try {
    return parseDock(localStorage.getItem(DOCK_KEY))
  } catch {
    return null
  }
}

/** Aplica a posição por estilo inline: vence o CSS do plugin sem mexer nele. */
function applyDock(access: HTMLElement, button: HTMLElement | undefined, dock: DockPosition): void {
  const left = dock.side === 'left'
  access.style.top = `${dockTopPx(dock.top, window.innerHeight)}px`
  access.style.left = left ? '10px' : 'auto'
  access.style.right = left ? 'auto' : '10px'
  access.style.flexDirection = left ? 'row-reverse' : 'row'
  if (button) {
    button.style.left = left ? '0' : 'auto'
    button.style.right = left ? 'auto' : '0'
  }
}

/**
 * Deixa o botão do VLibras móvel: arrastar solta em qualquer ponto e ele encaixa na borda mais
 * próxima, lembrando o lugar. Um toque sem arrastar continua abrindo o VLibras.
 * shortcut: só ponteiro (mouse/toque); quem usa teclado segue abrindo o botão normalmente.
 */
export function makeDraggable(access: HTMLElement, button: HTMLElement | undefined): () => void {
  let dock = readDock()
  if (dock) applyDock(access, button, dock)
  access.style.touchAction = 'none'

  let start: { x: number; y: number; dx: number; dy: number } | null = null
  let dragging = false

  const onDown = (event: PointerEvent): void => {
    if (event.button > 0) return
    const rect = access.getBoundingClientRect()
    start = {
      x: event.clientX,
      y: event.clientY,
      dx: event.clientX - rect.left,
      dy: event.clientY - rect.top,
    }
    dragging = false
  }
  const onMove = (event: PointerEvent): void => {
    if (!start) return
    if (!dragging && Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD)
      return
    dragging = true
    // Largura fixa durante o arraste: o :hover do plugin alargaria o botão.
    access.style.width = `${DOCK_SIZE}px`
    access.style.right = 'auto'
    access.style.left = `${event.clientX - start.dx}px`
    access.style.top = `${event.clientY - start.dy}px`
  }
  const onUp = (event: PointerEvent): void => {
    if (!start) return
    if (dragging) {
      dock = dockPosition(
        event.clientX - start.dx + DOCK_SIZE / 2,
        event.clientY - start.dy + DOCK_SIZE / 2,
        {
          width: window.innerWidth,
          height: window.innerHeight,
        },
      )
      access.style.width = ''
      applyDock(access, button, dock)
      try {
        localStorage.setItem(DOCK_KEY, JSON.stringify(dock))
      } catch {
        // sem armazenamento: vale só nesta visita
      }
    }
    start = null
    // Soltar fora do botão não gera clique: não deixa o próximo toque de verdade ser engolido.
    if (dragging) setTimeout(() => (dragging = false), 100)
  }
  // O arraste não pode abrir o VLibras ao soltar: engole o clique que vem logo depois.
  const onClick = (event: Event): void => {
    if (dragging) {
      event.stopPropagation()
      event.preventDefault()
      dragging = false
    }
  }
  const onResize = (): void => {
    if (dock) applyDock(access, button, dock)
  }

  access.addEventListener('pointerdown', onDown)
  access.addEventListener('click', onClick, true)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('resize', onResize)
  return () => {
    access.removeEventListener('pointerdown', onDown)
    access.removeEventListener('click', onClick, true)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('resize', onResize)
  }
}

/** O plugin monta o botão um instante depois de iniciar: espera ele aparecer. */
export function whenButtonReady(attempt = 0): void {
  const widget = window.VLibrasWidget
  if (widget?.access) {
    makeDraggable(widget.access, widget.initBtn)
    return
  }
  if (attempt < 30) setTimeout(() => whenButtonReady(attempt + 1), 100)
}
