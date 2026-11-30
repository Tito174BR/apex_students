<script setup lang="ts">
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
// Amigos / seguidores / seguindo como modal: abre dos números do perfil (seu
// ou de outra pessoa), do menu ☰ e do "quem seguir". No seu: amigos (quem se
// segue mutuamente), seguindo, seguidores, pedidos e sugestões. No de outra
// pessoa: seguidores e seguindo (perfil fechado não mostra). Dados do backend.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import PersonRow from './PersonRow.vue'
import SocialAvatar from './SocialAvatar.vue'
import { useOnboardingStore } from '@/stores/onboarding'
import { ME_ID, useSocialStore, type PeopleList, type PeopleTab } from '@/stores/social'
import type { SocialPerson } from '@/types/social'
import RowSkeleton from '@/components/ui/RowSkeleton.vue'
import LoadError from '@/components/ui/LoadError.vue'

const social = useSocialStore()
const onboarding = useOnboardingStore()
const route = useRoute()
const search = ref('')
const dialog = ref<HTMLElement | null>(null)

const state = computed(() => social.peopleModal)
const isMine = computed(() => state.value?.ownerId === ME_ID)
// Seguidores/seguindo de outra pessoa vêm do backend ao abrir.
const connectionsFailed = computed(
  () => !!state.value && !isMine.value && !!social.failed[`connections:${state.value.ownerId}`],
)
const connectionsLoading = computed(
  () =>
    !!state.value &&
    !isMine.value &&
    tab.value !== 'pedidos' &&
    tab.value !== 'sugestoes' &&
    !social.ready[`connections:${state.value.ownerId}`],
)
const owner = computed(() =>
  state.value && !isMine.value ? social.personById(state.value.ownerId) : null,
)
const locked = computed(() => !!owner.value && !social.canSeeProfile(owner.value))

const myGoals = computed(() => onboarding.objectives.map((o) => o.goal as string))
const suggestions = computed(() => social.suggestions(myGoals.value))

function list(tab: PeopleTab): PeopleList {
  if (owner.value) {
    if (tab === 'seguidores') return social.followersListOf(owner.value.id)
    return social.followingListOf(owner.value.id)
  }
  const people =
    tab === 'amigos'
      ? social.friends
      : tab === 'seguindo'
        ? social.followingPeople
        : tab === 'seguidores'
          ? social.followerPeople
          : tab === 'pedidos'
            ? social.requestPeople
            : suggestions.value.map((s) => s.person)
  return { people, me: false }
}

const tabs = computed(() => {
  if (owner.value) {
    return (['seguidores', 'seguindo'] as const).map((id) => {
      const l = list(id)
      return {
        id,
        label: id === 'seguidores' ? 'Seguidores' : 'Seguindo',
        count: l.people.length + (l.me ? 1 : 0),
      }
    })
  }
  const items: { id: PeopleTab; label: string; count: number }[] = [
    { id: 'amigos', label: 'Amigos', count: social.friends.length },
    { id: 'seguindo', label: 'Seguindo', count: social.followingPeople.length },
    { id: 'seguidores', label: 'Seguidores', count: social.followerPeople.length },
  ]
  if (social.requestPeople.length)
    items.push({ id: 'pedidos', label: 'Pedidos', count: social.requestPeople.length })
  items.push({ id: 'sugestoes', label: 'Sugestões', count: suggestions.value.length })
  return items
})

const tab = computed<PeopleTab>(() => {
  const wanted = state.value?.tab
  return tabs.value.some((t) => t.id === wanted) ? wanted! : tabs.value[0]!.id
})

function setTab(id: PeopleTab): void {
  if (state.value) social.peopleModal = { ...state.value, tab: id }
}

function matches(person: SocialPerson): boolean {
  const term = search.value.trim().toLowerCase()
  return (
    !term ||
    person.name.toLowerCase().includes(term) ||
    person.handle.toLowerCase().includes(term) ||
    person.headline.toLowerCase().includes(term)
  )
}

const current = computed(() => {
  const l = list(tab.value)
  return { people: l.people.filter(matches), me: l.me && !search.value.trim() }
})

function sharedReason(person: SocialPerson): string {
  const shared = person.goals.find((g) => myGoals.value.includes(g.goal))
  return shared ? `Também estuda: ${shared.label}` : ''
}

const EMPTY: Record<PeopleTab, string> = {
  amigos: 'Amigos são quem você segue e segue você. Comece pelas sugestões.',
  seguindo: 'Ninguém por aqui ainda.',
  seguidores: 'Ninguém por aqui ainda.',
  pedidos: 'Sem pedidos.',
  sugestoes: 'Sem sugestões por agora.',
}

// --- Abrir/fechar -------------------------------------------------------------------
function close(): void {
  social.closePeople()
}
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') close()
}
watch(
  () => !!state.value,
  async (open) => {
    if (open) {
      search.value = ''
      window.addEventListener('keydown', onKey)
      await nextTick()
      dialog.value?.focus()
    } else window.removeEventListener('keydown', onKey)
  },
  { immediate: true },
)
// Clicar numa pessoa navega pro perfil: o modal fecha.
watch(() => route.fullPath, close)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-150"
      leave-to-class="opacity-0"
    >
      <div
        v-if="state"
        class="fixed inset-0 z-[72] grid place-items-center bg-black/50 p-2 sm:p-4"
        @click.self="close"
      >
        <div
          ref="dialog"
          tabindex="-1"
          class="flex h-[min(640px,calc(100dvh-1rem))] w-full max-w-lg flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl outline-none"
          role="dialog"
          aria-modal="true"
          aria-labelledby="people-title"
        >
          <header class="flex items-center justify-between gap-3 px-5 pt-4">
            <div class="flex min-w-0 items-center gap-3">
              <SocialAvatar v-if="owner" :author="owner" size="sm" />
              <div class="flex min-w-0 items-center gap-2.5">
                <ModalTitleIcon icon="bi-people-fill" tone="accent-2" />
                <h2 id="people-title" class="truncate text-base font-extrabold text-text">
                  {{ owner ? owner.name : 'Amigos' }}
                </h2>
              </div>
            </div>
            <button
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Fechar"
              @click="close"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </header>

          <div
            class="mt-2 flex gap-1 overflow-x-auto border-b border-border px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="Listas de pessoas"
          >
            <button
              v-for="item in tabs"
              :key="item.id"
              type="button"
              role="tab"
              :aria-selected="tab === item.id"
              class="relative flex flex-none cursor-pointer items-center gap-1.5 px-2.5 py-2.5 text-sm font-semibold transition"
              :class="
                tab === item.id
                  ? 'text-text after:absolute after:inset-x-1.5 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent'
                  : 'text-muted hover:text-text'
              "
              @click="setTab(item.id)"
            >
              {{ item.label }}
              <span
                class="rounded-full px-1.5 text-[length:calc(11px*var(--font-scale,1))] font-bold tabular-nums"
                :class="
                  item.id === 'pedidos' ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'
                "
                >{{ item.count }}</span
              >
            </button>
          </div>

          <!-- Perfil fechado de outra pessoa -->
          <div
            v-if="locked"
            class="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center"
          >
            <i class="bi bi-lock text-3xl text-muted" aria-hidden="true" />
            <p class="text-sm font-bold text-text">Lista fechada</p>
            <p class="text-xs text-muted">Só quem segue {{ owner?.name }} vê essas listas.</p>
          </div>

          <template v-else>
            <div class="px-5 pt-4">
              <label class="relative block">
                <span class="sr-only">Buscar pessoas</span>
                <i
                  class="bi bi-search pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm text-muted"
                  aria-hidden="true"
                />
                <input
                  v-model="search"
                  type="search"
                  class="w-full rounded-xl border border-border bg-bg py-2 pr-3.5 pl-10 text-sm text-text transition outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
                  placeholder="Buscar por nome, @usuário ou curso"
                />
              </label>
              <p v-if="tab === 'pedidos'" class="mt-3 text-xs text-muted">
                Quem você aceitar passa a seguir você e ver o que é "só seguidores".
              </p>
            </div>

            <div class="scrollbar-theme min-h-0 flex-1 overflow-y-auto px-5 py-3">
              <LoadError
                v-if="connectionsFailed"
                compact
                message="Não foi possível carregar essa lista agora."
                @retry="state && social.loadConnections(state.ownerId)"
              />
              <RowSkeleton
                v-else-if="connectionsLoading"
                :count="4"
                label="Carregando pessoas…"
                class="py-3"
              />
              <ul v-else-if="current.people.length || current.me" class="divide-y divide-border">
                <li v-if="current.me" class="flex items-center gap-3 py-3">
                  <SocialAvatar :author="social.me" />
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-extrabold text-text">{{ social.me.name }}</p>
                    <p class="text-xs text-muted">Você</p>
                  </div>
                </li>
                <li v-for="person in current.people" :key="person.id" class="py-3">
                  <PersonRow
                    :person="person"
                    :reason="tab === 'sugestoes' ? sharedReason(person) : undefined"
                  >
                    <template v-if="isMine && tab === 'pedidos'">
                      <div class="flex shrink-0 gap-2">
                        <button
                          type="button"
                          class="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted transition hover:text-text"
                          @click="social.declineRequest(person.id)"
                        >
                          Recusar
                        </button>
                        <button
                          type="button"
                          class="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-on-accent transition hover:brightness-110"
                          @click="social.acceptRequest(person.id)"
                        >
                          Aceitar
                        </button>
                      </div>
                    </template>
                    <template
                      v-else-if="
                        isMine && tab === 'seguidores' && social.followState(person.id) !== 'none'
                      "
                    >
                      <button
                        type="button"
                        class="shrink-0 cursor-pointer rounded-lg px-2 py-1.5 text-xs font-bold text-muted transition hover:text-danger"
                        :aria-label="`Remover ${person.name} dos seguidores`"
                        title="Remover dos seguidores"
                        @click="social.removeFollower(person.id)"
                      >
                        <i class="bi bi-person-dash" aria-hidden="true" />
                      </button>
                    </template>
                  </PersonRow>
                </li>
              </ul>
              <div v-else class="flex flex-col items-center gap-2 px-6 py-10 text-center">
                <i class="bi bi-people text-3xl text-muted" aria-hidden="true" />
                <p class="max-w-xs text-sm text-muted">
                  {{ search.trim() ? 'Ninguém encontrado.' : EMPTY[tab] }}
                </p>
                <button
                  v-if="isMine && !search.trim() && tab !== 'sugestoes' && tab !== 'pedidos'"
                  type="button"
                  class="primary-button compact mt-2"
                  @click="setTab('sugestoes')"
                >
                  Ver sugestões
                </button>
              </div>
            </div>
          </template>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
