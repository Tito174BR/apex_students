<script setup lang="ts">
// Menu "⋯" da publicação: copiar link, denunciar (dos outros) e excluir (da
// própria). A moderação de verdade é do backend; a denúncia aqui só esconde
// a publicação pra quem denunciou.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { postLink } from '@/composables/usePostModal'
import { ME_ID, useSocialStore } from '@/stores/social'
import { useUiStore } from '@/stores/ui'
import type { SocialPost } from '@/types/social'

const props = defineProps<{ post: SocialPost }>()
const emit = defineEmits<{ removed: [] }>()

const social = useSocialStore()
const ui = useUiStore()
const open = ref(false)
const confirming = ref<'delete' | 'report' | null>(null)
const root = ref<HTMLElement | null>(null)
const deleting = ref(false)
const isOwn = () => props.post.author.id === ME_ID

async function copyLink(): Promise<void> {
  open.value = false
  try {
    await navigator.clipboard.writeText(postLink(props.post.id))
    ui.toast('Link copiado')
  } catch {
    ui.toast(postLink(props.post.id))
  }
}

async function confirm(): Promise<void> {
  if (confirming.value === 'delete') {
    if (deleting.value) return
    deleting.value = true
    const deleted = await social.deletePost(props.post.id)
    deleting.value = false
    if (!deleted) {
      ui.toast('Não foi possível excluir a publicação.')
      return
    }
    ui.toast('Publicação excluída')
    emit('removed')
  } else {
    social.report(props.post.id)
    ui.toast('Denúncia enviada. Obrigado por avisar.')
    emit('removed')
  }
  confirming.value = null
  open.value = false
}

function toggle(): void {
  open.value = !open.value
  confirming.value = null
}

function onOutside(event: MouseEvent): void {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape' && open.value) {
    event.stopPropagation()
    open.value = false
  }
}
onMounted(() => {
  window.addEventListener('click', onOutside)
  window.addEventListener('keydown', onKey, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('click', onOutside)
  window.removeEventListener('keydown', onKey, true)
})

const item =
  'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold text-text hover:bg-surface-2'
</script>

<template>
  <div ref="root" class="relative">
    <button
      type="button"
      class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
      aria-label="Mais opções"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click.stop="toggle"
    >
      <i class="bi bi-three-dots" aria-hidden="true" />
    </button>
    <div
      v-if="open"
      class="absolute right-0 z-30 mt-1 w-60 rounded-xl border border-border bg-surface p-1.5 shadow-xl"
      role="menu"
    >
      <template v-if="!confirming">
        <button type="button" role="menuitem" :class="item" @click="copyLink">
          <i class="bi bi-link-45deg text-muted" aria-hidden="true" /> Copiar link
        </button>
        <button
          v-if="isOwn()"
          type="button"
          role="menuitem"
          :class="[item, '!text-danger']"
          @click="confirming = 'delete'"
        >
          <i class="bi bi-trash" aria-hidden="true" /> Excluir publicação
        </button>
        <button v-else type="button" role="menuitem" :class="item" @click="confirming = 'report'">
          <i class="bi bi-flag text-muted" aria-hidden="true" /> Denunciar
        </button>
      </template>
      <div v-else class="p-2">
        <p class="text-sm font-bold text-text">
          {{ confirming === 'delete' ? 'Excluir esta publicação?' : 'Denunciar esta publicação?' }}
        </p>
        <p class="mt-0.5 text-xs text-muted">
          {{
            confirming === 'delete'
              ? 'Os comentários também somem. Não dá pra desfazer.'
              : 'Ela some do seu feed e vai pra revisão da moderação.'
          }}
        </p>
        <div class="mt-3 flex justify-end gap-2">
          <button
            type="button"
            class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold text-muted hover:bg-surface-2"
            @click="confirming = null"
          >
            Cancelar
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-lg bg-danger px-3 py-1.5 text-xs font-bold text-white"
            :disabled="deleting"
            @click="confirm"
          >
            {{ deleting ? 'Excluindo…' : confirming === 'delete' ? 'Excluir' : 'Denunciar' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
