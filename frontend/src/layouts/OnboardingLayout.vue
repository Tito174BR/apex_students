<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import AppBrand from '@/components/brand/AppBrand.vue'
import AmbientBackground from '@/components/layout/AmbientBackground.vue'
import { useTheme } from '@/composables/useTheme'

const { mode, applyTheme, initTheme } = useTheme()

function toggleTheme(): void {
  applyTheme(mode.value === 'dark' ? 'light' : 'dark')
}

onMounted(() => initTheme())
</script>

<template>
  <div class="onboarding-shell">
    <a class="skip-link" href="#conteudo-principal">Pular para o conteúdo</a>
    <AmbientBackground />

    <header class="onboarding-header app-titlebar">
      <RouterLink to="/" class="brand">
        <AppBrand compact />
      </RouterLink>
      <div class="header-actions">
        <button
          type="button"
          class="theme-toggle"
          :aria-label="mode === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'"
          @click="toggleTheme"
        >
          <i class="bi" :class="mode === 'dark' ? 'bi-sun' : 'bi-moon-stars'" aria-hidden="true" />
        </button>
        <RouterLink to="/" class="exit-link">Sair</RouterLink>
      </div>
    </header>

    <RouterView />
  </div>
</template>

<style scoped>
.onboarding-shell {
  position: relative;
  min-height: 100vh;
  min-height: 100dvh;
  overflow-x: clip;
  display: flex;
  flex-direction: column;
}

.onboarding-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 22px clamp(20px, 5vw, 56px);
}

.brand {
  color: var(--text);
  text-decoration: none;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 14px;
}

.theme-toggle {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--muted);
  background: var(--surface);
  cursor: pointer;
  transition:
    color 0.2s,
    background-color 0.2s;
}

.theme-toggle:hover {
  color: var(--accent);
  background: var(--surface-2);
}

.exit-link {
  color: var(--muted);
  font-size: 14px;
  font-weight: 650;
  text-decoration: none;
}

.exit-link:hover {
  color: var(--text);
}
</style>
