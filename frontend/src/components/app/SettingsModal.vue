<script setup lang="ts">
// Layout baseado nos modais de ajustes do ApexFinance e do iggeps-core:
// altura fixa (só a área de conteúdo rola), sidebar tingida com as abas e o
// cartão do usuário no rodapé, seções em cards e ação de salvar no rodapé.
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useUiStore } from '@/stores/ui'
import { useOnboardingStore, goalIcon } from '@/stores/onboarding'
import PalettePicker from '@/components/app/PalettePicker.vue'
import BillingSettings from '@/components/app/billing/BillingSettings.vue'
import SecuritySettings from '@/components/app/SecuritySettings.vue'
import { useAuthStore } from '@/stores/auth'
import { useConsentStore } from '@/stores/consent'
import { useTheme, type ThemeMode } from '@/composables/useTheme'
import { useBackdropMotif } from '@/composables/useBackdropMotif'
import { getInitials } from '@/lib/avatar'
import ImagePickerButton from '@/components/app/ImagePickerButton.vue'
import { TEACHING_METHODS } from '@/lib/teachingMethods'
import HelpTip from '@/components/app/HelpTip.vue'
import { useSocialStore } from '@/stores/social'

type Tab = 'conta' | 'pagamentos' | 'personalizacao' | 'seguranca'
type Status = { type: 'success' | 'error'; message: string } | null

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'conta', label: 'Conta', icon: 'bi-person-circle' },
  { id: 'pagamentos', label: 'Plano e pagamentos', icon: 'bi-credit-card' },
  { id: 'personalizacao', label: 'Personalização', icon: 'bi-palette' },
  { id: 'seguranca', label: 'Segurança e privacidade', icon: 'bi-shield-lock' },
]

const THEME_OPTIONS: Array<{ id: ThemeMode; label: string; icon: string }> = [
  { id: 'light', label: 'Modo claro', icon: 'bi-sun' },
  { id: 'dark', label: 'Modo escuro', icon: 'bi-moon-stars' },
]

const inputClass =
  'w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-sm text-text shadow-sm outline-none transition placeholder:text-muted/60 focus:border-accent focus:ring-3 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-60'
const labelClass = 'text-xs font-bold text-muted'
const sectionTitleClass =
  "mb-4 flex items-center gap-2 border-b border-border pb-2 text-xs font-extrabold tracking-wider text-text uppercase before:h-3.5 before:w-1 before:rounded-full before:bg-pop before:content-['']"
// Cada seção das configurações com uma cor do tema ativo.
const TAB_TONES: Record<string, string> = {
  conta: 'bg-accent/12 text-accent',
  pagamentos: 'bg-accent-3/15 text-accent-3',
  personalizacao: 'bg-pop/20 text-pop-2',
  seguranca: 'bg-grow/15 text-grow',
}
const saveButtonClass =
  'inline-flex cursor-pointer items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-xs font-extrabold text-on-accent shadow-sm transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60'

const ui = useUiStore()
const onboarding = useOnboardingStore()
const auth = useAuthStore()
const consent = useConsentStore()

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR')
}

const termsAcceptanceLabel = computed(() =>
  auth.user?.termsAcceptedAt
    ? `Aceitos em ${formatDate(auth.user.termsAcceptedAt)} (versão ${auth.user.termsVersion})`
    : 'Aceite não registrado nesta conta',
)

const cookieChoiceLabel = computed(() => {
  if (consent.needsDecision) return 'Nenhuma escolha feita ainda'
  const choice = consent.choice === 'all' ? 'Todos aceitos' : 'Só essenciais'
  return consent.decidedAt ? `${choice} — desde ${formatDate(consent.decidedAt)}` : choice
})
const router = useRouter()
const social = useSocialStore()
const { mode, contrast, applyTheme, applyContrast } = useTheme()
const { enabled: motifEnabled, setBackdropMotif } = useBackdropMotif()

const activeTab = ref<Tab>('conta')
// Com o modal de assinatura aberto por cima, o Esc fecha só ele.
const billingDialogOpen = ref(false)

const displayName = computed(() => auth.user?.name || onboarding.answers.name || 'Estudante')
const initials = computed(() => getInitials(displayName.value))
const formattedBirthDate = computed(() => {
  const value = auth.user?.birthDate
  if (!value) return ''
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
})

// --- Conta ------------------------------------------------------------------
const name = ref('')
const usernameInput = ref('')
const discriminatorInput = ref('')
const accountStatus = ref<Status>(null)
const avatarError = ref('')

// Foto fica no perfil público (backend social), o mesmo que outras pessoas veem.
async function saveAvatar(url: string | null): Promise<void> {
  avatarError.value = ''
  const result = await social.saveMyProfile({ avatarUrl: url })
  if (!result.ok) avatarError.value = result.error
}

const savingAccount = ref(false)
async function saveAccount(): Promise<void> {
  accountStatus.value = null
  savingAccount.value = true
  const result = await auth.updateAccount({
    name: name.value,
    username: usernameInput.value,
    discriminator: discriminatorInput.value,
  })
  savingAccount.value = false
  if (!result.ok) {
    accountStatus.value = { type: 'error', message: result.error }
    return
  }
  onboarding.setField('name', auth.user!.name)
  usernameInput.value = auth.user!.username
  await social.loadMe()
  accountStatus.value = { type: 'success', message: 'Alterações salvas.' }
}

// --- Personalização ----------------------------------------------------------
function restartTour(): void {
  ui.closeSettings()
  ui.startTour()
}

// --- Segurança ------------------------------------------------------------
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const showCurrentPassword = ref(false)
const passwordStatus = ref<Status>(null)
const savingPassword = ref(false)

async function savePassword(): Promise<void> {
  passwordStatus.value = null
  savingPassword.value = true
  const result = await auth.changePassword(
    currentPassword.value,
    newPassword.value,
    confirmPassword.value,
  )
  savingPassword.value = false
  if (!result.ok) {
    passwordStatus.value = { type: 'error', message: result.error }
    return
  }
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  passwordStatus.value = { type: 'success', message: 'Senha alterada.' }
}

const deleteConfirmation = ref('')
const deleteError = ref('')
const deleting = ref(false)

async function deleteAccount(): Promise<void> {
  deleteError.value = ''
  deleting.value = true
  const result = await auth.deleteAccount(deleteConfirmation.value)
  deleting.value = false
  if (!result.ok) {
    deleteError.value = result.error
    return
  }
  onboarding.reset()
  ui.closeSettings()
  router.push('/')
}

// ---------------------------------------------------------------------------
function resetForms(): void {
  activeTab.value = ui.settingsTab ?? 'conta'
  name.value = displayName.value
  usernameInput.value = auth.user?.username ?? ''
  discriminatorInput.value = auth.user?.discriminator ?? ''
  accountStatus.value = null
  avatarError.value = ''
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  showCurrentPassword.value = false
  passwordStatus.value = null
  deleteConfirmation.value = ''
  deleteError.value = ''
}

function close(): void {
  ui.closeSettings()
}

function handleKeydown(event: KeyboardEvent): void {
  if (ui.settingsOpen && event.key === 'Escape' && !billingDialogOpen.value) close()
}

watch(
  () => ui.settingsOpen,
  (open) => {
    document.body.style.overflow = open ? 'hidden' : ''
    if (open) resetForms()
  },
  { immediate: true },
)

onMounted(() => window.addEventListener('keydown', handleKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  document.body.style.overflow = ''
})
</script>

<template>
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="ui.settingsOpen"
      class="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-black/50 p-2 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      @click.self="close"
    >
      <section
        class="relative my-auto flex h-[calc(100dvh-1rem)] min-h-0 w-full max-w-4xl overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl ring-1 ring-black/5 sm:h-[86dvh] sm:max-h-[54rem] max-[800px]:flex-col"
      >
        <button
          type="button"
          class="absolute top-3 right-3 z-10 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface/90 text-muted shadow-sm transition hover:bg-surface-2 hover:text-text"
          @click="close"
        >
          <i class="bi bi-x-lg" aria-hidden="true" />
          <span class="sr-only">Fechar</span>
        </button>

        <!-- Sidebar -->
        <aside
          class="flex w-60 shrink-0 flex-col border-r border-border bg-surface-2/60 max-[800px]:w-full max-[800px]:border-r-0 max-[800px]:border-b"
        >
          <div class="p-5 pb-3 max-[800px]:p-4 max-[800px]:pr-14">
            <h2
              id="settings-title"
              class="flex items-center gap-2 text-base font-extrabold text-text"
            >
              <i class="bi bi-gear-wide-connected text-pop-2" aria-hidden="true" />
              Ajustes
            </h2>
          </div>

          <nav
            class="flex-1 space-y-1 overflow-y-auto px-3 py-2 max-[800px]:flex max-[800px]:flex-none max-[800px]:gap-2 max-[800px]:space-y-0 max-[800px]:overflow-x-auto max-[800px]:pb-3"
            role="tablist"
            aria-label="Seções das configurações"
          >
            <button
              v-for="tab in TABS"
              :key="tab.id"
              type="button"
              role="tab"
              :aria-selected="activeTab === tab.id"
              class="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-bold whitespace-nowrap transition max-[800px]:w-auto"
              :class="
                activeTab === tab.id
                  ? 'bg-surface text-accent shadow-sm ring-1 ring-border'
                  : 'text-muted hover:bg-surface/70 hover:text-text'
              "
              @click="activeTab = tab.id"
            >
              <span
                :class="[
                  'grid h-7 w-7 flex-none place-items-center rounded-lg',
                  TAB_TONES[tab.id] ?? 'bg-accent-2/12 text-accent-2',
                ]"
                aria-hidden="true"
                ><i :class="['bi', tab.icon, 'text-sm']"
              /></span>
              {{ tab.label }}
            </button>
          </nav>

          <div class="mt-auto border-t border-border p-4 max-[800px]:hidden">
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-accent-3 text-xs font-extrabold text-on-accent"
              >
                <img
                  v-if="auth.user?.avatarUrl"
                  :src="auth.user.avatarUrl"
                  alt=""
                  class="h-full w-full object-cover"
                />
                <template v-else>{{ initials }}</template>
              </span>
              <div class="min-w-0">
                <p class="truncate text-sm font-extrabold text-text">{{ displayName }}</p>
                <p
                  class="truncate text-[length:calc(11px*var(--font-scale,1))] font-medium text-muted"
                >
                  {{
                    auth.user
                      ? `@${auth.user.username}#${auth.user.discriminator}`
                      : 'Conta de prévia'
                  }}
                </p>
              </div>
            </div>
          </div>
        </aside>

        <!-- Conteúdo (área de altura fixa: só aqui dentro rola) -->
        <div class="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6 lg:p-7">
          <Transition
            mode="out-in"
            enter-active-class="transition duration-200 ease-out"
            enter-from-class="translate-y-2 opacity-0"
            enter-to-class="translate-y-0 opacity-100"
            leave-active-class="transition duration-150 ease-in"
            leave-from-class="translate-y-0 opacity-100"
            leave-to-class="-translate-y-2 opacity-0"
          >
            <!-- ===== Conta ===== -->
            <section v-if="activeTab === 'conta'" key="conta" class="space-y-5">
              <div class="pr-10">
                <h3 class="text-lg font-extrabold text-text">Minha conta</h3>
                <p class="mt-1 text-xs text-muted">
                  Gerencie seus dados pessoais e sua identidade.
                </p>
              </div>

              <div
                v-if="!auth.isAuthenticated"
                class="rounded-xl border border-border bg-surface-2/50 p-5 text-sm text-muted"
              >
                Você ainda não criou uma conta.
                <RouterLink to="/comecar" class="font-bold text-accent no-underline" @click="close"
                  >Criar conta</RouterLink
                >
              </div>

              <form v-else class="max-w-3xl space-y-6" @submit.prevent="saveAccount">
                <div
                  class="rounded-xl border border-pop/35 bg-gradient-to-br from-pop/10 via-surface-2/50 to-grow/10 p-4"
                >
                  <div class="flex items-center gap-4 max-[800px]:flex-col max-[800px]:items-start">
                    <div class="relative">
                      <span
                        class="grid h-16 w-16 place-items-center overflow-hidden rounded-full border-2 border-surface bg-gradient-to-br from-accent to-accent-3 text-lg font-extrabold text-on-accent shadow-sm"
                      >
                        <img
                          v-if="auth.user?.avatarUrl"
                          :src="auth.user.avatarUrl"
                          alt="Foto de perfil"
                          class="h-full w-full object-cover"
                        />
                        <template v-else>{{ initials }}</template>
                      </span>
                      <!-- Mesmo seletor do perfil: recorte, redução e pré-checagem antes de enviar. -->
                      <ImagePickerButton
                        kind="avatar"
                        label="Alterar foto"
                        class="absolute -right-0.5 -bottom-0.5 cursor-pointer rounded-full bg-accent p-1.5 text-on-accent shadow-md transition hover:scale-105"
                        @picked="saveAvatar"
                      >
                        <i class="bi bi-camera text-xs" aria-hidden="true" />
                      </ImagePickerButton>
                    </div>
                    <div>
                      <h4 class="text-sm font-extrabold text-text">Foto de perfil</h4>
                      <p class="mt-1 max-w-xs text-xs text-muted">
                        Carregue uma imagem pra personalizar seu perfil. JPG, PNG, WebP ou GIF, até
                        5MB.
                      </p>
                      <p v-if="avatarError" class="mt-1 text-xs font-semibold text-danger">
                        {{ avatarError }}
                      </p>
                      <button
                        v-else-if="auth.user?.avatarUrl"
                        type="button"
                        class="mt-1.5 cursor-pointer text-xs font-bold text-muted hover:text-danger"
                        @click="saveAvatar(null)"
                      >
                        Remover foto
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 :class="sectionTitleClass">Informações básicas</h4>
                  <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <label class="space-y-1 md:col-span-2">
                      <span :class="labelClass">Nome completo</span>
                      <input v-model="name" type="text" autocomplete="name" :class="inputClass" />
                    </label>
                    <label class="space-y-1">
                      <span :class="labelClass">E-mail</span>
                      <input :value="auth.user?.email" type="email" disabled :class="inputClass" />
                    </label>
                    <label class="space-y-1">
                      <span :class="labelClass">Data de nascimento</span>
                      <input
                        :value="formattedBirthDate || 'Não informada'"
                        type="text"
                        disabled
                        :class="inputClass"
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <h4 :class="sectionTitleClass">
                    <i class="bi bi-at text-accent" aria-hidden="true" /> Identidade
                  </h4>
                  <p class="mb-3 text-xs text-muted">
                    Seu identificador único no Apex Student — base pras funcionalidades sociais
                    futuras.
                  </p>
                  <div class="flex items-end gap-2">
                    <label class="min-w-0 flex-1 space-y-1">
                      <span :class="labelClass">Usuário</span>
                      <input
                        v-model="usernameInput"
                        type="text"
                        autocomplete="username"
                        placeholder="usuario"
                        :class="inputClass"
                      />
                    </label>
                    <span class="pb-2.5 text-lg font-extrabold text-muted">#</span>
                    <label class="w-24 space-y-1">
                      <span :class="labelClass">ID</span>
                      <input
                        v-model="discriminatorInput"
                        type="text"
                        inputmode="numeric"
                        maxlength="4"
                        placeholder="0000"
                        :class="[inputClass, 'text-center tracking-widest']"
                      />
                    </label>
                  </div>
                </div>

                <div class="flex items-center justify-end gap-4 border-t border-border pt-4">
                  <span
                    v-if="accountStatus"
                    class="text-xs font-semibold"
                    :class="accountStatus.type === 'success' ? 'text-grow' : 'text-danger'"
                    >{{ accountStatus.message }}</span
                  >
                  <button type="submit" :class="saveButtonClass" :disabled="savingAccount">
                    {{ savingAccount ? 'Salvando…' : 'Salvar' }}
                    <i class="bi bi-cloud-arrow-up" aria-hidden="true" />
                  </button>
                </div>
              </form>
            </section>

            <!-- ===== Personalização ===== -->
            <section
              v-else-if="activeTab === 'personalizacao'"
              key="personalizacao"
              class="space-y-7"
            >
              <div class="pr-10">
                <h3 class="text-lg font-extrabold text-text">Personalização</h3>
                <p class="mt-1 text-xs text-muted">Aparência e jeito de estudar.</p>
              </div>

              <div>
                <h4 :class="sectionTitleClass">Tour do app</h4>
                <p class="mb-3 text-xs text-muted">Veja de novo o que cada barra do app faz.</p>
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-text hover:bg-surface-2"
                  data-testid="settings-restart-tour"
                  @click="restartTour"
                >
                  <i class="bi bi-compass" aria-hidden="true" /> Refazer o tour
                </button>
              </div>

              <div>
                <h4 :class="sectionTitleClass">Tema da interface</h4>
                <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    v-for="option in THEME_OPTIONS"
                    :key="option.id"
                    type="button"
                    class="block w-full cursor-pointer rounded-xl border p-3.5 text-left transition-all hover:-translate-y-0.5"
                    :class="[
                      option.id === 'light'
                        ? 'border-slate-200 bg-slate-50'
                        : 'border-slate-700 bg-slate-800',
                      mode === option.id
                        ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface'
                        : '',
                    ]"
                    @click="applyTheme(option.id)"
                  >
                    <div class="mb-2 flex items-start justify-between">
                      <div
                        class="rounded-lg p-2 shadow-sm"
                        :class="option.id === 'light' ? 'bg-white' : 'bg-slate-700'"
                      >
                        <i
                          class="bi text-xl"
                          :class="[
                            option.icon,
                            option.id === 'light' ? 'text-amber-500' : 'text-sky-300',
                          ]"
                          aria-hidden="true"
                        />
                      </div>
                      <span
                        class="h-3.5 w-3.5 rounded-full border transition-colors"
                        :class="
                          mode === option.id
                            ? 'border-accent bg-accent'
                            : option.id === 'light'
                              ? 'border-slate-300'
                              : 'border-slate-500'
                        "
                      />
                    </div>
                    <span
                      class="text-sm font-extrabold"
                      :class="option.id === 'light' ? 'text-slate-800' : 'text-slate-100'"
                      >{{ option.label }}</span
                    >
                  </button>
                </div>

                <label
                  class="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/40 px-4 py-3"
                >
                  <span class="min-w-0">
                    <span class="flex items-center gap-2 text-sm font-extrabold text-text">
                      <i class="bi bi-circle-half text-accent" aria-hidden="true" /> Alto contraste
                    </span>
                    <span class="mt-0.5 block text-xs text-muted"
                      >Fundo preto, amarelo bem forte e fontes 16% maiores.</span
                    >
                  </span>
                  <input
                    type="checkbox"
                    class="peer sr-only"
                    :checked="contrast"
                    data-testid="settings-contrast"
                    @change="applyContrast(($event.target as HTMLInputElement).checked)"
                  />
                  <span
                    class="relative h-6 w-11 flex-none rounded-full bg-border transition-colors peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
                    aria-hidden="true"
                  />
                </label>
              </div>

              <div>
                <h4 :class="sectionTitleClass">Fundo decorado</h4>
                <label
                  class="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-surface-2/40 p-3.5"
                >
                  <span class="min-w-0">
                    <span class="block text-sm font-extrabold text-text">Desenhos no fundo</span>
                    <span class="mt-0.5 block text-xs text-muted"
                      >Estrelinhas no tema azul, flores no vermelho e linhas no verde.</span
                    >
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    class="peer sr-only"
                    data-testid="backdrop-motif-toggle"
                    :checked="motifEnabled"
                    @change="setBackdropMotif(($event.target as HTMLInputElement).checked)"
                  />
                  <span
                    class="relative h-6 w-11 flex-none rounded-full bg-border transition-colors peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
                    aria-hidden="true"
                  />
                </label>
              </div>

              <div>
                <h4 :class="sectionTitleClass">Metodologias de estudo</h4>
                <p class="mb-3 text-xs text-muted">
                  As três já estão ativas em toda sessão de estudo — não precisa escolher.
                </p>
                <ul class="space-y-2.5" data-testid="settings-methods">
                  <li
                    v-for="method in TEACHING_METHODS"
                    :key="method.id"
                    class="flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5"
                    :data-testid="`settings-method-${method.id}`"
                  >
                    <span
                      class="grid h-9 w-9 flex-none place-items-center rounded-lg bg-accent/15 text-accent"
                    >
                      <i :class="['bi', method.icon]" aria-hidden="true" />
                    </span>
                    <span class="min-w-0 flex-1">
                      <span
                        class="flex flex-wrap items-center gap-2 text-sm font-extrabold text-text"
                      >
                        {{ method.label }}
                        <span
                          class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[length:calc(10px*var(--font-scale,1))] font-extrabold text-emerald-500 uppercase"
                          >ativa</span
                        >
                        <HelpTip
                          :label="`Saiba mais sobre ${method.label}`"
                          :testid="`settings-method-help-${method.id}`"
                        >
                          <span class="block font-extrabold">{{ method.label }}</span>
                          <span class="mt-1 block text-muted">{{ method.detail }}</span>
                        </HelpTip>
                      </span>
                      <span class="mt-0.5 block text-xs text-muted">{{ method.summary }}</span>
                    </span>
                  </li>
                </ul>
              </div>

              <div>
                <h4 :class="sectionTitleClass">Tema de cada objetivo</h4>
                <p class="mb-3 text-xs text-muted">
                  Cada objetivo pode ter a sua cor — e dá pra repetir o azul.
                </p>
                <ul v-if="onboarding.objectives.length" class="space-y-3">
                  <li
                    v-for="objective in onboarding.objectives"
                    :key="objective.id"
                    class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/40 px-4 py-3"
                  >
                    <span class="flex min-w-0 items-center gap-2 text-sm font-bold text-text">
                      <i :class="['bi text-accent', goalIcon(objective.goal)]" aria-hidden="true" />
                      <span class="truncate">{{ onboarding.objectiveLabel(objective) }}</span>
                    </span>
                    <PalettePicker
                      :model-value="objective.palette"
                      size="sm"
                      :label="`Tema de ${onboarding.objectiveLabel(objective)}`"
                      @update:model-value="onboarding.setObjectivePalette(objective.id, $event)"
                    />
                  </li>
                </ul>
                <p v-else class="text-xs text-muted">Configure um objetivo pra escolher o tema.</p>
              </div>
            </section>

            <!-- ===== Segurança e privacidade ===== -->
            <section v-else-if="activeTab === 'seguranca'" key="seguranca" class="space-y-6">
              <div class="pr-10">
                <h3 class="text-lg font-extrabold text-text">Segurança e privacidade</h3>
                <p class="mt-1 text-xs text-muted">
                  Privacidade, cookies, senha e exclusão de conta.
                </p>
              </div>

              <div class="max-w-3xl">
                <h4 :class="sectionTitleClass">
                  <i class="bi bi-file-earmark-lock text-accent" aria-hidden="true" /> Privacidade e
                  cookies
                </h4>
                <div class="divide-y divide-border rounded-xl border border-border bg-surface-2/50">
                  <div
                    v-if="auth.isAuthenticated"
                    class="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div class="min-w-0">
                      <p class="text-sm font-bold text-text">Termos e Política de Privacidade</p>
                      <p class="mt-0.5 text-xs text-muted">{{ termsAcceptanceLabel }}</p>
                    </div>
                    <div class="flex flex-none gap-2">
                      <button
                        type="button"
                        class="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text transition hover:bg-surface-2"
                        @click="ui.openLegal('terms')"
                      >
                        Termos
                      </button>
                      <button
                        type="button"
                        class="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text transition hover:bg-surface-2"
                        @click="ui.openLegal('privacy')"
                      >
                        Privacidade
                      </button>
                    </div>
                  </div>
                  <div class="flex items-center justify-between gap-3 px-4 py-3">
                    <div class="min-w-0">
                      <p class="text-sm font-bold text-text">Cookies</p>
                      <p class="mt-0.5 text-xs text-muted">{{ cookieChoiceLabel }}</p>
                    </div>
                    <button
                      type="button"
                      class="flex-none cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-bold text-text transition hover:bg-surface-2"
                      @click="consent.openPreferences()"
                    >
                      Alterar preferências
                    </button>
                  </div>
                </div>
              </div>

              <div
                v-if="!auth.isAuthenticated"
                class="rounded-xl border border-border bg-surface-2/50 p-5 text-sm text-muted"
              >
                Crie uma conta pra gerenciar senha e exclusão de conta.
              </div>

              <template v-else>
                <form class="max-w-3xl" @submit.prevent="savePassword">
                  <h4 :class="sectionTitleClass">
                    <i class="bi bi-key text-accent" aria-hidden="true" /> Alterar senha
                  </h4>
                  <p
                    v-if="!auth.hasPassword"
                    class="rounded-xl border border-border bg-surface-2/50 p-4 text-xs text-muted"
                  >
                    Sua conta entra pelo Google e não tem senha própria.
                  </p>
                  <template v-else>
                    <div
                      class="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface-2/50 p-4"
                    >
                      <label class="space-y-1">
                        <span :class="labelClass">Senha atual</span>
                        <span class="relative block">
                          <input
                            v-model="currentPassword"
                            :type="showCurrentPassword ? 'text' : 'password'"
                            autocomplete="current-password"
                            placeholder="••••••••"
                            :class="[inputClass, 'pr-11']"
                          />
                          <button
                            type="button"
                            class="absolute inset-y-0 right-0 flex cursor-pointer items-center pr-3.5 text-muted transition hover:text-accent"
                            :aria-label="showCurrentPassword ? 'Ocultar senha' : 'Mostrar senha'"
                            @click="showCurrentPassword = !showCurrentPassword"
                          >
                            <i
                              class="bi"
                              :class="showCurrentPassword ? 'bi-eye' : 'bi-eye-slash'"
                              aria-hidden="true"
                            />
                          </button>
                        </span>
                      </label>
                      <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <label class="space-y-1">
                          <span :class="labelClass">Nova senha</span>
                          <input
                            v-model="newPassword"
                            type="password"
                            autocomplete="new-password"
                            placeholder="Mínimo 8 caracteres"
                            :class="inputClass"
                          />
                        </label>
                        <label class="space-y-1">
                          <span :class="labelClass">Confirmar nova senha</span>
                          <input
                            v-model="confirmPassword"
                            type="password"
                            autocomplete="new-password"
                            placeholder="••••••••"
                            :class="inputClass"
                          />
                        </label>
                      </div>
                    </div>
                    <div class="mt-4 flex items-center justify-end gap-4">
                      <span
                        v-if="passwordStatus"
                        class="text-xs font-semibold"
                        :class="passwordStatus.type === 'success' ? 'text-grow' : 'text-danger'"
                        >{{ passwordStatus.message }}</span
                      >
                      <button type="submit" :class="saveButtonClass" :disabled="savingPassword">
                        Alterar senha
                        <i
                          class="bi"
                          :class="
                            savingPassword ? 'bi-arrow-clockwise animate-spin' : 'bi-check-lg'
                          "
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </template>
                </form>

                <SecuritySettings />

                <form
                  class="max-w-3xl rounded-xl border border-danger/40 bg-danger/5 p-4"
                  @submit.prevent="deleteAccount"
                >
                  <h4 class="flex items-center gap-2 text-base font-extrabold text-danger">
                    <i class="bi bi-exclamation-octagon" aria-hidden="true" /> Zona de exclusão de
                    conta
                  </h4>
                  <p class="mt-1 text-xs leading-5 text-danger/80">
                    Apaga na hora sua conta, seu plano de estudos, flashcards, conversas com o
                    tutor, publicações e mensagens, e libera seu e-mail e usuário. Essa ação não
                    pode ser desfeita.
                  </p>
                  <p
                    class="mt-1 text-xs leading-5 text-danger/80"
                    data-testid="delete-subscription-note"
                  >
                    Se você tem uma assinatura, ela é cancelada agora e o acesso acaba junto com a
                    conta, sem reembolso do período já pago. Se a assinatura não puder ser
                    cancelada, a conta não é excluída.
                  </p>

                  <div class="mt-4 rounded-xl border border-danger/30 bg-surface p-4">
                    <label class="block space-y-1">
                      <span :class="labelClass">{{
                        auth.hasPassword
                          ? 'Digite sua senha pra confirmar'
                          : 'Digite EXCLUIR pra confirmar'
                      }}</span>
                      <input
                        v-model="deleteConfirmation"
                        :type="auth.hasPassword ? 'password' : 'text'"
                        :autocomplete="auth.hasPassword ? 'current-password' : 'off'"
                        :placeholder="auth.hasPassword ? '••••••••' : 'EXCLUIR'"
                        class="w-full rounded-lg border border-danger/30 bg-bg px-3 py-2.5 text-sm text-text outline-none transition focus:border-danger focus:ring-3 focus:ring-danger/15"
                      />
                    </label>
                    <p v-if="deleteError" class="mt-1.5 text-xs font-bold text-danger">
                      {{ deleteError }}
                    </p>
                    <button
                      type="submit"
                      class="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-danger px-4 py-2.5 text-xs font-extrabold text-white transition hover:brightness-110 active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-50"
                      :disabled="!deleteConfirmation || deleting"
                    >
                      <i
                        class="bi"
                        :class="deleting ? 'bi-arrow-clockwise animate-spin' : 'bi-person-x'"
                        aria-hidden="true"
                      />
                      Excluir minha conta
                    </button>
                  </div>
                </form>
              </template>
            </section>

            <!-- ===== Plano e pagamentos ===== -->
            <section v-else-if="activeTab === 'pagamentos'" key="pagamentos" class="space-y-5">
              <div class="pr-10">
                <h3 class="text-lg font-extrabold text-text">Plano e pagamentos</h3>
                <p class="mt-1 text-xs text-muted">
                  Seu plano, a assinatura, as formas de pagamento e o histórico de cobranças.
                </p>
              </div>
              <div
                v-if="!auth.isAuthenticated"
                class="rounded-xl border border-border bg-surface-2/50 p-5 text-sm text-muted"
              >
                Crie uma conta para assinar um plano.
                <RouterLink to="/comecar" class="font-bold text-accent no-underline" @click="close"
                  >Criar conta</RouterLink
                >
              </div>
              <BillingSettings v-else v-model:dialog-open="billingDialogOpen" />
            </section>
          </Transition>
        </div>
      </section>
    </div>
  </Transition>
</template>
