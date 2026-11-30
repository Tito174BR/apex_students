<script setup lang="ts">
// Busca do header (estilo GitHub: "/" abre). Antes de digitar, o painel
// pergunta o que a pessoa quer encontrar; digitando, mostra resultados
// agrupados. É só navegação sobre dados que o app já tem (assuntos da trilha,
// catálogo de cursos, conversas do tutor, o próprio perfil) — busca de
// pessoas e páginas de curso dependem do backend social/catálogo.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useLearningStore } from '@/stores/learning'
import { useTutorStore } from '@/stores/tutor'
import { useAuthStore } from '@/stores/auth'
import { useOnboardingStore } from '@/stores/onboarding'
import { useUiStore } from '@/stores/ui'
import { useSocialStore } from '@/stores/social'
import { useGroupsStore } from '@/stores/groups'
import { useNotificationsStore } from '@/stores/notifications'
import { tagKey } from '@/lib/hashtags'
import { onboardingCatalog } from '@/lib/onboardingCatalog'
import { forgetRecentTopic } from '@/composables/useForgetTopic'
import { getSubjectVisual } from '@/lib/subjectVisuals'
import { getInitials } from '@/lib/avatar'
import type { CatalogOption } from '@/types/api'

type Scope = 'all' | 'topics' | 'courses' | 'people' | 'chats' | 'pages'

interface ResultItem {
  key: string
  scope: Exclude<Scope, 'all'>
  title: string
  subtitle: string
  icon?: string
  image?: string
  initials?: string
  badge?: string
  disabled?: boolean
  run?: () => void
  /** Tirar o item da lista (só nos acessados recentemente). */
  remove?: () => void
}

const SCOPES: { id: Scope; label: string; icon: string; description: string }[] = [
  { id: 'all', label: 'Tudo', icon: 'bi-search', description: '' },
  {
    id: 'topics',
    label: 'Conteúdos',
    icon: 'bi-book',
    description: 'Assuntos e disciplinas da sua trilha',
  },
  {
    id: 'courses',
    label: 'Cursos',
    icon: 'bi-mortarboard',
    description: 'Cursos técnicos e superiores',
  },
  {
    id: 'people',
    label: 'Pessoas',
    icon: 'bi-people',
    description: 'Estudantes e perfis públicos',
  },
  {
    id: 'chats',
    label: 'Conversas',
    icon: 'bi-chat-square-text',
    description: 'Seu histórico com o tutor',
  },
  { id: 'pages', label: 'Páginas', icon: 'bi-compass', description: 'Atalhos do app' },
]
const GROUP_LABEL: Record<Exclude<Scope, 'all'>, string> = {
  topics: 'Conteúdos',
  courses: 'Cursos',
  people: 'Pessoas',
  chats: 'Conversas',
  pages: 'Páginas',
}
const PER_GROUP = 5

const router = useRouter()
const learning = useLearningStore()
const tutor = useTutorStore()
const auth = useAuthStore()
const onboarding = useOnboardingStore()
const ui = useUiStore()
const social = useSocialStore()
const groupsStore = useGroupsStore()

const open = ref(false)
const query = ref('')
const scope = ref<Scope>('all')
const activeIndex = ref(0)
const input = ref<HTMLInputElement | null>(null)
const listbox = ref<HTMLElement | null>(null)

// --- Abrir / fechar ------------------------------------------------------------------
async function show(initialScope: Scope = 'all'): Promise<void> {
  open.value = true
  scope.value = initialScope
  void loadCourses()
  await nextTick()
  input.value?.focus()
}

function hide(): void {
  open.value = false
  query.value = ''
  scope.value = 'all'
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return Boolean(
    el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)),
  )
}

// "/" (como no GitHub) ou Ctrl/Cmd+K abrem a busca de qualquer lugar.
function onGlobalKeydown(event: KeyboardEvent): void {
  if (open.value) return
  if (
    (event.key === '/' && !isTyping(event.target)) ||
    (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey))
  ) {
    event.preventDefault()
    void show()
  }
}

onMounted(() => window.addEventListener('keydown', onGlobalKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  document.body.style.overflow = ''
})
watch(open, (value) => {
  document.body.style.overflow = value ? 'hidden' : ''
})

// --- Fontes -------------------------------------------------------------------------
const courses = ref<(CatalogOption & { level: 'superior' | 'tecnico' })[]>([])
let coursesLoaded = false

async function loadCourses(): Promise<void> {
  if (coursesLoaded) return
  try {
    const [superior, tecnico] = await Promise.all([
      onboardingCatalog.courses('superior'),
      onboardingCatalog.courses('tecnico'),
    ])
    courses.value = [
      ...tecnico.map((c) => ({ ...c, level: 'tecnico' as const })),
      ...superior.map((c) => ({ ...c, level: 'superior' as const })),
    ]
    coursesLoaded = true
  } catch {
    courses.value = []
  }
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

function matches(term: string, ...fields: (string | undefined)[]): boolean {
  return fields.some((field) => field && normalize(field).includes(term))
}

function topicPath(id: string): string {
  const [disciplineId, slug] = id.split(':')
  return `/aprender/${disciplineId}/${slug}`
}

const handle = computed(() => (auth.user ? `${auth.user.username}#${auth.user.discriminator}` : ''))

function topicItems(term: string): ResultItem[] {
  const topics = Object.values(learning.topics)
  const list = term
    ? topics.filter((t) => matches(term, t.topic, t.discipline))
    : [...topics]
        .filter((t) => t.lastOpenedAt)
        .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))
  return list.map((t) => ({
    key: `topic:${t.id}`,
    scope: 'topics',
    title: t.topic,
    subtitle: t.discipline,
    image: getSubjectVisual(t.disciplineId, t.id.split(':')[1]).imageUrl,
    badge: learning.sessions[t.id]
      ? 'Em andamento'
      : learning.progress[t.id]?.status === 'MASTERED'
        ? 'Dominado'
        : undefined,
    run: () => router.push(topicPath(t.id)),
    // Sem busca, a lista é a dos recentes: cada item pode ser tirado dela.
    ...(term ? {} : { remove: () => void forgetRecentTopic(t.id, t.topic) }),
  }))
}

function courseItems(term: string): ResultItem[] {
  const list = term ? courses.value.filter((c) => matches(term, c.label, c.group)) : courses.value
  return list.map((c) => {
    const mine = onboarding.objectives.find((o) => o.focusId === c.id)
    const isMine = Boolean(mine)
    return {
      key: `course:${c.id}`,
      scope: 'courses',
      title: c.label,
      subtitle: c.level === 'tecnico' ? 'Curso técnico' : `Superior · ${c.group ?? ''}`,
      icon: c.level === 'tecnico' ? 'bi-tools' : 'bi-mortarboard',
      badge: isMine ? 'Seu curso' : 'Em breve',
      disabled: !isMine,
      run: mine
        ? () => {
            onboarding.setActiveObjective(mine.id)
            void router.push('/trilha')
          }
        : undefined,
    }
  })
}

function peopleItems(term: string): ResultItem[] {
  const name = auth.user?.name || onboarding.answers.name || 'Você'
  const me: ResultItem[] =
    term && !matches(term, name, auth.user?.username, handle.value)
      ? []
      : [
          {
            key: 'person:me',
            scope: 'people',
            title: name,
            subtitle: handle.value ? `@${handle.value} · você` : 'Você',
            initials: getInitials(name),
            run: () => router.push('/perfil'),
          },
        ]
  // Pessoas da comunidade (cache + busca no servidor, abaixo).
  const others = social.people
    .filter((p) => !term || matches(term, p.name, p.handle, p.headline))
    .map<ResultItem>((p) => ({
      key: `person:${p.id}`,
      scope: 'people',
      title: p.name,
      subtitle: `@${p.handle.replace(/-(\d+)$/, '#$1')} · ${p.headline}`,
      initials: getInitials(p.name),
      run: () => router.push(`/u/${p.handle}`),
    }))
  return [...me, ...others]
}

function chatItems(term: string): ResultItem[] {
  const list = term
    ? tutor.sortedConversations.filter((c) =>
        matches(term, c.title, c.context?.topic, ...c.messages.map((m) => m.content)),
      )
    : tutor.sortedConversations
  return list.map((c) => ({
    key: `chat:${c.id}`,
    scope: 'chats',
    title: c.title,
    subtitle: c.context ? `Sobre ${c.context.topic}` : `${c.messages.length} mensagens`,
    icon: 'bi-chat-square-text',
    run: () => {
      tutor.select(c.id)
      tutor.openChat()
    },
  }))
}

function pageItems(term: string): ResultItem[] {
  const pages: ResultItem[] = [
    {
      key: 'page:hoje',
      scope: 'pages',
      title: 'Hoje',
      subtitle: 'Painel inicial',
      icon: 'bi-grid-1x2',
      run: () => router.push('/dashboard'),
    },
    {
      key: 'page:progresso',
      scope: 'pages',
      title: 'Progresso',
      subtitle: 'Tempo, sequência e domínio',
      icon: 'bi-graph-up',
      run: () => router.push('/progresso'),
    },
    {
      key: 'page:trilha',
      scope: 'pages',
      title: 'Trilha',
      subtitle: 'Disciplinas e assuntos do plano',
      icon: 'bi-signpost-split',
      run: () => router.push('/trilha'),
    },
    {
      key: 'page:praticar',
      scope: 'pages',
      title: 'Praticar',
      subtitle: 'Quiz, jogo da memória e cartões',
      icon: 'bi-controller',
      run: () => router.push('/praticar'),
    },
    {
      key: 'page:feed',
      scope: 'pages',
      title: 'Feed',
      subtitle: 'Publicações de quem você segue e das suas comunidades',
      icon: 'bi-collection',
      run: () => router.push('/feed'),
    },
    {
      key: 'page:ranking',
      scope: 'pages',
      title: 'Ranking',
      subtitle: 'Como funcionam os elos',
      icon: 'bi-trophy',
      run: () => router.push('/ranking'),
    },
    {
      key: 'page:salvos',
      scope: 'pages',
      title: 'Salvos',
      subtitle: 'Publicações que você guardou',
      icon: 'bi-bookmark',
      run: () => router.push('/salvos'),
    },
    {
      key: 'page:mensagens',
      scope: 'pages',
      title: 'Mensagens',
      subtitle: 'Conversas com seus amigos',
      icon: 'bi-chat-left-text',
      run: () => router.push('/mensagens'),
    },
    {
      key: 'page:notificacoes',
      scope: 'pages',
      title: 'Notificações',
      subtitle: 'Pedidos, comentários e convites',
      icon: 'bi-bell',
      run: () => {
        useNotificationsStore().open = true
      },
    },
    {
      key: 'page:grupos',
      scope: 'pages',
      title: 'Grupos de estudo',
      subtitle: 'Seus grupos e descobrir',
      icon: 'bi-person-workspace',
      run: () => router.push('/grupos'),
    },
    {
      key: 'page:comunidades',
      scope: 'pages',
      title: 'Comunidades',
      subtitle: 'Por curso, concurso ou tema',
      icon: 'bi-globe2',
      run: () => router.push('/comunidades'),
    },
    {
      key: 'page:amigos',
      scope: 'pages',
      title: 'Amigos',
      subtitle: 'Seguindo, seguidores e sugestões',
      icon: 'bi-person-heart',
      run: () => social.openPeople(),
    },
    {
      key: 'page:perfil',
      scope: 'pages',
      title: 'Meu perfil',
      subtitle: 'Perfil público',
      icon: 'bi-person-circle',
      run: () => router.push('/perfil'),
    },
    {
      key: 'page:config',
      scope: 'pages',
      title: 'Configurações',
      subtitle: 'Conta, personalização e privacidade',
      icon: 'bi-gear',
      run: () => ui.openSettings(),
    },
    {
      key: 'page:tutor',
      scope: 'pages',
      title: 'Tutor IA',
      subtitle: 'Abrir o chat',
      icon: 'bi-stars',
      run: () => tutor.openChat(),
    },
  ]
  // Hashtags: "#enem" ou "enem" acham a tag e abrem o feed filtrado.
  const tagTerm = tagKey(term)
  const tags = tagTerm
    ? social
        .trendingTags(50)
        .filter((t) => t.tag.includes(tagTerm))
        .map<ResultItem>((t) => ({
          key: `tag:${t.tag}`,
          scope: 'pages',
          title: `#${t.tag}`,
          subtitle: `Hashtag · ${t.count} ${t.count === 1 ? 'publicação' : 'publicações'}`,
          icon: 'bi-hash',
          run: () => router.push({ path: '/feed', query: { tag: t.tag } }),
        }))
    : []
  // Comunidades e grupos (fechado aparece, mas o conteúdo só abre pra membros).
  const places: ResultItem[] = term
    ? [
        ...groupsStore.communities
          .filter((c) => matches(term, c.name, c.description))
          .map<ResultItem>((c) => ({
            key: `community:${c.id}`,
            scope: 'pages',
            title: c.name,
            subtitle: 'Comunidade',
            icon: c.icon,
            run: () => router.push(`/c/${c.slug}`),
          })),
        ...groupsStore.groups
          .filter((g) => matches(term, g.name, g.topic))
          .map<ResultItem>((g) => ({
            key: `group:${g.id}`,
            scope: 'pages',
            title: g.name,
            subtitle: 'Grupo de estudo',
            icon: 'bi-person-workspace',
            run: () => router.push(`/grupos/${g.id}`),
          })),
      ]
    : []
  return [
    ...tags,
    ...places,
    ...(term ? pages.filter((p) => matches(term, p.title, p.subtitle)) : pages),
  ]
}

const SOURCES: Record<Exclude<Scope, 'all'>, (term: string) => ResultItem[]> = {
  topics: topicItems,
  courses: courseItems,
  people: peopleItems,
  chats: chatItems,
  pages: pageItems,
}

const term = computed(() => normalize(query.value.trim()))

// Busca pessoas no servidor (com atraso pra não disparar a cada tecla); o
// resultado entra no cache e aparece em "Pessoas".
let peopleTimer: ReturnType<typeof setTimeout> | null = null
watch(term, (value) => {
  if (peopleTimer) clearTimeout(peopleTimer)
  if (value.length < 2) return
  peopleTimer = setTimeout(() => void social.searchPeople(query.value.trim()), 300)
})

// Grupos visíveis. Em "Tudo" sem texto, o painel mostra o "o que pesquisar"
// + recentes + atalhos (não uma lista de tudo).
const groups = computed(() => {
  const order: Exclude<Scope, 'all'>[] =
    scope.value === 'all' ? ['topics', 'courses', 'people', 'chats', 'pages'] : [scope.value]
  if (scope.value === 'all' && !term.value) order.splice(0, order.length, 'topics', 'pages')
  return order
    .map((id) => {
      const items = SOURCES[id](term.value)
      const limit = scope.value === 'all' ? (term.value ? PER_GROUP : 4) : 30
      return {
        id,
        label:
          scope.value === 'all' && !term.value && id === 'topics'
            ? 'Acessados recentemente'
            : GROUP_LABEL[id],
        items: items.slice(0, limit),
        total: items.length,
      }
    })
    .filter((g) => g.items.length || (scope.value !== 'all' && g.id === scope.value))
})

const flat = computed(() => groups.value.flatMap((g) => g.items.filter((i) => !i.disabled)))

watch([query, scope], () => {
  activeIndex.value = 0
})

function run(item: ResultItem): void {
  if (item.disabled || !item.run) return
  item.run()
  hide()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    if (query.value) query.value = ''
    else hide()
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = Math.min(activeIndex.value + 1, flat.value.length - 1)
    void scrollActive()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = Math.max(activeIndex.value - 1, 0)
    void scrollActive()
  } else if (event.key === 'Enter') {
    const item = flat.value[activeIndex.value]
    if (item) {
      event.preventDefault()
      run(item)
    }
  } else if (event.key === 'Backspace' && !query.value && scope.value !== 'all') {
    scope.value = 'all'
  }
}

async function scrollActive(): Promise<void> {
  await nextTick()
  listbox.value?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
}

function isActive(item: ResultItem): boolean {
  return flat.value[activeIndex.value]?.key === item.key
}

// Destaca o trecho que bateu com a busca (ignora acento/maiúscula).
function highlight(text: string): { text: string; hit: boolean }[] {
  const t = term.value
  if (!t) return [{ text, hit: false }]
  const index = normalize(text).indexOf(t)
  if (index === -1) return [{ text, hit: false }]
  return [
    { text: text.slice(0, index), hit: false },
    { text: text.slice(index, index + t.length), hit: true },
    { text: text.slice(index + t.length), hit: false },
  ]
}

function pickScope(id: Scope): void {
  scope.value = id
  input.value?.focus()
}

const scopeInfo = computed(() => SCOPES.find((s) => s.id === scope.value)!)
const placeholder = computed(() =>
  scope.value === 'all'
    ? 'Pesquisar conteúdos, cursos, pessoas…'
    : `Pesquisar em ${scopeInfo.value.label.toLowerCase()}…`,
)
</script>

<template>
  <!-- Gatilho: campo no desktop, ícone no celular -->
  <button
    type="button"
    class="hidden h-9 w-[300px] cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface/70 px-3 text-left text-sm text-muted transition hover:border-accent/50 md:flex lg:w-[440px] xl:w-[560px]"
    aria-label="Pesquisar"
    aria-haspopup="dialog"
    @click="show()"
  >
    <i class="bi bi-search" aria-hidden="true" />
    <span class="flex-1 truncate">Pesquisar conteúdos, cursos, pessoas…</span>
    <kbd
      class="rounded border border-border px-1.5 font-mono text-[length:calc(11px*var(--font-scale,1))] text-muted"
      >/</kbd
    >
  </button>
  <button
    type="button"
    class="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-border text-muted transition hover:bg-surface-2 hover:text-accent md:hidden"
    aria-label="Pesquisar"
    aria-haspopup="dialog"
    @click="show()"
  >
    <i class="bi bi-search" aria-hidden="true" />
  </button>

  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-100"
      leave-to-class="opacity-0"
    >
      <div v-if="open" class="fixed inset-0 z-[75] bg-black/40 backdrop-blur-[1px]" @click="hide" />
    </Transition>
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="-translate-y-2 opacity-0"
      leave-active-class="transition duration-100 ease-in"
      leave-to-class="-translate-y-2 opacity-0"
    >
      <div
        v-if="open"
        class="fixed top-2 left-1/2 z-[76] flex max-h-[min(640px,calc(100dvh-1rem))] w-[min(680px,calc(100vw-1rem))] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl sm:top-16"
        role="dialog"
        aria-modal="true"
        aria-label="Pesquisar"
      >
        <!-- Campo -->
        <div class="flex items-center gap-2 border-b border-border px-4 py-3">
          <i class="bi bi-search text-muted" aria-hidden="true" />
          <span
            v-if="scope !== 'all'"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-accent/12 px-2 py-1 text-xs font-bold text-accent"
          >
            <i :class="['bi', scopeInfo.icon]" aria-hidden="true" /> {{ scopeInfo.label }}
            <button
              type="button"
              class="cursor-pointer"
              aria-label="Pesquisar em tudo"
              @click="scope = 'all'"
            >
              <i class="bi bi-x" aria-hidden="true" />
            </button>
          </span>
          <input
            ref="input"
            v-model="query"
            type="search"
            :placeholder="placeholder"
            class="min-w-0 flex-1 bg-transparent py-1 text-[length:calc(15px*var(--font-scale,1))] text-text outline-none placeholder:text-muted/70"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="search-results"
            :aria-expanded="true"
            @keydown="onKeydown"
          />
          <kbd
            class="hidden rounded border border-border px-1.5 py-0.5 font-mono text-[length:calc(10px*var(--font-scale,1))] text-muted sm:block"
            >Esc</kbd
          >
          <button
            type="button"
            class="cursor-pointer text-sm font-bold text-muted sm:hidden"
            @click="hide"
          >
            Fechar
          </button>
        </div>

        <!-- Escopos -->
        <div
          class="flex gap-1 overflow-x-auto border-b border-border px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label="Onde pesquisar"
        >
          <button
            v-for="item in SCOPES"
            :key="item.id"
            type="button"
            role="tab"
            :aria-selected="scope === item.id"
            class="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition"
            :class="
              scope === item.id
                ? 'bg-accent/12 text-accent'
                : 'text-muted hover:bg-surface-2 hover:text-text'
            "
            @click="pickScope(item.id)"
          >
            <i :class="['bi', item.icon]" aria-hidden="true" /> {{ item.label }}
          </button>
        </div>

        <div
          id="search-results"
          ref="listbox"
          class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
          role="listbox"
        >
          <!-- O que pesquisar? (antes de digitar) -->
          <div v-if="scope === 'all' && !term" class="px-2 pt-2 pb-3">
            <p class="text-xs font-extrabold tracking-wide text-muted uppercase">
              O que você quer encontrar?
            </p>
            <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                v-for="item in SCOPES.filter((s) =>
                  ['topics', 'courses', 'people', 'chats'].includes(s.id),
                )"
                :key="item.id"
                type="button"
                class="flex cursor-pointer flex-col items-start gap-1.5 rounded-xl border border-border bg-bg p-3 text-left transition hover:border-accent/50 hover:bg-surface-2"
                @click="pickScope(item.id)"
              >
                <span
                  class="grid h-8 w-8 place-items-center rounded-lg bg-accent/12 text-accent"
                  aria-hidden="true"
                >
                  <i :class="['bi', item.icon]" />
                </span>
                <span class="text-sm font-extrabold text-text">{{ item.label }}</span>
                <span
                  class="text-[length:calc(11px*var(--font-scale,1))] leading-snug text-muted"
                  >{{ item.description }}</span
                >
              </button>
            </div>
          </div>

          <section v-for="group in groups" :key="group.id" class="mb-2">
            <h3
              class="flex items-center justify-between px-3 pt-2 pb-1 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
            >
              {{ group.label }}
              <button
                v-if="scope === 'all' && term && group.total > group.items.length"
                type="button"
                class="cursor-pointer normal-case tracking-normal text-accent hover:underline"
                @click="scope = group.id"
              >
                Ver todos ({{ group.total }})
              </button>
            </h3>

            <p v-if="!group.items.length" class="px-3 py-6 text-center text-sm text-muted">
              <template v-if="group.id === 'people'"> Nenhuma pessoa encontrada. </template>
              <template v-else-if="group.id === 'topics' && !term"
                >Você ainda não abriu nenhum assunto.</template
              >
              <template v-else>Nada encontrado para “{{ query }}”.</template>
            </p>

            <ul>
              <li v-for="item in group.items" :key="item.key" class="relative">
                <button
                  type="button"
                  role="option"
                  :aria-selected="isActive(item)"
                  :aria-disabled="item.disabled"
                  :data-active="isActive(item)"
                  class="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition"
                  :class="[
                    item.remove ? 'pr-11' : '',
                    item.disabled ? 'cursor-default opacity-60' : 'cursor-pointer',
                    isActive(item) ? 'bg-accent/10' : !item.disabled ? 'hover:bg-surface-2' : '',
                  ]"
                  @click="run(item)"
                  @mousemove="!item.disabled && (activeIndex = flat.indexOf(item))"
                >
                  <img
                    loading="lazy"
                    decoding="async"
                    v-if="item.image"
                    :src="item.image"
                    alt=""
                    class="h-8 w-8 shrink-0 rounded-lg object-cover"
                  />
                  <span
                    v-else-if="item.initials"
                    class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-accent to-accent-3 text-[length:calc(11px*var(--font-scale,1))] font-extrabold text-on-accent"
                    >{{ item.initials }}</span
                  >
                  <span
                    v-else
                    class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted"
                    aria-hidden="true"
                  >
                    <i :class="['bi', item.icon]" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-bold text-text">
                      <template v-for="(part, i) in highlight(item.title)" :key="i">
                        <mark v-if="part.hit" class="rounded-sm bg-accent/20 text-inherit">{{
                          part.text
                        }}</mark>
                        <template v-else>{{ part.text }}</template>
                      </template>
                    </span>
                    <span class="block truncate text-xs text-muted">{{ item.subtitle }}</span>
                  </span>
                  <span
                    v-if="item.badge"
                    class="shrink-0 rounded-full px-2 py-0.5 text-[length:calc(10px*var(--font-scale,1))] font-extrabold uppercase"
                    :class="item.disabled ? 'bg-surface-2 text-muted' : 'bg-accent/12 text-accent'"
                    >{{ item.badge }}</span
                  >
                  <i
                    v-if="isActive(item)"
                    class="bi bi-arrow-return-left shrink-0 text-xs text-muted"
                    aria-hidden="true"
                  />
                </button>
                <button
                  v-if="item.remove"
                  type="button"
                  class="absolute top-1/2 right-2 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-danger/10 hover:text-danger"
                  :aria-label="`Remover ${item.title} dos acessados recentemente`"
                  title="Remover dos recentes"
                  data-testid="recent-remove"
                  @click.stop="item.remove()"
                >
                  <i class="bi bi-x-lg text-xs" aria-hidden="true" />
                </button>
              </li>
            </ul>
          </section>
        </div>

        <footer
          class="hidden items-center gap-4 border-t border-border px-4 py-2 text-[length:calc(11px*var(--font-scale,1))] text-muted sm:flex"
        >
          <span
            ><kbd class="rounded border border-border px-1 font-mono">↑</kbd>
            <kbd class="rounded border border-border px-1 font-mono">↓</kbd> navegar</span
          >
          <span><kbd class="rounded border border-border px-1 font-mono">Enter</kbd> abrir</span>
          <span><kbd class="rounded border border-border px-1 font-mono">Esc</kbd> fechar</span>
          <span class="ml-auto"
            >Abra de qualquer lugar com
            <kbd class="rounded border border-border px-1 font-mono">/</kbd></span
          >
        </footer>
      </div>
    </Transition>
  </Teleport>
</template>
