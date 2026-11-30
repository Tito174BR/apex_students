<script setup lang="ts">
// Global (App.vue): aparece em qualquer layout, então usa o CSS próprio do
// projeto e não Tailwind (que só carrega na área autenticada).
import { useConsentStore } from '@/stores/consent'
import { useUiStore } from '@/stores/ui'

const consent = useConsentStore()
const ui = useUiStore()
</script>

<template>
  <Transition name="cookie-slide">
    <aside
      v-if="consent.bannerVisible"
      class="cookie-banner"
      role="region"
      aria-labelledby="cookie-banner-title"
    >
      <button
        v-if="!consent.needsDecision"
        type="button"
        class="cookie-close"
        aria-label="Fechar"
        @click="consent.preferencesOpen = false"
      >
        <i class="bi bi-x-lg" aria-hidden="true" />
      </button>

      <div class="cookie-head">
        <span class="cookie-icon" aria-hidden="true"><i class="bi bi-cookie" /></span>
        <h2 id="cookie-banner-title">Cookies e armazenamento</h2>
      </div>

      <!-- Primeira visita: é um aviso, não um pedido. Usar o sistema = concordar. -->
      <p v-if="consent.needsDecision" data-testid="cookie-notice">
        Ao usar o Apex Student, você concorda com o uso de cookies e armazenamento local: o
        essencial pra sua sessão, suas preferências e a proteção anti-robô, o VLibras (tradutor para
        Libras do governo federal, recurso de acessibilidade) e, se você entrar com o Google, os
        cookies do Google. Não usamos cookies de análise nem de publicidade.
      </p>
      <p v-else>
        Usamos o essencial pra sua sessão, suas preferências, a proteção anti-robô e o VLibras. O
        login com Google carrega cookies do Google e só funciona se você aceitar. Não usamos cookies
        de análise nem de publicidade. Você pode mudar isso quando quiser.
      </p>

      <button type="button" class="cookie-policy-link" @click="ui.openLegal('privacy')">
        Ver política de privacidade e cookies
      </button>

      <div v-if="consent.needsDecision" class="cookie-actions single">
        <button
          type="button"
          class="cookie-button primary"
          data-testid="cookie-ack"
          @click="consent.decide('all')"
        >
          Entendi
        </button>
      </div>
      <div v-else class="cookie-actions">
        <button
          type="button"
          class="cookie-button secondary"
          :class="{ current: !consent.needsDecision && consent.choice === 'essential' }"
          @click="consent.decide('essential')"
        >
          Só essenciais
        </button>
        <button
          type="button"
          class="cookie-button primary"
          :class="{ current: !consent.needsDecision && consent.choice === 'all' }"
          @click="consent.decide('all')"
        >
          Aceitar todos
        </button>
      </div>
    </aside>
  </Transition>
</template>

<style scoped>
/* Acima dos modais (100): pode ser reaberto de dentro do login ou das
   Configurações. Abaixo do modal de documentos (120), aberto a partir daqui. */
.cookie-banner {
  position: fixed;
  z-index: 110;
  left: 24px;
  bottom: 24px;
  width: min(420px, calc(100vw - 32px));
  padding: 20px 22px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 24px 60px color-mix(in srgb, var(--backdrop) 30%, transparent);
}

.cookie-close {
  position: absolute;
  top: 12px;
  right: 12px;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.cookie-close:hover {
  color: var(--text);
  background: var(--surface-2);
}

.cookie-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-right: 28px;
}

.cookie-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
  font-size: calc(17px * var(--font-scale, 1));
}

.cookie-head h2 {
  font-size: calc(15px * var(--font-scale, 1));
  font-weight: 800;
}

.cookie-banner p {
  margin-top: 12px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
  line-height: 1.55;
}

.cookie-policy-link {
  margin-top: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
  cursor: pointer;
}

.cookie-policy-link:hover {
  text-decoration: underline;
}

.cookie-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 16px;
}

.cookie-actions.single {
  grid-template-columns: 1fr;
}

.cookie-button {
  min-height: 40px;
  padding: 0 14px;
  border-radius: 10px;
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 800;
  cursor: pointer;
  transition:
    filter 0.2s,
    background-color 0.2s;
}

.cookie-button.secondary {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
}

.cookie-button.secondary:hover {
  background: var(--surface-2);
}

.cookie-button.primary {
  border: 1px solid transparent;
  background: linear-gradient(135deg, var(--accent), var(--accent-3));
  color: var(--on-accent);
}

.cookie-button.primary:hover {
  filter: brightness(1.08);
}

.cookie-button.current {
  box-shadow:
    0 0 0 2px var(--surface),
    0 0 0 4px var(--accent);
}

.cookie-slide-enter-active,
.cookie-slide-leave-active {
  transition:
    transform 0.28s ease,
    opacity 0.28s ease;
}

.cookie-slide-enter-from,
.cookie-slide-leave-to {
  transform: translateY(16px);
  opacity: 0;
}

@media (max-width: 560px) {
  .cookie-banner {
    left: 16px;
    right: 16px;
    bottom: 16px;
    width: auto;
  }
}

/* Celular deitado ou tela baixa: aviso compacto, sem o link longo e com texto menor. */
@media (max-height: 500px), (max-width: 400px) {
  .cookie-banner {
    padding: 12px 14px;
    bottom: 8px;
  }

  .cookie-head {
    display: none;
  }

  .cookie-banner p {
    margin-top: 0;
    font-size: calc(12px * var(--font-scale, 1));
    line-height: 1.4;
  }

  .cookie-actions {
    margin-top: 10px;
  }

  .cookie-button {
    min-height: 36px;
  }
}

@media (max-height: 500px) {
  .cookie-banner {
    left: auto;
    right: 8px;
    width: min(420px, 50vw);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cookie-slide-enter-active,
  .cookie-slide-leave-active {
    transition: opacity 0.15s ease;
  }

  .cookie-slide-enter-from,
  .cookie-slide-leave-to {
    transform: none;
  }
}
</style>
