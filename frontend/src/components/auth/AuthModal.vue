<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppBrand from '@/components/brand/AppBrand.vue'
import SpotArt from '@/components/public/art/SpotArt.vue'
import HCaptchaWidget from '@/components/widgets/HCaptchaWidget.vue'
import GoogleSignInButton from '@/components/widgets/GoogleSignInButton.vue'
import { useAuthStore } from '@/stores/auth'
import { useOnboardingStore } from '@/stores/onboarding'
import { useConsentStore } from '@/stores/consent'
import { captchaRequired } from '@/lib/env'
import type { MfaMethod } from '@/lib/api'

const auth = useAuthStore()
const onboarding = useOnboardingStore()
const consent = useConsentStore()
const router = useRouter()
const route = useRoute()

const googleConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID)
const hcaptchaWidget = ref<InstanceType<typeof HCaptchaWidget> | null>(null)

const modalPanel = ref<HTMLElement | null>(null)
const showLoginPassword = ref(false)
const loginForm = ref({ email: '', password: '' })
const captchaToken = ref('')
const captchaError = ref('')
const googleError = ref('')
const isGoogleSubmitting = ref(false)

function resetForm(): void {
  loginForm.value = { email: '', password: '' }
  showLoginPassword.value = false
  captchaToken.value = ''
  captchaError.value = ''
  googleError.value = ''
}

async function submitLogin(): Promise<void> {
  captchaError.value = ''
  if (captchaRequired && !captchaToken.value) {
    captchaError.value = 'Confirme que você não é um robô.'
    return
  }
  const ok = await auth.login({ ...loginForm.value, captchaToken: captchaToken.value || undefined })
  if (ok) {
    goHome()
    return
  }
  hcaptchaWidget.value?.reset()
  captchaToken.value = ''
}

// Volta para a página que pediu login (?redirect=, só caminho interno) ou para o painel.
function goHome(): void {
  const target = route.query.redirect
  const internal = typeof target === 'string' && target.startsWith('/') && !target.startsWith('//')
  void router.push(internal ? target : '/dashboard')
}

async function handleGoogleCredential(credential: string): Promise<void> {
  googleError.value = ''
  isGoogleSubmitting.value = true
  try {
    const outcome = await auth.loginWithGoogle(credential)
    if (outcome === 'logged-in') goHome()
    if (outcome === 'needs-onboarding') {
      const profile = auth.pendingGoogleProfile
      if (profile) onboarding.applyGooglePrefill(profile)
      auth.close()
      router.push('/comecar')
    }
  } catch {
    googleError.value = 'Não foi possível entrar com o Google agora. Tente novamente.'
  } finally {
    isGoogleSubmitting.value = false
  }
}

const MFA_LABELS: Record<MfaMethod, string> = {
  passkey: 'Passkey deste aparelho',
  totp: 'App autenticador',
  email: 'Código por e-mail',
  recovery: 'Código de recuperação',
}
const mfaMethod = ref<MfaMethod>('totp')
const mfaCode = ref('')
const mfaEmailSent = ref(false)

watch(
  () => auth.pendingMfa,
  (challenge) => {
    if (!challenge) return
    const order: MfaMethod[] = ['passkey', 'totp', 'email', 'recovery']
    mfaMethod.value = order.find((method) => challenge.methods.includes(method)) ?? 'totp'
    mfaCode.value = ''
    mfaEmailSent.value = false
  },
)

function chooseMfa(method: MfaMethod): void {
  mfaMethod.value = method
  mfaCode.value = ''
  auth.mfaError = ''
}

async function submitMfa(): Promise<void> {
  if (await auth.verifyMfa(mfaMethod.value, mfaCode.value)) goHome()
}

async function sendMfaEmail(): Promise<void> {
  mfaEmailSent.value = await auth.sendMfaEmail()
}

function goToOnboarding(): void {
  auth.close()
  router.push('/comecar')
}

function handleKeydown(event: KeyboardEvent): void {
  if (!auth.isModalOpen) return

  if (event.key === 'Escape') {
    auth.close()
    return
  }

  if (event.key !== 'Tab' || !modalPanel.value) return
  const focusable = modalPanel.value.querySelectorAll<HTMLElement>(
    'a[href], button:not(:disabled), input, [tabindex]:not([tabindex="-1"])',
  )
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (!first || !last) return
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(
  () => auth.isModalOpen,
  async (open) => {
    document.body.style.overflow = open ? 'hidden' : ''
    if (open) {
      resetForm()
      await nextTick()
      modalPanel.value?.querySelector<HTMLInputElement>('input')?.focus()
    }
  },
)

onMounted(() => window.addEventListener('keydown', handleKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  document.body.style.overflow = ''
})
</script>

<template>
  <Transition name="modal-fade">
    <div
      v-if="auth.isModalOpen"
      class="modal-backdrop"
      role="presentation"
      @mousedown.self="auth.close()"
    >
      <section
        ref="modalPanel"
        class="auth-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-title"
      >
        <button class="modal-close" type="button" aria-label="Fechar" @click="auth.close()">
          <i class="bi bi-x-lg" />
        </button>

        <aside class="auth-aside" aria-hidden="true">
          <div class="modal-brand">
            <AppBrand compact />
          </div>
          <div>
            <SpotArt class="auth-art" variant="tools" />
            <h3>Uma IA que aprende com o seu jeito de estudar.</h3>
            <p>Respostas, planos e revisões que se ajustam a você a cada sessão.</p>
          </div>
          <ul>
            <li><i class="bi bi-chat-dots tone-blue" /> Tutor disponível a qualquer hora</li>
            <li><i class="bi bi-graph-up-arrow tone-sun" /> Progresso salvo automaticamente</li>
            <li><i class="bi bi-shield-lock tone-mint" /> Seus dados sob seu controle</li>
          </ul>
        </aside>

        <div class="auth-content">
          <div class="auth-mobile-brand">
            <AppBrand compact />
          </div>

          <form v-if="auth.pendingMfa" data-testid="mfa-step" @submit.prevent="submitMfa">
            <div class="auth-heading">
              <p>Segundo fator</p>
              <h2 id="login-title">Confirme que é você</h2>
              <span>Sua conta pede uma confirmação além da senha.</span>
            </div>

            <div class="mfa-methods" role="group" aria-label="Como confirmar">
              <button
                v-for="method in auth.pendingMfa.methods"
                :key="method"
                type="button"
                class="mfa-method"
                :aria-pressed="mfaMethod === method"
                @click="chooseMfa(method)"
              >
                {{ MFA_LABELS[method] }}
              </button>
            </div>

            <template v-if="mfaMethod === 'passkey'">
              <p class="google-status">Use a digital, o rosto ou o PIN deste aparelho.</p>
            </template>
            <template v-else>
              <button
                v-if="mfaMethod === 'email'"
                type="button"
                class="forgot-link"
                @click="sendMfaEmail"
              >
                {{ mfaEmailSent ? 'Enviar outro código' : 'Enviar código para o meu e-mail' }}
              </button>
              <label for="mfa-code">{{ MFA_LABELS[mfaMethod] }}</label>
              <div class="input-control">
                <i class="bi bi-shield-lock" aria-hidden="true" />
                <input
                  id="mfa-code"
                  v-model="mfaCode"
                  :inputmode="mfaMethod === 'recovery' ? 'text' : 'numeric'"
                  autocomplete="one-time-code"
                  required
                  :placeholder="mfaMethod === 'recovery' ? 'XXXXX-XXXXX' : '123456'"
                />
              </div>
            </template>
            <small v-if="auth.mfaError" class="field-error" role="alert"
              ><i class="bi bi-exclamation-circle" /> {{ auth.mfaError }}</small
            >

            <button class="primary-button form-submit" type="submit" :disabled="auth.isSubmitting">
              {{
                auth.isSubmitting
                  ? 'Confirmando...'
                  : mfaMethod === 'passkey'
                    ? 'Usar passkey'
                    : 'Confirmar'
              }}
            </button>
            <p class="form-switch">
              <button type="button" @click="auth.cancelMfa()">Voltar para a senha</button>
            </p>
          </form>

          <template v-else>
            <div class="auth-heading">
              <p>Bem-vindo de volta</p>
              <h2 id="login-title">Entre na sua conta</h2>
              <span>Continue de onde parou nos seus estudos.</span>
            </div>

            <form @submit.prevent="submitLogin">
              <label for="login-email">E-mail</label>
              <div class="input-control">
                <i class="bi bi-envelope" aria-hidden="true" />
                <input
                  id="login-email"
                  v-model="loginForm.email"
                  type="email"
                  autocomplete="email"
                  required
                  placeholder="voce@exemplo.com"
                />
              </div>

              <label for="login-password">Senha</label>
              <div class="input-control">
                <i class="bi bi-lock" aria-hidden="true" />
                <input
                  id="login-password"
                  v-model="loginForm.password"
                  :type="showLoginPassword ? 'text' : 'password'"
                  autocomplete="current-password"
                  required
                  placeholder="Digite sua senha"
                />
                <button
                  type="button"
                  :aria-label="showLoginPassword ? 'Ocultar senha' : 'Mostrar senha'"
                  @click="showLoginPassword = !showLoginPassword"
                >
                  <i class="bi" :class="showLoginPassword ? 'bi-eye-slash' : 'bi-eye'" />
                </button>
              </div>
              <small v-if="auth.loginError" class="field-error"
                ><i class="bi bi-exclamation-circle" /> {{ auth.loginError }}</small
              >
              <RouterLink
                to="/esqueci-senha"
                class="forgot-link"
                data-testid="forgot-password-link"
                @click="auth.close()"
                >Esqueci minha senha</RouterLink
              >

              <HCaptchaWidget
                ref="hcaptchaWidget"
                @verified="captchaToken = $event"
                @expired="captchaToken = ''"
              />
              <small v-if="captchaError" class="field-error"
                ><i class="bi bi-exclamation-circle" /> {{ captchaError }}</small
              >

              <button
                class="primary-button form-submit"
                type="submit"
                :disabled="auth.isSubmitting"
              >
                {{ auth.isSubmitting ? 'Entrando...' : 'Entrar na minha conta' }}
                <i v-if="!auth.isSubmitting" class="bi bi-arrow-right" />
              </button>
            </form>

            <template v-if="googleConfigured">
              <div class="auth-divider"><span>ou</span></div>
              <!-- O script do Google usa cookies de terceiros: só carrega com
                 consentimento ("Aceitar todos" no banner de cookies). -->
              <template v-if="consent.allowsThirdParty">
                <div class="google-icon-row">
                  <GoogleSignInButton @credential="handleGoogleCredential" />
                </div>
                <small v-if="googleError" class="field-error google-error"
                  ><i class="bi bi-exclamation-circle" /> {{ googleError }}</small
                >
                <p v-if="isGoogleSubmitting" class="google-status">
                  Verificando sua conta Google...
                </p>
              </template>
              <p v-else class="google-consent-note">
                <i class="bi bi-google" aria-hidden="true" />
                Entrar com Google usa cookies do Google.
                <button type="button" @click="consent.openPreferences()">Ajustar cookies</button>
              </p>
            </template>

            <p class="form-switch">
              Ainda não tem uma conta?
              <button type="button" @click="goToOnboarding">Criar conta</button>
            </p>
          </template>
        </div>
      </section>
    </div>
  </Transition>
</template>

<style scoped>
.mfa-methods {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 16px 0;
}

.mfa-method {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.mfa-method[aria-pressed='true'] {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, transparent);
}

.auth-modal {
  position: relative;
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  width: min(920px, 100%);
  max-height: calc(100vh - 40px);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--accent) 55%, var(--border));
  border-radius: 22px;
  background: var(--surface);
  box-shadow: 0 30px 100px rgba(0, 0, 0, 0.5);
}

.modal-brand {
  font-size: calc(15px * var(--font-scale, 1));
}

.auth-aside {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 520px;
  padding: 34px;
  /* Painel sempre escuro, nos dois temas, com luzes quentes passando devagar. */
  background: linear-gradient(160deg, #0a1128 0%, #12235a 62%, #1d3b8f 100%);
  color: #eef2fb;
  overflow: hidden;
  isolation: isolate;
  /* Fundo da ilustração em azul: amarelo translúcido sobre o painel escuro vira marrom. */
  --art-blob: #38bdf8;
  --art-blob-opacity: 0.18;
}

.auth-aside::before,
.auth-aside::after {
  content: '';
  position: absolute;
  z-index: -1;
  width: 260px;
  height: 260px;
  border-radius: 50%;
  filter: blur(40px);
  animation: aside-drift 14s ease-in-out infinite alternate;
}

.auth-aside::before {
  top: -60px;
  right: -80px;
  background: rgba(56, 189, 248, 0.3);
}

.auth-aside::after {
  bottom: -90px;
  left: -70px;
  background: rgba(255, 122, 26, 0.2);
  animation-delay: -7s;
}

@keyframes aside-drift {
  to {
    transform: translate3d(30px, 24px, 0) scale(1.12);
  }
}

.auth-art {
  display: block;
  width: 190px;
  margin: 0 0 18px -10px;
}

.auth-aside > div:nth-child(2) {
  position: relative;
  z-index: 1;
}

.auth-aside h3 {
  max-width: 240px;
  color: #ffffff;
  font-family: Manrope, Inter, sans-serif;
  font-size: calc(31px * var(--font-scale, 1));
  line-height: 1.08;
  letter-spacing: -0.045em;
}

.auth-aside p {
  max-width: 235px;
  margin-top: 17px;
  color: #b8c4de;
  font-size: calc(13px * var(--font-scale, 1));
  line-height: 1.65;
}

.auth-aside ul {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 11px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: #c9d3e8;
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 650;
}

.auth-aside li {
  display: flex;
  align-items: center;
  gap: 9px;
}

.auth-aside li i {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  font-size: calc(14px * var(--font-scale, 1));
}

.tone-blue {
  background: #2563eb;
  color: #ffffff;
}

.tone-sun {
  background: #f59e0b;
  color: #0a1128;
}

.tone-mint {
  background: #059669;
  color: #ffffff;
}

.auth-content {
  position: relative;
  min-width: 0;
  padding: 42px 46px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.auth-mobile-brand {
  display: none;
}

.auth-heading > p {
  color: var(--accent);
  font-size: calc(10px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.auth-content::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: linear-gradient(90deg, #2563eb, #f59e0b, #ff7a1a);
}

.auth-heading h2 {
  font-family: Manrope, Inter, sans-serif;
  margin-top: 8px;
  font-size: calc(32px * var(--font-scale, 1));
  letter-spacing: -0.045em;
}

.auth-heading > span {
  display: block;
  margin-top: 8px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
}

.google-icon-row {
  display: flex;
  justify-content: center;
  margin-top: 4px;
}

.google-error {
  justify-content: center;
}

.google-consent-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  text-align: center;
}

.google-consent-note button {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
  cursor: pointer;
}

.google-consent-note button:hover {
  text-decoration: underline;
}

.google-status {
  margin-top: 10px;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  text-align: center;
}

.auth-divider {
  position: relative;
  display: flex;
  justify-content: center;
  margin: 22px 0 18px;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 650;
}

.auth-divider::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  height: 1px;
  background: var(--border);
}

.auth-divider span {
  position: relative;
  z-index: 1;
  padding: 0 12px;
  background: var(--surface);
}

form {
  margin-top: 26px;
}

form label {
  display: block;
  margin: 13px 0 7px;
  color: var(--text);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 800;
}

form label:first-of-type {
  margin-top: 0;
}

.input-control {
  position: relative;
  display: flex;
  align-items: center;
}

.input-control > i {
  position: absolute;
  left: 14px;
  z-index: 1;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
  pointer-events: none;
}

.input-control input {
  width: 100%;
  height: 46px;
  padding: 0 42px;
  border: 1px solid var(--border);
  border-radius: 9px;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: calc(13px * var(--font-scale, 1));
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.input-control input:focus {
  border-color: var(--accent-2);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-2) 13%, transparent);
}

.input-control > button {
  position: absolute;
  right: 5px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.input-control > button:hover {
  color: var(--accent);
  background: var(--surface-2);
}

.forgot-link {
  display: inline-block;
  margin-top: 8px;
  color: var(--accent);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
  text-decoration: none;
}

.forgot-link:hover {
  text-decoration: underline;
}

.field-error {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  color: var(--danger);
  font-size: calc(10px * var(--font-scale, 1));
}

.form-submit {
  width: 100%;
  min-height: 46px;
  margin-top: 22px;
}

.form-switch {
  margin-top: 14px;
  text-align: center;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
}

.form-switch button {
  border: 0;
  background: transparent;
  color: var(--accent);
  font-weight: 750;
  font-size: inherit;
  cursor: pointer;
}

@media (prefers-reduced-motion: reduce) {
  .auth-aside::before,
  .auth-aside::after {
    animation: none;
  }
}

@media (max-width: 760px) {
  .modal-backdrop {
    align-items: end;
    padding: 10px;
  }

  .auth-modal {
    display: block;
    width: 100%;
    max-height: calc(100dvh - 20px);
    border-radius: 20px;
  }

  .auth-aside {
    display: none;
  }

  .auth-content {
    padding: 30px 22px 26px;
  }

  .auth-mobile-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 28px;
    font-size: calc(14px * var(--font-scale, 1));
    font-weight: 850;
  }
}
</style>
