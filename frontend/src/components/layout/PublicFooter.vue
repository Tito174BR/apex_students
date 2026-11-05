<script setup lang="ts">
import { RouterLink } from 'vue-router'
import AppBrand from '@/components/brand/AppBrand.vue'
</script>

<template>
  <footer class="public-footer">
    <RouterLink to="/" class="brand">
      <AppBrand compact />
    </RouterLink>
    <nav>
      <RouterLink to="/ferramentas">Ferramentas</RouterLink>
      <RouterLink to="/planos">Planos</RouterLink>
      <RouterLink to="/quem-somos">Quem somos</RouterLink>
      <RouterLink to="/apoie">Apoie</RouterLink>
    </nav>
    <p><i class="bi bi-geo-alt" /> Feito com cuidado no Brasil.</p>
  </footer>
</template>

<style scoped>
.public-footer {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 40px;
  margin: 4px clamp(24px, 3vw, 44px) 28px;
  padding: 28px 42px;
  border: 1px solid var(--border);
  border-radius: 15px;
  background: var(--surface);
}

.brand {
  color: var(--text);
  text-decoration: none;
}

.public-footer nav {
  display: flex;
  gap: 36px;
}

.public-footer nav a,
.public-footer p {
  color: var(--muted);
  text-decoration: none;
  font-size: 13px;
}

.public-footer p {
  text-align: right;
}

.public-footer p i {
  color: var(--accent);
}

.public-footer nav a:hover {
  color: var(--accent);
}

@media (max-width: 1100px) {
  .public-footer {
    grid-template-columns: 1fr auto;
  }

  .public-footer nav {
    grid-column: 1 / -1;
    grid-row: 2;
    flex-wrap: wrap;
    gap: 14px 28px;
  }
}

@media (max-width: 720px) {
  .public-footer {
    grid-template-columns: 1fr;
    gap: 22px;
    margin-left: 12px;
    margin-right: 12px;
    padding: 28px;
  }

  .public-footer p {
    text-align: left;
  }
}
</style>
