<script setup lang="ts">
// Segundo fator e sessões da própria conta (ADR-013). O servidor decide tudo; aqui só a tela.
import { computed, onMounted, ref } from 'vue'
import { startRegistration } from '@simplewebauthn/browser'
import { api, ApiError, type MfaFactor, type MfaStatus } from '@/lib/api'
import { confirmAction } from '@/composables/useConfirm'

const inputClass =
  'w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-sm text-text shadow-sm outline-none transition placeholder:text-muted/60 focus:border-accent focus:ring-3 focus:ring-accent/15'
const buttonClass =
  'inline-flex cursor-pointer items-center gap-2 rounded-lg bg-accent px-4 py-2 text-xs font-extrabold text-on-accent shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60'
const ghostClass =
  'inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-4 py-2 text-xs font-bold text-text transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60'

const status = ref<MfaStatus | null>(null)
// Passkey é presa ao domínio: a criada em outro endereço (ex.: localhost) não entra aqui.
const otherDomain = (factor: MfaFactor) =>
  factor.rpId !== null && factor.rpId !== window.location.hostname
const loadError = ref('')
const busy = ref(false)
const message = ref<{ type: 'success' | 'error'; text: string } | null>(null)
const recoveryCodes = ref<string[] | null>(null)
const totpSetup = ref<{ secret: string; qrSrc: string } | null>(null)
const totpCode = ref('')

const hasTotp = computed(() => status.value?.factors.some((f) => f.kind === 'TOTP') ?? false)

function fail(error: unknown, fallback: string): void {
  message.value = { type: 'error', text: error instanceof ApiError ? error.message : fallback }
}

async function load(): Promise<void> {
  loadError.value = ''
  try {
    status.value = await api.mfaStatus()
  } catch (error) {
    loadError.value =
      error instanceof ApiError ? error.message : 'Não foi possível carregar a segurança.'
  }
}

/** Ação com botão travado, mensagem e status recarregado no fim. */
async function run(action: () => Promise<string | null>, fallback: string): Promise<void> {
  busy.value = true
  message.value = null
  try {
    const text = await action()
    if (text) message.value = { type: 'success', text }
    await load()
  } catch (error) {
    fail(error, fallback)
  } finally {
    busy.value = false
  }
}

function addPasskey(): Promise<void> {
  return run(async () => {
    const { enrollToken, options } = await api.passkeyRegisterOptions()
    const response = await startRegistration({ optionsJSON: options })
    const result = await api.registerPasskey(enrollToken, response)
    recoveryCodes.value = result.recoveryCodes ?? recoveryCodes.value
    return 'Passkey cadastrada.'
  }, 'A passkey não foi cadastrada. Tente de novo.')
}

function startTotp(): Promise<void> {
  return run(async () => {
    const { secret, qrSvg } = await api.startTotp()
    totpSetup.value = { secret, qrSrc: `data:image/svg+xml;utf8,${encodeURIComponent(qrSvg)}` }
    totpCode.value = ''
    return null
  }, 'Não foi possível começar o cadastro do app.')
}

function confirmTotp(): Promise<void> {
  return run(async () => {
    const result = await api.confirmTotp(totpCode.value.trim())
    totpSetup.value = null
    recoveryCodes.value = result.recoveryCodes ?? recoveryCodes.value
    return 'App autenticador ligado.'
  }, 'Código inválido. Confira o horário do celular e tente de novo.')
}

async function removeFactor(id: string, label: string): Promise<void> {
  const ok = await confirmAction({
    title: `Remover "${label}"?`,
    message:
      'Sem nenhum fator, o login volta a pedir só a senha e os códigos de recuperação somem.',
    confirmLabel: 'Remover',
    danger: true,
  })
  if (ok) await run(() => api.removeMfaFactor(id).then(() => 'Fator removido.'), 'Não removido.')
}

async function newRecoveryCodes(): Promise<void> {
  const ok = await confirmAction({
    title: 'Gerar novos códigos?',
    message: 'Os códigos antigos param de valer na hora.',
    confirmLabel: 'Gerar',
  })
  if (!ok) return
  await run(async () => {
    recoveryCodes.value = (await api.regenerateRecoveryCodes()).recoveryCodes
    return null
  }, 'Não foi possível gerar os códigos.')
}

async function revokeOthers(): Promise<void> {
  const ok = await confirmAction({
    title: 'Sair dos outros aparelhos?',
    message: 'Todas as sessões, menos esta, terão que entrar de novo.',
    confirmLabel: 'Sair dos outros',
    danger: true,
  })
  if (!ok) return
  await run(async () => {
    const { revoked } = await api.revokeOtherSessions()
    return revoked ? `${revoked} sessão(ões) encerrada(s).` : 'Nenhuma outra sessão aberta.'
  }, 'Não foi possível encerrar as sessões.')
}

onMounted(load)
</script>

<template>
  <section class="max-w-3xl space-y-4 rounded-xl border border-border p-4" data-testid="security">
    <div>
      <h4 class="flex items-center gap-2 text-base font-extrabold text-text">
        <i class="bi bi-shield-lock text-grow" aria-hidden="true" /> Segundo fator
      </h4>
      <p class="mt-1 text-xs leading-5 text-muted">
        Recomendado, mas só se você quiser: com uma passkey ou um app autenticador, só você entra na
        sua conta, mesmo que alguém descubra sua senha. Leva cerca de um minuto e você pode
        desativar quando quiser.
      </p>
    </div>

    <p v-if="loadError" class="text-xs font-semibold text-danger" role="alert">{{ loadError }}</p>

    <ul v-if="status?.factors.length" class="divide-y divide-border">
      <li
        v-for="factor in status.factors"
        :key="factor.id"
        class="flex items-center justify-between gap-3 py-2 text-sm"
      >
        <span class="flex items-center gap-2 text-text">
          <i
            class="bi"
            :class="factor.kind === 'PASSKEY' ? 'bi-fingerprint' : 'bi-phone'"
            aria-hidden="true"
          />
          {{ factor.label }}
          <span class="text-xs text-muted">
            · {{ factor.kind === 'PASSKEY' ? 'Passkey' : 'App autenticador' }}
          </span>
          <span v-if="otherDomain(factor)" class="text-xs text-amber-500">
            · só funciona em {{ factor.rpId }}
          </span>
        </span>
        <button
          type="button"
          :class="ghostClass"
          :disabled="busy"
          @click="removeFactor(factor.id, factor.label)"
        >
          Remover
        </button>
      </li>
    </ul>

    <div class="flex flex-wrap gap-2">
      <button type="button" :class="buttonClass" :disabled="busy || !status" @click="addPasskey">
        <i class="bi bi-fingerprint" aria-hidden="true" /> Adicionar passkey
      </button>
      <button
        v-if="status?.totpAvailable && !hasTotp && !totpSetup"
        type="button"
        :class="ghostClass"
        :disabled="busy"
        @click="startTotp"
      >
        <i class="bi bi-phone" aria-hidden="true" /> Usar app autenticador
      </button>
    </div>

    <form
      v-if="totpSetup"
      class="space-y-3 rounded-lg bg-surface-2/50 p-3"
      @submit.prevent="confirmTotp"
    >
      <p class="text-xs text-muted">
        Leia o QR com o app (Google Authenticator, Authy, 1Password…) e digite o código de 6
        dígitos.
      </p>
      <img
        :src="totpSetup.qrSrc"
        alt="QR code do app autenticador"
        class="h-40 w-40 rounded bg-white p-2"
      />
      <p class="text-xs text-muted">
        Sem câmera? Digite esta chave no app:
        <code class="font-mono break-all text-text">{{ totpSetup.secret }}</code>
      </p>
      <label class="block space-y-1">
        <span class="text-xs font-bold text-muted">Código do app</span>
        <input
          v-model="totpCode"
          inputmode="numeric"
          autocomplete="one-time-code"
          required
          placeholder="123456"
          :class="inputClass"
        />
      </label>
      <div class="flex gap-2">
        <button type="submit" :class="buttonClass" :disabled="busy">Confirmar</button>
        <button type="button" :class="ghostClass" @click="totpSetup = null">Cancelar</button>
      </div>
    </form>

    <div
      v-if="recoveryCodes"
      class="space-y-2 rounded-lg border border-pop/50 bg-pop/10 p-3"
      role="status"
    >
      <p class="text-xs font-bold text-text">
        Guarde estes códigos de recuperação agora. Cada um vale uma vez, e eles não aparecem de
        novo.
      </p>
      <ul class="grid grid-cols-2 gap-1 font-mono text-sm text-text">
        <li v-for="code in recoveryCodes" :key="code">{{ code }}</li>
      </ul>
      <button type="button" :class="ghostClass" @click="recoveryCodes = null">Já guardei</button>
    </div>
    <p
      v-else-if="status?.factors.length"
      class="flex items-center justify-between gap-3 text-xs text-muted"
    >
      {{ status.recoveryCodesLeft }} código(s) de recuperação restante(s).
      <button type="button" :class="ghostClass" :disabled="busy" @click="newRecoveryCodes">
        Gerar novos
      </button>
    </p>

    <div class="flex items-center justify-between gap-3 border-t border-border pt-3">
      <span class="flex items-center gap-2 text-sm font-bold text-text">
        <i class="bi bi-laptop text-muted" aria-hidden="true" /> Sessões em outros aparelhos
      </span>
      <button type="button" :class="ghostClass" :disabled="busy" @click="revokeOthers">
        Sair dos outros aparelhos
      </button>
    </div>

    <p
      v-if="message"
      class="text-xs font-semibold"
      :class="message.type === 'success' ? 'text-grow' : 'text-danger'"
      role="status"
    >
      {{ message.text }}
    </p>
  </section>
</template>
