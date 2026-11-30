<script setup lang="ts">
import { RouterLink } from 'vue-router'
import HeroArt from '@/components/public/art/HeroArt.vue'
import SectionHeading from '@/components/public/SectionHeading.vue'
import ObjectiveExplorer from '@/components/public/ObjectiveExplorer.vue'
import StartPlanner from '@/components/public/StartPlanner.vue'
import FaqAccordion from '@/components/public/FaqAccordion.vue'
import CtaBand from '@/components/public/CtaBand.vue'
import SectionRail from '@/components/public/SectionRail.vue'
import { vReveal } from '@/components/public/reveal'

const sections = [
  { id: 'objetivos', label: 'Objetivos' },
  { id: 'como-funciona', label: 'Como funciona' },
  { id: 'ferramentas', label: 'Ferramentas' },
  { id: 'seu-comeco', label: 'Seu começo' },
  { id: 'perguntas', label: 'Perguntas' },
]

const pills = ['Tutor socrático', 'Próxima atividade explicada', 'Radar do Futuro']

const steps = [
  {
    title: 'Escolha o objetivo',
    text: 'ENEM, vestibular, concurso, faculdade ou curso técnico. Você define o foco e o tempo que tem.',
  },
  {
    title: 'Receba a próxima atividade',
    text: 'Aprender, praticar, revisar ou corrigir um erro: a sessão diz o que vem agora e por quê.',
  },
  {
    title: 'Estude com apoio',
    text: 'O tutor pergunta e dá pistas antes da resposta, e o Raio-X aponta onde o raciocínio travou.',
  },
  {
    title: 'Acompanhe o progresso',
    text: 'Veja, conceito por conceito, o que já domina e o que precisa de revisão.',
  },
]

const featureTones = ['blue', 'sun', 'mint', 'orange'] as const
const features = [
  {
    icon: 'bi-chat-dots',
    title: 'Tutor socrático',
    text: 'Começa com uma pergunta e dá até três pistas antes da resposta, para você chegar lá.',
  },
  {
    icon: 'bi-search',
    title: 'Raio-X do raciocínio',
    text: 'Mostra onde o raciocínio travou. Só conta como evidência depois que você confirma.',
  },
  {
    icon: 'bi-signpost-split',
    title: 'Próxima atividade explicada',
    text: 'Regras pedagógicas escolhem o próximo passo a partir do seu domínio e do que está esquecendo.',
  },
  {
    icon: 'bi-activity',
    title: 'Radar do Futuro',
    text: 'Estime como uma revisão curta ou uma prática hoje pode mudar sua retenção até a prova.',
  },
]

const faq = [
  {
    id: 'o-que-e',
    question: 'O que é o Apex Student?',
    answer:
      'Um app de estudos para quem tem uma prova ou um objetivo pela frente. Você estuda em sessões guiadas, com tutor de IA e progresso por conceito.',
  },
  {
    id: 'preciso-pagar',
    question: 'Preciso pagar para usar?',
    answer:
      'Não. Há o plano Free e os planos Pro e Apex, com mais uso de IA, mais perguntas e mais objetivos. Os valores estão na página de planos.',
  },
  {
    id: 'sessao',
    question: 'Como funciona uma sessão de estudo?',
    answer:
      'Você escolhe um objetivo e a sessão indica a próxima atividade: aprender, praticar, revisar ou corrigir um erro. A cada tentativa, o domínio do conceito é atualizado.',
  },
  {
    id: 'resposta-pronta',
    question: 'A IA entrega a resposta pronta?',
    answer:
      'Não de cara. O tutor começa com uma pergunta e oferece até três pistas antes da resposta. Pedir pista não muda a sua nota.',
  },
  {
    id: 'radar',
    question: 'O que é o Radar do Futuro?',
    answer:
      'Uma simulação de quanto você tende a lembrar até a prova em cenários diferentes. É uma estimativa, não uma previsão de nota.',
  },
  {
    id: 'privacidade',
    question: 'Meu progresso fica visível para outras pessoas?',
    answer:
      'Seu histórico de estudo é só seu e fica isolado no banco. O perfil social pode ser público ou privado, e quem decide é você.',
  },
]
</script>

<template>
  <main id="conteudo-principal" tabindex="-1">
    <SectionRail :items="sections" />
    <section class="band band--ink hero">
      <div class="pub-container hero-grid">
        <div class="hero-copy hero-intro">
          <p class="pub-eyebrow"><b>Apex Student</b> · estudos com IA</p>
          <h1 class="pub-h1">Seu objetivo tem um caminho. <em>A gente estuda ele com você.</em></h1>
          <p class="pub-lead">
            Sessões guiadas que dizem o que estudar agora, um tutor que pergunta antes de responder
            e o seu progresso por conceito, tudo em um só lugar.
          </p>
          <div class="hero-actions">
            <RouterLink to="/comecar" class="primary-button">
              Começar grátis <i class="bi bi-arrow-up-right" />
            </RouterLink>
            <RouterLink to="/objetivos" class="secondary-button">
              Ver objetivos <i class="bi bi-arrow-down" />
            </RouterLink>
          </div>
          <ul class="hero-pills">
            <li v-for="pill in pills" :key="pill">{{ pill }}</li>
          </ul>
        </div>
        <HeroArt class="hero-stack" />
      </div>
    </section>

    <section id="objetivos" class="band band--paper" aria-labelledby="home-objetivos">
      <div class="pub-container stack">
        <SectionHeading v-reveal number="01" label="Objetivos">
          <span id="home-objetivos">Para o que você está <em>estudando?</em></span>
          <template #text>Os objetivos mais procurados. Escolha um e comece por ele.</template>
        </SectionHeading>
        <ObjectiveExplorer popular-only />
        <RouterLink to="/objetivos" class="more-link"
          >Ver todos os objetivos <i class="bi bi-arrow-up-right"
        /></RouterLink>
      </div>
    </section>

    <section id="como-funciona" class="band band--ink" aria-labelledby="home-como">
      <div class="pub-container pub-split">
        <div v-reveal>
          <SectionHeading number="02" label="Como funciona">
            <span id="home-como">Do objetivo ao <em>progresso.</em></span>
            <template #text
              >Uma jornada simples, pensada para você saber sempre o próximo passo.</template
            >
          </SectionHeading>
        </div>
        <ol class="pub-rows">
          <li
            v-for="(step, index) in steps"
            :key="step.title"
            v-reveal="index * 120"
            :class="['pub-row', `step-${index}`]"
          >
            <span class="pub-row-num">0{{ index + 1 }}</span>
            <div>
              <h3 class="pub-row-title">{{ step.title }}</h3>
              <p class="pub-row-text">{{ step.text }}</p>
            </div>
          </li>
        </ol>
      </div>
    </section>

    <section id="ferramentas" class="band band--paper" aria-labelledby="home-ferramentas">
      <div class="pub-container stack">
        <SectionHeading v-reveal number="03" label="Ferramentas">
          <span id="home-ferramentas">Tudo que você precisa para <em>estudar melhor.</em></span>
        </SectionHeading>
        <div class="features">
          <article
            v-for="(feature, index) in features"
            :key="feature.title"
            v-reveal="index * 100"
            class="pub-card feature"
          >
            <span
              :class="['feature-icon', `pub-tone-${featureTones[index % 4]}`]"
              aria-hidden="true"
              ><i :class="['bi', feature.icon]"
            /></span>
            <h3 class="pub-h3">{{ feature.title }}</h3>
            <p>{{ feature.text }}</p>
          </article>
        </div>
        <RouterLink to="/ferramentas" class="more-link"
          >Conhecer as ferramentas <i class="bi bi-arrow-up-right"
        /></RouterLink>
      </div>
    </section>

    <section id="seu-comeco" class="band band--sun tight" aria-labelledby="home-comeco">
      <div class="pub-container stack">
        <SectionHeading v-reveal number="04" label="Seu começo">
          <span id="home-comeco">Monte o seu <em>começo.</em></span>
          <template #text>Três escolhas e você chega ao cadastro com elas já marcadas.</template>
        </SectionHeading>
        <StartPlanner />
      </div>
    </section>

    <section id="perguntas" class="band band--paper" aria-labelledby="home-faq">
      <div class="pub-container pub-split">
        <div v-reveal>
          <SectionHeading number="05" label="Perguntas frequentes">
            <span id="home-faq">Antes de <em>começar.</em></span>
            <template #text>As dúvidas mais comuns de quem está chegando.</template>
          </SectionHeading>
        </div>
        <FaqAccordion v-reveal="120" :items="faq" />
      </div>
    </section>

    <CtaBand note tone="sun">Comece hoje. <em>É grátis.</em></CtaBand>
  </main>
</template>

<style scoped>
/* Entrada do hero em câmera lenta: cada linha sobe com um pequeno atraso. */
.hero-intro > * {
  animation: hero-rise 1.1s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.hero-intro > :nth-child(2) {
  animation-delay: 0.12s;
}
.hero-intro > :nth-child(3) {
  animation-delay: 0.26s;
}
.hero-intro > :nth-child(4) {
  animation-delay: 0.4s;
}
.hero-intro > :nth-child(5) {
  animation-delay: 0.54s;
}
.hero-stack {
  animation: hero-fade 1.6s cubic-bezier(0.22, 1, 0.36, 1) 0.3s both;
}

@keyframes hero-rise {
  from {
    opacity: 0;
    transform: translateY(34px);
  }
}
@keyframes hero-fade {
  from {
    opacity: 0;
    transform: translateY(24px) scale(0.97);
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero-intro > *,
  .hero-stack {
    animation: none;
  }
}

.hero {
  overflow: hidden;
  padding-block: clamp(24px, 3.6vw, 56px);
}

.hero::before {
  content: '';
  position: absolute;
  inset: -20% -10% auto auto;
  width: min(720px, 80vw);
  aspect-ratio: 1;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--accent-3) 38%, transparent),
    transparent
  );
  pointer-events: none;
}

.hero-grid {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: clamp(20px, 3.5vw, 56px);
  align-items: center;
}

.hero-copy {
  display: grid;
  gap: 24px;
  justify-items: start;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
}

.hero-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hero-pills li {
  padding: 8px 16px;
  border: 1px solid var(--band-line);
  border-radius: 999px;
  color: var(--band-text);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 700;
}

.hero-stack {
  justify-self: center;
}

.stack {
  display: grid;
  gap: clamp(18px, 2.4vw, 32px);
}

.narrow {
  max-width: 820px;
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

.step-0 .pub-row-num {
  border: 2px solid var(--pub-sun);
}

.step-1 .pub-row-num {
  border: 2px solid var(--pub-orange);
}

.step-2 .pub-row-num {
  border: 2px solid var(--pub-mint);
}

.step-3 .pub-row-num {
  border: 2px solid var(--pub-blue);
}

.pub-row:hover .pub-row-num {
  color: var(--pub-ink);
  background: var(--pub-sun);
  border-color: var(--pub-sun);
}

.feature p {
  margin: 0;
  color: var(--band-muted);
  font-size: calc(15px * var(--font-scale, 1));
  line-height: 1.6;
}

.features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: 16px;
}

.feature {
  display: grid;
  gap: 12px;
  align-content: start;
}

.feature-icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  font-size: calc(22px * var(--font-scale, 1));
}

@media (max-width: 900px) {
  .hero-grid {
    grid-template-columns: 1fr;
  }

  .hero-stack {
    max-width: 460px;
    justify-self: start;
  }
}

@media (max-width: 560px) {
  .hero-actions > * {
    flex: 1 1 100%;
  }
}
</style>
