import { describe, expect, it } from 'vitest'
import { GOAL_OPTIONS } from '@/lib/onboardingOptions'
import { PUBLIC_OBJECTIVES, filterObjectives, popularObjectives, startLink } from '../objectives'

describe('objetivos públicos', () => {
  it('slugs são únicos e o goal existe no onboarding', () => {
    const slugs = PUBLIC_OBJECTIVES.map((o) => o.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    const goals = GOAL_OPTIONS.map((g) => g.id)
    for (const objective of PUBLIC_OBJECTIVES) expect(goals).toContain(objective.goal)
  })

  it('os populares cobrem as três categorias', () => {
    const categories = new Set(popularObjectives().map((o) => o.category))
    expect(categories).toEqual(new Set(['concursos', 'enem-vestibular', 'cursos']))
  })

  it('filtra por categoria e busca ignorando acento e caixa, em título e tags', () => {
    expect(
      filterObjectives(PUBLIC_OBJECTIVES, { category: 'cursos' }).every(
        (o) => o.category === 'cursos',
      ),
    ).toBe(true)
    expect(
      filterObjectives(PUBLIC_OBJECTIVES, { search: 'ENFERMAGEM' }).map((o) => o.slug),
    ).toContain('enfermagem')
    expect(
      filterObjectives(PUBLIC_OBJECTIVES, { search: 'previdencia' }).map((o) => o.slug),
    ).toEqual(['inss'])
    expect(filterObjectives(PUBLIC_OBJECTIVES, { search: 'zzz' })).toEqual([])
  })

  it('o link do cadastro leva o goal', () => {
    expect(startLink('enem')).toBe('/comecar?objetivo=enem')
  })
})
