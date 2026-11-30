<script setup lang="ts">
import PageHero from '@/components/public/PageHero.vue'
import SpotArt from '@/components/public/art/SpotArt.vue'
import CtaBand from '@/components/public/CtaBand.vue'
import SectionHeading from '@/components/public/SectionHeading.vue'
import { vReveal } from '@/components/public/reveal'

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
    text: 'A próxima atividade considera o que você já domina e o que está esquecendo, sem cobrança excessiva.',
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
  <main id="conteudo-principal" tabindex="-1">
    <PageHero label="Quem somos">
      Tecnologia para estudar com menos ansiedade e <em>mais direção.</em>
      <template #text>
        O Apex Student nasceu para dar a cada estudante um apoio inteligente, paciente e disponível
        sempre que for preciso, sem depender de decorar matéria sozinho ou pagar por aulas
        particulares para cada dúvida.
      </template>
      <template #art><SpotArt variant="about" /></template>
    </PageHero>

    <section class="band band--paper" aria-labelledby="proposito">
      <div class="pub-container about-stack">
        <SectionHeading v-reveal number="01" label="Nosso propósito">
          <span id="proposito">Menos ruído entre você e o que precisa <em>aprender.</em></span>
          <template #text>
            Acreditamos que estudar não deveria depender só de força de vontade. Por isso, reunimos
            tutoria por IA, organização de estudos e acompanhamento de progresso em uma experiência
            que aprende com você e se adapta ao seu momento.
          </template>
        </SectionHeading>
        <div class="pub-grid" aria-label="Princípios do Apex Student">
          <article
            v-for="principle in principles"
            :key="principle.number"
            v-reveal
            class="pub-card pub-feature"
          >
            <span class="pub-feature-icon" aria-hidden="true"
              ><i :class="['bi', principle.icon]"
            /></span>
            <h3 class="pub-h3">{{ principle.number }} · {{ principle.title }}</h3>
            <p>{{ principle.text }}</p>
          </article>
        </div>
      </div>
    </section>

    <section class="band band--ink" aria-labelledby="regras-title">
      <div class="pub-container about-stack">
        <SectionHeading v-reveal number="02" label="Como decidimos">
          <span id="regras-title">A IA explica. <em>As regras decidem.</em></span>
          <template #text>
            O que estudar a seguir, o escopo de cada prova e o que vale como evidência são regras
            testadas no código, não respostas da IA. O tutor e o Raio-X ajudam a entender; quem
            decide o próximo passo é a política pedagógica, e projeções aparecem sempre como
            estimativas.
          </template>
        </SectionHeading>
      </div>
    </section>

    <CtaBand label="Criar minha conta">Comece a organizar seus estudos <em>hoje.</em></CtaBand>
  </main>
</template>

<style scoped>
.about-stack {
  display: grid;
  gap: clamp(28px, 4vw, 48px);
}
</style>
