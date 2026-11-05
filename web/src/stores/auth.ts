import { defineStore } from 'pinia'

export type AuthTab = 'login' | 'register'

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

const STORAGE_KEY = 'apex-student-user'
const MOCK_LATENCY_MS = 600

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    isModalOpen: false,
    tab: 'login' as AuthTab,
    isSubmitting: false,
    user: null as AuthUser | null,
    loginError: '',
    registerError: '',
  }),
  getters: {
    isAuthenticated: (state) => state.user !== null,
  },
  actions: {
    openLogin(): void {
      this.tab = 'login'
      this.isModalOpen = true
    },
    openRegister(): void {
      this.tab = 'register'
      this.isModalOpen = true
    },
    close(): void {
      this.isModalOpen = false
      this.loginError = ''
      this.registerError = ''
    },
    setTab(tab: AuthTab): void {
      this.tab = tab
      this.loginError = ''
      this.registerError = ''
    },

    // NOTE: autenticação mock — não chama a API ainda. Quando o backend tiver
    // um módulo de auth real (ex: POST /api/auth/login), troque o corpo destes
    // métodos por chamadas fetch/axios reais, mantendo a mesma interface.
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
      await delay(MOCK_LATENCY_MS)
      this.isSubmitting = false

      const name = payload.email.split('@')[0] ?? payload.email
      this.user = { name, email: payload.email }
      this.persistUser()
      this.close()
      return true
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
      await delay(MOCK_LATENCY_MS)
      this.isSubmitting = false

      this.user = { name: payload.name, email: payload.email }
      this.persistUser()
      this.tab = 'login'
      this.close()
      return true
    },

    logout(): void {
      this.user = null
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        // ignora se localStorage não estiver disponível
      }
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
