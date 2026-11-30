import { defineStore } from 'pinia'
import {
  api,
  ApiError,
  setAccessToken,
  type ApiAuthUser,
  type AuthSessionResponse,
  type MfaChallengeResponse,
  type MfaMethod,
} from '@/lib/api'
import { startAuthentication } from '@simplewebauthn/browser'
import { useLegalStore } from '@/stores/legal'
import { useTutorStore } from '@/stores/tutor'
import type { SubscriptionPlan } from '@/types/api'
import { realtime } from '@/lib/realtime'

export interface AuthUser {
  id: string
  name: string
  email: string
  emailVerified: boolean
  emailVerificationPending: boolean
  beta?: { active: boolean; expiresAt: string; showWelcome: boolean; plan: SubscriptionPlan } | null
  closedBeta?: { showWelcome: boolean; plan: SubscriptionPlan } | null
  closedBetaLocked?: boolean
  username: string
  discriminator: string
  birthDate: string
  avatarUrl: string | null
  coverUrl?: string | null
  termsVersion?: string | null
  termsAcceptedAt?: string | null
  plan?: SubscriptionPlan
  role: string
  hasPassword: boolean
}

interface LoginPayload {
  email: string
  password: string
  captchaToken?: string
}

interface RegisterPayload {
  name: string
  email: string
  password: string
  passwordConfirmation: string
  birthDate: string
  acceptedTerms: boolean
  captchaToken?: string
  /** Token do link do convite do closed beta (BR-BETA-006). */
  closedBetaInviteToken?: string
}

type Result = { ok: true } | { ok: false; error: string }

/** Chaves antigas (perfil e @usuários guardados no navegador): apagadas ao entrar. */
const LEGACY_KEYS = ['apex-student-registered-usernames', 'apex-student-profiles']

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function isValidPastDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.getTime() < Date.now()
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9_]{3,20}$/.test(username)
}

function isValidDiscriminator(discriminator: string): boolean {
  return /^\d{4}$/.test(discriminator)
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    isModalOpen: false,
    isSubmitting: false,
    user: null as AuthUser | null,
    accessToken: null as string | null,
    sessionReady: false,
    sessionPromise: null as Promise<boolean> | null,
    loginError: '',
    registerError: '',
    pendingGoogleOnboardingToken: null as string | null,
    pendingGoogleProfile: null as { email: string; name?: string } | null,
    /** Senha certa, falta o segundo fator (ADR-013). */
    pendingMfa: null as MfaChallengeResponse | null,
    mfaError: '',
  }),
  getters: {
    isAuthenticated: (state) => state.user !== null && Boolean(state.accessToken),
    plan: (state): SubscriptionPlan => state.user?.plan ?? 'free',
    hasPassword: (state) => state.user?.hasPassword ?? false,
    /** Verificação ligada e e-mail ainda não confirmado (BR-AUTH-001). */
    /** Participou do beta (o selo fica mesmo depois dos 90 dias). */
    isBetaTester: (state) => Boolean(state.user?.beta),
    /** Beta com o plano do beta ainda vigente. */
    betaActive: (state) => state.user?.beta?.active === true,
    /** Plano que a entrada no beta deu (vem do servidor). */
    betaPlan: (state): SubscriptionPlan => state.user?.beta?.plan ?? 'free',
    closedBetaPlan: (state): SubscriptionPlan => state.user?.closedBeta?.plan ?? 'free',
    betaExpiresAt: (state) => state.user?.beta?.expiresAt ?? null,
    /** Entrou agora no beta e ainda não viu a boas-vindas. */
    betaWelcomePending: (state) => state.user?.beta?.showWelcome === true,
    /** Faz parte do closed beta agora (até a equipe encerrar). */
    isClosedBeta: (state) => Boolean(state.user?.closedBeta),
    closedBetaWelcomePending: (state) => state.user?.closedBeta?.showWelcome === true,
    /** Portão do closed beta ligado e sem convite: o app mostra só a tela de convite. */
    closedBetaLocked: (state) => state.user?.closedBetaLocked === true,
    needsEmailVerification: (state) => state.user?.emailVerificationPending ?? false,
  },
  actions: {
    /** Pede outro e-mail de confirmação; devolve a mensagem para mostrar. */
    async resendEmailVerification(): Promise<{ ok: boolean; message: string }> {
      try {
        const result = await api.resendEmailVerification()
        if (result.sent === false && result.reason === 'ALREADY_VERIFIED') {
          this.markEmailVerified()
          return { ok: true, message: 'Seu e-mail já está confirmado.' }
        }
        return { ok: true, message: 'Enviamos um novo link. Confira a caixa de entrada e o spam.' }
      } catch (error) {
        return {
          ok: false,
          message: errorMessage(error, 'Não foi possível enviar o e-mail agora.'),
        }
      }
    },

    /** Fecha a boas-vindas do beta; o servidor guarda para não mostrar de novo. */
    dismissBetaWelcome(): void {
      if (this.user?.beta) this.user.beta.showWelcome = false
      void api.betaWelcomeSeen().catch(() => undefined)
    },

    /** Fecha a boas-vindas do closed beta; o servidor guarda para não mostrar de novo. */
    dismissClosedBetaWelcome(): void {
      if (this.user?.closedBeta) this.user.closedBeta.showWelcome = false
      void api.closedBetaWelcomeSeen().catch(() => undefined)
    },

    markEmailVerified(): void {
      if (!this.user) return
      this.user.emailVerified = true
      this.user.emailVerificationPending = false
    },

    openLogin(): void {
      this.isModalOpen = true
    },
    close(): void {
      this.isModalOpen = false
      this.loginError = ''
      this.cancelMfa()
    },

    hydrate(): void {
      try {
        for (const key of LEGACY_KEYS) localStorage.removeItem(key)
      } catch {
        // localStorage indisponível
      }
      void this.ensureSession()
    },

    async ensureSession(): Promise<boolean> {
      if (this.isAuthenticated) return true
      if (this.sessionReady) return false
      if (this.sessionPromise) return this.sessionPromise

      this.sessionPromise = api
        .refreshSession()
        .then((session) => {
          this.applySession(session)
          return true
        })
        .catch(() => {
          this.clearSession()
          return false
        })
        .finally(() => {
          this.sessionReady = true
          this.sessionPromise = null
        })
      return this.sessionPromise
    },

    async login(payload: LoginPayload): Promise<boolean> {
      this.loginError = ''
      if (!isValidEmail(payload.email)) {
        this.loginError = 'Informe um e-mail válido.'
        return false
      }
      if (payload.password.length < 8) {
        this.loginError = 'A senha deve ter pelo menos 8 caracteres.'
        return false
      }
      this.isSubmitting = true
      try {
        const result = await api.login(
          normalizeEmail(payload.email),
          payload.password,
          payload.captchaToken,
        )
        if ('mfaRequired' in result) {
          this.pendingMfa = result
          return false
        }
        this.applySession(result)
        this.close()
        return true
      } catch (error) {
        this.loginError = errorMessage(error, 'Não foi possível entrar agora.')
        return false
      } finally {
        this.isSubmitting = false
      }
    },

    async register(payload: RegisterPayload): Promise<boolean> {
      this.registerError = ''
      if (!payload.name.trim()) {
        this.registerError = 'Informe seu nome.'
        return false
      }
      if (!isValidEmail(payload.email)) {
        this.registerError = 'Informe um e-mail válido.'
        return false
      }
      if (!isValidPastDate(payload.birthDate)) {
        this.registerError = 'Informe uma data de nascimento válida.'
        return false
      }
      if (payload.password.length < 8) {
        this.registerError = 'A senha deve ter pelo menos 8 caracteres.'
        return false
      }
      if (payload.password !== payload.passwordConfirmation) {
        this.registerError = 'As senhas não coincidem.'
        return false
      }
      if (!payload.acceptedTerms) {
        this.registerError = 'Você precisa aceitar os Termos de Uso e a Política de Privacidade.'
        return false
      }

      this.isSubmitting = true
      const legal = useLegalStore()
      try {
        // A versão vigente pode ter mudado desde que a tela abriu: confere antes de enviar.
        await legal.load(true)
        const result = await api.register({
          ...payload,
          email: normalizeEmail(payload.email),
          termsVersion: legal.version,
          ...(this.pendingGoogleOnboardingToken
            ? { googleOnboardingToken: this.pendingGoogleOnboardingToken }
            : {}),
        })
        this.applySession(result)
        this.pendingGoogleOnboardingToken = null
        this.pendingGoogleProfile = null
        return true
      } catch (error) {
        this.registerError = errorMessage(error, 'Não foi possível criar a conta agora.')
        return false
      } finally {
        this.isSubmitting = false
      }
    },

    async loginWithGoogle(credential: string): Promise<'logged-in' | 'needs-onboarding' | 'mfa'> {
      const result = await api.loginWithGoogle(credential)
      if ('mfaRequired' in result) {
        this.pendingMfa = result
        return 'mfa'
      }
      if ('onboardingRequired' in result) {
        this.pendingGoogleOnboardingToken = result.googleOnboardingToken
        this.pendingGoogleProfile = result.profile
        return 'needs-onboarding'
      }
      this.applySession(result)
      this.close()
      return 'logged-in'
    },

    /** Segundo fator do login: código (app, e-mail ou recuperação) ou a passkey do aparelho. */
    async verifyMfa(method: MfaMethod, code = ''): Promise<boolean> {
      const challenge = this.pendingMfa
      if (!challenge) return false
      this.mfaError = ''
      this.isSubmitting = true
      try {
        const response =
          method === 'passkey'
            ? await startAuthentication({
                optionsJSON: await api.mfaPasskeyOptions(challenge.challengeToken),
              })
            : undefined
        this.applySession(
          await api.mfaVerify({
            challengeToken: challenge.challengeToken,
            method,
            ...(response ? { response } : { code: code.trim() }),
          }),
        )
        this.pendingMfa = null
        this.close()
        return true
      } catch (error) {
        // Desafio vencido ou gasto: volta para a senha.
        if (error instanceof ApiError && error.code === 'MFA_CHALLENGE_INVALID') {
          this.pendingMfa = null
          this.loginError = 'O tempo para confirmar acabou. Entre de novo.'
        } else {
          this.mfaError = errorMessage(
            error,
            method === 'passkey'
              ? 'A passkey não foi confirmada. Tente de novo ou use outro método.'
              : 'Não foi possível confirmar agora.',
          )
        }
        return false
      } finally {
        this.isSubmitting = false
      }
    },

    async sendMfaEmail(): Promise<boolean> {
      if (!this.pendingMfa) return false
      this.mfaError = ''
      try {
        await api.mfaSendEmail(this.pendingMfa.challengeToken)
        return true
      } catch (error) {
        this.mfaError = errorMessage(error, 'Não foi possível enviar o código agora.')
        return false
      }
    },

    cancelMfa(): void {
      this.pendingMfa = null
      this.mfaError = ''
    },

    /**
     * Nome e @usuário#ID (PATCH /auth/me). A unicidade do @usuário#ID é do
     * backend; aqui só o formato, pra avisar antes de enviar.
     */
    async updateAccount(input: {
      name: string
      username: string
      discriminator: string
    }): Promise<Result> {
      if (!this.user) return { ok: false, error: 'Você precisa estar logado.' }
      const name = input.name.trim()
      const username = input.username.trim().toLowerCase()
      if (!name) return { ok: false, error: 'Informe seu nome.' }
      if (!isValidUsername(username)) {
        return {
          ok: false,
          error: 'Usuário deve ter 3–20 caracteres: letras minúsculas, números ou "_".',
        }
      }
      if (!isValidDiscriminator(input.discriminator)) {
        return { ok: false, error: 'O ID deve ter exatamente 4 dígitos.' }
      }
      try {
        const user = await api.updateAccount({
          name,
          username,
          discriminator: input.discriminator,
        })
        this.user = this.toAuthUser(user)
        return { ok: true }
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof ApiError &&
            error.status >= 400 &&
            error.status < 500 &&
            error.status !== 404
              ? error.message
              : 'Não foi possível salvar suas alterações agora. Tente de novo em instantes.',
        }
      }
    },

    /** Foto e capa vêm do perfil público (backend social); o header usa daqui. */
    setImages(avatarUrl: string | null, coverUrl: string | null): void {
      if (!this.user) return
      this.user.avatarUrl = avatarUrl
      this.user.coverUrl = coverUrl
    },

    async verifyPassword(password: string): Promise<boolean> {
      if (!this.user?.hasPassword) return false
      try {
        await api.verifyPassword(password)
        return true
      } catch {
        return false
      }
    },

    async changePassword(current: string, next: string, confirm: string): Promise<Result> {
      if (!this.user) return { ok: false, error: 'Você precisa estar logado.' }
      if (!current) return { ok: false, error: 'Informe sua senha atual.' }
      if (next.length < 8) {
        return { ok: false, error: 'A nova senha deve ter pelo menos 8 caracteres.' }
      }
      if (next !== confirm) return { ok: false, error: 'As senhas não coincidem.' }
      try {
        this.applySession(await api.changePassword(current, next))
        return { ok: true }
      } catch (error) {
        return { ok: false, error: errorMessage(error, 'Não foi possível alterar a senha.') }
      }
    },

    /** `proof` é a senha (conta com senha) ou a palavra EXCLUIR (conta do Google). */
    async deleteAccount(proof: string): Promise<Result> {
      if (!this.user) return { ok: false, error: 'Você precisa estar logado.' }
      try {
        await api.deleteAccount(this.hasPassword ? { password: proof } : { confirmation: proof })
        this.clearSession()
        return { ok: true }
      } catch (error) {
        return { ok: false, error: errorMessage(error, 'Não foi possível excluir a conta.') }
      }
    },

    /** O plano vem do servidor (pagamento confirmado na Aurora Payments); aqui só se espelha. */
    applyPlan(plan: SubscriptionPlan): void {
      if (this.user) this.user.plan = plan
    },

    /** O servidor barrou a conta pelo portão do closed beta no meio da sessão (BR-BETA-006). */
    markClosedBetaLocked(): void {
      if (this.user) this.user.closedBetaLocked = true
      realtime.disconnect()
    },

    logout(): void {
      this.clearSession()
      this.sessionReady = true
      void api.logout().catch(() => undefined)
    },

    applySession(session: AuthSessionResponse): void {
      this.accessToken = session.accessToken
      setAccessToken(session.accessToken)
      this.user = this.toAuthUser(session.user)
      this.sessionReady = true
      // Conta barrada pelo portão não abre o tempo real (o servidor recusaria).
      if (!this.user.closedBetaLocked) void realtime.connect().catch(() => undefined)
    },

    clearSession(): void {
      this.user = null
      this.accessToken = null
      setAccessToken(null)
      realtime.disconnect()
      // Conversas e cota de IA são da conta que saiu; a próxima não pode herdá-las.
      useTutorStore().reset()
    },

    toAuthUser(user: ApiAuthUser): AuthUser {
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        emailVerificationPending: user.emailVerificationPending,
        beta: user.beta,
        closedBeta: user.closedBeta ?? null,
        closedBetaLocked: user.closedBetaLocked === true,
        username: user.username,
        discriminator: user.discriminator,
        birthDate: user.birthDate ?? '',
        avatarUrl: user.avatarUrl,
        coverUrl: user.coverUrl,
        termsVersion: user.termsVersion,
        termsAcceptedAt: user.termsAcceptedAt,
        plan: user.plan,
        role: user.role,
        hasPassword: user.hasPassword,
      }
    },
  },
})
