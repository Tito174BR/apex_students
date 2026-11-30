<script setup lang="ts">
// Jogo da memória com os pares do próprio aluno: cada par vira duas cartas
// (questão ↔ regra certa, conceito ↔ exemplo). Treina "lembrar" como os
// cartões, sem cronômetro e sem pontuação por volume (regras 7 e 13 —
// docs/pedagogia). Não mexe no progresso.
import { computed, onBeforeUnmount, ref } from 'vue'
import {
  buildMemoryBoard,
  isMatch,
  seededRandom,
  type MemoryCard,
  type PracticePair,
} from '@/lib/practiceDeck'

const props = defineProps<{ pairs: PracticePair[] }>()
const emit = defineEmits<{ exit: [] }>()

const board = ref<MemoryCard[]>([])
const matched = ref(new Set<string>())
const open = ref<MemoryCard[]>([])
const attempts = ref(0)
const announcement = ref('')
let hideTimer: ReturnType<typeof setTimeout> | null = null

function newGame(): void {
  clearHide()
  board.value = buildMemoryBoard(props.pairs, seededRandom(Date.now()))
  matched.value = new Set()
  open.value = []
  attempts.value = 0
  announcement.value = ''
}

function clearHide(): void {
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = null
}

const totalPairs = computed(() => board.value.length / 2)
const finished = computed(() => totalPairs.value > 0 && matched.value.size === totalPairs.value)
const pairById = computed(() => new Map(props.pairs.map((p) => [p.id, p])))

function isFaceUp(card: MemoryCard): boolean {
  return matched.value.has(card.pairId) || open.value.includes(card)
}

function flip(card: MemoryCard): void {
  if (isFaceUp(card)) return
  // Terceiro clique com duas cartas erradas abertas: fecha as duas na hora.
  if (open.value.length === 2) {
    clearHide()
    open.value = []
  }
  open.value = [...open.value, card]
  if (open.value.length < 2) {
    announcement.value = `Carta aberta: ${card.text}`
    return
  }
  attempts.value += 1
  const [a, b] = open.value as [MemoryCard, MemoryCard]
  if (isMatch(a, b)) {
    matched.value = new Set(matched.value).add(a.pairId)
    open.value = []
    announcement.value = `Par formado. ${matched.value.size} de ${totalPairs.value}.`
  } else {
    announcement.value = `Não formam par: ${b.text}`
    hideTimer = setTimeout(() => {
      open.value = []
      hideTimer = null
    }, 1400)
  }
}

function cardLabel(card: MemoryCard): string {
  const kind = sideLabel(card)
  return isFaceUp(card) ? `${kind}: ${card.text}` : 'Carta virada'
}

function sideLabel(card: MemoryCard): string {
  const source = pairById.value.get(card.pairId)?.source
  if (source === 'teoria') return card.side === 'prompt' ? 'Conceito' : 'Exemplo'
  return card.side === 'prompt' ? 'Questão' : 'Regra'
}

onBeforeUnmount(clearHide)
newGame()
</script>

<template>
  <div>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="text-sm text-muted">
        Ache os pares: cada questão com a sua regra, cada conceito com o seu exemplo.
      </p>
      <p class="text-xs font-bold text-muted tabular-nums">
        {{ matched.size }}/{{ totalPairs }} pares · {{ attempts }}
        {{ attempts === 1 ? 'tentativa' : 'tentativas' }}
      </p>
    </div>

    <p class="sr-only" aria-live="polite">{{ announcement }}</p>

    <div
      v-if="finished"
      class="mt-5 flex flex-col items-center gap-3 rounded-xl border border-accent/30 bg-accent/6 px-6 py-8 text-center"
    >
      <i class="bi bi-grid-3x3-gap text-3xl text-accent" aria-hidden="true" />
      <p class="text-base font-extrabold text-text">Todos os pares formados</p>
      <p class="text-sm text-muted">
        {{ totalPairs }} pares em {{ attempts }} tentativas. É só treino — não muda seu progresso.
      </p>
      <div class="mt-1 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          class="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm font-bold text-text transition hover:border-accent/50"
          @click="emit('exit')"
        >
          Voltar
        </button>
        <button type="button" class="primary-button compact" @click="newGame">
          <i class="bi bi-arrow-repeat" aria-hidden="true" /> Jogar de novo
        </button>
      </div>
    </div>

    <ul class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      <li v-for="card in board" :key="card.key">
        <button
          type="button"
          class="flex h-36 w-full flex-col rounded-xl border p-3 text-left transition sm:h-40"
          :class="
            matched.has(card.pairId)
              ? 'cursor-default border-accent/40 bg-accent/8'
              : isFaceUp(card)
                ? 'cursor-default border-accent bg-surface'
                : 'cursor-pointer border-border bg-surface-2 hover:border-accent/50'
          "
          :aria-label="cardLabel(card)"
          :aria-pressed="isFaceUp(card)"
          @click="flip(card)"
        >
          <template v-if="isFaceUp(card)">
            <span
              class="text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
            >
              {{ sideLabel(card) }}
              <i v-if="matched.has(card.pairId)" class="bi bi-check-lg" aria-hidden="true" />
            </span>
            <span
              class="scrollbar-theme mt-1 min-h-0 flex-1 overflow-y-auto text-sm leading-snug text-text"
              >{{ card.text }}</span
            >
          </template>
          <span
            v-else
            class="grid flex-1 place-items-center text-2xl text-muted"
            aria-hidden="true"
          >
            <i class="bi bi-question-lg" />
          </span>
        </button>
      </li>
    </ul>

    <div v-if="!finished" class="mt-5 flex justify-between gap-2">
      <button
        type="button"
        class="cursor-pointer rounded-lg px-3 py-2 text-sm font-bold text-muted transition hover:bg-surface-2 hover:text-text"
        @click="emit('exit')"
      >
        Sair
      </button>
      <button
        type="button"
        class="cursor-pointer rounded-lg px-3 py-2 text-sm font-bold text-muted transition hover:bg-surface-2 hover:text-text"
        @click="newGame"
      >
        <i class="bi bi-shuffle" aria-hidden="true" /> Embaralhar de novo
      </button>
    </div>
  </div>
</template>
