<script setup lang="ts">
// Conteúdo de cada tipo de etapa da sessão. O roteiro (quais etapas, em que
// ordem, quanto tempo) vem do backend; aqui só há a interface de cada tipo.
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import GuidedStudy from './GuidedStudy.vue'
import AssistCard from './AssistCard.vue'
import BreakTimer from './BreakTimer.vue'
import { useLearningStore, type ErrorType } from '@/stores/learning'
import { useTutorStore } from '@/stores/tutor'
import type { SessionStep } from '@/types/api'

const props = defineProps<{ topicId: string; step: SessionStep }>()

const learning = useLearningStore()
const session = computed(() => learning.sessions[props.topicId]!)

const ERROR_TYPES: { id: ErrorType; label: string }[] = [
  { id: 'nao-sabia', label: 'Não sabia' },
  { id: 'interpretei', label: 'Interpretei errado' },
  { id: 'distracao', label: 'Distração' },
  { id: 'chute', label: 'Chute' },
]

// Da 2ª sessão em diante o plano tem o aquecimento: o estudo guiado parte do questionário dele.
const recallQuizId = computed(() => {
  const recall = session.value.plan.steps.find((s) => s.kind === 'RECALL')
  return recall ? (session.value.notes[`${recall.id}:quiz`] ?? '') : ''
})
const remembered = computed({
  get: () => session.value.notes[`${props.step.id}:lembra`] ?? '',
  set: (value: string) => {
    session.value.notes[`${props.step.id}:lembra`] = value
  },
})
const doubts = computed({
  get: () => session.value.notes[`${props.step.id}:duvida`] ?? '',
  set: (value: string) => {
    session.value.notes[`${props.step.id}:duvida`] = value
  },
})
const tutor = useTutorStore()
function askTutorAboutDoubts(): void {
  tutor.openWithDraft(
    `Estou revisando ${props.step.topic.topic} e ainda tenho dúvida em: ${doubts.value.trim()}`,
    {
      topicId: props.step.topic.id,
      topic: props.step.topic.topic,
      discipline: props.step.topic.discipline,
    },
  )
}

const note = computed({
  get: () => session.value.notes[props.step.id] ?? '',
  set: (value: string) => {
    session.value.notes[props.step.id] = value
  },
})

const assist = computed({
  get: () => session.value.assists[props.step.id],
  set: (value: string | undefined) => {
    if (value !== undefined) session.value.assists[props.step.id] = value
  },
})

// Autoexplicação (opcional): explicar o raciocínio de uma questão com as
// próprias palavras — docs/pedagogia/tecnicas.md. Fica nas anotações da sessão.
const reasoning = computed({
  get: () => session.value.notes[`${props.step.id}:raciocinio`] ?? '',
  set: (value: string) => {
    session.value.notes[`${props.step.id}:raciocinio`] = value
  },
})

const dueTopics = computed(() =>
  learning
    .dueReviewIds(new Date())
    .filter((id) => id !== props.topicId)
    .map((id) => learning.topics[id])
    .filter((t) => t !== undefined),
)

function topicPath(id: string): string {
  const [disciplineId, slug] = id.split(':')
  return `/aprender/${disciplineId}/${slug}`
}

const field =
  'w-full rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-text outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15'
const label = 'mb-1.5 block text-xs font-extrabold tracking-wide text-muted uppercase'
</script>

<template>
  <!-- Aquecimento (2ª sessão em diante): questionário sobre o que já foi estudado + o que lembra + dúvidas -->
  <div v-if="step.kind === 'RECALL'" class="space-y-8">
    <GuidedStudy
      :key="step.id"
      practice
      recall
      :topic-id="topicId"
      :step-id="step.id"
      :topic="step.topic"
    />

    <section :aria-labelledby="`remember-title-${step.id}`" data-testid="recall-remember">
      <h3 :id="`remember-title-${step.id}`" class="text-base font-extrabold text-text">
        O que mais você lembra?
      </h3>
      <label :for="`remember-${step.id}`" class="mt-1 block text-sm text-muted">
        Sem consultar nada: escreva, com as suas palavras, o que lembra de {{ step.topic.topic }}
        além das perguntas.
      </label>
      <textarea
        :id="`remember-${step.id}`"
        v-model="remembered"
        rows="5"
        :class="[field, 'mt-3']"
        placeholder="Conceitos, exemplos, passos…"
      />
    </section>

    <section :aria-labelledby="`doubt-title-${step.id}`" data-testid="recall-doubt">
      <h3 :id="`doubt-title-${step.id}`" class="text-base font-extrabold text-text">
        O que ainda tem dúvida ou não entendeu?
      </h3>
      <label :for="`doubt-${step.id}`" class="mt-1 block text-sm text-muted">
        Anote sem medo: é daqui que sai o que revisar e o que perguntar ao tutor.
      </label>
      <textarea
        :id="`doubt-${step.id}`"
        v-model="doubts"
        rows="4"
        :class="[field, 'mt-3']"
        placeholder="Ainda não ficou claro…"
      />
      <button
        v-if="doubts.trim()"
        type="button"
        class="secondary-button compact mt-3"
        data-testid="recall-ask-tutor"
        @click="askTutorAboutDoubts"
      >
        <i class="bi bi-chat-dots" aria-hidden="true" /> Tirar essas dúvidas com o tutor
      </button>
    </section>
  </div>

  <!-- Estudo guiado: questionário sobre o assunto + aula focada no que errou (BR-STUDY-013) -->
  <GuidedStudy
    v-else-if="step.kind === 'GUIDED_STUDY'"
    :key="step.id"
    :follow-quiz-id="recallQuizId"
    :topic-id="topicId"
    :step-id="step.id"
    :topic="step.topic"
  />

  <!-- Teoria: esqueleto conceito → exemplo → erro comum -->
  <div v-else-if="step.kind === 'THEORY'" class="space-y-5">
    <div class="grid gap-4 md:grid-cols-3">
      <div>
        <label :for="`concept-${step.id}`" :class="label">1 · Conceito</label>
        <textarea
          :id="`concept-${step.id}`"
          v-model="session.skeleton.concept"
          rows="6"
          :class="field"
          placeholder="O que é, com as suas palavras."
        />
      </div>
      <div>
        <label :for="`example-${step.id}`" :class="label">2 · Exemplo</label>
        <textarea
          :id="`example-${step.id}`"
          v-model="session.skeleton.example"
          rows="6"
          :class="field"
          placeholder="Um caso resolvido."
        />
      </div>
      <div>
        <label :for="`pitfall-${step.id}`" :class="label">3 · Erro comum</label>
        <textarea
          :id="`pitfall-${step.id}`"
          v-model="session.skeleton.pitfall"
          rows="6"
          :class="field"
          placeholder="Onde é fácil errar."
        />
      </div>
    </div>
    <AssistCard
      v-model:content="assist"
      kind="THEORY"
      :topic="step.topic.topic"
      :discipline="step.topic.discipline"
      :topic-id="step.topic.id"
    />
  </div>

  <!-- Exemplos práticos -->
  <div v-else-if="step.kind === 'EXAMPLES'" class="space-y-5">
    <div>
      <label :for="`note-${step.id}`" :class="label">Seus exemplos</label>
      <textarea
        :id="`note-${step.id}`"
        v-model="note"
        rows="6"
        :class="field"
        placeholder="Onde esse assunto aparece na vida real, no trabalho ou na prova?"
      />
    </div>
    <AssistCard
      v-model:content="assist"
      kind="EXAMPLES"
      :topic="step.topic.topic"
      :discipline="step.topic.discipline"
      :topic-id="step.topic.id"
    />
  </div>

  <!-- Pausa -->
  <BreakTimer v-else-if="step.kind === 'BREAK'" :key="step.id" :minutes="step.minMinutes" />

  <!-- Questões: bloco corrigido pelo servidor, e autoexplicação -->
  <div v-else-if="step.kind === 'QUESTIONS'" class="space-y-8">
    <GuidedStudy
      :key="step.id"
      practice
      :topic-id="topicId"
      :step-id="step.id"
      :topic="step.topic"
    />

    <!-- Autoexplicação (opcional), sempre à vista -->
    <section :aria-labelledby="`reasoning-title-${step.id}`" data-testid="self-explanation">
      <h3 :id="`reasoning-title-${step.id}`" class="text-base font-extrabold text-text">
        <i class="bi bi-chat-square-quote mr-1 text-accent" aria-hidden="true" />
        Explique seu raciocínio
        <span class="text-sm font-semibold text-muted">(opcional)</span>
      </h3>
      <label :for="`reasoning-${step.id}`" class="mt-1 block text-sm text-muted">
        Escolha uma questão e explique, com suas palavras, por que a resposta certa é a certa.
        Explicar o próprio raciocínio ajuda a fixar e mostra onde ainda falta clareza.
      </label>
      <textarea
        :id="`reasoning-${step.id}`"
        v-model="reasoning"
        rows="4"
        :class="[field, 'mt-3']"
        placeholder="Na questão 2, a resposta é B porque…"
      />
    </section>
  </div>

  <!-- Correção ativa e caderno de erros: um cartão por questão errada -->
  <div
    v-else-if="step.kind === 'CORRECTION' || step.kind === 'ERROR_LOG'"
    :class="step.kind === 'ERROR_LOG' ? 'grid gap-4 md:grid-cols-2' : 'space-y-4'"
  >
    <div
      v-if="!session.errors.length"
      class="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border px-6 py-10 text-center md:col-span-2"
    >
      <i class="bi bi-patch-check text-3xl text-grow" aria-hidden="true" />
      <p class="text-sm font-bold text-text">Nada para corrigir por enquanto</p>
      <p class="max-w-sm text-xs text-muted">
        Os erros e os acertos no chute dos blocos de questões aparecem aqui sozinhos. Se não houve
        nenhum, siga para a próxima etapa.
      </p>
    </div>

    <article
      v-for="(error, index) in session.errors"
      :key="error.id"
      :class="
        step.kind === 'ERROR_LOG'
          ? 'flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5'
          : 'border-b border-border pb-6 last:border-b-0'
      "
      :data-testid="`error-${step.kind === 'ERROR_LOG' ? 'card' : 'item'}`"
    >
      <p
        class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
      >
        <template v-if="error.answeredCorrectly">Acerto no chute</template>
        <template v-else>Erro {{ index + 1 }}</template>
      </p>
      <!-- Chute não é falha: é algo que ainda não virou certeza. -->
      <p v-if="error.answeredCorrectly" class="mt-1 text-xs text-muted">
        Você acertou, mas não tinha certeza. Vale registrar a regra para que da próxima vez seja
        certeza.
      </p>
      <!-- Enunciado como foi feito (vem do questionário); sem ele, a pessoa anota abaixo. -->
      <p
        v-if="step.kind === 'CORRECTION' && error.given && error.question"
        class="mt-3 rounded-xl border border-border bg-surface-2/50 px-3 py-2 text-sm text-text"
        data-testid="error-question"
      >
        <span
          class="block text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
          >Questão</span
        >
        {{ error.question }}
      </p>
      <!-- O que a pessoa respondeu e o que era certo (vem do questionário corrigido no servidor). -->
      <dl
        v-if="step.kind === 'CORRECTION' && (error.given || error.correctAnswer)"
        class="mt-3 grid gap-2 sm:grid-cols-2"
        data-testid="error-answers"
      >
        <div
          v-if="!error.answeredCorrectly"
          class="rounded-xl border border-danger/30 bg-danger/5 px-3 py-2"
        >
          <dt
            class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-danger uppercase"
          >
            Sua resposta
          </dt>
          <dd class="mt-0.5 text-sm text-text">{{ error.given }}</dd>
        </div>
        <div class="rounded-xl border border-grow/30 bg-grow/5 px-3 py-2">
          <dt
            class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-grow uppercase"
          >
            {{ error.answeredCorrectly ? 'Você acertou (no chute)' : 'Resposta correta' }}
          </dt>
          <dd class="mt-0.5 text-sm text-text">{{ error.correctAnswer }}</dd>
        </div>
      </dl>
      <template v-if="step.kind === 'CORRECTION'">
        <template v-if="!error.given">
          <label :for="`q-${error.id}`" :class="[label, 'mt-3']">Qual era a questão?</label>
          <input
            :id="`q-${error.id}`"
            v-model="error.question"
            :class="field"
            placeholder="Ex: questão 3 — regra de três inversa"
          />
        </template>
        <label :for="`why-${error.id}`" :class="[label, 'mt-3']">{{
          error.answeredCorrectly ? 'Por que eu não tinha certeza?' : 'Por que errei?'
        }}</label>
        <textarea
          :id="`why-${error.id}`"
          v-model="error.why"
          rows="3"
          :class="field"
          :placeholder="
            error.answeredCorrectly
              ? 'Entre quais alternativas fiquei em dúvida?'
              : 'Qual alternativa me enganou e por quê?'
          "
        />
      </template>
      <template v-else>
        <p class="mt-1 text-sm font-bold text-text">
          {{ error.question || 'Questão sem descrição' }}
        </p>
        <p v-if="error.correctAnswer" class="mt-2 text-xs text-muted">
          <span class="font-bold text-grow">Certa:</span> {{ error.correctAnswer }}
          <template v-if="error.given && !error.answeredCorrectly">
            · <span class="font-bold text-danger">Você:</span> {{ error.given }}</template
          >
        </p>
        <label :for="`rule-${error.id}`" :class="[label, 'mt-3']">Regra certa</label>
        <input
          :id="`rule-${error.id}`"
          v-model="error.rule"
          :class="field"
          placeholder="O que eu deveria ter aplicado"
        />
        <p :class="[label, 'mt-3']">Tipo de erro</p>
        <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo de erro">
          <button
            v-for="type in ERROR_TYPES"
            :key="type.id"
            type="button"
            role="radio"
            :aria-checked="error.type === type.id"
            class="cursor-pointer rounded-full border px-3 py-1.5 text-xs font-bold transition"
            :class="
              error.type === type.id
                ? 'border-accent bg-accent/12 text-accent'
                : 'border-border text-muted hover:text-text'
            "
            @click="error.type = type.id"
          >
            {{ type.label }}
          </button>
        </div>
      </template>
    </article>
  </div>

  <!-- Revisão espaçada de assuntos vencidos -->
  <div v-else-if="step.kind === 'SPACED_REVIEW'" class="space-y-4">
    <ul v-if="dueTopics.length" class="grid gap-2 sm:grid-cols-2">
      <li v-for="topic in dueTopics" :key="topic.id">
        <RouterLink
          :to="topicPath(topic.id)"
          class="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-text no-underline transition hover:border-accent/50"
        >
          <i class="bi bi-arrow-repeat text-accent" aria-hidden="true" />
          <span class="min-w-0">
            <span class="block truncate text-sm font-bold">{{ topic.topic }}</span>
            <span class="block truncate text-xs text-muted">{{ topic.discipline }}</span>
          </span>
        </RouterLink>
      </li>
    </ul>
    <label :for="`note-${step.id}`" :class="label">Anotações da revisão</label>
    <textarea
      :id="`note-${step.id}`"
      v-model="note"
      rows="5"
      :class="field"
      placeholder="O que você lembrou sem olhar? O que precisou consultar?"
    />
  </div>
</template>
