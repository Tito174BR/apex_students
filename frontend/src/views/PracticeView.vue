<script setup lang="ts">
// Praticar: formatos de autoteste com o material do próprio aluno (caderno de
// erros e esqueletos de teoria). Individual por enquanto — o modo "desafiar
// amigos" (sala por link) depende da rede social e do backend
// (BACKEND_PENDENCIAS §9). Nada daqui mexe no progresso.
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import UpgradeNudge from '@/components/app/billing/UpgradeNudge.vue'
import ErrorFlashcards from '@/components/app/learning/ErrorFlashcards.vue'
import MemoryGame from '@/components/app/practice/MemoryGame.vue'
import PracticeQuiz from '@/components/app/practice/PracticeQuiz.vue'
import { useLearningStore } from '@/stores/learning'
import { buildPracticePairs, MIN_MEMORY_PAIRS, MIN_QUIZ_PAIRS } from '@/lib/practiceDeck'

type Mode = 'quiz' | 'memoria'

const learning = useLearningStore()
const route = useRoute()
// A trilha leva direto a um jogo (`?jogo=quiz|memoria`); sem pares suficientes, a tela mostra o que falta.
const requested = route.query.jogo
const mode = ref<Mode | null>(null)
const flashcardsOpen = ref(false)

const pairs = computed(() =>
  buildPracticePairs(learning.errorLog, Object.values(learning.sessions)),
)
if (
  (requested === 'quiz' && pairs.value.length >= MIN_QUIZ_PAIRS) ||
  (requested === 'memoria' && pairs.value.length >= MIN_MEMORY_PAIRS)
)
  mode.value = requested
const flashcardCount = computed(
  () => learning.errorLog.filter((e) => e.rule.trim() || e.why.trim()).length,
)

function topicName(topicId: string): string {
  return learning.topics[topicId]?.topic ?? 'Assunto'
}

const modes = computed(() => [
  {
    id: 'quiz' as const,
    title: 'Quiz',
    icon: 'bi-ui-radios',
    text: 'Escolha a regra certa entre quatro. Correção na hora, com o porquê.',
    min: MIN_QUIZ_PAIRS,
  },
  {
    id: 'memoria' as const,
    title: 'Jogo da memória',
    icon: 'bi-grid-3x3-gap',
    text: 'Vire as cartas e junte cada questão com a sua regra.',
    min: MIN_MEMORY_PAIRS,
  },
])

const card = 'rounded-[18px] border border-border bg-surface p-5 sm:p-6'
</script>

<template>
  <div class="flex flex-col gap-6">
    <header>
      <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Praticar</h1>
      <p class="mt-1 text-sm text-muted">
        Treine com o que você mesmo registrou: caderno de erros e teoria das sessões. É autoteste —
        não muda seu progresso.
      </p>
    </header>

    <UpgradeNudge reason="hearts" />

    <!-- Jogo em andamento -->
    <section v-if="mode" :class="card" :aria-label="mode === 'quiz' ? 'Quiz' : 'Jogo da memória'">
      <PracticeQuiz
        v-if="mode === 'quiz'"
        :pairs="pairs"
        :topic-name="topicName"
        @exit="mode = null"
      />
      <MemoryGame v-else :pairs="pairs" @exit="mode = null" />
    </section>

    <template v-else>
      <p
        v-if="pairs.length < MIN_QUIZ_PAIRS"
        class="flex items-start gap-3 rounded-[18px] border border-dashed border-accent/40 bg-accent/6 px-5 py-4 text-sm text-text"
      >
        <i class="bi bi-journal-plus mt-0.5 text-accent" aria-hidden="true" />
        <span>
          Você tem <strong>{{ pairs.length }}</strong>
          {{ pairs.length === 1 ? 'par' : 'pares' }} pra praticar; os jogos abrem com
          {{ MIN_QUIZ_PAIRS }}. Cada erro com a <strong>regra certa</strong> anotada no caderno — ou
          cada teoria com conceito e exemplo — vira um par.
          <RouterLink to="/trilha" class="font-bold text-accent no-underline">
            Estudar um assunto →
          </RouterLink>
        </span>
      </p>

      <ul class="grid gap-4 md:grid-cols-3">
        <li v-for="item in modes" :key="item.id" :class="[card, 'flex flex-col']">
          <span
            class="grid h-11 w-11 place-items-center rounded-xl bg-grow/15 text-xl text-grow"
            aria-hidden="true"
          >
            <i :class="['bi', item.icon]" />
          </span>
          <h2 class="mt-3 text-base font-extrabold text-text">{{ item.title }}</h2>
          <p class="mt-1 flex-1 text-sm text-muted">{{ item.text }}</p>
          <button
            type="button"
            class="primary-button compact mt-4 self-start"
            :disabled="pairs.length < item.min"
            @click="mode = item.id"
          >
            <i class="bi bi-play-fill" aria-hidden="true" /> Jogar
          </button>
        </li>

        <li :class="[card, 'flex flex-col']">
          <span
            class="grid h-11 w-11 place-items-center rounded-xl bg-pop/20 text-xl text-pop-2"
            aria-hidden="true"
          >
            <i class="bi bi-card-text" />
          </span>
          <h2 class="mt-3 text-base font-extrabold text-text">Cartões</h2>
          <p class="mt-1 flex-1 text-sm text-muted">
            Tente lembrar a regra antes de virar o cartão.
            {{ flashcardCount }} {{ flashcardCount === 1 ? 'cartão' : 'cartões' }}.
          </p>
          <button
            type="button"
            class="primary-button compact mt-4 self-start"
            :disabled="!flashcardCount"
            @click="flashcardsOpen = true"
          >
            <i class="bi bi-play-fill" aria-hidden="true" /> Revisar
          </button>
        </li>
      </ul>

      <!-- Em breve: multiplayer e questões estruturadas -->
      <div class="grid gap-4 md:grid-cols-2">
        <div :class="[card, 'border-dashed opacity-80']" aria-disabled="true">
          <p class="flex items-center gap-2 text-sm font-extrabold text-text">
            <i class="bi bi-people text-accent" aria-hidden="true" /> Desafiar amigos
            <em
              class="ml-auto text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase not-italic"
              >em breve</em
            >
          </p>
          <p class="mt-1 text-sm text-muted">
            Jogar o mesmo quiz com amigos e grupos de estudo, por link compartilhado. Chega junto
            com a rede social.
          </p>
        </div>
        <div :class="[card, 'border-dashed opacity-80']" aria-disabled="true">
          <p class="flex items-center gap-2 text-sm font-extrabold text-text">
            <i class="bi bi-collection text-accent" aria-hidden="true" /> Quiz por assunto
            <em
              class="ml-auto text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase not-italic"
              >em breve</em
            >
          </p>
          <p class="mt-1 text-sm text-muted">
            Questões com gabarito comentado do banco de questões, pra qualquer assunto da sua trilha
            — mesmo os que você ainda não errou.
          </p>
        </div>
      </div>
    </template>

    <ErrorFlashcards v-model:open="flashcardsOpen" />
  </div>
</template>
