<script setup lang="ts">
// Página de um grupo de estudo: mural (posts só dos membros), membros,
// desafios (quiz em grupo — em breve) e sobre. A aba fica na URL (?aba=).
// Grupo fechado mostra só o "sobre" pra quem não é membro. Dados do backend.
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import InviteModal from '@/components/app/groups/InviteModal.vue'
import { useMessagesStore } from '@/stores/messages'
import ImagePickerButton from '@/components/app/ImagePickerButton.vue'
import UploadOverlay from '@/components/app/UploadOverlay.vue'
import ReportSpaceModal from '@/components/app/groups/ReportSpaceModal.vue'
import { useImageReady } from '@/composables/useImageReady'
import PersonRow from '@/components/app/social/PersonRow.vue'
import PostCard from '@/components/app/social/PostCard.vue'
import SocialAvatar from '@/components/app/social/SocialAvatar.vue'
import PostSkeleton from '@/components/ui/PostSkeleton.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import { usePostModal } from '@/composables/usePostModal'
import { useGroupsStore } from '@/stores/groups'
import { ME_ID, useSocialStore } from '@/stores/social'
import { useUiStore } from '@/stores/ui'
import type { PostPlace, SocialPerson } from '@/types/social'
import LoadError from '@/components/ui/LoadError.vue'

type Tab = 'mural' | 'membros' | 'desafios' | 'sobre'

const route = useRoute()
const router = useRouter()
const groups = useGroupsStore()
const social = useSocialStore()
const ui = useUiStore()

/** Salva foto ou capa do grupo e mostra o aviso certo (inclusive a recusa da moderação). */
async function setGroupImage(
  images: { avatarUrl?: string | null; coverUrl?: string | null },
  successMessage: string,
): Promise<void> {
  if (!group.value) return
  const kind = 'coverUrl' in images ? 'cover' : 'avatar'
  saving.value[kind] = true
  const result = await groups.updateGroupImages(group.value.id, images)
  saving.value[kind] = false
  ui.toast(result.ok ? successMessage : result.error)
}

// Carregamento como no perfil: preparando/enviando e a imagem nova baixando.
const preparing = ref({ cover: false, avatar: false })
const saving = ref({ cover: false, avatar: false })
const messages = useMessagesStore()
const { openPost } = usePostModal()

const group = computed(() => groups.groupById(String(route.params.id)))
const coverReady = useImageReady(() => group.value?.coverUrl)
const avatarReady = useImageReady(() => group.value?.avatarUrl)
const role = computed(() => (group.value ? groups.roleIn(group.value) : 'none'))
const isMember = computed(() => role.value === 'admin' || role.value === 'member')
const reporting = ref(false)
// Quem está online agora (presença por atividade, já carregada com os membros); você conta.
const onlineCount = computed(
  () =>
    group.value?.members.filter(
      (id) => id === ME_ID || social.personById(id)?.presence?.status === 'online',
    ).length ?? 0,
)
const canSee = computed(() => isMember.value || group.value?.privacy === 'open')
const place = computed<PostPlace>(() => ({ type: 'group', id: String(route.params.id) }))
const posts = computed(() => social.postsIn(place.value))
const community = computed(() =>
  group.value?.communityId ? groups.communityById(group.value.communityId) : null,
)
// Chat do grupo fica na página de Mensagens; aqui só o atalho (membros).
const chatUnread = computed(() => {
  const conv = group.value ? messages.withGroup(group.value.id) : null
  return conv ? messages.unreadIn(conv) : 0
})

async function openChat(): Promise<void> {
  if (!group.value) return
  const conv = await messages.ensureGroupChat(group.value.id)
  if (conv) void router.push(`/mensagens/${conv.id}`)
}

const tabs = computed(() => {
  const list: { id: Tab; label: string; icon: string }[] = [
    { id: 'mural', label: 'Mural', icon: 'bi-chat-square-text' },
    { id: 'membros', label: 'Membros', icon: 'bi-people' },
    { id: 'desafios', label: 'Desafios', icon: 'bi-controller' },
    { id: 'sobre', label: 'Sobre', icon: 'bi-info-circle' },
  ]
  return canSee.value ? list : list.filter((t) => t.id === 'sobre')
})
const tab = computed<Tab>(() => {
  const value = route.query.aba as Tab | undefined
  return tabs.value.some((t) => t.id === value) ? value! : tabs.value[0]!.id
})
function setTab(id: Tab): void {
  void router.replace({ query: { ...route.query, aba: id } })
}

const members = computed(() =>
  (group.value?.members ?? [])
    .filter((id) => id !== ME_ID)
    .map((id) => social.personById(id))
    .filter((p): p is SocialPerson => !!p),
)
const requests = computed(() =>
  (group.value?.requests ?? [])
    .map((id) => social.personById(id))
    .filter((p): p is SocialPerson => !!p),
)

// --- Ações ------------------------------------------------------------------------
const inviting = ref(false)
const confirming = ref<'leave' | 'delete' | null>(null)

async function join(): Promise<void> {
  if (!group.value) return
  const privacy = group.value.privacy
  await groups.joinGroup(group.value.id)
  ui.toast(privacy === 'open' ? 'Você entrou no grupo' : 'Pedido enviado aos admins')
  void social.loadPlacePosts(place.value)
}

// Dados do grupo (membros, pedidos) e mural vêm do backend ao abrir.
const loading = ref(true)
watch(
  () => String(route.params.id),
  async (id) => {
    loading.value = true
    await groups.loadGroup(id)
    loading.value = false
    void social.loadPlacePosts({ type: 'group', id })
  },
  { immediate: true },
)

async function confirmAction(): Promise<void> {
  if (!group.value) return
  const action = confirming.value
  confirming.value = null
  if (action === 'delete') {
    if (await groups.deleteGroup(group.value.id)) {
      ui.toast('Grupo excluído')
      void router.push('/grupos')
    } else ui.toast('Não deu pra excluir o grupo.')
    return
  }
  const result = await groups.leaveGroup(group.value.id)
  ui.toast(result.ok ? 'Você saiu do grupo' : result.error)
}

const card = 'rounded-[18px] border border-border bg-surface'
const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
</script>

<template>
  <div
    v-if="!group && loading"
    class="mx-auto flex max-w-[1128px] flex-col gap-4"
    role="status"
    aria-busy="true"
  >
    <span class="sr-only">Carregando grupo…</span>
    <SkeletonBlock tone="surface" class="h-52 rounded-[18px]" />
    <PostSkeleton :count="2" />
  </div>
  <LoadError
    v-else-if="!group && groups.failed[`group:${place.id}`]"
    class="mx-auto max-w-lg"
    message="Não foi possível carregar esse grupo agora."
    @retry="groups.loadGroup(place.id)"
  />
  <div
    v-else-if="!group"
    class="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-[18px] border border-border bg-surface px-8 py-12 text-center"
  >
    <i class="bi bi-person-workspace text-3xl text-accent" aria-hidden="true" />
    <h1 class="text-xl font-extrabold text-text">Grupo não encontrado</h1>
    <p class="text-sm text-muted">Ele pode ter sido excluído.</p>
    <RouterLink to="/grupos" class="primary-button compact mt-2">Ver grupos</RouterLink>
  </div>

  <div
    v-else
    class="mx-auto grid max-w-[1128px] grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]"
  >
    <div class="flex min-w-0 flex-col gap-4">
      <!-- Cabeçalho -->
      <section :class="[card, 'overflow-hidden']" aria-labelledby="group-name">
        <div
          class="relative h-24 bg-gradient-to-r from-accent/70 via-accent-2/60 to-accent-3/70 bg-cover bg-center sm:h-36"
          :style="group.coverUrl ? { backgroundImage: `url(&quot;${group.coverUrl}&quot;)` } : {}"
        >
          <div
            v-if="!coverReady"
            class="absolute inset-0 animate-pulse bg-surface-2"
            aria-hidden="true"
          />
          <UploadOverlay :active="preparing.cover || saving.cover" />
          <div v-if="role === 'admin'" class="absolute top-3 left-3 z-[2] flex gap-1.5">
            <ImagePickerButton
              kind="cover"
              label="Alterar capa do grupo"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:bg-black/60"
              @picked="(url) => setGroupImage({ coverUrl: url }, 'Capa atualizada')"
              @busy="preparing.cover = $event"
            >
              <i class="bi bi-camera" aria-hidden="true" />
              <span class="hidden sm:inline">Alterar capa</span>
            </ImagePickerButton>
            <button
              v-if="group.coverUrl"
              type="button"
              class="cursor-pointer rounded-full bg-black/45 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:bg-black/60"
              @click="setGroupImage({ coverUrl: null }, 'Capa removida')"
            >
              Remover
            </button>
          </div>
        </div>
        <div class="px-5 pb-5 sm:px-7">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div class="relative z-10 -mt-10 shrink-0">
              <span
                class="relative grid h-20 w-20 place-items-center overflow-hidden rounded-2xl text-3xl text-accent ring-4 ring-surface"
                :class="avatarReady ? 'bg-surface' : 'animate-pulse bg-surface-2'"
              >
                <UploadOverlay :active="preparing.avatar || saving.avatar" />
                <img
                  loading="lazy"
                  decoding="async"
                  v-if="group.avatarUrl"
                  v-show="avatarReady"
                  :src="group.avatarUrl"
                  :alt="`Foto do grupo ${group.name}`"
                  class="h-full w-full object-cover"
                />
                <i v-else class="bi bi-person-workspace" aria-hidden="true" />
              </span>
              <ImagePickerButton
                v-if="role === 'admin'"
                kind="avatar"
                label="Alterar foto do grupo"
                class="absolute -right-1.5 -bottom-1.5 grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-border bg-surface text-text shadow-md transition hover:text-accent"
                @picked="(url) => setGroupImage({ avatarUrl: url }, 'Foto atualizada')"
                @busy="preparing.avatar = $event"
              >
                <i class="bi bi-camera text-sm" aria-hidden="true" />
              </ImagePickerButton>
            </div>
            <div class="flex flex-wrap gap-2 pt-3">
              <button
                type="button"
                class="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm font-bold text-muted transition hover:border-danger/50 hover:text-danger"
                aria-label="Denunciar grupo"
                title="Denunciar grupo"
                data-testid="group-report"
                @click="reporting = true"
              >
                <i class="bi bi-flag" aria-hidden="true" />
                <span class="hidden sm:inline"> Denunciar</span>
              </button>
              <template v-if="isMember">
                <button
                  type="button"
                  class="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-bold text-text transition hover:border-accent/50"
                  @click="openChat"
                >
                  <i class="bi bi-chat-dots" aria-hidden="true" /> Abrir chat
                  <span
                    v-if="chatUnread"
                    class="rounded-full bg-pop px-1.5 text-[length:calc(11px*var(--font-scale,1))] font-bold text-on-pop"
                    :aria-label="`${chatUnread} mensagens novas`"
                    >{{ chatUnread }}</span
                  >
                </button>
                <button type="button" class="primary-button compact" @click="inviting = true">
                  <i class="bi bi-person-plus" aria-hidden="true" /> Convidar
                </button>
                <button
                  type="button"
                  class="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm font-bold text-muted transition hover:border-danger/50 hover:text-danger"
                  @click="confirming = role === 'admin' ? 'delete' : 'leave'"
                >
                  {{ role === 'admin' ? 'Excluir grupo' : 'Sair' }}
                </button>
              </template>
              <button
                v-else-if="role === 'requested'"
                type="button"
                class="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm font-bold text-text transition hover:border-danger/50 hover:text-danger"
                @click="groups.cancelRequest(group.id)"
              >
                Solicitado · cancelar
              </button>
              <button v-else type="button" class="primary-button compact" @click="join">
                <i
                  :class="['bi', group.privacy === 'open' ? 'bi-box-arrow-in-right' : 'bi-lock']"
                  aria-hidden="true"
                />
                {{ group.privacy === 'open' ? 'Participar' : 'Pedir pra entrar' }}
              </button>
            </div>
          </div>

          <h1
            id="group-name"
            class="mt-3 text-2xl font-extrabold tracking-[-0.03em] text-text sm:text-[length:calc(26px*var(--font-scale,1))]"
          >
            {{ group.name }}
          </h1>
          <p class="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
            <span
              ><i
                :class="['bi', group.privacy === 'closed' ? 'bi-lock' : 'bi-globe2']"
                aria-hidden="true"
              />
              {{ group.privacy === 'closed' ? 'Grupo fechado' : 'Grupo aberto' }}</span
            >
            <span>· {{ group.members.length }} membros</span>
            <span v-if="isMember" class="inline-flex items-center gap-1" data-testid="group-online">
              ·
              <span class="h-2 w-2 rounded-full bg-grow" aria-hidden="true" />
              {{ onlineCount }} online
            </span>
            <span v-if="group.topic">· {{ group.topic }}</span>
          </p>
          <RouterLink
            v-if="community"
            :to="`/c/${community.slug}`"
            class="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-xs font-bold text-text no-underline transition hover:border-accent/50"
          >
            <i :class="['bi text-accent', community.icon]" aria-hidden="true" />
            Parte da comunidade {{ community.name }}
          </RouterLink>

          <!-- Confirmação de sair/excluir -->
          <div
            v-if="confirming"
            class="mt-4 rounded-xl border border-danger/40 bg-danger/6 p-4"
            role="alertdialog"
            aria-labelledby="group-confirm"
          >
            <p id="group-confirm" class="text-sm font-bold text-text">
              {{ confirming === 'delete' ? 'Excluir o grupo?' : 'Sair do grupo?' }}
            </p>
            <p class="mt-0.5 text-xs text-muted">
              {{
                confirming === 'delete'
                  ? 'O mural e os membros somem pra todo mundo. Não dá pra desfazer.'
                  : group.privacy === 'closed'
                    ? 'Pra voltar, você vai precisar de um convite ou de aprovação.'
                    : 'Você pode voltar quando quiser.'
              }}
            </p>
            <div class="mt-3 flex justify-end gap-2">
              <button
                type="button"
                class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold text-muted hover:bg-surface-2"
                @click="confirming = null"
              >
                Cancelar
              </button>
              <button
                type="button"
                class="cursor-pointer rounded-lg bg-danger px-3 py-1.5 text-xs font-bold text-white"
                @click="confirmAction"
              >
                {{ confirming === 'delete' ? 'Excluir' : 'Sair' }}
              </button>
            </div>
          </div>
        </div>

        <!-- Abas -->
        <div
          class="flex gap-1 overflow-x-auto border-t border-border px-2 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label="Seções do grupo"
        >
          <button
            v-for="item in tabs"
            :key="item.id"
            type="button"
            role="tab"
            :aria-selected="tab === item.id"
            class="relative flex flex-none cursor-pointer items-center gap-2 px-3 py-3 text-sm font-semibold transition"
            :class="
              tab === item.id
                ? 'text-text after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent'
                : 'text-muted hover:text-text'
            "
            @click="setTab(item.id)"
          >
            <i :class="['bi', item.icon]" aria-hidden="true" /> {{ item.label }}
            <span
              v-if="item.id === 'membros' && role === 'admin' && requests.length"
              class="rounded-full bg-pop px-1.5 text-[length:calc(11px*var(--font-scale,1))] font-bold text-on-pop"
              >{{ requests.length }}</span
            >
          </button>
        </div>
      </section>

      <!-- Mural -->
      <template v-if="tab === 'mural'">
        <section v-if="isMember" :class="[card, 'p-4']" aria-label="Publicar no grupo">
          <div class="flex items-center gap-3">
            <SocialAvatar :author="social.me" />
            <button
              type="button"
              class="min-w-0 flex-1 cursor-pointer truncate rounded-full border border-border bg-bg px-4 py-2.5 text-left text-sm text-muted transition hover:border-accent/50"
              @click="social.openComposer(undefined, place)"
            >
              Escreva pro grupo…
            </button>
          </div>
          <p class="mt-2 pl-[52px] text-xs text-muted">
            <i class="bi bi-lock" aria-hidden="true" /> Só membros veem o mural.
          </p>
        </section>
        <p
          v-else
          class="rounded-[18px] border border-dashed border-border px-4 py-3 text-sm text-muted"
        >
          Participe pra publicar no mural.
        </p>
        <LoadError
          v-if="social.failed[`place:group:${place.id}`] && !posts.length"
          message="Não foi possível carregar o mural agora."
          @retry="social.loadPlacePosts(place)"
        />
        <PostSkeleton v-else-if="!social.ready[`place:group:${place.id}`]" :count="2" />
        <ul v-else-if="posts.length" class="flex flex-col gap-4">
          <li v-for="post in posts" :key="post.id">
            <PostCard :post="post" hide-place @open="openPost(post.id)" />
          </li>
        </ul>
        <div v-else :class="[card, 'px-6 py-10 text-center text-sm text-muted']">
          O mural está vazio. Que tal propor o cronograma da semana?
        </div>
      </template>

      <!-- Membros -->
      <template v-else-if="tab === 'membros'">
        <section
          v-if="role === 'admin' && requests.length"
          :class="[card, 'p-5']"
          aria-labelledby="requests-title"
        >
          <h2 id="requests-title" class="text-sm font-extrabold text-text">
            Pedidos pra entrar · {{ requests.length }}
          </h2>
          <ul class="mt-4 space-y-3">
            <li v-for="person in requests" :key="person.id">
              <PersonRow :person="person">
                <div class="flex shrink-0 gap-2">
                  <button
                    type="button"
                    class="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted transition hover:text-text"
                    @click="groups.declineRequest(group.id, person.id)"
                  >
                    Recusar
                  </button>
                  <button
                    type="button"
                    class="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-on-accent transition hover:brightness-110"
                    @click="groups.approveRequest(group.id, person.id)"
                  >
                    Aceitar
                  </button>
                </div>
              </PersonRow>
            </li>
          </ul>
        </section>

        <section :class="[card, 'p-5']" aria-labelledby="members-title">
          <h2 id="members-title" class="text-sm font-extrabold text-text">
            Membros · {{ group.members.length }}
          </h2>
          <ul class="mt-4 divide-y divide-border">
            <li v-if="isMember" class="flex items-center gap-3 pb-3">
              <SocialAvatar :author="social.me" />
              <div class="min-w-0 flex-1">
                <p class="text-sm font-extrabold text-text">{{ social.me.name }}</p>
                <p class="text-xs text-muted">Você</p>
              </div>
              <span
                v-if="role === 'admin'"
                class="rounded bg-accent/10 px-1.5 py-px text-[length:calc(11px*var(--font-scale,1))] font-bold text-accent"
                >Admin</span
              >
            </li>
            <li v-for="person in members" :key="person.id" class="py-3 last:pb-0">
              <PersonRow :person="person">
                <div class="flex shrink-0 items-center gap-2">
                  <span
                    v-if="group.admins.includes(person.id)"
                    class="rounded bg-accent/10 px-1.5 py-px text-[length:calc(11px*var(--font-scale,1))] font-bold text-accent"
                    >Admin</span
                  >
                  <button
                    v-if="role === 'admin'"
                    type="button"
                    class="cursor-pointer rounded-lg px-2 py-1.5 text-xs font-bold text-muted transition hover:text-danger"
                    :aria-label="`Remover ${person.name} do grupo`"
                    title="Remover do grupo"
                    @click="groups.removeMember(group.id, person.id)"
                  >
                    <i class="bi bi-person-dash" aria-hidden="true" />
                  </button>
                </div>
              </PersonRow>
            </li>
          </ul>
        </section>
      </template>

      <!-- Desafios -->
      <section
        v-else-if="tab === 'desafios'"
        :class="[card, 'flex flex-col items-center gap-3 px-8 py-10 text-center']"
      >
        <span
          class="grid h-14 w-14 place-items-center rounded-2xl bg-pop/20 text-2xl text-pop-2"
          aria-hidden="true"
        >
          <i class="bi bi-controller" />
        </span>
        <p class="text-base font-extrabold text-text">Quiz em grupo — em breve</p>
        <p class="max-w-md text-sm text-muted">
          Escolha um assunto e desafie o grupo: todo mundo responde as mesmas questões, cada um no
          seu ritmo, e no fim vocês comparam o raciocínio de quem errou e de quem acertou.
        </p>
        <RouterLink to="/praticar" class="primary-button compact mt-1">
          Praticar sozinho enquanto isso
        </RouterLink>
      </section>

      <!-- Sobre -->
      <section v-else :class="[card, 'p-5 sm:p-6']" aria-labelledby="about-title">
        <h2 id="about-title" class="text-base font-extrabold text-text">Sobre o grupo</h2>
        <p class="mt-3 text-sm leading-relaxed whitespace-pre-line text-text">
          {{ group.description || 'Sem descrição.' }}
        </p>
        <dl class="mt-5 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt class="text-xs font-bold text-muted">Criado em</dt>
            <dd class="text-text">{{ dateLabel(group.createdAt) }}</dd>
          </div>
          <div>
            <dt class="text-xs font-bold text-muted">Quem pode entrar</dt>
            <dd class="text-text">
              {{
                group.privacy === 'closed'
                  ? 'Por convite ou aprovação dos admins'
                  : 'Qualquer pessoa'
              }}
            </dd>
          </div>
        </dl>
        <p
          v-if="!canSee"
          class="mt-5 flex items-start gap-2 rounded-xl bg-bg px-3 py-2.5 text-xs text-muted"
        >
          <i class="bi bi-lock mt-px" aria-hidden="true" />
          O mural e os membros aparecem quando você entrar no grupo.
        </p>
      </section>
    </div>

    <aside class="flex flex-col gap-4">
      <section :class="[card, 'p-5']" aria-labelledby="rules-title">
        <h2 id="rules-title" class="text-sm font-extrabold text-text">Combinados do grupo</h2>
        <ul class="mt-3 space-y-2 text-xs text-muted">
          <li class="flex gap-2">
            <i class="bi bi-lightbulb mt-px text-accent" aria-hidden="true" />
            Ajude explicando o caminho — no grupo a ideia é todo mundo aprender.
          </li>
          <li class="flex gap-2">
            <i class="bi bi-calendar-check mt-px text-accent" aria-hidden="true" />
            Combinem horários realistas; constância vale mais que maratona.
          </li>
          <li class="flex gap-2">
            <i class="bi bi-shield-check mt-px text-accent" aria-hidden="true" />
            O que é do grupo fica no grupo. Nada de dados pessoais.
          </li>
        </ul>
      </section>
      <RouterLink to="/grupos" class="text-center text-xs font-bold text-accent no-underline">
        ← Todos os grupos
      </RouterLink>
    </aside>

    <InviteModal v-if="isMember" v-model:open="inviting" :group="group" />
    <ReportSpaceModal
      v-if="group"
      v-model:open="reporting"
      kind="group"
      :id="group.id"
      :name="group.name"
    />
  </div>
</template>
