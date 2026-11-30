import { describe, expect, it } from 'vitest'
import { displayCents } from '../planPrice'

describe('displayCents', () => {
  it('mostra R$ 19,99 e R$ 29,99 enquanto a Aurora não publica preço', () => {
    expect(displayCents({ id: 'pro', priceCents: null })).toBe(1999)
    expect(displayCents({ id: 'apex', priceCents: null })).toBe(2999)
  })

  it('o preço publicado pela Aurora tem prioridade', () => {
    expect(displayCents({ id: 'pro', priceCents: 2490 })).toBe(2490)
  })

  it('o Gratuito segue em zero', () => {
    expect(displayCents({ id: 'free', priceCents: 0 })).toBe(0)
  })
})
