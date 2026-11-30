import { describe, expect, it } from 'vitest'
import { normalize } from '../socialApi'

describe('normalize', () => {
  it('troca o id da conta por "me" em qualquer nível', () => {
    const data = {
      authorId: 'u1',
      members: ['u1', 'u2'],
      nested: { from: 'u1', other: 'u3' },
      people: [{ id: 'u1', name: 'Eu' }],
    }
    expect(normalize(data, 'u1')).toEqual({
      authorId: 'me',
      members: ['me', 'u2'],
      nested: { from: 'me', other: 'u3' },
      people: [{ id: 'me', name: 'Eu' }],
    })
  })

  it('sem id conhecido, devolve igual', () => {
    expect(normalize({ a: 'u1' }, null)).toEqual({ a: 'u1' })
  })
})
