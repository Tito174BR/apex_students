import { describe, it, expect } from 'vitest'
import { buildDiagnosticAnswers } from '../diagnosticAnswers'
import type { DiagnosticQuestion } from '@/types/api'

const question = (over: Partial<DiagnosticQuestion> = {}): DiagnosticQuestion => ({
  id: 'q',
  source: 'AI_UNREVIEWED',
  prompt: 'Pergunta',
  options: [
    { key: 'A', text: 'a' },
    { key: 'B', text: 'b' },
    { key: 'C', text: 'c' },
    { key: 'D', text: 'd' },
  ],
  correctKey: 'B',
  difficulty: 2,
  explanation: '…',
  ...over,
})

describe('buildDiagnosticAnswers', () => {
  it('acerto com chute sai como CORRECT + guessed', () => {
    const [answer] = buildDiagnosticAnswers([question()], [{ choice: 'B', guessed: true }])
    expect(answer).toEqual({
      difficulty: 2,
      outcome: 'CORRECT',
      guessed: true,
      source: 'AI_UNREVIEWED',
    })
  })

  it('"Não sei" sai sempre com guessed false; erro sai como WRONG', () => {
    const answers = buildDiagnosticAnswers(
      [question(), question()],
      [
        { choice: 'DONT_KNOW', guessed: true },
        { choice: 'C', guessed: false },
      ],
    )
    expect(answers.map((a) => [a.outcome, a.guessed])).toEqual([
      ['DONT_KNOW', false],
      ['WRONG', false],
    ])
  })

  it('leva o conceito quando a questão tem e ignora questões sem resposta', () => {
    const answers = buildDiagnosticAnswers(
      [question({ concept: { id: 'c1', name: 'Matrizes' } }), question()],
      [
        { choice: 'B', guessed: false },
        { choice: null, guessed: false },
      ],
    )
    expect(answers).toHaveLength(1)
    expect(answers[0]?.concept).toEqual({ id: 'c1', name: 'Matrizes' })
  })
})
