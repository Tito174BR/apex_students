<script setup lang="ts">
// Faixa final de chamada (troca o antigo .page-cta, que estava copiado em quatro views).
import { RouterLink } from 'vue-router'

withDefaults(
  defineProps<{
    to?: string
    href?: string
    label?: string
    note?: boolean
    tone?: 'ink' | 'sun'
  }>(),
  {
    tone: 'ink',
    to: '/comecar',
    href: undefined,
    label: 'Criar conta gratuita',
    note: false,
  },
)
</script>

<template>
  <section :class="['band', `band--${tone}`, 'cta-band']">
    <div class="pub-container cta-inner">
      <h2 class="pub-h2"><slot /></h2>
      <div class="cta-side">
        <div class="cta-actions">
          <a v-if="href" :href="href" class="primary-button"
            >{{ label }} <i class="bi bi-arrow-up-right"
          /></a>
          <RouterLink v-else :to="to" class="primary-button"
            >{{ label }} <i class="bi bi-arrow-up-right"
          /></RouterLink>
          <slot name="extra" />
        </div>
        <p v-if="note" class="cta-note">
          O Apex Student é independente.
          <RouterLink to="/apoie">Apoie o projeto ↗</RouterLink>
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Duas colunas: título à esquerda, ações e nota à direita, ocupando a largura toda. */
.cta-inner {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: clamp(20px, 4vw, 64px);
  align-items: center;
}

.cta-inner .pub-h2 {
  max-width: 22ch;
}

.cta-side {
  display: grid;
  gap: 14px;
  justify-items: end;
  text-align: right;
}

.cta-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 12px;
}

.cta-note {
  margin: 0;
  color: var(--band-muted);
  font-size: calc(14px * var(--font-scale, 1));
}

.cta-note a {
  color: var(--band-em);
  font-weight: 700;
}

@media (max-width: 800px) {
  .cta-inner {
    grid-template-columns: 1fr;
  }

  .cta-side {
    justify-items: start;
    text-align: left;
  }

  .cta-actions {
    justify-content: flex-start;
  }
}
</style>
