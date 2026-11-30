<script setup lang="ts">
// Assuntos pessoais (BR-PERSONAL-001 a 005): o que o aluno importou e o catálogo não tem.
// Estudo privado, sem pontos de rank e sem verificação da equipe; o servidor decide tudo,
// aqui só se mostra, se apaga e se abre o estudo (passo a passo, BR-PERSONAL-007) ou o tutor.
import { confirmAction } from '@/composables/useConfirm'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { api, type PersonalTopic, type PersonalTopicDetail } from '@/lib/api'
import {
  PERSONAL_CONTENT_DEFAULT_NAME,
  groupPersonalTopics,
  personalLearnPath,
} from '@/lib/personalTopics'
import { useLearningStore } from '@/stores/learning'
import { useTutorStore } from '@/stores/tutor'
import { useUiStore } from '@/stores/ui'
import ExperimentalBadge from '@/components/app/ExperimentalBadge.vue'
import TutorMessageContent from '@/components/app/TutorMessageContent.vue'
import type { TopicStatus } from '@/types/api'

const POLL_MS = 4000

const tutor = useTutorStore()
const ui = useUiStore()
const learning = useLearningStore()
const topics = ref<PersonalTopic[]>([])
const contents = ref<{ importId: string; name: string }[]>([])
const contentLimit = ref<number | null>(null)
const DEFAULT_NAME = PERSONAL_CONTENT_DEFAULT_NAME
const loading = ref(true)
const error = ref('')
const open = ref<PersonalTopicDetail | null>(null)
const opening = ref('')
const STATUS_LABEL: Record<TopicStatus, string> = {
  NOT_STARTED: '',
  LEARNING: 'Aprendendo',
  REVIEWING: 'Revisando',
  MASTERED: 'Dominado',
}

function reviewLabel(topic: PersonalTopic): string {
  if (topic.reviewDue) return 'Revisão vencida'
  if (!topic.nextReviewAt) return ''
  return `Revisar em ${new Date(topic.nextReviewAt).toLocaleDateString('pt-BR')}`
}
let timer: ReturnType<typeof setTimeout> | null = null
let alive = true

async function load(): Promise<void> {
  try {
    const response = await api.listPersonalTopics()
    topics.value = response.items
    contents.value = response.contents ?? []
    contentLimit.value = response.contentLimit ?? null
    // A página de estudo acha o assunto e o progresso mesmo depois de um reload.
    learning.rememberPersonalTopics(topics.value)
    error.value = ''
  } catch {
    error.value = 'Não foi possível carregar os seus assuntos pessoais.'
  } finally {
    loading.value = false
  }
  // Enquanto alguma pesquisa estiver em andamento, olha de novo.
  if (alive && topics.value.some((t) => t.research === 'PENDING')) {
    timer = setTimeout(() => void load(), POLL_MS)
  }
}

async function toggle(topic: PersonalTopic): Promise<void> {
  if (open.value?.id === topic.id) {
    open.value = null
    return
  }
  opening.value = topic.id
  try {
    open.value = await api.getPersonalTopic(topic.id)
  } catch {
    error.value = 'Não foi possível abrir este assunto agora.'
  } finally {
    opening.value = ''
  }
}

async function remove(topic: PersonalTopic): Promise<void> {
  const confirmed = await confirmAction({
    title: 'Apagar assunto pessoal?',
    message: `"${topic.title}" sai dos seus assuntos pessoais.`,
    confirmLabel: 'Apagar',
    danger: true,
  })
  if (!confirmed) return
  try {
    await api.deletePersonalTopic(topic.id)
    if (open.value?.id === topic.id) open.value = null
    await load()
  } catch {
    error.value = 'Não foi possível apagar agora.'
  }
}

const groups = computed(() => groupPersonalTopics(topics.value, contents.value))
// "Aprender sozinho": o objetivo sustenta vários conteúdos. Por padrão mostra todos; o seletor filtra
// por um deles (se o escolhido sumir, volta a mostrar todos).
const selectedKey = ref<string>('all')
const visibleGroups = computed(() => {
  const chosen = groups.value.find((g) => g.key === selectedKey.value)
  return chosen ? [chosen] : groups.value
})
const anyFailed = computed(() => topics.value.some((t) => t.research === 'FAILED'))

const renaming = ref<string | null>(null)
const draftName = ref('')
const nameInput = ref<HTMLInputElement[] | HTMLInputElement | null>(null)
async function startRename(importId: string, name: string): Promise<void> {
  renaming.value = importId
  draftName.value = name
  await nextTick()
  const el = Array.isArray(nameInput.value) ? nameInput.value[0] : nameInput.value
  el?.focus()
}
async function saveRename(): Promise<void> {
  const importId = renaming.value
  if (!importId) return
  renaming.value = null
  const current = contents.value.find((c) => c.importId === importId)?.name ?? DEFAULT_NAME
  if (draftName.value.trim() === current) return
  try {
    await api.renamePersonalContent(importId, draftName.value)
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Não foi possível renomear agora.'
  }
}

// O suporte já recebe o que falhou: categoria "bug" e os títulos dos assuntos.
function reportProblem(): void {
  const failed = topics.value.filter((t) => t.research === 'FAILED').map((t) => t.title)
  ui.openFeedback({
    category: 'bug',
    message: failed.length
      ? `Não consegui carregar a pesquisa destes assuntos: ${failed.slice(0, 5).join('; ')}.`
      : 'Não consegui carregar meus assuntos pessoais.',
  })
}

const retrying = ref('')
async function retry(topic: PersonalTopic): Promise<void> {
  retrying.value = topic.id
  try {
    await api.retryPersonalResearch(topic.id)
    error.value = ''
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Não foi possível tentar de novo agora.'
  } finally {
    retrying.value = ''
  }
}

function askTutor(topic: PersonalTopic): void {
  tutor.openWithDraft(`Me explique "${topic.title}" com exemplos: `, {
    topicId: `personal:${topic.id}`,
    topic: topic.title,
    discipline: 'Assunto pessoal',
  })
}

const STATE_LABEL: Record<PersonalTopic['research'], string> = {
  NONE: '',
  PENDING: 'Pesquisando na web…',
  READY: 'Material da web encontrado',
  NO_RESULT: 'A pesquisa não achou material aproveitável',
  FAILED: 'A pesquisa falhou e não foi cobrada do seu mês. Tente de novo.',
}

onMounted(load)
onBeforeUnmount(() => {
  alive = false
  if (timer) clearTimeout(timer)
})
defineExpose({ load })
</script>

<template>
  <section
    v-if="topics.length || error"
    class="mb-8"
    aria-labelledby="personal-topics-title"
    data-testid="personal-topics"
  >
    <h2 id="personal-topics-title" class="text-lg font-extrabold text-text">
      Aprender sozinho <ExperimentalBadge class="ml-1" />
    </h2>
    <p class="mt-1 text-sm text-muted">
      Seus conteúdos importados. Só você vê. Estude no mesmo passo a passo da trilha, com o conteúdo
      do seu documento. Não dão pontos de rank e o conteúdo não foi verificado pela equipe.
    </p>
    <label v-if="groups.length > 1" class="mt-3 grid gap-1 text-xs font-bold text-muted">
      Conteúdo
      <select
        v-model="selectedKey"
        class="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm font-bold text-text sm:w-80"
        data-testid="personal-content-select"
      >
        <option value="all">Todos os conteúdos ({{ topics.length }})</option>
        <option v-for="group in groups" :key="group.key" :value="group.key">
          {{ group.name }} ({{ group.items.length }})
        </option>
      </select>
    </label>
    <p v-if="error" role="alert" class="mt-3 text-sm text-red-500">{{ error }}</p>

    <p v-if="contentLimit !== null && contents.length" class="mt-2 text-xs text-muted">
      Conteúdos pessoais: {{ contents.length }} de {{ contentLimit }} no seu plano.
    </p>
    <button
      v-if="anyFailed || error"
      type="button"
      class="mt-3 w-full cursor-pointer rounded-xl border border-accent bg-accent/10 px-4 py-2.5 text-left text-sm font-bold text-accent transition hover:bg-accent/20"
      data-testid="personal-support"
      @click="reportProblem"
    >
      <i class="bi bi-life-preserver" aria-hidden="true" /> Não conseguiu carregar? Clique aqui.
    </button>

    <div v-for="group in visibleGroups" :key="group.key" class="mt-5">
      <div class="flex items-center gap-2" data-testid="personal-group">
        <input
          v-if="group.importId && renaming === group.importId"
          ref="nameInput"
          v-model="draftName"
          maxlength="60"
          aria-label="Nome do conteúdo pessoal"
          class="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-1 text-sm font-bold text-text"
          data-testid="personal-rename-input"
          @keydown.enter.prevent="saveRename"
          @keydown.esc="renaming = null"
          @blur="saveRename"
        />
        <template v-else>
          <h3 class="min-w-0 truncate text-sm font-extrabold text-text">{{ group.name }}</h3>
          <button
            v-if="group.importId"
            type="button"
            class="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            :aria-label="`Renomear ${group.name}`"
            data-testid="personal-rename"
            @click="startRename(group.importId, group.name)"
          >
            <i class="bi bi-pencil" aria-hidden="true" />
          </button>
        </template>
      </div>
      <ul class="mt-2 grid gap-3">
        <li
          v-for="topic in group.items"
          :key="topic.id"
          class="rounded-[18px] border border-border bg-surface p-4"
          data-testid="personal-topic"
        >
          <div class="flex flex-col gap-3">
            <div class="min-w-0">
              <p class="font-bold text-text">{{ topic.title }}</p>
              <p v-if="STATE_LABEL[topic.research]" class="mt-0.5 text-xs text-muted" role="status">
                <i
                  v-if="topic.research === 'PENDING'"
                  class="bi bi-arrow-repeat inline-block animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                {{ STATE_LABEL[topic.research] }}
              </p>
              <p v-if="topic.prerequisites.length" class="mt-1 text-xs text-muted">
                Sugestão da IA: veja antes
                {{ topic.prerequisites.map((p) => p.title).join(', ') }}.
              </p>
              <p
                v-if="topic.sessions"
                class="mt-1 text-xs"
                :class="topic.reviewDue ? 'font-bold text-accent' : 'text-muted'"
                data-testid="personal-progress"
              >
                {{ STATUS_LABEL[topic.status] }} · {{ topic.sessions }}
                {{ topic.sessions === 1 ? 'sessão' : 'sessões' }}
                <template v-if="reviewLabel(topic)"> · {{ reviewLabel(topic) }}</template>
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button
                v-if="topic.research === 'FAILED'"
                type="button"
                class="cursor-pointer rounded-xl border border-accent px-3 py-1.5 text-sm font-bold text-accent transition hover:bg-surface-2 disabled:opacity-50"
                :disabled="retrying === topic.id"
                data-testid="personal-retry"
                @click="retry(topic)"
              >
                {{ retrying === topic.id ? 'Tentando…' : 'Tentar de novo' }}
              </button>
              <RouterLink
                :to="personalLearnPath(topic)"
                class="rounded-xl bg-accent px-3 py-1.5 text-sm font-bold text-on-accent transition hover:brightness-110"
                data-testid="personal-study"
              >
                {{ topic.reviewDue ? 'Revisar' : topic.sessions ? 'Continuar' : 'Estudar' }}
              </RouterLink>
              <button
                type="button"
                class="cursor-pointer rounded-xl border border-border px-3 py-1.5 text-sm font-bold text-text transition hover:bg-surface-2"
                data-testid="personal-tutor"
                @click="askTutor(topic)"
              >
                Perguntar ao tutor
              </button>
              <button
                v-if="topic.hasMaterial"
                type="button"
                class="cursor-pointer rounded-xl border border-border px-3 py-1.5 text-sm font-bold text-text transition hover:bg-surface-2 disabled:opacity-50"
                :aria-expanded="open?.id === topic.id"
                :disabled="opening === topic.id"
                data-testid="personal-material-toggle"
                @click="toggle(topic)"
              >
                {{ open?.id === topic.id ? 'Esconder material' : 'Ver material' }}
              </button>
              <button
                type="button"
                class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-red-500"
                :aria-label="`Apagar ${topic.title}`"
                data-testid="personal-remove"
                @click="remove(topic)"
              >
                <i class="bi bi-trash" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div v-if="open?.id === topic.id" class="mt-3 border-t border-border pt-3">
            <p class="text-xs font-bold text-muted">Fontes</p>
            <ul class="mt-1 list-disc pl-5 text-sm">
              <li v-for="source in open.sources" :key="source.url">
                <a
                  :href="source.url"
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  class="text-accent hover:underline"
                  >{{ source.title }}</a
                >
              </li>
            </ul>
            <!-- O material vem em markdown (títulos, tabela, negrito): renderiza, não mostra cru. -->
            <div
              class="mt-3 max-h-80 overflow-y-auto pr-1 text-sm text-text"
              tabindex="0"
              data-testid="personal-material"
            >
              <TutorMessageContent :content="open.material ?? ''" />
            </div>
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>
