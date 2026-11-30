// Paradas de intervalo na trilha (como o Duolingo): entre os assuntos entram jogos e ferramentas do
// sistema para variar o estudo. Não travam nada: o assunto seguinte continua liberado.

export interface BonusStop {
  id: 'quiz' | 'memoria' | 'flashcards'
  title: string
  hint: string
  icon: string
  to: { path: string; query?: Record<string, string> }
}

export const BONUS_STOPS: readonly BonusStop[] = [
  {
    id: 'quiz',
    title: 'Quiz relâmpago',
    hint: 'Com as suas regras do caderno de erros',
    icon: 'bi-patch-question',
    to: { path: '/praticar', query: { jogo: 'quiz' } },
  },
  {
    id: 'flashcards',
    title: 'Revisar flashcards',
    hint: 'Os cartões que vencem hoje',
    icon: 'bi-layers',
    to: { path: '/flashcards' },
  },
  {
    id: 'memoria',
    title: 'Jogo da memória',
    hint: 'Pares de regra e questão',
    icon: 'bi-grid-3x3-gap',
    to: { path: '/praticar', query: { jogo: 'memoria' } },
  },
]

/** A cada 2 assuntos entra uma parada (nunca depois do último da unidade). */
export const BONUS_EVERY = 2

/** Parada que vem depois do assunto `index` da unidade, ou `null`. Varia entre as unidades. */
export function bonusAfter(index: number, unitIndex: number, total: number): BonusStop | null {
  if (index === total - 1 || (index + 1) % BONUS_EVERY !== 0) return null
  const turn = (index + 1) / BONUS_EVERY - 1 + unitIndex
  return BONUS_STOPS[turn % BONUS_STOPS.length]!
}
