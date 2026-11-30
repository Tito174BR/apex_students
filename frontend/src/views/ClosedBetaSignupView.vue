<script setup lang="ts">
// Pré-cadastro de quem recebeu o convite do closed beta (BR-BETA-002). Token e e-mail chegam
// no fragmento (#convite=…&email=…), que o navegador não envia ao servidor nem grava em log.
// Quem decide se o convite vale é a API: confere o token com o e-mail no cadastro (BR-BETA-006).
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthPageCard from '@/components/auth/AuthPageCard.vue'
import HCaptchaWidget from '@/components/widgets/HCaptchaWidget.vue'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { captchaRequired } from '@/lib/env'

const auth = useAuthStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()

const name = ref('')
// route.hash já vem decodificado; URLSearchParams trocaria o "+" de ana+beta@ por espaço.
// O e-mail vem por último no link, então pode conter "&".
const invite = /^#convite=([\w-]+)&email=(.+)$/.exec(route.hash)
const inviteToken = invite?.[1] ?? ''
const email = ref(invite?.[2]?.trim() ?? '')
const birthDate = ref('')
const password = ref('')
const passwordConfirmation = ref('')
const showPassword = ref(false)
const acceptedTerms = ref(false)
const captchaToken = ref('')
const hcaptcha = ref<InstanceType<typeof HCaptchaWidget> | null>(null)
const error = ref('')
const today = new Date().toISOString().slice(0, 10)

onMounted(async () => {
  if (await auth.ensureSession()) void router.replace('/dashboard')
})

async function submit(): Promise<void> {
  error.value = ''
  if (captchaRequired && !captchaToken.value) {
    error.value = 'Confirme que você não é um robô.'
    return
  }
  const ok = await auth.register({
    name: name.value.trim(),
    email: email.value,
    password: password.value,
    passwordConfirmation: passwordConfirmation.value,
    birthDate: birthDate.value,
    acceptedTerms: acceptedTerms.value,
    captchaToken: captchaToken.value || undefined,
    closedBetaInviteToken: inviteToken,
  })
  if (!ok) {
    error.value = auth.registerError
    hcaptcha.value?.reset()
    captchaToken.value = ''
    return
  }
  ui.toast('Conta criada! Confirme o e-mail pelo link que enviamos para entrar no closed beta.')
  // Já está logado: vai direto para as boas-vindas do closed beta no dashboard (que oferece montar
  // o plano). Mandar para /comecar reabria o último passo do wizard e o passo avançava sem parar.
  void router.replace('/dashboard')
}
</script>

<template>
  <AuthPageCard icon="bi-stars" title="Pré-cadastro do closed beta" testid="beta-signup-title">
    <p class="auth-text">
      Você foi convidado para testar o Apex Student antes de todo mundo, com o plano Pro liberado
      enquanto o closed beta durar. A conta é criada com o e-mail que recebeu o convite.
    </p>
    <p v-if="!inviteToken" class="auth-error" role="alert" data-testid="beta-signup-invalid-link">
      <i class="bi bi-exclamation-circle" aria-hidden="true" /> Link de convite incompleto. Abra o
      link do e-mail de convite ou peça um novo à equipe.
    </p>
    <form v-else class="auth-form" novalidate @submit.prevent="submit">
      <label for="beta-name">Nome</label>
      <div class="auth-field">
        <input id="beta-name" v-model="name" type="text" autocomplete="name" required />
      </div>
      <label for="beta-email">E-mail do convite</label>
      <div class="auth-field">
        <input id="beta-email" v-model="email" type="email" autocomplete="email" readonly />
      </div>
      <label for="beta-birthdate">Data de nascimento</label>
      <div class="auth-field">
        <input
          id="beta-birthdate"
          v-model="birthDate"
          type="date"
          autocomplete="bday"
          :max="today"
          required
        />
      </div>
      <label for="beta-password">Senha</label>
      <div class="auth-field">
        <input
          id="beta-password"
          v-model="password"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="new-password"
          placeholder="Mínimo 8 caracteres"
          required
        />
        <button
          type="button"
          :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
          @click="showPassword = !showPassword"
        >
          <i class="bi" :class="showPassword ? 'bi-eye-slash' : 'bi-eye'" />
        </button>
      </div>
      <label for="beta-password-confirmation">Confirme a senha</label>
      <div class="auth-field">
        <input
          id="beta-password-confirmation"
          v-model="passwordConfirmation"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="new-password"
          required
        />
      </div>
      <div class="beta-terms">
        <input id="beta-terms" v-model="acceptedTerms" type="checkbox" />
        <span>
          <label for="beta-terms">Li e concordo com os</label>
          <button type="button" @click="ui.openLegal('terms')">Termos de Uso</button> e a
          <button type="button" @click="ui.openLegal('privacy')">
            Política de Privacidade e Cookies</button
          >.
        </span>
      </div>
      <HCaptchaWidget
        ref="hcaptcha"
        @verified="captchaToken = $event"
        @expired="captchaToken = ''"
      />
      <p v-if="error" class="auth-error" role="alert" data-testid="beta-signup-error">
        <i class="bi bi-exclamation-circle" aria-hidden="true" /> {{ error }}
      </p>
      <div class="auth-actions">
        <button type="submit" class="primary-button" :disabled="auth.isSubmitting">
          {{ auth.isSubmitting ? 'Criando conta…' : 'Criar minha conta' }}
        </button>
        <RouterLink to="/" class="secondary-button" @click="auth.openLogin()">
          Já tenho conta com este e-mail
        </RouterLink>
      </div>
    </form>
  </AuthPageCard>
</template>

<style scoped>
.beta-terms {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 16px;
  color: var(--text);
  font-size: calc(13px * var(--font-scale, 1));
  line-height: 1.5;
}

.beta-terms input {
  flex: none;
  width: 18px;
  height: 18px;
  margin-top: 2px;
  accent-color: var(--accent);
}

/* O label dos termos fica na linha do texto, sem o estilo de título do formulário. */
.auth-form .beta-terms label {
  display: inline;
  margin: 0;
  font-size: inherit;
  font-weight: inherit;
}

.beta-terms button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
</style>
