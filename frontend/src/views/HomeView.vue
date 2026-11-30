<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import HeroScene from '@/components/public/HeroScene.vue'
import ObjectiveMarquee from '@/components/public/ObjectiveMarquee.vue'
import ManifestoSection from '@/components/public/ManifestoSection.vue'
import HowItWorks from '@/components/public/HowItWorks.vue'
import SectionHeading from '@/components/public/SectionHeading.vue'
import ObjectivesRail from '@/components/public/ObjectivesRail.vue'
import StartJourney from '@/components/public/StartJourney.vue'
import TestimonialsSection from '@/components/public/TestimonialsSection.vue'
import FaqAccordion from '@/components/public/FaqAccordion.vue'
import SectionRail from '@/components/public/SectionRail.vue'
import { vReveal } from '@/components/public/reveal'
import { acquireSmoothScroll } from '@/components/public/motion/engine'
import { HELP_GROUPS } from '@/lib/help'

// Rolagem suave (Lenis) só enquanto a Home está aberta; sai junto com a página.
let releaseSmooth: (() => void) | null = null
onMounted(() => (releaseSmooth = acquireSmoothScroll()))
onBeforeUnmount(() => releaseSmooth?.())

const sections = [
  { id: 'objetivos', label: 'Objetivos' },
  { id: 'como-funciona', label: 'Como funciona' },
  { id: 'ferramentas', label: 'Ferramentas' },
  { id: 'seu-comeco', label: 'Seu começo' },
  { id: 'depoimentos', label: 'Quem usa' },
  { id: 'perguntas', label: 'Perguntas' },
]

const manifesto =
  'Estudar sozinho não precisa ser estudar *sem rumo.* O Apex organiza o caminho, explica quando você trava e traz de volta o que você *estava prestes a esquecer.*'

const featureTones = ['blue', 'sun', 'mint', 'orange'] as const
const features = [
  {
    icon: 'bi-chat-dots',
    title: 'Tutor com IA sempre disponível',
    text: 'Tire dúvidas de qualquer matéria a qualquer hora, com explicações no seu ritmo.',
  },
  {
    icon: 'bi-graph-up-arrow',
    title: 'Aprende com o seu progresso',
    text: 'Cada resposta e cada sessão ajustam o que vem a seguir para o seu jeito de estudar.',
  },
  {
    icon: 'bi-kanban',
    title: 'Plano de estudos adaptativo',
    text: 'Metas e revisões organizadas automaticamente conforme suas provas e objetivos.',
  },
  {
    icon: 'bi-shield-lock',
    title: 'Seus dados, seu controle',
    text: 'O histórico que personaliza a IA é seu: visível, exportável e sob seu controle.',
  },
]

// Perguntas já escritas e revisadas na página de suporte; aqui só se escolhe quais mostrar.
const FAQ_IDS = ['beta', 'coracoes', 'uso-ia', 'cancelar', 'dados']
const faq = HELP_GROUPS.flatMap((group) => group.items).filter((item) => FAQ_IDS.includes(item.id))
</script>

<template>
  <main id="conteudo-principal" tabindex="-1">
    <SectionRail :items="sections" />
    <HeroScene />
    <ObjectiveMarquee />
    <ManifestoSection :text="manifesto" />

    <ObjectivesRail>
      <SectionHeading number="01" label="Objetivos">
        <span id="home-objetivos">Para o que você está <em>estudando?</em></span>
        <template #text>Os objetivos mais procurados. Escolha um e comece pelo seu plano.</template>
      </SectionHeading>
    </ObjectivesRail>

    <HowItWorks />

    <section id="ferramentas" class="band band--paper" aria-labelledby="home-ferramentas">
      <div class="pub-container pub-split">
        <div v-reveal>
          <SectionHeading number="03" label="Ferramentas">
            <span id="home-ferramentas">Tudo que você precisa para <em>estudar melhor.</em></span>
          </SectionHeading>
          <RouterLink to="/ferramentas" class="more-link"
            >Conhecer as ferramentas <i class="bi bi-arrow-up-right"
          /></RouterLink>
        </div>
        <div class="features">
          <article
            v-for="(feature, index) in features"
            :key="feature.title"
            v-reveal="index * 100"
            class="pub-card feature"
            :style="{ '--i': index }"
          >
            <span
              :class="['feature-icon', `pub-tone-${featureTones[index % 4]}`]"
              aria-hidden="true"
              ><i :class="['bi', feature.icon]"
            /></span>
            <span class="feature-num" aria-hidden="true">0{{ index + 1 }}</span>
            <h3 class="pub-h3">{{ feature.title }}</h3>
            <p>{{ feature.text }}</p>
          </article>
        </div>
      </div>
    </section>

    <StartJourney />

    <section
      id="depoimentos"
      class="band band--paper tight after-journey"
      aria-labelledby="home-depoimentos"
    >
      <div class="pub-container stack">
        <SectionHeading v-reveal number="05" label="Quem usa">
          <span id="home-depoimentos">O que diz <em>quem estuda aqui.</em></span>
        </SectionHeading>
        <TestimonialsSection />
      </div>
    </section>

    <section id="perguntas" class="band band--paper" aria-labelledby="home-faq">
      <div class="pub-container pub-split">
        <div v-reveal>
          <SectionHeading number="06" label="Perguntas frequentes">
            <span id="home-faq">Antes de <em>começar.</em></span>
            <template #text
              >As dúvidas mais comuns de quem está chegando. O resto está na ajuda.</template
            >
          </SectionHeading>
          <RouterLink to="/suporte" class="more-link"
            >Ver toda a ajuda <i class="bi bi-arrow-up-right"
          /></RouterLink>
        </div>
        <FaqAccordion v-reveal="120" :items="faq" />
      </div>
    </section>
  </main>
</template>

<style scoped>
.stack {
  display: grid;
  gap: clamp(18px, 2.4vw, 32px);
}

.tight {
  padding-block: clamp(24px, 3vw, 44px);
}

.more-link {
  justify-self: start;
  color: var(--band-em);
  font-weight: 800;
  text-decoration: none;
}

.more-link:hover {
  text-decoration: underline;
}

/* ---------- Ferramentas ---------- */
.features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: 16px;
}

.feature {
  position: relative;
  display: grid;
  gap: 12px;
  align-content: start;
}

.feature p {
  margin: 0;
  color: var(--band-muted);
  font-size: calc(15px * var(--font-scale, 1));
  line-height: 1.6;
}

.feature-icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  font-size: calc(22px * var(--font-scale, 1));
}

.feature-num {
  position: absolute;
  top: 22px;
  right: 24px;
  color: var(--band-muted);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.08em;
}

/* Desktop com movimento: as cartas se empilham conforme a rolagem. Só CSS (sticky),
   nenhum JS por quadro. Cada carta para um pouco abaixo da anterior. */
@media (min-width: 900px) and (prefers-reduced-motion: no-preference) {
  .features {
    grid-template-columns: 1fr;
    gap: 0;
    padding-bottom: 8vh;
  }

  .feature {
    position: sticky;
    top: calc(120px + var(--i) * 28px);
    min-height: 240px;
    margin-bottom: 22vh;
    padding: clamp(28px, 3vw, 40px);
    background: var(--band-card, var(--surface));
    box-shadow: 0 -18px 40px -28px rgba(10, 17, 40, 0.35);
  }

  .feature:last-child {
    margin-bottom: 0;
  }

  .feature .pub-h3 {
    font-size: calc(clamp(22px, 2.2vw, 30px) * var(--font-scale, 1));
  }
}

/* Continuidade depois do "Seu começo" preso: esta seção sobe por cima do cartão que recua,
   como uma folha nova. Mesmas condições em que a jornada fica presa (DESKTOP). */
@media (min-width: 900px) and (min-height: 700px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
  .after-journey {
    position: relative;
    z-index: 2;
    margin-top: -16svh;
    padding-top: clamp(56px, 6vw, 88px);
    border-radius: 36px 36px 0 0;
    box-shadow: 0 -30px 60px -30px rgba(10, 17, 40, 0.45);
  }
}
</style>
