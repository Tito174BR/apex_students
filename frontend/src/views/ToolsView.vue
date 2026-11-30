<script setup lang="ts">
import { RouterLink } from 'vue-router'
import PageHero from '@/components/public/PageHero.vue'
import SpotArt from '@/components/public/art/SpotArt.vue'
import CtaBand from '@/components/public/CtaBand.vue'
import { vReveal } from '@/components/public/reveal'

const tools: { icon: string; title: string; text: string; to?: string }[] = [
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
    icon: 'bi-activity',
    title: 'Radar do Futuro',
    text: 'Compare como uma revisão curta ou uma prática hoje pode mudar sua retenção até a prova.',
    to: '/radar-do-futuro',
  },
  {
    icon: 'bi-bell',
    title: 'Metas e lembretes',
    text: 'Lembretes inteligentes para revisar no momento certo, sem sobrecarregar sua rotina.',
  },
]
</script>

<template>
  <main id="conteudo-principal" tabindex="-1">
    <PageHero label="Ferramentas">
      Um conjunto de ferramentas que <em>aprende com você.</em>
      <template #text>
        Cada ferramenta do Apex Student usa o seu histórico de estudo para ficar mais útil a cada
        uso.
      </template>
      <template #art><SpotArt variant="tools" /></template>
    </PageHero>

    <section class="band band--paper" aria-label="Ferramentas do Apex Student">
      <div class="pub-container pub-grid">
        <article v-for="tool in tools" :key="tool.title" v-reveal class="pub-card pub-feature">
          <span class="pub-feature-icon" aria-hidden="true"><i :class="['bi', tool.icon]" /></span>
          <h2 class="pub-h3">{{ tool.title }}</h2>
          <p>{{ tool.text }}</p>
          <RouterLink v-if="tool.to" :to="tool.to" class="tool-link">
            Abrir <i class="bi bi-arrow-up-right" aria-hidden="true" />
          </RouterLink>
        </article>
      </div>
    </section>

    <CtaBand>Crie sua conta e <em>experimente.</em></CtaBand>
  </main>
</template>

<style scoped>
.tool-link {
  margin-top: auto;
  color: var(--pub-blue);
  font-weight: 800;
  text-decoration: none;
}
</style>
