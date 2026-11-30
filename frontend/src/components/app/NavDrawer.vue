<script setup lang="ts">
import { computed, watch, onBeforeUnmount } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import AppBrand from '@/components/brand/AppBrand.vue'
import { useOnboardingStore, goalIcon } from '@/stores/onboarding'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { useSocialStore } from '@/stores/social'
import { getInitials } from '@/lib/avatar'
import { APP_NAV } from '@/lib/appNav'

const open = defineModel<boolean>('open', { required: true })

const onboarding = useOnboardingStore()
const auth = useAuthStore()
const ui = useUiStore()
const social = useSocialStore()
const route = useRoute()

const fullName = computed(() => auth.user?.name || onboarding.answers.name || 'Estudante')
const handle = computed(() =>
  auth.user ? `@${auth.user.username}#${auth.user.discriminator}` : 'Conta de prévia',
)
const initials = computed(() => getInitials(fullName.value))
// Camada social: itens sem `to` ainda não têm tela ("em breve").
const SOCIAL_ITEMS: {
  label: string
  icon: string
  to?: string
  action?: () => void
  tour?: string
}[] = [
  { label: 'Feed', icon: 'bi-collection', to: '/feed' },
  { label: 'Amigos', icon: 'bi-people', action: () => openPeople(), tour: 'drawer-amigos' },
  { label: 'Grupos de estudo', icon: 'bi-person-workspace', to: '/grupos', tour: 'drawer-grupos' },
  { label: 'Comunidades', icon: 'bi-globe2', to: '/comunidades', tour: 'drawer-comunidades' },
  { label: 'Mensagens', icon: 'bi-chat-left-text', to: '/mensagens', tour: 'drawer-mensagens' },
  { label: 'Salvos', icon: 'bi-bookmark', to: '/salvos', tour: 'drawer-salvos' },
]

function isActive(id: string): boolean {
  return onboarding.currentObjective?.id === id
}

function switchObjective(id: string): void {
  onboarding.setActiveObjective(id)
  open.value = false
}

function newObjective(): void {
  open.value = false
  ui.openNewObjective()
}

function openPeople(): void {
  open.value = false
  social.openPeople()
}

function newPost(): void {
  open.value = false
  social.openComposer()
}

function openSettings(): void {
  open.value = false
  ui.openSettings()
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}

watch(open, (value) => {
  document.body.style.overflow = value ? 'hidden' : ''
  if (value) window.addEventListener('keydown', handleEscape)
  else window.removeEventListener('keydown', handleEscape)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleEscape)
  document.body.style.overflow = ''
})

// Ícones do menu em quadradinhos com as cores do tema ativo (azul, verde e vermelho
// têm paletas próprias): o destaque da paleta, o de progresso e o de destaque quente.
const DRAWER_TONES = [
  'bg-accent/12 text-accent',
  'bg-grow/15 text-grow',
  'bg-pop/20 text-pop-2',
  'bg-accent-2/12 text-accent-2',
]
</script>

<template>
  <Transition
    enter-active-class="transition-opacity duration-200"
    enter-from-class="opacity-0"
    leave-active-class="transition-opacity duration-200"
    leave-to-class="opacity-0"
  >
    <div
      v-if="open"
      class="fixed inset-0 z-[60] bg-black/50 backdrop-blur-[2px]"
      aria-hidden="true"
      @click="open = false"
    />
  </Transition>

  <Transition
    enter-active-class="transition-transform duration-300 ease-out"
    enter-from-class="-translate-x-full"
    leave-active-class="transition-transform duration-200 ease-in"
    leave-to-class="-translate-x-full"
  >
    <aside
      v-if="open"
      id="nav-drawer"
      data-tour="drawer"
      class="fixed inset-y-0 left-0 z-[61] flex w-[300px] max-w-[85vw] flex-col border-r border-border bg-surface shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-label="Menu de navegação"
    >
      <div class="flex items-center justify-between border-b border-border px-5 py-4">
        <RouterLink to="/" class="text-text no-underline" @click="open = false">
          <AppBrand compact />
        </RouterLink>
        <button
          type="button"
          class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
          aria-label="Fechar menu"
          @click="open = false"
        >
          <i class="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div class="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <nav class="space-y-1" aria-label="Navegação do painel">
          <RouterLink
            v-for="(item, index) in APP_NAV"
            :key="item.to"
            :to="item.to"
            class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm no-underline transition"
            :class="
              route.path.startsWith(item.to)
                ? 'bg-accent/10 font-bold text-accent'
                : 'font-semibold text-muted hover:bg-surface-2 hover:text-text'
            "
            @click="open = false"
          >
            <span :class="['grid h-7 w-7 place-items-center rounded-lg', DRAWER_TONES[index % 4]]"
              ><i :class="['bi', item.icon]" aria-hidden="true"
            /></span>
            {{ item.label }}
          </RouterLink>
        </nav>

        <div v-if="onboarding.objectives.length" data-tour="drawer-objectives">
          <p
            class="mb-2 px-3 text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-wider text-muted uppercase"
          >
            Objetivos
          </p>
          <ul class="space-y-1">
            <li v-for="(objective, index) in onboarding.objectives" :key="objective.id">
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition"
                :class="
                  isActive(objective.id)
                    ? 'bg-surface-2 text-text'
                    : 'text-muted hover:bg-surface-2 hover:text-text'
                "
                @click="switchObjective(objective.id)"
              >
                <i
                  :class="[
                    'bi',
                    goalIcon(objective.goal),
                    isActive(objective.id) ? 'text-accent' : '',
                  ]"
                />
                <span class="min-w-0 flex-1 truncate">{{
                  onboarding.objectiveLabel(objective)
                }}</span>
                <span
                  v-if="index === 0"
                  class="text-[length:calc(9px*var(--font-scale,1))] font-extrabold text-muted uppercase"
                  >principal</span
                >
                <i v-if="isActive(objective.id)" class="bi bi-check-lg text-accent" />
              </button>
            </li>
            <li>
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-accent"
                @click="newObjective"
              >
                <i class="bi bi-plus-lg" aria-hidden="true" /> Novo objetivo
              </button>
            </li>
          </ul>
        </div>

        <!-- Comunidade (rede social) -->
        <div>
          <p
            class="mb-2 px-3 text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-wider text-muted uppercase"
          >
            Comunidade
          </p>
          <button
            type="button"
            class="mb-2 flex w-full cursor-pointer items-center gap-3 rounded-lg border border-dashed border-accent/40 bg-accent/6 px-3 py-2.5 text-left text-sm font-bold text-accent transition hover:bg-accent/12"
            data-tour="drawer-newpost"
            @click="newPost"
          >
            <i class="bi bi-plus-square" aria-hidden="true" /> Novo post
          </button>
          <ul class="space-y-1">
            <li v-for="(item, index) in SOCIAL_ITEMS" :key="item.label" :data-tour="item.tour">
              <RouterLink
                v-if="item.to"
                :to="item.to"
                class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm no-underline transition"
                :class="
                  route.path.startsWith(item.to)
                    ? 'bg-accent/10 font-bold text-accent'
                    : 'font-semibold text-muted hover:bg-surface-2 hover:text-text'
                "
                @click="open = false"
              >
                <span
                  :class="[
                    'grid h-7 w-7 place-items-center rounded-lg',
                    DRAWER_TONES[(index + 2) % 4],
                  ]"
                  ><i :class="['bi', item.icon]" aria-hidden="true"
                /></span>
                {{ item.label }}
              </RouterLink>
              <button
                v-else-if="item.action"
                type="button"
                class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-text"
                @click="item.action"
              >
                <span
                  :class="[
                    'grid h-7 w-7 place-items-center rounded-lg',
                    DRAWER_TONES[(index + 2) % 4],
                  ]"
                  ><i :class="['bi', item.icon]" aria-hidden="true"
                /></span>
                {{ item.label }}
              </button>
              <span
                v-else
                class="flex cursor-default items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-muted opacity-70"
                aria-disabled="true"
              >
                <span
                  :class="[
                    'grid h-7 w-7 place-items-center rounded-lg',
                    DRAWER_TONES[(index + 2) % 4],
                  ]"
                  ><i :class="['bi', item.icon]" aria-hidden="true"
                /></span>
                {{ item.label }}
                <em
                  class="ml-auto text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-wide uppercase not-italic"
                  >em breve</em
                >
              </span>
            </li>
          </ul>
        </div>
      </div>

      <button
        type="button"
        class="mx-3 mt-3 flex w-[calc(100%-1.5rem)] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-accent/50 px-3 py-2 text-left text-sm font-bold text-accent transition hover:bg-accent/10"
        data-testid="open-feedback"
        data-tour="drawer-feedback"
        @click="((open = false), ui.openFeedback())"
      >
        <i class="bi bi-chat-heart" aria-hidden="true" /> Enviar feedback do beta
      </button>

      <div
        class="m-3 flex items-center gap-2 rounded-xl border border-border bg-bg p-2"
        data-tour="drawer-account"
      >
        <RouterLink
          to="/perfil"
          class="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-inherit no-underline transition hover:bg-surface-2"
          @click="open = false"
        >
          <span
            class="grid h-9 w-9 flex-none place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-accent-3 text-xs font-extrabold text-on-accent"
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
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-bold text-text">{{ fullName }}</span>
            <span class="block truncate text-[length:calc(11px*var(--font-scale,1))] text-muted">{{
              handle
            }}</span>
          </span>
        </RouterLink>
        <button
          type="button"
          class="grid h-9 w-9 flex-none cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
          aria-label="Configurações"
          title="Configurações"
          @click="openSettings"
        >
          <i class="bi bi-gear" aria-hidden="true" />
        </button>
      </div>
    </aside>
  </Transition>
</template>
