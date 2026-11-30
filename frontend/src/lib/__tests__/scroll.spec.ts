import { describe, expect, it, vi } from 'vitest'
import { scrollParentToTop } from '../scroll'

function scrollable(overflowY: string, scrollHeight: number, clientHeight: number) {
  const box = document.createElement('div')
  box.style.overflowY = overflowY
  Object.defineProperty(box, 'scrollHeight', { value: scrollHeight })
  Object.defineProperty(box, 'clientHeight', { value: clientHeight })
  box.scrollTop = 500
  return box
}

describe('scrollParentToTop', () => {
  it('sobe o primeiro ancestral que rola', () => {
    const outer = scrollable('auto', 2000, 600)
    const inner = scrollable('visible', 900, 900)
    const child = document.createElement('div')
    outer.appendChild(inner)
    inner.appendChild(child)
    document.body.appendChild(outer)
    scrollParentToTop(child)
    expect(outer.scrollTop).toBe(0)
    outer.remove()
  })

  it('sem ancestral rolável, sobe a janela (celular)', () => {
    const spy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    const child = document.createElement('div')
    document.body.appendChild(child)
    scrollParentToTop(child)
    expect(spy).toHaveBeenCalledWith(0, 0)
    spy.mockRestore()
    child.remove()
  })

  it('aceita elemento nulo', () => {
    expect(() => scrollParentToTop(null)).not.toThrow()
  })
})
