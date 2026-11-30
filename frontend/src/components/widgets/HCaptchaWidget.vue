<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { loadScriptOnce } from '@/composables/useScriptLoader'
import { captchaRequired } from '@/lib/env'

const emit = defineEmits<{ verified: [token: string]; expired: [] }>()

interface HCaptchaApi {
  render(
    container: HTMLElement,
    params: {
      sitekey: string
      callback: (token: string) => void
      'expired-callback'?: () => void
      theme?: string
    },
  ): string
  reset(widgetId?: string): void
}

declare global {
  interface Window {
    hcaptcha?: HCaptchaApi
  }
}

const siteKey = captchaRequired
  ? (import.meta.env.VITE_HCAPTCHA_SITE_KEY as string | undefined)
  : undefined
const container = ref<HTMLElement | null>(null)
let widgetId: string | undefined

function handleVerified(token: string): void {
  emit('verified', token)
}

function handleExpired(): void {
  emit('expired')
}

function reset(): void {
  if (window.hcaptcha && widgetId !== undefined) window.hcaptcha.reset(widgetId)
}

defineExpose({ reset })

onMounted(async () => {
  if (!siteKey || !container.value) return
  await loadScriptOnce('https://js.hcaptcha.com/1/api.js')
  // o script global demora um instante pra anexar window.hcaptcha após o onload
  const waitForApi = async (): Promise<HCaptchaApi> => {
    while (!window.hcaptcha) await new Promise((resolve) => setTimeout(resolve, 50))
    return window.hcaptcha
  }
  const hcaptcha = await waitForApi()
  if (!container.value) return
  widgetId = hcaptcha.render(container.value, {
    sitekey: siteKey,
    callback: handleVerified,
    'expired-callback': handleExpired,
  })
})

onBeforeUnmount(() => {
  reset()
})
</script>

<template>
  <div v-if="siteKey" ref="container" class="hcaptcha-widget" />
</template>

<style scoped>
.hcaptcha-widget {
  margin-top: 14px;
}
</style>
