<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import PageHero from '@/components/public/PageHero.vue'
import SpotArt from '@/components/public/art/SpotArt.vue'
import PaymentHistory from '@/components/app/billing/PaymentHistory.vue'
import SubscribeModal from '@/components/app/billing/SubscribeModal.vue'
import { api, type PlanDefinition } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { useBillingStore } from '@/stores/billing'
import { formatPlanPrice as price, useSubscription } from '@/composables/useSubscription'
import { displayCents } from '@/lib/planPrice'

const auth = useAuthStore()
const billing = useBillingStore()
const plans = ref<PlanDefinition[]>([])
const loading = ref(true)
const failed = ref(false)
const loggedIn = computed(() => Boolean(auth.user))
const {
  subscribing,
  subscribeOpen,
  cancelError,
  betaPlanActive,
  betaPlanLabel,
  betaUntil,
  statusLabel,
  paidUntilLabel,
  subscriptionPlanName,
  accountCta,
  canSubscribe,
  openSubscribe,
  cancelSubscription,
} = useSubscription(plans)

function cta(plan: PlanDefinition): string {
  if (plan.id === 'free') return 'Começar gratuitamente'
  return plan.id === 'apex' ? 'Conhecer Apex' : 'Escolher Pro'
}

async function loadPlans(): Promise<void> {
  loading.value = true
  failed.value = false
  try {
    plans.value = (await api.getPlans()).items
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadPlans)
// Conta logada: o backend reconcilia com a Aurora Payments e devolve o plano.
watch(
  () => auth.user?.id,
  (id) => {
    if (id) void billing.load()
    else billing.clear()
  },
  { immediate: true },
)

const pillars = [
  {
    icon: 'bi-mortarboard',
    title: 'Essencial',
    text: 'Tire dúvidas, organize matérias e acompanhe seu progresso com clareza.',
  },
  {
    icon: 'bi-graph-up-arrow',
    title: 'Produtividade',
    text: 'Resumos, flashcards e simulados automáticos economizam seu tempo de revisão.',
  },
  {
    icon: 'bi-stars',
    title: 'Inteligência e personalização',
    text: 'A IA aprende com o seu histórico para responder cada vez mais no seu nível.',
  },
]
</script>

<template>
  <main id="conteudo-principal" class="pricing-page" tabindex="-1">
    <PageHero label="Planos">
      Escolha até onde quer levar <em>seus estudos.</em>
      <template #text>
        Você só paga por mais profundidade e personalização: o essencial continua gratuito.
      </template>
      <template #art><SpotArt variant="plans" /></template>
    </PageHero>

    <div class="band band--paper plans-band">
      <div class="pub-container">
        <p v-if="betaPlanActive" class="beta-note" role="status" data-testid="beta-plans-note">
          <i class="bi bi-rocket-takeoff-fill" aria-hidden="true" />
          Você está no <strong>{{ betaPlanLabel }} do beta</strong>, de graça até {{ betaUntil }}.
          Depois dessa data sua conta volta ao plano que você tiver assinado.
        </p>

        <section
          v-if="loggedIn && billing.subscription"
          class="subscription-panel"
          aria-label="Sua assinatura"
        >
          <div>
            <h2>Assinatura {{ subscriptionPlanName }} · {{ statusLabel }}</h2>
            <p v-if="billing.subscription.hasAccess && paidUntilLabel">
              Acesso garantido até {{ paidUntilLabel }}.
            </p>
            <p v-else-if="billing.awaitingPayment">
              O plano é liberado quando o pagamento for confirmado.
            </p>
            <p v-if="billing.syncFailed" class="muted-note">
              Não conseguimos consultar o serviço de pagamentos agora; mostrando o último estado
              salvo.
            </p>
            <p v-if="cancelError" role="alert" class="error-note">{{ cancelError }}</p>
          </div>
          <div class="subscription-actions">
            <button
              v-if="billing.awaitingPayment"
              type="button"
              class="secondary-button compact"
              :disabled="billing.status === 'loading'"
              @click="billing.load()"
            >
              Verificar pagamento
            </button>
            <button
              v-if="billing.canCancel"
              type="button"
              class="secondary-button compact"
              :disabled="billing.submitting"
              @click="cancelSubscription"
            >
              Cancelar assinatura
            </button>
          </div>
        </section>

        <PaymentHistory v-if="loggedIn && billing.subscription" />

        <section class="plans" aria-label="Planos do Apex Student">
          <p
            v-if="loading"
            class="col-span-full px-8 py-16 text-center text-muted"
            aria-busy="true"
          >
            Carregando planos…
          </p>
          <div
            v-else-if="failed"
            class="col-span-full flex flex-col items-center gap-3 px-8 py-16 text-center"
          >
            <p class="text-sm font-bold text-text">Não foi possível carregar os planos agora.</p>
            <button type="button" class="primary-button compact" @click="loadPlans">
              Tentar de novo
            </button>
          </div>
          <article
            v-for="plan in plans"
            :key="plan.id"
            class="plan"
            :class="{ featured: plan.featured }"
          >
            <div class="plan-heading">
              <div>
                <h2>{{ plan.name }}</h2>
                <span v-if="plan.featured" class="plan-mark" aria-label="Experiência mais completa"
                  ><i class="bi bi-stars"
                /></span>
              </div>
              <p>{{ plan.description }}</p>
            </div>

            <div class="plan-price">
              <strong>{{ price(plan) }}</strong>
              <span v-if="displayCents(plan)">/mês</span>
              <small v-else-if="displayCents(plan) === 0">para sempre</small>
            </div>

            <ul>
              <li v-for="feature in plan.features" :key="feature">
                <i class="bi bi-check-circle" aria-hidden="true" />
                <span>{{ feature }}</span>
              </li>
            </ul>

            <template v-if="loggedIn">
              <button
                v-if="canSubscribe(plan)"
                type="button"
                :class="plan.featured ? 'primary-button' : 'plan-button'"
                @click="openSubscribe(plan)"
              >
                {{ accountCta(plan) }} <i class="bi bi-arrow-right" aria-hidden="true" />
              </button>
              <span v-else class="plan-button is-static" aria-disabled="true">
                {{ accountCta(plan) }}
              </span>
            </template>
            <RouterLink
              v-else
              to="/comecar"
              :class="plan.featured ? 'primary-button' : 'plan-button'"
            >
              {{ cta(plan) }} <i class="bi bi-arrow-right" aria-hidden="true" />
            </RouterLink>
          </article>
        </section>

        <section class="plan-pillars" aria-label="Como os planos evoluem">
          <article v-for="pillar in pillars" :key="pillar.title">
            <i :class="['bi', pillar.icon]" aria-hidden="true" />
            <div>
              <h2>{{ pillar.title }}</h2>
              <p>{{ pillar.text }}</p>
            </div>
          </article>
        </section>

        <section class="pricing-cta">
          <i class="bi bi-calendar2-check" aria-hidden="true" />
          <div>
            <h2>Comece grátis. Evolua quando fizer sentido.</h2>
            <p>Seu plano acompanha sua jornada — e seus dados continuam sendo seus.</p>
          </div>
          <RouterLink v-if="!loggedIn" to="/comecar" class="primary-button">
            Criar conta gratuita <i class="bi bi-arrow-right" />
          </RouterLink>
        </section>
      </div>
    </div>

    <SubscribeModal v-model:open="subscribeOpen" :plan="subscribing" />
  </main>
</template>

<style scoped>
.plans-band {
  padding-top: clamp(40px, 5vw, 72px);
}

.subscription-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 0 20px 32px;
  padding: 18px 22px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
}

.subscription-panel h2 {
  font-size: calc(16px * var(--font-scale, 1));
  font-weight: 800;
}

.subscription-panel p {
  margin-top: 4px;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
}

.subscription-panel .error-note {
  color: var(--accent);
  font-weight: 700;
}

.subscription-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.plan-button.is-static {
  cursor: default;
  opacity: 0.7;
}

.plan-button.is-static:hover {
  background: transparent;
  transform: none;
}
.plans {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
}

.plan {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 600px;
  flex-direction: column;
  padding: 38px clamp(27px, 3vw, 42px);
  border-right: 1px solid var(--border);
  transition:
    border-color 0.25s,
    background-color 0.25s,
    transform 0.25s,
    box-shadow 0.25s;
}

.plan:last-child {
  border-right: 0;
}

.plan:hover {
  background: color-mix(in srgb, var(--surface) 58%, transparent);
  transform: translateY(-4px);
}

.plan.featured {
  margin: -14px 0;
  border: 1px solid color-mix(in srgb, var(--accent) 72%, var(--border));
  border-radius: 16px;
  background: color-mix(in srgb, var(--accent) 4%, var(--surface));
  box-shadow: 0 24px 70px color-mix(in srgb, var(--accent) 10%, transparent);
}

.plan.featured:hover {
  border-color: var(--accent);
  box-shadow: 0 28px 80px color-mix(in srgb, var(--accent) 17%, transparent);
}

.plan-heading > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.plan-heading h2 {
  font-size: calc(25px * var(--font-scale, 1));
  letter-spacing: -0.03em;
}

.plan-mark {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  font-size: calc(14px * var(--font-scale, 1));
}

.plan-heading p {
  min-height: 46px;
  margin-top: 13px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
  line-height: 1.55;
}

.plan-price {
  display: flex;
  align-items: baseline;
  gap: 5px;
  margin: 30px 0 25px;
  padding-bottom: 25px;
  border-bottom: 1px solid var(--border);
}

.plan-price strong {
  color: var(--accent);
  font-size: calc(29px * var(--font-scale, 1));
  letter-spacing: -0.04em;
}

.plan-price span,
.plan-price small {
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
}

.plan ul {
  display: grid;
  gap: 0;
  margin: 0 0 31px;
  padding: 0;
  list-style: none;
}

.plan li {
  display: grid;
  grid-template-columns: 23px minmax(0, 1fr);
  align-items: center;
  gap: 11px;
  min-height: 44px;
  border-bottom: 1px solid var(--border);
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
}

.plan li i {
  color: var(--accent);
  font-size: calc(15px * var(--font-scale, 1));
}

.plan button {
  width: 100%;
  min-height: 46px;
  margin-top: auto;
}

.plan-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  border: 1px solid var(--accent);
  border-radius: 8px;
  background: transparent;
  color: var(--accent);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 800;
  cursor: pointer;
  transition:
    background-color 0.2s,
    color 0.2s,
    transform 0.2s;
}

.plan-button:hover {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  transform: translateY(-2px);
}

.plan button i {
  transition: transform 0.2s;
}

.plan button:hover i {
  transform: translateX(4px);
}

.plan-pillars {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin-top: 60px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: color-mix(in srgb, var(--surface) 62%, transparent);
}

.plan-pillars article {
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr);
  align-items: center;
  gap: 20px;
  min-height: 148px;
  padding: 30px 34px;
  border-right: 1px solid var(--border);
}

.plan-pillars article:last-child {
  border-right: 0;
}

.plan-pillars article > i {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--accent) 9%, var(--surface));
  color: var(--accent);
  font-size: calc(21px * var(--font-scale, 1));
}

.plan-pillars h2 {
  font-size: calc(16px * var(--font-scale, 1));
  letter-spacing: -0.02em;
}

.plan-pillars p {
  margin-top: 7px;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  line-height: 1.55;
}

.pricing-cta {
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr) auto;
  align-items: center;
  gap: 24px;
  margin-top: 18px;
  padding: 28px 34px;
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  background: color-mix(in srgb, var(--accent) 3%, transparent);
}

.pricing-cta > i {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  color: var(--accent);
  font-size: calc(20px * var(--font-scale, 1));
}

.pricing-cta h2 {
  font-size: calc(21px * var(--font-scale, 1));
  letter-spacing: -0.03em;
}

.pricing-cta p {
  margin-top: 5px;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
}

.pricing-cta .primary-button {
  min-height: 44px;
  font-size: calc(12px * var(--font-scale, 1));
}

@media (max-width: 960px) {
  .plans {
    grid-template-columns: 1fr;
    border: 1px solid var(--border);
    border-radius: 20px;
    overflow: hidden;
  }

  .plan,
  .plan:last-child {
    min-height: auto;
    padding: 36px;
    border: 0;
    border-bottom: 1px solid var(--border);
  }

  .plan:last-child {
    border-bottom: 0;
  }

  .plan.featured {
    margin: 0;
    border: 0;
    border-bottom: 1px solid var(--border);
    border-radius: 0;
    box-shadow: none;
  }

  .plan-heading p {
    min-height: 0;
  }

  .plan ul {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 24px;
  }

  .plan-pillars {
    grid-template-columns: 1fr;
  }

  .plan-pillars article {
    border: 0;
    border-bottom: 1px solid var(--border);
  }

  .plan-pillars article:last-child {
    border-bottom: 0;
  }

  .pricing-cta {
    grid-template-columns: 52px minmax(0, 1fr);
  }

  .pricing-cta .primary-button {
    grid-column: 1/-1;
    width: 100%;
  }
}

@media (max-width: 600px) {
  .plan ul {
    grid-template-columns: 1fr;
  }
}
.beta-note {
  max-width: 720px;
  margin: 0 auto 16px;
  padding: 12px 16px;
  border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--text);
  font-size: calc(14px * var(--font-scale, 1));
  text-align: center;
}
</style>
