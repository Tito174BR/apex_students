<script setup lang="ts">
// Caixa de conversa presa no rodapé (estilo freelancer.com): cabeçalho que
// minimiza ao clicar, botão pra abrir a conversa completa em /mensagens e
// fechar. Só amigos trocam mensagens (regra do backend, core/social/messaging).
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import FollowButton from './FollowButton.vue'
import SocialAvatar from './SocialAvatar.vue'
import { groupByDay, messageTime } from '@/lib/chatFormat'
import { relativeTime } from '@/lib/relativeTime'
import { MESSAGE_MAX, useMessagesStore, type DockedChat } from '@/stores/messages'
import { ME_ID, useSocialStore } from '@/stores/social'

const props = defineProps<{ chat: DockedChat }>()

const messages = useMessagesStore()
const social = useSocialStore()
const router = useRouter()

const person = computed(() => social.personById(props.chat.personId))
const conversation = computed(() => messages.withPerson(props.chat.personId))
const canSend = computed(() => messages.canMessage(props.chat.personId))
const presence = computed(() => social.presenceOf(props.chat.personId))
const unread = computed(() => (conversation.value ? messages.unreadIn(conversation.value) : 0))
const days = computed(() => groupByDay(conversation.value?.messages ?? []))

const status = computed(() => {
  const p = presence.value
  if (p.status === 'online') return 'Online'
  const ago = relativeTime(new Date(Date.now() - (p.minutesAgo ?? 0) * 60_000).toISOString())
  return p.status === 'away' ? `Ausente · ${ago}` : `Visto ${ago}`
})

// --- Rolagem, leitura e foco -----------------------------------------------------
const scroller = ref<HTMLElement | null>(null)
const input = ref<HTMLTextAreaElement | null>(null)

watch(
  () => [props.chat.minimized, conversation.value?.messages.length],
  async () => {
    if (props.chat.minimized) return
    if (conversation.value) messages.markRead(conversation.value.id)
    await nextTick()
    scroller.value?.scrollTo({ top: scroller.value.scrollHeight })
  },
  { immediate: true },
)
watch(
  () => props.chat.minimized,
  async (minimized) => {
    if (minimized) return
    await nextTick()
    input.value?.focus()
  },
  { immediate: true },
)

// --- Enviar ---------------------------------------------------------------------
const draft = ref('')
const tooLong = computed(() => draft.value.length > MESSAGE_MAX)

async function send(): Promise<void> {
  if (!draft.value.trim() || tooLong.value) return
  const text = draft.value
  draft.value = ''
  if (!(await messages.sendTo(props.chat.personId, text))) draft.value = text
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    send()
  }
}

async function openFull(): Promise<void> {
  const conv = conversation.value ?? (await messages.openWith(props.chat.personId))
  messages.closeDock(props.chat.personId)
  void router.push(conv ? `/mensagens/${conv.id}` : '/mensagens')
}

const iconButton =
  'grid h-7 w-7 cursor-pointer place-items-center rounded-md text-muted transition hover:bg-surface-2 hover:text-text'
</script>

<template>
  <section
    v-if="person"
    class="flex w-[320px] flex-col overflow-hidden rounded-t-xl border border-b-0 border-border bg-surface shadow-2xl"
    :class="
      chat.minimized ? 'h-12' : 'h-[440px] max-h-[calc(100dvh_-_var(--app-header-h,101px)_-_16px)]'
    "
    :aria-label="`Conversa com ${person.name}`"
  >
    <!-- Cabeçalho: clicar minimiza/expande -->
    <header
      class="flex h-12 shrink-0 items-center gap-2 border-b border-border px-2.5"
      :class="unread && chat.minimized ? 'bg-accent/10' : 'bg-surface-2/60'"
    >
      <button
        type="button"
        class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
        :aria-expanded="!chat.minimized"
        :aria-label="chat.minimized ? `Abrir conversa com ${person.name}` : 'Minimizar conversa'"
        @click="messages.toggleDockMinimized(chat.personId)"
      >
        <span class="relative shrink-0">
          <SocialAvatar :author="person" size="sm" />
          <span
            v-if="presence.status !== 'offline'"
            class="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface"
            :class="presence.status === 'online' ? 'bg-emerald-500' : 'bg-amber-400'"
            aria-hidden="true"
          />
        </span>
        <span class="min-w-0">
          <span class="block truncate text-sm font-extrabold text-text">{{ person.name }}</span>
          <span class="block truncate text-[length:calc(11px*var(--font-scale,1))] text-muted">{{
            status
          }}</span>
        </span>
        <span
          v-if="unread && chat.minimized"
          class="ml-auto rounded-full bg-accent px-1.5 text-[length:calc(10px*var(--font-scale,1))] font-bold text-on-accent"
          :aria-label="`${unread} não lidas`"
          >{{ unread }}</span
        >
      </button>
      <button type="button" :class="iconButton" title="Abrir em Mensagens" @click="openFull">
        <i class="bi bi-box-arrow-up-right text-xs" aria-hidden="true" />
        <span class="sr-only">Abrir conversa completa em Mensagens</span>
      </button>
      <button
        type="button"
        :class="iconButton"
        :title="chat.minimized ? 'Expandir' : 'Minimizar'"
        @click="messages.toggleDockMinimized(chat.personId)"
      >
        <i
          :class="['bi text-xs', chat.minimized ? 'bi-chevron-up' : 'bi-dash-lg']"
          aria-hidden="true"
        />
        <span class="sr-only">{{ chat.minimized ? 'Expandir' : 'Minimizar' }}</span>
      </button>
      <button
        type="button"
        :class="iconButton"
        title="Fechar"
        @click="messages.closeDock(chat.personId)"
      >
        <i class="bi bi-x-lg text-xs" aria-hidden="true" />
        <span class="sr-only">Fechar conversa</span>
      </button>
    </header>

    <template v-if="!chat.minimized">
      <div
        ref="scroller"
        class="scrollbar-theme min-h-0 flex-1 overflow-y-auto px-3 py-3"
        aria-live="polite"
      >
        <p v-if="!conversation?.messages.length" class="py-8 text-center text-xs text-muted">
          Diga oi pra {{ person.name.split(' ')[0] }} 👋
        </p>
        <div v-for="day in days" :key="day.label" class="mb-2">
          <p
            class="my-2 text-center text-[length:calc(10px*var(--font-scale,1))] font-bold text-muted"
          >
            {{ day.label }}
          </p>
          <ul class="space-y-1">
            <li
              v-for="message in day.items"
              :key="message.id"
              class="flex"
              :class="[
                message.from === ME_ID ? 'justify-end' : 'justify-start',
                { 'pt-1.5': message.first },
              ]"
            >
              <div
                class="max-w-[85%] rounded-2xl px-3 py-1.5 text-[length:calc(13px*var(--font-scale,1))] leading-snug whitespace-pre-line"
                :class="
                  message.from === ME_ID
                    ? 'rounded-br-md bg-accent text-on-accent'
                    : 'rounded-bl-md bg-surface-2 text-text'
                "
              >
                {{ message.body }}
                <time
                  :datetime="message.sentAt"
                  class="ml-1.5 inline-block text-[length:calc(9px*var(--font-scale,1))] opacity-70"
                  >{{ messageTime(message.sentAt) }}</time
                >
              </div>
            </li>
          </ul>
        </div>
      </div>

      <p
        v-if="messages.notice"
        class="mx-2 mb-1 rounded-lg px-2.5 py-1.5 text-[length:calc(11px*var(--font-scale,1))]"
        :class="
          messages.notice.tone === 'error'
            ? 'bg-danger/10 text-danger'
            : 'bg-amber-400/10 text-text'
        "
        role="status"
        data-testid="safety-notice"
        @click="messages.clearNotice()"
      >
        {{ messages.notice.text }}
      </p>
      <form
        v-if="canSend"
        class="flex items-end gap-2 border-t border-border p-2"
        @submit.prevent="send"
      >
        <label :for="`dock-input-${chat.personId}`" class="sr-only"
          >Mensagem para {{ person.name }}</label
        >
        <textarea
          :id="`dock-input-${chat.personId}`"
          ref="input"
          v-model="draft"
          rows="1"
          class="scrollbar-theme max-h-24 min-h-[36px] flex-1 resize-none rounded-xl border bg-bg px-3 py-2 text-[length:calc(13px*var(--font-scale,1))] text-text outline-none placeholder:text-muted/70 focus:border-accent"
          :class="tooLong ? 'border-danger' : 'border-border'"
          placeholder="Escreva…"
          @keydown="onKeydown"
        />
        <button
          type="submit"
          class="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full bg-accent text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!draft.trim() || tooLong"
          aria-label="Enviar"
        >
          <i class="bi bi-send-fill text-sm" aria-hidden="true" />
        </button>
      </form>
      <div
        v-else
        class="flex flex-col items-center gap-2 border-t border-border px-3 py-3 text-center text-xs text-muted"
      >
        <span>Só amigos (vocês se seguem) trocam mensagens.</span>
        <FollowButton :person="person" />
      </div>
    </template>
  </section>
</template>
