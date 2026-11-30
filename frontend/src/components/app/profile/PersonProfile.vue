<script setup lang="ts">
import BetaBadge from '@/components/app/BetaBadge.vue'
import FounderBadge from '@/components/app/FounderBadge.vue'
// Perfil de outra pessoa (/u/:handle). Perfil "só seguidores" ou privado
// mostra só o cabeçalho pra quem não segue. Quem vê o quê será regra do
// backend (core/social); a tela só mostra o que ele devolve.
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import FollowButton from '@/components/app/social/FollowButton.vue'
import PostCard from '@/components/app/social/PostCard.vue'
import RankBadge from '@/components/app/social/RankBadge.vue'
import SocialAvatar from '@/components/app/social/SocialAvatar.vue'
import { usePostModal } from '@/composables/usePostModal'
import { goalIcon } from '@/stores/onboarding'
import { useSocialStore } from '@/stores/social'
import { useMessagesStore } from '@/stores/messages'
import { useUiStore } from '@/stores/ui'
import { coverStyle } from '@/lib/profileCovers'
import type { SocialPerson } from '@/types/social'

const props = defineProps<{ person: SocialPerson }>()

const social = useSocialStore()
const messages = useMessagesStore()
const ui = useUiStore()
const router = useRouter()
const { openPost } = usePostModal()

const visible = computed(() => social.canSeeProfile(props.person))
const posts = computed(() => social.postsBy(props.person.id))
const count = (list: { people: unknown[]; me: boolean }) => list.people.length + (list.me ? 1 : 0)
// Contagens do backend; a lista abre no modal (carregada sob demanda).
const followersCount = computed(
  () => props.person.followersCount ?? count(social.followersListOf(props.person.id)),
)
const followingCount = computed(
  () => props.person.followingCount ?? count(social.followingListOf(props.person.id)),
)
const isFriend = computed(() => social.friends.some((p) => p.id === props.person.id))

async function openConversation(): Promise<void> {
  const conv = await messages.openWith(props.person.id)
  if (conv) void router.push(`/mensagens/${conv.id}`)
}

async function share(): Promise<void> {
  const url = `${window.location.origin}/u/${props.person.handle}`
  try {
    await navigator.clipboard.writeText(url)
    ui.toast('Link do perfil copiado')
  } catch {
    ui.toast(url)
  }
}

const card = 'rounded-[18px] border border-border bg-surface'
const cardTitle = 'text-base font-extrabold text-text'
</script>

<template>
  <div
    class="mx-auto grid max-w-[1128px] grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]"
  >
    <div class="flex min-w-0 flex-col gap-4">
      <section :class="[card, 'overflow-hidden']" aria-labelledby="person-name">
        <div class="h-32 sm:h-44" :style="coverStyle('theme')" />
        <div class="px-5 pb-5 sm:px-7 sm:pb-6">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <SocialAvatar
              :author="person"
              size="xl"
              class="relative z-10 -mt-12 ring-4 ring-surface sm:-mt-16"
            />
            <div class="flex gap-2 pt-3">
              <FollowButton :person="person" size="md" />
              <button
                type="button"
                class="inline-flex items-center gap-2 rounded-lg border border-border px-3 text-sm font-bold transition"
                :class="
                  messages.canMessage(person.id) || messages.withPerson(person.id)
                    ? 'cursor-pointer text-text hover:bg-surface-2'
                    : 'cursor-not-allowed text-muted'
                "
                :disabled="!messages.canMessage(person.id) && !messages.withPerson(person.id)"
                :title="
                  messages.canMessage(person.id)
                    ? 'Enviar mensagem'
                    : 'Só amigos (vocês se seguem) trocam mensagens'
                "
                @click="openConversation"
              >
                <i class="bi bi-chat-left-text" aria-hidden="true" />
                <span class="hidden sm:inline">Mensagem</span>
              </button>
              <button
                type="button"
                class="grid w-10 cursor-pointer place-items-center rounded-lg border border-border text-text transition hover:bg-surface-2"
                aria-label="Compartilhar perfil"
                @click="share"
              >
                <i class="bi bi-share" aria-hidden="true" />
              </button>
            </div>
          </div>

          <h1
            id="person-name"
            class="mt-3 flex flex-wrap items-center gap-2 text-2xl font-extrabold tracking-[-0.03em] text-text sm:text-[length:calc(28px*var(--font-scale,1))]"
          >
            {{ person.name }}
            <FounderBadge v-if="person.founder" />
            <BetaBadge v-else-if="person.beta" />
            <span
              v-if="person.risk"
              class="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-400/10 px-2.5 py-0.5 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-amber-500 uppercase"
              title="Esta conta tem registros recentes de violação das regras de uso. Cuidado ao compartilhar informações."
              data-testid="risk-badge"
            >
              <i class="bi bi-exclamation-triangle-fill" aria-hidden="true" />
              Sinais de risco
            </span>
            <i
              v-if="person.visibility !== 'public'"
              class="bi bi-lock text-lg text-muted"
              :aria-label="person.visibility === 'private' ? 'Perfil privado' : 'Só seguidores'"
            />
          </h1>
          <p class="text-sm font-semibold text-muted">
            @{{ person.handle.replace(/-(\d+)$/, '')
            }}<span class="text-muted/70">#{{ person.handle.split('-').pop() }}</span>
            <span
              v-if="isFriend"
              class="ml-1 rounded bg-accent/10 px-1.5 py-px text-[length:calc(11px*var(--font-scale,1))] font-bold text-accent"
              >Amigos</span
            >
            <span
              v-else-if="social.followsMe(person.id)"
              class="ml-1 rounded bg-surface-2 px-1.5 py-px text-[length:calc(11px*var(--font-scale,1))] font-bold text-muted"
              >Segue você</span
            >
          </p>
          <p
            v-if="person.headline"
            class="mt-2 text-[length:calc(15px*var(--font-scale,1))] text-text"
          >
            {{ person.headline }}
          </p>
          <RankBadge :rank="person.rank" class="mt-2" />

          <div v-if="visible" class="mt-3 flex flex-wrap items-center gap-2">
            <span
              v-for="goal in person.goals"
              :key="goal.label"
              class="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-xs font-bold text-text"
            >
              <i :class="['bi text-accent', goalIcon(goal.goal)]" aria-hidden="true" />
              {{ goal.label }}
            </span>
          </div>

          <p class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            <button
              type="button"
              class="cursor-pointer text-muted hover:underline"
              @click="social.openPeople(person.id, 'seguidores')"
            >
              <strong class="text-text tabular-nums">{{ followersCount }}</strong>
              seguidores
            </button>
            <button
              type="button"
              class="cursor-pointer text-muted hover:underline"
              @click="social.openPeople(person.id, 'seguindo')"
            >
              <strong class="text-text tabular-nums">{{ followingCount }}</strong>
              seguindo
            </button>
          </p>
        </div>
      </section>

      <!-- Fechado pra quem não segue -->
      <section
        v-if="!visible"
        :class="[card, 'flex flex-col items-center gap-2 px-8 py-10 text-center']"
      >
        <i class="bi bi-lock text-3xl text-muted" aria-hidden="true" />
        <p class="text-sm font-bold text-text">
          {{
            person.visibility === 'private' ? 'Este perfil é privado' : 'Perfil só pra seguidores'
          }}
        </p>
        <p class="max-w-sm text-xs text-muted">
          {{
            social.followState(person.id) === 'requested'
              ? 'Seu pedido foi enviado. Quando aceitarem, você vê as publicações e a atividade.'
              : 'Peça pra seguir pra ver as publicações e a atividade.'
          }}
        </p>
      </section>

      <template v-else>
        <section v-if="person.bio" :class="[card, 'p-5 sm:p-7']" aria-labelledby="person-about">
          <h2 id="person-about" :class="cardTitle">Sobre</h2>
          <p class="mt-3 text-sm leading-relaxed whitespace-pre-line text-text">
            {{ person.bio }}
          </p>
        </section>

        <section :class="[card, 'p-5 sm:p-7']" aria-labelledby="person-posts">
          <h2 id="person-posts" :class="cardTitle">Publicações</h2>
          <ul v-if="posts.length" class="mt-4 flex flex-col gap-3">
            <li v-for="post in posts" :key="post.id">
              <PostCard :post="post" @open="openPost(post.id)" />
            </li>
          </ul>
          <p v-else class="mt-3 text-sm text-muted">Nenhuma publicação ainda.</p>
        </section>
      </template>
    </div>

    <aside class="flex flex-col gap-4">
      <section :class="[card, 'p-5']" aria-labelledby="person-rank">
        <h2 id="person-rank" class="text-sm font-extrabold text-text">Ranking</h2>
        <RankBadge :rank="person.rank" size="card" class="mt-4" />
      </section>
      <section :class="[card, 'p-5']" aria-labelledby="more-people">
        <h2 id="more-people" class="text-sm font-extrabold text-text">Outras pessoas</h2>
        <ul class="mt-3 space-y-3">
          <li
            v-for="other in social.people.filter((p) => p.id !== person.id).slice(0, 4)"
            :key="other.id"
          >
            <RouterLink
              :to="`/u/${other.handle}`"
              class="flex items-center gap-2.5 text-sm no-underline"
            >
              <SocialAvatar :author="other" size="sm" />
              <span class="min-w-0">
                <span class="block truncate font-bold text-text hover:underline">{{
                  other.name
                }}</span>
                <span class="block truncate text-xs text-muted">{{ other.headline }}</span>
              </span>
            </RouterLink>
          </li>
        </ul>
        <button
          type="button"
          class="mt-4 cursor-pointer text-xs font-bold text-accent hover:underline"
          @click="social.openPeople(undefined, 'sugestoes')"
        >
          Ver sugestões →
        </button>
      </section>
    </aside>
  </div>
</template>
