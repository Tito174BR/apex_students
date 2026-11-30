import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  api,
  setAccessToken,
  setClosedBetaLockedHandler,
  type AuthSessionResponse,
} from '@/lib/api'
import { TERMS_VERSION } from '@/lib/legal'
import { useAuthStore } from '../auth'
import { useLegalStore } from '../legal'
import { useTutorStore } from '../tutor'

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

function session(overrides: Partial<AuthSessionResponse['user']> = {}): AuthSessionResponse {
  return {
    accessToken: 'access-token',
    expiresIn: 900,
    user: {
      id: 'b3fe2342-8a38-4ac4-ae98-72ece29f5c15',
      email: 'aluno@exemplo.com',
      emailVerified: true,
      emailVerificationPending: false,
      beta: null,
      name: 'Aluno',
      birthDate: '2000-01-01',
      username: 'aluno',
      discriminator: '1234',
      avatarUrl: null,
      coverUrl: null,
      role: 'STUDENT',
      plan: 'free',
      hasPassword: true,
      termsVersion: TERMS_VERSION,
      termsAcceptedAt: '2026-10-15T00:00:00.000Z',
      ...overrides,
    },
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Corpo enviado a DELETE /auth/account (a sessão também pede o ticket do realtime). */
function sentToAccountRoute(): unknown {
  const call = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/auth/account'))
  return JSON.parse(String(call?.[1]?.body))
}

describe('useAuthStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    // O cadastro confere a versão vigente dos termos; aqui só interessa a resposta do cadastro.
    vi.spyOn(useLegalStore(), 'load').mockResolvedValue()
    setAccessToken(null)
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('fetch', vi.fn())
  })

  it('rejeita login inválido antes de chamar a API', async () => {
    const auth = useAuthStore()
    expect(await auth.login({ email: 'invalido', password: 'senha1234' })).toBe(false)
    expect(auth.loginError).toMatch(/e-mail/i)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('autentica pela API sem persistir senha ou token no localStorage', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(session()))
    const auth = useAuthStore()

    expect(await auth.login({ email: 'Aluno@Exemplo.com', password: 'senha1234' })).toBe(true)
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user?.username).toBe('aluno')
    const request = vi.mocked(fetch).mock.calls[0]
    expect(request?.[0]).toBe('/api/v1/auth/login')
    expect(request?.[1]?.credentials).toBe('include')
    expect(localStorage.getItem('apex-student-credentials')).toBeNull()
    expect(localStorage.getItem('apex-student-user')).toBeNull()
  })

  it('senha certa com segundo fator não abre sessão até o código (ADR-013)', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        jsonResponse({ mfaRequired: true, challengeToken: 'ch-1', methods: ['totp', 'recovery'] }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ code: 'MFA_CODE_INVALID', message: 'Código inválido.' }, 401),
      )
      .mockResolvedValueOnce(jsonResponse(session()))
    const auth = useAuthStore()

    expect(await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })).toBe(false)
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.pendingMfa?.methods).toEqual(['totp', 'recovery'])

    expect(await auth.verifyMfa('totp', '000000')).toBe(false)
    expect(auth.mfaError).toBe('Código inválido.')
    expect(await auth.verifyMfa('totp', ' 123456 ')).toBe(true)
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.pendingMfa).toBeNull()
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[2]?.[1]?.body)) as unknown
    expect(body).toEqual({ challengeToken: 'ch-1', method: 'totp', code: '123456' })
  })

  it('desafio vencido volta para a senha', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        jsonResponse({ mfaRequired: true, challengeToken: 'ch', methods: ['totp'] }),
      )
      .mockResolvedValueOnce(jsonResponse({ code: 'MFA_CHALLENGE_INVALID', message: 'x' }, 401))
    const auth = useAuthStore()
    await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })

    expect(await auth.verifyMfa('totp', '123456')).toBe(false)
    expect(auth.pendingMfa).toBeNull()
    expect(auth.loginError).toMatch(/entre de novo/i)
  })

  it('restaura a sessão exclusivamente pelo refresh cookie', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(session()))
    localStorage.setItem('apex-student-user', JSON.stringify({ email: 'forjado@local' }))
    const auth = useAuthStore()

    expect(await auth.ensureSession()).toBe(true)
    expect(auth.user?.email).toBe('aluno@exemplo.com')
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/auth/refresh',
      expect.objectContaining({ credentials: 'include', method: 'POST' }),
    )
  })

  it('conta barrada pelo portão do closed beta não abre o tempo real (BR-BETA-006)', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(session({ closedBetaLocked: true })))
    const auth = useAuthStore()

    expect(await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })).toBe(true)
    expect(auth.closedBetaLocked).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('o 403 do portão no meio da sessão troca para a tela de convite (BR-BETA-006)', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(session()))
    const auth = useAuthStore()
    await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })
    expect(auth.closedBetaLocked).toBe(false)
    setClosedBetaLockedHandler(() => auth.markClosedBetaLocked())

    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ code: 'CLOSED_BETA_INVITE_REQUIRED', message: 'closed beta' }, 403),
    )
    await expect(api.getCurrentUser()).rejects.toMatchObject({
      status: 403,
      code: 'CLOSED_BETA_INVITE_REQUIRED',
    })
    expect(auth.closedBetaLocked).toBe(true)
    setClosedBetaLockedHandler(null)
  })

  it('sair apaga conversas e cota de IA da conta anterior', () => {
    const auth = useAuthStore()
    const tutor = useTutorStore()
    auth.applySession(session())
    tutor.$patch({ usage: { allowed: true } as never, activeId: 'conversa-a' })

    auth.logout()

    expect(tutor.usage).toBeNull()
    expect(tutor.activeId).toBeNull()
  })

  it('mantém a pessoa deslogada quando o refresh falha', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ message: 'Unauthorized' }, 401))
    const auth = useAuthStore()

    expect(await auth.ensureSession()).toBe(false)
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.sessionReady).toBe(true)
  })

  it('envia aceite versionado no cadastro e aplica a sessão retornada', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(session()))
    const auth = useAuthStore()
    const ok = await auth.register({
      name: 'Aluno',
      email: 'Aluno@Exemplo.com',
      password: 'senha1234',
      passwordConfirmation: 'senha1234',
      birthDate: '2000-01-01',
      acceptedTerms: true,
    })

    expect(ok).toBe(true)
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body)) as Record<
      string,
      unknown
    >
    expect(body).toMatchObject({
      email: 'aluno@exemplo.com',
      termsVersion: TERMS_VERSION,
      acceptedTerms: true,
    })
  })

  it('preserva o token de onboarding do Google até o cadastro', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        jsonResponse({
          onboardingRequired: true,
          googleOnboardingToken: 'google-signed',
          profile: { email: 'nova@gmail.com', name: 'Nova' },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(session({ email: 'nova@gmail.com' })))
    const auth = useAuthStore()

    expect(await auth.loginWithGoogle('credential')).toBe('needs-onboarding')
    expect(auth.pendingGoogleProfile?.name).toBe('Nova')
    await auth.register({
      name: 'Nova',
      email: 'nova@gmail.com',
      password: 'senha1234',
      passwordConfirmation: 'senha1234',
      birthDate: '2000-01-01',
      acceptedTerms: true,
    })
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[1]?.[1]?.body)) as Record<
      string,
      unknown
    >
    expect(body.googleOnboardingToken).toBe('google-signed')
  })

  it('troca a senha no servidor e substitui a sessão', async () => {
    const auth = useAuthStore()
    auth.applySession(session())
    vi.mocked(fetch).mockResolvedValue(jsonResponse(session()))

    expect((await auth.changePassword('senha1234', 'novaSenha123', 'novaSenha123')).ok).toBe(true)
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/auth/change-password',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer access-token' }),
      }),
    )
  })

  it('exclui a conta no servidor e limpa a sessão', async () => {
    const auth = useAuthStore()
    auth.applySession(session())
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }))

    expect((await auth.deleteAccount('senha1234')).ok).toBe(true)
    expect(auth.isAuthenticated).toBe(false)
    expect(sentToAccountRoute()).toEqual({ password: 'senha1234' })
  })

  it('conta do Google (sem senha) exclui mandando a palavra EXCLUIR', async () => {
    const auth = useAuthStore()
    auth.applySession(session({ hasPassword: false }))
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }))

    expect((await auth.deleteAccount('EXCLUIR')).ok).toBe(true)
    expect(sentToAccountRoute()).toEqual({ confirmation: 'EXCLUIR' })
    expect(auth.isAuthenticated).toBe(false)
  })

  it('se a assinatura não puder ser cancelada, mostra o aviso e mantém a conta', async () => {
    const auth = useAuthStore()
    auth.applySession(session())
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ message: 'O serviço de pagamentos está indisponível.' }, 503),
    )
    const result = await auth.deleteAccount('senha1234')
    expect(result).toEqual({ ok: false, error: 'O serviço de pagamentos está indisponível.' })
    expect(auth.isAuthenticated).toBe(true)
  })

  it('updateAccount envia nome e @usuário pro backend e aplica a resposta', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(session()))
    const auth = useAuthStore()
    await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse({ ...session().user, name: 'Novo Nome', username: 'novo' }),
    )

    const result = await auth.updateAccount({
      name: ' Novo Nome ',
      username: 'Novo',
      discriminator: '1234',
    })

    expect(result.ok).toBe(true)
    const request = vi.mocked(fetch).mock.lastCall
    expect(request?.[0]).toBe('/api/v1/auth/me')
    expect(request?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(String(request?.[1]?.body))).toEqual({
      name: 'Novo Nome',
      username: 'novo',
      discriminator: '1234',
    })
    expect(auth.user?.name).toBe('Novo Nome')
    expect(localStorage.getItem('apex-student-profiles')).toBeNull()
  })

  it('updateAccount sem o endpoint no backend devolve aviso amigável e não muda nada', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(session()))
    const auth = useAuthStore()
    await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ message: 'Cannot PATCH' }, 404))

    const result = await auth.updateAccount({ name: 'X', username: 'xyz', discriminator: '1234' })

    expect(result).toEqual({
      ok: false,
      error: 'Não foi possível salvar suas alterações agora. Tente de novo em instantes.',
    })
    expect(auth.user?.name).toBe('Aluno')
  })

  describe('confirmação de e-mail depois do cadastro', () => {
    it('cadastra, já entra e marca a confirmação como pendente', async () => {
      vi.mocked(fetch).mockResolvedValue(
        jsonResponse(session({ emailVerified: false, emailVerificationPending: true })),
      )
      const auth = useAuthStore()
      const ok = await auth.register({
        name: 'Aluno',
        email: 'aluno@exemplo.com',
        password: 'senha1234',
        passwordConfirmation: 'senha1234',
        birthDate: '2000-01-01',
        acceptedTerms: true,
      })
      expect(ok).toBe(true)
      expect(auth.isAuthenticated).toBe(true)
      expect(auth.needsEmailVerification).toBe(true)
    })

    it('sem verificação ligada no servidor, não há pendência', async () => {
      vi.mocked(fetch).mockResolvedValue(
        jsonResponse(session({ emailVerified: false, emailVerificationPending: false })),
      )
      const auth = useAuthStore()
      await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })
      expect(auth.needsEmailVerification).toBe(false)
    })

    it('reenviar o e-mail devolve a mensagem de sucesso', async () => {
      vi.mocked(fetch).mockResolvedValue(jsonResponse({ sent: true }))
      const auth = useAuthStore()
      const result = await auth.resendEmailVerification()
      expect(result.ok).toBe(true)
      expect(result.message).toContain('novo link')
      expect(vi.mocked(fetch).mock.calls[0]?.[0]).toContain('/auth/email/resend')
    })

    it('mostra o aviso do servidor quando o reenvio é barrado pelo intervalo', async () => {
      vi.mocked(fetch).mockResolvedValue(
        jsonResponse(
          { code: 'VERIFICATION_RESEND_COOLDOWN', message: 'Aguarde 40 segundos.' },
          429,
        ),
      )
      const result = await useAuthStore().resendEmailVerification()
      expect(result).toEqual({ ok: false, message: 'Aguarde 40 segundos.' })
    })

    it('se o e-mail já estava confirmado, limpa a pendência', async () => {
      vi.mocked(fetch).mockResolvedValue(
        jsonResponse(session({ emailVerified: false, emailVerificationPending: true })),
      )
      const auth = useAuthStore()
      await auth.login({ email: 'aluno@exemplo.com', password: 'senha1234' })
      vi.mocked(fetch).mockResolvedValue(jsonResponse({ sent: false, reason: 'ALREADY_VERIFIED' }))
      await auth.resendEmailVerification()
      expect(auth.needsEmailVerification).toBe(false)
      expect(auth.user?.emailVerified).toBe(true)
    })
  })
})
