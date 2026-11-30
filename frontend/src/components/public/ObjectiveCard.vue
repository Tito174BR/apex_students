<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { startLink, type PublicObjective } from '@/content/public/objectives'

defineProps<{ objective: PublicObjective }>()
</script>

<template>
  <RouterLink
    :id="objective.slug"
    :to="startLink(objective.goal)"
    :class="['objective-card', `tone-${objective.tone}`]"
  >
    <span class="card-icon" aria-hidden="true"><i :class="['bi', objective.icon]" /></span>
    <span class="card-body">
      <span class="pub-h3 card-title">{{ objective.title }}</span>
      <span class="card-text">{{ objective.blurb }}</span>
      <span v-if="objective.tags.length" class="card-tags">
        <span v-for="tag in objective.tags" :key="tag">{{ tag }}</span>
      </span>
    </span>
    <span class="card-arrow" aria-hidden="true"><i class="bi bi-arrow-up-right" /></span>
  </RouterLink>
</template>

<style scoped>
.objective-card {
  --tone: var(--pub-blue);
  --tone-ink: #ffffff;
  position: relative;
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-areas:
    'icon arrow'
    'body body';
  gap: 16px;
  align-content: start;
  padding: clamp(20px, 2.4vw, 28px);
  border: 1px solid var(--band-line);
  border-radius: var(--pub-radius);
  background: var(--band-card);
  color: var(--band-text);
  text-decoration: none;
  scroll-margin-top: 110px;
  transition:
    transform 0.25s,
    border-color 0.25s,
    box-shadow 0.25s;
}

.tone-blue {
  --tone: var(--pub-blue);
}
.tone-sun {
  --tone: var(--pub-sun);
  --tone-ink: var(--pub-ink);
}
.tone-orange {
  --tone: var(--pub-orange);
  --tone-ink: var(--pub-ink);
}
.tone-mint {
  --tone: var(--pub-mint);
}

.objective-card:hover {
  transform: translateY(-4px);
  border-color: var(--tone);
  box-shadow: 0 18px 40px color-mix(in srgb, var(--tone) 18%, transparent);
}

.card-icon {
  grid-area: icon;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  background: var(--tone);
  color: var(--tone-ink);
  font-size: calc(22px * var(--font-scale, 1));
}

.card-body {
  grid-area: body;
  display: grid;
  gap: 8px;
  min-width: 0;
}

.card-title {
  display: block;
}

.card-text {
  color: var(--band-muted);
  font-size: calc(14px * var(--font-scale, 1));
  line-height: 1.55;
}

.card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.card-tags span {
  padding: 4px 10px;
  border: 1px solid var(--band-line);
  border-radius: 999px;
  color: var(--band-muted);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 650;
}

.card-arrow {
  grid-area: arrow;
  align-self: start;
  color: var(--band-muted);
  transition:
    color 0.2s,
    transform 0.25s;
}

.objective-card:hover .card-arrow {
  color: var(--tone);
  transform: translate(3px, -3px);
}
</style>
