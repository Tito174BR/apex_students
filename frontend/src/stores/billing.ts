import { defineStore } from 'pinia'
import {
  api,
  ApiError,
  type BillingStatus,
  type PixCharge,
  type SubscribeInput,
  type SubscriptionView,
} from '@/lib/api'
import { useAuthStore } from '@/stores/auth'

// Assinatura paga (Pro/Apex) via Aurora Payments. Quem decide preço, se o
// pagamento caiu e qual plano a conta tem é o backend — aqui só se mostra o
// que ele devolve e se espelha o plano na conta logada.

type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string }

function failure(error: unknown, fallback: string): { ok: false; error: string } {
  return { ok: false, error: error instanceof ApiError ? error.message : fallback }
}

export const useBillingStore = defineStore('billing', {
  state: () => ({
    status: 'idle' as 'idle' | 'loading' | 'ready' | 'error',
    subscription: null as SubscriptionView | null,
    /** O backend não conseguiu falar com o serviço de pagamentos (mostra o último estado salvo). */
    syncFailed: false,
    pix: null as PixCharge | null,
    submitting: false,
  }),

  getters: {
    awaitingPayment: (state) =>
      state.subscription !== null &&
      !state.subscription.hasAccess &&
      !['CANCELED', 'FAILED'].includes(state.subscription.status),
    canCancel: (state) =>
      state.subscription !== null &&
      !['CANCELED', 'CANCEL_PENDING', 'FAILED'].includes(state.subscription.status),
  },

  actions: {
    apply(result: BillingStatus): void {
      this.subscription = result.subscription
      this.syncFailed = result.syncFailed
      useAuthStore().applyPlan(result.plan)
    },

    /** Consulta (e reconcilia no servidor) a assinatura da conta logada. */
    async load(): Promise<void> {
      if (this.status === 'loading') return
      this.status = 'loading'
      try {
        this.apply(await api.getMySubscription())
        this.status = 'ready'
      } catch {
        this.status = 'error'
      }
    },

    async subscribe(input: SubscribeInput): Promise<Result> {
      if (this.submitting) return { ok: false, error: 'Aguarde a solicitação anterior.' }
      this.submitting = true
      try {
        const result = await api.subscribe(input)
        this.apply(result)
        this.pix = result.pix
        this.status = 'ready'
        return { ok: true, value: undefined }
      } catch (error) {
        return failure(error, 'Não foi possível iniciar a assinatura agora.')
      } finally {
        this.submitting = false
      }
    },

    async loadPix(): Promise<Result> {
      try {
        this.pix = await api.getMySubscriptionPix()
        return { ok: true, value: undefined }
      } catch (error) {
        this.pix = null
        return failure(error, 'Não foi possível carregar o QR Code agora.')
      }
    },

    async cancel(): Promise<Result> {
      if (this.submitting) return { ok: false, error: 'Aguarde a solicitação anterior.' }
      this.submitting = true
      try {
        this.apply(await api.cancelMySubscription())
        this.pix = null
        return { ok: true, value: undefined }
      } catch (error) {
        return failure(error, 'Não foi possível cancelar a assinatura agora.')
      } finally {
        this.submitting = false
      }
    },

    clear(): void {
      this.$reset()
    },
  },
})
