<script setup lang="ts">
// Abertura das páginas internas: faixa escura com rótulo, título grande e texto.
// Ações no slot `actions`; uma ilustração opcional no slot `art` (some no celular).
import { RouterLink } from 'vue-router'

defineProps<{ label: string }>()
</script>

<template>
  <section class="band band--ink page-hero">
    <div :class="['pub-container', 'hero-inner', { 'has-art': $slots.art }]">
      <div class="hero-copy">
        <nav class="crumbs" aria-label="Você está em">
          <RouterLink to="/" class="crumb-home"
            ><i class="bi bi-arrow-left" aria-hidden="true" /> Início</RouterLink
          >
          <span aria-hidden="true">/</span>
          <span class="pub-eyebrow" aria-current="page">{{ label }}</span>
        </nav>
        <h1 class="pub-h1"><slot /></h1>
        <p v-if="$slots.text" class="pub-lead"><slot name="text" /></p>
        <div v-if="$slots.actions" class="hero-actions"><slot name="actions" /></div>
      </div>
      <div v-if="$slots.art" class="hero-art" aria-hidden="true"><slot name="art" /></div>
    </div>
  </section>
</template>

<style scoped>
.crumbs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  color: var(--band-muted);
  font-size: calc(13px * var(--font-scale, 1));
}

.crumb-home {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--band-line);
  border-radius: 999px;
  color: var(--band-text);
  font-weight: 700;
  text-decoration: none;
  transition:
    background-color 0.2s,
    border-color 0.2s;
}

.crumb-home:hover {
  border-color: var(--band-em);
  background: color-mix(in srgb, var(--band-em) 10%, transparent);
}

.crumb-home i {
  transition: transform 0.25s;
}

.crumb-home:hover i {
  transform: translateX(-3px);
}

/* Entrada em câmera lenta, igual à da home. */
.hero-copy > *,
.hero-art {
  animation: page-rise 1s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.hero-copy > :nth-child(2) {
  animation-delay: 0.1s;
}
.hero-copy > :nth-child(3) {
  animation-delay: 0.22s;
}
.hero-copy > :nth-child(4) {
  animation-delay: 0.34s;
}
.hero-art {
  animation-duration: 1.4s;
  animation-delay: 0.2s;
}

@keyframes page-rise {
  from {
    opacity: 0;
    transform: translateY(28px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero-copy > *,
  .hero-art {
    animation: none;
  }
}

.page-hero {
  padding-block: clamp(28px, 4.4vw, 64px) clamp(28px, 4vw, 56px);
}

.hero-inner {
  display: grid;
  align-items: center;
  gap: clamp(20px, 3vw, 48px);
}

.hero-inner.has-art {
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 0.8fr);
}

.hero-copy {
  display: grid;
  gap: 18px;
  justify-items: start;
  min-width: 0;
}

.hero-copy .pub-h1 {
  max-width: 20ch;
  font-size: clamp(34px, 5vw, 72px);
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 4px;
}

.hero-art {
  display: grid;
  justify-items: center;
}

@media (max-width: 900px) {
  .hero-inner.has-art {
    grid-template-columns: 1fr;
  }

  /* Empilhada, a ilustração só abria um vão grande embaixo do texto. */
  .hero-art {
    display: none;
  }
}

@media (max-width: 560px) {
  .hero-actions > * {
    flex: 1 1 100%;
  }
}
</style>
