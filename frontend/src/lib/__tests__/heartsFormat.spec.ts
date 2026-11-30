import { describe, expect, it } from 'vitest'
import { untilRenewal } from '../heartsFormat'

const now = new Date('2026-10-24T12:00:00Z')
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString()

describe('untilRenewal', () => {
  it('formata minutos, horas e dias', () => {
    expect(untilRenewal(at(45), now)).toBe('em 45 min')
    expect(untilRenewal(at(200), now)).toBe('em 4 h')
    expect(untilRenewal(at(24 * 60), now)).toBe('em 1 dia')
    expect(untilRenewal(at(3 * 24 * 60 - 10), now)).toBe('em 3 dias')
  })

  it('fala "agora" quando já passou', () => {
    expect(untilRenewal(at(-5), now)).toBe('agora')
  })

  it('sem data não mostra nada', () => {
    expect(untilRenewal(null, now)).toBe('')
  })
})
