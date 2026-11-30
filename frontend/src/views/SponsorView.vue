<script setup lang="ts">
import { RouterLink } from 'vue-router'
import PageHero from '@/components/public/PageHero.vue'
import SpotArt from '@/components/public/art/SpotArt.vue'
import CtaBand from '@/components/public/CtaBand.vue'
import SectionHeading from '@/components/public/SectionHeading.vue'
import { vReveal } from '@/components/public/reveal'

const sponsorMailto = `mailto:comercial@sistemasapex.com.br?subject=${encodeURIComponent('Quero ser patrocinador')}`

const benefits = [
  {
    number: '01',
    icon: 'bi-people',
    title: 'Alcance estudantes de verdade',
    text: 'Associe sua marca a uma comunidade que usa tecnologia para estudar com mais clareza e autonomia.',
  },
  {
    number: '02',
    icon: 'bi-stars',
    title: 'Apoie educação acessível',
    text: 'Seu patrocínio ajuda a manter o essencial disponível e financia novas ferramentas de aprendizagem.',
  },
  {
    number: '03',
    icon: 'bi-handshake',
    title: 'Construa algo com a gente',
    text: 'Conversamos sobre contrapartidas que façam sentido para sua marca e para quem estuda.',
  },
]
</script>

<template>
  <main id="conteudo-principal" tabindex="-1">
    <PageHero label="Seja um patrocinador">
      Invista em quem está construindo o <em>próximo passo.</em>
      <template #text>
        O Apex Student transforma dúvidas em progresso. Com o apoio da sua empresa, podemos chegar a
        mais estudantes e continuar criando uma experiência de estudo mais humana.
      </template>
      <template #actions>
        <a :href="sponsorMailto" class="primary-button">
          Conversar sobre patrocínio <i class="bi bi-arrow-up-right" aria-hidden="true" />
        </a>
        <RouterLink to="/quem-somos" class="secondary-button">
          Conhecer o projeto <i class="bi bi-arrow-right" aria-hidden="true" />
        </RouterLink>
      </template>
      <template #art><SpotArt variant="sponsor" /></template>
    </PageHero>

    <section class="band band--paper" aria-labelledby="parceria">
      <div class="pub-container sponsor-stack">
        <div class="pub-grid" aria-label="Por que patrocinar o Apex Student">
          <article
            v-for="benefit in benefits"
            :key="benefit.number"
            v-reveal
            class="pub-card pub-feature"
          >
            <span class="pub-feature-icon" aria-hidden="true"
              ><i :class="['bi', benefit.icon]"
            /></span>
            <h2 class="pub-h3">{{ benefit.number }} · {{ benefit.title }}</h2>
            <p>{{ benefit.text }}</p>
          </article>
        </div>
        <SectionHeading v-reveal label="Parcerias com propósito">
          <span id="parceria"
            >Uma parceria boa para os dois lados e para quem <em>aprende.</em></span
          >
          <template #text>
            Estamos abertos a empresas, instituições e iniciativas que compartilhem o compromisso
            com educação, autonomia e acesso. Conte um pouco sobre sua ideia e retornaremos com os
            próximos passos.
          </template>
        </SectionHeading>
      </div>
    </section>

    <CtaBand :href="sponsorMailto" label="Falar com a equipe">
      Apresente sua marca e <em>sua proposta.</em>
    </CtaBand>
  </main>
</template>

<style scoped>
.sponsor-stack {
  display: grid;
  gap: clamp(36px, 5vw, 64px);
}
</style>
