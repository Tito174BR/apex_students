// Posição do botão flutuante do VLibras: solto em qualquer ponto, ele encaixa na borda mais próxima
// (esquerda ou direita) e guarda a altura como fração da tela, para sobreviver a redimensionar.

export const DOCK_SIZE = 40
export const DOCK_MARGIN = 10

export interface DockPosition {
  side: 'left' | 'right'
  /** Altura do topo do botão, de 0 (topo) a 1 (base), já respeitando as margens. */
  top: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** `x` e `y` são o centro do botão ao soltar. */
export function dockPosition(
  x: number,
  y: number,
  viewport: { width: number; height: number },
): DockPosition {
  const range = Math.max(1, viewport.height - DOCK_SIZE - DOCK_MARGIN * 2)
  const top = clamp((y - DOCK_SIZE / 2 - DOCK_MARGIN) / range, 0, 1)
  return { side: x < viewport.width / 2 ? 'left' : 'right', top }
}

/** Altura em pixels do topo do botão para a fração guardada. */
export function dockTopPx(top: number, viewportHeight: number): number {
  const range = Math.max(1, viewportHeight - DOCK_SIZE - DOCK_MARGIN * 2)
  return Math.round(DOCK_MARGIN + clamp(top, 0, 1) * range)
}

export function parseDock(raw: string | null): DockPosition | null {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<DockPosition> | null
    if (
      value &&
      (value.side === 'left' || value.side === 'right') &&
      typeof value.top === 'number' &&
      Number.isFinite(value.top)
    )
      return { side: value.side, top: clamp(value.top, 0, 1) }
  } catch {
    // valor corrompido: volta ao lugar padrão
  }
  return null
}
