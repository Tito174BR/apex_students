<script setup lang="ts">
// Suporte e contato: canais, perguntas frequentes e atalhos. Sem regra de negócio:
// os números vêm de lib/help.ts, que espelha BUSINESS_RULES.md.
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import ContactForm from '@/components/help/ContactForm.vue'
import PageHero from '@/components/public/PageHero.vue'
import SpotArt from '@/components/public/art/SpotArt.vue'
import { SUPPORT_EMAIL } from '@/lib/legal'
import { HELP_GROUPS, SUPPORT_RESPONSE_NOTE, filterHelp, mailtoSupport } from '@/lib/help'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const ui = useUiStore()
const query = ref('')
const groups = computed(() => filterHelp(HELP_GROUPS, query.value))
</script>

<template>
  <main id="conteudo-principal" tabindex="-1">
    <PageHero label="Suporte e contato">
      Precisou de ajuda? <em>A gente responde.</em>
      <template #text>
        Veja as respostas mais comuns abaixo ou fale direto com a equipe. O app está em beta:
        relatar o que não funcionou é uma das melhores formas de ajudar.
      </template>
      <template #art><SpotArt variant="help" /></template>
    </PageHero>

    <div class="band band--paper help-body">
      <div class="pub-container">
        <section class="channels" aria-label="Canais de contato">
          <article>
            <i class="bi bi-envelope" aria-hidden="true" />
            <h2>E-mail</h2>
            <p>Para dúvidas, problemas de conta, pagamentos e pedidos sobre seus dados.</p>
            <a :href="mailtoSupport('Preciso de ajuda')" data-testid="support-email">{{
              SUPPORT_EMAIL
            }}</a>
          </article>
          <article>
            <i class="bi bi-bug" aria-hidden="true" />
            <h2>Algo quebrou ou tem uma ideia?</h2>
            <p>Dentro do app, o formulário de feedback já leva a página onde você estava.</p>
            <button
              v-if="auth.isAuthenticated"
              type="button"
              data-testid="open-feedback"
              @click="ui.openFeedback()"
            >
              Enviar feedback
            </button>
            <RouterLink v-else to="/comecar">Entre para enviar feedback</RouterLink>
          </article>
          <article>
            <i class="bi bi-shield-exclamation" aria-hidden="true" />
            <h2>Denúncias e segurança</h2>
            <p>
              Para denunciar conteúdo, use o botão "Denunciar" no próprio app. Para algo grave que o
              botão não cobre, escreva para nós.
            </p>
            <a :href="mailtoSupport('Denúncia ou segurança')">Escrever sobre segurança</a>
          </article>
        </section>
        <p class="response-note" data-testid="response-note">
          <i class="bi bi-clock" aria-hidden="true" /> {{ SUPPORT_RESPONSE_NOTE }}
        </p>

        <section class="write" aria-labelledby="write-title">
          <h2 id="write-title">Escreva para a equipe</h2>
          <p>Não precisa de login. Respondemos no e-mail que você informar.</p>
          <ContactForm />
        </section>

        <section class="faq" aria-labelledby="faq-title">
          <div class="faq-head">
            <h2 id="faq-title">Perguntas frequentes</h2>
            <label class="faq-search">
              <span class="sr-only">Buscar nas perguntas</span>
              <i class="bi bi-search" aria-hidden="true" />
              <input
                v-model="query"
                type="search"
                placeholder="Buscar (ex.: e-mail, corações, cancelar)"
                data-testid="faq-search"
              />
            </label>
          </div>

          <p v-if="groups.length === 0" class="faq-empty" data-testid="faq-empty">
            Nada encontrado para "{{ query }}".
            <a :href="mailtoSupport('Dúvida: ' + query)">Pergunte por e-mail</a>.
          </p>

          <div v-for="group in groups" :key="group.id" class="faq-group">
            <h3>{{ group.title }}</h3>
            <details v-for="item in group.items" :key="item.id" :data-testid="`faq-${item.id}`">
              <summary>{{ item.question }}</summary>
              <p>{{ item.answer }}</p>
            </details>
          </div>
        </section>
      </div>
    </div>

    <section class="band band--ink docs-band">
      <div class="pub-container docs-inner">
        <h2 class="pub-h2">Seus direitos, <em>por escrito.</em></h2>
        <div class="doc-links">
          <button type="button" class="secondary-button" @click="ui.openLegal('terms')">
            Termos de uso
          </button>
          <button type="button" class="secondary-button" @click="ui.openLegal('privacy')">
            Privacidade e LGPD
          </button>
          <RouterLink to="/quem-somos" class="secondary-button">Quem somos</RouterLink>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.help-body {
  padding-top: clamp(40px, 5vw, 72px);
}

.docs-inner {
  display: grid;
  gap: 24px;
  justify-items: start;
}

.channels {
  margin-top: 0;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border: 1px solid var(--border);
  border-radius: 18px;
  overflow: hidden;
}

.channels article {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 32px;
  border-right: 1px solid var(--border);
  background: var(--surface);
}

.channels article:last-child {
  border-right: 0;
}

.channels i {
  color: var(--accent);
  font-size: calc(22px * var(--font-scale, 1));
}

.channels h2 {
  font-size: calc(20px * var(--font-scale, 1));
}

.channels p {
  color: var(--muted);
  line-height: 1.6;
  flex: 1;
}

.channels a,
.channels button {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-weight: 700;
  cursor: pointer;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.channels a:hover,
.channels button:hover {
  text-decoration: underline;
}

.response-note {
  margin-top: 16px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
  line-height: 1.6;
}

.response-note i {
  color: var(--accent);
}

.write {
  margin-top: 56px;
}

.write h2 {
  font-size: clamp(24px, 3vw, 34px);
  letter-spacing: -0.03em;
}

.write > p {
  margin: 8px 0 20px;
  color: var(--muted);
}

.faq {
  margin-top: 56px;
}

.faq-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.faq-head h2 {
  font-size: clamp(24px, 3vw, 34px);
  letter-spacing: -0.03em;
}

.faq-search {
  position: relative;
  display: block;
  width: min(100%, 360px);
}

.faq-search i {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--muted);
}

.faq-search input {
  width: 100%;
  padding: 12px 14px 12px 38px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: calc(14px * var(--font-scale, 1));
}

.faq-group {
  margin-top: 28px;
}

.faq-group h3 {
  margin-bottom: 10px;
  color: var(--accent);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.faq details {
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  margin-bottom: 8px;
}

.faq summary {
  padding: 16px 20px;
  font-weight: 700;
  cursor: pointer;
}

.faq details p {
  padding: 0 20px 18px;
  color: var(--muted);
  line-height: 1.65;
}

.faq-empty {
  margin-top: 24px;
  color: var(--muted);
}

.faq-empty a {
  color: var(--accent);
}

.doc-links {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

@media (max-width: 860px) {
  .channels {
    grid-template-columns: 1fr;
  }

  .channels article {
    border-right: 0;
    border-bottom: 1px solid var(--border);
  }

  .channels article:last-child {
    border-bottom: 0;
  }
}
</style>
