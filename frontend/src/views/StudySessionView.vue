<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useStudySessionStore } from '@/stores/study-session'
import type { SessionStatus } from '@/types/api'

const study = useStudySessionStore()
const objectiveId = ref('')
const checkpointText = ref('{"step":1}')
const checkpointError = ref('')

onMounted(() => {
  void study.loadCurrent()
  void study.loadObjectives()
})

async function start(): Promise<void> {
  if (!objectiveId.value.trim()) return
  await study.start(objectiveId.value.trim())
}

async function saveCheckpoint(): Promise<void> {
  checkpointError.value = ''
  try {
    await study.checkpoint(JSON.parse(checkpointText.value) as Record<string, unknown>)
  } catch {
    checkpointError.value = 'Informe um estado JSON válido.'
  }
}

async function transition(status: SessionStatus): Promise<void> {
  await study.transition(status)
}
</script>

<template>
  <main class="study-session-page" id="conteudo-principal">
    <section class="study-session-card" aria-labelledby="study-title">
      <p class="eyebrow">Sessão de estudo</p>
      <h1 id="study-title">Continue de onde parou.</h1>
      <p class="intro">
        A sessão salva seu progresso para que o próximo passo continue fazendo sentido.
      </p>

      <form v-if="!study.current" class="session-start" @submit.prevent="start">
        <label for="objective-id">Objetivo</label>
        <select id="objective-id" v-model="objectiveId">
          <option value="" disabled>Selecione um objetivo</option>
          <option v-for="objective in study.objectives" :key="objective.id" :value="objective.id">
            {{ objective.name }}
          </option>
        </select>
        <input
          v-if="!study.objectives.length"
          id="objective-id"
          v-model="objectiveId"
          placeholder="UUID do objetivo ativo (fallback)"
          autocomplete="off"
        />
        <button class="primary-button" type="submit" :disabled="study.loading">
          Iniciar sessão
        </button>
      </form>

      <div v-else class="session-active">
        <dl>
          <div>
            <dt>Status</dt>
            <dd>{{ study.current.status }}</dd>
          </div>
          <div>
            <dt>Versão</dt>
            <dd>{{ study.current.version }}</dd>
          </div>
          <div>
            <dt>Objetivo</dt>
            <dd>{{ study.current.objectiveId }}</dd>
          </div>
        </dl>
        <p v-if="study.activities.length" class="activity-count">
          {{ study.activities.length }} atividade(s) disponível(is) nesta sessão.
        </p>
        <label for="checkpoint-state">Estado salvo</label>
        <textarea id="checkpoint-state" v-model="checkpointText" rows="5" />
        <p v-if="checkpointError" class="error">{{ checkpointError }}</p>
        <div class="actions">
          <button class="primary-button" type="button" @click="saveCheckpoint">
            Salvar checkpoint
          </button>
          <button type="button" @click="transition('PAUSED')">Pausar</button>
          <button type="button" @click="transition('COMPLETED')">Concluir</button>
        </div>
      </div>

      <p v-if="study.error" class="error" role="alert">{{ study.error }}</p>
    </section>
  </main>
</template>

<style scoped>
.study-session-page {
  min-height: 70vh;
  display: grid;
  place-items: center;
  padding: 72px 24px;
}

.study-session-card {
  width: min(100%, 640px);
  padding: clamp(28px, 5vw, 52px);
  border: 1px solid var(--line-color, #d9d9d9);
  border-radius: 24px;
  background: var(--surface-color, #fff);
}

.eyebrow {
  color: var(--accent-color, #146c94);
  text-transform: uppercase;
  letter-spacing: 0.12em;
}
.intro {
  color: var(--muted-color, #667085);
}
.session-start,
.session-active {
  display: grid;
  gap: 14px;
  margin-top: 28px;
}
input,
textarea,
select {
  width: 100%;
  padding: 12px;
  border: 1px solid var(--line-color, #d9d9d9);
  border-radius: 10px;
  font: inherit;
}
.activity-count {
  color: var(--muted-color, #667085);
}
dl {
  display: grid;
  gap: 10px;
  margin: 0;
}
dl div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}
dt {
  color: var(--muted-color, #667085);
}
dd {
  margin: 0;
  font-weight: 600;
  text-align: right;
  overflow-wrap: anywhere;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.actions button:not(.primary-button) {
  padding: 10px 14px;
  border: 1px solid var(--line-color, #d9d9d9);
  border-radius: 10px;
  background: transparent;
}
.error {
  color: #b42318;
}
</style>
