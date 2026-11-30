<script setup lang="ts">
// Publicação aberta por cima da página (?post=id). Global no AppLayout, então
// abre do feed, dos salvos, do perfil ou do painel sem perder o lugar.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import PostSkeleton from '@/components/ui/PostSkeleton.vue'
import PostThread from './PostThread.vue'
import { usePostModal } from '@/composables/usePostModal'
import { useSocialStore } from '@/stores/social'
import LoadError from '@/components/ui/LoadError.vue'

const social = useSocialStore()
const { openPostId, closePost } = usePostModal()
const post = computed(() => (openPostId.value ? social.postById(openPostId.value) : null))
const loadingPost = ref(false)
async function reloadPost(id: string): Promise<void> {
  loadingPost.value = true
  await social.loadPost(id)
  loadingPost.value = false
}
watch(
  openPostId,
  (id) => {
    if (id) void reloadPost(id)
  },
  { immediate: true },
)
const dialog = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') closePost()
}

watch(
  openPostId,
  async (id, previous) => {
    if (id && !previous) {
      returnFocus = document.activeElement as HTMLElement | null
      window.addEventListener('keydown', onKey)
      document.body.style.overflow = 'hidden'
      await nextTick()
      dialog.value?.focus()
    } else if (!id && previous) {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      returnFocus?.focus()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-150"
      leave-to-class="opacity-0"
    >
      <div
        v-if="openPostId"
        class="scrollbar-theme fixed inset-0 z-[70] overflow-y-auto bg-black/55 px-2 py-4 sm:px-4 sm:py-10"
        @click.self="closePost"
      >
        <div
          ref="dialog"
          class="relative mx-auto w-full max-w-2xl outline-none"
          role="dialog"
          aria-modal="true"
          aria-label="Publicação"
          tabindex="-1"
          @click.self="closePost"
        >
          <div class="mb-2 flex justify-end">
            <button
              type="button"
              class="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-surface text-text shadow-lg transition hover:bg-surface-2"
              aria-label="Fechar publicação"
              @click="closePost"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </div>

          <PostThread v-if="post" :post="post" @removed="closePost" />
          <PostSkeleton v-else-if="loadingPost" :count="1" label="Carregando publicação…" />
          <LoadError
            v-else-if="openPostId && social.failed[`post:${openPostId}`]"
            message="Não foi possível carregar essa publicação agora."
            @retry="openPostId && reloadPost(openPostId)"
          />
          <div
            v-else
            class="flex flex-col items-center gap-3 rounded-[18px] border border-border bg-surface px-8 py-12 text-center"
          >
            <i class="bi bi-file-earmark-x text-3xl text-accent" aria-hidden="true" />
            <p class="text-sm font-bold text-text">Essa publicação não existe mais.</p>
            <RouterLink to="/feed" class="primary-button compact" @click="closePost">
              Ir pro feed
            </RouterLink>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
