<script setup lang="ts">
// Pede o link de recuperação de senha. A resposta é a mesma exista a conta ou não
// (o servidor não revela cadastro aqui); só se mostra que o pedido foi aceito.
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import AuthPageCard from '@/components/auth/AuthPageCard.vue'
import HCaptchaWidget from '@/components/widgets/HCaptchaWidget.vue'
import { ApiError, api } from '@/lib/api'
import { captchaRequired } from '@/lib/env'

const email = ref('')
const captchaToken = ref('')
const hcaptcha = ref<InstanceType<typeof HCaptchaWidget> | null>(null)
const state = ref<'form' | 'sent'>('form')
const submitting = ref(false)
const error = ref('')

async function submit(): Promise<void> {
  error.value = ''
  if (captchaRequired && !captchaToken.value) {
    error.value = 'Confirme que você não é um robô.'
    return
  }
  submitting.value = true
  try {
    await api.forgotPassword(email.value.trim(), captchaToken.value || undefined)
    state.value = 'sent'
  } catch (e) {
    error.value =
      e instanceof ApiError && e.status === 429
        ? 'Muitos pedidos. Aguarde um pouco e tente de novo.'
        : e instanceof ApiError && e.status === 400
          ? 'Informe um e-mail válido.'
          : 'Não foi possível enviar agora. Tente de novo em instantes.'
    hcaptcha.value?.reset()
    captchaToken.value = ''
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthPageCard
    v-if="state === 'form'"
    icon="bi-key-fill"
    title="Recuperar senha"
    testid="forgot-title"
  >
    <p class="auth-text">
      Informe o e-mail da sua conta. Se ele estiver cadastrado, enviamos um link para criar uma nova
      senha.
    </p>
    <form class="auth-form" novalidate @submit.prevent="submit">
      <label for="forgot-email">E-mail</label>
      <div class="auth-field">
        <input
          id="forgot-email"
          v-model="email"
          type="email"
          autocomplete="email"
          required
          placeholder="voce@exemplo.com"
        />
      </div>
      <HCaptchaWidget
        ref="hcaptcha"
        @verified="captchaToken = $event"
        @expired="captchaToken = ''"
      />
      <p v-if="error" class="auth-error" role="alert" data-testid="forgot-error">
        <i class="bi bi-exclamation-circle" aria-hidden="true" /> {{ error }}
      </p>
      <div class="auth-actions">
        <button type="submit" class="primary-button" :disabled="submitting || !email.trim()">
          {{ submitting ? 'Enviando…' : 'Enviar link' }}
        </button>
        <RouterLink to="/" class="secondary-button">Voltar ao início</RouterLink>
      </div>
    </form>
  </AuthPageCard>

  <AuthPageCard
    v-else
    icon="bi-envelope-check-fill"
    title="Confira seu e-mail"
    testid="forgot-sent"
  >
    <p class="auth-text">
      Se este e-mail tiver uma conta, o link já está a caminho e vale por 1 hora. Olhe também o
      spam.
    </p>
    <div class="auth-actions">
      <RouterLink to="/" class="secondary-button">Voltar ao início</RouterLink>
    </div>
  </AuthPageCard>
</template>
