import { describe, expect, it } from 'vitest'
import { stepIsReady } from '../stepReady'

const guided = { id: 's1', kind: 'GUIDED_STUDY' }

describe('stepIsReady', () => {
  it('estudo guiado só libera depois de a aula e as 3 perguntas terminarem', () => {
    expect(stepIsReady(guided, {}, [])).toBe(false)
    expect(stepIsReady(guided, { 's1:quiz': 'q', 's1:page': '4' }, [])).toBe(false)
    expect(stepIsReady(guided, { 's1:done': '1' }, [])).toBe(true)
  })

  it('o sinal é da etapa: o de outra etapa não libera', () => {
    expect(stepIsReady(guided, { 's2:done': '1' }, [])).toBe(false)
  })

  it('etapa já concluída não trava ao voltar para ela', () => {
    expect(stepIsReady(guided, {}, ['s1'])).toBe(true)
  })

  it('as outras etapas nunca travam', () => {
    for (const kind of ['RECALL', 'BREAK', 'QUESTIONS', 'CORRECTION', 'ERROR_LOG'])
      expect(stepIsReady({ id: 'x', kind }, {}, [])).toBe(true)
  })
})
