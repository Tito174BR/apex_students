<script setup lang="ts">
// Comunidades: espaços públicos por curso, concurso ou tema. Lista as suas,
// as sugeridas pro seu objetivo e todas. Dados do backend social.
import { onMounted, computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useGroupsStore } from '@/stores/groups'
import { useOnboardingStore } from '@/stores/onboarding'
import type { Community } from '@/types/social'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import LoadError from '@/components/ui/LoadError.vue'
import CreateCommunityModal from '@/components/app/groups/CreateCommunityModal.vue'

const groups = useGroupsStore()
onMounted(() => void groups.loadCommunities())
const onboarding = useOnboardingStore()
const search = ref('')
const creating = ref(false)

const myGoals = computed(() => onboarding.objectives.map((o) => o.goal as string))

function matches(c: Community): boolean {
  const term = search.value.trim().toLowerCase()
  return !term || c.name.toLowerCase().includes(term) || c.description.toLowerCase().includes(term)
}

const blocks = computed(() =>
  [
    { id: 'mine', title: 'Suas comunidades', list: groups.myCommunities.filter(matches) },
    {
      id: 'suggested',
      title: 'Pro seu objetivo',
      list: groups.suggestedCommunities(myGoals.value).filter(matches),
    },
    {
      id: 'all',
      title: 'Todas',
      list: groups.communities.filter(
        (c) =>
          matches(c) &&
          !groups.isCommunityMember(c.id) &&
          !groups.suggestedCommunities(myGoals.value).includes(c),
      ),
    },
  ].filter((b) => b.list.length || b.id === 'mine'),
)

const fmt = new Intl.NumberFormat('pt-BR', { notation: 'compact' })
const card = 'rounded-[18px] border border-border bg-surface'
</script>

<template>
  <div class="mx-auto flex max-w-4xl flex-col gap-6">
    <header>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Comunidades</h1>
        <button
          type="button"
          class="primary-button compact"
          data-testid="community-create"
          @click="creating = true"
        >
          <i class="bi bi-plus-lg" aria-hidden="true" /> Criar comunidade
        </button>
      </div>
      <p class="mt-1 text-sm text-muted">
        Cada comunidade é um espaço de um curso, concurso ou tema, com regras e moderação próprias —
        lá dentro você vê só aquele assunto. O que você acompanha aqui também chega no seu
        <RouterLink to="/feed" class="font-bold text-accent no-underline">Feed</RouterLink>, que
        junta tudo numa linha do tempo só.
      </p>
    </header>

    <label class="relative block">
      <span class="sr-only">Buscar comunidades</span>
      <i
        class="bi bi-search pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm text-muted"
        aria-hidden="true"
      />
      <input
        v-model="search"
        type="search"
        class="w-full rounded-xl border border-border bg-surface py-2.5 pr-3.5 pl-10 text-sm text-text transition outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
        placeholder="Buscar comunidade"
      />
    </label>

    <section v-for="block in blocks" :key="block.id" :aria-labelledby="`${block.id}-title`">
      <h2 :id="`${block.id}-title`" class="mb-3 text-base font-extrabold text-text">
        {{ block.title }}
      </h2>
      <LoadError
        v-if="groups.failed.communities && !block.list.length"
        compact
        message="Não foi possível carregar os comunidades agora."
        @retry="groups.retry()"
      />
      <div
        v-else-if="!groups.loaded"
        class="grid gap-4 sm:grid-cols-2"
        role="status"
        aria-busy="true"
      >
        <span class="sr-only">Carregando comunidades…</span>
        <SkeletonBlock v-for="n in 2" :key="n" tone="surface" class="h-36 rounded-[18px]" />
      </div>
      <ul v-else-if="block.list.length" class="grid gap-4 sm:grid-cols-2">
        <li v-for="community in block.list" :key="community.id" :class="[card, 'flex gap-4 p-5']">
          <RouterLink
            :to="`/c/${community.slug}`"
            class="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-pop/20 text-2xl text-pop-2 no-underline"
            :aria-label="community.name"
          >
            <i :class="['bi', community.icon]" aria-hidden="true" />
          </RouterLink>
          <div class="min-w-0 flex-1">
            <RouterLink
              :to="`/c/${community.slug}`"
              class="block truncate text-sm font-extrabold text-text no-underline hover:underline"
              >{{ community.name }}</RouterLink
            >
            <p class="text-xs text-muted">
              {{ fmt.format(groups.communityMembers(community)) }} membros
            </p>
            <p class="mt-2 line-clamp-2 text-sm text-muted">{{ community.description }}</p>
            <button
              type="button"
              class="mt-3 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition"
              :class="
                groups.isCommunityMember(community.id)
                  ? 'border border-border text-text hover:border-danger/50 hover:text-danger'
                  : 'bg-accent text-on-accent hover:brightness-110'
              "
              :aria-pressed="groups.isCommunityMember(community.id)"
              @click="
                groups.isCommunityMember(community.id)
                  ? groups.leaveCommunity(community.id)
                  : groups.joinCommunity(community.id)
              "
            >
              {{ groups.isCommunityMember(community.id) ? 'Participando' : 'Participar' }}
            </button>
          </div>
        </li>
      </ul>
      <p v-else :class="[card, 'border-dashed px-6 py-6 text-center text-sm text-muted']">
        Você ainda não participa de nenhuma comunidade.
      </p>
    </section>
    <CreateCommunityModal v-model:open="creating" />
  </div>
</template>
