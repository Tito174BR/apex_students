<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import AppBrand from '@/components/brand/AppBrand.vue'
import AmbientBackground from '@/components/layout/AmbientBackground.vue'
import { useTheme } from '@/composables/useTheme'

const { mode, contrast, applyTheme, toggleContrast, initTheme } = useTheme()

function toggleTheme(): void {
  applyTheme(mode.value === 'dark' ? 'light' : 'dark')
}

onMounted(() => initTheme())
</script>

<template>
  <div class="onboarding-shell">
    <a class="skip-link" href="#conteudo-principal">Pular para o conteúdo</a>
    <AmbientBackground />

    <header class="onboarding-header">
      <RouterLink to="/" class="brand">
        <AppBrand compact />
      </RouterLink>
      <div class="header-actions">
        <button
          type="button"
          class="theme-toggle"
          :class="{ 'is-on': contrast }"
          :aria-pressed="contrast"
          :aria-label="contrast ? 'Desativar alto contraste' : 'Ativar alto contraste'"
          data-testid="contrast-toggle"
          @click="toggleContrast"
        >
          <i class="bi bi-circle-half" aria-hidden="true" />
        </button>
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
  /* Altura da tela (dvh acompanha a barra do navegador e o teclado do celular): a página não
     rola, o card do cadastro rola por dentro. */
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  isolation: isolate;
  display: flex;
  flex-direction: column;
}

.onboarding-shell::before,
.onboarding-shell::after {
  content: '';
  position: fixed;
  z-index: -1;
  width: min(620px, 80vw);
  aspect-ratio: 1;
  border-radius: 50%;
  filter: blur(80px);
  pointer-events: none;
  animation: onboarding-drift 18s ease-in-out infinite alternate;
}

.onboarding-shell::before {
  top: -18%;
  left: -12%;
  background: color-mix(in srgb, var(--accent-3) 26%, transparent);
}

.onboarding-shell::after {
  right: -14%;
  bottom: -22%;
  background: rgba(245, 158, 11, 0.22);
  animation-delay: -9s;
}

/* No escuro o amarelo translúcido vira marrom: lá a segunda luz é ciano. */
html.dark .onboarding-shell::after {
  background: rgba(56, 189, 248, 0.14);
}

@keyframes onboarding-drift {
  to {
    transform: translate3d(6%, 5%, 0) scale(1.1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .onboarding-shell::before,
  .onboarding-shell::after {
    animation: none;
  }
}

.onboarding-header {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  padding: clamp(10px, 2vh, 22px) clamp(16px, 5vw, 56px);
}

@media (max-height: 500px) {
  .onboarding-header {
    padding-block: 6px;
  }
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

.theme-toggle.is-on {
  border-color: var(--accent);
  color: var(--accent);
}

.exit-link {
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
  font-weight: 650;
  text-decoration: none;
}

.exit-link:hover {
  color: var(--text);
}
</style>
