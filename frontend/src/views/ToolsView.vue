<script setup lang="ts">
import { RouterLink } from 'vue-router'
import PageHero from '@/components/public/PageHero.vue'
import SpotArt from '@/components/public/art/SpotArt.vue'
import CtaBand from '@/components/public/CtaBand.vue'
import { vReveal } from '@/components/public/reveal'

// Só o que já funciona neste app; recurso planejado não entra aqui (docs/CURRENT_STATE.md).
const tools: { icon: string; title: string; text: string; to?: string }[] = [
  {
    icon: 'bi-play-circle',
    title: 'Sessão de estudo guiada',
    text: 'A cada passo, a próxima atividade vem explicada: aprender, praticar, revisar ou corrigir um erro.',
    to: '/estudar',
  },
  {
    icon: 'bi-chat-dots',
    title: 'Tutor socrático',
    text: 'Começa com uma pergunta e dá até três pistas antes da resposta. Pedir pista não tira nota.',
  },
  {
    icon: 'bi-search',
    title: 'Raio-X do raciocínio',
    text: 'Aponta onde o raciocínio travou. Só vira evidência depois que você confirma.',
  },
  {
    icon: 'bi-activity',
    title: 'Radar do Futuro',
    text: 'Compare como uma revisão curta ou uma prática hoje pode mudar sua retenção até a prova.',
    to: '/radar-do-futuro',
  },
  {
    icon: 'bi-graph-up-arrow',
    title: 'Progresso por conceito',
    text: 'Domínio e revisão de cada conceito, atualizados a cada tentativa.',
  },
  {
    icon: 'bi-people',
    title: 'Grupos de estudo',
    text: 'Grupos públicos ou privados, com publicações e moderação.',
    to: '/grupos',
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
