<script setup lang="ts">
// Feed: linha do tempo social (quem você segue + comunidades que participa +
// feed geral). Diferente de Comunidades (/comunidades), que são espaços por
// curso/concurso/tema.
// Página (rolagem longa, filtros, link próprio); publicar e abrir uma
// publicação são modais por cima dela. Dados do backend social.
import { onMounted, computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import PostCard from '@/components/app/social/PostCard.vue'
import FeedSidebar from '@/components/app/social/FeedSidebar.vue'
import ChatDock from '@/components/app/social/ChatDock.vue'
import PersonRow from '@/components/app/social/PersonRow.vue'
import SocialAvatar from '@/components/app/social/SocialAvatar.vue'
import { usePostModal } from '@/composables/usePostModal'
import { POST_KINDS } from '@/lib/socialKinds'
import { useLearningStore } from '@/stores/learning'
import { useOnboardingStore } from '@/stores/onboarding'
import { useSocialStore, type FeedFilter } from '@/stores/social'
import type { PostKind } from '@/types/social'
import PostSkeleton from '@/components/ui/PostSkeleton.vue'
import LoadError from '@/components/ui/LoadError.vue'

const social = useSocialStore()
const learning = useLearningStore()
const onboarding = useOnboardingStore()
const route = useRoute()
const router = useRouter()
const { openPost } = usePostModal()
// Feed e hashtags sempre frescos ao abrir.
onMounted(() => {
  void social.loadFeed()
  void social.loadTrending()
})

const filter = ref<FeedFilter>('all')
const topic = ref<string | null>(null)

// Cores do tema ativo por tipo de publicação (paletas próprias por tema).
const KIND_ICON_TONE: Record<string, string> = {
  duvida: 'text-pop-2',
  material: 'text-grow',
  discussao: 'text-accent-2',
}
const FILTER_DOT: Partial<Record<FeedFilter, string>> = {
  following: 'bg-accent',
  duvida: 'bg-pop',
  unanswered: 'bg-pop-2',
  material: 'bg-grow',
  discussao: 'bg-accent-2',
}

const FILTERS: { id: FeedFilter; label: string }[] = [
  { id: 'all', label: 'Tudo' },
  { id: 'following', label: 'Seguindo' },
  { id: 'duvida', label: 'Dúvidas' },
  { id: 'unanswered', label: 'Sem resposta' },
  { id: 'material', label: 'Materiais' },
  { id: 'discussao', label: 'Discussões' },
]

// Hashtag na URL (?tag=chave): link de qualquer #tag cai aqui filtrado.
const tag = computed(() => (typeof route.query.tag === 'string' ? route.query.tag : null))
function setTag(value: string | null): void {
  const query = { ...route.query }
  if (value) query.tag = value
  else delete query.tag
  void router.replace({ query })
}

const posts = computed(() => social.feed(filter.value, topic.value, tag.value))
const trending = computed(() => social.trendingTags(10))
const suggestions = computed(() =>
  social.suggestions(onboarding.objectives.map((o) => o.goal as string)).slice(0, 3),
)

// Assuntos com publicação; os que você estuda aparecem primeiro.
const topicChips = computed(() => {
  const mine = new Set(Object.values(learning.topics).map((t) => t.topic))
  return [...social.topics].sort((a, b) => Number(mine.has(b)) - Number(mine.has(a)))
})

function toggleTopic(label: string): void {
  topic.value = topic.value === label ? null : label
}

// Explicação Feed × Comunidades: some depois do "entendi" (preferência local).
const EXPLAINER_KEY = 'apex-student-feed-explainer-dismissed'
const explainerDismissed = ref(false)
try {
  explainerDismissed.value = localStorage.getItem(EXPLAINER_KEY) === '1'
} catch {
  // localStorage indisponível
}
function dismissExplainer(): void {
  explainerDismissed.value = true
  try {
    localStorage.setItem(EXPLAINER_KEY, '1')
  } catch {
    // localStorage indisponível
  }
}

const QUICK: PostKind[] = ['duvida', 'material', 'discussao']
const card = 'rounded-[18px] border border-border bg-surface'
</script>

<template>
  <!-- Mesmo molde da Home: sidebar fixa à esquerda (telas largas), conteúdo à
       direita. No celular, comunidades/amigos/grupos ficam no menu ☰. -->
  <div
    class="lg:grid lg:min-h-[calc(100dvh_-_var(--app-header-h,101px))] lg:grid-cols-[296px_minmax(0,1fr)]"
  >
    <aside data-app-sidebar class="hidden border-r border-border bg-surface lg:block">
      <div
        class="sticky top-[var(--app-header-h,101px)] h-[calc(100dvh_-_var(--app-header-h,101px))] py-3"
      >
        <FeedSidebar />
      </div>
    </aside>

    <div class="w-full min-w-0 px-4 pt-6 pb-28 sm:px-6 lg:pr-8 lg:pl-6">
      <div
        class="mx-auto grid max-w-[680px] grid-cols-1 items-start gap-6 xl:max-w-[1240px] xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-8 2xl:max-w-[1360px] 2xl:grid-cols-[minmax(0,1fr)_380px]"
      >
        <div class="flex min-w-0 flex-col gap-4">
          <header>
            <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Feed</h1>
            <p class="mt-1 text-sm text-muted">
              Tudo junto, do mais novo pro mais antigo: quem você segue, suas comunidades e o feed
              geral.
            </p>
          </header>

          <!-- Feed × Comunidades (uma linha; dá pra dispensar) -->
          <p
            v-if="!explainerDismissed"
            class="-mt-1 flex items-start gap-2.5 rounded-xl border border-l-4 border-border border-l-pop bg-surface px-3.5 py-2.5 text-xs text-muted"
          >
            <i class="bi bi-info-circle mt-px text-pop-2" aria-hidden="true" />
            <span class="flex-1">
              <strong class="text-text">Feed</strong> mistura tudo o que chega pra você.
              <strong class="text-text">Comunidades</strong> são espaços de um curso, concurso ou
              tema, com regras e moderação —
              <RouterLink to="/comunidades" class="font-bold text-accent no-underline"
                >ver comunidades →</RouterLink
              >
            </span>
            <button
              type="button"
              class="-my-1 grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-text"
              aria-label="Entendi, esconder explicação"
              @click="dismissExplainer"
            >
              <i
                class="bi bi-x-lg text-[length:calc(10px*var(--font-scale,1))]"
                aria-hidden="true"
              />
            </button>
          </p>

          <!-- Abrir o "novo post" -->
          <section :class="[card, 'p-4']" aria-label="Nova publicação">
            <div class="flex items-center gap-3">
              <SocialAvatar :author="social.me" />
              <button
                type="button"
                class="min-w-0 flex-1 cursor-pointer truncate rounded-full border border-border bg-bg px-4 py-2.5 text-left text-sm text-muted transition hover:border-accent/50"
                @click="social.openComposer()"
              >
                {{
                  social.draft?.body.trim() ? 'Continuar rascunho…' : 'Qual é a sua dúvida hoje?'
                }}
              </button>
            </div>
            <div class="mt-3 flex flex-wrap gap-1">
              <button
                v-for="kind in QUICK"
                :key="kind"
                type="button"
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-muted transition hover:bg-surface-2 hover:text-text"
                @click="social.openComposer(kind)"
              >
                <i
                  :class="['bi', KIND_ICON_TONE[kind], POST_KINDS[kind].icon]"
                  aria-hidden="true"
                />
                {{ POST_KINDS[kind].label }}
              </button>
            </div>
          </section>

          <!-- Filtros (grudam no topo ao rolar) -->
          <div
            class="sticky top-[var(--app-header-h,101px)] z-20 -mx-2 flex gap-1 overflow-x-auto bg-bg/95 px-2 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="Filtrar publicações"
          >
            <button
              v-for="item in FILTERS"
              :key="item.id"
              type="button"
              role="tab"
              :aria-selected="filter === item.id"
              class="flex-none cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-bold transition"
              :class="
                filter === item.id
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-border text-muted hover:border-accent/50 hover:text-text'
              "
              @click="filter = item.id"
            >
              <span
                v-if="filter !== item.id && FILTER_DOT[item.id]"
                :class="[
                  'mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle',
                  FILTER_DOT[item.id],
                ]"
                aria-hidden="true"
              />{{ item.label }}
            </button>
          </div>
          <!-- Sem a coluna da direita (telas menores): hashtags numa faixa -->
          <ul
            v-if="trending.length"
            class="-mt-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none] xl:hidden [&::-webkit-scrollbar]:hidden"
            aria-label="Hashtags"
          >
            <li v-for="item in trending" :key="item.tag" class="flex-none">
              <button
                type="button"
                class="cursor-pointer rounded-full border px-2.5 py-1 text-xs font-bold transition"
                :class="
                  tag === item.tag
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-border text-muted hover:border-accent/50 hover:text-text'
                "
                :aria-pressed="tag === item.tag"
                @click="setTag(tag === item.tag ? null : item.tag)"
              >
                #{{ item.tag }}
              </button>
            </li>
          </ul>
          <div
            v-if="tag"
            class="flex items-center justify-between gap-3 rounded-[18px] border border-accent/30 bg-accent/6 px-4 py-3"
          >
            <p class="text-sm text-text">
              <i class="bi bi-hash text-accent" aria-hidden="true" />
              Publicações com <strong class="text-accent">#{{ tag }}</strong>
              <span class="text-muted">· {{ posts.length }}</span>
            </p>
            <button
              type="button"
              class="cursor-pointer text-xs font-bold text-accent hover:underline"
              @click="setTag(null)"
            >
              Limpar
            </button>
          </div>
          <p v-if="topic" class="-mt-1 flex items-center gap-2 text-xs text-muted">
            Assunto: <strong class="text-text">{{ topic }}</strong>
            <button
              type="button"
              class="cursor-pointer font-bold text-accent hover:underline"
              @click="topic = null"
            >
              limpar
            </button>
          </p>

          <LoadError
            v-if="social.failed.feed && !posts.length"
            message="Não foi possível carregar o feed agora."
            @retry="social.loadFeed()"
          />
          <PostSkeleton v-else-if="!social.ready.feed" />
          <ul v-else-if="posts.length" class="flex flex-col gap-4">
            <li v-for="post in posts" :key="post.id" class="post-item">
              <PostCard :post="post" @open="openPost(post.id)" />
            </li>
          </ul>
          <div v-else :class="[card, 'flex flex-col items-center gap-2 px-8 py-12 text-center']">
            <span
              class="grid h-14 w-14 place-items-center rounded-2xl bg-pop/20 text-pop-2"
              aria-hidden="true"
              ><i class="bi bi-chat-square-dots text-2xl"
            /></span>
            <p class="text-sm font-bold text-text">Nada por aqui com esse filtro.</p>
            <p class="text-xs text-muted">Que tal começar a conversa?</p>
            <button
              type="button"
              class="primary-button compact mt-2"
              @click="social.openComposer()"
            >
              <i class="bi bi-plus-lg" aria-hidden="true" /> Nova publicação
            </button>
          </div>
        </div>

        <!-- Lateral: fixa enquanto o feed rola (com rolagem própria se passar da tela) -->
        <aside
          class="hidden flex-col gap-4 [scrollbar-width:none] xl:sticky xl:top-[calc(var(--app-header-h,101px)_+_24px)] xl:flex xl:max-h-[calc(100dvh_-_var(--app-header-h,101px)_-_48px)] xl:overflow-y-auto [&::-webkit-scrollbar]:hidden"
        >
          <section
            v-if="trending.length || topicChips.length"
            :class="[card, 'p-5']"
            aria-labelledby="tags-title"
          >
            <h2 id="tags-title" class="text-sm font-extrabold text-text">Explorar</h2>
            <p
              class="mt-3 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
            >
              Hashtags
            </p>
            <ul class="mt-2 flex flex-wrap gap-1.5">
              <li v-for="item in trending" :key="item.tag">
                <button
                  type="button"
                  class="cursor-pointer rounded-full border px-2.5 py-1 text-xs font-bold transition"
                  :class="
                    tag === item.tag
                      ? 'border-accent bg-accent/10 text-accent'
                      : 'border-border text-muted hover:border-accent/50 hover:text-text'
                  "
                  :aria-pressed="tag === item.tag"
                  @click="setTag(tag === item.tag ? null : item.tag)"
                >
                  #{{ item.tag }} <span class="tabular-nums opacity-70">{{ item.count }}</span>
                </button>
              </li>
            </ul>
            <template v-if="topicChips.length">
              <p
                class="mt-4 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
              >
                Assuntos
              </p>
              <div class="mt-2 flex flex-wrap gap-1.5">
                <button
                  v-for="label in topicChips"
                  :key="label"
                  type="button"
                  class="cursor-pointer rounded-full border px-2.5 py-1 text-xs font-bold transition"
                  :class="
                    topic === label
                      ? 'border-accent bg-accent/10 text-accent'
                      : 'border-border text-muted hover:border-accent/50 hover:text-text'
                  "
                  :aria-pressed="topic === label"
                  @click="toggleTopic(label)"
                >
                  {{ label }}
                </button>
              </div>
            </template>
          </section>

          <section v-if="suggestions.length" :class="[card, 'p-5']" aria-labelledby="who-title">
            <div class="flex items-baseline justify-between gap-2">
              <h2 id="who-title" class="text-sm font-extrabold text-text">Quem seguir</h2>
              <button
                type="button"
                class="cursor-pointer text-xs font-bold text-accent hover:underline"
                @click="social.openPeople(undefined, 'sugestoes')"
              >
                Ver mais →
              </button>
            </div>
            <ul class="mt-3 space-y-3">
              <li v-for="item in suggestions" :key="item.person.id">
                <PersonRow :person="item.person" compact />
              </li>
            </ul>
          </section>

          <section :class="[card, 'p-5']" aria-labelledby="guide-title">
            <h2 id="guide-title" class="text-sm font-extrabold text-text">Combinados</h2>
            <ul class="mt-3 space-y-2 text-xs text-muted">
              <li class="flex gap-2">
                <i class="bi bi-lightbulb mt-px text-pop-2" aria-hidden="true" />
                Explique o raciocínio, não só a resposta — aqui a ideia é aprender, não passar.
              </li>
              <li class="flex gap-2">
                <i class="bi bi-heart mt-px text-grow" aria-hidden="true" />
                Sem zoar a dúvida de ninguém. Todo mundo começou do zero.
              </li>
              <li class="flex gap-2">
                <i class="bi bi-shield-check mt-px text-accent-2" aria-hidden="true" />
                Nada de dados pessoais. Viu algo errado? Use "Denunciar" no ⋯.
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
    <!-- Caixas de conversa: só no feed -->
    <ChatDock />
  </div>
</template>
