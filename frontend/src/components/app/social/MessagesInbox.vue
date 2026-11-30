<script setup lang="ts">
// Botão de mensagens do header: mostra só as conversas com mensagem nova.
// Clicar numa delas abre a conversa — no feed, como caixa no rodapé; fora
// dele, na página de Mensagens.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import SocialAvatar from './SocialAvatar.vue'
import { relativeTime } from '@/lib/relativeTime'
import { lastMessage, useMessagesStore, type Conversation } from '@/stores/messages'
import { useSocialStore } from '@/stores/social'
import { useGroupsStore } from '@/stores/groups'

const messages = useMessagesStore()
const social = useSocialStore()
const groups = useGroupsStore()
const route = useRoute()
const router = useRouter()
const dialog = ref<HTMLElement | null>(null)

const items = computed(() =>
  messages.unreadList
    .map((conv) => ({
      conv,
      person: conv.personId ? social.personById(conv.personId) : null,
      group: conv.groupId ? groups.groupById(conv.groupId) : null,
      last: lastMessage(conv),
    }))
    .filter((item) => (item.person || item.group) && item.last),
)

// Remetente da última mensagem (mostrado antes do texto no chat de grupo).
function senderName(id: string): string {
  return social.personById(id)?.name.split(' ')[0] ?? 'Alguém'
}

function open(conv: Conversation): void {
  close()
  // No feed, conversa direta abre como caixa; chat de grupo vai pra página.
  if (route.name === 'feed' && conv.personId && !conv.groupId) messages.openDock(conv.personId)
  else void router.push(`/mensagens/${conv.id}`)
}

function close(): void {
  messages.inboxOpen = false
}
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') close()
}
watch(
  () => messages.inboxOpen,
  async (value) => {
    if (value) {
      window.addEventListener('keydown', onKey)
      await nextTick()
      dialog.value?.focus()
    } else window.removeEventListener('keydown', onKey)
  },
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
      <div v-if="messages.inboxOpen" class="fixed inset-0 z-[72]" @click.self="close">
        <div
          ref="dialog"
          tabindex="-1"
          class="absolute top-[60px] right-2 left-2 flex max-h-[min(520px,calc(100dvh_-_80px))] flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl outline-none sm:right-4 sm:left-auto sm:w-[360px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inbox-title"
        >
          <header class="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
            <h2 id="inbox-title" class="text-base font-extrabold text-text">
              Mensagens novas
              <span v-if="items.length" class="font-bold text-muted">· {{ items.length }}</span>
            </h2>
            <button
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Fechar"
              @click="close"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </header>

          <ul v-if="items.length" class="scrollbar-theme min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            <li v-for="{ conv, person, group, last } in items" :key="conv.id">
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-surface-2"
                @click="open(conv)"
              >
                <span class="relative shrink-0">
                  <SocialAvatar v-if="person" :author="person" />
                  <span
                    v-else
                    class="grid h-10 w-10 place-items-center overflow-hidden rounded-xl bg-accent/12 text-accent"
                    aria-hidden="true"
                  >
                    <img
                      loading="lazy"
                      decoding="async"
                      v-if="group?.avatarUrl"
                      :src="group.avatarUrl"
                      alt=""
                      class="h-full w-full object-cover"
                    />
                    <i v-else class="bi bi-person-workspace" />
                  </span>
                  <span
                    v-if="person && social.presenceOf(person.id).status === 'online'"
                    class="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-surface"
                    aria-label="Online"
                  />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="flex items-baseline justify-between gap-2">
                    <span class="truncate text-sm font-extrabold text-text">{{
                      person ? person.name : group!.name
                    }}</span>
                    <time
                      :datetime="last!.sentAt"
                      class="shrink-0 text-[length:calc(11px*var(--font-scale,1))] text-muted"
                      >{{ relativeTime(last!.sentAt) }}</time
                    >
                  </span>
                  <span class="flex items-center gap-2">
                    <span class="min-w-0 flex-1 truncate text-xs font-bold text-text">{{
                      group ? `${senderName(last!.from)}: ${last!.body}` : last!.body
                    }}</span>
                    <span
                      class="rounded-full bg-accent px-1.5 text-[length:calc(10px*var(--font-scale,1))] font-bold text-on-accent"
                      :aria-label="`${messages.unreadIn(conv)} não lidas`"
                      >{{ messages.unreadIn(conv) }}</span
                    >
                  </span>
                </span>
              </button>
            </li>
          </ul>
          <div v-else class="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <i class="bi bi-chat-left-dots text-3xl text-muted" aria-hidden="true" />
            <p class="text-sm text-muted">Nenhuma mensagem nova.</p>
          </div>

          <footer class="border-t border-border px-5 py-3">
            <RouterLink
              to="/mensagens"
              class="text-xs font-bold text-accent no-underline"
              @click="close"
            >
              Ver todas as conversas →
            </RouterLink>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
