<script setup lang="ts">
import { computed, ref, watch, nextTick, onBeforeUnmount, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import UpgradeNudge from '@/components/app/billing/UpgradeNudge.vue'
import { useTutorStore } from '@/stores/tutor'
import TutorIllustration from '@/components/app/illustrations/TutorIllustration.vue'
import ConversationList from '@/components/app/ConversationList.vue'
import TutorMessageContent from '@/components/app/TutorMessageContent.vue'
import type { AiModelOption } from '@/lib/api'
import { usePagePicker } from '@/composables/usePagePicker'

const GENERAL_SUGGESTIONS = [
  'Explique regra de três com um exemplo',
  'Resuma a Revolução Industrial em 5 tópicos',
  'Me dê 3 questões de genética com gabarito',
]

const PROVIDER_LABELS: Record<AiModelOption['provider'], string> = {
  groq: 'Groq',
  deepseek: 'DeepSeek',
}

const tutor = useTutorStore()
const route = useRoute()
// O tutor sabe em que tela o aluno está (o servidor só aceita as que conhece).
const currentPage = computed(() => (typeof route.name === 'string' ? route.name : undefined))

// Com contexto de estudo, as sugestões falam do assunto da sessão.
const suggestions = computed(() => {
  const context = tutor.active?.context ?? tutor.pendingContext
  if (!context) return GENERAL_SUGGESTIONS
  return [
    `Explique ${context.topic} com um exemplo resolvido`,
    `Qual o erro mais comum em ${context.topic}?`,
    `Me dê 3 questões de ${context.topic} com gabarito`,
  ]
})
const scroller = ref<HTMLElement | null>(null)
const input = ref<HTMLTextAreaElement | null>(null)

async function scrollToBottom(): Promise<void> {
  await nextTick()
  scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior: 'smooth' })
}

const PLAN_LABELS = { free: 'Gratuito', pro: 'Pro', apex: 'Apex' } as const
const planLabel = computed(() => (tutor.usage ? PLAN_LABELS[tutor.usage.plan] : ''))
const blocked = computed(() => tutor.usage?.allowed === false)
const usageTone = computed(() => {
  const percent = tutor.usage?.tokens.percent ?? 0
  if (percent >= 100) return { bar: 'bg-danger', text: 'font-semibold text-danger' }
  if (percent >= 80) return { bar: 'bg-amber-400', text: 'font-semibold text-amber-500' }
  return { bar: 'bg-accent', text: 'text-muted' }
})

// Contexto apontado na tela (estilo Vue DevTools): vai junto da próxima pergunta.
const selection = ref('')
const pagePicker = usePagePicker((text) => {
  selection.value = text
  void nextTick(() => input.value?.focus())
})

function togglePicker(): void {
  if (pagePicker.picking.value) pagePicker.stop()
  else pagePicker.start()
}

// Anexo do chat (BR-AI-015): o servidor lê o arquivo e devolve só o texto.
const fileInput = ref<HTMLInputElement | null>(null)

async function onFile(event: Event): Promise<void> {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (file && (await tutor.attach(file))) void nextTick(() => input.value?.focus())
}

function submit(): void {
  const text = tutor.draft
  if (!text.trim() || tutor.sending || blocked.value) return
  tutor.draft = ''
  const picked = selection.value
  selection.value = ''
  void tutor.send(text, picked || undefined, currentPage.value)
}

async function sendSuggestion(suggestion: string): Promise<void> {
  if (tutor.sending) return
  await tutor.send(suggestion, undefined, currentPage.value)
}

// Enter envia, Shift+Enter quebra linha.
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    submit()
  }
}

// Esc no histórico volta pra conversa; na conversa, fecha o drawer.
function handleEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (!expanded.value && tutor.view === 'history') tutor.view = 'chat'
  else tutor.close()
}

// Histórico: no expandido é uma coluna fixa (pode recolher); no modo
// estreito é um drawer por cima da conversa (tutor.view === 'history').
const historyColumn = ref(true)

function toggleHistory(): void {
  if (expanded.value) {
    historyColumn.value = !historyColumn.value
    saveSize()
  } else {
    tutor.view = tutor.view === 'history' ? 'chat' : 'history'
  }
}

const historyShown = computed(() =>
  expanded.value ? historyColumn.value : tutor.view === 'history',
)

watch(
  () => tutor.open,
  async (open) => {
    document.body.style.overflow = open ? 'hidden' : ''
    if (open) {
      window.addEventListener('keydown', handleEscape)
      await scrollToBottom()
      input.value?.focus()
    } else {
      window.removeEventListener('keydown', handleEscape)
    }
  },
  { immediate: true },
)

watch(() => [tutor.messages.length, tutor.sending, tutor.activeId], scrollToBottom)

// Ao voltar pra conversa (nova ou escolhida no histórico), foca o campo.
watch(
  () => tutor.view,
  async (view) => {
    if (view !== 'chat') return
    await scrollToBottom()
    input.value?.focus()
  },
)

// --- Largura ajustável e modo expandido ------------------------------------------
// Preferência local de quem está usando (lembrada entre visitas).
const SIZE_KEY = 'apex-student-chat-size'
const MIN_WIDTH = 360
const width = ref(440)
const expanded = ref(false)
const resizing = ref(false)
// No expandido o chat ocupa a área de conteúdo: abaixo do header e à direita
// da sidebar fixa do painel (quando ela existe na tela).
const leftOffset = ref(0)

try {
  const saved = JSON.parse(localStorage.getItem(SIZE_KEY) ?? 'null') as {
    width?: number
    expanded?: boolean
    history?: boolean
  } | null
  if (saved?.width) width.value = saved.width
  if (saved?.expanded) expanded.value = saved.expanded
  if (saved?.history === false) historyColumn.value = false
} catch {
  // sem preferência salva
}

function saveSize(): void {
  try {
    localStorage.setItem(
      SIZE_KEY,
      JSON.stringify({
        width: width.value,
        expanded: expanded.value,
        history: historyColumn.value,
      }),
    )
  } catch {
    // localStorage indisponível
  }
}

function measureSidebar(): void {
  const sidebar = document.querySelector<HTMLElement>('[data-app-sidebar]')
  const rect = sidebar?.getBoundingClientRect()
  leftOffset.value = rect && rect.width > 0 ? rect.right : 0
}

function maxWidth(): number {
  return Math.max(MIN_WIDTH, window.innerWidth - leftOffset.value - 80)
}

function toggleExpanded(): void {
  measureSidebar()
  expanded.value = !expanded.value
  tutor.view = 'chat'
  saveSize()
}

function startResize(event: PointerEvent): void {
  if (event.button !== 0) return
  measureSidebar()
  resizing.value = true
  ;(event.target as HTMLElement).setPointerCapture(event.pointerId)
}

function onResize(event: PointerEvent): void {
  if (!resizing.value) return
  width.value = Math.round(
    Math.min(maxWidth(), Math.max(MIN_WIDTH, window.innerWidth - event.clientX)),
  )
}

function stopResize(): void {
  if (!resizing.value) return
  resizing.value = false
  saveSize()
}

// Atalho de teclado na alça (acessibilidade): setas mudam 32px.
function onHandleKey(event: KeyboardEvent): void {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  measureSidebar()
  const delta = event.key === 'ArrowLeft' ? 32 : -32
  width.value = Math.min(maxWidth(), Math.max(MIN_WIDTH, width.value + delta))
  saveSize()
}

const panelStyle = computed(() =>
  expanded.value
    ? { top: 'var(--app-header-h, 101px)', left: `${leftOffset.value}px`, width: 'auto' }
    : { width: `${width.value}px` },
)

onMounted(() => window.addEventListener('resize', measureSidebar))
watch(
  () => tutor.open,
  (open) => {
    if (open) measureSidebar()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('resize', measureSidebar)
  window.removeEventListener('keydown', handleEscape)
  document.body.style.overflow = ''
})
</script>

<template>
  <div
    v-if="pagePicker.picking.value"
    data-picker-ignore
    role="status"
    class="fixed top-3 left-1/2 z-[2147483647] flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#0a1128] px-4 py-2 text-xs font-bold text-white shadow-xl"
  >
    <i class="bi bi-crosshair" aria-hidden="true" />
    Clique numa parte da página para dar contexto
    <!-- O chat some enquanto aponta (no celular ele cobre a tela): cancelar fica aqui. -->
    <button
      type="button"
      class="ml-1 cursor-pointer rounded-full bg-white/15 px-2.5 py-1 hover:bg-white/25"
      @click="pagePicker.stop()"
    >
      Cancelar (Esc)
    </button>
  </div>
  <Transition
    enter-active-class="transition-opacity duration-200"
    enter-from-class="opacity-0"
    leave-active-class="transition-opacity duration-200"
    leave-to-class="opacity-0"
  >
    <!-- Expandido não escurece nada: header e sidebar continuam usáveis. Ao apontar um
         contexto o fundo também sai: senão ele cobre a página e vira o único alvo do seletor. -->
    <div
      v-if="tutor.open && !expanded && !pagePicker.picking.value"
      class="fixed inset-0 z-[60] bg-black/50 backdrop-blur-[2px]"
      aria-hidden="true"
      @click="tutor.close()"
    />
  </Transition>

  <Transition
    enter-active-class="transition-transform duration-300 ease-out"
    enter-from-class="translate-x-full"
    leave-active-class="transition-transform duration-200 ease-in"
    leave-to-class="translate-x-full"
  >
    <aside
      v-if="tutor.open"
      class="fixed right-0 bottom-0 z-[61] flex max-w-full border-l border-border bg-surface shadow-2xl max-sm:!left-0 max-sm:!w-full"
      :class="[expanded ? 'z-[35] border-t' : 'top-0', { 'select-none': resizing }]"
      :style="[panelStyle, pagePicker.picking.value ? { visibility: 'hidden' } : {}]"
      role="dialog"
      :aria-modal="!expanded"
      aria-labelledby="tutor-title"
      data-picker-ignore
    >
      <!-- Alça pra arrastar a largura (só no modo lateral, a partir do tablet) -->
      <div
        v-if="!expanded"
        class="absolute inset-y-0 -left-1 z-10 hidden w-2 cursor-col-resize transition-colors hover:bg-accent/30 focus-visible:bg-accent/40 focus-visible:outline-none sm:block"
        :class="{ 'bg-accent/40': resizing }"
        role="separator"
        aria-orientation="vertical"
        aria-label="Ajustar largura do chat"
        :aria-valuenow="width"
        :aria-valuemin="MIN_WIDTH"
        tabindex="0"
        @pointerdown="startResize"
        @pointermove="onResize"
        @pointerup="stopResize"
        @pointercancel="stopResize"
        @keydown="onHandleKey"
      />
      <!-- Histórico como coluna fixa (chat expandido) -->
      <div
        v-if="expanded && historyColumn"
        class="hidden w-72 shrink-0 flex-col border-r border-border bg-bg/50 sm:flex"
        aria-label="Histórico de conversas"
      >
        <ConversationList />
      </div>

      <!-- Coluna da conversa -->
      <div class="relative flex min-w-0 flex-1 flex-col">
        <header class="flex items-center gap-2 border-b border-border px-3 py-3 sm:px-4">
          <button
            type="button"
            class="grid h-9 w-9 flex-none cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            :class="{ 'bg-surface-2 text-text': historyShown }"
            :aria-label="historyShown ? 'Esconder conversas' : 'Mostrar conversas'"
            :title="historyShown ? 'Esconder conversas' : 'Conversas e arquivadas'"
            :aria-pressed="historyShown"
            @click="toggleHistory"
          >
            <i
              class="bi"
              :class="
                expanded
                  ? historyColumn
                    ? 'bi-layout-sidebar-inset'
                    : 'bi-layout-sidebar'
                  : 'bi-clock-history'
              "
              aria-hidden="true"
            />
          </button>
          <span
            class="grid h-9 w-9 flex-none place-items-center rounded-xl bg-gradient-to-br from-accent to-accent-3 text-base text-on-accent shadow-sm"
            aria-hidden="true"
          >
            <i class="bi bi-stars" />
          </span>
          <div class="min-w-0 flex-1">
            <h2 id="tutor-title" class="truncate text-sm font-extrabold text-text">
              {{ tutor.active?.title || 'Nova conversa' }}
            </h2>
            <p class="truncate text-[length:calc(11px*var(--font-scale,1))] text-muted">
              Tutor IA · respostas podem conter erros
            </p>
          </div>
          <button
            v-if="tutor.active || tutor.pendingContext"
            type="button"
            class="grid h-9 w-9 flex-none cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            title="Nova conversa"
            aria-label="Nova conversa"
            @click="tutor.newConversation()"
          >
            <i class="bi bi-pencil-square" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="hidden h-9 w-9 flex-none cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text sm:grid"
            :aria-label="expanded ? 'Voltar pro painel lateral' : 'Expandir chat'"
            :title="expanded ? 'Voltar pro painel lateral' : 'Expandir chat'"
            :aria-pressed="expanded"
            @click="toggleExpanded"
          >
            <i
              class="bi"
              :class="expanded ? 'bi-arrows-angle-contract' : 'bi-arrows-angle-expand'"
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            class="grid h-9 w-9 flex-none cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            aria-label="Fechar"
            @click="tutor.close()"
          >
            <i class="bi bi-x-lg" aria-hidden="true" />
          </button>
        </header>

        <UpgradeNudge reason="tutor" class="m-3" />

        <!-- Contexto da conversa (aberta a partir de uma sessão de estudo) -->
        <div
          v-if="tutor.active?.context || tutor.pendingContext"
          class="flex items-center gap-2 border-b border-border bg-bg/60 px-5 py-2 text-xs text-muted"
        >
          <i class="bi bi-book text-accent" aria-hidden="true" />
          <span class="truncate"
            >Estudando
            <strong class="text-text">{{
              (tutor.active?.context ?? tutor.pendingContext)!.topic
            }}</strong>
            · {{ (tutor.active?.context ?? tutor.pendingContext)!.discipline }}</span
          >
        </div>

        <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          <div :class="{ 'mx-auto max-w-3xl': expanded }">
            <div v-if="!tutor.messages.length" class="flex flex-col items-center pt-4 text-center">
              <TutorIllustration class="w-56" />
              <h3 class="mt-4 text-lg font-extrabold text-text">No que posso te ajudar?</h3>
              <p class="mt-1 max-w-[300px] text-sm text-muted">
                Tire dúvidas, peça resumos ou exercícios sobre qualquer matéria.
              </p>
              <div class="mt-5 flex w-full flex-col gap-2">
                <button
                  v-for="suggestion in suggestions"
                  :key="suggestion"
                  type="button"
                  class="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-bg px-4 py-3 text-left text-sm font-semibold text-text transition hover:border-accent/50 hover:bg-surface-2"
                  :disabled="tutor.sending"
                  @click="sendSuggestion(suggestion)"
                >
                  <i class="bi bi-lightning-charge text-pop-2" aria-hidden="true" />
                  {{ suggestion }}
                </button>
              </div>
            </div>

            <ol v-else class="flex flex-col gap-4">
              <li
                v-for="message in tutor.messages"
                :key="message.id"
                class="flex"
                :class="message.role === 'user' ? 'justify-end' : 'justify-start'"
              >
                <div
                  class="min-w-0 max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]"
                  :class="
                    message.role === 'user'
                      ? 'rounded-br-md bg-accent text-on-accent'
                      : message.error
                        ? 'rounded-bl-md border border-danger/40 bg-danger/10 text-text'
                        : 'rounded-bl-md border border-border bg-bg text-text'
                  "
                >
                  <TutorMessageContent
                    v-if="message.role === 'assistant' && !message.error"
                    :content="message.content"
                  />
                  <p
                    v-if="message.selection"
                    class="mb-1.5 line-clamp-2 border-l-2 border-current/40 pl-2 text-xs opacity-80"
                  >
                    <i class="bi bi-crosshair" aria-hidden="true" /> {{ message.selection }}
                  </p>
                  <p v-if="message.role !== 'assistant' || message.error">{{ message.content }}</p>
                  <button
                    v-if="message.retry"
                    type="button"
                    class="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-danger/40 px-3 py-1 text-xs font-semibold text-text hover:bg-danger/10 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-50"
                    :disabled="tutor.sending"
                    data-testid="tutor-retry"
                    @click="tutor.retry(message.id)"
                  >
                    <i class="bi bi-arrow-clockwise" aria-hidden="true" />
                    Tentar de novo
                  </button>
                </div>
              </li>
              <li v-if="tutor.sending" class="flex justify-start" aria-live="polite">
                <div
                  class="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-border bg-bg px-4 py-3"
                >
                  <span class="sr-only">O tutor está escrevendo</span>
                  <span
                    class="h-2 w-2 animate-bounce rounded-full bg-accent [animation-delay:-0.3s]"
                  />
                  <span
                    class="h-2 w-2 animate-bounce rounded-full bg-accent [animation-delay:-0.15s]"
                  />
                  <span class="h-2 w-2 animate-bounce rounded-full bg-accent" />
                </div>
              </li>
            </ol>
          </div>
        </div>

        <form class="border-t border-border p-4" @submit.prevent="submit">
          <p
            v-if="tutor.error"
            role="alert"
            class="mb-2 flex items-center gap-1.5 text-xs font-semibold text-danger"
          >
            <i class="bi bi-exclamation-circle" aria-hidden="true" />
            <span class="min-w-0 flex-1">{{ tutor.error }}</span>
            <button
              v-if="tutor.startRetry"
              type="button"
              class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-danger/40 px-3 py-1 text-xs font-semibold text-text hover:bg-danger/10 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-50"
              :disabled="tutor.sending"
              data-testid="tutor-start-retry"
              @click="tutor.retryStart()"
            >
              <i class="bi bi-arrow-clockwise" aria-hidden="true" />
              Tentar de novo
            </button>
          </p>
          <p
            v-if="tutor.historyStatus === 'error'"
            role="status"
            class="mb-2 flex items-center gap-1.5 text-xs text-muted"
          >
            <i class="bi bi-cloud-slash text-accent" aria-hidden="true" />
            Não foi possível carregar o histórico agora — novas mensagens continuam sendo salvas na
            conta.
          </p>
          <div :class="{ 'mx-auto max-w-3xl': expanded }">
            <div
              v-if="selection"
              class="mb-2 flex items-start gap-2 rounded-xl border border-pop/50 bg-pop/10 px-3 py-2 text-xs text-text"
              data-testid="tutor-selection"
            >
              <i class="bi bi-crosshair mt-0.5 text-pop-2" aria-hidden="true" />
              <span class="min-w-0 flex-1">
                <span class="block font-bold">Contexto da página</span>
                <span class="line-clamp-2 text-muted">{{ selection }}</span>
              </span>
              <button
                type="button"
                class="cursor-pointer rounded-md p-1 text-muted hover:bg-surface-2 hover:text-text"
                aria-label="Remover o contexto da página"
                @click="selection = ''"
              >
                <i class="bi bi-x-lg" aria-hidden="true" />
              </button>
            </div>
            <div
              v-if="tutor.attachment || tutor.attaching"
              class="mb-2 flex items-start gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-text"
              data-testid="tutor-attachment"
              role="status"
            >
              <i
                class="bi mt-0.5 text-accent"
                :class="tutor.attaching ? 'bi-hourglass-split' : 'bi-paperclip'"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1">
                <template v-if="tutor.attaching">Lendo o arquivo…</template>
                <template v-else-if="tutor.attachment">
                  <span class="block truncate font-bold">{{ tutor.attachment.name }}</span>
                  <span class="block text-muted">
                    {{
                      tutor.attachment.truncated
                        ? 'Arquivo grande: o tutor vê só o começo.'
                        : 'O tutor usa este arquivo nas respostas desta conversa.'
                    }}
                  </span>
                </template>
              </span>
              <button
                v-if="tutor.attachment && !tutor.attaching"
                type="button"
                class="cursor-pointer rounded-md p-1 text-muted hover:bg-surface-2 hover:text-text"
                aria-label="Remover o anexo"
                @click="tutor.removeAttachment()"
              >
                <i class="bi bi-x-lg" aria-hidden="true" />
              </button>
            </div>
            <div
              class="flex items-end gap-2 rounded-2xl border border-border bg-bg p-2 transition focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15"
            >
              <textarea
                ref="input"
                v-model="tutor.draft"
                rows="1"
                placeholder="Pergunte qualquer coisa…"
                class="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-text outline-none [field-sizing:content] placeholder:text-muted/70"
                @keydown="onKeydown"
              />
              <input
                ref="fileInput"
                type="file"
                class="hidden"
                accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"
                data-testid="tutor-attach-input"
                @change="onFile"
              />
              <button
                type="button"
                class="grid h-10 w-10 flex-none cursor-pointer place-items-center rounded-xl border border-border text-muted transition hover:border-accent/50 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                :disabled="tutor.attaching || blocked"
                aria-label="Anexar PDF, DOCX, TXT, MD ou foto"
                title="Anexar arquivo ou foto"
                data-testid="tutor-attach"
                @click="fileInput?.click()"
              >
                <i class="bi bi-paperclip" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="grid h-10 w-10 flex-none cursor-pointer place-items-center rounded-xl border border-border text-muted transition hover:border-accent/50 hover:text-accent"
                :class="{ 'border-accent bg-accent/10 text-accent': pagePicker.picking.value }"
                :aria-pressed="pagePicker.picking.value"
                aria-label="Apontar uma parte da página para dar contexto"
                title="Apontar uma parte da página"
                data-testid="tutor-picker"
                @click="togglePicker"
              >
                <i class="bi bi-crosshair" aria-hidden="true" />
              </button>
              <button
                type="submit"
                class="grid h-10 w-10 flex-none cursor-pointer place-items-center rounded-xl bg-accent text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                :disabled="!tutor.draft.trim() || tutor.sending || blocked"
                aria-label="Enviar"
              >
                <i class="bi bi-send-fill" aria-hidden="true" />
              </button>
            </div>
            <label
              v-if="tutor.models.length"
              class="mt-2 flex items-center gap-2 text-[length:calc(11px*var(--font-scale,1))] text-muted"
            >
              Modelo
              <select
                v-model="tutor.model"
                class="min-w-0 flex-1 rounded-lg border border-border bg-bg px-2 py-1 text-xs text-text"
                data-testid="ai-model"
              >
                <option value="auto">Automático (escolhe pelo pedido)</option>
                <option
                  v-for="option in tutor.models"
                  :key="option.id"
                  :value="option.id"
                  :title="option.description"
                >
                  {{ option.label }} · {{ PROVIDER_LABELS[option.provider] }} ·
                  {{ option.creditMultiplier }}× tokens
                </option>
              </select>
            </label>
            <div v-if="tutor.usage" class="mt-2" data-testid="ai-usage">
              <div
                class="flex items-center justify-between text-[length:calc(10px*var(--font-scale,1))] text-muted"
              >
                <span>{{
                  tutor.usage.unlimited
                    ? 'Uso de IA no mês · sem limite (ADMIN) · cota do Apex'
                    : `Uso de IA no mês · plano ${planLabel}`
                }}</span>
                <span
                  :class="usageTone.text"
                  data-testid="ai-usage-percent"
                  :aria-label="`${tutor.usage.tokens.percent}% dos tokens do mês usados`"
                  >{{ tutor.usage.tokens.percent }}%</span
                >
              </div>
              <div
                class="mt-1 h-1.5 overflow-hidden rounded-full bg-border"
                role="progressbar"
                aria-label="Tokens de IA usados no mês"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="Math.min(100, tutor.usage.tokens.percent)"
              >
                <div
                  class="h-full rounded-full transition-all"
                  :class="usageTone.bar"
                  :style="{ width: `${Math.min(100, tutor.usage.tokens.percent)}%` }"
                />
              </div>
              <p
                v-if="tutor.usage.unlimited && tutor.usage.tokens.percent >= 100"
                role="status"
                class="mt-1.5 text-[length:calc(11px*var(--font-scale,1))] font-semibold text-danger"
                data-testid="ai-usage-admin-overage"
              >
                Já passamos {{ tutor.usage.tokens.percent - 100 }}% da cota mensal do Apex ({{
                  tutor.usage.tokens.used.toLocaleString('pt-BR')
                }}
                de {{ tutor.usage.tokens.limit.toLocaleString('pt-BR') }} tokens).
              </p>
              <p
                v-if="tutor.usage.blockedReason"
                role="status"
                class="mt-1.5 text-[length:calc(11px*var(--font-scale,1))] text-danger"
              >
                {{
                  tutor.usage.blockedReason === 'DAILY_QUESTIONS'
                    ? 'Limite de perguntas de hoje atingido.'
                    : 'Tokens do mês esgotados.'
                }}
              </p>
              <p
                v-else-if="tutor.usage.warning"
                role="status"
                class="mt-1.5 text-[length:calc(11px*var(--font-scale,1))] text-amber-500"
              >
                Você já usou {{ tutor.usage.tokens.percent }}% dos tokens deste mês.
              </p>
              <p
                v-if="tutor.usage.questions.limitPerDay !== null"
                class="mt-1 text-[length:calc(10px*var(--font-scale,1))] text-muted"
              >
                Perguntas hoje: {{ tutor.usage.questions.usedToday }} de
                {{ tutor.usage.questions.limitPerDay }}
              </p>
            </div>
            <p class="mt-2 text-center text-[length:calc(10px*var(--font-scale,1))] text-muted">
              O tutor lembra das mensagens recentes desta conversa.
            </p>
          </div>
        </form>

        <!-- Histórico como drawer por cima da conversa (modo estreito) -->
        <Transition
          enter-active-class="transition duration-200 ease-out"
          enter-from-class="opacity-0"
          leave-active-class="transition duration-150 ease-in"
          leave-to-class="opacity-0"
        >
          <div v-if="!expanded && tutor.view === 'history'" class="absolute inset-0 z-20 flex">
            <div
              class="flex w-[86%] max-w-[330px] flex-col border-r border-border bg-surface shadow-2xl"
              aria-label="Histórico de conversas"
            >
              <div class="flex items-center justify-between border-b border-border px-4 py-3">
                <p class="text-sm font-extrabold text-text">Conversas</p>
                <button
                  type="button"
                  class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
                  aria-label="Fechar conversas"
                  @click="tutor.view = 'chat'"
                >
                  <i class="bi bi-x-lg" aria-hidden="true" />
                </button>
              </div>
              <ConversationList />
            </div>
            <div class="flex-1 bg-black/30" aria-hidden="true" @click="tutor.view = 'chat'" />
          </div>
        </Transition>
      </div>
    </aside>
  </Transition>
</template>
