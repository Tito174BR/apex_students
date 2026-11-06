<script setup lang="ts">
import { RouterLink } from 'vue-router'

const tools = [
  {
    icon: 'bi-activity',
    title: 'Radar do Futuro',
    text: 'Compare como uma revisão curta ou uma prática hoje pode mudar sua retenção até a prova.',
    to: '/radar-do-futuro',
  },
  {
    icon: 'bi-chat-dots',
    title: 'Tutor IA 24/7',
    text: 'Pergunte qualquer coisa, de qualquer matéria, e receba explicações passo a passo, no seu ritmo.',
  },
  {
    icon: 'bi-kanban',
    title: 'Plano de estudos adaptativo',
    text: 'Metas semanais que se reorganizam sozinhas conforme suas provas, prazos e progresso real.',
  },
  {
    icon: 'bi-journal-check',
    title: 'Banco de questões e simulados',
    text: 'Pratique com questões geradas a partir dos seus próprios pontos fracos.',
  },
  {
    icon: 'bi-layers',
    title: 'Resumos e flashcards automáticos',
    text: 'Transforme qualquer conteúdo em resumos e cartões de revisão espaçada.',
  },
  {
    icon: 'bi-graph-up-arrow',
    title: 'Acompanhamento de progresso',
    text: 'Veja sua evolução por matéria e descubra onde vale mais a pena focar agora.',
  },
  {
    icon: 'bi-bell',
    title: 'Metas e lembretes',
    text: 'Lembretes inteligentes para revisar no momento certo, sem sobrecarregar sua rotina.',
  },
]
</script>

<template>
  <main id="conteudo-principal" class="inner-page" tabindex="-1">
    <section class="inner-hero">
      <p>Ferramentas</p>
      <h1>Um conjunto de ferramentas que aprende com você.</h1>
      <span
        >Cada ferramenta do Apex Student usa o seu histórico de estudo para ficar mais útil a cada
        uso.</span
      >
    </section>

    <section class="tools-grid" aria-label="Ferramentas do Apex Student">
      <article v-for="tool in tools" :key="tool.title">
        <span class="tool-icon"><i :class="['bi', tool.icon]" aria-hidden="true" /></span>
        <h2>{{ tool.title }}</h2>
        <p>{{ tool.text }}</p>
        <RouterLink v-if="tool.to" :to="tool.to"
          >Experimentar <i class="bi bi-arrow-right"
        /></RouterLink>
      </article>
    </section>

    <section class="page-cta">
      <div>
        <p>Pronto para começar?</p>
        <h2>Crie sua conta e experimente as ferramentas.</h2>
      </div>
      <RouterLink to="/comecar" class="primary-button">
        Criar conta gratuita <i class="bi bi-arrow-right" />
      </RouterLink>
    </section>
  </main>
</template>

<style scoped>
.tools-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
  margin-top: 20px;
}

.tools-grid article {
  padding: 32px 28px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  transition:
    transform 0.2s,
    border-color 0.2s,
    box-shadow 0.2s;
}

.tools-grid article:hover {
  transform: translateY(-4px);
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  box-shadow: 0 20px 45px color-mix(in srgb, var(--accent) 8%, transparent);
}

.tool-icon {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  margin-bottom: 20px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  color: var(--accent);
  font-size: 22px;
}

.tools-grid h2 {
  font-size: 19px;
  letter-spacing: -0.02em;
}

.tools-grid p {
  margin-top: 10px;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.6;
}

.tools-grid a {
  display: inline-flex;
  gap: 8px;
  margin-top: 18px;
  color: var(--accent);
  font-weight: 800;
  text-decoration: none;
}

@media (max-width: 1100px) {
  .tools-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .tools-grid {
    grid-template-columns: 1fr;
  }
}
</style>
