<script setup lang="ts">
// Página que explica o ranking (elo estilo LoL). A escada e as regras de
// pontos vêm do backend (core/social/rank.ts → GET /social/rank/ladder);
// aqui é só apresentação.
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import RankBadge from '@/components/app/social/RankBadge.vue'
import RankEmblem from '@/components/app/social/RankEmblem.vue'
import { useMyRank } from '@/composables/useMyRank'
import { api } from '@/lib/api'
import { RANK_TIERS } from '@/lib/rankTiers'
import type { RankLadder, RankTier } from '@/types/api'

const { rank, load: loadRank } = useMyRank()
const ladder = ref<RankLadder | null>(null)
const failed = ref(false)

async function load(): Promise<void> {
  failed.value = false
  void loadRank()
  try {
    ladder.value = await api.getRankLadder()
  } catch {
    failed.value = true
  }
}
onMounted(load)

// Agrupa os degraus por elo (Ferro IV–I, …, Mestre…), do topo pra base.
const tiers = computed(() => {
  if (!ladder.value) return []
  const groups = new Map<RankTier, RankLadder['steps']>()
  for (const step of ladder.value.steps) {
    groups.set(step.tier, [...(groups.get(step.tier) ?? []), step])
  }
  return [...groups].map(([tier, steps]) => ({ tier, steps })).reverse()
})

const card = 'rounded-[18px] border border-border bg-surface'
</script>

<template>
  <div class="mx-auto flex max-w-4xl flex-col gap-6">
    <header>
      <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Ranking</h1>
      <p class="mt-1 max-w-2xl text-sm text-muted">
        Seu elo mostra o quanto você já domina do que estuda — no estilo do League of Legends, de
        Ferro a Desafiante. Ele é seu: não existe tabela de posições comparando pessoas.
      </p>
    </header>

    <!-- Seu elo -->
    <section :class="[card, 'p-5 sm:p-6']" aria-labelledby="my-rank-title">
      <h2 id="my-rank-title" class="text-base font-extrabold text-text">Seu elo agora</h2>
      <RankBadge v-if="rank" :rank="rank" size="card" :link="false" class="mt-4" />
      <p v-else class="mt-3 text-sm text-muted">Não conseguimos calcular seu elo agora.</p>
    </section>

    <!-- Como funciona -->
    <section class="grid gap-4 md:grid-cols-3" aria-label="Como os pontos funcionam">
      <div :class="[card, 'p-5']">
        <p class="flex items-center gap-2 text-sm font-extrabold text-text">
          <i class="bi bi-arrow-up-circle text-accent" aria-hidden="true" /> Sobe com
        </p>
        <ul class="mt-3 space-y-2 text-sm text-muted">
          <li>
            <strong class="text-text">Domínio dos assuntos.</strong> Cada assunto dominado por
            completo vale
            <strong class="text-text">{{ ladder?.pointsPerMastery ?? 100 }} pontos</strong>; quem
            está no meio do caminho ganha proporcional.
          </li>
          <li>O domínio cresce com sessões bem feitas, acertos sem chute e revisões em dia.</li>
        </ul>
      </div>
      <div :class="[card, 'p-5']">
        <p class="flex items-center gap-2 text-sm font-extrabold text-text">
          <i class="bi bi-arrow-down-circle text-accent" aria-hidden="true" /> Cai um pouco com
        </p>
        <ul class="mt-3 space-y-2 text-sm text-muted">
          <li>
            <strong class="text-text">Revisão atrasada.</strong> Cada assunto com revisão vencida
            tira {{ ladder?.overduePenalty ?? 15 }} pontos (no máximo
            {{ ladder?.maxOverduePenalty ?? 300 }}). Revisou, os pontos voltam.
          </li>
          <li>Os pontos nunca ficam negativos.</li>
        </ul>
      </div>
      <div :class="[card, 'p-5']">
        <p class="flex items-center gap-2 text-sm font-extrabold text-text">
          <i class="bi bi-slash-circle text-accent" aria-hidden="true" /> Não conta
        </p>
        <ul class="mt-3 space-y-2 text-sm text-muted">
          <li>Horas de estudo, número de sessões ou de exercícios.</li>
          <li>Seguidores, publicações e "útil" na comunidade.</li>
          <li>Sequência de dias (essa aparece nas conquistas).</li>
        </ul>
      </div>
    </section>

    <!-- Elos -->
    <section :class="[card, 'p-5 sm:p-6']" aria-labelledby="tiers-title">
      <h2 id="tiers-title" class="text-base font-extrabold text-text">Os elos</h2>
      <p class="mt-1 text-sm text-muted">
        Sete elos com divisões IV → I (a I é a mais alta) e três elos de topo, sem divisão.
      </p>

      <div v-if="!ladder && !failed" class="mt-4 space-y-2" aria-busy="true">
        <div v-for="n in 5" :key="n" class="h-16 animate-pulse rounded-xl bg-surface-2" />
      </div>
      <p v-else-if="failed" class="mt-4 text-sm text-muted">
        Não conseguimos carregar os elos.
        <button
          type="button"
          class="cursor-pointer font-bold text-accent hover:underline"
          @click="load"
        >
          Tentar de novo
        </button>
      </p>

      <ol v-else class="mt-5 space-y-2">
        <li
          v-for="group in tiers"
          :key="group.tier"
          class="flex flex-wrap items-center gap-4 rounded-xl border px-4 py-3"
          :class="rank?.tier === group.tier ? 'border-pop bg-pop/10' : 'border-border'"
        >
          <RankEmblem :tier="group.tier" />
          <div class="min-w-[120px] flex-1">
            <p class="text-sm font-extrabold text-text">
              {{ RANK_TIERS[group.tier].name }}
              <span
                v-if="rank?.tier === group.tier"
                class="ml-1 rounded bg-pop px-1.5 py-px text-[length:calc(10px*var(--font-scale,1))] font-bold text-on-pop"
                >você</span
              >
            </p>
            <p class="text-xs text-muted tabular-nums">
              a partir de {{ group.steps[0]!.floor }} pontos
            </p>
          </div>
          <ul v-if="group.steps[0]!.division" class="flex flex-wrap gap-1.5">
            <li
              v-for="step in group.steps"
              :key="step.label"
              class="rounded-lg border px-2 py-1 text-center text-[length:calc(11px*var(--font-scale,1))] leading-tight"
              :class="
                rank?.label === step.label
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-border text-muted'
              "
            >
              <span class="block font-extrabold">{{ step.division }}</span>
              <span class="tabular-nums">{{ step.floor }}</span>
            </li>
          </ul>
        </li>
      </ol>
    </section>

    <!-- Por quê -->
    <section :class="[card, 'p-5 sm:p-6']" aria-labelledby="why-title">
      <h2 id="why-title" class="text-base font-extrabold text-text">Por que é assim</h2>
      <ul class="mt-3 space-y-2 text-sm text-muted">
        <li class="flex gap-2">
          <i class="bi bi-lightbulb mt-0.5 text-accent" aria-hidden="true" />
          Aqui a ideia é aprender, não acumular. Ficar horas na frente da tela não sobe o elo;
          entender o assunto e lembrar dele depois, sim.
        </li>
        <li class="flex gap-2">
          <i class="bi bi-arrow-repeat mt-0.5 text-accent" aria-hidden="true" />
          A revisão espaçada é o que faz o conteúdo ficar. Por isso atrasar uma revisão pesa um
          pouco.
        </li>
        <li class="flex gap-2">
          <i class="bi bi-people mt-0.5 text-accent" aria-hidden="true" />
          Cada pessoa tem seu ritmo e seu objetivo. Por isso não há ranking entre pessoas — o elo
          aparece no perfil só como o seu progresso.
        </li>
      </ul>
      <RouterLink to="/trilha" class="primary-button compact mt-5">
        Subir de elo: estudar a trilha
      </RouterLink>
    </section>
  </div>
</template>
