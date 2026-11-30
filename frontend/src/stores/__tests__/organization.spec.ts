import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  listMyOrganizations: vi.fn<() => Promise<{ items: unknown[] }>>(),
  setActiveOrganizationId: vi.fn<(id: string | null) => void>(),
  reset: vi.fn<() => void>(),
  hydrate: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
}))

vi.mock('@/lib/api', () => ({
  api: { listMyOrganizations: mocks.listMyOrganizations },
  setActiveOrganizationId: mocks.setActiveOrganizationId,
}))
vi.mock('@/stores/tutor', () => ({
  useTutorStore: () => ({ reset: mocks.reset, hydrate: mocks.hydrate }),
}))

import { useOrganizationStore } from '../organization'

const items = [
  { id: 'org-a', name: 'APEX Education', role: 'OWNER' },
  { id: 'org-b', name: 'Pessoal', role: 'OWNER' },
]

describe('organização ativa', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    // Cada teste começa sem preferência salva: o localStorage do jsdom é do arquivo inteiro.
    const saved = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
      removeItem: (key: string) => void saved.delete(key),
    })
    mocks.listMyOrganizations.mockResolvedValue({ items })
  })

  it('trocar de organização recarrega as conversas do tutor dela', async () => {
    const store = useOrganizationStore()
    await store.load()
    expect(mocks.hydrate).toHaveBeenCalledTimes(1)

    store.select('org-b')

    expect(mocks.setActiveOrganizationId).toHaveBeenLastCalledWith('org-b')
    expect(mocks.reset).toHaveBeenCalledTimes(2)
    expect(mocks.hydrate).toHaveBeenCalledTimes(2)
  })

  it('escolher a mesma organização não apaga nem recarrega o tutor', async () => {
    const store = useOrganizationStore()
    await store.load()

    store.select('org-a')

    expect(mocks.reset).toHaveBeenCalledTimes(1)
    expect(mocks.hydrate).toHaveBeenCalledTimes(1)
  })
})
