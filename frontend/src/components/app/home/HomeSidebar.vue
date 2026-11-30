<script setup lang="ts">
// Sidebar fixa do painel, no molde da home do GitHub: conta no topo, troca de
// objetivo (ambiente) no meio e os assuntos mais acessados embaixo. Só existe
// em telas largas; no celular o menu continua no drawer (NavDrawer.vue).
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useOnboardingStore, goalIcon } from '@/stores/onboarding'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { useLearningStore, type KnownTopic } from '@/stores/learning'
import { getInitials } from '@/lib/avatar'
import { getSubjectVisual } from '@/lib/subjectVisuals'
import { forgetRecentTopic } from '@/composables/useForgetTopic'

const COLLAPSED_TOPICS = 8

const onboarding = useOnboardingStore()
const auth = useAuthStore()
const ui = useUiStore()
const learning = useLearningStore()
const router = useRouter()

const fullName = computed(() => auth.user?.name || onboarding.answers.name || 'Estudante')
const handle = computed(() =>
  auth.user ? `${auth.user.username}#${auth.user.discriminator}` : fullName.value,
)
const email = computed(() => auth.user?.email || 'Conta de prévia')
const initials = computed(() => getInitials(fullName.value))

function isActive(id: string): boolean {
  return onboarding.currentObjective?.id === id
}

// --- Assuntos mais acessados (de todos os objetivos) -------------------------
const query = ref('')
const searching = ref(false)
const expanded = ref(false)

// Sem busca: só os assuntos já abertos (a trilha registra o currículo
// inteiro, então "todos" seriam dezenas). Quem nunca abriu nenhum vê os
// assuntos do plano, na ordem do plano. Com busca: procura em todos.
const hasAccessed = computed(() => Object.values(learning.topics).some((t) => (t.opens ?? 0) > 0))

const topics = computed(() => {
  const term = query.value.trim().toLowerCase()
  const all = Object.values(learning.topics)
  if (term) {
    return all.filter(
      (t) => t.topic.toLowerCase().includes(term) || t.discipline.toLowerCase().includes(term),
    )
  }
  if (!hasAccessed.value) return all
  return all
    .filter((t) => (t.opens ?? 0) > 0)
    .sort(
      (a, b) =>
        (b.opens ?? 0) - (a.opens ?? 0) ||
        (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''),
    )
})
const visibleTopics = computed(() =>
  expanded.value || query.value ? topics.value : topics.value.slice(0, COLLAPSED_TOPICS),
)

function topicImage(topic: KnownTopic): string {
  return getSubjectVisual(topic.disciplineId, topic.id.split(':')[1]).imageUrl
}

// Objetivo "dono" pra exibir/alternar: o primeiro da lista do assunto
// (dados antigos: o id/tipo guardado em `goal`).
function objectiveOf(topic: KnownTopic) {
  return onboarding.objectiveByRef(topic.objectives?.[0] ?? topic.goal)
}

// Assunto em comum com o objetivo ativo não é "de outro objetivo".
function isOtherGoal(topic: KnownTopic): boolean {
  const current = onboarding.currentObjective
  return Boolean(current) && !onboarding.topicBelongsTo(topic, current!.id)
}

// Assunto de outro objetivo: alterna o ambiente antes de abrir.
function openTopic(topic: KnownTopic): void {
  const objective = objectiveOf(topic)
  if (objective && isOtherGoal(topic)) onboarding.setActiveObjective(objective.id)
  const [disciplineId, slug] = topic.id.split(':')
  router.push(`/aprender/${disciplineId}/${slug}`)
}

function toggleSearch(): void {
  searching.value = !searching.value
  if (!searching.value) query.value = ''
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <!-- Conta (leva ao perfil público) -->
    <div class="flex items-center gap-3 px-2">
      <RouterLink
        to="/perfil"
        class="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-inherit no-underline"
        title="Ver meu perfil"
      >
        <span
          class="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-accent-3 text-sm font-extrabold text-on-accent"
        >
          <img
            loading="lazy"
            decoding="async"
            v-if="auth.user?.avatarUrl"
            :src="auth.user.avatarUrl"
            alt=""
            class="h-full w-full object-cover"
          />
          <template v-else>{{ initials }}</template>
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-extrabold text-text hover:text-accent">{{
            handle
          }}</span>
          <span class="block truncate text-xs text-muted">{{ email }}</span>
        </span>
      </RouterLink>
      <button
        type="button"
        class="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
        title="Configurações da conta"
        aria-label="Configurações da conta"
        @click="ui.openSettings()"
      >
        <i class="bi bi-gear" aria-hidden="true" />
      </button>
    </div>

    <!-- Objetivos (troca de ambiente) -->
    <nav aria-label="Objetivos">
      <ul class="space-y-0.5">
        <li v-for="(objective, index) in onboarding.objectives" :key="objective.id">
          <button
            type="button"
            class="relative flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition"
            :class="
              isActive(objective.id)
                ? 'bg-surface-2 font-extrabold text-text'
                : 'font-semibold text-muted hover:bg-surface-2 hover:text-text'
            "
            :aria-current="isActive(objective.id) ? 'true' : undefined"
            :title="onboarding.objectiveLabel(objective)"
            @click="onboarding.setActiveObjective(objective.id)"
          >
            <!-- Barra de destaque do item ativo, como no GitHub. -->
            <span
              v-if="isActive(objective.id)"
              class="absolute top-1.5 bottom-1.5 -left-2 w-1 rounded-full bg-accent"
              aria-hidden="true"
            />
            <i :class="['bi', goalIcon(objective.goal)]" aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate">{{ onboarding.objectiveLabel(objective) }}</span>
            <span
              v-if="index === 0"
              class="text-[length:calc(9px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
              >principal</span
            >
            <span
              v-else-if="!objective.configured"
              class="h-2 w-2 rounded-full bg-accent"
              title="A configurar"
              aria-label="A configurar"
            />
          </button>
        </li>
        <li>
          <button
            type="button"
            class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-accent"
            @click="ui.openNewObjective()"
          >
            <i class="bi bi-plus-lg" aria-hidden="true" /> Novo objetivo
          </button>
        </li>
      </ul>
    </nav>

    <hr class="border-border" />

    <!-- Assuntos mais acessados -->
    <section aria-labelledby="top-topics-title">
      <div class="flex items-center justify-between px-2">
        <h2 id="top-topics-title" class="text-xs font-bold text-muted">
          {{ hasAccessed ? 'Assuntos mais acessados' : 'Assuntos do seu plano' }}
        </h2>
        <button
          type="button"
          class="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-muted transition hover:bg-surface-2 hover:text-text"
          :aria-label="searching ? 'Fechar busca' : 'Buscar assunto'"
          :aria-expanded="searching"
          @click="toggleSearch"
        >
          <i class="bi" :class="searching ? 'bi-x-lg' : 'bi-search'" aria-hidden="true" />
        </button>
      </div>

      <input
        v-if="searching"
        v-model="query"
        type="search"
        placeholder="Buscar assunto ou disciplina"
        aria-label="Buscar assunto ou disciplina"
        class="mt-2 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
        autofocus
      />

      <p v-if="!topics.length" class="mt-3 px-2 text-xs text-muted">
        {{ query ? 'Nenhum assunto encontrado.' : 'Os assuntos do seu plano aparecem aqui.' }}
      </p>

      <ul class="mt-2 space-y-0.5">
        <li v-for="topic in visibleTopics" :key="topic.id" class="group relative">
          <button
            type="button"
            class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-surface-2"
            :class="hasAccessed && !query ? 'pr-9' : ''"
            @click="openTopic(topic)"
          >
            <img
              :src="topicImage(topic)"
              alt=""
              loading="lazy"
              class="h-7 w-7 shrink-0 rounded-full border border-border object-cover"
            />
            <span class="min-w-0 flex-1">
              <span
                class="block truncate text-[length:calc(13px*var(--font-scale,1))] font-bold text-text"
                >{{ topic.topic }}</span
              >
              <span class="block truncate text-[length:calc(11px*var(--font-scale,1))] text-muted">
                {{ topic.discipline
                }}<template v-if="isOtherGoal(topic)">
                  · {{ onboarding.objectiveLabel(objectiveOf(topic)) }}</template
                >
              </span>
            </span>
            <i
              v-if="isOtherGoal(topic)"
              class="bi bi-arrow-left-right text-[length:calc(11px*var(--font-scale,1))] text-muted"
              title="Alterna o objetivo"
              aria-hidden="true"
            />
          </button>
          <!-- Só na lista dos acessados (não nos assuntos do plano nem nos resultados de busca). -->
          <button
            v-if="hasAccessed && !query"
            type="button"
            class="absolute top-1/2 right-1 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-muted opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-danger/10 hover:text-danger focus-visible:opacity-100 max-lg:opacity-100"
            :aria-label="`Remover ${topic.topic} dos acessados recentemente`"
            title="Remover dos acessados"
            data-testid="sidebar-recent-remove"
            @click="forgetRecentTopic(topic.id, topic.topic)"
          >
            <i class="bi bi-x-lg text-xs" aria-hidden="true" />
          </button>
        </li>
      </ul>

      <button
        v-if="!query && topics.length > COLLAPSED_TOPICS"
        type="button"
        class="mt-1 cursor-pointer px-2 py-1 text-xs font-semibold text-muted transition hover:text-accent"
        @click="expanded = !expanded"
      >
        {{ expanded ? 'Mostrar menos' : 'Mostrar mais' }}
      </button>
    </section>
  </div>
</template>
