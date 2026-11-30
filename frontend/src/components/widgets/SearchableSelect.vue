<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CatalogOption } from '@/types/api'
import ContentTag from '@/components/widgets/ContentTag.vue'

const props = withDefaults(
  defineProps<{
    options: CatalogOption[]
    modelValue: string | null
    placeholder?: string
    loading?: boolean
    showGroupFilter?: boolean
  }>(),
  { placeholder: 'Pesquisar...', loading: false, showGroupFilter: false },
)

const emit = defineEmits<{ 'update:modelValue': [string | null] }>()

const query = ref('')
const activeGroup = ref<string | null>(null)

const groups = computed(() => {
  const set = new Set<string>()
  for (const option of props.options) if (option.group) set.add(option.group)
  return [...set]
})

function normalize(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

const filtered = computed(() => {
  const needle = normalize(query.value.trim())
  return props.options.filter((option) => {
    if (activeGroup.value && option.group !== activeGroup.value) return false
    if (!needle) return true
    return normalize(`${option.label} ${option.group ?? ''}`).includes(needle)
  })
})

// No celular não há "passar o cursor": a explicação da etiqueta aparece ao escolher.
const selectedPartial = computed(
  () => props.options.find((option) => option.id === props.modelValue)?.partial === true,
)

function select(id: string): void {
  emit('update:modelValue', props.modelValue === id ? null : id)
}
</script>

<template>
  <div class="searchable-select">
    <div class="search-box">
      <i class="bi bi-search" aria-hidden="true" />
      <input v-model="query" type="text" :placeholder="placeholder" />
    </div>

    <div v-if="showGroupFilter && groups.length" class="group-filters">
      <button type="button" :class="{ active: activeGroup === null }" @click="activeGroup = null">
        Todos
      </button>
      <button
        v-for="group in groups"
        :key="group"
        type="button"
        :class="{ active: activeGroup === group }"
        @click="activeGroup = activeGroup === group ? null : group"
      >
        {{ group }}
      </button>
    </div>

    <p v-if="loading" class="select-state">Carregando opções...</p>
    <p v-else-if="!filtered.length" class="select-state">Nada encontrado pra "{{ query }}".</p>
    <ul v-else class="option-list">
      <li v-for="option in filtered" :key="option.id">
        <button
          type="button"
          :class="{ selected: modelValue === option.id }"
          @click="select(option.id)"
        >
          <span class="option-label">{{ option.label }}</span>
          <ContentTag v-if="option.partial" kind="partial" />
          <i v-if="modelValue === option.id" class="bi bi-check-circle-fill" />
        </button>
      </li>
    </ul>
    <p v-if="selectedPartial" class="select-state partial-note" role="note">
      Esse concurso ainda está com conteúdo parcial: falta parte do programa. Achou um bom material
      (edital, apostila, resumo)? Contribua enviando pelo Feedback, dentro do app.
    </p>
  </div>
</template>

<style scoped>
.searchable-select {
  margin-top: 28px;
}

.search-box {
  position: relative;
  display: flex;
  align-items: center;
}

.search-box i {
  position: absolute;
  left: 14px;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
  pointer-events: none;
}

.search-box input {
  width: 100%;
  height: 48px;
  padding: 0 16px 0 42px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: calc(15px * var(--font-scale, 1));
  outline: 0;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.search-box input:focus {
  border-color: var(--accent-2);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-2) 15%, transparent);
}

.group-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.group-filters button {
  padding: 7px 14px;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: transparent;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
  cursor: pointer;
  transition:
    border-color 0.2s,
    color 0.2s,
    background-color 0.2s;
}

.group-filters button.active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--text);
}

.select-state {
  margin-top: 18px;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
}

.option-list {
  display: grid;
  gap: 8px;
  margin: 18px 0 0;
  padding: 0;
  list-style: none;
  max-height: 260px;
  overflow-y: auto;
}

.option-list button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 13px 16px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  text-align: left;
  font-size: calc(14px * var(--font-scale, 1));
  font-weight: 650;
  cursor: pointer;
  transition:
    border-color 0.2s,
    background-color 0.2s;
}

.option-label {
  flex: 1;
  min-width: 0;
}

.partial-note {
  color: var(--text);
}

.option-list button:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}

.option-list button.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--bg));
}

.option-list button i {
  color: var(--accent);
  font-size: calc(15px * var(--font-scale, 1));
  flex: none;
}
</style>
