<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink } from 'vue-router'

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
  <main id="conteudo-principal" class="inner-page" tabindex="-1">
    <section class="support-hero">
      <div>
        <p>Apoie o projeto</p>
        <h1>Ajude uma ferramenta independente a ir mais longe.</h1>
        <span
          >Sua contribuição avulsa mantém o Apex Student no ar e financia novas ferramentas para
          mais estudantes.</span
        >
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
    </section>

    <section class="story-grid" aria-label="Para onde vai o apoio">
      <article v-for="item in impact" :key="item.number">
        <span>{{ item.number }}</span>
        <div>
          <h2>{{ item.title }}</h2>
          <p>{{ item.text }}</p>
        </div>
        <i :class="['bi', item.icon]" aria-hidden="true" />
      </article>
    </section>

    <section class="page-cta">
      <div>
        <p>Enquanto isso</p>
        <h2>Experimente a plataforma gratuitamente.</h2>
      </div>
      <RouterLink to="/comecar" class="secondary-button">
        Criar conta gratuita <i class="bi bi-arrow-right" />
      </RouterLink>
    </section>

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
.support-hero {
  display: grid;
  grid-template-columns: 1.3fr 0.7fr;
  align-items: center;
  gap: 40px;
  min-height: 380px;
  padding-top: 74px;
}

.support-hero p {
  text-transform: uppercase;
  letter-spacing: 0.18em;
  color: var(--accent);
  font-size: 12px;
  font-weight: 800;
}

.support-hero h1 {
  max-width: 620px;
  margin-top: 20px;
  font-size: clamp(36px, 5vw, 58px);
  line-height: 1.05;
  letter-spacing: -0.05em;
}

.support-hero > div > span {
  display: block;
  max-width: 520px;
  margin-top: 24px;
  color: var(--muted);
  font-size: 18px;
  line-height: 1.6;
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
  border: 1px solid var(--accent);
  border-radius: 50%;
  box-shadow: 0 0 18px color-mix(in srgb, var(--accent) 30%, transparent);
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
  border: 1px solid var(--accent);
  border-radius: 50%;
  background: var(--surface);
  color: var(--accent);
  font-size: 32px;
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
  color: var(--muted);
  font-size: 12px;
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

.story-grid {
  margin-top: 50px;
}

.story-grid article {
  position: relative;
}

.story-grid article > i {
  position: absolute;
  right: 30px;
  bottom: 26px;
  color: var(--accent);
  font-size: 20px;
  opacity: 0.6;
}

.contribution-modal {
  position: relative;
  width: min(560px, 100%);
  max-height: calc(100vh - 40px);
  max-height: calc(100dvh - 40px);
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
  font-size: 19px;
}

.contribution-heading p {
  color: var(--accent);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.contribution-heading h2 {
  margin-top: 4px;
  font-size: 27px;
  letter-spacing: -0.04em;
}

.contribution-intro {
  margin: 18px 0 26px;
  color: var(--muted);
  font-size: 14px;
}

.contribution-fieldset {
  margin-top: 24px;
  padding: 0;
  border: 0;
}

.contribution-fieldset legend {
  margin-bottom: 12px;
  font-size: 12px;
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
  font-size: 12px;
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
  font-size: 11px;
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
  font-size: 13px;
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
  font-size: 19px;
}

.payment-options button > i:last-child {
  color: var(--accent);
  font-size: 13px;
  opacity: 0;
}

.payment-options strong {
  display: block;
  font-size: 12px;
}

.payment-options small {
  display: block;
  margin-top: 3px;
  color: var(--muted);
  font-size: 9px;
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
  font-size: 11px;
  line-height: 1.5;
}

.contribution-note i {
  color: var(--accent);
}

@media (max-width: 720px) {
  .support-hero {
    grid-template-columns: 1fr;
    min-height: auto;
    padding-top: 62px;
    text-align: left;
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
