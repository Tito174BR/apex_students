<script setup lang="ts">
// Destino do link do e-mail de confirmação (/verificar-email?token=...). O
// servidor decide se o link vale; aqui só se mostra o resultado.
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import AuthPageCard from '@/components/auth/AuthPageCard.vue'
import { ApiError, api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const auth = useAuthStore()
const state = ref<'loading' | 'ok' | 'invalid' | 'unavailable'>('loading')
const message = ref('')

async function confirm(): Promise<void> {
  state.value = 'loading'
  const token = typeof route.query.token === 'string' ? route.query.token : ''
  if (!token) {
    state.value = 'invalid'
    message.value = 'O link está incompleto. Abra o e-mail e clique no botão de confirmação.'
    return
  }
  try {
    await api.verifyEmail(token)
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) {
      state.value = 'invalid'
      message.value =
        'Este link é inválido, já foi usado ou expirou. Se você já confirmou, é só entrar na sua conta; senão, peça um novo e-mail dentro do app.'
    } else {
      // Rede fora ou servidor indisponível: o link ainda pode valer, então dá para tentar de novo.
      state.value = 'unavailable'
      message.value =
        'Não conseguimos falar com o servidor agora. Seu link continua valendo. Tente de novo.'
    }
    return
  }
  auth.markEmailVerified()
  state.value = 'ok'
}

onMounted(confirm)
</script>

<template>
  <AuthPageCard
    v-if="state === 'loading'"
    icon="bi-arrow-repeat"
    title="Confirmando seu e-mail…"
    testid="verify-title"
    loading
    role="status"
  />

  <AuthPageCard
    v-else-if="state === 'ok'"
    icon="bi-patch-check-fill"
    title="E-mail confirmado!"
    testid="verify-title"
  >
    <p class="auth-text">Pronto: o tutor de IA e a comunidade estão liberados na sua conta.</p>
    <div class="auth-actions">
      <RouterLink
        :to="auth.isAuthenticated ? { name: 'dashboard' } : { name: 'home' }"
        class="primary-button"
      >
        {{ auth.isAuthenticated ? 'Ir para o meu painel' : 'Entrar no Apex Student' }}
      </RouterLink>
    </div>
  </AuthPageCard>

  <AuthPageCard
    v-else
    icon="bi-exclamation-triangle-fill"
    title="Não foi possível confirmar"
    tone="danger"
    testid="verify-title"
  >
    <p class="auth-text" role="alert">{{ message }}</p>
    <div class="auth-actions">
      <button v-if="state === 'unavailable'" type="button" class="primary-button" @click="confirm">
        Tentar de novo
      </button>
      <RouterLink to="/" class="secondary-button">Voltar ao início</RouterLink>
    </div>
    <p class="auth-help">
      Precisa de ajuda? Escreva para
      <a href="mailto:suporte@sistemasapex.com.br">suporte@sistemasapex.com.br</a>.
    </p>
  </AuthPageCard>
</template>
