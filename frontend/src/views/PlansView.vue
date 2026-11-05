<script setup lang="ts">
import { RouterLink } from 'vue-router'

// NOTE: preços e limites são uma proposta inicial (regra de negócio a validar
// com o time/produto) — ajuste livremente antes de considerar definitivo.
type Plan = {
  name: string
  price: string
  priceSuffix?: string
  description: string
  cta: string
  featured?: boolean
  features: Array<{ icon: string; label: string }>
}

const plans: Plan[] = [
  {
    name: 'Gratuito',
    price: 'R$ 0',
    description: 'O essencial para começar a estudar com IA hoje mesmo.',
    cta: 'Começar gratuitamente',
    features: [
      { icon: 'bi-chat-dots', label: 'Tutor IA — até 10 perguntas por dia' },
      { icon: 'bi-kanban', label: 'Plano de estudos básico' },
      { icon: 'bi-journal-check', label: 'Banco de questões com acesso limitado' },
      { icon: 'bi-layers', label: 'Flashcards manuais' },
      { icon: 'bi-book', label: '1 matéria ativa por vez' },
      { icon: 'bi-circle-half', label: 'Temas claro e escuro' },
    ],
  },
  {
    name: 'Pro',
    price: 'R$ 19,90',
    priceSuffix: '/mês',
    description: 'Mais profundidade para quem estuda todos os dias.',
    cta: 'Escolher Pro',
    features: [
      { icon: 'bi-check-circle', label: 'Tudo do Gratuito, sem limites diários' },
      { icon: 'bi-chat-dots', label: 'Tutor IA com perguntas ilimitadas' },
      { icon: 'bi-graph-up-arrow', label: 'Plano de estudos adaptativo completo' },
      { icon: 'bi-layers', label: 'Resumos e flashcards automáticos' },
      { icon: 'bi-book', label: 'Até 5 matérias ativas' },
      { icon: 'bi-journal-check', label: 'Simulados ilimitados' },
    ],
  },
  {
    name: 'Apex',
    price: 'R$ 34,90',
    priceSuffix: '/mês',
    description: 'Para quem quer o máximo de personalização e prioridade.',
    cta: 'Conhecer Apex',
    featured: true,
    features: [
      { icon: 'bi-check-circle', label: 'Tudo do Pro, sem limite de matérias' },
      { icon: 'bi-lightning-charge', label: 'Prioridade nas respostas da IA' },
      { icon: 'bi-graph-up-arrow', label: 'Acompanhamento avançado de progresso' },
      { icon: 'bi-stars', label: 'Acesso antecipado a novas ferramentas' },
      { icon: 'bi-headset', label: 'Suporte prioritário' },
    ],
  },
]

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
  <main id="conteudo-principal" class="inner-page pricing-page" tabindex="-1">
    <section class="pricing-hero">
      <h1>Escolha até onde quer levar seus estudos.</h1>
      <p>Você só paga por mais profundidade e personalização — o essencial continua gratuito.</p>
    </section>

    <section class="plans" aria-label="Planos do Apex Student">
      <article
        v-for="plan in plans"
        :key="plan.name"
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
          <strong>{{ plan.price }}</strong>
          <span v-if="plan.priceSuffix">{{ plan.priceSuffix }}</span>
          <small v-else>para sempre</small>
        </div>

        <ul>
          <li v-for="feature in plan.features" :key="feature.label">
            <i :class="['bi', feature.icon]" aria-hidden="true" />
            <span>{{ feature.label }}</span>
          </li>
        </ul>

        <RouterLink to="/comecar" :class="plan.featured ? 'primary-button' : 'plan-button'">
          {{ plan.cta }} <i class="bi bi-arrow-right" aria-hidden="true" />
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
      <RouterLink to="/comecar" class="primary-button">
        Criar conta gratuita <i class="bi bi-arrow-right" />
      </RouterLink>
    </section>
  </main>
</template>

<style scoped>
.pricing-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 280px;
  padding: 90px 20px 64px;
  text-align: center;
}

.pricing-hero h1 {
  max-width: 900px;
  font-size: clamp(38px, 4.6vw, 58px);
  font-weight: 850;
  line-height: 1;
  letter-spacing: -0.05em;
  text-wrap: balance;
}

.pricing-hero p {
  max-width: 700px;
  margin-top: 25px;
  color: var(--muted);
  font-size: 17px;
  line-height: 1.65;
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
  font-size: 25px;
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
  font-size: 14px;
}

.plan-heading p {
  min-height: 46px;
  margin-top: 13px;
  color: var(--muted);
  font-size: 13px;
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
  font-size: 29px;
  letter-spacing: -0.04em;
}

.plan-price span,
.plan-price small {
  color: var(--muted);
  font-size: 12px;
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
  font-size: 13px;
}

.plan li i {
  color: var(--accent);
  font-size: 15px;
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
  font-size: 13px;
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
  font-size: 21px;
}

.plan-pillars h2 {
  font-size: 16px;
  letter-spacing: -0.02em;
}

.plan-pillars p {
  margin-top: 7px;
  color: var(--muted);
  font-size: 12px;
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
  font-size: 20px;
}

.pricing-cta h2 {
  font-size: 21px;
  letter-spacing: -0.03em;
}

.pricing-cta p {
  margin-top: 5px;
  color: var(--muted);
  font-size: 12px;
}

.pricing-cta .primary-button {
  min-height: 44px;
  font-size: 12px;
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
</style>
