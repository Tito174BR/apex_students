<script setup lang="ts">
// Botão que abre o seletor de arquivo, deixa a pessoa escolher a parte da imagem
// (ImageCropDialog) e devolve a imagem recortada e reduzida (lib/imageUpload.ts).
// O visual vem pelo slot.
import { ref } from 'vue'
import {
  ACCEPTED_TYPES,
  processImage,
  validateImageFile,
  type CropRect,
  type ImageKind,
} from '@/lib/imageUpload'
import { SCREEN_MESSAGE, screenImage } from '@/lib/imageScreen'
import { useUiStore } from '@/stores/ui'
import ImageCropDialog from '@/components/app/ImageCropDialog.vue'

const props = defineProps<{ kind: ImageKind; label: string }>()
const emit = defineEmits<{
  picked: [dataUrl: string]
  /** Preparando a imagem (recorte, redução e pré-checagem): a tela mostra o carregamento. */
  busy: [value: boolean]
}>()

const ui = useUiStore()
const input = ref<HTMLInputElement | null>(null)
const busy = ref(false)
const pending = ref<File | null>(null)

function onChange(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0]
  ;(event.target as HTMLInputElement).value = ''
  if (!file) return
  const error = validateImageFile(file, props.kind)
  if (error) {
    ui.toast(error)
    return
  }
  pending.value = file
}

async function onCrop(crop: CropRect): Promise<void> {
  const file = pending.value
  pending.value = null
  if (!file) return
  busy.value = true
  emit('busy', true)
  try {
    const image = await processImage(file, props.kind, crop)
    // Aviso antes de enviar; o servidor repete a checagem e é ele quem pune.
    const screened = await screenImage(image)
    if (!screened.allowed) {
      ui.toast(SCREEN_MESSAGE)
      return
    }
    emit('picked', image)
  } catch (error) {
    ui.toast(error instanceof Error ? error.message : 'Não deu pra usar essa imagem.')
  } finally {
    busy.value = false
    emit('busy', false)
  }
}
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :title="label"
    :disabled="busy"
    :aria-busy="busy"
    @click="input?.click()"
  >
    <slot :busy="busy" />
    <input
      ref="input"
      type="file"
      class="hidden"
      :accept="ACCEPTED_TYPES.join(',')"
      tabindex="-1"
      @change="onChange"
    />
  </button>
  <ImageCropDialog
    v-if="pending"
    :file="pending"
    :kind="kind"
    @confirm="onCrop"
    @cancel="pending = null"
  />
</template>
