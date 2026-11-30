<script setup lang="ts">
import type { SubjectTopics } from '@/types/api'

const props = withDefaults(
  defineProps<{
    subjects: SubjectTopics[]
    modelValue: Record<string, string[]>
    loading?: boolean
  }>(),
  { loading: false },
)

const emit = defineEmits<{ 'update:modelValue': [Record<string, string[]>] }>()

function isSelected(subjectId: string): boolean {
  return subjectId in props.modelValue
}

function toggleSubject(subjectId: string): void {
  const next = { ...props.modelValue }
  if (subjectId in next) delete next[subjectId]
  else next[subjectId] = []
  emit('update:modelValue', next)
}

function toggleTopic(subjectId: string, topicId: string): void {
  const current = props.modelValue[subjectId] ?? []
  const next = {
    ...props.modelValue,
    [subjectId]: current.includes(topicId)
      ? current.filter((id) => id !== topicId)
      : [...current, topicId],
  }
  emit('update:modelValue', next)
}
</script>

<template>
  <div class="subject-topics-picker">
    <p v-if="loading" class="select-state">Carregando matérias...</p>
    <template v-else>
      <div class="chip-grid">
        <button
          v-for="subject in subjects"
          :key="subject.id"
          type="button"
          class="chip subject-chip"
          :class="{ selected: isSelected(subject.id) }"
          @click="toggleSubject(subject.id)"
        >
          <i class="bi" :class="isSelected(subject.id) ? 'bi-check2' : 'bi-plus-lg'" />
          {{ subject.label }}
        </button>
      </div>

      <div
        v-for="subject in subjects.filter((s) => isSelected(s.id))"
        :key="`topics-${subject.id}`"
        class="topic-group"
      >
        <span class="topic-group-label"
          >Em {{ subject.label }}, quais assuntos pesam mais? <em>(opcional)</em></span
        >
        <div class="chip-grid">
          <button
            v-for="topic in subject.topics"
            :key="topic.id"
            type="button"
            class="chip"
            :class="{ selected: (modelValue[subject.id] ?? []).includes(topic.id) }"
            @click="toggleTopic(subject.id, topic.id)"
          >
            <i class="bi bi-check2" />
            {{ topic.label }}
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.subject-topics-picker {
  margin-top: 28px;
}

.select-state {
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
}

.chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 11px 16px;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: var(--bg);
  color: var(--muted);
  font-weight: 700;
  font-size: calc(13px * var(--font-scale, 1));
  cursor: pointer;
  transition:
    border-color 0.2s,
    color 0.2s,
    background-color 0.2s;
}

.chip i {
  font-size: calc(13px * var(--font-scale, 1));
  color: var(--accent);
}

.subject-chip {
  font-size: calc(14px * var(--font-scale, 1));
}

.chip.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--bg));
  color: var(--text);
}

.topic-group {
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px dashed var(--border);
}

.topic-group-label {
  display: block;
  margin-bottom: 12px;
  color: var(--text);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 700;
}

.topic-group-label em {
  color: var(--muted);
  font-style: normal;
  font-weight: 600;
}
</style>
