import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../auth'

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
    expect(localStorage.getItem('apex-student-user')).toContain('aluno@exemplo.com')
  })

  it('logout limpa o usuário e a sessão persistida', async () => {
    const auth = useAuthStore()
    await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })
    auth.logout()
    expect(auth.isAuthenticated).toBe(false)
    expect(localStorage.getItem('apex-student-user')).toBeNull()
  })

  it('login com Google de quem já tem conta loga direto', async () => {
    const auth = useAuthStore()
    await auth.register({
      name: 'Aluna Exemplo',
      email: 'aluna@exemplo.com',
      password: 'senha1234',
      passwordConfirmation: 'senha1234',
    })
    auth.logout()

    const outcome = auth.loginWithGoogleProfile({ email: 'Aluna@Exemplo.com', name: 'Aluna' })

    expect(outcome).toBe('logged-in')
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user?.email).toBe('Aluna@Exemplo.com')
  })

  it('login com Google de quem não tem conta pede onboarding sem autenticar', () => {
    const auth = useAuthStore()
    const outcome = auth.loginWithGoogleProfile({ email: 'novo@exemplo.com', name: 'Novo' })

    expect(outcome).toBe('needs-onboarding')
    expect(auth.isAuthenticated).toBe(false)
  })
})
