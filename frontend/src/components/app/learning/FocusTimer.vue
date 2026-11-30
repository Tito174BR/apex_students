<script setup lang="ts">
// Temporizador de foco (Pomodoro) opcional, usável junto com qualquer rotina
// — gestão de tempo, não técnica de estudo (docs/pedagogia/tecnicas.md). É
// desligado por padrão, a duração é configurável e "sem cronômetro" é uma
// opção (regra candidata 7). Não altera o roteiro nem o progresso.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const PREF_KEY = 'apex-student-focus-timer'
const PRESETS = [
  { focus: 25, rest: 5, label: '25 + 5' },
  { focus: 50, rest: 10, label: '50 + 10' },
]

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const preset = ref(PRESETS[0]!)
const phase = ref<'off' | 'focus' | 'rest'>('off')
const remaining = ref(0)
const running = ref(false)
const finishedNote = ref('')
let timer: ReturnType<typeof setInterval> | null = null

try {
  const saved = JSON.parse(localStorage.getItem(PREF_KEY) ?? 'null') as { focus?: number } | null
  preset.value = PRESETS.find((p) => p.focus === saved?.focus) ?? PRESETS[0]!
} catch {
  // sem preferência salva
}

const label = computed(() => {
  const m = Math.floor(remaining.value / 60)
  const s = remaining.value % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
})

function tick(): void {
  if (!running.value) return
  remaining.value -= 1
  if (remaining.value > 0) return
  // Fim do bloco: avisa e já prepara o próximo (sem começar sozinho).
  if (phase.value === 'focus') {
    phase.value = 'rest'
    remaining.value = preset.value.rest * 60
    finishedNote.value = 'Bloco de foco concluído. Hora da pausa.'
  } else {
    phase.value = 'focus'
    remaining.value = preset.value.focus * 60
    finishedNote.value = 'Pausa concluída. Bora pro próximo bloco?'
  }
  running.value = false
}

function start(choice = preset.value): void {
  preset.value = choice
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ focus: choice.focus }))
  } catch {
    // localStorage indisponível
  }
  phase.value = 'focus'
  remaining.value = choice.focus * 60
  running.value = true
  finishedNote.value = ''
  open.value = false
}

function toggleRunning(): void {
  running.value = !running.value
  finishedNote.value = ''
}

function stop(): void {
  phase.value = 'off'
  running.value = false
  finishedNote.value = ''
  open.value = false
}

function onOutsideClick(event: MouseEvent): void {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}

onMounted(() => {
  timer = setInterval(tick, 1000)
  window.addEventListener('click', onOutsideClick)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  window.removeEventListener('click', onOutsideClick)
})
</script>

<template>
  <div ref="root" class="relative">
    <!-- Desligado: um botão discreto -->
    <button
      v-if="phase === 'off'"
      type="button"
      class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-bold text-muted transition hover:border-accent/50 hover:text-accent"
      :aria-expanded="open"
      aria-haspopup="true"
      title="Blocos de foco (Pomodoro) — opcional"
      @click="open = !open"
    >
      <i class="bi bi-hourglass-split" aria-hidden="true" />
      <span class="hidden xl:inline">Foco</span>
    </button>

    <!-- Ligado: contagem do bloco -->
    <div
      v-else
      class="inline-flex items-center gap-1 rounded-lg border px-1.5 py-1"
      :class="
        phase === 'rest' ? 'border-accent-2/50 bg-accent-2/10' : 'border-accent/50 bg-accent/10'
      "
    >
      <span
        class="px-1.5 font-mono text-sm font-bold tabular-nums"
        :class="phase === 'rest' ? 'text-accent-2' : 'text-accent'"
        role="timer"
        :aria-label="phase === 'rest' ? 'Tempo de pausa' : 'Tempo do bloco de foco'"
      >
        <i
          class="bi"
          :class="phase === 'rest' ? 'bi-cup-hot' : 'bi-hourglass-split'"
          aria-hidden="true"
        />
        {{ label }}
      </span>
      <button
        type="button"
        class="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface hover:text-text"
        :aria-label="running ? 'Pausar contagem' : 'Continuar contagem'"
        @click="toggleRunning"
      >
        <i class="bi" :class="running ? 'bi-pause-fill' : 'bi-play-fill'" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface hover:text-text"
        aria-label="Desligar blocos de foco"
        @click="stop"
      >
        <i class="bi bi-x-lg text-xs" aria-hidden="true" />
      </button>
    </div>

    <!-- Escolha do bloco -->
    <div
      v-if="open"
      class="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-border bg-surface p-3 shadow-xl"
      role="dialog"
      aria-label="Blocos de foco"
    >
      <p class="text-sm font-extrabold text-text">Blocos de foco</p>
      <p class="mt-0.5 text-xs text-muted">
        Opcional, junto com a sua rotina. A duração é sugestão — escolha a que funciona pra você.
      </p>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <button
          v-for="choice in PRESETS"
          :key="choice.focus"
          type="button"
          class="cursor-pointer rounded-lg border px-2 py-2 text-sm font-bold transition"
          :class="
            preset.focus === choice.focus
              ? 'border-accent bg-accent/10 text-accent'
              : 'border-border text-text hover:border-accent/50'
          "
          @click="start(choice)"
        >
          {{ choice.label }} min
        </button>
      </div>
      <button
        type="button"
        class="mt-2 w-full cursor-pointer rounded-lg px-2 py-2 text-xs font-bold text-muted hover:bg-surface-2 hover:text-text"
        @click="stop"
      >
        Sem cronômetro
      </button>
    </div>

    <p
      v-if="finishedNote"
      class="absolute right-0 z-20 mt-2 w-56 rounded-lg bg-text px-3 py-2 text-xs font-bold text-bg shadow-lg"
      role="status"
    >
      {{ finishedNote }}
    </p>
  </div>
</template>
