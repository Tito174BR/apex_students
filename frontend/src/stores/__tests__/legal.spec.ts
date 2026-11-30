import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  getCurrentTerms: vi.fn<() => Promise<unknown>>(),
  acceptTerms: vi.fn<() => Promise<unknown>>(),
}))
vi.mock('@/lib/api', () => ({ api: mocks }))

import { TERMS_VERSION, LEGAL_DOCUMENTS } from '@/lib/legal'
import { useLegalStore } from '../legal'

const body = `## Novo serviço\n\n${'Texto novo. '.repeat(30)}`

describe('useLegalStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('sem versão publicada (ou sem rede) vale o texto que vai junto do app', async () => {
    mocks.getCurrentTerms.mockRejectedValue(new Error('offline'))
    const legal = useLegalStore()
    await legal.load()
    expect(legal.version).toBe(TERMS_VERSION)
    expect(legal.termsDocument).toBe(LEGAL_DOCUMENTS.terms)
  })

  it('usa a versão e o texto publicados no painel', async () => {
    mocks.getCurrentTerms.mockResolvedValue({
      current: { version: 'terms-2026-12-01', body, summary: 'Mudou.', publishedAt: 'x' },
    })
    const legal = useLegalStore()
    await legal.load()
    expect(legal.version).toBe('terms-2026-12-01')
    expect(legal.termsDocument.sections[0]!.title).toBe('Novo serviço')
  })

  it('só consulta de novo quando forçado', async () => {
    mocks.getCurrentTerms.mockResolvedValue({ current: null })
    const legal = useLegalStore()
    await legal.load()
    await legal.load()
    expect(mocks.getCurrentTerms).toHaveBeenCalledTimes(1)
    await legal.load(true)
    expect(mocks.getCurrentTerms).toHaveBeenCalledTimes(2)
  })
})
