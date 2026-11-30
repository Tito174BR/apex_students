<script setup lang="ts">
// Selo de recurso em teste: o que ele promete pode mudar. Texto visível (não só o ícone) e `title`
// explicando, para leitor de tela e para quem passa o mouse.
</script>

<template>
  <span
    class="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2 py-0.5 align-middle text-[length:calc(11px*var(--font-scale,1))] font-bold text-muted"
    title="Recurso experimental: ainda em teste, pode mudar ou ter limites menores."
    data-testid="experimental-badge"
  >
    <i class="bi bi-flask" aria-hidden="true" />
    Experimental
  </span>
</template>
