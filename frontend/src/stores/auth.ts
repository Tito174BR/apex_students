import { defineStore } from 'pinia'
import { api } from '@/lib/api'

export interface AuthUser {
  name: string
  email: string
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
  captchaToken?: string
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    isModalOpen: false,
    isSubmitting: false,
    user: null as AuthUser | null,
    isBootstrapping: false,
    loginError: '',
    registerError: '',
  }),
  getters: {
    isAuthenticated: (state) => state.user !== null,
  },
  actions: {
    setAuthenticatedUser(user: AuthUser): void {
      this.user = user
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
          captchaToken: payload.captchaToken,
        })
        this.user = context.user
        return true
      } catch {
        this.registerError = 'Não foi possível criar sua conta agora. Tente novamente.'
        return false
      } finally {
        this.isSubmitting = false
      }
    },

    async logout(): Promise<void> {
      this.user = null
      await api.logout().catch(() => undefined)
    },

    async restoreSession(): Promise<void> {
      this.isBootstrapping = true
      try {
        this.user = (await api.getSession()).user
      } catch {
        this.user = null
      } finally {
        this.isBootstrapping = false
      }
    },
  },
})
