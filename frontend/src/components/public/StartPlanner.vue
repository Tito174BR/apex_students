<script setup lang="ts">
// Três escolhas que terminam no cadastro já pré-preenchido. Só mostra o resumo das
// escolhas: não calcula plano nem estima resultado (regra de negócio fica no backend).
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { StudyGoal, TimeToAchieve, WeeklyHours } from '@/stores/onboarding'
import {
  GOAL_OPTIONS,
  TIME_TO_ACHIEVE_OPTIONS,
  WEEKLY_HOURS_OPTIONS,
} from '@/lib/onboardingOptions'
import { startUrl } from '@/lib/startQuery'

const GOALS: StudyGoal[] = ['enem', 'vestibular', 'concurso']
const goalOptions = GOAL_OPTIONS.filter((option) => GOALS.includes(option.id))

const goal = ref<StudyGoal | null>(null)
const hours = ref<WeeklyHours | null>(null)
const time = ref<TimeToAchieve | null>(null)

// Clicar de novo na opção marcada limpa a escolha.

const summary = computed(() =>
  [
    goalOptions.find((o) => o.id === goal.value)?.label,
    WEEKLY_HOURS_OPTIONS.find((o) => o.id === hours.value)?.label &&
      `${WEEKLY_HOURS_OPTIONS.find((o) => o.id === hours.value)?.label} por semana`,
    TIME_TO_ACHIEVE_OPTIONS.find((o) => o.id === time.value)?.label,
  ].filter(Boolean),
)

const link = computed(() =>
  startUrl({
    ...(goal.value ? { goal: goal.value } : {}),
    ...(hours.value ? { weeklyHours: hours.value } : {}),
    ...(time.value ? { timeToAchieve: time.value } : {}),
  }),
)
</script>

<template>
  <div class="planner">
    <div class="planner-groups">
      <fieldset>
        <legend>Qual é o seu objetivo?</legend>
        <div class="chips">
          <button
            v-for="option in goalOptions"
            :key="option.id"
            type="button"
            class="pub-chip"
            :aria-pressed="goal === option.id"
            @click="goal = goal === option.id ? null : option.id"
          >
            <i :class="['bi', option.icon]" aria-hidden="true" /> {{ option.label.split(' (')[0] }}
          </button>
        </div>
      </fieldset>
      <fieldset>
        <legend>Quanto tempo por semana?</legend>
        <div class="chips">
          <button
            v-for="option in WEEKLY_HOURS_OPTIONS"
            :key="option.id"
            type="button"
            class="pub-chip"
            :aria-pressed="hours === option.id"
            @click="hours = hours === option.id ? null : option.id"
          >
            {{ option.label }}
          </button>
        </div>
      </fieldset>
      <fieldset>
        <legend>Em quanto tempo quer chegar lá?</legend>
        <div class="chips">
          <button
            v-for="option in TIME_TO_ACHIEVE_OPTIONS"
            :key="option.id"
            type="button"
            class="pub-chip"
            :aria-pressed="time === option.id"
            @click="time = time === option.id ? null : option.id"
          >
            {{ option.label }}
          </button>
        </div>
      </fieldset>
    </div>

    <div class="planner-result" aria-live="polite">
      <p class="pub-eyebrow">Seu começo</p>
      <p class="result-text" data-testid="planner-summary">
        <template v-if="summary.length">{{ summary.join(' · ') }}</template>
        <template v-else
          >Escolha acima e a gente leva você ao cadastro já com isso marcado.</template
        >
      </p>
      <RouterLink :to="link" class="primary-button" data-testid="planner-cta">
        Começar com isso <i class="bi bi-arrow-up-right" />
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
/* Fica direto sobre a faixa quente: uma superfície só, escolhas à esquerda e resumo à direita. */
.planner {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  gap: clamp(24px, 4vw, 64px);
  align-items: stretch;
}

.planner-groups {
  display: grid;
  gap: 22px;
}

fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

legend {
  margin-bottom: 10px;
  padding: 0;
  color: var(--band-text);
  font-size: calc(15px * var(--font-scale, 1));
  font-weight: 800;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.chips .pub-chip {
  background: rgba(255, 255, 255, 0.28);
  border-color: rgba(10, 17, 40, 0.18);
  backdrop-filter: blur(4px);
}

.chips .pub-chip[aria-pressed='true'] {
  border-color: var(--chip-on-bg);
  background: var(--chip-on-bg);
  color: var(--chip-on-text);
}

.planner-result {
  display: grid;
  align-content: center;
  gap: 18px;
  padding-left: clamp(24px, 4vw, 56px);
  border-left: 2px solid var(--band-line);
}

.result-text {
  margin: 0;
  color: var(--band-text);
  font-family: Manrope, Inter, sans-serif;
  font-size: clamp(22px, 2.4vw, 32px);
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.planner-result .primary-button {
  justify-self: start;
}

@media (max-width: 860px) {
  .planner {
    grid-template-columns: 1fr;
  }

  .planner-result {
    padding: 22px 0 0;
    border-top: 2px solid var(--band-line);
    border-left: 0;
  }
}
</style>
