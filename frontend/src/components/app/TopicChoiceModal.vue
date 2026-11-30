<script setup lang="ts">
// Escolher os assuntos do objetivo que entram na trilha (BR-STUDY-012). O programa
// e a validação (pelo menos um, nada fora do programa) são do backend.
import { computed, ref, watch } from 'vue'
import { api, type MyStudyTopicChoice } from '@/lib/api'

const props = defineProps<{ open: boolean; objectiveId?: string }>()
const emit = defineEmits<{ close: []; saved: [] }>()

const topics = ref<MyStudyTopicChoice[]>([])
const selected = ref(new Set<string>())
const loading = ref(false)
const saving = ref(false)
const error = ref('')

const disciplines = computed(() => {
  const groups = new Map<string, { id: string; name: string; topics: MyStudyTopicChoice[] }>()
  for (const topic of topics.value) {
    const group = groups.get(topic.disciplineId) ?? {
      id: topic.disciplineId,
      name: topic.discipline,
      topics: [],
    }
    group.topics.push(topic)
    groups.set(topic.disciplineId, group)
  }
  return [...groups.values()]
})

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    loading.value = true
    error.value = ''
    try {
      topics.value = (await api.getTopicChoices(props.objectiveId)).topics
      selected.value = new Set(topics.value.filter((t) => t.selected).map((t) => t.id))
    } catch {
      error.value = 'Não foi possível carregar os assuntos agora.'
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)

function toggle(id: string): void {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

function allOf(group: { topics: MyStudyTopicChoice[] }): boolean {
  return group.topics.every((t) => selected.value.has(t.id))
}

function toggleGroup(group: { topics: MyStudyTopicChoice[] }): void {
  const next = new Set(selected.value)
  const select = !allOf(group)
  for (const t of group.topics) {
    if (select) next.add(t.id)
    else next.delete(t.id)
  }
  selected.value = next
}

async function save(): Promise<void> {
  saving.value = true
  error.value = ''
  try {
    await api.chooseTopics([...selected.value], props.objectiveId)
    emit('saved')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível salvar agora.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[72] grid place-items-center bg-black/50 p-2 sm:p-4"
      @click.self="emit('close')"
      @keydown.esc="emit('close')"
    >
      <div
        class="flex h-[min(640px,calc(100dvh-1rem))] w-full max-w-2xl flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="topic-choice-title"
        data-testid="topic-choice-modal"
      >
        <header class="flex items-center gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div class="min-w-0 flex-1">
            <p
              class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
            >
              Conteúdos do objetivo
            </p>
            <h2 id="topic-choice-title" class="truncate text-lg font-extrabold text-text">
              O que você quer estudar?
            </h2>
          </div>
          <button
            type="button"
            class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            aria-label="Fechar"
            @click="emit('close')"
          >
            <i class="bi bi-x-lg" aria-hidden="true" />
          </button>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          <p v-if="loading" class="text-sm text-muted" role="status">Carregando assuntos…</p>
          <p v-else-if="!topics.length && !error" class="text-sm text-muted">
            Esse objetivo ainda não tem programa publicado.
          </p>
          <fieldset v-for="group in disciplines" :key="group.id" class="mb-5">
            <legend class="flex w-full items-center justify-between gap-2 pb-2">
              <span class="text-sm font-extrabold text-text">{{ group.name }}</span>
              <button
                type="button"
                class="cursor-pointer text-xs font-bold text-accent hover:underline"
                @click="toggleGroup(group)"
              >
                {{ allOf(group) ? 'Desmarcar todos' : 'Marcar todos' }}
              </button>
            </legend>
            <label
              v-for="topic in group.topics"
              :key="topic.id"
              class="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm text-text hover:bg-surface-2"
            >
              <input
                type="checkbox"
                class="h-4 w-4 accent-[var(--accent)]"
                :checked="selected.has(topic.id)"
                @change="toggle(topic.id)"
              />
              {{ topic.topic }}
            </label>
          </fieldset>
        </div>

        <footer
          class="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6"
        >
          <p v-if="error" role="alert" class="text-sm text-red-500">{{ error }}</p>
          <p v-else class="text-xs text-muted">
            {{ selected.size }} de {{ topics.length }} assuntos na trilha
          </p>
          <button
            type="button"
            class="cursor-pointer rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="saving || loading || selected.size === 0"
            @click="save"
          >
            {{ saving ? 'Salvando…' : 'Salvar escolha' }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
