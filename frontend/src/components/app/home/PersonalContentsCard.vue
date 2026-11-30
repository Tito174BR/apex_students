<script setup lang="ts">
// Home do objetivo "Conteúdo personalizado" (BR-PERSONAL-009): um cartão por conteúdo importado, com
// o progresso dele e o próximo passo, mais o atalho para adicionar outro dentro do limite do plano.
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import type { PersonalTopic } from '@/lib/api'
import { groupPersonalTopics, personalLearnPath } from '@/lib/personalTopics'

const props = defineProps<{
  topics: PersonalTopic[]
  contents: { importId: string; name: string }[]
  /** Quantos conteúdos o plano permite; `null` = sem limite. */
  limit: number | null
}>()

const cards = computed(() =>
  groupPersonalTopics(props.topics, props.contents).map((group) => {
    const studied = group.items.filter((t) => t.sessions > 0).length
    // Próximo passo: revisão vencida primeiro, depois o que ainda não foi estudado.
    const next =
      group.items.find((t) => t.reviewDue) ??
      group.items.find((t) => t.sessions === 0) ??
      group.items[0]!
    return {
      ...group,
      studied,
      percent: Math.round((studied / group.items.length) * 100),
      next,
      action: next.reviewDue ? 'Revisar' : next.sessions ? 'Continuar' : 'Estudar',
    }
  }),
)
const full = computed(() => props.limit !== null && props.contents.length >= props.limit)
</script>

<template>
  <section class="mb-8" aria-labelledby="personal-contents-title" data-testid="personal-contents">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="personal-contents-title" class="text-lg font-extrabold text-text">Seus conteúdos</h2>
      <p v-if="limit !== null" class="text-xs text-muted">
        {{ contents.length }} de {{ limit }} no seu plano
      </p>
    </div>
    <ul class="mt-3 grid gap-3 sm:grid-cols-2">
      <li
        v-for="card in cards"
        :key="card.key"
        class="flex flex-col rounded-[18px] border border-border bg-surface p-4"
        data-testid="personal-content-card"
      >
        <p class="truncate text-sm font-extrabold text-text">{{ card.name }}</p>
        <p class="mt-0.5 text-xs text-muted">
          {{ card.items.length }} {{ card.items.length === 1 ? 'assunto' : 'assuntos' }} ·
          {{ card.studied }} {{ card.studied === 1 ? 'estudado' : 'estudados' }}
        </p>
        <div
          class="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          :aria-label="`Progresso de ${card.name}`"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="card.percent"
        >
          <div class="h-full rounded-full bg-accent" :style="{ width: `${card.percent}%` }" />
        </div>
        <p class="mt-2 truncate text-xs text-muted">Próximo: {{ card.next.title }}</p>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <RouterLink
            :to="personalLearnPath(card.next)"
            class="rounded-xl bg-accent px-3 py-1.5 text-sm font-bold text-on-accent no-underline transition hover:brightness-110"
            data-testid="personal-content-study"
          >
            {{ card.action }}
          </RouterLink>
          <RouterLink to="/trilha" class="text-xs font-bold text-accent hover:underline">
            Ver na trilha
          </RouterLink>
        </div>
      </li>

      <li
        class="flex flex-col justify-center rounded-[18px] border border-dashed border-border p-4"
        data-testid="personal-content-add"
      >
        <template v-if="!full">
          <p class="text-sm font-extrabold text-text">Adicionar outro conteúdo</p>
          <p class="mt-0.5 text-xs text-muted">Suba um documento no Agent e leve para a trilha.</p>
          <RouterLink to="/agent" class="secondary-button compact mt-3 self-start">
            <i class="bi bi-file-earmark-arrow-up" aria-hidden="true" /> Subir no Agent
          </RouterLink>
        </template>
        <template v-else>
          <p class="text-sm font-extrabold text-text">Limite do plano atingido</p>
          <p class="mt-0.5 text-xs text-muted">
            Seu plano permite {{ limit }} {{ limit === 1 ? 'conteúdo' : 'conteúdos' }}. Apague um ou
            conheça os planos.
          </p>
          <RouterLink to="/planos" class="secondary-button compact mt-3 self-start">
            Ver planos
          </RouterLink>
        </template>
      </li>
    </ul>
  </section>
</template>
