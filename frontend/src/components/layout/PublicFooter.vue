<script setup lang="ts">
import { RouterLink } from 'vue-router'
import AppBrand from '@/components/brand/AppBrand.vue'
import { popularObjectives } from '@/content/public/objectives'
import { activeSocialLinks } from '@/content/public/social'
import { useUiStore } from '@/stores/ui'
import { useConsentStore } from '@/stores/consent'

const ui = useUiStore()
const consent = useConsentStore()
const objectives = popularObjectives().slice(0, 6)
const socials = activeSocialLinks()
</script>

<template>
  <footer class="band band--night public-footer">
    <div class="pub-container footer-grid">
      <div class="footer-brand">
        <RouterLink to="/" class="brand" aria-label="Apex Student — início">
          <AppBrand compact />
        </RouterLink>
        <p>Estude do jeito que funciona. Um projeto independente, feito com cuidado no Brasil.</p>
        <ul v-if="socials.length" class="socials" aria-label="Redes sociais">
          <li v-for="link in socials" :key="link.id">
            <a :href="link.url" target="_blank" rel="noopener noreferrer" :aria-label="link.label">
              <i :class="['bi', link.icon]" aria-hidden="true" />
            </a>
          </li>
        </ul>
      </div>

      <nav aria-label="Produto">
        <h2>Produto</h2>
        <RouterLink to="/objetivos">Objetivos</RouterLink>
        <RouterLink to="/ferramentas">Ferramentas</RouterLink>
        <RouterLink to="/radar-do-futuro">Radar do Futuro</RouterLink>
        <RouterLink to="/planos">Planos</RouterLink>
      </nav>

      <nav aria-label="Objetivos mais procurados">
        <h2>Objetivos</h2>
        <RouterLink v-for="item in objectives" :key="item.slug" :to="`/objetivos#${item.slug}`">
          {{ item.title }}
        </RouterLink>
      </nav>

      <nav aria-label="Projeto">
        <h2>Projeto</h2>
        <RouterLink to="/quem-somos">Quem somos</RouterLink>
        <RouterLink to="/apoie">Apoie o projeto</RouterLink>
        <RouterLink to="/patrocine">Seja patrocinador</RouterLink>
      </nav>

      <nav aria-label="Ajuda e legal">
        <h2>Ajuda</h2>
        <RouterLink to="/suporte">Suporte</RouterLink>
        <button type="button" @click="ui.openLegal('terms')">Termos</button>
        <button type="button" @click="ui.openLegal('privacy')">Privacidade</button>
        <button type="button" @click="consent.openPreferences()">Cookies</button>
      </nav>
    </div>
  </footer>
</template>

<style scoped>
.public-footer {
  padding-block: clamp(32px, 4vw, 56px) 28px;
}

.footer-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) repeat(4, minmax(0, 1fr));
  gap: 28px 32px;
}

.brand {
  color: var(--pub-on-ink);
  text-decoration: none;
}

.footer-brand p {
  max-width: 28ch;
  margin: 16px 0 0;
  color: var(--pub-on-ink-muted);
  font-size: calc(14px * var(--font-scale, 1));
  line-height: 1.6;
}

nav {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}

nav h2 {
  margin: 0 0 6px;
  color: var(--pub-on-ink);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

nav a,
nav button {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--pub-on-ink-muted);
  font: inherit;
  font-size: calc(14px * var(--font-scale, 1));
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: color 0.2s;
}

nav a:hover,
nav button:hover {
  color: var(--pub-sun);
}

.socials {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 18px 0 0;
  padding: 0;
  list-style: none;
}

.socials a {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border: 1px solid var(--band-line);
  border-radius: 50%;
  color: var(--pub-on-ink);
  font-size: calc(18px * var(--font-scale, 1));
  transition:
    background-color 0.2s,
    color 0.2s,
    border-color 0.2s;
}

.socials a:hover {
  border-color: var(--pub-sun);
  background: var(--pub-sun);
  color: var(--pub-ink);
}

@media (max-width: 1000px) {
  .footer-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .footer-brand {
    grid-column: 1 / -1;
  }
}

@media (max-width: 520px) {
  .footer-grid {
    grid-template-columns: 1fr;
  }
}
</style>
