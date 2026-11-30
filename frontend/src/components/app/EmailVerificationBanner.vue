<script setup lang="ts">
// Aviso fixo enquanto o e-mail não foi confirmado (BR-AUTH-001): explica o que
// está bloqueado e deixa pedir outro link, respeitando o intervalo do servidor.
import { computed, onBeforeUnmount, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'

const COOLDOWN_SECONDS = 60

const auth = useAuthStore()
const sending = ref(false)
const feedback = ref<{ ok: boolean; text: string } | null>(null)
const waitSeconds = ref(0)
let timer: ReturnType<typeof setInterval> | null = null

const visible = computed(() => auth.needsEmailVerification)

function startCooldown(): void {
  waitSeconds.value = COOLDOWN_SECONDS
  timer = setInterval(() => {
    waitSeconds.value -= 1
    if (waitSeconds.value <= 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }, 1000)
}

async function resend(): Promise<void> {
  if (sending.value || waitSeconds.value > 0) return
  sending.value = true
  feedback.value = null
  const result = await auth.resendEmailVerification()
  feedback.value = { ok: result.ok, text: result.message }
  if (result.ok) startCooldown()
  sending.value = false
}

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <div
    v-if="visible"
    class="border-b border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-sm text-text"
    role="region"
    aria-label="Confirmação de e-mail"
    data-testid="email-verification-banner"
  >
    <div class="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-4 gap-y-1.5">
      <p class="flex min-w-0 flex-1 items-start gap-2">
        <i class="bi bi-envelope-exclamation mt-px text-amber-500" aria-hidden="true" />
        <span>
          <strong>Confirme seu e-mail</strong> para usar o tutor de IA e participar da comunidade.
          Enviamos um link para <span class="font-semibold">{{ auth.user?.email }}</span
          >.
        </span>
      </p>
      <button
        type="button"
        class="cursor-pointer rounded-lg border border-amber-500/50 px-3 py-1.5 text-xs font-bold transition hover:bg-amber-400/20 disabled:cursor-not-allowed disabled:opacity-60"
        :disabled="sending || waitSeconds > 0"
        @click="resend"
      >
        {{
          sending
            ? 'Enviando…'
            : waitSeconds > 0
              ? `Reenviar em ${waitSeconds} s`
              : 'Reenviar e-mail'
        }}
      </button>
      <p
        v-if="feedback"
        class="basis-full text-xs"
        :class="feedback.ok ? 'text-muted' : 'text-danger'"
        role="status"
      >
        {{ feedback.text }}
      </p>
    </div>
  </div>
</template>
