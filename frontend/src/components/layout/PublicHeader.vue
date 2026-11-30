<script setup lang="ts">
import { onMounted, onBeforeUnmount } from 'vue'
import { RouterLink } from 'vue-router'
import AppBrand from '@/components/brand/AppBrand.vue'
import InstallAppButton from '@/components/pwa/InstallAppButton.vue'
import { useUiStore } from '@/stores/ui'
import { useAuthStore } from '@/stores/auth'
import { useTheme } from '@/composables/useTheme'

const ui = useUiStore()
const auth = useAuthStore()
const { mode, contrast, applyTheme, toggleContrast } = useTheme()

const navLinks = [
  { to: '/objetivos', label: 'Objetivos' },
  { to: '/ferramentas', label: 'Ferramentas' },
  { to: '/planos', label: 'Planos' },
  { to: '/quem-somos', label: 'Quem somos' },
]

function handleScroll(): void {
  ui.setScrolled(window.scrollY > 28)
}

function toggleTheme(): void {
  applyTheme(mode.value === 'dark' ? 'light' : 'dark')
}

function openFromMenu(action: () => void): void {
  ui.closeMobileMenu()
  action()
}

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
  handleScroll()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
})
</script>

<template>
  <header :class="['public-header', { compact: ui.isScrolled }]">
    <RouterLink
      to="/"
      class="brand"
      aria-label="Apex Student — início"
      @click="ui.closeMobileMenu()"
    >
      <AppBrand />
    </RouterLink>

    <nav class="desktop-nav" aria-label="Navegação principal">
      <RouterLink v-for="link in navLinks" :key="link.to" :to="link.to" exact-active-class="active">
        {{ link.label }}
      </RouterLink>
    </nav>

    <div class="header-actions">
      <InstallAppButton />
      <button
        type="button"
        class="theme-toggle"
        aria-label="Enviar feedback"
        data-tooltip="Feedback"
        data-testid="header-feedback"
        @click="ui.openFeedback()"
      >
        <i class="bi bi-chat-heart" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="theme-toggle"
        :class="{ 'is-on': contrast }"
        :aria-pressed="contrast"
        :aria-label="contrast ? 'Desativar alto contraste' : 'Ativar alto contraste'"
        :data-tooltip="contrast ? 'Alto contraste: ligado' : 'Alto contraste'"
        data-testid="contrast-toggle"
        @click="toggleContrast"
      >
        <i class="bi bi-circle-half" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="theme-toggle"
        :aria-label="mode === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'"
        :data-tooltip="mode === 'dark' ? 'Tema claro' : 'Tema escuro'"
        @click="toggleTheme"
      >
        <i class="bi" :class="mode === 'dark' ? 'bi-sun' : 'bi-moon-stars'" aria-hidden="true" />
      </button>

      <template v-if="!auth.isAuthenticated">
        <button class="login-link" type="button" @click="auth.openLogin()">Entrar</button>
        <RouterLink to="/comecar" class="primary-button compact">Criar conta</RouterLink>
      </template>
      <template v-else>
        <!-- Só pra quem já entrou: o painel exige sessão. -->
        <RouterLink to="/dashboard" class="primary-button compact">
          <i class="bi bi-grid-1x2-fill" aria-hidden="true" /> Meu painel
        </RouterLink>
        <button class="login-link" type="button" @click="auth.logout()">Sair</button>
      </template>

      <button
        class="menu-button"
        type="button"
        :aria-label="ui.mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'"
        aria-controls="mobile-navigation"
        :aria-expanded="ui.mobileMenuOpen"
        @click="ui.toggleMobileMenu()"
      >
        <i class="bi" :class="ui.mobileMenuOpen ? 'bi-x-lg' : 'bi-list'" aria-hidden="true" />
      </button>
    </div>
  </header>

  <Transition name="menu-fade">
    <div v-if="ui.mobileMenuOpen" class="mobile-menu-layer" @click.self="ui.closeMobileMenu()">
      <nav id="mobile-navigation" class="mobile-menu" aria-label="Navegação mobile">
        <RouterLink
          v-for="link in navLinks"
          :key="link.to"
          :to="link.to"
          exact-active-class="active"
          @click="ui.closeMobileMenu()"
        >
          {{ link.label }} <i class="bi bi-arrow-up-right" />
        </RouterLink>
        <div v-if="!auth.isAuthenticated" class="mobile-menu-actions">
          <button type="button" @click="openFromMenu(auth.openLogin)">Entrar</button>
          <RouterLink to="/comecar" class="highlight" @click="ui.closeMobileMenu()">
            Criar conta
          </RouterLink>
        </div>
        <div v-else class="mobile-menu-actions">
          <button type="button" @click="openFromMenu(auth.logout)">Sair</button>
          <RouterLink to="/dashboard" class="highlight" @click="ui.closeMobileMenu()">
            Meu painel
          </RouterLink>
        </div>
      </nav>
    </div>
  </Transition>
</template>

<style scoped>
.public-header {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 82px;
  padding: 0 clamp(24px, 5vw, 76px);
  border-bottom: 1px solid var(--border);
  /* Sem blur: o cabeçalho fica fixo e o desfoque era refeito a cada quadro da rolagem. */
  background: var(--header);
  transition:
    height 0.25s,
    box-shadow 0.25s,
    background-color 0.28s,
    border-color 0.28s;
}

.public-header.compact {
  height: 66px;
  box-shadow: 0 12px 35px color-mix(in srgb, var(--backdrop) 22%, transparent);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--text);
  text-decoration: none;
}

.desktop-nav {
  display: flex;
  align-items: center;
  gap: clamp(22px, 3vw, 40px);
  height: 100%;
}

.desktop-nav a {
  position: relative;
  display: flex;
  align-items: center;
  height: 100%;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
  font-weight: 650;
  text-decoration: none;
  transition: color 0.2s;
}

.desktop-nav a:hover,
.desktop-nav a.active {
  color: var(--text);
}

.desktop-nav a.active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: var(--accent);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.theme-toggle {
  position: relative;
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

.login-link {
  border: 0;
  background: transparent;
  color: var(--text);
  padding: 10px 14px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.menu-button {
  display: none;
  width: 42px;
  height: 42px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text);
  font-size: calc(24px * var(--font-scale, 1));
  cursor: pointer;
}

.mobile-menu-layer,
.mobile-menu {
  display: none;
}

/* Abaixo de 1000px o menu desktop não cabe: o hambúrguer assume a navegação. */
@media (max-width: 1000px) {
  .desktop-nav {
    display: none;
  }

  .menu-button {
    display: grid;
    place-items: center;
  }

  .mobile-menu-layer {
    position: fixed;
    z-index: 24;
    inset: 0;
    display: block;
    padding: 94px 12px 12px;
    background: color-mix(in srgb, var(--backdrop) 55%, transparent);
    backdrop-filter: blur(5px);
  }

  .mobile-menu {
    display: grid;
    max-width: 420px;
    margin-left: auto;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: 0 20px 50px color-mix(in srgb, var(--backdrop) 45%, transparent);
  }

  .mobile-menu > a {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 15px 14px;
    border-bottom: 1px solid var(--border);
    color: var(--muted);
    text-decoration: none;
    font-weight: 700;
  }

  .mobile-menu > a.active {
    color: var(--accent);
  }

  .mobile-menu > a i {
    font-size: calc(13px * var(--font-scale, 1));
  }

  .mobile-menu-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 9px;
    padding-top: 10px;
  }

  .mobile-menu-actions button,
  .mobile-menu-actions a {
    display: grid;
    place-items: center;
    min-height: 45px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: transparent;
    color: var(--text);
    font-weight: 750;
    text-decoration: none;
    cursor: pointer;
  }

  .mobile-menu-actions .highlight {
    border-color: var(--accent);
    background: linear-gradient(135deg, var(--accent), var(--accent-3));
    color: var(--on-accent);
  }
}

@media (max-width: 720px) {
  .public-header,
  .public-header.compact {
    height: 72px;
    padding: 0 18px;
  }

  .header-actions > .login-link,
  .header-actions > .compact {
    display: none;
  }

  .mobile-menu-layer {
    padding-top: 84px;
  }

  .mobile-menu {
    max-width: none;
  }
}

.menu-fade-enter-active,
.menu-fade-leave-active {
  transition: opacity 0.2s;
}

.menu-fade-enter-active .mobile-menu,
.menu-fade-leave-active .mobile-menu {
  transition:
    transform 0.22s,
    opacity 0.2s;
}

.menu-fade-enter-from,
.menu-fade-leave-to {
  opacity: 0;
}

.menu-fade-enter-from .mobile-menu,
.menu-fade-leave-to .mobile-menu {
  opacity: 0;
  transform: translateY(-10px) scale(0.98);
}
</style>
