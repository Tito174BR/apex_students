<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '@/lib/api'
import type { SocialPost, SocialProfile } from '@/types/api'

const route = useRoute()
const profile = ref<SocialProfile | null>(null)
const error = ref('')
const loading = ref(true)
const feed = ref<SocialPost[]>([])

onMounted(async () => {
  try {
    profile.value = await api.getSocialProfile(String(route.params.username))
    feed.value = await api.getSocialProfilePosts(String(route.params.username))
  } catch {
    error.value = 'Esse perfil não está disponível.'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <main id="conteudo-principal" class="social-profile-page" tabindex="-1">
    <section v-if="profile" class="social-profile-card" aria-labelledby="profile-name">
      <span class="profile-avatar" aria-hidden="true"><i class="bi bi-person" /></span>
      <p class="eyebrow">Perfil público</p>
      <h1 id="profile-name">{{ profile.name }}</h1>
      <p class="profile-handle">@{{ profile.username }}</p>
      <p v-if="profile.bio" class="profile-bio">{{ profile.bio }}</p>
    </section>
    <section v-if="profile && feed.length" class="social-feed" aria-labelledby="feed-title">
      <div class="feed-heading">
        <p class="eyebrow">Comunidade</p>
        <h2 id="feed-title">Publicações recentes</h2>
      </div>
      <article v-for="post in feed" :key="post.id" class="social-post">
        <div class="post-meta">
          <strong>{{ post.name }}</strong>
          <span>@{{ post.username }}</span>
        </div>
        <p>{{ post.body }}</p>
        <time :datetime="post.createdAt">{{
          new Date(post.createdAt).toLocaleDateString('pt-BR')
        }}</time>
      </article>
    </section>
    <section v-if="!profile" class="social-profile-card" role="status">
      <i class="bi bi-person-x profile-missing-icon" aria-hidden="true" />
      <h1>{{ error || 'Carregando perfil...' }}</h1>
      <RouterLink v-if="error" to="/" class="primary-button">Voltar ao início</RouterLink>
    </section>
  </main>
</template>

<style scoped>
.social-profile-page {
  display: grid;
  min-height: 70vh;
  place-items: center;
  padding: 72px 20px;
}

.social-profile-card {
  display: flex;
  width: min(520px, 100%);
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 56px 32px;
  border: 1px solid var(--border);
  border-radius: 24px;
  background: var(--surface);
  text-align: center;
  box-shadow: 0 24px 70px color-mix(in srgb, var(--backdrop) 16%, transparent);
}

.social-feed {
  width: min(520px, 100%);
  margin-top: 24px;
}

.feed-heading {
  margin-bottom: 14px;
}

.feed-heading h2 {
  margin-top: 4px;
  font-size: 24px;
}

.social-post {
  padding: 18px 20px;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
}

.social-post + .social-post {
  margin-top: 12px;
}

.post-meta {
  display: flex;
  gap: 8px;
  align-items: baseline;
}

.post-meta span,
.social-post time {
  color: var(--muted);
  font-size: 13px;
}

.social-post p {
  margin: 12px 0;
  line-height: 1.55;
}

.profile-avatar {
  display: grid;
  width: 76px;
  height: 76px;
  place-items: center;
  margin-bottom: 10px;
  border-radius: 50%;
  color: var(--accent-contrast);
  background: var(--accent);
  font-size: 34px;
}

.social-profile-card h1 {
  font-size: clamp(30px, 6vw, 48px);
  letter-spacing: -0.04em;
}

.profile-handle,
.profile-bio {
  color: var(--muted);
}

.profile-bio {
  max-width: 380px;
  margin-top: 10px;
  line-height: 1.6;
}

.profile-missing-icon {
  margin-bottom: 16px;
  color: var(--muted);
  font-size: 42px;
}
</style>
