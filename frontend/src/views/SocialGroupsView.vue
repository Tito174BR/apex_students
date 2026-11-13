<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { api } from '@/lib/api'
import type { SocialGroup } from '@/types/api'

const groups = ref<SocialGroup[]>([])
const error = ref('')

onMounted(async () => {
  try {
    groups.value = await api.getSocialGroups()
  } catch {
    error.value = 'Não foi possível carregar os grupos agora.'
  }
})
</script>

<template>
  <main id="conteudo-principal" class="social-groups-page" tabindex="-1">
    <header class="social-groups-heading">
      <p class="eyebrow">Comunidade</p>
      <h1>Grupos de estudo</h1>
      <p>Encontre pessoas estudando para objetivos parecidos com o seu.</p>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section v-else class="groups-grid" aria-label="Grupos públicos">
      <RouterLink
        v-for="group in groups"
        :key="group.id"
        :to="`/grupos/${group.slug}`"
        class="group-card"
      >
        <span class="group-icon" aria-hidden="true"><i class="bi bi-people" /></span>
        <h2>{{ group.name }}</h2>
        <p>{{ group.description || 'Grupo de estudo da comunidade.' }}</p>
        <small>{{ group.memberCount }} membro(s)</small>
      </RouterLink>
      <p v-if="!groups.length" class="empty-state">Ainda não há grupos públicos.</p>
    </section>
  </main>
</template>

<style scoped>
.social-groups-page {
  width: min(1040px, 100%);
  min-height: 70vh;
  margin: 0 auto;
  padding: 72px 20px;
}

.social-groups-heading {
  max-width: 620px;
  margin-bottom: 32px;
}

.social-groups-heading h1 {
  margin: 8px 0;
  font-size: clamp(34px, 6vw, 58px);
  letter-spacing: -0.05em;
}

.social-groups-heading p:last-child,
.group-card p,
.group-card small,
.empty-state {
  color: var(--muted);
}

.groups-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 16px;
}

.group-card {
  display: flex;
  min-height: 210px;
  flex-direction: column;
  gap: 10px;
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: 20px;
  color: var(--text);
  background: var(--surface);
  text-decoration: none;
  transition:
    transform 160ms ease,
    border-color 160ms ease;
}

.group-card:hover {
  border-color: var(--accent);
  transform: translateY(-3px);
}

.group-card h2 {
  font-size: 22px;
}

.group-card p {
  flex: 1;
  line-height: 1.5;
}

.group-icon {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 14px;
  color: var(--accent-contrast);
  background: var(--accent);
  font-size: 20px;
}
</style>
