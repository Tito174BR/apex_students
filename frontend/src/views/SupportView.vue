<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import CtaBand from '@/components/public/CtaBand.vue'
import { vReveal } from '@/components/public/reveal'

const contributionOpen = ref(false)
const amounts = [10, 30, 50, 100] as const
const selectedAmount = ref<number | 'other'>(30)
const customAmount = ref<number | null>(null)
const selectedPayment = ref<'pix' | 'card'>('pix')

function openContribution(): void {
  contributionOpen.value = true
}

function closeContribution(): void {
  contributionOpen.value = false
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && contributionOpen.value) closeContribution()
}

onMounted(() => window.addEventListener('keydown', handleKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeydown))

const impact = [
  {
    number: '01',
    icon: 'bi-cloud',
    title: 'Infraestrutura confiável',
    text: 'Servidores e serviços de IA necessários para manter a plataforma estável e disponível.',
  },
  {
    number: '02',
    icon: 'bi-tools',
    title: 'Manutenção contínua',
    text: 'Correções, segurança e melhorias que fazem a experiência evoluir todos os dias.',
  },
  {
    number: '03',
    icon: 'bi-stars',
    title: 'Novos recursos',
    text: 'Tempo dedicado a transformar necessidades reais de quem estuda em ferramentas novas.',
  },
]
</script>

<template>
  <main id="conteudo-principal" tabindex="-1">
    <section class="band band--ink support-hero">
      <div class="pub-container hero-grid">
        <div class="hero-copy">
          <p class="pub-eyebrow">Apoie o projeto</p>
          <h1 class="pub-h1">Ajude uma ferramenta independente a <em>ir mais longe.</em></h1>
          <p class="pub-lead">
            Sua contribuição avulsa mantém o Apex Student no ar e financia novas ferramentas para
            mais estudantes.
          </p>
        </div>
        <div class="support-pulse">
          <div class="pulse-stage">
            <span class="pulse-ring pulse-ring-one" aria-hidden="true" />
            <span class="pulse-ring pulse-ring-two" aria-hidden="true" />
            <button
              class="pulse-heart"
              type="button"
              aria-label="Escolher uma forma de apoiar"
              @click="openContribution"
            >
              <i class="bi bi-heart-fill" />
            </button>
          </div>
          <small>Toque para contribuir</small>
        </div>
      </div>
    </section>

    <section class="band band--paper" aria-label="Para onde vai o apoio">
      <div class="pub-container pub-grid">
        <article v-for="item in impact" :key="item.number" v-reveal class="pub-card pub-feature">
          <span class="pub-feature-icon" aria-hidden="true"><i :class="['bi', item.icon]" /></span>
          <h2 class="pub-h3">{{ item.number }} · {{ item.title }}</h2>
          <p>{{ item.text }}</p>
        </article>
      </div>
    </section>

    <CtaBand label="Criar conta gratuita">Experimente a plataforma <em>gratuitamente.</em></CtaBand>

    <Transition name="modal-fade">
      <div
        v-if="contributionOpen"
        class="modal-backdrop"
        role="presentation"
        @mousedown.self="closeContribution"
      >
        <section
          class="contribution-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="contribution-title"
        >
          <button class="modal-close" type="button" aria-label="Fechar" @click="closeContribution">
            <i class="bi bi-x-lg" />
          </button>

          <div class="contribution-heading">
            <span><i class="bi bi-heart-fill" /></span>
            <div>
              <p>Contribuição única</p>
              <h2 id="contribution-title">Escolha sua contribuição</h2>
            </div>
          </div>
          <p class="contribution-intro">Selecione um valor e a forma de pagamento que prefere.</p>

          <fieldset class="contribution-fieldset">
            <legend>Valor da contribuição</legend>
            <div class="amount-options">
              <button
                v-for="amount in amounts"
                :key="amount"
                type="button"
                :class="{ selected: selectedAmount === amount }"
                @click="selectedAmount = amount"
              >
                R$ {{ amount }}
              </button>
              <button
                type="button"
                :class="{ selected: selectedAmount === 'other' }"
                @click="selectedAmount = 'other'"
              >
                Outro
              </button>
            </div>
            <label v-if="selectedAmount === 'other'" class="custom-amount">
              <span>Informe o valor</span>
              <span
                ><strong>R$</strong
                ><input
                  v-model.number="customAmount"
                  type="number"
                  min="1"
                  step="1"
                  inputmode="decimal"
                  placeholder="0,00"
              /></span>
            </label>
          </fieldset>

          <fieldset class="contribution-fieldset">
            <legend>Forma de pagamento</legend>
            <div class="payment-options">
              <button
                type="button"
                :class="{ selected: selectedPayment === 'pix' }"
                @click="selectedPayment = 'pix'"
              >
                <i class="bi bi-qr-code" /><span
                  ><strong>Pix</strong><small>Pagamento instantâneo</small></span
                ><i class="bi bi-check-circle-fill" />
              </button>
              <button
                type="button"
                :class="{ selected: selectedPayment === 'card' }"
                @click="selectedPayment = 'card'"
              >
                <i class="bi bi-credit-card" /><span
                  ><strong>Cartão</strong><small>Crédito ou débito</small></span
                ><i class="bi bi-check-circle-fill" />
              </button>
            </div>
          </fieldset>

          <button class="primary-button contribution-submit" type="button" disabled>
            Finalização em breve
          </button>
          <p class="contribution-note">
            <i class="bi bi-lock" /> A integração segura de pagamentos ainda será conectada. Nenhum
            dado será solicitado agora.
          </p>
        </section>
      </div>
    </Transition>
  </main>
</template>

<style scoped>
.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 0.7fr);
  align-items: center;
  gap: clamp(20px, 3vw, 40px);
}

.hero-copy {
  display: grid;
  gap: 22px;
  justify-items: start;
}

.hero-copy .pub-h1 {
  max-width: 16ch;
  font-size: clamp(36px, 5.4vw, 68px);
}

.support-pulse {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-self: center;
  gap: 28px;
  /* margem para os anéis (que crescem até 1.7x) não vazarem da tela */
  padding: 34px;
}

.pulse-stage {
  position: relative;
  width: 96px;
  height: 96px;
}

.pulse-ring {
  position: absolute;
  inset: 0;
  border: 1px solid var(--pub-sun);
  border-radius: 50%;
  box-shadow: 0 0 18px color-mix(in srgb, var(--pub-sun) 30%, transparent);
  animation: pulse-ring 2.6s ease-out infinite;
}

.pulse-ring-two {
  animation-delay: 1.3s;
}

.pulse-heart {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 96px;
  height: 96px;
  border: 1px solid var(--pub-sun);
  border-radius: 50%;
  background: var(--band-card);
  color: var(--pub-sun);
  font-size: calc(32px * var(--font-scale, 1));
  cursor: pointer;
  transition:
    transform 0.2s,
    box-shadow 0.2s;
}

.pulse-heart:hover {
  transform: translateY(-3px);
  box-shadow: 0 14px 34px color-mix(in srgb, var(--accent) 25%, transparent);
}

.support-pulse small {
  color: var(--band-muted);
  font-size: calc(12px * var(--font-scale, 1));
}

@keyframes pulse-ring {
  0% {
    transform: scale(0.9);
    opacity: 0.65;
  }
  100% {
    transform: scale(1.7);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pulse-ring {
    animation: none;
    opacity: 0;
  }
}

.contribution-modal {
  position: relative;
  width: min(560px, 100%);
  max-height: calc(100vh - 40px);
  overflow: auto;
  padding: 36px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: 20px;
  background: var(--surface);
  box-shadow: 0 30px 100px rgba(0, 0, 0, 0.5);
}

.contribution-heading {
  display: flex;
  align-items: center;
  gap: 17px;
  padding-right: 40px;
}

.contribution-heading > span {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  flex: none;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--surface-2);
  color: var(--accent);
  font-size: calc(19px * var(--font-scale, 1));
}

.contribution-heading p {
  color: var(--accent);
  font-size: calc(10px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.contribution-heading h2 {
  margin-top: 4px;
  font-size: calc(27px * var(--font-scale, 1));
  letter-spacing: -0.04em;
}

.contribution-intro {
  margin: 18px 0 26px;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
}

.contribution-fieldset {
  margin-top: 24px;
  padding: 0;
  border: 0;
}

.contribution-fieldset legend {
  margin-bottom: 12px;
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 800;
}

.amount-options {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
}

.amount-options button {
  height: 45px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--bg);
  color: var(--text);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 750;
  cursor: pointer;
  transition: 0.2s;
}

.amount-options button:hover,
.amount-options button.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  color: var(--accent);
}

.custom-amount {
  display: block;
  margin-top: 12px;
}

.custom-amount > span:first-child {
  display: block;
  margin-bottom: 7px;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
}

.custom-amount > span:last-child {
  display: flex;
  align-items: center;
  height: 46px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--bg);
  overflow: hidden;
}

.custom-amount strong {
  padding-left: 14px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
}

.custom-amount input {
  width: 100%;
  height: 100%;
  padding: 0 12px;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
}

.payment-options {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 9px;
}

.payment-options button {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) 16px;
  align-items: center;
  gap: 8px;
  min-height: 68px;
  padding: 11px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  text-align: left;
  cursor: pointer;
  transition: 0.2s;
}

.payment-options button > i:first-child {
  color: var(--accent);
  font-size: calc(19px * var(--font-scale, 1));
}

.payment-options button > i:last-child {
  color: var(--accent);
  font-size: calc(13px * var(--font-scale, 1));
  opacity: 0;
}

.payment-options strong {
  display: block;
  font-size: calc(12px * var(--font-scale, 1));
}

.payment-options small {
  display: block;
  margin-top: 3px;
  color: var(--muted);
  font-size: calc(9px * var(--font-scale, 1));
}

.payment-options button:hover,
.payment-options button.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
}

.payment-options button.selected > i:last-child {
  opacity: 1;
}

.contribution-submit {
  width: 100%;
  margin-top: 28px;
}

.contribution-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 13px;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
  line-height: 1.5;
}

.contribution-note i {
  color: var(--accent);
}

@media (max-width: 720px) {
  .hero-grid {
    grid-template-columns: 1fr;
  }

  .support-pulse {
    justify-self: center;
    margin-top: 10px;
  }
}

@media (max-width: 600px) {
  .contribution-modal {
    padding: 28px 20px;
  }

  .amount-options {
    grid-template-columns: repeat(3, 1fr);
  }

  .payment-options {
    grid-template-columns: 1fr;
  }
}
</style>
