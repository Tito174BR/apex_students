<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const principles = [
  {
    number: '01',
    icon: 'bi-eye',
    title: 'Clareza antes de complexidade',
    text: 'Traduzimos conteúdo denso em explicações objetivas, no nível de quem está aprendendo.',
  },
  {
    number: '02',
    icon: 'bi-sliders',
    title: 'Apoio que respeita seu ritmo',
    text: 'Planos de estudo e lembretes se ajustam à sua rotina, sem cobrança excessiva.',
  },
  {
    number: '03',
    icon: 'bi-shield-check',
    title: 'Evolução com responsabilidade',
    text: 'Cada recurso é construído com atenção à privacidade e ao uso real dos seus dados de estudo.',
  },
]
</script>

<template>
  <main id="conteudo-principal" class="inner-page" tabindex="-1">
    <section class="inner-hero">
      <p>Quem somos</p>
      <h1>Tecnologia para estudar com menos ansiedade e mais direção.</h1>
      <span>
        O Apex Student nasceu para dar a cada estudante um apoio inteligente, paciente e disponível sempre que for
        preciso — sem depender de decorar matéria sozinho ou pagar por aulas particulares para cada dúvida.
      </span>
    </section>

    <section class="story-intro">
      <p class="eyebrow">Nosso propósito</p>
      <div>
        <h2>Menos ruído entre você e o que precisa aprender.</h2>
        <span>
          Acreditamos que estudar não deveria depender só de força de vontade. Por isso, reunimos tutoria por IA,
          organização de estudos e acompanhamento de progresso em uma experiência que aprende com você e se adapta ao
          seu momento.
        </span>
      </div>
    </section>

    <section class="story-grid" aria-label="Princípios do Apex Student">
      <article v-for="principle in principles" :key="principle.number">
        <span>{{ principle.number }}</span>
        <div>
          <h2>{{ principle.title }}</h2>
          <p>{{ principle.text }}</p>
        </div>
        <i :class="['bi', principle.icon]" aria-hidden="true" />
      </article>
    </section>

    <section class="page-cta">
      <div>
        <p>Seu próximo passo</p>
        <h2>Comece a organizar seus estudos hoje.</h2>
      </div>
      <button class="primary-button" type="button" @click="auth.openRegister()">
        Criar minha conta <i class="bi bi-arrow-right" />
      </button>
    </section>
  </main>
</template>

<style scoped>
.story-intro {
  display: grid;
  grid-template-columns: 0.6fr 1.4fr;
  gap: 40px;
  padding: 50px 0;
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  margin-bottom: 50px;
}

.eyebrow {
  text-transform: uppercase;
  letter-spacing: 0.18em;
  color: var(--accent);
  font-size: 12px;
  font-weight: 800;
}

.story-intro h2 {
  font-size: clamp(26px, 3vw, 38px);
  letter-spacing: -0.03em;
  line-height: 1.2;
}

.story-intro span {
  display: block;
  margin-top: 18px;
  max-width: 620px;
  color: var(--muted);
  line-height: 1.7;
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

@media (max-width: 720px) {
  .story-intro {
    grid-template-columns: 1fr;
    gap: 16px;
  }
}
</style>
