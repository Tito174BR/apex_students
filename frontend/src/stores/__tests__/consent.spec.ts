import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useConsentStore } from '../consent'
import { COOKIE_POLICY_VERSION } from '@/lib/legal'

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

describe('useConsentStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', createMemoryStorage())
  })

  it('começa pedindo decisão e sem liberar terceiros', () => {
    const consent = useConsentStore()
    expect(consent.needsDecision).toBe(true)
    expect(consent.bannerVisible).toBe(true)
    expect(consent.allowsThirdParty).toBe(false)
  })

  it('"aceitar todos" libera terceiros e esconde o banner', () => {
    const consent = useConsentStore()
    consent.decide('all')
    expect(consent.needsDecision).toBe(false)
    expect(consent.bannerVisible).toBe(false)
    expect(consent.allowsThirdParty).toBe(true)
  })

  it('"só essenciais" esconde o banner mas não libera terceiros', () => {
    const consent = useConsentStore()
    consent.decide('essential')
    expect(consent.bannerVisible).toBe(false)
    expect(consent.allowsThirdParty).toBe(false)
  })

  it('persiste a escolha e restaura no hydrate', () => {
    useConsentStore().decide('all')

    setActivePinia(createPinia())
    const restored = useConsentStore()
    restored.hydrate()
    expect(restored.choice).toBe('all')
    expect(restored.allowsThirdParty).toBe(true)
  })

  it('pergunta de novo quando a versão da política muda', () => {
    localStorage.setItem(
      'apex-student-cookie-consent',
      JSON.stringify({ choice: 'all', version: 'versao-antiga', decidedAt: '2026-01-01' }),
    )
    const consent = useConsentStore()
    consent.hydrate()
    expect(consent.needsDecision).toBe(true)
    expect(consent.allowsThirdParty).toBe(false)
    expect(COOKIE_POLICY_VERSION).not.toBe('versao-antiga')
  })

  it('ignora consentimento corrompido', () => {
    localStorage.setItem('apex-student-cookie-consent', '{nao-e-json')
    const consent = useConsentStore()
    consent.hydrate()
    expect(consent.needsDecision).toBe(true)
  })

  it('openPreferences reabre o banner mantendo a escolha atual', () => {
    const consent = useConsentStore()
    consent.decide('essential')
    consent.openPreferences()
    expect(consent.bannerVisible).toBe(true)
    expect(consent.choice).toBe('essential')

    consent.decide('all')
    expect(consent.bannerVisible).toBe(false)
  })
})
