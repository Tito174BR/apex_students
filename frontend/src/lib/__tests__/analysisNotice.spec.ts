import { describe, expect, it } from 'vitest'
import { analysisNoticeMessage } from '../analysisNotice'

describe('analysisNoticeMessage', () => {
  it('IA fora do ar: batcaverna em produção, técnico fora dela', () => {
    expect(analysisNoticeMessage('AI_UNAVAILABLE', true)).toContain('batcaverna')
    expect(analysisNoticeMessage('AI_UNAVAILABLE', false)).toContain('log da API')
  })
  it('cota do aluno acabou: diz isso; sem aviso: null', () => {
    expect(analysisNoticeMessage('AI_QUOTA', true)).toContain('cota de IA')
    expect(analysisNoticeMessage(null)).toBeNull()
  })
})
