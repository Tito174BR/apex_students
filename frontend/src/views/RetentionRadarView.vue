<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '@/lib/api'
import type { RetentionForecast, RetentionScenario } from '@/types/api'

const labels: Record<RetentionScenario, string> = {
  NO_ACTION: 'Não revisar',
  QUICK_REVIEW: 'Revisão curta',
  PRACTICE: 'Praticar',
}
const route = useRoute()
const requestedTopic =
  typeof route.query.topic === 'string' ? route.query.topic.trim().slice(0, 120) : ''
const topic = ref(requestedTopic || 'Funções do 1º grau')
const mastery = ref(60)
const retention = ref(70)
const daysUntilGoal = ref(30)
const result = ref<RetentionForecast | null>(null)
const loading = ref(false)
const error = ref('')
const recommendation = computed(() =>
  result.value ? labels[result.value.recommendedScenario] : '',
)

async function simulate(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    result.value = await api.getRetentionForecast({
      mastery: mastery.value / 100,
      retention: retention.value / 100,
      daysUntilGoal: daysUntilGoal.value,
    })
  } catch {
    error.value = 'Não foi possível calcular agora. Tente novamente.'
  } finally {
    loading.value = false
  }
}

function finalPercentage(scenario: RetentionScenario): number {
  const points = result.value?.projections.find((item) => item.scenario === scenario)?.points
  const point = points?.[points.length - 1]
  return Math.round((point?.retention ?? 0) * 100)
}

function chartPoints(points: Array<{ day: number; retention: number }>): string {
  return points
    .map((point) => {
      const x = (point.day / daysUntilGoal.value) * 100
      const y = 100 - point.retention * 100
      return `${x},${y}`
    })
    .join(' ')
}
</script>

<template>
  <main id="conteudo-principal" class="radar-page" tabindex="-1">
    <section class="radar-intro">
      <p>Radar do Futuro</p>
      <h1>Veja o efeito da decisão de hoje.</h1>
      <span>Compare cenários de retenção até sua prova e encontre a menor ação que ajuda.</span>
    </section>

    <div class="radar-layout">
      <form class="radar-form" @submit.prevent="simulate">
        <label>
          Conteúdo
          <input v-model.trim="topic" required maxlength="120" />
        </label>
        <label>
          Domínio atual <strong>{{ mastery }}%</strong>
          <input v-model.number="mastery" type="range" min="0" max="100" />
        </label>
        <label>
          Quanto você lembra hoje <strong>{{ retention }}%</strong>
          <input v-model.number="retention" type="range" min="0" max="100" />
        </label>
        <label>
          Dias até a prova
          <input v-model.number="daysUntilGoal" type="number" min="1" max="90" required />
        </label>
        <button class="primary-button" type="submit" :disabled="loading">
          {{ loading ? 'Calculando…' : 'Simular futuros' }}
        </button>
        <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      </form>

      <section class="radar-result" aria-live="polite">
        <template v-if="result">
          <p class="eyebrow">Menor ação recomendada</p>
          <h2>{{ recommendation }} para {{ topic }}</h2>
          <figure
            class="retention-chart"
            role="img"
            aria-label="Comparação da retenção estimada nos três cenários"
          >
            <svg viewBox="0 0 100 100" aria-hidden="true" preserveAspectRatio="none">
              <line
                v-for="line in [25, 50, 75]"
                :key="line"
                x1="0"
                :y1="line"
                x2="100"
                :y2="line"
                class="grid-line"
              />
              <polyline
                v-for="scenario in result.projections"
                :key="scenario.scenario"
                :points="chartPoints(scenario.points)"
                :class="scenario.scenario.toLowerCase()"
                fill="none"
                vector-effect="non-scaling-stroke"
              />
            </svg>
            <div class="chart-axis" aria-hidden="true">
              <span>Hoje</span>
              <span>{{ daysUntilGoal }} dias</span>
            </div>
            <figcaption id="retention-chart-caption">
              <span
                v-for="scenario in result.projections"
                :key="scenario.scenario"
                :class="scenario.scenario.toLowerCase()"
              >
                <i aria-hidden="true" />{{ labels[scenario.scenario] }}
              </span>
            </figcaption>
          </figure>
          <div class="scenario-grid">
            <article
              v-for="scenario in result.projections"
              :key="scenario.scenario"
              :class="{ recommended: scenario.scenario === result.recommendedScenario }"
            >
              <span>{{ labels[scenario.scenario] }}</span>
              <strong>{{ finalPercentage(scenario.scenario) }}%</strong>
              <small>retenção estimada em {{ daysUntilGoal }} dias</small>
            </article>
          </div>
          <p class="estimate-note">Estimativa pedagógica, não uma previsão científica.</p>
        </template>
        <div v-else class="empty-result">
          <i class="bi bi-activity" aria-hidden="true" />
          <h2>Três futuros, uma escolha.</h2>
          <p>Preencha sua situação atual para comparar não revisar, revisar e praticar.</p>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.radar-page {
  width: min(1180px, calc(100% - 40px));
  margin: 0 auto;
  padding: 72px 0 100px;
}

.radar-intro {
  max-width: 760px;
  margin-bottom: 40px;
}

.radar-intro > p,
.eyebrow {
  color: var(--accent);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 850;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.radar-intro h1 {
  margin: 10px 0 18px;
  font-size: clamp(42px, 6vw, 72px);
  line-height: 1;
  letter-spacing: -0.055em;
}

.radar-intro span,
.empty-result p,
.estimate-note {
  color: var(--muted);
  line-height: 1.6;
}

.radar-layout {
  display: grid;
  grid-template-columns: minmax(280px, 0.72fr) minmax(0, 1.28fr);
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--surface);
  overflow: hidden;
}

.radar-form,
.radar-result {
  padding: clamp(26px, 4vw, 48px);
}

.radar-form {
  display: grid;
  gap: 26px;
  border-right: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface-2) 45%, var(--surface));
}

.radar-form label {
  display: grid;
  gap: 10px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 750;
}

.radar-form label strong {
  color: var(--text);
}

.radar-form input:not([type='range']) {
  width: 100%;
  min-height: 48px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
}

.radar-form input[type='range'] {
  width: 100%;
  accent-color: var(--accent);
}

.form-error {
  margin: 0;
  color: var(--danger);
}

.radar-result h2 {
  margin: 8px 0 30px;
  font-size: clamp(27px, 3vw, 40px);
  letter-spacing: -0.04em;
}

.scenario-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.retention-chart {
  margin: 0 0 28px;
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: color-mix(in srgb, var(--surface-2) 36%, var(--surface));
}

.retention-chart svg {
  display: block;
  width: 100%;
  height: 230px;
  overflow: visible;
}

.retention-chart polyline {
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.retention-chart .grid-line {
  stroke: var(--border);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.retention-chart .no_action {
  stroke: var(--muted);
}

.retention-chart .quick_review {
  stroke: var(--accent);
}

.retention-chart .practice {
  stroke: var(--detail);
}

.chart-axis,
.retention-chart figcaption {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
}

.chart-axis {
  margin-top: 8px;
}

.retention-chart figcaption {
  justify-content: flex-start;
  flex-wrap: wrap;
  margin-top: 18px;
}

.retention-chart figcaption span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.retention-chart figcaption i {
  width: 18px;
  height: 3px;
  border-radius: 999px;
  background: currentColor;
}

.retention-chart figcaption .no_action {
  color: var(--muted);
}

.retention-chart figcaption .quick_review {
  color: var(--accent);
}

.retention-chart figcaption .practice {
  color: var(--detail);
}

.scenario-grid article {
  display: grid;
  gap: 8px;
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: 14px;
}

.scenario-grid article.recommended {
  border-color: var(--detail);
  background: color-mix(in srgb, var(--detail) 7%, var(--surface));
}

.scenario-grid span,
.scenario-grid small {
  color: var(--muted);
}

.scenario-grid strong {
  font-size: calc(36px * var(--font-scale, 1));
  letter-spacing: -0.05em;
}

.estimate-note {
  margin: 26px 0 0;
  font-size: calc(12px * var(--font-scale, 1));
}

.empty-result {
  display: grid;
  align-content: center;
  min-height: 360px;
}

.empty-result i {
  color: var(--accent);
  font-size: calc(48px * var(--font-scale, 1));
}

@media (max-width: 800px) {
  .radar-layout,
  .scenario-grid {
    grid-template-columns: 1fr;
  }

  .radar-form {
    border-right: 0;
    border-bottom: 1px solid var(--border);
  }
}
</style>
