import { defineStore } from 'pinia'
import { api } from '@/lib/api'

export interface AuthUser {
  name: string
  email: string
}

interface LoginPayload {
  email: string
  password: string
}

interface RegisterPayload {
  name: string
  email: string
  password: string
  passwordConfirmation: string
}

interface GoogleProfile {
  email: string
  name?: string
}

const STORAGE_KEY = 'apex-student-user'
const REGISTERED_EMAILS_KEY = 'apex-student-registered-emails'
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    isModalOpen: false,
    isSubmitting: false,
    user: null as AuthUser | null,
    loginError: '',
    registerError: '',
    // Mock de "quem já tem conta" — usado só pra decidir, no login com Google,
    // se a pessoa entra direto ou se precisa passar pelo cadastro/onboarding.
    registeredEmails: [] as string[],
  }),
  getters: {
    isAuthenticated: (state) => state.user !== null,
  },
  actions: {
    setAuthenticatedUser(user: AuthUser): void {
      this.user = user
      this.persistUser()
      this.addRegisteredEmail(user.email)
      this.close()
    },

    openLogin(): void {
      this.isModalOpen = true
    },
    close(): void {
      this.isModalOpen = false
      this.loginError = ''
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
        const context = await api.login(payload)
        this.user = context.user
        this.persistUser()
        this.addRegisteredEmail(context.user.email)
        this.close()
        return true
      } catch {
        this.loginError = 'Não foi possível entrar agora. Tente novamente.'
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
      if (payload.password.length < 8) {
        this.registerError = 'A senha deve ter pelo menos 8 caracteres.'
        return false
      }
      if (payload.password !== payload.passwordConfirmation) {
        this.registerError = 'As senhas não coincidem.'
        return false
      }

      this.isSubmitting = true
      try {
        const context = await api.register({
          name: payload.name,
          email: payload.email,
          password: payload.password,
        })
        this.user = context.user
        this.persistUser()
        this.addRegisteredEmail(context.user.email)
        return true
      } catch {
        this.registerError = 'Não foi possível criar sua conta agora. Tente novamente.'
        return false
      } finally {
        this.isSubmitting = false
      }
    },

    // Login com Google (OAuth 2.0 / Google Identity Services): o backend já
    // validou o ID token, aqui só decidimos o que fazer com o perfil. Se o
    // e-mail já tem conta, loga direto; senão avisa quem chamou pra mandar a
    // pessoa pro onboarding com nome/e-mail pré-preenchidos.
    // NOTE: pular a etapa de senha pra quem entrou via Google fica pra depois,
    // por ora o onboarding ainda pede senha mesmo pra quem veio do Google.
    loginWithGoogleProfile(profile: GoogleProfile): 'logged-in' | 'needs-onboarding' {
      const normalized = profile.email.trim().toLowerCase()
      if (!this.registeredEmails.includes(normalized)) return 'needs-onboarding'

      this.user = {
        name: profile.name?.trim() || normalized.split('@')[0] || normalized,
        email: profile.email,
      }
      this.persistUser()
      this.close()
      return 'logged-in'
    },

    addRegisteredEmail(email: string): void {
      const normalized = email.trim().toLowerCase()
      if (this.registeredEmails.includes(normalized)) return
      this.registeredEmails.push(normalized)
      try {
        localStorage.setItem(REGISTERED_EMAILS_KEY, JSON.stringify(this.registeredEmails))
      } catch {
        // ignora se localStorage não estiver disponível
      }
    },

    restoreRegisteredEmails(): void {
      try {
        const raw = localStorage.getItem(REGISTERED_EMAILS_KEY)
        if (raw) this.registeredEmails = JSON.parse(raw) as string[]
      } catch {
        this.registeredEmails = []
      }
    },

    logout(): void {
      this.user = null
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        // ignora se localStorage não estiver disponível
      }
      void api.logout().catch(() => undefined)
    },

    persistUser(): void {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.user))
      } catch {
        // ignora se localStorage não estiver disponível
      }
    },

    restoreSession(): void {
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (raw) this.user = JSON.parse(raw) as AuthUser
      } catch {
        this.user = null
      }
    },
  },
})
