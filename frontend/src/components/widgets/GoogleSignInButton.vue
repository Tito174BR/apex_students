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
        options: { theme: string; size: string; width: string; text: string },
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
  window.google.accounts.id.renderButton(container.value, {
    theme: mode.value === 'dark' ? 'filled_black' : 'outline',
    size: 'large',
    width: '100%',
    text: 'continue_with',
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

.google-button :deep(> div) {
  width: 100% !important;
}
</style>
