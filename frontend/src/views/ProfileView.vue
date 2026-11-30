<script setup lang="ts">
import BetaBadge from '@/components/app/BetaBadge.vue'
import FounderBadge from '@/components/app/FounderBadge.vue'
// Perfil público do estudante, no molde do LinkedIn com o tema do app. As
// conquistas e as estatísticas vêm do backend (core/social/achievements.ts e
// core/study/progress-summary.ts); os perfis de outras pessoas vêm do backend
// social (PersonProfile).
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import ProfileEditModal from '@/components/app/profile/ProfileEditModal.vue'
import ImagePickerButton from '@/components/app/ImagePickerButton.vue'
import UploadOverlay from '@/components/app/UploadOverlay.vue'
import { useImageReady } from '@/composables/useImageReady'
import PostCard from '@/components/app/social/PostCard.vue'
import PersonProfile from '@/components/app/profile/PersonProfile.vue'
import RankBadge from '@/components/app/social/RankBadge.vue'
import { usePostModal } from '@/composables/usePostModal'
import PostSkeleton from '@/components/ui/PostSkeleton.vue'
import LoadError from '@/components/ui/LoadError.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import { ME_ID, useSocialStore } from '@/stores/social'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { useOnboardingStore, goalIcon } from '@/stores/onboarding'
import { useLearningStore } from '@/stores/learning'
import { useProgressSummary } from '@/composables/useProgressSummary'
import { useMyRank } from '@/composables/useMyRank'
import { api } from '@/lib/api'
import { getInitials } from '@/lib/avatar'
import { coverBackground } from '@/lib/profileCovers'
import { relativeTime } from '@/lib/relativeTime'
import type { Achievement, ProfileVisibility, PublicProfile } from '@/types/api'

const route = useRoute()
const auth = useAuthStore()
const onboarding = useOnboardingStore()
const learning = useLearningStore()
const progress = useProgressSummary()
const social = useSocialStore()
const { openPost } = usePostModal()
const myPosts = computed(() => social.myPosts.slice(0, 3))
// /u/:handle de outra pessoa (carregada do backend social).
const otherPerson = computed(() =>
  !isOwn.value && typeof route.params.handle === 'string'
    ? social.personByHandle(route.params.handle)
    : null,
)

const EMPTY_PROFILE: PublicProfile = {
  headline: '',
  bio: '',
  links: [],
  visibility: 'public',
  cover: 'theme',
}

const user = computed(() => auth.user)
const handle = computed(() =>
  user.value ? `${user.value.username}-${user.value.discriminator}` : null,
)
// /perfil é sempre o próprio; /u/:handle só existe se for o seu (por enquanto).
const isOwn = computed(() => !route.params.handle || route.params.handle === handle.value)
// Perfil de outra pessoa vem do backend (com o que você pode ver dele).
const loadingPerson = ref(false)
watch(
  () => route.params.handle,
  async (handle) => {
    if (typeof handle !== 'string' || isOwn.value) return
    loadingPerson.value = true
    await social.loadPerson(handle)
    loadingPerson.value = false
  },
  { immediate: true },
)
// Seu perfil público vem do backend social (o mesmo que outras pessoas veem).
const profile = computed<PublicProfile>(() => social.myProfile ?? EMPTY_PROFILE)
const name = computed(() => user.value?.name || onboarding.answers.name || 'Estudante')
const initials = computed(() => getInitials(name.value))

const goals = computed(() =>
  onboarding.objectives.map((objective, index) => ({
    id: objective.id,
    label: onboarding.objectiveLabel(objective),
    icon: goalIcon(objective.goal),
    primary: index === 0,
  })),
)

const VISIBILITY: Record<ProfileVisibility, { label: string; icon: string; hint: string }> = {
  public: { label: 'Público', icon: 'bi-globe2', hint: 'Qualquer pessoa com o link pode ver.' },
  followers: {
    label: 'Seguidores',
    icon: 'bi-people',
    hint: 'Só seguidores aprovados poderão ver.',
  },
  private: { label: 'Privado', icon: 'bi-lock', hint: 'Só você vê este perfil.' },
}

// --- Estatísticas e conquistas -------------------------------------------------
const achievements = ref<Achievement[]>([])
const achievementsFailed = ref(false)

// Ranking (elo estilo LoL) calculado pelo backend.
const { rank, load: loadRank } = useMyRank()

async function load(): Promise<void> {
  if (!isOwn.value) return
  void loadRank()
  await progress.load()
  const summary = progress.summary.value
  if (!summary) {
    achievementsFailed.value = true
    return
  }
  try {
    const response = await api.getAchievements({
      sessions: summary.sessions,
      totalMinutes: summary.totalMinutes,
      bestStreak: summary.bestStreak,
      masteredTopics: summary.statusCounts.MASTERED,
      questions: summary.questions,
      errorsLogged: learning.errorLog.length,
    })
    achievements.value = response.items
    achievementsFailed.value = false
  } catch {
    achievementsFailed.value = true
  }
}

onMounted(load)
watch(() => route.params.handle, load)

const unlocked = computed(() => achievements.value.filter((a) => a.unlocked).length)
// Desbloqueadas primeiro; entre as bloqueadas, as mais perto da meta.
const sortedAchievements = computed(() =>
  [...achievements.value].sort(
    (a, b) => Number(b.unlocked) - Number(a.unlocked) || b.progress - a.progress,
  ),
)

const stats = computed(() => {
  const s = progress.summary.value
  if (!s) return []
  return [
    {
      label: 'Horas de estudo',
      value: (s.totalMinutes / 60).toFixed(s.totalMinutes < 600 ? 1 : 0),
      icon: 'bi-stopwatch',
    },
    { label: 'Sessões', value: String(s.sessions), icon: 'bi-check2-circle', tone: 'text-grow' },
    { label: 'Maior sequência', value: `${s.bestStreak}d`, icon: 'bi-fire', tone: 'text-pop-2' },
    {
      label: 'Dominados',
      value: String(s.statusCounts.MASTERED),
      icon: 'bi-trophy',
      tone: 'text-pop-2',
    },
  ]
})

const recentActivity = computed(() =>
  [...learning.history]
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    .slice(0, 5)
    .map((record) => ({ record, topic: learning.topics[record.topicId] })),
)

// --- Links ------------------------------------------------------------------------
function linkIcon(url: string): string {
  const host = hostOf(url)
  if (host.includes('github.')) return 'bi-github'
  if (host.includes('linkedin.')) return 'bi-linkedin'
  if (host.includes('youtube.') || host === 'youtu.be') return 'bi-youtube'
  if (host.includes('instagram.')) return 'bi-instagram'
  if (host === 'x.com' || host.includes('twitter.')) return 'bi-twitter-x'
  return 'bi-link-45deg'
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

// --- Ações -----------------------------------------------------------------------
const editing = ref(false)
// Toast global: fica acima dos modais (o de edição do perfil inclusive).
const ui = useUiStore()
function showToast(message: string): void {
  ui.toast(message)
}

async function onSaved(
  updated: PublicProfile,
  images: { avatarUrl: string | null; coverUrl: string | null },
): Promise<void> {
  const result = await social.saveMyProfile({ ...updated, ...images })
  if (!result.ok) {
    showToast(result.error)
    return
  }
  editing.value = false
  showToast('Perfil atualizado')
}

// Carregamento: preparando (recorte/pré-checagem) ou enviando (moderação no servidor), e a
// imagem nova baixando depois de salva.
const preparing = ref({ cover: false, avatar: false })
const saving = ref({ cover: false, avatar: false })
const coverReady = useImageReady(() => user.value?.coverUrl)
const avatarReady = useImageReady(() => user.value?.avatarUrl)

async function setCover(url: string | null): Promise<void> {
  saving.value.cover = true
  const result = await social.saveMyProfile({ coverUrl: url })
  saving.value.cover = false
  showToast(result.ok ? (url ? 'Capa atualizada' : 'Capa removida') : result.error)
}

async function setAvatar(url: string): Promise<void> {
  saving.value.avatar = true
  const result = await social.saveMyProfile({ avatarUrl: url })
  saving.value.avatar = false
  showToast(result.ok ? 'Foto atualizada' : result.error)
}

async function share(): Promise<void> {
  if (!handle.value) return
  const url = `${window.location.origin}/u/${handle.value}`
  try {
    await navigator.clipboard.writeText(url)
    showToast('Link do perfil copiado')
  } catch {
    showToast(url)
  }
}

const card = 'rounded-[18px] border border-border bg-surface'
const cardTitle = 'text-base font-extrabold text-text'
</script>

<template>
  <PersonProfile v-if="otherPerson" :person="otherPerson" />
  <div
    v-else-if="!isOwn && loadingPerson"
    class="mx-auto flex max-w-[1128px] flex-col gap-4"
    role="status"
    aria-busy="true"
  >
    <span class="sr-only">Carregando perfil…</span>
    <div class="overflow-hidden rounded-[18px] border border-border bg-surface">
      <SkeletonBlock class="h-36 rounded-none sm:h-48" />
      <div class="flex items-end gap-4 px-6 pb-6">
        <SkeletonBlock class="-mt-10 h-24 w-24 shrink-0 rounded-full border-4 border-surface" />
        <div class="flex-1 space-y-2 pb-1">
          <SkeletonBlock class="h-5 w-48" />
          <SkeletonBlock class="h-3.5 w-32" />
        </div>
      </div>
    </div>
    <PostSkeleton :count="2" />
  </div>

  <LoadError
    v-else-if="!isOwn && social.failed[`person:${route.params.handle}`]"
    class="mx-auto max-w-lg"
    message="Não foi possível carregar esse perfil agora."
    @retry="social.loadPerson(String(route.params.handle))"
  />

  <!-- Perfil de outra pessoa que não existe (ou não está visível) -->
  <div
    v-else-if="!isOwn"
    class="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-[18px] border border-border bg-surface px-8 py-12 text-center"
  >
    <i class="bi bi-person-x text-3xl text-accent" aria-hidden="true" />
    <h1 class="text-xl font-extrabold text-text">Perfil não encontrado</h1>
    <p class="text-sm text-muted">Esse @usuário não existe ou o perfil não está disponível.</p>
    <RouterLink to="/perfil" class="primary-button compact mt-2">Ver meu perfil</RouterLink>
  </div>

  <LoadError
    v-else-if="social.failed.me && !social.myProfile"
    class="mx-auto max-w-lg"
    message="Não foi possível carregar seu perfil agora."
    @retry="social.loadMe()"
  />
  <div
    v-else-if="!social.myProfile"
    class="mx-auto flex max-w-[1128px] flex-col gap-4"
    role="status"
    aria-busy="true"
  >
    <span class="sr-only">Carregando seu perfil…</span>
    <SkeletonBlock tone="surface" class="h-64 rounded-[18px]" />
    <PostSkeleton :count="2" />
  </div>

  <div
    v-else
    class="mx-auto grid max-w-[1128px] grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]"
  >
    <div class="flex min-w-0 flex-col gap-4">
      <!-- Cabeçalho: capa, foto, nome, título -->
      <section :class="[card, 'overflow-hidden']" aria-labelledby="profile-name">
        <div class="relative h-32 sm:h-48" :style="coverBackground(user?.coverUrl, profile.cover)">
          <div
            v-if="!coverReady"
            class="absolute inset-0 animate-pulse bg-surface-2"
            aria-hidden="true"
          />
          <UploadOverlay :active="preparing.cover || saving.cover" />
          <div v-if="user" class="absolute top-3 left-3 z-[2] flex gap-1.5">
            <ImagePickerButton
              kind="cover"
              label="Alterar capa"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:bg-black/60"
              @picked="setCover"
              @busy="preparing.cover = $event"
            >
              <i class="bi bi-camera" aria-hidden="true" />
              <span class="hidden sm:inline">Alterar capa</span>
            </ImagePickerButton>
            <button
              v-if="user.coverUrl"
              type="button"
              class="cursor-pointer rounded-full bg-black/45 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:bg-black/60"
              @click="setCover(null)"
            >
              Remover
            </button>
          </div>
          <span
            class="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1 text-[length:calc(11px*var(--font-scale,1))] font-bold text-white backdrop-blur"
          >
            <i :class="['bi', VISIBILITY[profile.visibility].icon]" aria-hidden="true" />
            {{ VISIBILITY[profile.visibility].label }}
          </span>
        </div>
        <div class="px-5 pb-5 sm:px-7 sm:pb-6">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div class="relative z-10 -mt-14 shrink-0 sm:-mt-20">
              <span
                class="relative grid h-28 w-28 place-items-center overflow-hidden rounded-full text-3xl font-extrabold text-on-accent ring-4 ring-surface sm:h-36 sm:w-36 sm:text-4xl"
                :class="
                  avatarReady
                    ? 'bg-gradient-to-br from-accent to-accent-3'
                    : 'animate-pulse bg-surface-2'
                "
              >
                <img
                  loading="lazy"
                  decoding="async"
                  v-if="user?.avatarUrl"
                  v-show="avatarReady"
                  :src="user.avatarUrl"
                  :alt="`Foto de ${name}`"
                  class="h-full w-full object-cover"
                />
                <template v-else>{{ initials }}</template>
                <UploadOverlay :active="preparing.avatar || saving.avatar" round />
              </span>
              <ImagePickerButton
                v-if="user"
                kind="avatar"
                label="Alterar foto"
                class="absolute right-1 bottom-1 grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-border bg-surface text-text shadow-md transition hover:text-accent sm:right-2 sm:bottom-2"
                @picked="setAvatar"
                @busy="preparing.avatar = $event"
              >
                <i class="bi bi-camera" aria-hidden="true" />
              </ImagePickerButton>
            </div>
            <div class="flex gap-2 pt-3">
              <button
                v-if="user"
                type="button"
                class="primary-button compact"
                @click="editing = true"
              >
                <i class="bi bi-pencil" aria-hidden="true" /> Editar perfil
              </button>
              <button
                v-if="handle"
                type="button"
                class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-4 text-sm font-bold text-text transition hover:bg-surface-2"
                @click="share"
              >
                <i class="bi bi-share" aria-hidden="true" />
                <span class="hidden sm:inline">Compartilhar</span>
              </button>
            </div>
          </div>

          <h1
            id="profile-name"
            class="mt-3 flex flex-wrap items-center gap-2 text-2xl font-extrabold tracking-[-0.03em] text-text sm:text-[length:calc(28px*var(--font-scale,1))]"
          >
            {{ name }}
            <FounderBadge v-if="social.peopleById[ME_ID]?.founder" />
            <BetaBadge v-else-if="auth.isBetaTester" />
          </h1>
          <p v-if="user" class="text-sm font-semibold text-muted">
            @{{ user.username }}<span class="text-muted/70">#{{ user.discriminator }}</span>
          </p>
          <p
            v-if="profile.headline"
            class="mt-2 text-[length:calc(15px*var(--font-scale,1))] text-text"
          >
            {{ profile.headline }}
          </p>
          <RankBadge v-if="rank" :rank="rank" class="mt-2" />
          <button
            v-else-if="user"
            type="button"
            class="mt-2 cursor-pointer text-sm font-semibold text-accent hover:underline"
            @click="editing = true"
          >
            + Adicionar um título (ex: Vestibulanda de Medicina)
          </button>

          <div class="mt-3 flex flex-wrap items-center gap-2">
            <span
              v-for="goal in goals"
              :key="goal.id"
              class="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-xs font-bold text-text"
            >
              <i :class="['bi text-accent', goal.icon]" aria-hidden="true" /> {{ goal.label }}
            </span>
          </div>

          <p class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            <button
              type="button"
              class="cursor-pointer text-muted hover:underline"
              @click="social.openPeople(ME_ID, 'seguidores')"
            >
              <strong class="text-text tabular-nums">{{ social.followers.length }}</strong>
              seguidores
            </button>
            <button
              type="button"
              class="cursor-pointer text-muted hover:underline"
              @click="social.openPeople(ME_ID, 'seguindo')"
            >
              <strong class="text-text tabular-nums">{{ social.following.length }}</strong>
              seguindo
            </button>
            <span v-if="unlocked"
              ><strong class="text-text">{{ unlocked }}</strong>
              {{ unlocked === 1 ? 'conquista' : 'conquistas' }}</span
            >
          </p>

          <p
            v-if="!user"
            class="mt-4 rounded-xl border border-dashed border-border bg-bg px-4 py-3 text-sm text-muted"
          >
            Esta é uma conta de prévia. Crie sua conta para ganhar um @usuário e personalizar o
            perfil.
          </p>
        </div>
      </section>

      <!-- Sobre -->
      <section :class="[card, 'p-5 sm:p-7']" aria-labelledby="about-title">
        <h2 id="about-title" :class="cardTitle">Sobre</h2>
        <p v-if="profile.bio" class="mt-3 text-sm leading-relaxed whitespace-pre-line text-text">
          {{ profile.bio }}
        </p>
        <p v-else class="mt-3 text-sm text-muted">
          {{
            user ? 'Conte um pouco sobre você, o que estuda e aonde quer chegar.' : 'Sem descrição.'
          }}
          <button
            v-if="user"
            type="button"
            class="ml-1 cursor-pointer font-semibold text-accent hover:underline"
            @click="editing = true"
          >
            Escrever bio
          </button>
        </p>
      </section>

      <!-- Conquistas -->
      <section :class="[card, 'p-5 sm:p-7']" aria-labelledby="achievements-title">
        <div class="flex items-baseline justify-between gap-3">
          <h2 id="achievements-title" :class="cardTitle">Conquistas</h2>
          <span v-if="achievements.length" class="text-xs font-bold text-muted"
            >{{ unlocked }} de {{ achievements.length }}</span
          >
        </div>
        <div
          v-if="progress.loading.value"
          class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
        >
          <div v-for="n in 5" :key="n" class="h-32 animate-pulse rounded-xl bg-surface-2" />
        </div>
        <p v-else-if="achievementsFailed" class="mt-3 text-sm text-muted">
          Não conseguimos carregar as conquistas agora.
        </p>
        <ul v-else class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <li
            v-for="achievement in sortedAchievements"
            :key="achievement.id"
            class="flex flex-col items-center rounded-xl border p-3 text-center"
            :class="achievement.unlocked ? 'border-accent/40 bg-accent/5' : 'border-border'"
            :title="achievement.description"
          >
            <span
              class="grid h-12 w-12 place-items-center rounded-full text-xl"
              :class="
                achievement.unlocked
                  ? 'bg-gradient-to-br from-accent to-accent-3 text-on-accent shadow-md shadow-accent/25'
                  : 'bg-surface-2 text-muted'
              "
              aria-hidden="true"
            >
              <i :class="['bi', achievement.icon]" />
            </span>
            <p
              class="mt-2 text-xs font-extrabold"
              :class="achievement.unlocked ? 'text-text' : 'text-muted'"
            >
              {{ achievement.label }}
            </p>
            <p class="mt-0.5 text-[length:calc(10px*var(--font-scale,1))] leading-snug text-muted">
              {{ achievement.description }}
            </p>
            <div
              v-if="!achievement.unlocked"
              class="mt-2 h-1 w-full overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              :aria-valuenow="Math.round(achievement.progress * 100)"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-label="`Progresso de ${achievement.label}`"
            >
              <div
                class="h-full rounded-full bg-gradient-to-r from-accent to-pop"
                :style="{ width: `${achievement.progress * 100}%` }"
              />
            </div>
            <span
              v-else
              class="mt-2 inline-flex items-center gap-1 text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
              ><i class="bi bi-check-circle-fill" aria-hidden="true" /> Desbloqueada</span
            >
          </li>
        </ul>
      </section>

      <!-- Publicações (comunidade) -->
      <section :class="[card, 'p-5 sm:p-7']" aria-labelledby="posts-title">
        <div class="flex items-baseline justify-between gap-3">
          <h2 id="posts-title" :class="cardTitle">Publicações</h2>
          <button
            type="button"
            class="cursor-pointer text-xs font-bold text-accent hover:underline"
            @click="social.openComposer()"
          >
            + Nova publicação
          </button>
        </div>
        <ul v-if="myPosts.length" class="mt-4 flex flex-col gap-3">
          <li v-for="post in myPosts" :key="post.id">
            <PostCard :post="post" @open="openPost(post.id)" />
          </li>
        </ul>
        <p v-else class="mt-3 text-sm text-muted">
          Dúvidas, materiais e discussões que você publicar na comunidade aparecem aqui.
        </p>
      </section>

      <!-- Projetos (ainda não existe) -->
      <div class="grid gap-4">
        <section
          v-for="block in [
            {
              id: 'projects',
              title: 'Projetos',
              icon: 'bi-kanban',
              text: 'Mostre trabalhos, TCCs, redações e projetos que você construiu.',
              action: 'Adicionar projeto',
            },
          ]"
          :key="block.id"
          :class="[card, 'p-5 sm:p-6']"
          :aria-labelledby="`${block.id}-title`"
        >
          <h2 :id="`${block.id}-title`" :class="cardTitle">{{ block.title }}</h2>
          <div
            class="mt-4 flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-7 text-center"
          >
            <i :class="['bi text-2xl text-muted', block.icon]" aria-hidden="true" />
            <p class="text-xs text-muted">{{ block.text }}</p>
            <span
              class="mt-1 inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted"
              aria-disabled="true"
            >
              <i class="bi bi-plus-lg" aria-hidden="true" /> {{ block.action }}
              <em
                class="text-[length:calc(9px*var(--font-scale,1))] font-extrabold uppercase not-italic"
                >em breve</em
              >
            </span>
          </div>
        </section>
      </div>

      <!-- Atividade -->
      <section :class="[card, 'p-5 sm:p-7']" aria-labelledby="activity-title">
        <h2 id="activity-title" :class="cardTitle">Atividade</h2>
        <ol v-if="recentActivity.length" class="mt-4">
          <li
            v-for="{ record, topic } in recentActivity"
            :key="record.completedAt"
            class="relative border-l border-border pb-4 pl-5 last:pb-0"
          >
            <span
              class="absolute top-1 -left-[5px] h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent"
              aria-hidden="true"
            />
            <p class="text-sm text-text">
              Concluiu uma sessão de
              <strong>{{ topic?.topic ?? record.discipline }}</strong>
              <span class="text-muted"> · {{ record.discipline }}</span>
            </p>
            <p class="mt-0.5 text-xs text-muted">
              {{ relativeTime(record.completedAt) }} · {{ Math.round(record.minutes) }} min
              <template v-if="record.total">
                · {{ record.correct }}/{{ record.total }} questões</template
              >
            </p>
          </li>
        </ol>
        <p v-else class="mt-3 text-sm text-muted">
          Nenhuma sessão concluída ainda.
          <RouterLink to="/dashboard" class="font-semibold text-accent"
            >Começar a estudar</RouterLink
          >
        </p>
      </section>
    </div>

    <!-- Coluna lateral -->
    <aside class="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--app-header-h,101px)_+_24px)]">
      <section v-if="rank" :class="[card, 'p-5']" aria-labelledby="rank-title">
        <h2 id="rank-title" :class="cardTitle">Ranking</h2>
        <RankBadge :rank="rank" size="card" class="mt-4" />
      </section>
      <section :class="[card, 'p-5']" aria-labelledby="stats-title">
        <h2 id="stats-title" :class="cardTitle">Estatísticas</h2>
        <dl v-if="stats.length" class="mt-4 grid grid-cols-2 gap-3">
          <div v-for="stat in stats" :key="stat.label" class="rounded-xl bg-bg px-3 py-2.5">
            <dt
              class="flex items-center gap-1.5 text-[length:calc(11px*var(--font-scale,1))] font-bold text-muted"
            >
              <i :class="['bi', stat.tone ?? 'text-accent', stat.icon]" aria-hidden="true" />
              {{ stat.label }}
            </dt>
            <dd class="mt-1 text-lg font-extrabold text-text tabular-nums">{{ stat.value }}</dd>
          </div>
        </dl>
        <div v-else class="mt-4 h-28 animate-pulse rounded-xl bg-surface-2" />
      </section>

      <section
        v-if="progress.summary.value?.byDiscipline.length"
        :class="[card, 'p-5']"
        aria-labelledby="focus-title"
      >
        <h2 id="focus-title" :class="cardTitle">Matérias em foco</h2>
        <ul class="mt-3 flex flex-wrap gap-2">
          <li
            v-for="item in progress.summary.value.byDiscipline"
            :key="item.disciplineId"
            class="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-bold text-text"
          >
            {{ item.discipline }}
            <span class="text-accent tabular-nums">{{ Math.round(item.mastery * 100) }}%</span>
          </li>
        </ul>
      </section>

      <section :class="[card, 'p-5']" aria-labelledby="links-title">
        <h2 id="links-title" :class="cardTitle">Links</h2>
        <ul v-if="profile.links.length" class="mt-3 space-y-1">
          <li v-for="link in profile.links" :key="link.url">
            <a
              :href="link.url"
              target="_blank"
              rel="noopener noreferrer nofollow"
              class="flex items-center gap-3 rounded-lg px-2 py-2 text-text no-underline transition hover:bg-surface-2"
            >
              <i :class="['bi text-lg text-accent', linkIcon(link.url)]" aria-hidden="true" />
              <span class="min-w-0">
                <span class="block truncate text-sm font-bold">{{ link.label }}</span>
                <span
                  class="block truncate text-[length:calc(11px*var(--font-scale,1))] text-muted"
                  >{{ hostOf(link.url) }}</span
                >
              </span>
            </a>
          </li>
        </ul>
        <p v-else class="mt-2 text-sm text-muted">
          {{ user ? 'Adicione GitHub, LinkedIn ou portfólio.' : 'Nenhum link.' }}
        </p>
      </section>

      <section v-if="handle" :class="[card, 'p-5']" aria-labelledby="public-title">
        <h2 id="public-title" class="flex items-center gap-2 text-sm font-extrabold text-text">
          <i :class="['bi text-accent', VISIBILITY[profile.visibility].icon]" aria-hidden="true" />
          Perfil {{ VISIBILITY[profile.visibility].label.toLowerCase() }}
        </h2>
        <p class="mt-1 text-xs text-muted">{{ VISIBILITY[profile.visibility].hint }}</p>
        <p
          class="mt-3 truncate rounded-lg bg-bg px-3 py-2 font-mono text-[length:calc(11px*var(--font-scale,1))] text-muted"
        >
          /u/{{ handle }}
        </p>
      </section>
    </aside>
  </div>

  <ProfileEditModal
    :open="editing"
    :profile="profile"
    :images="{ avatarUrl: user?.avatarUrl ?? null, coverUrl: user?.coverUrl ?? null }"
    :name="name"
    @close="editing = false"
    @saved="onSaved"
  />
</template>
