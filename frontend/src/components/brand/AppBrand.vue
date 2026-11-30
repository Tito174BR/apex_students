<script setup lang="ts">
// As cores do símbolo vêm de --brand-from/--brand-to (assets/main.css), então
// a logo acompanha a paleta do ambiente ([data-palette] em tailwind.css).
// O id do gradiente é único por instância: com id repetido, todo url(#id)
// apontaria pro primeiro <linearGradient> do DOM — que pode estar fora do
// escopo da paleta e resolver as variáveis com as cores erradas.
import { useId } from 'vue'

const gradientId = `apex-brand-gradient-${useId()}`

withDefaults(defineProps<{ compact?: boolean; label?: boolean; responsive?: boolean }>(), {
  compact: false,
  label: true,
  responsive: false,
})
</script>

<template>
  <span :class="['apex-brand', { compact, responsive }]">
    <svg class="apex-brand-symbol" viewBox="0 0 32 34" aria-hidden="true">
      <defs>
        <linearGradient
          :id="gradientId"
          x1="3"
          y1="31"
          x2="28"
          y2="2"
          gradientUnits="userSpaceOnUse"
        >
          <stop class="apex-brand-stop-from" />
          <stop offset="1" class="apex-brand-stop-to" />
        </linearGradient>
      </defs>
      <path
        :fill="`url(#${gradientId})`"
        fill-rule="evenodd"
        d="M15.2 1.5 31 32h-8.7l-6.8-13.6L9.9 29H1L15.2 1.5Zm.1 11.3-3 6.1 3.2-2.5 3.8 7.5h3.9l-7.9-15.4v4.3Z"
        clip-rule="evenodd"
      />
    </svg>
    <span v-if="label" class="apex-brand-label">Apex Student</span>
  </span>
</template>

<style scoped>
.apex-brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  color: inherit;
  font-weight: 850;
  letter-spacing: -0.03em;
}

.apex-brand-symbol {
  width: 27px;
  height: 29px;
  flex: none;
}

.apex-brand-stop-from {
  stop-color: var(--brand-from, #2563eb);
  transition: stop-color 0.3s ease;
}

.apex-brand-stop-to {
  stop-color: var(--brand-to, #22d3ee);
  transition: stop-color 0.3s ease;
}

.apex-brand-label {
  white-space: nowrap;
}

.apex-brand.compact {
  gap: 9px;
  font-size: 0.9em;
}

.apex-brand.compact .apex-brand-symbol {
  width: 22px;
  height: 24px;
}

@media (max-width: 420px) {
  .apex-brand.responsive .apex-brand-stop-from {
    stop-color: var(--brand-from, #2563eb);
    transition: stop-color 0.3s ease;
  }

  .apex-brand-stop-to {
    stop-color: var(--brand-to, #22d3ee);
    transition: stop-color 0.3s ease;
  }

  .apex-brand-label {
    display: none;
  }

  .apex-brand.responsive {
    gap: 0;
  }
}
</style>
