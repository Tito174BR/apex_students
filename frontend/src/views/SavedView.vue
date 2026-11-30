<script setup lang="ts">
// Publicações salvas — privado, só o próprio usuário vê.
import { onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import PostCard from '@/components/app/social/PostCard.vue'
import { usePostModal } from '@/composables/usePostModal'
import { useSocialStore } from '@/stores/social'
import PostSkeleton from '@/components/ui/PostSkeleton.vue'
import LoadError from '@/components/ui/LoadError.vue'

const social = useSocialStore()
const { openPost } = usePostModal()
onMounted(() => void social.loadSaved())
</script>

<template>
  <div class="mx-auto flex max-w-2xl flex-col gap-4">
    <header>
      <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Salvos</h1>
      <p class="mt-1 text-sm text-muted">
        Dúvidas, materiais e discussões que você guardou. Só você vê esta lista.
      </p>
    </header>

    <LoadError
      v-if="social.failed.saved && !social.savedPosts.length"
      message="Não foi possível carregar seus salvos agora."
      @retry="social.loadSaved()"
    />
    <PostSkeleton v-else-if="!social.ready.saved" :count="2" />
    <ul v-else-if="social.savedPosts.length" class="flex flex-col gap-4">
      <li v-for="post in social.savedPosts" :key="post.id" class="post-item">
        <PostCard :post="post" @open="openPost(post.id)" />
      </li>
    </ul>
    <div
      v-else
      class="flex flex-col items-center gap-2 rounded-[18px] border border-border bg-surface px-8 py-12 text-center"
    >
      <i class="bi bi-bookmark-heart text-3xl text-pop-2" aria-hidden="true" />
      <p class="text-sm font-bold text-text">Nada salvo ainda</p>
      <p class="max-w-xs text-xs text-muted">
        Toque no <i class="bi bi-bookmark" aria-label="ícone de salvar" /> de uma publicação pra
        guardar aqui.
      </p>
      <RouterLink to="/feed" class="primary-button compact mt-2">Ver o feed</RouterLink>
    </div>
  </div>
</template>
