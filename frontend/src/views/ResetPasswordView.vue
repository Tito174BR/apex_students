<script setup lang="ts">
// Destino do link do e-mail de recuperação (/redefinir-senha?token=...). O servidor
// decide se o link vale; a troca encerra todas as sessões, então o próximo passo é entrar.
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import AuthPageCard from '@/components/auth/AuthPageCard.vue'
import { ApiError, api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'

const MIN_LENGTH = 8
const route = useRoute()
const auth = useAuthStore()
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))
const password = ref('')
const confirmation = ref('')
const show = ref(false)
const state = ref<'form' | 'done' | 'invalid'>(token.value ? 'form' : 'invalid')
const submitting = ref(false)
const error = ref('')

async function submit(): Promise<void> {
  error.value = ''
  if (password.value.length < MIN_LENGTH) {
    error.value = `A senha precisa ter pelo menos ${MIN_LENGTH} caracteres.`
    return
  }
  if (password.value !== confirmation.value) {
    error.value = 'As senhas não conferem.'
    return
  }
  submitting.value = true
  try {
    await api.resetPassword(token.value, password.value)
    state.value = 'done'
  } catch (e) {
    if (e instanceof ApiError && e.code === 'INVALID_RESET_TOKEN') {
      state.value = 'invalid'
    } else {
      error.value =
        e instanceof ApiError && e.status === 400
          ? `A senha deve ter entre ${MIN_LENGTH} e 128 caracteres.`
          : 'Não foi possível redefinir agora. Tente de novo em instantes.'
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthPageCard
    v-if="state === 'form'"
    icon="bi-shield-lock-fill"
    title="Nova senha"
    testid="reset-title"
  >
    <p class="auth-text">Escolha uma senha nova para a sua conta.</p>
    <form class="auth-form" novalidate @submit.prevent="submit">
      <label for="reset-password">Nova senha</label>
      <div class="auth-field">
        <input
          id="reset-password"
          v-model="password"
          :type="show ? 'text' : 'password'"
          autocomplete="new-password"
          required
        />
        <button
          type="button"
          :aria-label="show ? 'Ocultar senha' : 'Mostrar senha'"
          @click="show = !show"
        >
          <i class="bi" :class="show ? 'bi-eye-slash' : 'bi-eye'" />
        </button>
      </div>
      <label for="reset-confirmation">Confirme a nova senha</label>
      <div class="auth-field">
        <input
          id="reset-confirmation"
          v-model="confirmation"
          :type="show ? 'text' : 'password'"
          autocomplete="new-password"
          required
        />
      </div>
      <p v-if="error" class="auth-error" role="alert" data-testid="reset-error">
        <i class="bi bi-exclamation-circle" aria-hidden="true" /> {{ error }}
      </p>
      <div class="auth-actions">
        <button type="submit" class="primary-button" :disabled="submitting">
          {{ submitting ? 'Salvando…' : 'Salvar nova senha' }}
        </button>
      </div>
    </form>
  </AuthPageCard>

  <AuthPageCard
    v-else-if="state === 'done'"
    icon="bi-shield-check"
    title="Senha alterada"
    testid="reset-done"
  >
    <p class="auth-text">
      Por segurança, você saiu de todos os dispositivos. Entre com a nova senha.
    </p>
    <div class="auth-actions">
      <RouterLink to="/" class="primary-button" @click="auth.openLogin()">Entrar</RouterLink>
    </div>
  </AuthPageCard>

  <AuthPageCard
    v-else
    icon="bi-exclamation-triangle-fill"
    title="Link inválido"
    tone="danger"
    testid="reset-invalid"
  >
    <p class="auth-text" role="alert">
      Este link é inválido, já foi usado ou expirou. Peça um novo.
    </p>
    <div class="auth-actions">
      <RouterLink to="/esqueci-senha" class="primary-button">Pedir novo link</RouterLink>
      <RouterLink to="/" class="secondary-button">Voltar ao início</RouterLink>
    </div>
  </AuthPageCard>
</template>
