<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { loadScriptOnce } from '@/composables/useScriptLoader'
import { useTheme } from '@/composables/useTheme'

const emit = defineEmits<{ credential: [credential: string] }>()

interface GoogleIdApi {
  accounts: {
    id: {
      initialize(config: {
        client_id: string
        callback: (response: { credential: string }) => void
      }): void
      renderButton(
        container: HTMLElement,
        options: { theme: string; size: string; type: string; shape: string },
      ): void
    }
  }
}

declare global {
  interface Window {
    google?: GoogleIdApi
  }
}

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
const container = ref<HTMLElement | null>(null)
const { mode } = useTheme()
let initialized = false

function handleCredential(response: { credential: string }): void {
  emit('credential', response.credential)
}

async function renderButton(): Promise<void> {
  if (!clientId || !container.value) return
  await loadScriptOnce('https://accounts.google.com/gsi/client')
  while (!window.google) await new Promise((resolve) => setTimeout(resolve, 50))
  if (!container.value) return

  if (!initialized) {
    window.google.accounts.id.initialize({ client_id: clientId, callback: handleCredential })
    initialized = true
  }
  container.value.innerHTML = ''
  // Ícone redondo em vez do botão com texto "Continue with Google" — mais
  // discreto, fica como alternativa abaixo do login por e-mail/senha.
  // "outline" fica quase invisível no modo claro (círculo branco em fundo
  // claro) — "filled_blue" garante contraste nos dois temas.
  window.google.accounts.id.renderButton(container.value, {
    theme: mode.value === 'dark' ? 'filled_black' : 'filled_blue',
    size: 'large',
    type: 'icon',
    shape: 'circle',
  })
}

onMounted(renderButton)
watch(mode, renderButton)
</script>

<template>
  <div v-if="clientId" ref="container" class="google-button" />
</template>

<style scoped>
.google-button {
  display: flex;
  justify-content: center;
}
</style>
