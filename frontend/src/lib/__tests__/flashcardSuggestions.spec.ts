import { describe, expect, it } from 'vitest'
import { parseFlashcardSuggestions } from '../flashcardSuggestions'

describe('parseFlashcardSuggestions', () => {
  it('lê pares P/R, com numeração e negrito da IA', () => {
    expect(
      parseFlashcardSuggestions(
        '1. **P: O que é recuperação ativa?**\nR: Tentar lembrar antes de consultar.\n\nP: Por que espaçar?\nR - Retém mais.',
      ),
    ).toEqual([
      { front: 'O que é recuperação ativa?', back: 'Tentar lembrar antes de consultar.' },
      { front: 'Por que espaçar?', back: 'Retém mais.' },
    ])
  })

  it('ignora texto solto, resposta sem pergunta e cartão longo demais', () => {
    expect(
      parseFlashcardSuggestions(`Aqui estão:\nR: sem pergunta\nP: ${'x'.repeat(301)}\nR: ok`),
    ).toEqual([])
  })
})
