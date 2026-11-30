<script setup lang="ts">
import { ref, watch, nextTick, onBeforeUnmount } from 'vue'
import { RouterLink } from 'vue-router'
import type { SubjectVisual } from '@/lib/subjectVisuals'

export interface CarouselTopic {
  id: string
  title: string
  subtitle: string
  visual: SubjectVisual
  badge: string
  /** Rota da sessão de estudo do assunto. */
  to: string
  /** 0–100: progresso da sessão em andamento, se houver. */
  progress?: number
  highlight?: boolean
}

const props = withDefaults(defineProps<{ items: CarouselTopic[]; loading?: boolean }>(), {
  loading: false,
})

const track = ref<HTMLElement | null>(null)
const canPrev = ref(false)
const canNext = ref(false)
const isDragging = ref(false)

function updateEdges(): void {
  const el = track.value
  if (!el) return
  canPrev.value = el.scrollLeft > 4
  canNext.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
}

function step(direction: 1 | -1): void {
  const el = track.value
  if (!el) return
  const card = el.querySelector<HTMLElement>('[data-card]')
  const distance = card ? card.offsetWidth + 16 : el.clientWidth * 0.8
  el.scrollBy({ left: direction * distance, behavior: 'smooth' })
}

// Arrastar com o mouse (no touch o scroll nativo já resolve). O snap fica
// desligado durante o arraste pra não brigar com o scrollLeft manual; ao
// soltar, ele volta e encaixa no card mais próximo. O ponteiro só é
// capturado depois de um movimento real — capturar no pointerdown faria o
// clique nos links de crédito das imagens nunca chegar no link.
let pressed = false
let startX = 0
let startScroll = 0
let moved = false

function onPointerDown(event: PointerEvent): void {
  if (event.pointerType !== 'mouse' || event.button !== 0 || !track.value) return
  pressed = true
  moved = false
  startX = event.clientX
  startScroll = track.value.scrollLeft
}

function onPointerMove(event: PointerEvent): void {
  if (!pressed || !track.value) return
  const delta = event.clientX - startX
  if (!isDragging.value) {
    if (Math.abs(delta) <= 4) return
    isDragging.value = true
    moved = true
    track.value.setPointerCapture(event.pointerId)
  }
  track.value.scrollLeft = startScroll - delta
}

function onPointerUp(event: PointerEvent): void {
  pressed = false
  if (!isDragging.value || !track.value) return
  isDragging.value = false
  track.value.releasePointerCapture(event.pointerId)
}

// Um arraste não deve virar clique nos links de crédito das imagens.
function onClickCapture(event: MouseEvent): void {
  if (moved) {
    event.preventDefault()
    event.stopPropagation()
    moved = false
  }
}

// O trilho só existe depois do carregamento (v-else), então observa quando
// ele aparece em vez de só no mount.
const resizeObserver = new ResizeObserver(updateEdges)

watch(track, (el, previous) => {
  if (previous) resizeObserver.unobserve(previous)
  if (el) {
    resizeObserver.observe(el)
    updateEdges()
  }
})

onBeforeUnmount(() => resizeObserver.disconnect())

watch(
  () => props.items,
  async () => {
    await nextTick()
    updateEdges()
  },
)
</script>

<template>
  <section aria-labelledby="continue-title">
    <div class="mb-3 flex items-center justify-between gap-4">
      <h2
        id="continue-title"
        class="flex items-center gap-2 text-base font-extrabold tracking-[-0.01em] text-text"
      >
        <i class="bi bi-play-circle-fill text-lg text-accent" aria-hidden="true" />
        Continue de onde parou
      </h2>
      <div class="hidden gap-2 sm:flex">
        <button
          type="button"
          class="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-border bg-surface text-text shadow-sm transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border disabled:hover:text-text"
          aria-label="Anterior"
          :disabled="!canPrev"
          @click="step(-1)"
        >
          <i class="bi bi-chevron-left" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-border bg-surface text-text shadow-sm transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border disabled:hover:text-text"
          aria-label="Próximo"
          :disabled="!canNext"
          @click="step(1)"
        >
          <i class="bi bi-chevron-right" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div v-if="loading" class="flex gap-4 overflow-hidden">
      <div
        v-for="n in 4"
        :key="n"
        class="h-[124px] w-[340px] shrink-0 animate-pulse rounded-2xl border border-border bg-surface"
      />
    </div>

    <p
      v-else-if="!items.length"
      class="rounded-2xl border border-dashed border-border bg-surface px-5 py-6 text-sm text-muted"
    >
      Ainda não há assuntos no seu plano — eles aparecem aqui assim que o plano for montado.
    </p>

    <div
      v-else
      ref="track"
      class="-mx-1 flex gap-4 overflow-x-auto px-1 pt-1 pb-3 [scrollbar-width:none] select-none [&::-webkit-scrollbar]:hidden"
      :class="isDragging ? 'cursor-grabbing snap-none' : 'cursor-grab snap-x snap-mandatory'"
      role="list"
      @scroll.passive="updateEdges"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @click.capture="onClickCapture"
    >
      <!-- Card achatado (mais largo que alto): imagem da disciplina à
           esquerda, assunto (título) e disciplina (subtítulo) à direita. -->
      <article
        v-for="item in items"
        :key="item.id"
        data-card
        role="listitem"
        class="group relative flex h-[124px] w-[86%] shrink-0 snap-start overflow-hidden rounded-2xl border bg-surface shadow-sm transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:w-[340px]"
        :class="item.highlight ? 'border-accent/60 ring-1 ring-accent/25' : 'border-border'"
      >
        <div class="relative w-[112px] shrink-0 overflow-hidden bg-surface-2">
          <img
            :src="item.visual.imageUrl"
            alt=""
            loading="lazy"
            draggable="false"
            class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div
            class="pointer-events-none absolute inset-0 bg-gradient-to-br from-black/25 via-transparent to-black/20"
          />
          <!-- Play aparece no hover/foco do card. -->
          <span
            class="pointer-events-none absolute inset-0 grid place-items-center opacity-0 transition-opacity duration-200 group-focus-within:opacity-100 group-hover:opacity-100"
            aria-hidden="true"
          >
            <span
              class="grid h-11 w-11 place-items-center rounded-full bg-surface/95 text-xl text-accent shadow-lg"
            >
              <i class="bi bi-play-fill translate-x-px" />
            </span>
          </span>
          <span
            class="absolute top-2 left-2 grid h-7 w-7 place-items-center rounded-lg bg-surface/95 text-sm text-accent shadow-sm"
            aria-hidden="true"
          >
            <i :class="['bi', item.visual.icon]" />
          </span>
        </div>

        <div class="flex min-w-0 flex-1 flex-col justify-center px-4 py-3">
          <span
            class="inline-block max-w-full self-start truncate rounded-full px-2 py-0.5 text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-[0.04em] whitespace-nowrap uppercase"
            :class="item.highlight ? 'bg-pop text-on-pop' : 'bg-surface-2 text-muted'"
            >{{ item.badge }}</span
          >
          <h3
            class="mt-2 line-clamp-2 text-[length:calc(15px*var(--font-scale,1))] leading-snug font-extrabold tracking-[-0.01em] text-text"
          >
            <!-- Link "esticado": o card inteiro é clicável sem aninhar o link
                 de crédito da foto dentro de outro link. -->
            <RouterLink
              :to="item.to"
              draggable="false"
              class="text-inherit no-underline outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-accent"
              >{{ item.title }}</RouterLink
            >
          </h3>
          <p
            class="mt-0.5 truncate text-[length:calc(13px*var(--font-scale,1))] font-semibold text-muted"
          >
            {{ item.subtitle }}
          </p>
          <div
            v-if="item.progress !== undefined"
            class="mt-2 h-1 overflow-hidden rounded-full bg-surface-2"
            aria-hidden="true"
          >
            <div
              class="h-full rounded-full bg-gradient-to-r from-accent to-grow"
              :style="{ width: `${item.progress}%` }"
            />
          </div>
        </div>
      </article>
    </div>
  </section>
</template>
