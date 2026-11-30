<script setup lang="ts">
// Etiqueta de cobertura do catálogo (BR-CONTENT-011/012) com explicação ao passar o cursor ou
// focar. CSS próprio: aparece no cadastro público (sem o CSS do app) e dentro do app.
import { computed, useId } from 'vue'

const props = defineProps<{
  kind: 'partial' | 'possible'
  /** Fora de botão/link: a etiqueta recebe foco pelo teclado (dentro de botão, não pode). */
  focusable?: boolean
}>()

const TEXT = {
  partial: {
    label: 'Parcial',
    tip: 'Ainda não temos o conteúdo completo deste concurso. Achou um bom material (edital, apostila, resumo)? Contribua enviando pelo Feedback, dentro do app.',
  },
  possible: {
    label: 'Possível',
    tip: 'Tema atual que pode cair, mas não está confirmado no último edital. Estude depois dos assuntos confirmados.',
  },
} as const

const content = computed(() => TEXT[props.kind])
const tipId = useId()
</script>

<template>
  <span
    class="content-tag"
    :class="kind"
    :tabindex="focusable ? 0 : undefined"
    :aria-describedby="tipId"
  >
    {{ content.label }}
    <span :id="tipId" role="tooltip" class="content-tip">{{ content.tip }}</span>
  </span>
</template>

<style scoped>
.content-tag {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  padding: 2px 8px;
  border: 1px solid currentColor;
  border-radius: 99px;
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.02em;
  line-height: 1.4;
  white-space: nowrap;
  cursor: help;
}

.content-tag.partial {
  color: var(--pop-2);
}

.content-tag.possible {
  color: var(--muted);
  border-style: dashed;
}

.content-tag:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.content-tip {
  position: absolute;
  z-index: 30;
  right: 0;
  bottom: calc(100% + 8px);
  width: min(260px, 70vw);
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 12px 30px color-mix(in srgb, #000 18%, transparent);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 500;
  letter-spacing: 0;
  line-height: 1.45;
  text-align: left;
  white-space: normal;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.15s;
}

.content-tag:hover .content-tip,
.content-tag:focus-visible .content-tip {
  opacity: 1;
  visibility: visible;
}
</style>
