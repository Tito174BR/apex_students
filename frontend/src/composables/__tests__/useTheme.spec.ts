import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useTheme } from '../useTheme'

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(seed))
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
    key: (i) => Array.from(data.keys())[i] ?? null,
    get length() {
      return data.size
    },
  }
}

describe('useTheme — alto contraste', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-contrast')
    document.documentElement.className = ''
  })

  it('liga e desliga o alto contraste no <html> e guarda a escolha, sem mexer no claro/escuro', () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    const { applyTheme, applyContrast, toggleContrast, contrast, mode } = useTheme()
    applyTheme('light')
    applyContrast(true)
    expect(document.documentElement.dataset.contrast).toBe('high')
    expect(storage.getItem('apex-student-contrast')).toBe('high')
    expect(contrast.value).toBe(true)
    expect(mode.value).toBe('light')
    toggleContrast()
    expect(document.documentElement.dataset.contrast).toBeUndefined()
    expect(storage.getItem('apex-student-contrast')).toBeNull()
    expect(contrast.value).toBe(false)
  })

  it('initTheme restaura o contraste guardado junto com o tema', () => {
    vi.stubGlobal(
      'localStorage',
      memoryStorage({ 'apex-student-theme': 'light', 'apex-student-contrast': 'high' }),
    )
    const { initTheme, mode, contrast } = useTheme()
    initTheme()
    expect(mode.value).toBe('light')
    expect(contrast.value).toBe(true)
    expect(document.documentElement.dataset.contrast).toBe('high')
  })

  it('sem armazenamento (modo privado) liga mesmo assim, só nesta visita', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqueado')
      },
      setItem: () => {
        throw new Error('bloqueado')
      },
      removeItem: () => {
        throw new Error('bloqueado')
      },
    })
    const { applyContrast, initTheme, contrast } = useTheme()
    expect(() => applyContrast(true)).not.toThrow()
    expect(contrast.value).toBe(true)
    expect(() => initTheme()).not.toThrow()
  })
})
