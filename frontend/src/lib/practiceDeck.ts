// Material de prática (quiz e jogo da memória) montado a partir do que o
// próprio aluno registrou: caderno de erros (questão ↔ regra certa) e
// esqueletos de teoria das sessões em andamento (conceito ↔ exemplo).
//
// TEMPORÁRIO e só autoteste: não mexe em progresso nem em revisão. Quando o
// banco de questões existir (BACKEND_PENDENCIAS P8) as questões estruturadas
// vêm do backend — e o modo multiplayer (sala por link) também dependerá dele.
// O sorteio é por semente pra que a mesma rodada possa ser reproduzida.
import type { ActiveSession, ErrorEntry } from '@/stores/learning'

export interface PracticePair {
  id: string
  topicId: string
  /** Lado "pergunta": enunciado do erro ou conceito. */
  prompt: string
  /** Lado "resposta": regra certa ou exemplo. */
  answer: string
  /** Explicação extra (o "por quê" do erro), quando houver. */
  why: string
  source: 'erro' | 'teoria'
}

export interface QuizItem {
  pair: PracticePair
  options: string[]
  correctIndex: number
}

export interface MemoryCard {
  key: string
  pairId: string
  side: 'prompt' | 'answer'
  text: string
}

export const MIN_QUIZ_PAIRS = 3
export const MIN_MEMORY_PAIRS = 3
export const MAX_MEMORY_PAIRS = 6
export const MAX_QUIZ_ITEMS = 10

const norm = (text: string): string => text.trim().replace(/\s+/g, ' ')

/** Gerador pseudoaleatório (mulberry32): mesma semente, mesma sequência. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/**
 * Pares utilizáveis: precisam dos dois lados preenchidos. Respostas repetidas
 * ficam só uma vez (senão o quiz teria duas alternativas iguais e a memória,
 * dois pares indistinguíveis).
 */
export function buildPracticePairs(
  errorLog: readonly ErrorEntry[],
  sessions: readonly ActiveSession[] = [],
): PracticePair[] {
  const pairs: PracticePair[] = []
  const seen = new Set<string>()
  const push = (pair: PracticePair): void => {
    const key = pair.answer.toLowerCase()
    if (!pair.prompt || !pair.answer || seen.has(key)) return
    seen.add(key)
    pairs.push(pair)
  }
  for (const entry of errorLog) {
    push({
      id: `erro:${entry.id}`,
      topicId: entry.topicId,
      prompt: norm(entry.question),
      answer: norm(entry.rule),
      why: norm(entry.why),
      source: 'erro',
    })
  }
  for (const session of sessions) {
    push({
      id: `teoria:${session.topic.id}`,
      topicId: session.topic.id,
      prompt: norm(session.skeleton.concept),
      answer: norm(session.skeleton.example),
      why: norm(session.skeleton.pitfall),
      source: 'teoria',
    })
  }
  return pairs
}

/**
 * Rodada de quiz: cada par vira uma questão cuja resposta certa é a dele e as
 * alternativas erradas são respostas de outros pares (até 3).
 */
export function buildQuizRound(
  pairs: readonly PracticePair[],
  random: () => number,
  max = MAX_QUIZ_ITEMS,
): QuizItem[] {
  if (pairs.length < MIN_QUIZ_PAIRS) return []
  return shuffle(pairs, random)
    .slice(0, max)
    .map((pair) => {
      const distractors = shuffle(
        pairs.filter((other) => other.id !== pair.id),
        random,
      )
        .slice(0, 3)
        .map((other) => other.answer)
      const options = shuffle([pair.answer, ...distractors], random)
      return { pair, options, correctIndex: options.indexOf(pair.answer) }
    })
}

/** Tabuleiro do jogo da memória: cada par vira duas cartas embaralhadas. */
export function buildMemoryBoard(
  pairs: readonly PracticePair[],
  random: () => number,
  size = MAX_MEMORY_PAIRS,
): MemoryCard[] {
  if (pairs.length < MIN_MEMORY_PAIRS) return []
  const chosen = shuffle(pairs, random).slice(0, size)
  const cards = chosen.flatMap<MemoryCard>((pair) => [
    { key: `${pair.id}:prompt`, pairId: pair.id, side: 'prompt', text: pair.prompt },
    { key: `${pair.id}:answer`, pairId: pair.id, side: 'answer', text: pair.answer },
  ])
  return shuffle(cards, random)
}

/** Duas cartas formam par quando são lados opostos do mesmo par. */
export function isMatch(a: MemoryCard, b: MemoryCard): boolean {
  return a.pairId === b.pairId && a.side !== b.side
}
