<script setup lang="ts">
// Fixar com flashcards (recuperação ativa + repetição espaçada, docs/pedagogia/tecnicas.md):
// a IA sugere cartões do assunto (do material do aluno, se for assunto pessoal); o aluno
// escolhe quais salvar. Limites e agendamento são do servidor.
import { computed, ref } from 'vue'
import { api, ApiError } from '@/lib/api'
import { parseFlashcardSuggestions, type SuggestedCard } from '@/lib/flashcardSuggestions'
import { isPersonalTopicId } from '@/lib/personalTopics'

const props = defineProps<{ topicId: string; topic: string; discipline: string }>()

const cards = ref<SuggestedCard[]>([])
const chosen = ref(new Set<number>())
const loading = ref(false)
const saving = ref(false)
const saved = ref(0)
const error = ref('')
const selectedCount = computed(() => chosen.value.size)

async function suggest(): Promise<void> {
  loading.value = true
  error.value = ''
  saved.value = 0
  try {
    const { content } = await api.getLearningAssist({
      kind: 'FLASHCARDS',
      topic: props.topic,
      discipline: props.discipline,
      ...(isPersonalTopicId(props.topicId) ? { topicId: props.topicId } : {}),
    })
    cards.value = parseFlashcardSuggestions(content)
    chosen.value = new Set(cards.value.map((_, index) => index))
    if (!cards.value.length) error.value = 'O tutor não sugeriu cartões desta vez. Tente de novo.'
  } catch (cause) {
    error.value =
      cause instanceof ApiError ? cause.message : 'Não foi possível sugerir cartões agora.'
  } finally {
    loading.value = false
  }
}

function toggle(index: number): void {
  const next = new Set(chosen.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  chosen.value = next
}

// Um por vez: o servidor pode recusar no meio (limite); os já salvos saem da lista.
async function save(): Promise<void> {
  saving.value = true
  error.value = ''
  const remaining: SuggestedCard[] = []
  try {
    for (const [index, card] of cards.value.entries()) {
      if (!chosen.value.has(index)) continue
      try {
        await api.createFlashcard({ ...card, discipline: props.discipline })
        saved.value += 1
      } catch (cause) {
        remaining.push(card)
        error.value = cause instanceof ApiError ? cause.message : 'Alguns cartões não foram salvos.'
      }
    }
  } finally {
    cards.value = remaining
    chosen.value = new Set(remaining.map((_, index) => index))
    saving.value = false
  }
}
</script>

<template>
  <section
    class="w-full max-w-2xl rounded-xl border border-border bg-bg p-4 text-left"
    aria-labelledby="flashcard-suggestions-title"
    data-testid="flashcard-suggestions"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="min-w-0">
        <h3 id="flashcard-suggestions-title" class="text-sm font-extrabold text-text">
          Fixe com flashcards
        </h3>
        <p class="text-xs text-muted">
          Cartões revisados nos dias certos seguram o que você estudou.
        </p>
      </div>
      <!-- Com cartões na lista, o botão principal é o de usar; sugerir de novo fica ao lado dele. -->
      <button
        v-if="!cards.length"
        type="button"
        class="cursor-pointer rounded-lg border border-accent px-3 py-1.5 text-xs font-bold text-accent disabled:cursor-wait disabled:opacity-60"
        :disabled="loading || saving"
        :aria-busy="loading"
        data-testid="flashcard-suggest"
        @click="suggest"
      >
        <i
          :class="[
            'bi',
            loading
              ? 'bi-arrow-repeat inline-block animate-spin motion-reduce:animate-none'
              : 'bi-magic',
          ]"
          aria-hidden="true"
        />
        {{ loading ? 'Sugerindo…' : saved ? 'Sugerir mais cartões' : 'Sugerir flashcards' }}
      </button>
    </div>

    <p v-if="saved" role="status" class="mt-3 text-xs font-bold text-grow">
      <i class="bi bi-check-circle-fill" aria-hidden="true" />
      {{ saved }} {{ saved === 1 ? 'cartão salvo' : 'cartões salvos' }} nos seus flashcards.
    </p>
    <p v-if="error" role="alert" class="mt-3 text-xs text-danger">{{ error }}</p>

    <template v-if="cards.length">
      <ul class="mt-3 space-y-2" aria-label="Cartões sugeridos">
        <li v-for="(card, index) in cards" :key="`${index}-${card.front}`">
          <label
            class="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 transition hover:border-accent/50"
          >
            <input
              type="checkbox"
              class="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
              :checked="chosen.has(index)"
              @change="toggle(index)"
            />
            <span class="min-w-0 break-words">
              <span class="block text-sm font-bold text-text">{{ card.front }}</span>
              <span class="mt-0.5 block text-sm text-muted">{{ card.back }}</span>
            </span>
          </label>
        </li>
      </ul>
      <div class="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-bold text-on-accent disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!selectedCount || saving"
          :aria-busy="saving"
          data-testid="flashcard-save"
          @click="save"
        >
          <i class="bi bi-check2-circle" aria-hidden="true" />
          {{
            saving
              ? 'Salvando…'
              : `Usar ${selectedCount} ${selectedCount === 1 ? 'cartão' : 'cartões'}`
          }}
        </button>
        <button
          type="button"
          class="cursor-pointer text-xs font-bold text-muted hover:text-text disabled:cursor-wait disabled:opacity-60"
          :disabled="loading || saving"
          data-testid="flashcard-suggest-again"
          @click="suggest"
        >
          <i class="bi bi-arrow-repeat" aria-hidden="true" /> Sugerir outros
        </button>
      </div>
    </template>
  </section>
</template>
