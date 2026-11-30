<script setup lang="ts">
// Abas por categoria (e busca, na página de objetivos) sobre os textos de
// apresentação de content/public/objectives.ts. Não consulta o catálogo.
import { computed, ref } from 'vue'
import {
  OBJECTIVE_CATEGORIES,
  PUBLIC_OBJECTIVES,
  filterObjectives,
  popularObjectives,
  type ObjectiveCategory,
} from '@/content/public/objectives'
import ObjectiveCard from './ObjectiveCard.vue'

const props = defineProps<{ popularOnly?: boolean; searchable?: boolean }>()

// Na home só há os "mais procurados": começa na primeira categoria. Na página
// completa começa em "Todos" (null).
const category = ref<ObjectiveCategory | null>(props.popularOnly ? 'concursos' : null)
const search = ref('')

const source = computed(() => (props.popularOnly ? popularObjectives() : PUBLIC_OBJECTIVES))
const items = computed(() =>
  filterObjectives(source.value, { category: category.value, search: search.value }),
)
</script>

<template>
  <div class="explorer">
    <div class="explorer-bar">
      <div class="explorer-tabs" role="group" aria-label="Categorias de objetivo">
        <button
          v-if="!popularOnly"
          type="button"
          class="pub-chip"
          :aria-pressed="category === null"
          @click="category = null"
        >
          Todos
        </button>
        <button
          v-for="item in OBJECTIVE_CATEGORIES"
          :key="item.id"
          type="button"
          class="pub-chip"
          :aria-pressed="category === item.id"
          @click="category = item.id"
        >
          <i :class="['bi', item.icon]" aria-hidden="true" /> {{ item.label }}
        </button>
      </div>
      <label v-if="searchable" class="explorer-search">
        <i class="bi bi-search" aria-hidden="true" />
        <span class="sr-only">Buscar objetivo</span>
        <input
          v-model="search"
          type="search"
          placeholder="Buscar: TJ, ENEM, enfermagem…"
          autocomplete="off"
        />
      </label>
    </div>

    <TransitionGroup v-if="items.length" tag="div" name="card" class="explorer-grid">
      <ObjectiveCard
        v-for="(objective, index) in items"
        :key="objective.slug"
        :objective="objective"
        :style="{ '--i': index }"
      />
    </TransitionGroup>
    <div v-else class="pub-card explorer-empty" role="status">
      <p class="pub-h3">Nenhum objetivo com esse nome.</p>
      <p class="pub-lead">
        Não achou o seu? Crie sua conta e escolha o foco no cadastro: o plano é montado para o que
        você vai estudar.
      </p>
    </div>
  </div>
</template>

<style scoped>
.explorer {
  display: grid;
  gap: 20px;
}

.explorer-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
}

.explorer-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.explorer-search {
  position: relative;
  display: flex;
  align-items: center;
  width: min(100%, 340px);
}

.explorer-search i {
  position: absolute;
  left: 16px;
  color: var(--band-muted);
}

.explorer-search input {
  width: 100%;
  height: 46px;
  padding: 0 16px 0 44px;
  border: 1px solid var(--band-line);
  border-radius: 999px;
  background: var(--band-card);
  color: var(--band-text);
  font: inherit;
  font-size: calc(14px * var(--font-scale, 1));
}

.explorer-search input:focus-visible {
  outline-offset: 2px;
}

.explorer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: 16px;
}

.explorer-empty {
  display: grid;
  gap: 10px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
.card-enter-active {
  transition:
    opacity 0.6s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.6s cubic-bezier(0.22, 1, 0.36, 1);
  transition-delay: calc(var(--i, 0) * 45ms);
}

.card-enter-from {
  opacity: 0;
  transform: translateY(18px) scale(0.98);
}

/* Quem sai não ocupa espaço: a grade se reorganiza na hora, sem pular. */
.card-leave-active {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .card-enter-active {
    transition: none;
  }
}
</style>
