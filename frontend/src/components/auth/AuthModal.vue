<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import AppBrand from '@/components/brand/AppBrand.vue'
import HCaptchaWidget from '@/components/widgets/HCaptchaWidget.vue'
import GoogleSignInButton from '@/components/widgets/GoogleSignInButton.vue'
import { useAuthStore } from '@/stores/auth'
import { useOnboardingStore } from '@/stores/onboarding'
import { api } from '@/lib/api'

const auth = useAuthStore()
const onboarding = useOnboardingStore()
const router = useRouter()

const captchaRequired = Boolean(import.meta.env.VITE_HCAPTCHA_SITE_KEY)
const googleEnabled = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID)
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
  const ok = await auth.login({ ...loginForm.value, captchaToken: captchaToken.value })
  if (!ok) {
    hcaptchaWidget.value?.reset()
    captchaToken.value = ''
  }
}

async function handleGoogleCredential(credential: string): Promise<void> {
  googleError.value = ''
  isGoogleSubmitting.value = true
  try {
    const profile = await api.loginWithGoogle(credential)
    if (profile.needsOnboarding) {
      onboarding.applyGooglePrefill(profile.user)
      auth.close()
      router.push('/comecar')
    } else {
      auth.setAuthenticatedUser(profile.user)
    }
  } catch {
    googleError.value = 'Não foi possível entrar com o Google agora. Tente novamente.'
  } finally {
    isGoogleSubmitting.value = false
  }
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
            <span class="auth-orbit"><i class="bi bi-mortarboard" /></span>
            <h3>Uma IA que aprende com o seu jeito de estudar.</h3>
            <p>Respostas, planos e revisões que se ajustam a você a cada sessão.</p>
          </div>
          <ul>
            <li><i class="bi bi-check2" /> Tutor disponível a qualquer hora</li>
            <li><i class="bi bi-check2" /> Progresso salvo automaticamente</li>
            <li><i class="bi bi-check2" /> Seus dados sob seu controle</li>
          </ul>
        </aside>

        <div class="auth-content">
          <div class="auth-mobile-brand">
            <AppBrand compact />
          </div>

          <div class="auth-heading">
            <p>Bem-vindo de volta</p>
            <h2 id="login-title">Entre na sua conta</h2>
            <span>Continue de onde parou nos seus estudos.</span>
          </div>

          <template v-if="googleEnabled">
            <GoogleSignInButton @credential="handleGoogleCredential" />
            <small v-if="googleError" class="field-error"
              ><i class="bi bi-exclamation-circle" /> {{ googleError }}</small
            >
            <p v-if="isGoogleSubmitting" class="google-status">Verificando sua conta Google...</p>
            <div class="auth-divider"><span>ou entre com e-mail</span></div>
          </template>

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

            <HCaptchaWidget
              ref="hcaptchaWidget"
              @verified="captchaToken = $event"
              @expired="captchaToken = ''"
            />
            <small v-if="captchaError" class="field-error"
              ><i class="bi bi-exclamation-circle" /> {{ captchaError }}</small
            >

            <button class="primary-button form-submit" type="submit" :disabled="auth.isSubmitting">
              {{ auth.isSubmitting ? 'Entrando...' : 'Entrar na minha conta' }}
              <i v-if="!auth.isSubmitting" class="bi bi-arrow-right" />
            </button>
            <p class="form-switch">
              Ainda não tem uma conta?
              <button type="button" @click="goToOnboarding">Criar conta</button>
            </p>
          </form>
        </div>
      </section>
    </div>
  </Transition>
</template>

<style scoped>
.auth-modal {
  position: relative;
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  width: min(920px, 100%);
  max-height: calc(100vh - 40px);
  max-height: calc(100dvh - 40px);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--accent) 55%, var(--border));
  border-radius: 22px;
  background: var(--surface);
  box-shadow: 0 30px 100px rgba(0, 0, 0, 0.5);
}

.modal-brand {
  font-size: 15px;
}

.auth-aside {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 520px;
  padding: 34px;
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--accent) 15%, var(--surface-2)),
    var(--surface-2)
  );
  overflow: hidden;
}

.auth-aside::after {
  content: '';
  position: absolute;
  right: -130px;
  bottom: 70px;
  width: 280px;
  height: 280px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
  border-radius: 50%;
}

.auth-aside > div:nth-child(2) {
  position: relative;
  z-index: 1;
}

.auth-orbit {
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  margin-bottom: 32px;
  border: 1px solid var(--accent);
  border-radius: 50%;
  color: var(--accent);
  font-size: 25px;
  box-shadow: 0 0 0 18px color-mix(in srgb, var(--accent) 5%, transparent);
}

.auth-aside h3 {
  max-width: 240px;
  font-size: 31px;
  line-height: 1.08;
  letter-spacing: -0.045em;
}

.auth-aside p {
  max-width: 235px;
  margin-top: 17px;
  color: var(--muted);
  font-size: 13px;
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
  color: var(--muted);
  font-size: 11px;
  font-weight: 650;
}

.auth-aside li {
  display: flex;
  align-items: center;
  gap: 9px;
}

.auth-aside li i {
  color: var(--detail);
  font-size: 15px;
}

.auth-content {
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
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.auth-heading h2 {
  margin-top: 8px;
  font-size: 32px;
  letter-spacing: -0.045em;
}

.auth-heading > span {
  display: block;
  margin-top: 8px;
  color: var(--muted);
  font-size: 13px;
}

.google-status {
  margin-top: 10px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}

.auth-divider {
  position: relative;
  display: flex;
  justify-content: center;
  margin: 22px 0 4px;
  color: var(--muted);
  font-size: 11px;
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
  font-size: 11px;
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
  font-size: 14px;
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
  font-size: 13px;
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

.field-error {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  color: var(--danger);
  font-size: 10px;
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
  font-size: 11px;
}

.form-switch button {
  border: 0;
  background: transparent;
  color: var(--accent);
  font-weight: 750;
  font-size: inherit;
  cursor: pointer;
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
    font-size: 14px;
    font-weight: 850;
  }
}
</style>
