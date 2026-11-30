import { beforeEach, describe, expect, it, vi } from 'vitest'
import { markTourSeen, tourSeen } from '../appTour'

// Node 25+ tem localStorage global vazio sem --localstorage-file; o teste usa memória.
function createMemoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: (index) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size
    },
  }
}

describe('appTour', () => {
  beforeEach(() => vi.stubGlobal('localStorage', createMemoryStorage()))

  it('lembra por usuário que o tour já foi visto', () => {
    expect(tourSeen('u1')).toBe(false)
    markTourSeen('u1')
    expect(tourSeen('u1')).toBe(true)
    expect(tourSeen('u2')).toBe(false)
  })
})
