import { describe, expect, it } from 'vitest'
import { parseStartQuery, startUrl } from '../startQuery'

describe('parseStartQuery', () => {
  it('aceita valores válidos', () => {
    expect(parseStartQuery({ objetivo: 'enem', horas: '3a7', prazo: '3a6meses' })).toEqual({
      goal: 'enem',
      weeklyHours: '3a7',
      timeToAchieve: '3a6meses',
    })
  })

  it('ignora valor desconhecido, repetido (array) ou de outro tipo', () => {
    expect(parseStartQuery({ objetivo: 'hacker', horas: ['3a7', 'x'], prazo: null })).toEqual({})
  })
})

describe('startUrl', () => {
  it('monta só o que foi escolhido', () => {
    expect(startUrl({})).toBe('/comecar')
    expect(startUrl({ goal: 'concurso', weeklyHours: 'ate3' })).toBe(
      '/comecar?objetivo=concurso&horas=ate3',
    )
  })
})
