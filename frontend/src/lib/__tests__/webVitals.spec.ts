import { afterEach, describe, expect, it, vi } from 'vitest'

const handlers = vi.hoisted(() => ({}) as Record<string, (metric: unknown) => void>)
vi.mock('web-vitals', () => ({
  onLCP: (fn: (metric: unknown) => void) => (handlers.LCP = fn),
  onINP: (fn: (metric: unknown) => void) => (handlers.INP = fn),
  onCLS: (fn: (metric: unknown) => void) => (handlers.CLS = fn),
}))

import { reportWebVitals } from '../webVitals'

function hide(): void {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('reportWebVitals (BR-ADMIN-008)', () => {
  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })

  it('manda um envio só com o último valor de cada métrica quando a aba fica oculta', () => {
    const send = vi.fn<(body: string) => boolean>(() => true)
    reportWebVitals(send)
    handlers.LCP!({ name: 'LCP', value: 1200 })
    handlers.LCP!({ name: 'LCP', value: 1800 })
    handlers.CLS!({ name: 'CLS', value: 0.02 })
    hide()
    hide() // nada novo: não reenvia
    expect(send).toHaveBeenCalledTimes(1)
    expect(JSON.parse(send.mock.calls[0]![0])).toEqual([
      { name: 'LCP', value: 1800 },
      { name: 'CLS', value: 0.02 },
    ])
  })
})
