<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useStudySessionStore } from '@/stores/study-session'
import ReasoningCoach from '@/components/study/ReasoningCoach.vue'
import { SESSION_STATUS_LABEL, STUDY_ACTIVITY_INFO, activityInfo } from '@/lib/studyActivities'
import type { SessionActivity, StudyActivity, StudyDecision } from '@/types/api'

const study = useStudySessionStore()
const ready = ref(false)
const busy = ref(false)
const actionError = ref('')
const conceptId = ref('')
const decision = ref<StudyDecision | null>(null)
// O backend não marca a atividade como concluída na tentativa: guardamos aqui o resultado da visita.
const results = ref<Record<string, AttemptResult>>({})
const manualType = ref<StudyActivity>('PRACTICE')
const manualReason = ref('')

type AttemptResult = 'correct' | 'partial' | 'wrong'
const RESULTS: { id: AttemptResult; label: string; icon: string; score: number }[] = [
  { id: 'correct', label: 'Acertei', icon: 'bi-check-circle', score: 1 },
  { id: 'partial', label: 'Em parte', icon: 'bi-circle-half', score: 0.5 },
  { id: 'wrong', label: 'Errei', icon: 'bi-x-circle', score: 0 },
]

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const shortDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' })

const session = computed(() => study.current)
const objectiveName = computed(
  () =>
    study.objectives.find((objective) => objective.id === session.value?.objectiveId)?.name ??
    'Seu objetivo',
)
const isOpen = computed(() => session.value?.status === 'ACTIVE')
const isFinished = computed(
  () => !!session.value && !['ACTIVE', 'PAUSED'].includes(session.value.status),
)
const activities = computed(() => [...study.activities].sort((a, b) => b.sequence - a.sequence))
const concepts = computed(() =>
  study.progress.map(({ conceptId: id, conceptName, topicName }) => ({
    id,
    conceptName,
    topicName,
  })),
)

onMounted(async () => {
  await Promise.all([study.loadCurrent(), study.loadObjectives()])
  ready.value = true
})

async function act(operation: () => Promise<unknown>, failure: string): Promise<void> {
  busy.value = true
  actionError.value = ''
  try {
    await operation()
  } catch {
    actionError.value = failure
  } finally {
    busy.value = false
  }
}

function start(objectiveId: string): Promise<void> {
  return act(async () => {
    await study.start(objectiveId)
    decision.value = null
    results.value = {}
  }, 'Não foi possível iniciar a sessão.')
}

function generateNext(): Promise<void> {
  return act(async () => {
    const result = await study.generateNextActivity(undefined, conceptId.value || undefined)
    decision.value = result?.decision ?? null
  }, 'Não foi possível sugerir a próxima atividade agora.')
}

function createManual(): Promise<void> {
  return act(async () => {
    await study.createActivity({
      type: manualType.value,
      policy: 'KAIRYA_STUDY_V1',
      reason: manualReason.value.trim() || 'Escolhida pelo aluno',
      conceptId: conceptId.value || undefined,
    })
    manualReason.value = ''
  }, 'Não foi possível criar a atividade.')
}

function record(activity: SessionActivity, result: (typeof RESULTS)[number]): Promise<void> {
  return act(async () => {
    await study.recordAttempt(activity.id, {
      answer: { result: result.id },
      correct: result.id === 'correct',
      score: result.score,
    })
    results.value = { ...results.value, [activity.id]: result.id }
  }, 'Não foi possível registrar o resultado.')
}

function pause(): Promise<void> {
  return act(async () => {
    const last = activities.value[0]
    await study.checkpoint({
      activityCount: study.activities.length,
      lastActivityId: last?.id ?? null,
    })
    await study.transition('PAUSED')
  }, 'Não foi possível pausar a sessão.')
}

function resume(): Promise<void> {
  return act(() => study.transition('ACTIVE'), 'Não foi possível retomar a sessão.')
}

function complete(): Promise<void> {
  return act(() => study.transition('COMPLETED'), 'Não foi possível concluir a sessão.')
}

function newSession(): void {
  study.$patch({ current: null, activities: [] })
  decision.value = null
  results.value = {}
}

function percent(value: number): number {
  return Math.round(value * 100)
}

function reviewLabel(nextReviewAt: string | null): string {
  if (!nextReviewAt) return 'Sem revisão agendada'
  return Date.parse(nextReviewAt) <= Date.now()
    ? 'Revisar hoje'
    : `Revisão em ${shortDate.format(new Date(nextReviewAt))}`
}
</script>

<template>
  <main id="conteudo-principal" class="study-page">
    <!-- Carregando -->
    <div v-if="!ready" class="study-skeleton" aria-busy="true" aria-label="Carregando sessão">
      <div class="skeleton hero-skeleton" />
      <div class="skeleton" />
      <div class="skeleton" />
    </div>

    <!-- Sem sessão: escolher o objetivo -->
    <template v-else-if="!session">
      <header class="study-hero">
        <div>
          <p class="eyebrow">Sessão de estudo</p>
          <h1>Por onde vamos começar?</h1>
          <p class="hero-text">
            Escolha um objetivo. A sessão guarda cada passo para o próximo continuar fazendo
            sentido.
          </p>
        </div>
      </header>

      <section v-if="!study.objectives.length" class="card empty-card">
        <i class="bi bi-compass empty-icon" aria-hidden="true" />
        <h2>Você ainda não tem um objetivo configurado</h2>
        <p>Responda algumas perguntas rápidas para a gente montar sua primeira sessão.</p>
        <RouterLink to="/comecar" class="primary-button">
          Configurar meu objetivo <i class="bi bi-arrow-right" aria-hidden="true" />
        </RouterLink>
      </section>

      <ul v-else class="objective-grid" aria-label="Seus objetivos">
        <li v-for="objective in study.objectives" :key="objective.id">
          <button
            type="button"
            class="card objective-card"
            :disabled="busy || study.loading"
            @click="start(objective.id)"
          >
            <span class="objective-icon"><i class="bi bi-bullseye" aria-hidden="true" /></span>
            <span class="objective-body">
              <strong>{{ objective.name }}</strong>
              <small v-if="objective.targetDate">
                Meta: {{ shortDate.format(new Date(objective.targetDate)) }}
              </small>
            </span>
            <span class="objective-cta">
              Começar <i class="bi bi-play-fill" aria-hidden="true" />
            </span>
          </button>
        </li>
      </ul>
    </template>

    <!-- Sessão encerrada -->
    <section v-else-if="isFinished" class="card empty-card">
      <i class="bi bi-trophy empty-icon" aria-hidden="true" />
      <h2>Sessão {{ SESSION_STATUS_LABEL[session.status].toLowerCase() }}</h2>
      <p>
        {{ study.activities.length }}
        {{ study.activities.length === 1 ? 'atividade' : 'atividades' }} em {{ objectiveName }}. Seu
        domínio já foi atualizado.
      </p>
      <button type="button" class="primary-button" @click="newSession">
        Começar nova sessão <i class="bi bi-arrow-right" aria-hidden="true" />
      </button>
    </section>

    <!-- Sessão em andamento ou pausada -->
    <template v-else>
      <header class="study-hero">
        <div>
          <p class="eyebrow">Sessão de estudo</p>
          <h1>{{ objectiveName }}</h1>
          <p class="hero-meta">
            <span :class="['status-chip', session.status.toLowerCase()]">
              {{ SESSION_STATUS_LABEL[session.status] }}
            </span>
            <span>Iniciada em {{ dateTime.format(new Date(session.startedAt)) }}</span>
          </p>
        </div>
        <div class="hero-actions">
          <button
            v-if="isOpen"
            type="button"
            class="secondary-button"
            :disabled="busy"
            @click="pause"
          >
            <i class="bi bi-pause-fill" aria-hidden="true" /> Pausar
          </button>
          <button v-else type="button" class="secondary-button" :disabled="busy" @click="resume">
            <i class="bi bi-play-fill" aria-hidden="true" /> Retomar
          </button>
          <button
            type="button"
            class="primary-button"
            :disabled="busy || !isOpen"
            @click="complete"
          >
            <i class="bi bi-flag-fill" aria-hidden="true" /> Concluir
          </button>
        </div>
      </header>

      <p v-if="actionError" class="alert" role="alert">{{ actionError }}</p>

      <div class="study-grid">
        <div class="study-main">
          <!-- Próximo passo -->
          <section class="card next-card" aria-labelledby="next-title">
            <h2 id="next-title" class="card-title">
              <i class="bi bi-stars" aria-hidden="true" /> Próximo passo
            </h2>
            <p class="card-text">
              O Apex escolhe a atividade pelo seu domínio, retenção e erros confirmados.
            </p>
            <div class="next-controls">
              <label class="field">
                <span>Conceito</span>
                <select v-model="conceptId" :disabled="!isOpen">
                  <option value="">Deixar o Apex escolher</option>
                  <option v-for="concept in concepts" :key="concept.id" :value="concept.id">
                    {{ concept.conceptName }} · {{ concept.topicName }}
                  </option>
                </select>
              </label>
              <button
                type="button"
                class="primary-button"
                :disabled="busy || !isOpen"
                @click="generateNext"
              >
                {{ busy ? 'Pensando…' : 'Gerar próxima atividade' }}
              </button>
            </div>
            <p v-if="!isOpen" class="card-text">Retome a sessão para continuar.</p>

            <article v-if="decision" class="decision" data-testid="decision">
              <span class="decision-icon">
                <i :class="['bi', activityInfo(decision.activity).icon]" aria-hidden="true" />
              </span>
              <div>
                <strong>{{ activityInfo(decision.activity).label }}</strong>
                <p>{{ decision.reason }}</p>
                <small>Confiança da política: {{ percent(decision.confidence) }}%</small>
              </div>
            </article>
          </section>

          <!-- Atividades -->
          <section class="card" aria-labelledby="activities-title">
            <h2 id="activities-title" class="card-title">
              <i class="bi bi-list-check" aria-hidden="true" /> Atividades da sessão
              <span v-if="activities.length" class="count">{{ activities.length }}</span>
            </h2>

            <p v-if="!activities.length" class="card-text">
              Nenhuma atividade ainda. Gere o próximo passo acima.
            </p>
            <ol v-else class="activity-list">
              <li v-for="activity in activities" :key="activity.id" class="activity-item">
                <span class="activity-seq">{{ activity.sequence }}</span>
                <div class="activity-body">
                  <strong>
                    <i :class="['bi', activityInfo(activity.type).icon]" aria-hidden="true" />
                    {{ activityInfo(activity.type).label }}
                  </strong>
                  <p>{{ activity.reason }}</p>
                  <p v-if="results[activity.id]" class="activity-done">
                    <i class="bi bi-check2" aria-hidden="true" /> Resultado registrado:
                    {{ RESULTS.find((r) => r.id === results[activity.id])?.label }}
                  </p>
                  <div
                    v-else-if="isOpen"
                    class="result-buttons"
                    role="group"
                    :aria-label="`Resultado da atividade ${activity.sequence}`"
                  >
                    <button
                      v-for="result in RESULTS"
                      :key="result.id"
                      type="button"
                      :class="['result-button', result.id]"
                      :disabled="busy"
                      @click="record(activity, result)"
                    >
                      <i :class="['bi', result.icon]" aria-hidden="true" /> {{ result.label }}
                    </button>
                  </div>
                </div>
              </li>
            </ol>

            <details v-if="isOpen" class="manual">
              <summary>Criar atividade por conta própria</summary>
              <div class="manual-form">
                <label class="field">
                  <span>Tipo</span>
                  <select v-model="manualType">
                    <option v-for="(info, type) in STUDY_ACTIVITY_INFO" :key="type" :value="type">
                      {{ info.label }}
                    </option>
                  </select>
                </label>
                <label class="field">
                  <span>Motivo (opcional)</span>
                  <input
                    v-model="manualReason"
                    maxlength="200"
                    placeholder="Ex.: quero reforçar frações"
                  />
                </label>
                <button
                  type="button"
                  class="secondary-button"
                  :disabled="busy"
                  @click="createManual"
                >
                  Criar atividade
                </button>
              </div>
            </details>
          </section>

          <section class="card">
            <ReasoningCoach :concept-id="conceptId" />
          </section>
        </div>

        <aside class="study-aside" aria-label="Seu progresso">
          <section class="card" aria-labelledby="progress-title">
            <h2 id="progress-title" class="card-title">
              <i class="bi bi-graph-up-arrow" aria-hidden="true" /> Seu domínio
            </h2>
            <p v-if="!study.progress.length" class="card-text">
              Registre o resultado de uma atividade para ver seu domínio por conceito.
            </p>
            <ul v-else class="progress-list">
              <li v-for="item in study.progress.slice(0, 6)" :key="item.conceptId">
                <div class="progress-head">
                  <span>
                    <strong>{{ item.conceptName }}</strong>
                    <small>{{ item.topicName }}</small>
                  </span>
                  <b>{{ percent(item.mastery) }}%</b>
                </div>
                <div
                  class="bar"
                  role="progressbar"
                  :aria-label="`Domínio em ${item.conceptName}`"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  :aria-valuenow="percent(item.mastery)"
                >
                  <span :style="{ width: `${percent(item.mastery)}%` }" />
                </div>
                <small class="progress-meta">
                  Retenção {{ percent(item.retention) }}% · {{ reviewLabel(item.nextReviewAt) }}
                </small>
              </li>
            </ul>
          </section>

          <RouterLink to="/radar-do-futuro" class="card radar-link">
            <i class="bi bi-radar" aria-hidden="true" />
            <span>
              <strong>Radar do Futuro</strong>
              <small>Veja quanto você vai lembrar em cada cenário.</small>
            </span>
            <i class="bi bi-arrow-right" aria-hidden="true" />
          </RouterLink>
        </aside>
      </div>
    </template>

    <p v-if="study.error" class="alert" role="alert">{{ study.error }}</p>
    <p v-if="actionError && !session" class="alert" role="alert">{{ actionError }}</p>
  </main>
</template>

<style scoped>
.study-page {
  width: min(100%, 1240px);
  margin: 0 auto;
  padding: 40px clamp(16px, 4vw, 40px) 96px;
}

.card {
  padding: 22px;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 10px 30px color-mix(in srgb, var(--backdrop) 8%, transparent);
}

.study-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 24px;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--accent);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.study-hero h1 {
  margin: 0;
  color: var(--text);
  font-size: clamp(26px, 4vw, 38px);
  line-height: 1.1;
}

.hero-text,
.card-text {
  margin: 8px 0 0;
  color: var(--muted);
}

.hero-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin: 10px 0 0;
  color: var(--muted);
  font-size: 14px;
}

.status-chip {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 800;
  color: var(--detail);
  background: color-mix(in srgb, var(--detail) 14%, transparent);
}

.status-chip.paused {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.study-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  align-items: start;
  gap: 24px;
}

.study-main,
.study-aside {
  display: grid;
  gap: 20px;
  min-width: 0;
}

.study-aside {
  position: sticky;
  top: 96px;
}

.card-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 16px;
  font-weight: 800;
}

.card-title > i {
  color: var(--accent);
}

.count {
  margin-left: auto;
  padding: 1px 9px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--muted);
  font-size: 12px;
}

.next-card {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  background:
    radial-gradient(
      circle at top right,
      color-mix(in srgb, var(--accent) 12%, transparent),
      transparent 60%
    ),
    var(--surface);
}

.next-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
  margin-top: 16px;
}

.next-controls .field {
  flex: 1 1 260px;
}

.field {
  display: grid;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
}

.field select,
.field input {
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-weight: 500;
}

.field select:focus-visible,
.field input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.decision {
  display: flex;
  gap: 14px;
  margin-top: 18px;
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.decision-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 18px;
}

.decision p {
  margin: 4px 0;
  color: var(--text);
}

.decision small {
  color: var(--muted);
}

.activity-list {
  display: grid;
  gap: 10px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}

.activity-item {
  display: flex;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface-2);
}

.activity-seq {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--surface);
  color: var(--accent);
  font-size: 13px;
  font-weight: 800;
}

.activity-body {
  min-width: 0;
}

.activity-body strong {
  display: flex;
  align-items: center;
  gap: 6px;
}

.activity-body p {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 14px;
}

.activity-done {
  color: var(--detail) !important;
  font-weight: 700;
}

.result-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.result-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 6px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition:
    border-color 0.2s,
    color 0.2s;
}

.result-button.correct:hover {
  border-color: var(--detail);
  color: var(--detail);
}

.result-button.partial:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.result-button.wrong:hover {
  border-color: var(--danger);
  color: var(--danger);
}

.result-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.manual {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}

.manual summary {
  color: var(--accent);
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.manual-form {
  display: grid;
  gap: 12px;
  margin-top: 12px;
}

.manual-form .secondary-button {
  justify-self: start;
}

.progress-list {
  display: grid;
  gap: 16px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}

.progress-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 14px;
}

.progress-head span {
  display: grid;
  min-width: 0;
}

.progress-head small,
.progress-meta {
  color: var(--muted);
  font-size: 12px;
}

.bar {
  height: 8px;
  margin: 8px 0 6px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
}

.bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent), var(--accent-3));
}

.radar-link {
  display: flex;
  align-items: center;
  gap: 12px;
  text-decoration: none;
  transition: border-color 0.2s;
}

.radar-link:hover {
  border-color: var(--accent);
}

.radar-link > i {
  color: var(--accent);
  font-size: 20px;
}

.radar-link span {
  display: grid;
  flex: 1;
}

.radar-link small {
  color: var(--muted);
}

.objective-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.objective-card {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.2s,
    transform 0.2s;
}

.objective-card:hover:not(:disabled) {
  border-color: var(--accent);
  transform: translateY(-2px);
}

.objective-card:disabled {
  opacity: 0.6;
  cursor: wait;
}

.objective-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
  font-size: 20px;
}

.objective-body {
  display: grid;
  flex: 1;
  min-width: 0;
}

.objective-body small {
  color: var(--muted);
}

.objective-cta {
  color: var(--accent);
  font-size: 13px;
  font-weight: 800;
  white-space: nowrap;
}

.empty-card {
  display: grid;
  justify-items: start;
  gap: 10px;
  max-width: 640px;
  padding: clamp(24px, 5vw, 44px);
}

.empty-card h2,
.empty-card p {
  margin: 0;
}

.empty-card p {
  color: var(--muted);
}

.empty-icon {
  color: var(--accent);
  font-size: 30px;
}

.alert {
  margin: 0 0 20px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
  font-weight: 600;
}

.study-skeleton {
  display: grid;
  gap: 16px;
}

.skeleton {
  height: 140px;
  border-radius: 18px;
  background: var(--surface-2);
  animation: pulse 1.4s ease-in-out infinite;
}

.hero-skeleton {
  height: 80px;
  width: min(100%, 420px);
}

@keyframes pulse {
  50% {
    opacity: 0.5;
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton {
    animation: none;
  }
}

@media (max-width: 960px) {
  .study-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .study-aside {
    position: static;
  }
}
</style>
