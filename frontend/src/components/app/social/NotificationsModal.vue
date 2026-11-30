<script setup lang="ts">
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
// Notificações: modal ancorado no sino do header (à direita, abaixo dele).
// Pedidos (seguir/entrar no grupo) podem ser respondidos ali mesmo; os
// demais levam ao destino. Geradas pelo backend (stores/notifications.ts).
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SocialAvatar from './SocialAvatar.vue'
import RowSkeleton from '@/components/ui/RowSkeleton.vue'
import { usePostModal } from '@/composables/usePostModal'
import { relativeTime } from '@/lib/relativeTime'
import { useGroupsStore } from '@/stores/groups'
import { useNotificationsStore, type AppNotification } from '@/stores/notifications'
import { ME_ID, useSocialStore } from '@/stores/social'
import LoadError from '@/components/ui/LoadError.vue'

const notifications = useNotificationsStore()
const social = useSocialStore()
const groups = useGroupsStore()
const router = useRouter()
const route = useRoute()
const { openPost } = usePostModal()

const tab = ref<'all' | 'unread'>('all')
const dialog = ref<HTMLElement | null>(null)

const DAY = 24 * 60 * 60 * 1000
const list = computed(() => notifications.sorted.filter((n) => tab.value === 'all' || !n.read))
const sections = computed(() => {
  const now = Date.now()
  const today = list.value.filter((n) => now - Date.parse(n.createdAt) < DAY)
  const earlier = list.value.filter((n) => now - Date.parse(n.createdAt) >= DAY)
  return [
    { id: 'today', title: 'Hoje', items: today },
    { id: 'earlier', title: 'Antes', items: earlier },
  ].filter((s) => s.items.length)
})

const TYPE_ICON: Record<AppNotification['type'], string> = {
  follow: 'bi-person-plus-fill',
  follow_request: 'bi-person-fill-lock',
  follow_accepted: 'bi-person-check-fill',
  comment: 'bi-chat-fill',
  answer_accepted: 'bi-check2-circle',
  group_request: 'bi-person-workspace',
  group_approved: 'bi-door-open-fill',
}

function actor(n: AppNotification) {
  return n.actorId ? social.personById(n.actorId) : null
}

// Pedido ainda pendente? (some depois de aceitar/recusar em qualquer lugar)
function pending(n: AppNotification): boolean {
  if (n.type === 'follow_request') return !!n.actorId && social.requestsIn.includes(n.actorId)
  if (n.type === 'group_request' && n.actorId && n.groupId) {
    const group = groups.groupById(n.groupId)
    return !!group && group.admins.includes(ME_ID) && group.requests.includes(n.actorId)
  }
  return false
}

function respond(n: AppNotification, accept: boolean): void {
  if (!n.actorId) return
  if (n.type === 'follow_request') {
    if (accept) social.acceptRequest(n.actorId)
    else social.declineRequest(n.actorId)
  } else if (n.type === 'group_request' && n.groupId) {
    if (accept) groups.approveRequest(n.groupId, n.actorId)
    else groups.declineRequest(n.groupId, n.actorId)
  }
  notifications.markRead(n.id)
}

function open(n: AppNotification): void {
  notifications.markRead(n.id)
  close()
  const target = n.target
  if (target.kind === 'path') void router.push(target.path)
  else if (target.kind === 'people') social.openPeople(ME_ID, target.tab)
  else openPost(target.postId)
}

function close(): void {
  notifications.open = false
}
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') close()
}
watch(
  () => notifications.open,
  async (value) => {
    if (value) {
      window.addEventListener('keydown', onKey)
      await nextTick()
      dialog.value?.focus()
    } else window.removeEventListener('keydown', onKey)
  },
  { immediate: true },
)
watch(() => route.path, close)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-150"
      enter-from-class="opacity-0 -translate-y-1"
      leave-active-class="transition duration-100"
      leave-to-class="opacity-0"
    >
      <div v-if="notifications.open" class="fixed inset-0 z-[72]" @click.self="close">
        <div
          ref="dialog"
          tabindex="-1"
          class="absolute top-[60px] right-2 left-2 flex max-h-[min(640px,calc(100dvh_-_var(--app-header-h,101px)))] flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl outline-none sm:right-4 sm:left-auto sm:w-[400px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notifications-title"
        >
          <header class="flex items-center justify-between gap-3 px-5 pt-4">
            <h2
              id="notifications-title"
              class="flex items-center gap-2.5 text-base font-extrabold text-text"
            >
              <ModalTitleIcon icon="bi-bell-fill" tone="pop" />
              Notificações
            </h2>
            <div class="flex items-center gap-1">
              <button
                v-if="notifications.unreadCount"
                type="button"
                class="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-accent hover:bg-surface-2"
                @click="notifications.markAllRead()"
              >
                Marcar todas como lidas
              </button>
              <button
                type="button"
                class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
                aria-label="Fechar"
                @click="close"
              >
                <i class="bi bi-x-lg" aria-hidden="true" />
              </button>
            </div>
          </header>

          <div class="mt-2 flex gap-1 px-4" role="tablist" aria-label="Filtrar notificações">
            <button
              v-for="item in [
                { id: 'all', label: 'Todas' },
                { id: 'unread', label: `Não lidas · ${notifications.unreadCount}` },
              ] as const"
              :key="item.id"
              type="button"
              role="tab"
              :aria-selected="tab === item.id"
              class="cursor-pointer rounded-full px-3 py-1 text-xs font-bold transition"
              :class="
                tab === item.id
                  ? 'bg-accent text-on-accent'
                  : 'text-muted hover:bg-surface-2 hover:text-text'
              "
              @click="tab = item.id"
            >
              {{ item.label }}
            </button>
          </div>

          <div class="scrollbar-theme mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            <LoadError
              v-if="notifications.failed && !notifications.items.length"
              compact
              class="mx-2 my-3"
              message="Não foi possível carregar suas notificações."
              @retry="notifications.load()"
            />
            <RowSkeleton
              v-else-if="!notifications.loaded"
              :count="4"
              label="Carregando notificações…"
              class="px-3 py-3"
            />
            <section v-for="section in sections" :key="section.id" :aria-label="section.title">
              <p
                class="px-3 pt-3 pb-1 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
              >
                {{ section.title }}
              </p>
              <ul class="space-y-1">
                <li v-for="n in section.items" :key="n.id">
                  <!-- Conteúdo e ações (aceitar/recusar) no mesmo bloco -->
                  <div
                    class="rounded-xl px-3 py-2.5 transition hover:bg-surface-2"
                    :class="{ 'bg-accent/6': !n.read }"
                  >
                    <button
                      type="button"
                      class="flex min-w-0 flex-1 cursor-pointer gap-3 text-left"
                      @click="open(n)"
                    >
                      <span class="relative shrink-0">
                        <SocialAvatar v-if="actor(n)" :author="actor(n)!" />
                        <span
                          v-else
                          class="grid h-10 w-10 place-items-center rounded-full bg-accent/12 text-accent"
                          aria-hidden="true"
                        >
                          <i class="bi bi-stars" />
                        </span>
                        <span
                          class="absolute -right-1 -bottom-1 grid h-5 w-5 place-items-center rounded-full bg-accent text-[length:calc(10px*var(--font-scale,1))] text-on-accent ring-2 ring-surface"
                          aria-hidden="true"
                        >
                          <i :class="['bi', TYPE_ICON[n.type]]" />
                        </span>
                      </span>
                      <span class="min-w-0 flex-1">
                        <span class="block text-sm leading-snug text-text">
                          <strong v-if="actor(n)">{{ actor(n)!.name }}</strong>
                          {{ n.text }}
                        </span>
                        <time :datetime="n.createdAt" class="mt-0.5 block text-xs text-muted">{{
                          relativeTime(n.createdAt)
                        }}</time>
                      </span>
                      <span
                        v-if="!n.read"
                        class="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent"
                        aria-label="Não lida"
                      />
                    </button>
                    <!-- Alinhado com o texto: avatar (40px) + espaço (12px) -->
                    <div v-if="pending(n)" class="mt-2.5 flex gap-2 pl-[52px]">
                      <button
                        type="button"
                        class="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-on-accent transition hover:brightness-110"
                        @click="respond(n, true)"
                      >
                        Aceitar
                      </button>
                      <button
                        type="button"
                        class="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted transition hover:text-text"
                        @click="respond(n, false)"
                      >
                        Recusar
                      </button>
                    </div>
                  </div>
                </li>
              </ul>
            </section>
            <div
              v-if="notifications.loaded && !notifications.failed && !sections.length"
              class="flex flex-col items-center gap-2 px-6 py-12 text-center"
            >
              <i class="bi bi-bell-slash text-3xl text-muted" aria-hidden="true" />
              <p class="text-sm text-muted">
                {{ tab === 'unread' ? 'Tudo lido por aqui.' : 'Nenhuma notificação ainda.' }}
              </p>
            </div>
          </div>

          <footer class="border-t border-border px-5 py-3 text-xs text-muted">
            <i class="bi bi-sliders" aria-hidden="true" /> Escolher o que notificar — em breve
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
