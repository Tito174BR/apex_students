<script setup lang="ts">
// Link compartilhável de uma publicação (/p/:id). Dentro do app ela abre em
// modal; aqui é a mesma conversa como página, pra quem chega pelo link.
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import PostSkeleton from '@/components/ui/PostSkeleton.vue'
import PostThread from '@/components/app/social/PostThread.vue'
import { useSocialStore } from '@/stores/social'
import LoadError from '@/components/ui/LoadError.vue'

const route = useRoute()
const router = useRouter()
const social = useSocialStore()
const post = computed(() => social.postById(String(route.params.id)))
const loading = ref(true)
async function reload(): Promise<void> {
  loading.value = true
  await social.loadPost(String(route.params.id))
  loading.value = false
}
watch(() => String(route.params.id), reload, { immediate: true })
</script>

<template>
  <div class="mx-auto flex max-w-2xl flex-col gap-4">
    <RouterLink
      to="/feed"
      class="inline-flex items-center gap-2 self-start text-sm font-bold text-muted no-underline hover:text-text"
    >
      <i class="bi bi-arrow-left" aria-hidden="true" /> Feed
    </RouterLink>

    <PostThread v-if="post" :post="post" @removed="router.push('/feed')" />
    <PostSkeleton v-else-if="loading" :count="1" label="Carregando publicação…" />
    <LoadError
      v-else-if="social.failed[`post:${route.params.id}`]"
      message="Não foi possível carregar essa publicação agora."
      @retry="reload"
    />
    <div
      v-else
      class="flex flex-col items-center gap-3 rounded-[18px] border border-border bg-surface px-8 py-12 text-center"
    >
      <i class="bi bi-file-earmark-x text-3xl text-accent" aria-hidden="true" />
      <h1 class="text-lg font-extrabold text-text">Publicação não encontrada</h1>
      <p class="text-sm text-muted">Ela pode ter sido excluída ou não estar visível pra você.</p>
      <RouterLink to="/feed" class="primary-button compact mt-1">Ir pro feed</RouterLink>
    </div>
  </div>
</template>
