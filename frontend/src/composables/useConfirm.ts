// Confirmação em modal no lugar de window.confirm: `await confirmAction({...})` devolve
// true quando a pessoa confirma. Uma pergunta por vez; o ConfirmDialog (App.vue) a mostra.
import { ref } from 'vue'

export interface ConfirmRequest {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  /** Ação destrutiva (excluir, cancelar assinatura): botão em vermelho. */
  danger?: boolean
}

interface Pending extends ConfirmRequest {
  resolve: (confirmed: boolean) => void
}

export const pendingConfirm = ref<Pending | null>(null)

export function confirmAction(request: ConfirmRequest): Promise<boolean> {
  // Nova pergunta enquanto outra está aberta: a anterior conta como cancelada.
  pendingConfirm.value?.resolve(false)
  return new Promise((resolve) => {
    pendingConfirm.value = { ...request, resolve }
  })
}

export function answerConfirm(confirmed: boolean): void {
  const pending = pendingConfirm.value
  pendingConfirm.value = null
  pending?.resolve(confirmed)
}
