import { describe, expect, it } from 'vitest'
import { HELP_GROUPS, filterHelp, mailtoSupport } from '../help'
import { SUPPORT_EMAIL } from '../legal'

describe('ajuda', () => {
  it('as perguntas têm ids únicos', () => {
    const ids = HELP_GROUPS.flatMap((group) => group.items.map((item) => item.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('a resposta dos corações segue os tetos e a renovação semanal', () => {
    const hearts = HELP_GROUPS.flatMap((g) => g.items).find((i) => i.id === 'coracoes')
    expect(hearts?.answer).toContain('35')
    expect(hearts?.answer).toContain('70')
    expect(hearts?.answer).toContain('120')
    expect(hearts?.answer).toContain('segunda-feira')
  })

  it('o mailto leva o assunto codificado', () => {
    expect(mailtoSupport('Dúvida: e-mail')).toBe(
      `mailto:${SUPPORT_EMAIL}?subject=D%C3%BAvida%3A%20e-mail`,
    )
  })

  it('a busca ignora acento e caixa, exige todos os termos e descarta grupos vazios', () => {
    const found = filterHelp(HELP_GROUPS, 'CORACOES')
    expect(found).toHaveLength(1)
    expect(found[0]?.items.map((i) => i.id)).toEqual(['coracoes'])
    expect(filterHelp(HELP_GROUPS, 'corações zzzz')).toEqual([])
    expect(filterHelp(HELP_GROUPS, '   ')).toEqual(HELP_GROUPS)
  })
})
