<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'

const props = defineProps<{ minutes: number }>()

const remaining = ref(props.minutes * 60)
const running = ref(false)
let timer: ReturnType<typeof setInterval> | null = null

const total = computed(() => props.minutes * 60)
const done = computed(() => remaining.value <= 0)
const label = computed(() => {
  const m = Math.floor(remaining.value / 60)
  const s = remaining.value % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
})
// Anel: circunferência de r=52.
const CIRCUMFERENCE = 2 * Math.PI * 52
const dash = computed(() => CIRCUMFERENCE * (remaining.value / total.value))

function toggle(): void {
  if (running.value) return stop()
  running.value = true
  timer = setInterval(() => {
    remaining.value -= 1
    if (remaining.value <= 0) stop()
  }, 1000)
}

function stop(): void {
  running.value = false
  if (timer) clearInterval(timer)
  timer = null
}

function reset(): void {
  stop()
  remaining.value = total.value
}

onBeforeUnmount(stop)
</script>

<template>
  <div class="flex flex-col items-center gap-5 py-4 text-center">
    <div class="relative grid h-40 w-40 place-items-center">
      <svg viewBox="0 0 120 120" class="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r="52" fill="none" stroke="var(--surface-2)" stroke-width="8" />
        <circle
          cx="60"
          cy="60"
          r="52"
          fill="none"
          stroke="var(--accent)"
          stroke-width="8"
          stroke-linecap="round"
          :stroke-dasharray="CIRCUMFERENCE"
          :stroke-dashoffset="CIRCUMFERENCE - dash"
          class="transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      <div>
        <p class="font-mono text-3xl font-extrabold text-text tabular-nums" role="timer">
          {{ label }}
        </p>
        <p
          class="text-[length:calc(11px*var(--font-scale,1))] font-bold tracking-wide text-muted uppercase"
        >
          {{ done ? 'pausa concluída' : running ? 'descansando' : 'pausa' }}
        </p>
      </div>
    </div>
    <p class="max-w-xs text-sm text-muted">
      <i class="bi bi-cup-hot text-accent" aria-hidden="true" /> Levante, beba água e fique longe do
      celular. O cérebro também consolida o que aprendeu na pausa.
    </p>
    <div class="flex gap-2">
      <button
        v-if="!done"
        type="button"
        class="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-bold text-on-accent transition hover:brightness-110"
        @click="toggle"
      >
        <i class="bi" :class="running ? 'bi-pause-fill' : 'bi-play-fill'" aria-hidden="true" />
        {{ running ? 'Pausar contagem' : 'Começar pausa' }}
      </button>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-bold text-muted transition hover:text-text"
        @click="reset"
      >
        <i class="bi bi-arrow-counterclockwise" aria-hidden="true" /> Reiniciar
      </button>
    </div>
  </div>
</template>
