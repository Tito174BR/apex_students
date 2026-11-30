<script setup lang="ts">
// Índice lateral das seções (01, 02…), como no site de referência: mostra onde a pessoa
// está e leva à seção com um clique. Só em telas largas; some no celular.
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{ items: { id: string; label: string }[] }>()
const active = ref<string | null>(null)
let observer: IntersectionObserver | null = null

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver(
    (entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting)
      if (visible[0]) active.value = visible[0].target.id
    },
    { rootMargin: '-45% 0px -50% 0px' },
  )
  for (const item of props.items) {
    const el = document.getElementById(item.id)
    if (el) observer.observe(el)
  }
})

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <nav class="rail" aria-label="Seções da página">
    <a
      v-for="(item, index) in items"
      :key="item.id"
      :href="`#${item.id}`"
      :class="{ active: active === item.id }"
      :aria-current="active === item.id ? 'true' : undefined"
    >
      <span class="rail-num">{{ String(index + 1).padStart(2, '0') }}</span>
      <span class="rail-line" aria-hidden="true" />
      <span class="rail-label">{{ item.label }}</span>
    </a>
  </nav>
</template>

<style scoped>
.rail {
  position: fixed;
  z-index: 20;
  top: 50%;
  right: 8px;
  display: grid;
  gap: 6px;
  padding: 8px 4px;
  transform: translateY(-50%);
}

.rail a {
  display: grid;
  grid-template-columns: auto auto;
  align-items: center;
  justify-content: end;
  gap: 8px;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 800;
  text-decoration: none;
}

.rail-line {
  width: 16px;
  height: 2px;
  border-radius: 2px;
  background: currentColor;
  transition:
    width 0.35s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.3s;
}

.rail-label {
  position: absolute;
  right: calc(100% + 8px);
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--pub-ink);
  color: #ffffff;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transform: translateX(6px);
  transition:
    opacity 0.2s,
    transform 0.2s;
}

.rail a {
  position: relative;
}

.rail a:hover .rail-label,
.rail a:focus-visible .rail-label {
  opacity: 1;
  transform: none;
}

.rail-num {
  width: 0;
  overflow: hidden;
  opacity: 0;
  transition: opacity 0.3s;
}

.rail a.active {
  color: var(--accent-3);
}

.rail a.active .rail-num {
  width: auto;
  opacity: 1;
}

.rail a.active .rail-line {
  width: 30px;
  background: var(--pub-sun);
}

/* Abaixo de 1600px a margem lateral não comporta o índice sem cobrir o conteúdo. */
@media (max-width: 1599px) {
  .rail {
    display: none;
  }
}
</style>
