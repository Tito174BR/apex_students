import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

describe('/planos', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('logado, abre a aba de pagamentos nas configurações em vez da página pública', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    )
    const { default: router } = await import('../index')
    const auth = useAuthStore()
    vi.spyOn(auth, 'ensureSession').mockResolvedValue(true)
    await router.push('/planos')
    expect(router.currentRoute.value.name).toBe('dashboard')
    expect(useUiStore().settingsOpen).toBe(true)
    expect(useUiStore().settingsTab).toBe('pagamentos')
  })

  it('visitante continua na página pública de planos', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    )
    const { default: router } = await import('../index')
    vi.spyOn(useAuthStore(), 'ensureSession').mockResolvedValue(false)
    await router.push('/')
    await router.push('/planos')
    expect(router.currentRoute.value.name).toBe('plans')
  })
})
