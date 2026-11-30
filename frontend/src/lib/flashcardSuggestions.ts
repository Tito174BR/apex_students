// Cartões sugeridos pela IA no formato "P: ... / R: ..." (assist FLASHCARDS). A IA só sugere:
// o aluno escolhe e o servidor valida ao salvar (BR-STUDY-008 a 010).
export const SUGGESTION_FRONT_MAX = 300
export const SUGGESTION_BACK_MAX = 1000

export interface SuggestedCard {
  front: string
  back: string
}

export function parseFlashcardSuggestions(text: string): SuggestedCard[] {
  const cards: SuggestedCard[] = []
  let front = ''
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/^\s*(?:\d+[.)]\s*)?[*_]*/, '').trim()
    const question = /^P\s*[:\-–]\s*(.+)$/i.exec(line)
    const answer = /^R\s*[:\-–]\s*(.+)$/i.exec(line)
    if (question) front = question[1]!.replace(/[*_]+$/, '').trim()
    else if (answer && front) {
      const back = answer[1]!.replace(/[*_]+$/, '').trim()
      if (front.length <= SUGGESTION_FRONT_MAX && back && back.length <= SUGGESTION_BACK_MAX)
        cards.push({ front, back })
      front = ''
    }
  }
  return cards
}
