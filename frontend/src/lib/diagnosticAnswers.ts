import type { DiagnosticAnswer, DiagnosticQuestion, OptionKey } from '@/types/api'

// Resposta do aluno a uma questão do diagnóstico, como a tela guarda.
export interface QuizResponse {
  choice: OptionKey | 'DONT_KNOW' | null
  /** "Chutei" — só vale junto de uma alternativa (nunca com "Não sei"). */
  guessed: boolean
}

/**
 * Monta as respostas no formato do contrato do backend (DiagnosticAnswer).
 * A comparação com `correctKey` é a ÚNICA lógica local do diagnóstico e é
 * temporária: quando houver persistência, a correção passa pro servidor
 * (BACKEND_PENDENCIAS §7, P2). Quem decide a entrada é o backend.
 * Questões sem resposta ficam de fora.
 */
export function buildDiagnosticAnswers(
  questions: readonly DiagnosticQuestion[],
  responses: readonly QuizResponse[],
): DiagnosticAnswer[] {
  return questions.flatMap((question, index) => {
    const response = responses[index]
    if (!response?.choice) return []
    const dontKnow = response.choice === 'DONT_KNOW'
    return [
      {
        difficulty: question.difficulty,
        outcome: dontKnow
          ? 'DONT_KNOW'
          : response.choice === question.correctKey
            ? 'CORRECT'
            : 'WRONG',
        guessed: dontKnow ? false : response.guessed,
        source: question.source,
        ...(question.concept ? { concept: question.concept } : {}),
      },
    ]
  })
}
