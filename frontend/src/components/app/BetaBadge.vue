<script setup lang="ts">
// Selo de quem participou do beta do Apex Student. Fica no perfil mesmo depois
// dos 90 dias do plano do beta: é reconhecimento, não benefício.
</script>

<template>
  <span
    class="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
    title="Participou do beta do Apex Student"
    data-testid="beta-badge"
  >
    <i class="bi bi-rocket-takeoff-fill" aria-hidden="true" />
    Beta
    <span class="sr-only">tester do Apex Student</span>
  </span>
</template>
