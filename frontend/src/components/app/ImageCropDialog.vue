<script setup lang="ts">
// Escolher a parte da foto/capa que aparece: arrastar posiciona, o controle (ou a roda do mouse,
// ou + e −) aproxima. A área sai em pixels da imagem original (lib/imageUpload.ts → viewCrop).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CROP_RATIO, MAX_ZOOM, viewCrop, type CropRect, type ImageKind } from '@/lib/imageUpload'

const props = defineProps<{ file: File; kind: ImageKind }>()
const emit = defineEmits<{ confirm: [crop: CropRect]; cancel: [] }>()

const url = URL.createObjectURL(props.file)
const natural = ref<{ width: number; height: number } | null>(null)
const zoom = ref(1)
const center = ref({ x: 0, y: 0 })
const viewport = ref<HTMLDivElement | null>(null)
const failed = ref(false)

const ratio = CROP_RATIO[props.kind]
const title = props.kind === 'avatar' ? 'Ajustar foto' : 'Ajustar capa'

const crop = computed<CropRect | null>(() =>
  natural.value
    ? viewCrop(
        natural.value.width,
        natural.value.height,
        ratio,
        zoom.value,
        center.value.x,
        center.value.y,
      )
    : null,
)

// A imagem é posicionada em % do quadro: assim não depende do tamanho da tela.
const imageStyle = computed(() => {
  const area = crop.value
  const size = natural.value
  if (!area || !size) return {}
  return {
    width: `${(size.width / area.sw) * 100}%`,
    height: `${(size.height / area.sh) * 100}%`,
    left: `${(-area.sx / area.sw) * 100}%`,
    top: `${(-area.sy / area.sh) * 100}%`,
  }
})

function onLoad(event: Event): void {
  const image = event.target as HTMLImageElement
  natural.value = { width: image.naturalWidth, height: image.naturalHeight }
  center.value = { x: image.naturalWidth / 2, y: image.naturalHeight / 2 }
}

// Recentra a partir do recorte já limitado: arrastar além da borda não acumula.
function moveBy(dxSource: number, dySource: number): void {
  const area = crop.value
  if (!area) return
  center.value = { x: area.sx + area.sw / 2 + dxSource, y: area.sy + area.sh / 2 + dySource }
}

let drag: { x: number; y: number; scale: number } | null = null

function onPointerDown(event: PointerEvent): void {
  const area = crop.value
  const box = viewport.value?.getBoundingClientRect()
  if (!area || !box) return
  drag = { x: event.clientX, y: event.clientY, scale: area.sw / box.width }
  viewport.value?.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!drag) return
  // Arrastar a imagem para a direita mostra o que está à esquerda.
  moveBy(-(event.clientX - drag.x) * drag.scale, -(event.clientY - drag.y) * drag.scale)
  drag.x = event.clientX
  drag.y = event.clientY
}

function onPointerUp(): void {
  drag = null
}

function setZoom(value: number): void {
  zoom.value = Math.min(MAX_ZOOM, Math.max(1, value))
}

function onWheel(event: WheelEvent): void {
  setZoom(zoom.value * (event.deltaY < 0 ? 1.1 : 1 / 1.1))
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    // Não deixa o Esc chegar ao modal de baixo (ex.: edição do perfil), que fecharia junto.
    event.stopPropagation()
    return emit('cancel')
  }
  const area = crop.value
  if (!area) return
  const step = area.sw * 0.05
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }
  const move = moves[event.key]
  if (move) {
    event.preventDefault()
    moveBy(move[0], move[1])
  } else if (event.key === '+' || event.key === '=') setZoom(zoom.value + 0.2)
  else if (event.key === '-') setZoom(zoom.value - 0.2)
}

function confirm(): void {
  if (crop.value) emit('confirm', crop.value)
}

onMounted(() => viewport.value?.focus())
onBeforeUnmount(() => URL.revokeObjectURL(url))
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-[150] grid place-items-center bg-black/60 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      @click.self="emit('cancel')"
    >
      <div class="w-full max-w-lg rounded-2xl border border-border bg-surface p-4 shadow-xl sm:p-5">
        <h2 class="text-base font-extrabold text-text">{{ title }}</h2>
        <p class="mt-1 text-xs text-muted">
          Arraste para escolher a parte que aparece e use o controle para aproximar.
        </p>

        <div
          ref="viewport"
          class="relative mx-auto mt-4 cursor-grab touch-none overflow-hidden rounded-xl bg-surface-2 outline-none select-none focus-visible:ring-4 focus-visible:ring-accent/40 active:cursor-grabbing"
          :class="kind === 'avatar' ? 'w-64 max-w-full' : 'w-full'"
          :style="{ aspectRatio: String(ratio) }"
          tabindex="0"
          aria-label="Área do recorte. Setas movem, + e − aproximam."
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @wheel.prevent="onWheel"
          @keydown="onKeydown"
        >
          <img
            :src="url"
            alt=""
            draggable="false"
            class="pointer-events-none absolute max-w-none"
            :style="imageStyle"
            @load="onLoad"
            @error="failed = true"
          />
          <!-- A foto aparece redonda no app: mostra o círculo por cima do quadrado. -->
          <div
            v-if="kind === 'avatar'"
            class="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(0_0_0/0.45)]"
            aria-hidden="true"
          />
        </div>
        <p v-if="failed" class="mt-3 text-sm font-semibold text-danger" role="alert">
          Não deu pra abrir essa imagem.
        </p>

        <label class="mt-4 flex items-center gap-3 text-sm text-muted">
          <i class="bi bi-zoom-out" aria-hidden="true" />
          <span class="sr-only">Aproximar</span>
          <input
            type="range"
            class="w-full accent-[var(--accent)]"
            min="1"
            :max="MAX_ZOOM"
            step="0.01"
            :value="zoom"
            @input="setZoom(Number(($event.target as HTMLInputElement).value))"
          />
          <i class="bi bi-zoom-in" aria-hidden="true" />
        </label>

        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            class="rounded-xl px-4 py-2 text-sm font-bold text-muted hover:text-text"
            @click="emit('cancel')"
          >
            Cancelar
          </button>
          <button
            type="button"
            class="rounded-xl bg-accent px-4 py-2 text-sm font-extrabold text-on-accent disabled:opacity-50"
            :disabled="!crop || failed"
            @click="confirm"
          >
            Usar esta parte
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
