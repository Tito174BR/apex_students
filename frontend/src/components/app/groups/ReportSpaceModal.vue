<script setup lang="ts">
// Denunciar grupo ou comunidade (BR-SOCIAL-016): o motivo e o comentário vão para o servidor, que
// guarda como feedback para a equipe triar no painel. O nome do espaço vem do banco, não daqui.
import { ref, watch } from 'vue'
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
import { ApiError } from '@/lib/api'
import { socialApi } from '@/lib/socialApi'
import { useUiStore } from '@/stores/ui'

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ kind: 'group' | 'community'; id: string; name: string }>()
const ui = useUiStore()

const REASONS = [
  { value: 'ABUSE', label: 'Ofensas, assédio ou discurso de ódio' },
  { value: 'SEXUAL', label: 'Conteúdo sexual ou impróprio' },
  { value: 'SPAM', label: 'Spam ou divulgação indevida' },
  { value: 'MISINFO', label: 'Desinformação ou golpe' },
  { value: 'OTHER', label: 'Outro problema' },
] as const

const reason = ref<string>('ABUSE')
const comment = ref('')
const sending = ref(false)
const error = ref('')

watch(open, (value) => {
  if (!value) return
  reason.value = 'ABUSE'
  comment.value = ''
  error.value = ''
})

async function submit(): Promise<void> {
  if (sending.value) return
  sending.value = true
  error.value = ''
  try {
    const send = props.kind === 'group' ? socialApi.reportGroup : socialApi.reportCommunity
    await send(props.id, { reason: reason.value, comment: comment.value.trim() || undefined })
    open.value = false
    ui.toast('Denúncia enviada. A equipe vai analisar. Obrigado por avisar.')
  } catch (cause) {
    error.value =
      cause instanceof ApiError && cause.status === 429
        ? 'Você já enviou denúncias demais agora. Tente de novo em alguns minutos.'
        : 'Não foi possível enviar a denúncia agora. Tente de novo.'
  } finally {
    sending.value = false
  }
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}
watch(open, (value) => {
  if (value) window.addEventListener('keydown', onKey)
  else window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[110] grid place-items-center bg-black/60 px-4"
      @mousedown.self="open = false"
    >
      <form
        class="w-full max-w-md rounded-3xl border border-border bg-surface p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-space-title"
        data-testid="report-space"
        @submit.prevent="submit"
      >
        <h3
          id="report-space-title"
          class="flex items-center gap-2.5 text-lg font-extrabold text-text"
        >
          <ModalTitleIcon icon="bi-flag" tone="accent" />
          Denunciar {{ kind === 'group' ? 'grupo' : 'comunidade' }}
        </h3>
        <p class="mt-1 text-sm text-muted">
          “{{ name }}”. A equipe do Apex revisa o que chegar; quem denuncia não aparece para o
          grupo.
        </p>
        <fieldset class="mt-4 space-y-2">
          <legend class="sr-only">Motivo</legend>
          <label
            v-for="item in REASONS"
            :key="item.value"
            class="flex cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 text-sm text-text transition focus-within:border-accent"
          >
            <input
              v-model="reason"
              type="radio"
              class="h-4 w-4 accent-[var(--accent)]"
              name="report-space-reason"
              :value="item.value"
            />
            {{ item.label }}
          </label>
        </fieldset>
        <label
          for="report-space-comment"
          class="mt-4 block text-xs font-extrabold tracking-wide text-muted uppercase"
        >
          Quer explicar? (opcional)
        </label>
        <textarea
          id="report-space-comment"
          v-model="comment"
          rows="3"
          maxlength="500"
          class="mt-1 w-full resize-none rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text outline-none focus:border-accent"
        />
        <p v-if="error" role="alert" class="mt-2 text-xs text-danger">{{ error }}</p>
        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            class="cursor-pointer rounded-xl border border-border px-4 py-2 text-sm font-bold text-text"
            @click="open = false"
          >
            Cancelar
          </button>
          <button
            type="submit"
            class="primary-button compact"
            :disabled="sending"
            :aria-busy="sending"
            data-testid="report-space-send"
          >
            {{ sending ? 'Enviando…' : 'Enviar denúncia' }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>
