import { describe, expect, it } from 'vitest'
import { BONUS_STOPS, bonusAfter } from '../trailBonus'

describe('bonusAfter (paradas de jogo na trilha)', () => {
  it('entra uma parada a cada 2 assuntos e nunca depois do último', () => {
    const stops = Array.from({ length: 5 }, (_, i) => bonusAfter(i, 0, 5)?.id ?? null)
    expect(stops).toEqual([null, 'quiz', null, 'flashcards', null]) // o 5º (último) fica sem parada
    expect(bonusAfter(3, 0, 4)).toBeNull() // 4º é o último
  })

  it('varia entre as unidades e cicla pelas ferramentas', () => {
    expect(bonusAfter(1, 0, 6)?.id).not.toBe(bonusAfter(1, 1, 6)?.id)
    const ids = new Set(Array.from({ length: 6 }, (_, u) => bonusAfter(1, u, 6)!.id))
    expect(ids.size).toBe(BONUS_STOPS.length)
  })

  it('unidade de um assunto só não tem parada', () => {
    expect(bonusAfter(0, 0, 1)).toBeNull()
  })
})
