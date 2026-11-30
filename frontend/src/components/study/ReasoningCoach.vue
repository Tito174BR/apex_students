<script setup lang="ts">
import { computed, ref } from 'vue'
import { api } from '@/lib/api'
import type { ReasoningAnalysis, SocraticLadder, StoredMisconception } from '@/types/api'

const props = defineProps<{ conceptId?: string }>()

const question = ref('')
const studentReasoning = ref('')
const givenAnswer = ref('')
const correctAnswer = ref('')
const insight = ref<(ReasoningAnalysis & { misconception?: StoredMisconception }) | null>(null)
const ladder = ref<(SocraticLadder & { revealed: number }) | null>(null)
const loading = ref(false)
const error = ref('')
const validConceptId = computed(() =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    props.conceptId ?? '',
  ),
)
const ready = computed(
  () => question.value.trim().length > 0 && studentReasoning.value.trim().length >= 10,
)
const context = computed(() => ({
  question: question.value.trim(),
  studentReasoning: studentReasoning.value.trim(),
  ...(givenAnswer.value.trim() ? { givenAnswer: givenAnswer.value.trim() } : {}),
  ...(correctAnswer.value.trim() ? { correctAnswer: correctAnswer.value.trim() } : {}),
}))

async function analyze(): Promise<void> {
  await run(async () => {
    insight.value = await api.analyzeReasoning(context.value)
  })
}

async function confirm(): Promise<void> {
  if (!insight.value || !validConceptId.value || !props.conceptId) return
  await run(async () => {
    const misconception = await api.confirmMisconception({
      conceptId: props.conceptId!,
      description: insight.value!.hypothesis,
      confidence: insight.value!.confidence,
    })
    insight.value = { ...insight.value!, misconception }
  })
}

async function updateStatus(status: 'WEAKENING' | 'RESOLVED'): Promise<void> {
  const current = insight.value?.misconception
  if (!current) return
  await run(async () => {
    const misconception = await api.updateMisconceptionStatus(current.id, status)
    insight.value = { ...insight.value!, misconception }
  })
}

async function revealHint(): Promise<void> {
  if (ladder.value) {
    ladder.value = { ...ladder.value, revealed: Math.min(4, ladder.value.revealed + 1) }
    return
  }
  await run(async () => {
    const response = await api.getSocraticLadder(context.value)
    ladder.value = { ...response, revealed: 0 }
  })
}

async function run(operation: () => Promise<void>): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    await operation()
  } catch {
    error.value = 'O tutor não conseguiu responder agora. Seu progresso não foi alterado.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <section class="reasoning-coach" aria-labelledby="reasoning-title">
    <p class="eyebrow">Experimento de aprendizagem</p>
    <h2 id="reasoning-title">Raio-X do raciocínio</h2>
    <p class="intro">Descreva como pensou. A IA sugere uma hipótese, nunca um diagnóstico.</p>

    <label for="reasoning-question">Questão</label>
    <textarea id="reasoning-question" v-model="question" rows="2" />
    <label for="student-reasoning">Como você raciocinou?</label>
    <textarea id="student-reasoning" v-model="studentReasoning" rows="3" />
    <div class="answer-grid">
      <label>
        Resposta dada
        <input v-model="givenAnswer" />
      </label>
      <label>
        Resposta correta
        <input v-model="correctAnswer" />
      </label>
    </div>

    <div class="coach-actions">
      <button type="button" class="primary-button" :disabled="loading || !ready" @click="analyze">
        {{ loading ? 'Analisando…' : 'Analisar meu raciocínio' }}
      </button>
      <button
        type="button"
        class="secondary-button"
        :disabled="loading || !ready || (ladder?.revealed ?? 0) >= 4"
        @click="revealHint"
      >
        {{
          !ladder
            ? 'Quero uma pergunta guia'
            : ladder.revealed < 3
              ? 'Próxima pista'
              : ladder.revealed === 3
                ? 'Ver resposta direta'
                : 'Resposta revelada'
        }}
      </button>
    </div>
    <p v-if="!ready" class="help">Escreva a questão e pelo menos 10 caracteres de raciocínio.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <article v-if="insight" class="coach-result" data-testid="reasoning-insight">
      <strong>Hipótese, não diagnóstico</strong>
      <p>{{ insight.hypothesis }}</p>
      <p>{{ insight.followUpQuestion }}</p>
      <template v-if="insight.misconception">
        <p class="confirmed">
          Confirmada por você · evidência {{ insight.misconception.evidenceCount }} ·
          {{ insight.misconception.status.toLowerCase() }}
        </p>
        <div v-if="insight.misconception.status === 'CONFIRMED'" class="coach-actions">
          <button type="button" class="secondary-button" @click="updateStatus('WEAKENING')">
            Está enfraquecendo
          </button>
          <button type="button" class="secondary-button" @click="updateStatus('RESOLVED')">
            Já resolvi
          </button>
        </div>
        <button
          v-else-if="insight.misconception.status === 'WEAKENING'"
          type="button"
          class="secondary-button"
          @click="updateStatus('RESOLVED')"
        >
          Já resolvi
        </button>
      </template>
      <div v-else class="coach-actions">
        <button v-if="validConceptId" type="button" class="primary-button" @click="confirm">
          Faz sentido para mim
        </button>
        <button type="button" class="secondary-button" @click="insight = null">
          Não descreve meu erro
        </button>
      </div>
      <p v-if="!validConceptId && !insight.misconception" class="help">
        Escolha um conceito acima para guardar sua confirmação.
      </p>
    </article>

    <article v-if="ladder" class="coach-result" data-testid="socratic-ladder">
      <strong>{{ ladder.openingQuestion }}</strong>
      <p v-for="(hint, index) in ladder.hints.slice(0, ladder.revealed)" :key="index">
        <b>Pista {{ index + 1 }}:</b> {{ hint }}
      </p>
      <p v-if="ladder.revealed >= 4" class="confirmed">
        <b>Resposta direta:</b> {{ ladder.directAnswer }}
      </p>
      <small>As pistas não alteram sua nota ou domínio.</small>
    </article>
  </section>
</template>

<style scoped>
.reasoning-coach {
  display: grid;
  gap: 10px;
  color: var(--text);
}
.reasoning-coach h2,
.reasoning-coach p {
  margin: 0;
}
.reasoning-coach h2 {
  font-size: calc(16px * var(--font-scale, 1));
  font-weight: 800;
}
.eyebrow {
  color: var(--accent);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}
.confirmed {
  color: var(--detail);
  font-weight: 700;
}
.intro,
.help,
.reasoning-coach small {
  color: var(--muted);
}
.reasoning-coach label {
  display: grid;
  gap: 6px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 700;
}
.reasoning-coach textarea,
.reasoning-coach input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  resize: vertical;
}
.reasoning-coach textarea:focus-visible,
.reasoning-coach input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.answer-grid,
.coach-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.answer-grid label {
  flex: 1 1 220px;
}
.error {
  color: var(--danger);
  font-weight: 600;
}
.coach-result {
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}
</style>
