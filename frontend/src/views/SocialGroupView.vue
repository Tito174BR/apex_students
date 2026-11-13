<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { api } from '@/lib/api'
import type { SocialPost } from '@/types/api'

const route = useRoute()
const posts = ref<SocialPost[]>([])
const error = ref('')

onMounted(async () => {
  try {
    posts.value = await api.getSocialGroupPosts(String(route.params.slug))
  } catch {
    error.value = 'Não foi possível carregar este grupo.'
  }
})
</script>

<template>
  <main id="conteudo-principal" class="social-group-page" tabindex="-1">
    <RouterLink to="/grupos" class="back-link"
      ><i class="bi bi-arrow-left" /> Ver grupos</RouterLink
    >
    <header class="group-heading">
      <p class="eyebrow">Grupo de estudo</p>
      <h1>{{ route.params.slug }}</h1>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section v-else class="group-posts" aria-label="Publicações do grupo">
      <article v-for="post in posts" :key="post.id" class="group-post">
        <div class="post-meta">
          <strong>{{ post.name }}</strong>
          <span>@{{ post.username }}</span>
        </div>
        <p>{{ post.body }}</p>
        <time :datetime="post.createdAt">{{
          new Date(post.createdAt).toLocaleDateString('pt-BR')
        }}</time>
      </article>
      <p v-if="!posts.length" class="empty-state">Ainda não há publicações neste grupo.</p>
    </section>
  </main>
</template>

<style scoped>
.social-group-page {
  width: min(760px, 100%);
  min-height: 70vh;
  margin: 0 auto;
  padding: 56px 20px;
}

.back-link {
  color: var(--muted);
  text-decoration: none;
}

.group-heading {
  margin: 52px 0 26px;
}

.group-heading h1 {
  margin-top: 8px;
  font-size: clamp(34px, 7vw, 58px);
  letter-spacing: -0.05em;
}

.group-post {
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
}

.group-post + .group-post {
  margin-top: 12px;
}

.post-meta {
  display: flex;
  gap: 8px;
  align-items: baseline;
}

.post-meta span,
.group-post time,
.empty-state {
  color: var(--muted);
  font-size: 13px;
}

.group-post p {
  margin: 14px 0;
  line-height: 1.6;
}
</style>
