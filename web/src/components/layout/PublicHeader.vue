<script setup lang="ts">
import { onMounted, onBeforeUnmount } from 'vue'
import { RouterLink } from 'vue-router'
import Brand from '@/components/brand/Brand.vue'
import { useUiStore } from '@/stores/ui'
import { useAuthStore } from '@/stores/auth'
import { useTheme } from '@/composables/useTheme'

const ui = useUiStore()
const auth = useAuthStore()
const { mode, applyTheme } = useTheme()

const navLinks = [
  { to: '/', label: 'Início' },
  { to: '/ferramentas', label: 'Ferramentas' },
  { to: '/planos', label: 'Planos' },
  { to: '/quem-somos', label: 'Quem somos' },
  { to: '/apoie', label: 'Apoie o projeto' },
]

function handleScroll(): void {
  ui.setScrolled(window.scrollY > 28)
}

function toggleTheme(): void {
  applyTheme(mode.value === 'dark' ? 'light' : 'dark')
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
    <RouterLink to="/" class="brand" aria-label="Apex Student — início" @click="ui.closeMobileMenu()">
      <Brand />
    </RouterLink>

    <nav class="desktop-nav" aria-label="Navegação principal">
      <RouterLink v-for="link in navLinks" :key="link.to" :to="link.to" exact-active-class="active">
        {{ link.label }}
      </RouterLink>
    </nav>

    <div class="header-actions">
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
        <button class="primary-button compact" type="button" @click="auth.openRegister()">Criar conta</button>
      </template>
      <button v-else class="login-link" type="button" @click="auth.logout()">
        Olá, {{ auth.user?.name }} · Sair
      </button>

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
        <div class="mobile-menu-actions">
          <button type="button" @click="auth.openLogin()">Entrar</button>
          <button type="button" @click="auth.openRegister()">Criar conta</button>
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
  background: var(--header);
  backdrop-filter: blur(18px);
  transition:
    height 0.25s,
    box-shadow 0.25s,
    background-color 0.28s,
    border-color 0.28s;
}

.public-header.compact {
  height: 66px;
  box-shadow: 0 12px 35px rgba(0, 40, 28, 0.12);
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
  gap: 34px;
  height: 100%;
}

.desktop-nav a {
  position: relative;
  display: flex;
  align-items: center;
  height: 100%;
  color: var(--muted);
  font-size: 14px;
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
  font-size: 24px;
  cursor: pointer;
}

.mobile-menu-layer,
.mobile-menu {
  display: none;
}

@media (max-width: 1100px) {
  .desktop-nav {
    display: none;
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

  .menu-button {
    display: grid;
    place-items: center;
  }

  .mobile-menu-layer {
    position: fixed;
    z-index: 24;
    inset: 72px 0 0;
    display: block;
    padding: 12px;
    background: rgba(0, 15, 10, 0.42);
    backdrop-filter: blur(5px);
  }

  .mobile-menu {
    display: grid;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.28);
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
    font-size: 13px;
  }

  .mobile-menu-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 9px;
    padding-top: 10px;
  }

  .mobile-menu-actions button {
    min-height: 45px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: transparent;
    color: var(--text);
    font-weight: 750;
    cursor: pointer;
  }

  .mobile-menu-actions button:last-child {
    border-color: var(--accent);
    background: var(--accent);
    color: #00140d;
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
