<script setup lang="ts">
// Página de uma comunidade (/c/:slug): publicações dela com filtros, regras e
// moderação. Pública: qualquer um lê; publicar pede participar.
import ReportSpaceModal from '@/components/app/groups/ReportSpaceModal.vue'
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import CreateGroupModal from '@/components/app/groups/CreateGroupModal.vue'
import GroupCard from '@/components/app/groups/GroupCard.vue'
import PersonRow from '@/components/app/social/PersonRow.vue'
import PostCard from '@/components/app/social/PostCard.vue'
import SocialAvatar from '@/components/app/social/SocialAvatar.vue'
import PostSkeleton from '@/components/ui/PostSkeleton.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import { usePostModal } from '@/composables/usePostModal'
import { useGroupsStore } from '@/stores/groups'
import { useSocialStore, type FeedFilter } from '@/stores/social'
import type { PostPlace, SocialPerson } from '@/types/social'
import LoadError from '@/components/ui/LoadError.vue'

const route = useRoute()
const groups = useGroupsStore()
const social = useSocialStore()
const { openPost } = usePostModal()

const community = computed(() => groups.communityBySlug(String(route.params.slug)))
// Publicações e grupos da comunidade vêm do backend ao abrir.
watch(
  () => community.value?.id,
  (id) => {
    if (!id) return
    void social.loadPlacePosts({ type: 'community', id })
    void groups.loadGroups()
  },
  { immediate: true },
)
const isMember = computed(() => !!community.value && groups.isCommunityMember(community.value.id))
const reporting = ref(false)
const place = computed<PostPlace | null>(() =>
  community.value ? { type: 'community', id: community.value.id } : null,
)
const filter = ref<FeedFilter>('all')

// Abas: publicações da comunidade ou grupos de estudo dentro dela (?aba=grupos).
const router = useRouter()
const section = computed(() => (route.query.aba === 'grupos' ? 'grupos' : 'publicacoes'))
function setSection(id: 'publicacoes' | 'grupos'): void {
  const query = { ...route.query }
  if (id === 'grupos') query.aba = 'grupos'
  else delete query.aba
  void router.replace({ query })
}
const communityGroups = computed(() =>
  community.value ? groups.groupsInCommunity(community.value.id) : [],
)
const creatingGroup = ref(false)
const posts = computed(() => (place.value ? social.postsIn(place.value, filter.value) : []))
const moderators = computed(() =>
  (community.value?.moderators ?? [])
    .map((id) => social.personById(id))
    .filter((p): p is SocialPerson => !!p),
)

const FILTERS: { id: FeedFilter; label: string }[] = [
  { id: 'all', label: 'Tudo' },
  { id: 'duvida', label: 'Dúvidas' },
  { id: 'unanswered', label: 'Sem resposta' },
  { id: 'material', label: 'Materiais' },
  { id: 'discussao', label: 'Discussões' },
]

function toggleMembership(): void {
  if (!community.value) return
  if (isMember.value) groups.leaveCommunity(community.value.id)
  else groups.joinCommunity(community.value.id)
}

const fmt = new Intl.NumberFormat('pt-BR')
const card = 'rounded-[18px] border border-border bg-surface'
</script>

<template>
  <div
    v-if="!community && !groups.loaded"
    class="mx-auto grid max-w-[1128px] grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]"
    role="status"
    aria-busy="true"
  >
    <span class="sr-only">Carregando comunidade…</span>
    <div class="flex flex-col gap-4">
      <SkeletonBlock tone="surface" class="h-44 rounded-[18px]" />
      <PostSkeleton :count="2" />
    </div>
    <SkeletonBlock tone="surface" class="hidden h-64 rounded-[18px] lg:block" />
  </div>

  <LoadError
    v-else-if="!community && groups.failed.communities"
    class="mx-auto max-w-lg"
    message="Não foi possível carregar essa comunidade agora."
    @retry="groups.retry()"
  />
  <div
    v-else-if="!community"
    class="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-[18px] border border-border bg-surface px-8 py-12 text-center"
  >
    <i class="bi bi-globe2 text-3xl text-accent" aria-hidden="true" />
    <h1 class="text-xl font-extrabold text-text">Comunidade não encontrada</h1>
    <RouterLink to="/comunidades" class="primary-button compact mt-2">Ver comunidades</RouterLink>
  </div>

  <div
    v-else
    class="mx-auto grid max-w-[1128px] grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]"
  >
    <div class="flex min-w-0 flex-col gap-4">
      <section :class="[card, 'p-5 sm:p-6']" aria-labelledby="community-name">
        <div class="flex flex-wrap items-center gap-4">
          <span
            class="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-pop/20 text-3xl text-pop-2"
            aria-hidden="true"
          >
            <i :class="['bi', community.icon]" />
          </span>
          <div class="min-w-0 flex-1">
            <h1 id="community-name" class="text-2xl font-extrabold tracking-[-0.03em] text-text">
              {{ community.name }}
            </h1>
            <p class="text-sm text-muted">
              {{ fmt.format(groups.communityMembers(community)) }} membros · comunidade aberta
            </p>
          </div>
          <button
            type="button"
            class="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm font-bold text-muted transition hover:border-danger/50 hover:text-danger"
            aria-label="Denunciar comunidade"
            title="Denunciar comunidade"
            data-testid="community-report"
            @click="reporting = true"
          >
            <i class="bi bi-flag" aria-hidden="true" />
            <span class="hidden sm:inline"> Denunciar</span>
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-lg px-4 py-2 text-sm font-bold transition"
            :class="
              isMember
                ? 'border border-border text-text hover:border-danger/50 hover:text-danger'
                : 'bg-accent text-on-accent hover:brightness-110'
            "
            :aria-pressed="isMember"
            @click="toggleMembership"
          >
            {{ isMember ? 'Participando' : 'Participar' }}
          </button>
        </div>
        <p class="mt-4 text-sm text-text">{{ community.description }}</p>
      </section>

      <!-- Abas da comunidade -->
      <div
        class="flex gap-1 border-b border-border"
        role="tablist"
        aria-label="Seções da comunidade"
      >
        <button
          v-for="item in [
            { id: 'publicacoes', label: 'Publicações', icon: 'bi-collection' },
            {
              id: 'grupos',
              label: `Grupos · ${communityGroups.length}`,
              icon: 'bi-person-workspace',
            },
          ] as const"
          :key="item.id"
          type="button"
          role="tab"
          :aria-selected="section === item.id"
          class="relative flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm font-semibold transition"
          :class="
            section === item.id
              ? 'text-text after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent'
              : 'text-muted hover:text-text'
          "
          @click="setSection(item.id)"
        >
          <i :class="['bi', item.icon]" aria-hidden="true" /> {{ item.label }}
        </button>
      </div>

      <!-- Grupos da comunidade -->
      <template v-if="section === 'grupos'">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-sm text-muted">
            Grupos pequenos de quem estuda {{ community.name }} — com mural e chat próprios.
          </p>
          <button
            v-if="isMember"
            type="button"
            class="primary-button compact"
            @click="creatingGroup = true"
          >
            <i class="bi bi-plus-lg" aria-hidden="true" /> Criar grupo aqui
          </button>
          <button
            v-else
            type="button"
            class="cursor-pointer text-sm font-bold text-accent hover:underline"
            @click="toggleMembership"
          >
            Participe pra criar um grupo
          </button>
        </div>
        <ul v-if="communityGroups.length" class="grid gap-4 sm:grid-cols-2">
          <li v-for="group in communityGroups" :key="group.id">
            <GroupCard :group="group" :show-community="false" />
          </li>
        </ul>
        <div v-else :class="[card, 'px-6 py-10 text-center text-sm text-muted']">
          Ainda não há grupos nesta comunidade.
        </div>
        <CreateGroupModal v-model:open="creatingGroup" :community-id="community.id" />
      </template>

      <template v-else>
        <!-- Publicar -->
        <section v-if="isMember" :class="[card, 'p-4']" aria-label="Publicar na comunidade">
          <div class="flex items-center gap-3">
            <SocialAvatar :author="social.me" />
            <button
              type="button"
              class="min-w-0 flex-1 cursor-pointer truncate rounded-full border border-border bg-bg px-4 py-2.5 text-left text-sm text-muted transition hover:border-accent/50"
              @click="social.openComposer(undefined, place)"
            >
              Publicar em {{ community.name }}…
            </button>
          </div>
        </section>
        <p
          v-else
          class="rounded-[18px] border border-dashed border-border px-4 py-3 text-sm text-muted"
        >
          <button
            type="button"
            class="cursor-pointer font-bold text-accent hover:underline"
            @click="toggleMembership"
          >
            Participe
          </button>
          pra publicar aqui.
        </p>

        <div
          class="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
            {{ item.label }}
          </button>
        </div>

        <LoadError
          v-if="place && social.failed[`place:${place.type}:${place.id}`] && !posts.length"
          message="Não foi possível carregar as publicações agora."
          @retry="place && social.loadPlacePosts(place)"
        />
        <PostSkeleton
          v-else-if="place && !social.ready[`place:${place.type}:${place.id}`]"
          :count="2"
        />
        <ul v-else-if="posts.length" class="flex flex-col gap-4">
          <li v-for="post in posts" :key="post.id" class="post-item">
            <PostCard :post="post" hide-place @open="openPost(post.id)" />
          </li>
        </ul>
        <div v-else :class="[card, 'px-6 py-10 text-center text-sm text-muted']">
          Nenhuma publicação com esse filtro ainda.
        </div>
      </template>
    </div>

    <aside class="flex flex-col gap-4">
      <section :class="[card, 'p-5']" aria-labelledby="rules-title">
        <h2 id="rules-title" class="text-sm font-extrabold text-text">Regras</h2>
        <ol class="mt-3 list-decimal space-y-2 pl-4 text-xs text-muted">
          <li v-for="rule in community.rules" :key="rule">{{ rule }}</li>
          <li>
            Respeito sempre. Viu algo errado na comunidade? Use "Denunciar" no topo da página.
          </li>
        </ol>
      </section>
      <section v-if="moderators.length" :class="[card, 'p-5']" aria-labelledby="mods-title">
        <h2 id="mods-title" class="text-sm font-extrabold text-text">Moderação</h2>
        <ul class="mt-3 space-y-3">
          <li v-for="person in moderators" :key="person.id">
            <PersonRow :person="person" compact />
          </li>
        </ul>
      </section>
      <RouterLink to="/comunidades" class="text-center text-xs font-bold text-accent no-underline">
        ← Todas as comunidades
      </RouterLink>
    </aside>
    <ReportSpaceModal
      v-if="community"
      v-model:open="reporting"
      kind="community"
      :id="community.id"
      :name="community.name"
    />
  </div>
</template>
