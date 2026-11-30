<script setup lang="ts">
// Aviso dentro do app quando os Termos de Uso mudaram e a conta ainda não aceitou a versão vigente
// (BR-TERMS-001). Aceitar grava o consentimento no servidor; o e-mail é só um segundo aviso.
import { computed, onMounted, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useLegalStore } from '@/stores/legal'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const legal = useLegalStore()
const ui = useUiStore()
const accepting = ref(false)
const error = ref('')

const visible = computed(
  () =>
    Boolean(auth.user) &&
    legal.current !== null &&
    auth.user!.termsVersion !== legal.current.version,
)

onMounted(() => void legal.load(true))

async function accept(): Promise<void> {
  if (accepting.value) return
  accepting.value = true
  error.value = ''
  try {
    const version = await legal.accept()
    if (auth.user) auth.user.termsVersion = version
  } catch {
    error.value = 'Não foi possível registrar agora. Tente de novo.'
  } finally {
    accepting.value = false
  }
}
</script>

<template>
  <div
    v-if="visible"
    class="border-b border-accent/30 bg-accent/10 px-4 py-2.5 text-sm text-text"
    role="region"
    aria-label="Termos de Uso atualizados"
    data-testid="terms-update-banner"
  >
    <div class="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-4 gap-y-1.5">
      <p class="flex min-w-0 flex-1 items-start gap-2">
        <i class="bi bi-file-earmark-text mt-px text-accent" aria-hidden="true" />
        <span>
          <strong>Atualizamos os Termos de Uso.</strong>
          {{ legal.current?.summary }}
        </span>
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-text hover:border-accent/50"
          @click="ui.openLegal('terms')"
        >
          Ler os termos
        </button>
        <button
          type="button"
          class="primary-button compact"
          :disabled="accepting"
          :aria-busy="accepting"
          data-testid="terms-accept"
          @click="accept"
        >
          {{ accepting ? 'Registrando…' : 'Estou de acordo' }}
        </button>
      </div>
      <p v-if="error" role="alert" class="w-full text-xs text-danger">{{ error }}</p>
    </div>
  </div>
</template>
