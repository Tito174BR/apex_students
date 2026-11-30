<script setup lang="ts">
// Feedback do beta (BR-BETA-001): tipo, texto e a página onde a pessoa estava.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ApiError, api, type FeedbackCategory } from '@/lib/api'
import { useUiStore } from '@/stores/ui'

const MIN = 5
const MAX = 2000

const ui = useUiStore()
const route = useRoute()
const category = ref<FeedbackCategory>('sugestao')
const message = ref('')
const sending = ref(false)
const error = ref('')
const sent = ref(false)
const textarea = ref<HTMLTextAreaElement | null>(null)

const CATEGORIES: { id: FeedbackCategory; label: string; icon: string }[] = [
  { id: 'bug', label: 'Algo quebrou', icon: 'bi-bug' },
  { id: 'sugestao', label: 'Sugestão', icon: 'bi-lightbulb' },
  { id: 'elogio', label: 'Elogio', icon: 'bi-heart' },
  { id: 'outro', label: 'Outro', icon: 'bi-chat-dots' },
]

const valid = computed(() => message.value.trim().length >= MIN && message.value.length <= MAX)

// Sem Tailwind de propósito: este modal abre também nas páginas públicas, onde só o CSS comum
// (main.css) está carregado. A foco volta para quem abriu ao fechar, e Esc fecha de qualquer ponto.
let opener: HTMLElement | null = null

function onKeydown(event: KeyboardEvent): void {
  if (ui.feedbackOpen && event.key === 'Escape') ui.closeFeedback()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

watch(
  () => ui.feedbackOpen,
  async (open) => {
    if (!open) {
      opener?.focus?.()
      opener = null
      return
    }
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    category.value = ui.feedbackDraft?.category ?? 'sugestao'
    message.value = ui.feedbackDraft?.message ?? ''
    error.value = ''
    sent.value = false
    await nextTick()
    textarea.value?.focus()
  },
)

async function submit(): Promise<void> {
  if (!valid.value || sending.value) return
  sending.value = true
  error.value = ''
  try {
    await api.sendFeedback({
      category: category.value,
      message: message.value,
      page: route.path,
    })
    sent.value = true
  } catch (failure) {
    error.value =
      failure instanceof ApiError && failure.status < 500
        ? failure.message
        : 'Não foi possível enviar agora. Tente de novo em instantes.'
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div
    v-if="ui.feedbackOpen"
    class="fb-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="feedback-title"
    data-testid="feedback-modal"
    @mousedown.self="ui.closeFeedback()"
  >
    <div class="fb-panel">
      <button type="button" class="fb-close" aria-label="Fechar" @click="ui.closeFeedback()">
        <i class="bi bi-x-lg" aria-hidden="true" />
      </button>

      <template v-if="!sent">
        <h2 id="feedback-title" class="fb-title">
          <span class="fb-icon" aria-hidden="true"><i class="bi bi-chat-heart-fill" /></span>
          Conte o que você achou
        </h2>
        <p class="fb-lead">
          O Apex Student está em beta e o que você escrever chega direto para a equipe.
        </p>

        <form class="fb-form" @submit.prevent="submit">
          <fieldset class="fb-types">
            <legend class="fb-label">Tipo de feedback</legend>
            <label
              v-for="item in CATEGORIES"
              :key="item.id"
              class="fb-type"
              :class="{ active: category === item.id }"
            >
              <input v-model="category" type="radio" name="feedback-category" :value="item.id" />
              <i :class="['bi', item.icon]" aria-hidden="true" />
              {{ item.label }}
            </label>
          </fieldset>

          <div>
            <label class="fb-label" for="feedback-message">Sua mensagem</label>
            <textarea
              id="feedback-message"
              ref="textarea"
              v-model="message"
              class="fb-textarea"
              rows="5"
              :maxlength="MAX"
              aria-describedby="feedback-count feedback-privacy"
              placeholder="O que aconteceu? O que poderia ser melhor?"
            />
            <p id="feedback-count" class="fb-count">{{ message.length }}/{{ MAX }}</p>
          </div>

          <p v-if="error" role="alert" class="fb-error" data-testid="feedback-error">
            {{ error }}
          </p>
          <p id="feedback-privacy" class="fb-note">
            Enviamos junto a página em que você está e o seu navegador, só para entender o problema.
            Não escreva senhas nem dados pessoais.
          </p>
          <div class="fb-actions">
            <button type="submit" class="primary-button compact" :disabled="!valid || sending">
              {{ sending ? 'Enviando…' : 'Enviar' }}
            </button>
            <button type="button" class="secondary-button compact" @click="ui.closeFeedback()">
              Cancelar
            </button>
          </div>
        </form>
      </template>

      <div v-else role="status">
        <i class="bi bi-check-circle-fill fb-done-icon" aria-hidden="true" />
        <h2 id="feedback-title" class="fb-title fb-done" data-testid="feedback-done">Obrigado!</h2>
        <p class="fb-lead">
          Recebemos seu feedback. Ele ajuda a melhorar o Apex Student para todo mundo.
        </p>
        <button
          type="button"
          class="primary-button compact fb-done-button"
          @click="ui.closeFeedback()"
        >
          Fechar
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fb-backdrop {
  position: fixed;
  z-index: 130;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  overflow-y: auto;
  background: color-mix(in srgb, var(--backdrop) 60%, transparent);
  backdrop-filter: blur(4px);
}

.fb-panel {
  position: relative;
  width: min(460px, 100%);
  /* Cabe no celular: o painel rola por dentro e o botão de enviar fica alcançável. */
  max-height: calc(100dvh - 1.5rem);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 26px 24px 22px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 30px 90px color-mix(in srgb, var(--backdrop) 45%, transparent);
}

.fb-close {
  position: absolute;
  top: 14px;
  right: 14px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--muted);
  cursor: pointer;
}

.fb-close:hover {
  color: var(--text);
}

.fb-title {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-right: 40px;
  font-size: calc(20px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: -0.02em;
}

.fb-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
}

.fb-lead {
  margin-top: 6px;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
  line-height: 1.5;
}

.fb-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 18px;
}

.fb-types {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  min-width: 0;
  border: 0;
}

.fb-label {
  display: block;
  margin-bottom: 6px;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
}

.fb-types .fb-label {
  grid-column: 1 / -1;
  margin-bottom: 0;
  padding: 0;
}

.fb-type {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
  font-weight: 700;
  cursor: pointer;
}

.fb-type input {
  position: absolute;
  opacity: 0;
  inset: 0;
  cursor: pointer;
}

.fb-type:hover {
  color: var(--text);
}

.fb-type.active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
}

.fb-type:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.fb-textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: calc(14px * var(--font-scale, 1));
  line-height: 1.5;
  resize: vertical;
  min-height: 120px;
}

.fb-textarea:focus-visible {
  border-color: var(--accent);
  outline: 2px solid color-mix(in srgb, var(--accent) 35%, transparent);
  outline-offset: 1px;
}

.fb-count {
  margin-top: 4px;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
  text-align: right;
}

.fb-note {
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  line-height: 1.5;
}

.fb-error {
  color: var(--danger);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 600;
}

.fb-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.fb-done-icon {
  color: var(--accent);
  font-size: calc(40px * var(--font-scale, 1));
}

.fb-done {
  margin-top: 10px;
}

.fb-done-button {
  margin-top: 20px;
}
</style>
