<script setup lang="ts">
// Rótulo numerado + título + texto de apoio de uma faixa. O título vem no slot
// padrão para poder destacar um trecho com <em>.
defineProps<{ number?: string; label: string; as?: 'h1' | 'h2' }>()
</script>

<template>
  <header class="section-heading">
    <p class="pub-eyebrow">
      <b v-if="number">{{ number }}</b>
      <span v-if="number" aria-hidden="true">·</span>
      {{ label }}
    </p>
    <component :is="as ?? 'h2'" :class="as === 'h1' ? 'pub-h1' : 'pub-h2'"><slot /></component>
    <p v-if="$slots.text" class="pub-lead"><slot name="text" /></p>
  </header>
</template>

<style scoped>
.section-heading {
  display: grid;
  gap: 12px;
  justify-items: start;
}
</style>
