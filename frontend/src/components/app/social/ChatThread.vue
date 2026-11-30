<script setup lang="ts">
// Miolo de uma conversa (direta ou de grupo): mensagens agrupadas por dia e o
// campo de escrever. No grupo, mostra nome e foto de quem escreveu. Usado na
// página de Mensagens e na aba "Chat" do grupo.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import SocialAvatar from './SocialAvatar.vue'
import { groupByDay, messageTime } from '@/lib/chatFormat'
import { profileLink } from '@/lib/socialKinds'
import { MESSAGE_MAX, useMessagesStore, type Conversation } from '@/stores/messages'
import { ME_ID, useSocialStore } from '@/stores/social'

const props = defineProps<{ conversation: Conversation; placeholder?: string }>()

const messages = useMessagesStore()
const social = useSocialStore()

const isGroup = computed(() => !!props.conversation.groupId)
const canSend = computed(() => messages.canSendIn(props.conversation))
const days = computed(() => groupByDay(props.conversation.messages))

function sender(id: string) {
  return id === ME_ID ? social.me : social.personById(id)
}

// --- Rolagem e leitura ------------------------------------------------------------
const scroller = ref<HTMLElement | null>(null)
const input = ref<HTMLTextAreaElement | null>(null)

watch(
  () => [props.conversation.id, props.conversation.messages.length],
  async () => {
    messages.markRead(props.conversation.id)
    await nextTick()
    scroller.value?.scrollTo({ top: scroller.value.scrollHeight })
  },
  { immediate: true },
)

// Aba de volta à frente: o que chegou enquanto estava escondida agora foi lido de fato.
function onVisible(): void {
  if (document.visibilityState === 'visible') messages.markRead(props.conversation.id)
}
onMounted(() => document.addEventListener('visibilitychange', onVisible))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))

// --- "Visto" (BR-SOCIAL-014) ---------------------------------------------------------
// Só embaixo da sua última mensagem, quando ela é a última da conversa: se alguém respondeu
// depois, já leu.
const receipt = computed(() => {
  const last = props.conversation.messages[props.conversation.messages.length - 1]
  if (!last || last.from !== ME_ID) return null
  const readers = Object.values(props.conversation.readBy).filter((at) => at >= last.sentAt)
  if (!readers.length) return { seen: false, label: 'Enviada' }
  return { seen: true, label: isGroup.value ? `Visto por ${readers.length}` : 'Visto' }
})

// --- Enviar -----------------------------------------------------------------------
const draft = ref('')
const tooLong = computed(() => draft.value.length > MESSAGE_MAX)

async function send(): Promise<void> {
  if (!draft.value.trim() || tooLong.value) return
  // Limpa na hora; devolve o texto se o envio falhar.
  const text = draft.value
  draft.value = ''
  resize()
  if (!(await messages.send(props.conversation.id, text))) draft.value = text
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    send()
  }
}

function resize(): void {
  const el = input.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div
      ref="scroller"
      class="scrollbar-theme min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6"
      aria-live="polite"
    >
      <p
        class="mx-auto mb-4 flex max-w-md items-start gap-2 rounded-xl bg-surface-2/70 px-3 py-2 text-left text-[length:calc(11px*var(--font-scale,1))] text-muted"
      >
        <i class="bi bi-shield-check mt-px text-accent" aria-hidden="true" />
        <span>
          {{
            isGroup
              ? 'Só membros do grupo veem este chat. Nada de dados pessoais.'
              : 'Não compartilhe dados pessoais nem combine encontros com quem você não conhece.'
          }}
          Viu algo estranho? Denuncie.
        </span>
      </p>
      <p v-if="!conversation.messages.length" class="py-10 text-center text-sm text-muted">
        {{ placeholder ?? 'Diga oi 👋' }}
      </p>
      <div v-for="day in days" :key="day.label" class="mb-4">
        <p
          class="my-3 text-center text-[length:calc(11px*var(--font-scale,1))] font-bold text-muted"
        >
          {{ day.label }}
        </p>
        <ul class="space-y-1">
          <li
            v-for="message in day.items"
            :key="message.id"
            class="flex items-end gap-2"
            :class="[
              message.from === ME_ID ? 'justify-end' : 'justify-start',
              { 'pt-2': message.first },
            ]"
          >
            <!-- Grupo: foto de quem escreveu (só na primeira da sequência) -->
            <template v-if="isGroup && message.from !== ME_ID">
              <RouterLink
                v-if="message.first && sender(message.from)"
                :to="profileLink(sender(message.from)!)"
                class="shrink-0 self-start"
                :aria-label="`Perfil de ${sender(message.from)!.name}`"
              >
                <SocialAvatar :author="sender(message.from)!" size="sm" />
              </RouterLink>
              <span v-else class="w-8 shrink-0" aria-hidden="true" />
            </template>
            <div
              class="max-w-[78%] min-w-0 rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-line sm:max-w-[65%]"
              :class="
                message.from === ME_ID
                  ? 'rounded-br-md bg-accent text-on-accent'
                  : 'rounded-bl-md bg-surface-2 text-text'
              "
            >
              <span
                v-if="isGroup && message.first && message.from !== ME_ID"
                class="mb-0.5 block text-[length:calc(11px*var(--font-scale,1))] font-extrabold text-accent"
                >{{ sender(message.from)?.name ?? 'Alguém' }}</span
              >
              {{ message.body }}
              <time
                :datetime="message.sentAt"
                class="ml-2 inline-block align-bottom text-[length:calc(10px*var(--font-scale,1))] opacity-70"
                >{{ messageTime(message.sentAt) }}</time
              >
              <!-- Mensagem de outra pessoa que pede contato externo: aviso e denúncia -->
              <div
                v-if="message.from !== ME_ID && message.safety?.flags.length"
                class="mt-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs whitespace-normal text-text"
                role="note"
                data-testid="safety-warning"
              >
                <p class="flex items-start gap-1.5">
                  <i
                    class="bi bi-exclamation-triangle-fill mt-px text-amber-500"
                    aria-hidden="true"
                  />
                  <span>
                    Esta pessoa pediu ou passou um contato fora do Apex Student. Não compartilhe
                    telefone, redes sociais, e-mail nem fotos pessoais.
                    <template
                      v-if="message.safety.level === 'MEDIUM' || message.safety.level === 'HIGH'"
                    >
                      Esta conta tem sinais de risco.
                    </template>
                  </span>
                </p>
                <button
                  v-if="!message.reported"
                  type="button"
                  class="mt-1.5 cursor-pointer font-bold text-danger underline-offset-2 hover:underline"
                  @click="messages.reportMessage(conversation.id, message.id)"
                >
                  Denunciar esta mensagem
                </button>
                <p v-else class="mt-1.5 font-bold text-muted">Denúncia enviada.</p>
              </div>
              <p
                v-else-if="message.from === ME_ID && message.safety?.flags.length"
                class="mt-1 text-[length:calc(10px*var(--font-scale,1))] whitespace-normal opacity-80"
              >
                Enviada com aviso: contatos externos são registrados.
              </p>
            </div>
          </li>
        </ul>
      </div>
      <p
        v-if="receipt"
        class="mt-1 flex items-center justify-end gap-1 text-[length:calc(11px*var(--font-scale,1))]"
        :class="receipt.seen ? 'text-accent' : 'text-muted'"
        data-testid="chat-receipt"
        aria-live="polite"
      >
        <i :class="['bi', receipt.seen ? 'bi-check2-all' : 'bi-check2']" aria-hidden="true" />
        {{ receipt.label }}
      </p>
    </div>

    <p
      v-if="messages.notice"
      class="mx-3 mb-1 flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs sm:mx-5"
      :class="
        messages.notice.tone === 'error'
          ? 'border-danger/40 bg-danger/10 text-danger'
          : messages.notice.tone === 'warning'
            ? 'border-amber-400/40 bg-amber-400/10 text-text'
            : 'border-border bg-surface-2 text-muted'
      "
      role="status"
      data-testid="safety-notice"
    >
      <span>{{ messages.notice.text }}</span>
      <button
        type="button"
        class="shrink-0 cursor-pointer font-bold"
        aria-label="Fechar aviso"
        @click="messages.clearNotice()"
      >
        ×
      </button>
    </p>
    <form
      v-if="canSend"
      class="flex items-end gap-2 border-t border-border px-3 py-3 sm:px-5"
      @submit.prevent="send"
    >
      <label :for="`chat-input-${conversation.id}`" class="sr-only">Mensagem</label>
      <textarea
        :id="`chat-input-${conversation.id}`"
        ref="input"
        v-model="draft"
        rows="1"
        class="scrollbar-theme max-h-40 min-h-[42px] min-w-0 flex-1 resize-none rounded-2xl border bg-bg px-4 py-2.5 text-sm text-text transition outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
        :class="tooLong ? 'border-danger' : 'border-border'"
        :placeholder="isGroup ? 'Escreva pro grupo…' : 'Escreva uma mensagem…'"
        @input="resize"
        @keydown="onKeydown"
      />
      <button
        type="submit"
        class="grid h-[42px] w-[42px] shrink-0 cursor-pointer place-items-center rounded-full bg-accent text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="!draft.trim() || tooLong"
        aria-label="Enviar"
      >
        <i class="bi bi-send-fill" aria-hidden="true" />
      </button>
    </form>
    <div
      v-else
      class="flex flex-wrap items-center justify-center gap-3 border-t border-border px-4 py-3 text-center text-sm text-muted"
    >
      <slot name="readonly">Você não pode escrever nesta conversa.</slot>
    </div>
  </div>
</template>
