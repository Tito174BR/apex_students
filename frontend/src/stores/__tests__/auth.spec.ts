import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../auth'

type MockAuthContext = {
  user: { id: string; name: string; email: string }
  needsOnboarding: boolean
}

const apiMock = vi.hoisted(() => ({
  login: vi.fn<(payload: { email: string }) => Promise<MockAuthContext>>(),
  register: vi.fn<(payload: { name: string; email: string }) => Promise<MockAuthContext>>(),
  getSession: vi.fn<() => Promise<MockAuthContext>>(),
  logout: vi.fn<() => Promise<void>>(),
}))

vi.mock('@/lib/api', () => ({ api: apiMock }))

// Este ambiente (Vitest + Node 24 + jsdom) conflita com o localStorage global
// do Node, então usamos um stub simples e determinístico só para os testes.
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

describe('useAuthStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', createMemoryStorage())
    apiMock.login.mockImplementation(async (payload: { email: string }) => ({
      user: { id: 'student-1', name: 'Aluno', email: payload.email },
      needsOnboarding: false,
    }))
    apiMock.register.mockImplementation(async (payload: { name: string; email: string }) => ({
      user: { id: 'student-1', name: payload.name, email: payload.email },
      needsOnboarding: false,
    }))
    apiMock.getSession.mockRejectedValue(new Error('no session'))
    apiMock.logout.mockResolvedValue(undefined)
  })

  it('rejeita login com e-mail inválido', async () => {
    const auth = useAuthStore()
    const ok = await auth.login({ email: 'nao-e-email', password: 'senha1234' })
    expect(ok).toBe(false)
    expect(auth.loginError).toMatch(/e-mail/i)
    expect(auth.isAuthenticated).toBe(false)
  })

  it('rejeita login com senha curta', async () => {
    const auth = useAuthStore()
    const ok = await auth.login({ email: 'aluno@exemplo.com', password: '123' })
    expect(ok).toBe(false)
    expect(auth.loginError).toMatch(/senha/i)
  })

  it('autentica com credenciais válidas', async () => {
    const auth = useAuthStore()
    const ok = await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })
    expect(ok).toBe(true)
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user?.email).toBe('aluno@exemplo.com')
    expect(auth.isModalOpen).toBe(false)
  })

  it('rejeita cadastro quando as senhas não coincidem', async () => {
    const auth = useAuthStore()
    const ok = await auth.register({
      name: 'Aluno',
      email: 'aluno@exemplo.com',
      password: 'senha1234',
      passwordConfirmation: 'outrasenha',
    })
    expect(ok).toBe(false)
    expect(auth.registerError).toMatch(/não coincidem/i)
  })

  it('cadastra com dados válidos e persiste sessão', async () => {
    const auth = useAuthStore()
    const ok = await auth.register({
      name: 'Aluno Exemplo',
      email: 'aluno@exemplo.com',
      password: 'senha1234',
      passwordConfirmation: 'senha1234',
    })
    expect(ok).toBe(true)
    expect(auth.user?.name).toBe('Aluno Exemplo')
    expect(localStorage.getItem('apex-student-user')).toBeNull()
  })

  it('envia o token do captcha para o backend validar no cadastro', async () => {
    const auth = useAuthStore()
    await auth.register({
      name: 'Aluno Exemplo',
      email: 'aluno@exemplo.com',
      password: 'senha1234',
      passwordConfirmation: 'senha1234',
      captchaToken: 'token-hcaptcha',
    })
    expect(apiMock.register).toHaveBeenCalledWith(
      expect.objectContaining({ captchaToken: 'token-hcaptcha' }),
    )
  })

  it('logout limpa o usuário e a sessão persistida', async () => {
    const auth = useAuthStore()
    await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })
    await auth.logout()
    expect(auth.isAuthenticated).toBe(false)
    expect(apiMock.logout).toHaveBeenCalled()
  })

  it('restaura a sessão pelo cookie HttpOnly do backend', async () => {
    const auth = useAuthStore()
    apiMock.getSession.mockResolvedValue({
      user: { id: 'student-1', name: 'Aluna', email: 'aluna@exemplo.com' },
      needsOnboarding: false,
    })
    await auth.restoreSession()
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user?.email).toBe('aluna@exemplo.com')
  })

  it('não considera dados locais como sessão autenticada', async () => {
    const auth = useAuthStore()
    localStorage.setItem(
      'apex-student-user',
      JSON.stringify({ name: 'Falso', email: 'falso@exemplo.com' }),
    )
    await auth.restoreSession()
    expect(auth.isAuthenticated).toBe(false)
  })
})
