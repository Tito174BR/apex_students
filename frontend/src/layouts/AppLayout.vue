<script setup lang="ts">
// Área autenticada: única parte do app que usa Tailwind (ver
// src/assets/tailwind.css) — as páginas públicas continuam no CSS próprio.
// NOTE: não usamos a lib JS do Flowbite aqui (o modelo dela, atributos
// data-* manipulando o DOM por fora, não convive bem com a reatividade do
// Vue) — drawers, popover e speed dial seguem o visual do Flowbite mas com
// interatividade 100% em Vue.
//
// Layout no estilo do GitHub: sem sidebar fixa. O header tem ☰ (abre o
// drawer de navegação à esquerda), logo e "nome / ambiente" como breadcrumb;
// a segunda linha tem as abas. O chat da IA é um drawer à direita, aberto
// pelo speed dial.
import { lazyComponent } from '@/lib/buildUpdate'
import '@/assets/tailwind.css'
import {
  ref,
  reactive,
  computed,
  watch,
  watchEffect,
  nextTick,
  onMounted,
  onBeforeUnmount,
} from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AppBrand from '@/components/brand/AppBrand.vue'
import NavDrawer from '@/components/app/NavDrawer.vue'
import AiSpeedDial from '@/components/app/AiSpeedDial.vue'
import GlobalSearch from '@/components/app/GlobalSearch.vue'
import ObjectiveModal from '@/components/app/ObjectiveModal.vue'
import AppToast from '@/components/app/AppToast.vue'
import EmailVerificationBanner from '@/components/app/EmailVerificationBanner.vue'
import TermsUpdateBanner from '@/components/legal/TermsUpdateBanner.vue'
import BetaWelcomeModal from '@/components/app/BetaWelcomeModal.vue'
import UpgradeModal from '@/components/app/billing/UpgradeModal.vue'
import ClosedBetaWelcome from '@/components/app/ClosedBetaWelcome.vue'
import ClosedBetaLocked from '@/components/app/ClosedBetaLocked.vue'
import AppTour from '@/components/app/AppTour.vue'
import PostModal from '@/components/app/social/PostModal.vue'
import MessagesInbox from '@/components/app/social/MessagesInbox.vue'
import { useObjectiveLabels } from '@/composables/useObjectiveLabels'
import { useOnboardingStore, goalIcon } from '@/stores/onboarding'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { useLearningStore } from '@/stores/learning'
import { useTutorStore } from '@/stores/tutor'
import { useSocialStore } from '@/stores/social'
import { useGroupsStore } from '@/stores/groups'
import { useMessagesStore } from '@/stores/messages'
import { useNotificationsStore } from '@/stores/notifications'
import { useTheme } from '@/composables/useTheme'
import { useBackdropMotif } from '@/composables/useBackdropMotif'
import { getInitials } from '@/lib/avatar'
import { APP_NAV } from '@/lib/appNav'
import { bindSocialRealtime } from '@/lib/socialRealtime'
import { useOrganizationStore } from '@/stores/organization'

// Modais e gavetas pesados (Configurações traz cobrança e passkey; o tutor, o chat) só baixam na
// primeira abertura e ficam montados depois. Os watchers de abertura deles usam `immediate`.
const SettingsModal = lazyComponent(() => import('@/components/app/SettingsModal.vue'))
const TutorChatDrawer = lazyComponent(() => import('@/components/app/TutorChatDrawer.vue'))
const PostComposerModal = lazyComponent(
  () => import('@/components/app/social/PostComposerModal.vue'),
)
const PeopleModal = lazyComponent(() => import('@/components/app/social/PeopleModal.vue'))
const NotificationsModal = lazyComponent(
  () => import('@/components/app/social/NotificationsModal.vue'),
)

const onboarding = useOnboardingStore()
const auth = useAuthStore()
const organizations = useOrganizationStore()
const ui = useUiStore()
const learning = useLearningStore()
const tutor = useTutorStore()
const route = useRoute()
const router = useRouter()
const { mode, contrast, applyTheme, toggleContrast, initTheme } = useTheme()
const { enabled: motifEnabled } = useBackdropMotif()

const navOpen = ref(false)
const userMenuOpen = ref(false)
const userMenuEnvOpen = ref(false)
const userMenuRef = ref<HTMLElement | null>(null)
const headerRef = ref<HTMLElement | null>(null)

// Altura real do header em --app-header-h: a sidebar fixa do painel usa pra
// grudar logo abaixo dele (a linha de abas muda de altura com a fonte/zoom).
const headerObserver = new ResizeObserver(([entry]) => {
  if (!entry) return
  document.documentElement.style.setProperty(
    '--app-header-h',
    `${Math.round(entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height)}px`,
  )
})

const fullName = computed(() => auth.user?.name || onboarding.answers.name || 'Estudante')
const firstName = computed(() => fullName.value.split(' ')[0] || 'Você')
const initials = computed(() => getInitials(fullName.value))

const hasMultipleGoals = computed(() => onboarding.objectives.length > 1)
// Cada objetivo tem o próprio tema ('sky' = identidade padrão, sem atributo).
const palette = computed(() => {
  const value = onboarding.currentObjective?.palette ?? 'sky'
  return value === 'sky' ? null : value
})

// Modais e painéis com <Teleport to="body"> ficam fora do shell; espelhar o
// tema no <body> faz eles herdarem as cores do objetivo. Sai ao deixar a área
// logada (as páginas públicas usam sempre a identidade padrão).
watch(
  palette,
  (value) => {
    // No <html> também: a barra de rolagem da página segue a paleta.
    for (const el of [document.body, document.documentElement]) {
      if (value) el.dataset.palette = value
      else delete el.dataset.palette
    }
  },
  { immediate: true },
)

function isActiveObjective(id: string): boolean {
  return onboarding.currentObjective?.id === id
}

const activeGoalLabel = computed(
  () => onboarding.objectiveLabel(onboarding.currentObjective) || 'Sem objetivo',
)

function switchObjective(id: string): void {
  onboarding.setActiveObjective(id)
  userMenuOpen.value = false
  userMenuEnvOpen.value = false
}

function toggleTheme(): void {
  applyTheme(mode.value === 'dark' ? 'light' : 'dark')
}

function openSettings(): void {
  userMenuOpen.value = false
  ui.openSettings()
}

function openProfile(): void {
  userMenuOpen.value = false
  router.push('/perfil')
}

function logout(): void {
  userMenuOpen.value = false
  auth.logout()
  router.push('/')
}

function handleOutsideClick(event: MouseEvent): void {
  if (userMenuRef.value && !userMenuRef.value.contains(event.target as Node)) {
    userMenuOpen.value = false
    userMenuEnvOpen.value = false
  }
}

// Restaura no setup (não no onMounted): o onMounted das views filhas roda
// antes do deste layout, e elas já precisam do plano/conta pra carregar
// catálogos num reload direto em /dashboard.
onboarding.restore()
auth.hydrate()
watch(
  () => auth.user?.id,
  async (id) => {
    if (!id) {
      organizations.reset()
      tutor.reset()
      return
    }
    // Escolher a organização já carrega as conversas do tutor dela.
    await organizations.load()
  },
  { immediate: true },
)
void learning.hydrate()
function retrySaves(): void {
  if (learning.saveFailed) void learning.saveNow()
  if (onboarding.saveError) void onboarding.saveNow()
}

// O plano de estudo vem da conta (backend); a cópia local só adianta a tela.
watch(
  () => auth.user?.id,
  (id) => {
    if (!id) return
    void learning.load()
    // Conta sem plano (pulou no cadastro ou entrou pelo Google): configura aqui, no app.
    void onboarding.syncWithAccount(id).then((hasPlan) => {
      if (!hasPlan && !onboarding.planError) ui.openNewObjective()
    })
  },
  { immediate: true },
)
// Rede social vem do backend (a rota só abre com sessão — ver router).
const social = useSocialStore()
void social.hydrate()
const groupsStore = useGroupsStore()
void groupsStore.hydrate()
const messages = useMessagesStore()
void messages.hydrate()
const notifications = useNotificationsStore()

const opened = reactive({
  settings: false,
  tutor: false,
  composer: false,
  people: false,
  notifications: false,
})
watchEffect(() => {
  if (ui.settingsOpen) opened.settings = true
  if (tutor.open) opened.tutor = true
  if (social.composerOpen) opened.composer = true
  if (social.peopleModal) opened.people = true
  if (notifications.open) opened.notifications = true
})
void notifications.hydrate()

const unsubscribeSocialRealtime = bindSocialRealtime({
  reloadConversations: () => void messages.load(),
  reloadNotifications: () => void notifications.load(),
  reloadGroups: () => void groupsStore.loadGroups(),
  receiveMessage: (conversationId, message) => messages.receiveMessage(conversationId, message),
  receiveRead: (conversationId, userId, at) => messages.receiveRead(conversationId, userId, at),
})
// Objetivos migrados de dados antigos chegam sem o nome do curso/concurso.
useObjectiveLabels()

const tabsNav = ref<HTMLElement | null>(null)

watch(
  () => route.fullPath,
  async () => {
    navOpen.value = false
    // No celular as abas rolam na horizontal: mantém a ativa visível.
    await nextTick()
    tabsNav.value
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  },
  { immediate: true },
)

onMounted(() => {
  // Tema e contraste guardados valem também ao abrir direto na área logada (F5).
  initTheme()
  window.addEventListener('click', handleOutsideClick)
  if (headerRef.value) headerObserver.observe(headerRef.value)
})
onBeforeUnmount(() => {
  unsubscribeSocialRealtime()
  delete document.body.dataset.palette
  delete document.documentElement.dataset.palette
  window.removeEventListener('click', handleOutsideClick)
  headerObserver.disconnect()
})
</script>

<template>
  <!-- Conta barrada pelo portão do closed beta: nenhuma tela do app monta (BR-BETA-006). -->
  <ClosedBetaLocked v-if="auth.closedBetaLocked" />
  <div
    v-else
    class="app-backdrop min-h-screen"
    :data-palette="palette"
    :data-motif="motifEnabled ? 'on' : undefined"
  >
    <a class="skip-link" href="#conteudo-principal">Pular para o conteúdo</a>

    <header
      v-show="!ui.immersive"
      ref="headerRef"
      class="sticky top-0 z-40 border-b border-border bg-surface/95"
    >
      <!-- Linha de cima (marca, ambiente, tema, conta) num tom próprio pra
           separar da linha de baixo, que é só navegação entre páginas. -->
      <!-- Três colunas: marca/ambiente | busca centralizada | tema/conta. -->
      <div
        data-tour="header-top"
        class="grid h-14 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-border bg-header-top px-4 sm:px-6"
      >
        <div class="flex min-w-0 items-center gap-3">
          <button
            type="button"
            class="grid h-9 w-9 flex-none cursor-pointer place-items-center rounded-lg border border-border text-text transition hover:bg-surface-2"
            aria-label="Abrir menu"
            data-tour="menu-button"
            aria-controls="nav-drawer"
            :aria-expanded="navOpen"
            @click="navOpen = true"
          >
            <i class="bi bi-list text-lg" aria-hidden="true" />
          </button>

          <RouterLink
            to="/dashboard"
            class="flex flex-none items-center text-text no-underline"
            aria-label="Apex Student — início do painel"
          >
            <AppBrand compact :label="false" />
          </RouterLink>

          <!-- Breadcrumb tipo "dono / repositório" do GitHub: nome / ambiente. -->
          <nav aria-label="Você está em" class="flex min-w-0 items-center gap-1.5 text-sm">
            <span class="hidden font-semibold text-muted sm:inline">{{ firstName }}</span>
            <span class="hidden text-muted/60 sm:inline" aria-hidden="true">/</span>
            <span class="truncate font-extrabold text-text">{{ activeGoalLabel }}</span>
          </nav>
          <label
            v-if="organizations.items.length"
            class="hidden items-center gap-1 text-xs text-muted lg:flex"
          >
            <span class="sr-only">Organização ativa</span>
            <select
              :value="organizations.activeId ?? ''"
              class="max-w-44 rounded-md border border-border bg-surface px-2 py-1 text-text"
              @change="organizations.select(($event.target as HTMLSelectElement).value)"
            >
              <option
                v-for="organization in organizations.items"
                :key="organization.id"
                :value="organization.id"
              >
                {{ organization.name }} · {{ organization.role }}
              </option>
            </select>
          </label>
        </div>

        <!-- O componente tem dois gatilhos (desktop/celular): embrulha pra ser
             uma coluna só do grid. -->
        <div class="flex justify-center">
          <GlobalSearch />
        </div>

        <div class="flex min-w-0 items-center justify-end gap-2">
          <button
            type="button"
            class="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border text-muted transition hover:bg-surface-2 hover:text-accent"
            :class="contrast ? 'border-accent text-accent' : 'border-border'"
            :aria-pressed="contrast"
            :aria-label="contrast ? 'Desativar alto contraste' : 'Ativar alto contraste'"
            :title="contrast ? 'Alto contraste: ligado' : 'Alto contraste'"
            data-testid="contrast-toggle"
            @click="toggleContrast"
          >
            <i class="bi bi-circle-half" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-border text-muted transition hover:bg-surface-2 hover:text-accent"
            :aria-label="mode === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'"
            @click="toggleTheme"
          >
            <i
              class="bi"
              :class="mode === 'dark' ? 'bi-sun' : 'bi-moon-stars'"
              aria-hidden="true"
            />
          </button>

          <!-- Mensagens e notificações (entre o tema e o perfil) -->
          <button
            type="button"
            class="relative grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-border text-muted transition hover:bg-surface-2 hover:text-accent"
            :class="{ 'border-accent/50 text-accent': messages.inboxOpen }"
            :aria-label="
              messages.unreadConversations
                ? `Mensagens novas: ${messages.unreadConversations} conversa(s)`
                : 'Mensagens novas'
            "
            :aria-expanded="messages.inboxOpen"
            aria-haspopup="dialog"
            @click.stop="messages.inboxOpen = !messages.inboxOpen"
          >
            <i class="bi bi-chat-left-text" aria-hidden="true" />
            <span
              v-if="messages.unreadConversations"
              class="absolute -top-1.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-pop px-1 text-[length:calc(10px*var(--font-scale,1))] font-extrabold text-on-pop ring-2 ring-header-top"
              aria-hidden="true"
              >{{ messages.unreadConversations }}</span
            >
          </button>
          <button
            type="button"
            class="relative grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-border text-muted transition hover:bg-surface-2 hover:text-accent"
            :class="{ 'border-accent/50 text-accent': notifications.open }"
            :aria-label="
              notifications.unreadCount
                ? `Notificações: ${notifications.unreadCount} não lida(s)`
                : 'Notificações'
            "
            :aria-expanded="notifications.open"
            aria-haspopup="dialog"
            @click.stop="notifications.open = !notifications.open"
          >
            <i
              :class="['bi', notifications.unreadCount ? 'bi-bell-fill' : 'bi-bell']"
              aria-hidden="true"
            />
            <span
              v-if="notifications.unreadCount"
              class="absolute -top-1.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-pop px-1 text-[length:calc(10px*var(--font-scale,1))] font-extrabold text-on-pop ring-2 ring-header-top"
              aria-hidden="true"
              >{{ notifications.unreadCount > 9 ? '9+' : notifications.unreadCount }}</span
            >
          </button>

          <div ref="userMenuRef" class="relative">
            <button
              type="button"
              class="relative grid h-9 w-9 cursor-pointer place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-accent-3 text-xs font-extrabold text-on-accent"
              :aria-expanded="userMenuOpen"
              aria-haspopup="true"
              aria-label="Menu da conta"
              @click="userMenuOpen = !userMenuOpen"
            >
              <img
                loading="lazy"
                decoding="async"
                v-if="auth.user?.avatarUrl"
                :src="auth.user.avatarUrl"
                alt=""
                class="h-full w-full object-cover"
              />
              <template v-else>{{ initials }}</template>
            </button>

            <Transition
              enter-active-class="transition duration-150 ease-out"
              enter-from-class="scale-95 opacity-0"
              enter-to-class="scale-100 opacity-100"
              leave-active-class="transition duration-100 ease-in"
              leave-from-class="scale-100 opacity-100"
              leave-to-class="scale-95 opacity-0"
            >
              <div
                v-if="userMenuOpen"
                class="absolute right-0 z-50 mt-3 w-60 origin-top-right divide-y divide-border rounded-xl border border-border bg-surface shadow-xl"
              >
                <span
                  class="absolute -top-[7px] right-3 h-3.5 w-3.5 rotate-45 border-t border-l border-border bg-surface"
                  aria-hidden="true"
                />
                <div class="px-4 py-3">
                  <p class="truncate text-sm font-bold text-text">{{ fullName }}</p>
                  <p class="truncate text-xs text-muted">
                    {{ auth.user?.email || 'Conta de prévia' }}
                  </p>
                </div>
                <ul class="py-1.5 text-sm">
                  <li>
                    <button
                      type="button"
                      class="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-text hover:bg-surface-2"
                      @click="openProfile"
                    >
                      <i class="bi bi-person-circle text-muted" /> Perfil
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      class="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-text hover:bg-surface-2"
                      @click="openSettings"
                    >
                      <i class="bi bi-gear text-muted" /> Configurações
                    </button>
                  </li>
                  <li
                    v-if="hasMultipleGoals"
                    @mouseenter="userMenuEnvOpen = true"
                    @mouseleave="userMenuEnvOpen = false"
                  >
                    <button
                      type="button"
                      class="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-text hover:bg-surface-2"
                      @click="userMenuEnvOpen = !userMenuEnvOpen"
                    >
                      <i class="bi bi-arrow-left-right text-muted" /> Mudar de ambiente
                      <i
                        class="bi bi-chevron-down ml-auto text-[length:calc(10px*var(--font-scale,1))] text-muted transition-transform"
                        :class="{ 'rotate-180': userMenuEnvOpen }"
                      />
                    </button>
                    <ul v-if="userMenuEnvOpen" class="bg-bg px-2 py-1.5">
                      <li v-for="objective in onboarding.objectives" :key="objective.id">
                        <button
                          type="button"
                          class="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[length:calc(13px*var(--font-scale,1))] font-semibold text-muted hover:bg-surface-2"
                          :class="isActiveObjective(objective.id) ? 'text-accent' : ''"
                          @click="switchObjective(objective.id)"
                        >
                          <i :class="['bi', goalIcon(objective.goal)]" />
                          <span class="min-w-0 flex-1 truncate">{{
                            onboarding.objectiveLabel(objective)
                          }}</span>
                          <i v-if="isActiveObjective(objective.id)" class="bi bi-check-lg" />
                        </button>
                      </li>
                    </ul>
                  </li>
                </ul>
                <div class="py-1.5">
                  <button
                    type="button"
                    class="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-sm font-semibold text-danger hover:bg-surface-2"
                    @click="logout"
                  >
                    <i class="bi bi-box-arrow-right" /> Sair
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </div>
      </div>

      <!-- Abas sublinhadas (UnderlineNav do GitHub). -->
      <nav
        ref="tabsNav"
        data-tour="header-tabs"
        class="flex gap-1 overflow-x-auto px-2 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden"
        aria-label="Seções do painel"
      >
        <RouterLink
          v-for="item in APP_NAV"
          :key="item.to"
          :to="item.to"
          :data-tour="`tab-${item.to.slice(1)}`"
          class="relative flex flex-none items-center gap-2 rounded-md px-3 py-2.5 text-sm font-semibold no-underline hover:bg-surface-2"
          :class="
            route.path.startsWith(item.to)
              ? 'text-text after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent'
              : 'text-muted hover:text-text'
          "
        >
          <i :class="['bi text-muted', item.icon]" aria-hidden="true" /> {{ item.label }}
        </RouterLink>
      </nav>
    </header>

    <!-- Falha ao gravar o que a pessoa acabou de fazer: avisa sem travar a tela. -->
    <div
      v-if="learning.saveFailed || onboarding.saveError"
      role="status"
      class="flex items-center justify-center gap-2 border-b border-border bg-surface-2 px-4 py-2 text-center text-xs text-text"
    >
      <i class="bi bi-cloud-slash text-accent" aria-hidden="true" />
      Não foi possível salvar suas últimas alterações. Vamos tentar de novo na próxima mudança.
      <button
        type="button"
        class="cursor-pointer font-bold text-accent underline-offset-2 hover:underline"
        @click="retrySaves"
      >
        Tentar agora
      </button>
    </div>

    <template v-if="!ui.immersive">
      <EmailVerificationBanner />
      <TermsUpdateBanner />
    </template>

    <main
      id="conteudo-principal"
      :class="
        route.meta.wide ? 'w-full' : 'mx-auto w-full max-w-[1280px] px-4 pt-6 pb-28 sm:px-8 sm:pt-8'
      "
      tabindex="-1"
    >
      <!-- Sem :key: só anima quando a página muda; trocar só o parâmetro
           (ex.: outra conversa em /mensagens/:id) não remonta a tela. -->
      <RouterView v-slot="{ Component }">
        <Transition name="app-page">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>

    <NavDrawer :open="navOpen || ui.tourDrawer" @update:open="navOpen = $event" />
    <TutorChatDrawer v-if="opened.tutor" />
    <!-- Na página de estudo o "Tirar dúvida" de cada etapa abre o chat, e o
         botão flutuante cobriria o rodapé fixo da etapa. -->
    <AiSpeedDial v-if="route.name !== 'learn' && route.name !== 'messages'" />
    <SettingsModal v-if="opened.settings" />
    <ObjectiveModal />
    <PostModal />
    <PostComposerModal v-if="opened.composer" />
    <PeopleModal v-if="opened.people" />
    <NotificationsModal v-if="opened.notifications" />
    <MessagesInbox />
    <BetaWelcomeModal />
    <ClosedBetaWelcome />
    <AppTour />
    <UpgradeModal />
    <AppToast />
  </div>
</template>
