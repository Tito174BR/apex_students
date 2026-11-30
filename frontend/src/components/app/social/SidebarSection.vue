<script setup lang="ts">
// Seção recolhível no estilo do VS Code: cabeçalho fino em caixa alta com
// chevron, ações que aparecem no hover/foco e conteúdo que some ao recolher.
const props = defineProps<{
  id: string
  title: string
  count?: number
  open: boolean
  /** Cor da seção (uma das cores do tema ativo). */
  tone?: 'accent' | 'pop' | 'grow' | 'accent-2'
}>()

const DOT = { accent: 'bg-accent', pop: 'bg-pop', grow: 'bg-grow', 'accent-2': 'bg-accent-2' }
const BADGE = {
  accent: 'bg-accent/15 text-text',
  pop: 'bg-pop/25 text-text',
  grow: 'bg-grow/20 text-text',
  'accent-2': 'bg-accent-2/15 text-text',
}
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <section
    class="group/section flex min-h-0 flex-col border-t border-border first:border-t-0"
    :aria-labelledby="`${props.id}-header`"
  >
    <div class="flex items-center gap-1 px-2 py-1.5">
      <button
        :id="`${props.id}-header`"
        type="button"
        class="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wider text-muted uppercase transition hover:text-text"
        :aria-expanded="open"
        :aria-controls="`${props.id}-body`"
        @click="emit('toggle')"
      >
        <i
          class="bi bi-chevron-right text-[length:calc(10px*var(--font-scale,1))] transition-transform duration-150"
          :class="{ 'rotate-90': open }"
          aria-hidden="true"
        />
        <span
          v-if="tone"
          :class="['h-2 w-2 flex-none rounded-full', DOT[tone]]"
          aria-hidden="true"
        />
        <span class="truncate">{{ title }}</span>
        <span
          v-if="count !== undefined"
          :class="[
            'rounded-full px-1.5 text-[length:calc(10px*var(--font-scale,1))] tracking-normal tabular-nums',
            tone ? BADGE[tone] : 'bg-surface-2',
          ]"
          >{{ count }}</span
        >
      </button>
      <!-- Ações: visíveis no hover/foco da seção (e sempre no toque) -->
      <div
        class="flex items-center gap-0.5 opacity-100 transition lg:opacity-0 lg:group-focus-within/section:opacity-100 lg:group-hover/section:opacity-100"
      >
        <slot name="actions" />
      </div>
    </div>
    <div v-show="open" :id="`${props.id}-body`" class="flex min-h-0 flex-1 flex-col">
      <slot />
    </div>
  </section>
</template>
