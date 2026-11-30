import { beforeEach, describe, expect, it, vi } from 'vitest'

// Mesmo stub de auth.spec.ts: o localStorage global do Node conflita com o jsdom.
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

describe('useBackdropMotif', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.resetModules()
  })

  it('começa desligado e guarda a escolha', async () => {
    const { useBackdropMotif } = await import('../useBackdropMotif')
    const { enabled, setBackdropMotif } = useBackdropMotif()
    expect(enabled.value).toBe(false)
    setBackdropMotif(true)
    expect(enabled.value).toBe(true)
    expect(localStorage.getItem('apex-student-backdrop-motif')).toBe('on')
  })

  it('lê a escolha salva', async () => {
    localStorage.setItem('apex-student-backdrop-motif', 'on')
    const { useBackdropMotif } = await import('../useBackdropMotif')
    expect(useBackdropMotif().enabled.value).toBe(true)
  })
})
