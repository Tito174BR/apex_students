<script setup lang="ts">
// Ícone do título dos modais num quadrado com uma das cores do tema ativo
// (cada paleta tem as suas: azul, verde e vermelho não repetem cor).
type Tone = 'accent' | 'pop' | 'grow' | 'accent-2'

withDefaults(defineProps<{ icon: string; tone?: Tone }>(), { tone: 'accent' })

const TONES: Record<Tone, string> = {
  accent: 'bg-accent/12 text-accent',
  pop: 'bg-pop/20 text-pop-2',
  grow: 'bg-grow/15 text-grow',
  'accent-2': 'bg-accent-2/12 text-accent-2',
}
</script>

<template>
  <span
    :class="['grid h-8 w-8 flex-none place-items-center rounded-lg text-base', TONES[tone]]"
    aria-hidden="true"
    ><i :class="['bi', icon]"
  /></span>
</template>
