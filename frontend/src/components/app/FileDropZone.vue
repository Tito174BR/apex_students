<script setup lang="ts">
// Área de soltar arquivo: arrastar e soltar, clicar para escolher e teclado (o campo de arquivo
// fica dentro do rótulo e recebe o foco). Só entrega o arquivo; validar tipo e tamanho é do servidor.
import { onBeforeUnmount, onMounted, ref } from 'vue'

interface Format {
  icon: string
  label: string
}

const props = withDefaults(
  defineProps<{
    accept?: string
    formats?: Format[]
    note?: string
    disabled?: boolean
    compact?: boolean
    /** Sem a ilustração: para áreas dentro de diálogos pequenos. */
    plain?: boolean
    /** Aceita vários arquivos e entrega todos de uma vez pelo evento `files`. */
    multiple?: boolean
    testid?: string
    inputTestid?: string
  }>(),
  {
    accept: '',
    formats: () => [],
    note: '',
    disabled: false,
    compact: false,
    plain: false,
    multiple: false,
    testid: 'file-drop',
    inputTestid: 'file-input',
  },
)
const emit = defineEmits<{ file: [file: File]; files: [files: File[]]; reject: [reason: string] }>()

const dragging = ref(false)

// Arquivo solto fora da área (ou durante um envio, quando a área fica desligada) faria o navegador
// abrir o arquivo e sair da página: enquanto esta área existe, a janela inteira recusa o drop.
const hasFiles = (event: DragEvent) => event.dataTransfer?.types?.includes('Files') ?? false
function guard(event: DragEvent): void {
  if (!hasFiles(event)) return
  event.preventDefault()
  if (event.type === 'drop') dragging.value = false
}
onMounted(() => {
  window.addEventListener('dragover', guard)
  window.addEventListener('drop', guard)
})
onBeforeUnmount(() => {
  window.removeEventListener('dragover', guard)
  window.removeEventListener('drop', guard)
})

function picked(event: Event): void {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length && !props.disabled) deliver(files)
}

function dragLeft(event: DragEvent): void {
  // Passar por cima de um filho dispara `dragleave`: só conta quando sai da área.
  const area = event.currentTarget as HTMLElement
  if (!area.contains(event.relatedTarget as Node | null)) dragging.value = false
}

function dropped(event: DragEvent): void {
  dragging.value = false
  if (props.disabled) return
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (files.length) deliver(files)
}

function deliver(files: File[]): void {
  if (props.multiple) return emit('files', files)
  if (files.length > 1) return emit('reject', 'Envie um arquivo por vez.')
  emit('file', files[0]!)
}
</script>

<template>
  <label
    class="drop group relative flex cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border-2 border-dashed text-center transition focus-within:border-accent hover:border-accent"
    :class="[
      dragging && !disabled ? 'border-accent bg-accent/10' : 'border-border',
      plain ? 'px-3 py-3' : compact ? 'px-4 py-5' : 'px-6 py-8',
      disabled ? 'pointer-events-none opacity-60' : '',
    ]"
    :data-testid="testid"
    @dragover.prevent="dragging = true"
    @dragleave="dragLeft"
    @drop.prevent.stop="dropped"
  >
    <svg
      v-if="!plain"
      class="text-accent transition-transform duration-300 group-hover:-translate-y-1"
      :class="[compact ? 'h-20 w-24' : 'h-32 w-40', dragging ? '-translate-y-2 scale-105' : '']"
      viewBox="0 0 160 128"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="80" cy="116" rx="46" ry="6" class="fill-current opacity-10" />
      <rect
        x="30"
        y="30"
        width="44"
        height="58"
        rx="6"
        transform="rotate(-10 52 59)"
        class="fill-surface-2 stroke-current opacity-60"
        stroke-width="2"
      />
      <rect
        x="88"
        y="30"
        width="44"
        height="58"
        rx="6"
        transform="rotate(10 110 59)"
        class="fill-surface-2 stroke-current opacity-60"
        stroke-width="2"
      />
      <rect
        x="54"
        y="22"
        width="52"
        height="70"
        rx="7"
        class="fill-surface stroke-current"
        stroke-width="2.5"
      />
      <path
        d="M64 38h18M64 48h32M64 58h32"
        class="stroke-current opacity-40"
        stroke-width="2.5"
        stroke-linecap="round"
      />
      <circle cx="80" cy="92" r="17" class="fill-current" />
      <path
        d="M80 100V85m0 0l-6.5 6.5M80 85l6.5 6.5"
        class="arrow stroke-on-accent"
        stroke-width="3"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        d="M24 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM138 14l1.5 3.5L143 19l-3.5 1.5L138 24l-1.5-3.5L133 19l3.5-1.5z"
        class="spark fill-accent-2"
      />
    </svg>
    <span class="text-base font-extrabold text-text">
      {{
        dragging && !disabled
          ? 'Solte para enviar'
          : multiple
            ? 'Arraste os arquivos para cá'
            : 'Arraste o arquivo para cá'
      }}
    </span>
    <span class="text-sm text-muted">
      ou
      <span class="font-bold text-accent underline-offset-2 group-hover:underline"
        >clique para escolher</span
      >
    </span>
    <span
      v-if="formats.length || note"
      class="mt-3 flex flex-wrap items-center justify-center gap-1.5"
    >
      <span
        v-for="format in formats"
        :key="format.label"
        class="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-bold text-text"
      >
        <i :class="['bi text-accent', format.icon]" aria-hidden="true" />
        {{ format.label }}
      </span>
      <span v-if="note" class="text-xs text-muted">{{ note }}</span>
    </span>
    <input
      type="file"
      class="sr-only"
      :accept="accept"
      :disabled="disabled"
      :multiple="multiple"
      :data-testid="inputTestid"
      @change="picked"
    />
  </label>
</template>

<style scoped>
.spark {
  animation: twinkle 2.4s ease-in-out infinite;
}
.drop:hover .arrow {
  animation: nudge 0.9s ease-in-out infinite;
}
@keyframes twinkle {
  50% {
    opacity: 0.35;
  }
}
@keyframes nudge {
  50% {
    transform: translateY(-3px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spark,
  .drop:hover .arrow {
    animation: none;
  }
}
</style>
