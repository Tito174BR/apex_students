import { describe, expect, it } from 'vitest'
import { DOCK_MARGIN, DOCK_SIZE, dockPosition, dockTopPx, parseDock } from '../dragDock'

const viewport = { width: 1000, height: 800 }

describe('dragDock', () => {
  it('encaixa na borda mais próxima', () => {
    expect(dockPosition(100, 400, viewport).side).toBe('left')
    expect(dockPosition(900, 400, viewport).side).toBe('right')
  })

  it('a altura nunca passa das margens da tela', () => {
    expect(dockPosition(500, -50, viewport).top).toBe(0)
    expect(dockPosition(500, 5000, viewport).top).toBe(1)
    expect(dockTopPx(0, 800)).toBe(DOCK_MARGIN)
    expect(dockTopPx(1, 800)).toBe(800 - DOCK_SIZE - DOCK_MARGIN)
  })

  it('a fração guardada vira a mesma posição depois de redimensionar', () => {
    const { top } = dockPosition(900, 400, viewport)
    expect(dockTopPx(top, 800)).toBe(400 - DOCK_SIZE / 2)
    expect(dockTopPx(top, 400)).toBeLessThan(400 - DOCK_SIZE)
  })

  it('ignora valor guardado inválido', () => {
    expect(parseDock('{"side":"left","top":0.3}')).toEqual({ side: 'left', top: 0.3 })
    expect(parseDock('{"side":"up","top":0.3}')).toBeNull()
    expect(parseDock('lixo')).toBeNull()
    expect(parseDock(null)).toBeNull()
    expect(parseDock('{"side":"right","top":9}')).toEqual({ side: 'right', top: 1 })
  })
})
