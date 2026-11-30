// Por que a análise do arquivo usou os títulos em vez da IA (BR-IMPORT-009).
export type AnalysisNotice = 'AI_UNAVAILABLE' | 'AI_QUOTA'

export function analysisNoticeMessage(
  notice: AnalysisNotice | null | undefined,
  production: boolean = import.meta.env.PROD,
): string | null {
  if (notice === 'AI_QUOTA')
    return 'Sua cota de IA deste período acabou, então separamos os assuntos pelos títulos do arquivo. Quando a cota renovar, leve o documento de novo para uma análise completa.'
  if (notice === 'AI_UNAVAILABLE')
    return production
      ? 'Houve problemas em nossa batcaverna e eles devem ser resolvidos em breve. Por enquanto, separamos os assuntos pelos títulos do arquivo.'
      : 'IA indisponível (veja o log da API): a análise usou os títulos do arquivo.'
  return null
}
