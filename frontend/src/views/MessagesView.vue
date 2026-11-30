<script setup lang="ts">
// Mensagens: lista de conversas (diretas e chats de grupo) + conversa aberta
// (/mensagens/:id). No celular, uma coisa de cada vez (lista → conversa, com
// voltar). Diretas: só amigos; grupo: só membros (regra do backend).
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import ChatThread from '@/components/app/social/ChatThread.vue'
import FollowButton from '@/components/app/social/FollowButton.vue'
import NewConversationModal from '@/components/app/social/NewConversationModal.vue'
import SocialAvatar from '@/components/app/social/SocialAvatar.vue'
import RowSkeleton from '@/components/ui/RowSkeleton.vue'
import SidebarSection from '@/components/app/social/SidebarSection.vue'
import { relativeTime } from '@/lib/relativeTime'
import { useGroupsStore } from '@/stores/groups'
import { lastMessage, useMessagesStore, type Conversation } from '@/stores/messages'
import { ME_ID, useSocialStore } from '@/stores/social'
import { useUiStore } from '@/stores/ui'
import LoadError from '@/components/ui/LoadError.vue'

const route = useRoute()
const router = useRouter()
const messages = useMessagesStore()
const social = useSocialStore()
const groups = useGroupsStore()
const ui = useUiStore()

const search = ref('')
const creating = ref(false)

/** Quem/o quê está do outro lado: pessoa (direta) ou grupo. */
function targetOf(conv: Conversation) {
  if (conv.groupId) {
    const group = groups.groupById(conv.groupId)
    return group
      ? {
          kind: 'group' as const,
          title: group.name,
          link: `/grupos/${group.id}`,
          group,
          person: null,
          online: false,
        }
      : null
  }
  const person = conv.personId ? social.personById(conv.personId) : null
  return person
    ? {
        kind: 'person' as const,
        title: person.name,
        link: `/u/${person.handle}`,
        group: null,
        person,
        online: social.presenceOf(person.id).status === 'online',
      }
    : null
}

// --- Lista ------------------------------------------------------------------------
const list = computed(() => {
  const term = search.value.trim().toLowerCase()
  return messages.sorted
    .map((conv) => ({ conv, target: targetOf(conv) }))
    .filter(
      (item): item is { conv: Conversation; target: NonNullable<ReturnType<typeof targetOf>> } =>
        !!item.target &&
        (!term ||
          item.target.title.toLowerCase().includes(term) ||
          item.conv.messages.some((m) => m.body.toLowerCase().includes(term))),
    )
})

// Seções: conversas com amigos, grupos independentes (sem comunidade) e
// grupos de comunidades. O aberto/fechado de cada uma fica salvo.
type SectionId = 'friends' | 'groups' | 'communityGroups'
const SECTIONS_KEY = 'apex-student-messages-sections'
const sectionOpen = reactive<Record<SectionId, boolean>>({
  friends: true,
  groups: true,
  communityGroups: true,
})
try {
  Object.assign(sectionOpen, JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? '{}'))
} catch {
  // sem preferência salva
}
watch(sectionOpen, (value) => {
  try {
    localStorage.setItem(SECTIONS_KEY, JSON.stringify(value))
  } catch {
    // localStorage indisponível
  }
})

const sections = computed(() => {
  const friends = list.value.filter((i) => i.target.kind === 'person')
  const groupItems = list.value.filter((i) => i.target.kind === 'group')
  return [
    { id: 'friends' as const, title: 'Amigos', items: friends, empty: 'Nenhuma conversa ainda.' },
    {
      id: 'groups' as const,
      title: 'Grupos',
      items: groupItems.filter((i) => !i.target.group?.communityId),
      empty: 'Nenhum grupo independente.',
    },
    {
      id: 'communityGroups' as const,
      title: 'Grupos de comunidades',
      items: groupItems.filter((i) => !!i.target.group?.communityId),
      empty: 'Nenhum grupo de comunidade.',
    },
  ]
})

// Todo grupo seu aparece aqui, mesmo sem mensagem ainda (chat vazio).
onMounted(() => {
  // O backend já devolve o chat de cada grupo seu (mesmo sem mensagem).
  void messages.load()
})

function preview(conv: Conversation): string {
  const last = lastMessage(conv)
  if (!last) return 'Comece a conversa'
  if (last.from === ME_ID) return `Você: ${last.body}`
  if (conv.groupId) {
    const name = social.personById(last.from)?.name.split(' ')[0] ?? 'Alguém'
    return `${name}: ${last.body}`
  }
  return last.body
}

// --- Conversa aberta --------------------------------------------------------------
const conversation = computed(() =>
  typeof route.params.id === 'string' ? messages.byId(route.params.id) : null,
)
const target = computed(() => (conversation.value ? targetOf(conversation.value) : null))
// Chat de grupo de quem saiu do grupo não abre.
const visible = computed(
  () => !!conversation.value && messages.visible.some((c) => c.id === conversation.value!.id),
)

const subtitle = computed(() => {
  const t = target.value
  if (!t) return ''
  if (t.kind === 'group') return `Chat do grupo · ${t.group.members.length} membros`
  const p = social.presenceOf(t.person.id)
  if (p.status === 'online') return p.activity ? `Online · ${p.activity}` : 'Online'
  const ago = relativeTime(new Date(Date.now() - (p.minutesAgo ?? 0) * 60_000).toISOString())
  return p.status === 'away' ? `Ausente · ${ago}` : `Visto ${ago}`
})

// --- Menu da conversa -------------------------------------------------------------
const menuOpen = ref(false)
const confirmingDelete = ref(false)
const menuRef = ref<HTMLElement | null>(null)

function deleteConversation(): void {
  if (!conversation.value) return
  messages.remove(conversation.value.id)
  confirmingDelete.value = false
  menuOpen.value = false
  ui.toast('Conversa apagada')
  void router.replace('/mensagens')
}

function report(): void {
  menuOpen.value = false
  ui.toast('Denúncia enviada. Obrigado por avisar.')
}

function onOutside(event: MouseEvent): void {
  if (menuRef.value && !menuRef.value.contains(event.target as Node)) {
    menuOpen.value = false
    confirmingDelete.value = false
  }
}
onMounted(() => window.addEventListener('click', onOutside))
onBeforeUnmount(() => window.removeEventListener('click', onOutside))

const menuItem =
  'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold text-text no-underline hover:bg-surface-2'
</script>

<template>
  <!-- grid-cols-1 no celular: sem ele a coluna cresce até o texto mais longo e
       a lista "vaza" da tela. -->
  <div
    class="grid h-[calc(100dvh_-_var(--app-header-h,101px))] grid-cols-1 md:grid-cols-[340px_minmax(0,1fr)]"
  >
    <!-- Lista de conversas -->
    <aside
      class="min-h-0 min-w-0 flex-col border-border bg-surface/60 md:border-r"
      :class="visible ? 'hidden md:flex' : 'flex'"
      aria-label="Conversas"
    >
      <div class="flex items-center justify-between gap-2 px-4 pt-5 pb-3">
        <h1 class="text-xl font-extrabold tracking-[-0.02em] text-text">Mensagens</h1>
        <button
          type="button"
          class="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-border text-muted transition hover:border-accent/50 hover:text-accent"
          aria-label="Nova conversa"
          title="Nova conversa"
          @click="creating = true"
        >
          <i class="bi bi-pencil-square" aria-hidden="true" />
        </button>
      </div>
      <div class="px-4 pb-3">
        <label class="relative block">
          <span class="sr-only">Buscar conversas</span>
          <i
            class="bi bi-search pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm text-muted"
            aria-hidden="true"
          />
          <input
            v-model="search"
            type="search"
            class="w-full rounded-xl border border-border bg-bg py-2 pr-3.5 pl-10 text-sm text-text transition outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
            placeholder="Buscar"
          />
        </label>
      </div>
      <!-- Seções recolhíveis: amigos → grupos independentes → grupos de comunidades -->
      <div class="scrollbar-theme min-h-0 flex-1 overflow-y-auto pb-4">
        <LoadError
          v-if="messages.failed && !messages.conversations.length"
          compact
          class="mx-3 my-2"
          message="Não foi possível carregar suas conversas."
          @retry="messages.load()"
        />
        <RowSkeleton
          v-else-if="!messages.loaded"
          :count="5"
          label="Carregando conversas…"
          class="px-4 py-3"
        />
        <template v-else>
          <SidebarSection
            v-for="(section, sectionIndex) in sections"
            :tone="(['grow', 'pop', 'accent-2', 'accent'] as const)[sectionIndex % 4]"
            :id="`msg-${section.id}`"
            :key="section.id"
            :title="section.title"
            :count="section.items.length"
            :open="sectionOpen[section.id]"
            @toggle="sectionOpen[section.id] = !sectionOpen[section.id]"
          >
            <ul class="px-2 pb-2">
              <li v-for="{ conv, target: t } in section.items" :key="conv.id">
                <RouterLink
                  :to="`/mensagens/${conv.id}`"
                  class="flex min-w-0 items-center gap-3 rounded-xl px-2.5 py-2.5 no-underline transition"
                  :class="conversation?.id === conv.id ? 'bg-accent/10' : 'hover:bg-surface-2'"
                >
                  <span class="relative shrink-0">
                    <SocialAvatar v-if="t.person" :author="t.person" />
                    <span
                      v-else
                      class="grid h-10 w-10 place-items-center overflow-hidden rounded-xl bg-grow/15 text-grow"
                      aria-hidden="true"
                    >
                      <img
                        loading="lazy"
                        decoding="async"
                        v-if="t.group?.avatarUrl"
                        :src="t.group.avatarUrl"
                        alt=""
                        class="h-full w-full object-cover"
                      />
                      <i v-else class="bi bi-person-workspace" />
                    </span>
                    <span
                      v-if="t.online"
                      class="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-surface"
                      aria-label="Online"
                    />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="flex min-w-0 items-baseline justify-between gap-2">
                      <span
                        class="min-w-0 truncate text-sm text-text"
                        :class="messages.unreadIn(conv) ? 'font-extrabold' : 'font-bold'"
                      >
                        <i
                          v-if="t.kind === 'group'"
                          class="bi bi-people mr-1 text-xs text-muted"
                          aria-label="Grupo"
                        />{{ t.title }}</span
                      >
                      <time
                        v-if="lastMessage(conv)"
                        :datetime="lastMessage(conv)!.sentAt"
                        class="shrink-0 text-[length:calc(11px*var(--font-scale,1))] text-muted"
                        >{{ relativeTime(lastMessage(conv)!.sentAt) }}</time
                      >
                    </span>
                    <span class="flex min-w-0 items-center gap-2">
                      <span
                        class="min-w-0 flex-1 truncate text-xs"
                        :class="messages.unreadIn(conv) ? 'font-bold text-text' : 'text-muted'"
                        >{{ preview(conv) }}</span
                      >
                      <i
                        v-if="conv.muted"
                        class="bi bi-bell-slash shrink-0 text-xs text-muted"
                        aria-label="Silenciada"
                      />
                      <span
                        v-else-if="messages.unreadIn(conv)"
                        class="shrink-0 rounded-full bg-pop px-1.5 text-[length:calc(10px*var(--font-scale,1))] font-bold text-on-pop tabular-nums"
                        :aria-label="`${messages.unreadIn(conv)} não lidas`"
                        >{{ messages.unreadIn(conv) }}</span
                      >
                    </span>
                  </span>
                </RouterLink>
              </li>
              <li v-if="!section.items.length" class="px-3 py-2 text-xs text-muted">
                {{ search.trim() ? 'Nada encontrado.' : section.empty }}
              </li>
            </ul>
          </SidebarSection>
        </template>
      </div>
    </aside>

    <!-- Conversa -->
    <section
      v-if="visible && conversation && target"
      class="flex min-h-0 min-w-0 flex-col"
      :aria-label="`Conversa: ${target.title}`"
    >
      <header class="flex min-w-0 items-center gap-3 border-b border-border px-3 py-2.5 sm:px-5">
        <RouterLink
          to="/mensagens"
          class="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted no-underline hover:bg-surface-2 md:hidden"
          aria-label="Voltar pras conversas"
        >
          <i class="bi bi-arrow-left" aria-hidden="true" />
        </RouterLink>
        <RouterLink :to="target.link" class="relative shrink-0" tabindex="-1">
          <SocialAvatar v-if="target.person" :author="target.person" />
          <span
            v-else
            class="grid h-10 w-10 place-items-center overflow-hidden rounded-xl bg-grow/15 text-grow"
          >
            <img
              loading="lazy"
              decoding="async"
              v-if="target.group?.avatarUrl"
              :src="target.group.avatarUrl"
              alt=""
              class="h-full w-full object-cover"
            />
            <i v-else class="bi bi-person-workspace" aria-hidden="true" />
          </span>
          <span
            v-if="target.online"
            class="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-surface"
            aria-hidden="true"
          />
        </RouterLink>
        <div class="min-w-0 flex-1">
          <RouterLink
            :to="target.link"
            class="block truncate text-sm font-extrabold text-text no-underline hover:underline"
            >{{ target.title }}</RouterLink
          >
          <p class="truncate text-xs text-muted">{{ subtitle }}</p>
        </div>
        <div ref="menuRef" class="relative shrink-0">
          <button
            type="button"
            class="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            aria-label="Opções da conversa"
            aria-haspopup="menu"
            :aria-expanded="menuOpen"
            @click.stop="menuOpen = !menuOpen"
          >
            <i class="bi bi-three-dots-vertical" aria-hidden="true" />
          </button>
          <div
            v-if="menuOpen"
            class="absolute right-0 z-30 mt-1 w-60 rounded-xl border border-border bg-surface p-1.5 shadow-xl"
            role="menu"
          >
            <template v-if="!confirmingDelete">
              <RouterLink :to="target.link" role="menuitem" :class="menuItem">
                <i
                  :class="[
                    'bi text-muted',
                    target.kind === 'group' ? 'bi-person-workspace' : 'bi-person',
                  ]"
                  aria-hidden="true"
                />
                {{ target.kind === 'group' ? 'Ver grupo' : 'Ver perfil' }}
              </RouterLink>
              <button
                type="button"
                role="menuitem"
                :class="menuItem"
                @click="(messages.toggleMute(conversation.id), (menuOpen = false))"
              >
                <i
                  :class="['bi text-muted', conversation.muted ? 'bi-bell' : 'bi-bell-slash']"
                  aria-hidden="true"
                />
                {{ conversation.muted ? 'Ativar avisos' : 'Silenciar' }}
              </button>
              <button type="button" role="menuitem" :class="menuItem" @click="report">
                <i class="bi bi-flag text-muted" aria-hidden="true" /> Denunciar
              </button>
              <button
                v-if="target.kind === 'person'"
                type="button"
                role="menuitem"
                :class="[menuItem, '!text-danger']"
                @click="confirmingDelete = true"
              >
                <i class="bi bi-trash" aria-hidden="true" /> Apagar conversa
              </button>
            </template>
            <div v-else class="p-2">
              <p class="text-sm font-bold text-text">Apagar a conversa?</p>
              <p class="mt-0.5 text-xs text-muted">Some só pra você.</p>
              <div class="mt-3 flex justify-end gap-2">
                <button
                  type="button"
                  class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold text-muted hover:bg-surface-2"
                  @click="confirmingDelete = false"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  class="cursor-pointer rounded-lg bg-danger px-3 py-1.5 text-xs font-bold text-white"
                  @click="deleteConversation"
                >
                  Apagar
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <ChatThread
        :key="conversation.id"
        :conversation="conversation"
        :placeholder="
          target.person ? `Diga oi pra ${target.person.name.split(' ')[0]} 👋` : 'Puxe o assunto 👋'
        "
      >
        <template #readonly>
          <template v-if="target.person">
            <span>Só amigos (vocês se seguem) trocam mensagens.</span>
            <FollowButton :person="target.person" />
          </template>
          <span v-else>Só membros do grupo escrevem aqui.</span>
        </template>
      </ChatThread>
    </section>

    <!-- Nada aberto (telas largas) -->
    <section
      v-else
      class="hidden flex-col items-center justify-center gap-3 px-8 text-center md:flex"
    >
      <span
        class="grid h-16 w-16 place-items-center rounded-2xl bg-pop/20 text-3xl text-pop-2"
        aria-hidden="true"
      >
        <i class="bi bi-chat-left-text" />
      </span>
      <p class="text-base font-extrabold text-text">Suas mensagens</p>
      <p class="max-w-sm text-sm text-muted">
        Converse com seus amigos — quem você segue e segue você — e com seus grupos de estudo.
      </p>
      <button type="button" class="primary-button compact mt-1" @click="creating = true">
        <i class="bi bi-pencil-square" aria-hidden="true" /> Nova conversa
      </button>
    </section>

    <NewConversationModal v-model:open="creating" />
  </div>
</template>
