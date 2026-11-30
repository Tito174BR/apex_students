import { describe, expect, it } from 'vitest'
import {
  buildMemoryBoard,
  buildPracticePairs,
  buildQuizRound,
  isMatch,
  seededRandom,
} from '../practiceDeck'
import type { ActiveSession, ErrorEntry } from '@/stores/learning'

function entry(id: string, question: string, rule: string, why = ''): ErrorEntry {
  return {
    id,
    topicId: 'mat:fracoes',
    question,
    rule,
    why,
    type: 'nao-sabia',
    createdAt: '2026-10-01T00:00:00Z',
  }
}

const log = [
  entry('1', 'Q1', 'Regra 1', 'porque 1'),
  entry('2', 'Q2', 'Regra 2'),
  entry('3', 'Q3', 'Regra 3'),
  entry('4', 'Q4', 'Regra 4'),
  entry('5', 'Q5', 'Regra 5'),
]

describe('buildPracticePairs', () => {
  it('ignora entradas sem os dois lados e respostas repetidas', () => {
    const pairs = buildPracticePairs([
      ...log.slice(0, 2),
      entry('x', '', 'Regra sem questão'),
      entry('y', 'Questão sem regra', '   '),
      entry('z', 'Outra', ' regra   1 '),
    ])
    expect(pairs.map((p) => p.id)).toEqual(['erro:1', 'erro:2'])
    expect(pairs[0]).toMatchObject({ prompt: 'Q1', answer: 'Regra 1', why: 'porque 1' })
  })

  it('usa o esqueleto da teoria das sessões em andamento', () => {
    const session = {
      topic: { id: 'mat:pa' },
      skeleton: { concept: 'PA', example: 'a_n = a_1 + (n-1)r', pitfall: 'esquecer o -1' },
    } as unknown as ActiveSession
    const pairs = buildPracticePairs([], [session])
    expect(pairs).toEqual([
      {
        id: 'teoria:mat:pa',
        topicId: 'mat:pa',
        prompt: 'PA',
        answer: 'a_n = a_1 + (n-1)r',
        why: 'esquecer o -1',
        source: 'teoria',
      },
    ])
  })
})

describe('buildQuizRound', () => {
  const pairs = buildPracticePairs(log)

  it('precisa de pelo menos 3 pares', () => {
    expect(buildQuizRound(pairs.slice(0, 2), seededRandom(1))).toEqual([])
  })

  it('cada questão tem a própria resposta e até 3 distratores de outros pares', () => {
    const round = buildQuizRound(pairs, seededRandom(42))
    expect(round).toHaveLength(5)
    for (const item of round) {
      expect(item.options).toHaveLength(4)
      expect(new Set(item.options).size).toBe(4)
      expect(item.options[item.correctIndex]).toBe(item.pair.answer)
    }
  })

  it('é reproduzível pela semente', () => {
    expect(buildQuizRound(pairs, seededRandom(7))).toEqual(buildQuizRound(pairs, seededRandom(7)))
  })

  it('respeita o máximo de questões', () => {
    expect(buildQuizRound(pairs, seededRandom(1), 2)).toHaveLength(2)
  })
})

describe('buildMemoryBoard', () => {
  const pairs = buildPracticePairs(log)

  it('gera duas cartas por par, limitado ao tamanho', () => {
    const board = buildMemoryBoard(pairs, seededRandom(3), 4)
    expect(board).toHaveLength(8)
    const byPair = new Map<string, number>()
    for (const card of board) byPair.set(card.pairId, (byPair.get(card.pairId) ?? 0) + 1)
    expect([...byPair.values()].every((n) => n === 2)).toBe(true)
  })

  it('só combina lados opostos do mesmo par', () => {
    const board = buildMemoryBoard(pairs, seededRandom(3))
    const first = board[0]!
    const twin = board.find((c) => c.pairId === first.pairId && c !== first)!
    const other = board.find((c) => c.pairId !== first.pairId)!
    expect(isMatch(first, twin)).toBe(true)
    expect(isMatch(first, other)).toBe(false)
    expect(isMatch(first, first)).toBe(false)
  })

  it('precisa de pelo menos 3 pares', () => {
    expect(buildMemoryBoard(pairs.slice(0, 2), seededRandom(1))).toEqual([])
  })
})
