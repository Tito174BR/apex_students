<script setup lang="ts">
import { ref, computed } from 'vue'

export interface FlashcardItem {
  id: string
  subject: string
  title: string
  progress: number
  meta: string
  icon: string
}

const props = defineProps<{ cards: FlashcardItem[] }>()

// `order` guarda os índices dos cards do front pro fundo da pilha.
// Avançar só gira esse array — os dados originais nunca mudam.
const order = ref(props.cards.map((_, i) => i))
const flying = ref<{ id: string; dir: 1 | -1 } | null>(null)
const dragX = ref(0)
const dragging = ref(false)
const suppressClick = ref(false)
let startX = 0

const visible = computed(() =>
  order.value
    .slice(0, 3)
    .map((cardIndex, pos) => ({ card: props.cards[cardIndex], pos }))
    .filter((entry): entry is { card: FlashcardItem; pos: number } => entry.card !== undefined),
)

function advance(dir: 1 | -1): void {
  if (flying.value || props.cards.length < 2) return
  const [frontIndex, ...rest] = order.value
  if (frontIndex === undefined) return
  const frontCard = props.cards[frontIndex]
  if (!frontCard) return
  flying.value = { id: frontCard.id, dir }
  window.setTimeout(() => {
    order.value = [...rest, frontIndex]
    flying.value = null
    dragX.value = 0
  }, 260)
}

function onStackClick(): void {
  if (suppressClick.value) {
    suppressClick.value = false
    return
  }
  advance(1)
}

function onPointerDown(event: PointerEvent): void {
  if (flying.value) return
  dragging.value = true
  startX = event.clientX
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  dragX.value = event.clientX - startX
}

function onPointerUp(): void {
  if (!dragging.value) return
  dragging.value = false
  if (Math.abs(dragX.value) > 60) {
    suppressClick.value = true
    advance(dragX.value < 0 ? 1 : -1)
  } else {
    dragX.value = 0
  }
}
</script>

<template>
  <div class="flashcard-stack" @click="onStackClick">
    <div
      v-for="{ card, pos } in visible"
      :key="card.id"
      :class="[
        'fc-card',
        `fc-pos-${pos}`,
        { 'fc-flying': flying?.id === card.id, 'fc-dragging': pos === 0 && dragging },
      ]"
      :style="
        pos === 0 && dragging
          ? { '--drag-x': `${dragX}px`, '--drag-rot': `${dragX / 18}deg` }
          : flying?.id === card.id
            ? {
                '--exit-x': flying.dir === 1 ? '160%' : '-160%',
                '--exit-rot': flying.dir === 1 ? '18deg' : '-18deg',
              }
            : undefined
      "
      @pointerdown="pos === 0 ? onPointerDown($event) : undefined"
      @pointermove="pos === 0 ? onPointerMove($event) : undefined"
      @pointerup="pos === 0 ? onPointerUp() : undefined"
      @pointercancel="pos === 0 ? onPointerUp() : undefined"
    >
      <i :class="['bi', card.icon]" />
      <template v-if="pos === 0">
        <small>{{ card.subject }}</small>
        <strong>{{ card.title }}</strong>
        <div class="fc-progress"><span :style="{ width: `${card.progress}%` }" /></div>
        <em><i class="bi bi-check2-circle" /> {{ card.meta }}</em>
      </template>
      <template v-else> <span /><span /> </template>
    </div>
    <div class="fc-hint"><i class="bi bi-hand-index-thumb" /> toque ou arraste</div>
  </div>
</template>

<style scoped>
.flashcard-stack {
  position: relative;
  /* Cresce com a largura da janela (telas grandes ganham cards maiores),
     mas com piso e teto pra não ficar minúsculo nem descomunal. */
  width: min(92vw, clamp(320px, 30vw, 620px));
  height: min(72vw, clamp(260px, 24vw, 480px));
  justify-self: center;
  cursor: grab;
  touch-action: pan-y;
  user-select: none;
}

.flashcard-stack:active {
  cursor: grabbing;
}

.fc-card {
  position: absolute;
  left: 50%;
  top: 50%;
  display: flex;
  flex-direction: column;
  gap: clamp(10px, 1.6%, 20px);
  width: 78%;
  padding: clamp(16px, 6%, 34px);
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
  border-radius: clamp(14px, 4%, 24px);
  background: var(--surface-2);
  box-shadow: 0 18px 40px color-mix(in srgb, var(--backdrop) 25%, transparent);
  transition:
    transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1),
    opacity 0.32s;
}

.fc-card > i {
  color: color-mix(in srgb, var(--accent) 70%, transparent);
  font-size: clamp(20px, 2vw, 34px);
}

.fc-card > span {
  display: block;
  height: clamp(7px, 0.7vw, 11px);
  border-radius: 99px;
  background: color-mix(in srgb, var(--muted) 22%, transparent);
}

.fc-card > span:last-child {
  width: 60%;
}

.fc-pos-2 {
  transform: translate(-58%, -78%) rotate(-9deg);
  opacity: 0.55;
}

.fc-pos-1 {
  transform: translate(-44%, -62%) rotate(6deg);
  opacity: 0.8;
}

.fc-pos-0 {
  z-index: 1;
  transform: translate(-50%, -38%) rotate(-2deg);
  border-color: color-mix(in srgb, var(--accent) 65%, transparent);
  background: var(--surface);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--accent) 18%, transparent),
    0 0 34px color-mix(in srgb, var(--accent) 22%, transparent),
    0 22px 50px color-mix(in srgb, var(--backdrop) 30%, transparent);
}

.fc-pos-0.fc-dragging {
  transition: none;
  transform: translate(calc(-50% + var(--drag-x)), -38%) rotate(var(--drag-rot));
}

.fc-pos-0.fc-flying {
  transition:
    transform 0.26s cubic-bezier(0.4, 0, 1, 1),
    opacity 0.26s;
  transform: translate(calc(-50% + var(--exit-x)), -38%) rotate(var(--exit-rot));
  opacity: 0;
}

.fc-card small {
  color: var(--accent);
  font-size: clamp(10px, 0.95vw, 15px);
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.fc-card strong {
  font-size: clamp(17px, 1.8vw, 29px);
  letter-spacing: -0.02em;
}

.fc-progress {
  height: clamp(7px, 0.7vw, 11px);
  border-radius: 99px;
  background: color-mix(in srgb, var(--muted) 18%, transparent);
  overflow: hidden;
}

.fc-progress span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent-3), var(--accent));
  transition: width 0.4s ease;
}

.fc-card em {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: clamp(11px, 1vw, 16px);
  font-style: normal;
}

.fc-card em i {
  color: var(--detail);
}

.fc-hint {
  position: absolute;
  left: 50%;
  bottom: -6px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--muted);
  font-size: clamp(11px, 0.9vw, 14px);
  font-weight: 650;
  opacity: 0.75;
  pointer-events: none;
  white-space: nowrap;
}

.fc-hint i {
  color: var(--accent);
}

@media (prefers-reduced-motion: reduce) {
  .fc-card {
    transition: none;
  }
}
</style>
