<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const resourcesVisible = ref(false)
const featuresSection = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null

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
    text: 'O histórico que personaliza a IA é seu — visível, exportável e sob seu controle.',
  },
]

onMounted(() => {
  if (!featuresSection.value) return
  observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return
      resourcesVisible.value = true
      observer?.disconnect()
    },
    { threshold: 0.18 },
  )
  observer.observe(featuresSection.value)
})

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <main id="conteudo-principal" tabindex="-1">
    <section class="hero-section">
      <div class="technical-grid" aria-hidden="true" />
      <div class="hero-copy">
        <h1>Estude com clareza. <span>Evolua com uma IA que te conhece.</span></h1>
        <p>
          O Apex Student organiza suas dúvidas, seu plano de estudos e seu progresso em um só lugar — e aprende com
          você a cada sessão para responder cada vez melhor.
        </p>
        <div class="hero-actions">
          <button class="primary-button" type="button" @click="auth.openRegister()">
            Começar agora <i class="bi bi-arrow-right" />
          </button>
          <RouterLink to="/ferramentas" class="secondary-button"> Conhecer as ferramentas <i class="bi bi-arrow-right" /> </RouterLink>
        </div>
      </div>

      <div class="product-stage">
        <figure class="product-shot">
          <div class="product-shot-bar" aria-hidden="true">
            <span /><span /><span />
            <strong>apexstudent.app</strong>
          </div>
          <div class="product-shot-placeholder">
            <span class="placeholder-icon"><i class="bi bi-mortarboard" /></span>
            <strong>Seu painel de estudos</strong>
            <p>Prévia do produto em construção.</p>
          </div>
        </figure>
      </div>
    </section>

    <section ref="featuresSection" :class="['features-section', { visible: resourcesVisible }]">
      <div class="resources-intro">
        <h2>Tudo que você precisa para estudar melhor<span>.</span></h2>
        <p>Quatro peças trabalhando juntas para transformar dúvidas em progresso real.</p>
      </div>
      <div class="feature-rail">
        <article v-for="(feature, index) in features" :key="feature.title" :style="{ '--feature-delay': `${index * 85}ms` }">
          <span class="feature-icon" aria-hidden="true"><i :class="['bi', feature.icon]" /></span>
          <div class="feature-copy">
            <h3>{{ feature.title }}</h3>
            <p>{{ feature.text }}</p>
          </div>
          <i class="bi bi-arrow-right feature-arrow" aria-hidden="true" />
        </article>
      </div>
    </section>

    <section class="about-strip">
      <div>
        <p>Quem somos</p>
        <h2>Tecnologia para estudar com menos ansiedade.</h2>
        <span>O Apex Student nasceu para dar a cada estudante um apoio inteligente e paciente, disponível sempre que for preciso.</span>
        <RouterLink to="/quem-somos" class="secondary-button">Conheça nossa história <i class="bi bi-arrow-right" /></RouterLink>
      </div>
      <div class="brand-geometry" aria-hidden="true"><span /><span /><span /></div>
    </section>

    <section class="donate-strip">
      <i class="bi bi-heart" aria-hidden="true" />
      <h2>Ajude o Apex Student a continuar <span>evoluindo.</span></h2>
      <p>Seu apoio mantém o projeto independente e financia novas ferramentas para mais estudantes.</p>
      <RouterLink to="/apoie" class="primary-button">Apoiar o projeto <i class="bi bi-arrow-right" /></RouterLink>
    </section>
  </main>
</template>

<style scoped>
main {
  display: block;
}

.hero-section {
  position: relative;
  min-height: 940px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 0.72fr);
  grid-template-rows: auto auto;
  align-items: end;
  column-gap: clamp(40px, 8vw, 130px);
  padding: clamp(72px, 8vw, 118px) clamp(24px, 5vw, 76px) 0;
  isolation: isolate;
}

.technical-grid {
  position: absolute;
  inset: 30% 0 7%;
  z-index: -1;
  background-image:
    linear-gradient(var(--grid) 1px, transparent 1px),
    linear-gradient(90deg, var(--grid) 1px, transparent 1px);
  background-size: 64px 64px;
  mask-image: linear-gradient(to bottom, transparent, black 42%, transparent);
}

.hero-copy {
  grid-column: 1/2;
  align-self: center;
  max-width: 810px;
  padding-bottom: 68px;
}

.hero-copy h1 {
  font-size: clamp(48px, 6.1vw, 84px);
  line-height: 0.98;
  letter-spacing: -0.06em;
  font-weight: 850;
  text-wrap: balance;
}

.hero-copy h1 span {
  display: block;
  color: var(--accent);
}

.hero-copy p {
  max-width: 610px;
  margin-top: 30px;
  color: var(--muted);
  font-size: clamp(17px, 1.45vw, 21px);
  line-height: 1.6;
}

.hero-actions {
  display: flex;
  gap: 14px;
  margin-top: 38px;
  flex-wrap: wrap;
}

.product-stage {
  grid-column: 1/-1;
}

.product-shot {
  position: relative;
  width: min(1110px, 88vw);
  aspect-ratio: 16/10;
  margin: 0 0 -220px auto;
  border: 1px solid color-mix(in srgb, var(--accent-2) 32%, var(--border));
  border-radius: 18px 18px 0 0;
  background: var(--surface);
  box-shadow:
    0 35px 90px rgba(0, 0, 0, 0.2),
    0 0 0 1px color-mix(in srgb, var(--accent) 6%, transparent);
  overflow: hidden;
}

.product-shot-bar {
  position: relative;
  height: 46px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 16px;
  border-bottom: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface-2) 55%, var(--surface));
}

.product-shot-bar > span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--border);
}

.product-shot-bar > span:first-child {
  background: color-mix(in srgb, var(--accent) 65%, var(--border));
}

.product-shot-bar strong {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  color: var(--muted);
  font-size: 11px;
  font-weight: 650;
}

.product-shot-placeholder {
  height: calc(100% - 46px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  background: linear-gradient(135deg, color-mix(in srgb, var(--surface-2) 58%, var(--surface)), var(--surface));
  text-align: center;
}

.placeholder-icon {
  display: grid;
  place-items: center;
  width: 76px;
  height: 76px;
  margin-bottom: 25px;
  border: 1px solid var(--border);
  border-radius: 18px;
  color: var(--accent-2);
  font-size: 28px;
  background: var(--surface);
}

.product-shot-placeholder strong {
  font-size: clamp(19px, 2vw, 28px);
  letter-spacing: -0.025em;
}

.product-shot-placeholder p {
  margin-top: 10px;
  color: var(--muted);
  font-size: 14px;
}

.features-section {
  position: relative;
  display: grid;
  grid-template-columns: minmax(320px, 0.78fr) minmax(520px, 1.22fr);
  margin: 220px clamp(24px, 3vw, 44px) 0;
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 38%, var(--bg));
  overflow: hidden;
}

.features-section::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  width: 42%;
  height: 1px;
  background: var(--accent);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 0.75s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.features-section.visible::before {
  transform: scaleX(1);
}

.resources-intro {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 500px;
  padding: 82px clamp(34px, 5vw, 78px);
  border-right: 1px solid var(--border);
  opacity: 0;
  transform: translateY(22px);
  transition:
    opacity 0.6s,
    transform 0.6s;
}

.features-section.visible .resources-intro {
  opacity: 1;
  transform: none;
}

.resources-intro h2 {
  max-width: 560px;
  font-size: clamp(38px, 4.6vw, 58px);
  line-height: 1.05;
  letter-spacing: -0.05em;
  text-wrap: balance;
}

.resources-intro h2 span {
  color: var(--accent);
}

.resources-intro p {
  max-width: 470px;
  margin-top: 30px;
  color: var(--muted);
  font-size: clamp(16px, 1.3vw, 19px);
  line-height: 1.7;
}

.feature-rail {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 46px 0;
}

.feature-rail article {
  --feature-delay: 0ms;
  position: relative;
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) 32px;
  align-items: center;
  gap: 26px;
  min-height: 142px;
  padding: 27px clamp(30px, 4vw, 62px);
  border-bottom: 1px solid var(--border);
  opacity: 0;
  transform: translateX(22px);
  transition:
    opacity 0.52s var(--feature-delay),
    transform 0.52s var(--feature-delay),
    background-color 0.22s;
}

.features-section.visible .feature-rail article {
  opacity: 1;
  transform: none;
}

.feature-rail article:last-child {
  border-bottom: 0;
}

.feature-rail article:hover {
  background: color-mix(in srgb, var(--accent-2) 5%, transparent);
}

.feature-icon {
  position: relative;
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  color: var(--accent);
  font-size: 31px;
  transition:
    color 0.22s,
    transform 0.22s;
}

.feature-icon::before {
  content: '';
  position: absolute;
  width: 72px;
  height: 72px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--border));
  border-radius: 18px;
  transition:
    transform 0.22s,
    border-color 0.22s;
}

.feature-rail article:hover .feature-icon {
  color: var(--accent-2);
  transform: translateY(-2px);
}

.feature-rail article:hover .feature-icon::before {
  border-color: var(--accent-2);
  transform: rotate(3deg);
}

.feature-copy h3 {
  font-size: clamp(19px, 1.8vw, 24px);
  line-height: 1.2;
  letter-spacing: -0.025em;
}

.feature-copy p {
  max-width: 540px;
  margin-top: 9px;
  color: var(--muted);
  font-size: 15px;
  line-height: 1.55;
}

.feature-arrow {
  color: var(--accent);
  font-size: 21px;
  opacity: 0.55;
  transition:
    opacity 0.22s,
    transform 0.22s;
}

.feature-rail article:hover .feature-arrow {
  opacity: 1;
  transform: translateX(5px);
}

.about-strip {
  display: grid;
  grid-template-columns: 0.8fr 1.2fr;
  align-items: center;
  min-height: 420px;
  margin: 4px clamp(24px, 3vw, 44px);
  padding: 65px clamp(30px, 5vw, 72px);
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--surface);
}

.about-strip > div > p {
  text-transform: uppercase;
  letter-spacing: 0.18em;
  color: var(--accent);
  font-size: 12px;
  font-weight: 800;
}

.about-strip h2 {
  margin-top: 18px;
  font-size: clamp(32px, 4vw, 50px);
  line-height: 1.05;
  letter-spacing: -0.05em;
}

.about-strip > div > span {
  display: block;
  margin-top: 24px;
  color: var(--muted);
  line-height: 1.65;
  max-width: 440px;
}

.about-strip .secondary-button {
  margin-top: 30px;
}

.brand-geometry {
  position: relative;
  height: 280px;
}

.brand-geometry span {
  position: absolute;
  border: 1px solid var(--accent);
}

.brand-geometry span:first-child {
  width: 220px;
  height: 220px;
  border-radius: 50%;
  left: 2%;
  top: 30px;
}

.brand-geometry span:nth-child(2) {
  width: 250px;
  height: 220px;
  right: 5%;
  top: 35px;
  border-radius: 50%;
}

.brand-geometry span:nth-child(3) {
  width: 220px;
  height: 220px;
  left: 36%;
  top: 30px;
  transform: rotate(45deg);
  background: linear-gradient(135deg, transparent 48%, color-mix(in srgb, var(--accent) 35%, transparent));
}

.donate-strip {
  display: grid;
  grid-template-columns: 80px 1.2fr 1fr auto;
  align-items: center;
  gap: 32px;
  margin: 24px clamp(24px, 3vw, 44px) 40px;
  padding: 34px 50px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: linear-gradient(90deg, var(--surface), color-mix(in srgb, var(--accent) 10%, var(--surface)));
}

.donate-strip > i {
  display: grid;
  place-items: center;
  width: 70px;
  height: 70px;
  border: 1px solid var(--accent);
  border-radius: 50%;
  color: var(--accent);
  font-size: 28px;
}

.donate-strip h2 {
  font-size: 26px;
  line-height: 1.1;
}

.donate-strip h2 span {
  color: var(--accent);
}

.donate-strip p {
  color: var(--muted);
  line-height: 1.55;
}

@media (max-width: 1100px) {
  .hero-section {
    min-height: auto;
    grid-template-columns: 1fr;
    padding-top: 74px;
  }

  .product-shot {
    width: 96%;
    margin-bottom: -160px;
  }

  .features-section {
    grid-template-columns: 1fr;
    margin-top: 160px;
  }

  .resources-intro {
    min-height: auto;
    padding-top: 74px;
    padding-bottom: 66px;
    border-right: 0;
    border-bottom: 1px solid var(--border);
  }

  .donate-strip {
    grid-template-columns: 70px 1fr auto;
  }

  .donate-strip p {
    display: none;
  }
}

@media (max-width: 720px) {
  .hero-section {
    min-height: auto;
    display: block;
    padding: 62px 20px 0;
  }

  .hero-copy {
    padding: 0;
  }

  .hero-copy h1 {
    font-size: clamp(38px, 13vw, 52px);
  }

  .hero-actions {
    flex-direction: column;
    margin-top: 30px;
  }

  .hero-actions > * {
    width: 100%;
  }

  .product-shot {
    width: calc(100% + 8px);
    aspect-ratio: 4/3;
    margin: 62px -8px -88px 0;
  }

  .features-section {
    margin-top: 88px;
    margin-left: 12px;
    margin-right: 12px;
  }

  .about-strip,
  .donate-strip {
    margin-left: 12px;
    margin-right: 12px;
  }

  .about-strip {
    grid-template-columns: 1fr;
    padding: 48px 28px;
  }

  .brand-geometry {
    height: 200px;
    margin-top: 30px;
    transform: scale(0.7);
  }

  .donate-strip {
    grid-template-columns: 1fr;
    padding: 34px 28px;
  }

  .donate-strip > i {
    display: none;
  }
}
</style>
