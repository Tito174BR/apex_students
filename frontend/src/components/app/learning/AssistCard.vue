<script lang="ts">
import { isPersonalTopicId } from '@/lib/personalTopics'
import { ref } from 'vue'

/** Quantos cartões estão gerando agora: a API aceita uma chamada de IA por conta de cada vez. */
const generating = ref(0)
</script>

<script setup lang="ts">
// Material de apoio gerado pelo tutor dentro de uma etapa. É opcional: a
// etapa sempre pode ser feita só com o material do próprio estudante, então
// a indisponibilidade da IA vira um aviso, não um bloqueio.
import { computed } from 'vue'
import HeartsBadge from './HeartsBadge.vue'
import TutorMessageContent from '@/components/app/TutorMessageContent.vue'
import { ApiError, api, isEmailNotVerified } from '@/lib/api'
import { useHeartsStore } from '@/stores/hearts'
import type { AssistKind } from '@/types/api'

const props = defineProps<{
  kind: AssistKind
  topic: string
  discipline: string
  topicId?: string
}>()
const content = defineModel<string | undefined>('content')

const COPY: Record<AssistKind, { title: string; hint: string; action: string }> = {
  THEORY: {
    title: 'Explicação do tutor',
    hint: 'Monte o seu esqueleto primeiro e use a explicação pra conferir.',
    action: 'Gerar explicação',
  },
  EXAMPLES: {
    title: 'Exemplos do tutor',
    hint: 'Pense nos seus exemplos antes; depois compare com os do tutor.',
    action: 'Gerar exemplos',
  },
  QUESTIONS: {
    title: 'Questões do tutor',
    hint: 'Sem questões do seu material? O tutor cria 5 com gabarito.',
    action: 'Gerar questões',
  },
  FLASHCARDS: {
    title: 'Flashcards do tutor',
    hint: 'O tutor sugere cartões; você escolhe quais salvar.',
    action: 'Sugerir flashcards',
  },
}

const copy = computed(() => COPY[props.kind])
const loading = ref(false)
/** Outro cartão gerando: espera, em vez de levar um 429 da API. */
const waitingOther = computed(() => generating.value > 0 && !loading.value)
const hearts = useHeartsStore()
/** Só a geração de questões gasta coração. */
const spendsHeart = computed(() => props.kind === 'QUESTIONS')
const noHearts = computed(() => spendsHeart.value && hearts.empty)
const failed = ref(false)
/** Outra geração desta conta ainda está em andamento (ex.: em outra aba). */
const inProgress = ref(false)
/** Mensagem do servidor quando o plano barrou o uso (cota diária ou tokens do mês). */
const limitMessage = ref('')
/** O bloqueio é por e-mail não confirmado, não por limite de uso. */
const unverified = ref(false)
const showAnswers = ref(false)

// Questões chegam com o gabarito no fim; ele fica escondido até o estudante
// terminar de responder.
const parts = computed(() => {
  const text = content.value ?? ''
  if (props.kind !== 'QUESTIONS') return { body: text, answers: '' }
  const index = text.search(/gabarito\s*:/i)
  return index === -1
    ? { body: text, answers: '' }
    : { body: text.slice(0, index).trim(), answers: text.slice(index).trim() }
})

async function generate(): Promise<void> {
  loading.value = true
  generating.value += 1
  failed.value = false
  inProgress.value = false
  limitMessage.value = ''
  unverified.value = false
  showAnswers.value = false
  try {
    const response = await api.getLearningAssist({
      kind: props.kind,
      topic: props.topic,
      discipline: props.discipline,
      ...(props.topicId && isPersonalTopicId(props.topicId) ? { topicId: props.topicId } : {}),
    })
    content.value = response.content
    hearts.set(response.hearts)
  } catch (error) {
    if (isEmailNotVerified(error)) {
      limitMessage.value = error.message
      unverified.value = true
    } else if (error instanceof ApiError && error.code === 'AI_CALL_IN_PROGRESS') {
      inProgress.value = true
    } else if (
      error instanceof ApiError &&
      (error.code === 'AI_QUOTA_EXCEEDED' ||
        error.code === 'AI_HEARTS_EMPTY' ||
        error.code === 'STUDY_TIME_LIMIT')
    ) {
      limitMessage.value = error.message
      if (error.code === 'AI_HEARTS_EMPTY') void hearts.load()
    }
    failed.value = true
  } finally {
    loading.value = false
    generating.value -= 1
  }
}
</script>

<template>
  <section class="min-w-0 border-t border-border pt-5" :aria-label="copy.title">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h3 class="flex items-center gap-2 text-sm font-extrabold text-text">
          <i class="bi bi-stars text-accent" aria-hidden="true" /> {{ copy.title }}
        </h3>
        <p v-if="!content" class="mt-0.5 text-xs text-muted">{{ copy.hint }}</p>
      </div>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-bold text-accent transition hover:bg-accent/15 disabled:cursor-wait disabled:opacity-60"
        :disabled="loading || noHearts || waitingOther"
        @click="generate"
      >
        <i
          class="bi"
          :class="
            loading ? 'bi-arrow-repeat animate-spin' : content ? 'bi-arrow-clockwise' : 'bi-magic'
          "
          aria-hidden="true"
        />
        {{ loading ? 'Gerando…' : content ? 'Gerar de novo' : copy.action }}
      </button>
    </header>
    <p v-if="spendsHeart" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <HeartsBadge />
      <span class="text-[length:calc(11px*var(--font-scale,1))] text-muted"
        >Gerar questões gasta 1 coração.</span
      >
    </p>

    <p
      v-if="failed"
      class="mt-3 flex items-start gap-2 rounded-xl border border-border bg-surface px-3.5 py-3 text-xs text-muted"
      role="status"
    >
      <i
        :class="limitMessage || inProgress ? 'bi bi-hourglass-split' : 'bi bi-wifi-off'"
        class="mt-px text-sm text-accent"
        aria-hidden="true"
      />
      <template v-if="inProgress">
        Já há uma resposta do tutor sendo gerada. Espere terminar e tente de novo.
      </template>
      <template v-else-if="limitMessage">
        {{ limitMessage }} Siga com o seu material; o limite renova e o plano Pro não tem limite
        diário.
      </template>
      <template v-else>
        O tutor está indisponível agora. Siga com o seu material — dá pra tentar de novo depois.
      </template>
    </p>

    <div v-if="loading" class="mt-4 space-y-2" aria-hidden="true">
      <div class="h-3 w-11/12 animate-pulse rounded bg-surface-2" />
      <div class="h-3 w-9/12 animate-pulse rounded bg-surface-2" />
      <div class="h-3 w-10/12 animate-pulse rounded bg-surface-2" />
    </div>

    <template v-else-if="content">
      <div class="mt-4 min-w-0 text-sm text-text" data-testid="assist-body">
        <TutorMessageContent :content="parts.body" />
      </div>
      <div v-if="parts.answers" class="mt-4">
        <button
          v-if="!showAnswers"
          type="button"
          class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-bold text-text transition hover:border-accent/50"
          @click="showAnswers = true"
        >
          <i class="bi bi-eye" aria-hidden="true" /> Mostrar gabarito
        </button>
        <div
          v-else
          class="min-w-0 border-l-2 border-accent/50 pl-4 text-sm text-text"
          data-testid="assist-answers"
        >
          <TutorMessageContent :content="parts.answers" />
        </div>
      </div>
    </template>
  </section>
</template>
