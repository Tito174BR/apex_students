<script setup lang="ts">
// Acordeão com <details>/<summary> nativos (teclado e leitor de tela de graça), no
// desenho de lista numerada com linhas finas.
defineProps<{ items: { id: string; question: string; answer: string }[] }>()
</script>

<template>
  <div class="pub-rows faq">
    <details v-for="(item, index) in items" :key="item.id" class="faq-item">
      <summary>
        <span class="pub-row-num" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
        <span class="pub-row-title">{{ item.question }}</span>
        <span class="faq-toggle" aria-hidden="true"><i class="bi bi-plus-lg" /></span>
      </summary>
      <p class="pub-row-text">{{ item.answer }}</p>
    </details>
  </div>
</template>

<style scoped>
.faq-item {
  border-top: 1px solid var(--band-line);
}

summary {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr) 40px;
  gap: clamp(16px, 3vw, 40px);
  align-items: center;
  padding: clamp(18px, 2.2vw, 28px) 0;
  cursor: pointer;
  list-style: none;
}

summary::-webkit-details-marker {
  display: none;
}

summary .pub-row-title {
  margin: 0;
  font-size: clamp(19px, 1.9vw, 26px);
}

.faq-toggle {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  color: var(--band-em);
  font-size: calc(18px * var(--font-scale, 1));
  transition:
    transform 0.4s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.3s;
}

summary:hover .faq-toggle {
  background: color-mix(in srgb, var(--band-em) 12%, transparent);
}

.faq-item[open] .faq-toggle {
  transform: rotate(45deg);
}

.faq-item[open] .pub-row-num,
summary:hover .pub-row-num {
  border-color: var(--pub-sun);
  background: var(--pub-sun);
  color: var(--pub-ink);
}

.faq-item p {
  margin: 0 0 clamp(18px, 2.2vw, 28px);
  padding-left: calc(48px + clamp(16px, 3vw, 40px));
  animation: faq-open 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes faq-open {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
}

@media (max-width: 560px) {
  summary {
    grid-template-columns: 40px minmax(0, 1fr) 32px;
  }

  summary .pub-row-num {
    width: 38px;
    height: 38px;
  }

  .faq-item p {
    padding-left: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .faq-item p {
    animation: none;
  }
}
</style>
