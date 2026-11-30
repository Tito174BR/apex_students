<script setup lang="ts">
// "Seu plano" na home: o que fazer agora e como o objetivo anda (trilha e ritmo do servidor,
// BR-STUDY-019). O tempo da semana fica no card de cima; aqui não se repete.
import { RouterLink } from 'vue-router'

export interface PlanProgress {
  studied: number
  total: number
  mastered: number
  dueReviews: number
  pace: { weeksLeft: number; onTrack: boolean | null } | null
}

defineProps<{
  goalLabel: string
  loading: boolean
  progress: PlanProgress | null
  next: { title: string; detail: string; to: string } | null
  deadlineLabel: string
}>()

function weeks(n: number): string {
  return n === 1 ? '1 semana' : `${n} semanas`
}
</script>

<template>
  <section
    class="rounded-2xl border border-border bg-surface p-5 shadow-sm"
    aria-labelledby="plan-progress-title"
  >
    <h2
      id="plan-progress-title"
      class="flex items-center gap-2 text-[length:calc(15px*var(--font-scale,1))] font-extrabold text-text"
    >
      <i class="bi bi-map text-accent" aria-hidden="true" /> Seu plano
    </h2>
    <p
      class="mt-0.5 truncate text-[length:calc(11px*var(--font-scale,1))] font-semibold text-muted"
    >
      {{ goalLabel }}
    </p>

    <div v-if="loading" class="mt-4 space-y-3" aria-hidden="true">
      <div class="h-14 animate-pulse rounded-xl bg-surface-2" />
      <div class="h-4 w-3/4 animate-pulse rounded bg-surface-2" />
      <div class="h-4 w-2/3 animate-pulse rounded bg-surface-2" />
    </div>

    <template v-else>
      <RouterLink
        v-if="next"
        :to="next.to"
        class="mt-4 flex items-center gap-3 rounded-xl border border-accent/40 bg-accent/8 p-3 transition hover:border-accent"
        data-testid="plan-next"
      >
        <span
          class="grid h-9 w-9 flex-none place-items-center rounded-full bg-accent text-on-accent"
        >
          <i class="bi bi-play-fill" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1">
          <span
            class="block text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
            >Próximo passo</span
          >
          <span
            class="block truncate text-[length:calc(13px*var(--font-scale,1))] font-bold text-text"
            >{{ next.title }}</span
          >
          <span class="block truncate text-[length:calc(11px*var(--font-scale,1))] text-muted">{{
            next.detail
          }}</span>
        </span>
      </RouterLink>

      <ul
        v-if="progress"
        class="mt-4 space-y-2.5 text-[length:calc(13px*var(--font-scale,1))] text-text"
      >
        <li class="flex items-center gap-2.5" data-testid="plan-reviews">
          <i class="bi bi-arrow-repeat w-4 text-accent" aria-hidden="true" />
          <span v-if="progress.dueReviews">
            <strong>{{ progress.dueReviews }}</strong>
            {{ progress.dueReviews === 1 ? 'revisão para hoje' : 'revisões para hoje' }}
          </span>
          <span v-else class="text-muted">Nenhuma revisão vencida</span>
        </li>
        <li class="flex items-center gap-2.5">
          <i class="bi bi-journal-check w-4 text-accent" aria-hidden="true" />
          <span>
            <strong>{{ progress.studied }}</strong> de {{ progress.total }}
            {{ progress.total === 1 ? 'assunto estudado' : 'assuntos estudados' }}
          </span>
        </li>
        <li class="flex items-center gap-2.5">
          <i class="bi bi-trophy w-4 text-accent" aria-hidden="true" />
          <span>
            <strong>{{ progress.mastered }}</strong>
            {{ progress.mastered === 1 ? 'dominado' : 'dominados' }}
          </span>
        </li>
        <li class="flex items-start gap-2.5" data-testid="plan-pace">
          <i class="bi bi-speedometer2 mt-0.5 w-4 text-accent" aria-hidden="true" />
          <span v-if="!progress.pace" class="text-muted">
            O ritmo aparece depois da primeira sessão
          </span>
          <span v-else-if="progress.pace.weeksLeft === 0">Todos os assuntos estudados</span>
          <span v-else>
            No ritmo atual, faltam ~{{ weeks(progress.pace.weeksLeft) }}
            <span
              v-if="progress.pace.onTrack !== null"
              class="mt-0.5 block text-[length:calc(11px*var(--font-scale,1))] font-bold"
              :class="progress.pace.onTrack ? 'text-grow' : 'text-pop'"
            >
              {{ progress.pace.onTrack ? 'Dentro do prazo' : 'Acima do prazo' }}
              ({{ deadlineLabel.toLowerCase() }})
            </span>
          </span>
        </li>
      </ul>
    </template>

    <RouterLink
      to="/trilha"
      class="mt-4 flex items-center justify-end gap-1 text-xs font-extrabold text-accent transition hover:gap-1.5"
    >
      Ver trilha completa <i class="bi bi-arrow-right" aria-hidden="true" />
    </RouterLink>
  </section>
</template>
