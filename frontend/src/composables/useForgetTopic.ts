import { ApiError, api } from '@/lib/api'
import { confirmAction } from '@/composables/useConfirm'
import { useLearningStore } from '@/stores/learning'

/**
 * Tira um assunto dos "acessados recentemente" (busca e sidebar da home). Conteúdo pessoal pede
 * confirmação e é apagado de verdade (servidor, trilha e recentes); o do catálogo só sai da lista.
 */
export async function forgetRecentTopic(id: string, title: string): Promise<void> {
  const learning = useLearningStore()
  if (id.startsWith('personal:')) {
    const confirmed = await confirmAction({
      title: 'Apagar este conteúdo?',
      message: `"${title}" sai dos seus assuntos pessoais, da trilha e dos recentes.`,
      confirmLabel: 'Apagar',
      danger: true,
    })
    if (!confirmed) return
    try {
      await api.deletePersonalTopic(id.slice('personal:'.length))
    } catch (cause) {
      // Já não existe no servidor (404): só limpa daqui. Outro erro mantém o item.
      if (!(cause instanceof ApiError && cause.status === 404)) return
    }
  }
  learning.forgetTopic(id)
}
