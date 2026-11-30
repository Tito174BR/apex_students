<script setup lang="ts">
// Ícone de ajuda: o texto abre ao passar o cursor, ao focar com Tab e ao tocar; fecha ao sair, com
// Esc ou ao tocar fora. É um `tooltip` ligado ao botão por `aria-describedby`.
import { onBeforeUnmount, onMounted, ref, useId } from 'vue'

const props = withDefaults(defineProps<{ label: string; testid?: string }>(), {
  testid: 'help-tip',
})

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const id = useId()

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !open.value) return
  open.value = false
  // Esc fecha só a ajuda; quem está em volta (um modal, por exemplo) não fecha junto.
  event.stopPropagation()
}

// No toque não há "sair de cima": tocar fora fecha.
function outside(event: PointerEvent): void {
  if (open.value && !root.value?.contains(event.target as Node)) open.value = false
}

onMounted(() => document.addEventListener('pointerdown', outside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <span
    ref="root"
    class="relative inline-block shrink-0"
    @mouseenter="open = true"
    @mouseleave="open = false"
    @focusin="open = true"
    @focusout="open = false"
    @keydown="onKeydown"
  >
    <button
      type="button"
      class="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-surface-2 hover:text-accent focus-visible:text-accent"
      :aria-label="props.label"
      :aria-describedby="id"
      :aria-expanded="open"
      :data-testid="`${props.testid}-toggle`"
      @click="open = true"
    >
      <i class="bi bi-question-circle-fill" aria-hidden="true" />
    </button>
    <!-- `pt-2` no lugar de margem: o cursor vai do ícone ao texto sem "sair" da ajuda. -->
    <div
      v-if="open"
      :id="id"
      role="tooltip"
      class="help-pop absolute top-full left-0 z-10 w-[min(22rem,calc(100vw-4rem))] pt-2"
      :data-testid="props.testid"
    >
      <div class="rounded-xl border border-border bg-surface p-4 text-sm text-text shadow-xl">
        <slot />
      </div>
    </div>
  </span>
</template>

<style scoped>
.help-pop {
  animation: rise 0.12s ease-out;
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .help-pop {
    animation: none;
  }
}
</style>
