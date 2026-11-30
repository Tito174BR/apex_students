<script setup lang="ts">
// Sidebar fixa do feed (como a da Home), em três seções recolhíveis no estilo
// do VS Code: comunidades (até 3 + "mostrar mais" em modal), amigos online
// (com rolagem quando não cabe) e grupos logo abaixo. Cada seção tem o
// tamanho do conteúdo — sem vão no meio. O aberto/fechado fica salvo.
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import CreateGroupModal from '@/components/app/groups/CreateGroupModal.vue'
import MyCommunitiesModal from './MyCommunitiesModal.vue'
import SidebarSection from './SidebarSection.vue'
import SocialAvatar from './SocialAvatar.vue'
import { relativeTime } from '@/lib/relativeTime'
import { useGroupsStore } from '@/stores/groups'
import { useSocialStore } from '@/stores/social'
import { useMessagesStore } from '@/stores/messages'
import RowSkeleton from '@/components/ui/RowSkeleton.vue'
import LoadError from '@/components/ui/LoadError.vue'

const PREF_KEY = 'apex-student-feed-sidebar'
const COMMUNITIES_SHOWN = 3

const social = useSocialStore()
const groups = useGroupsStore()
const messages = useMessagesStore()

function unreadFrom(personId: string): number {
  const conv = messages.withPerson(personId)
  return conv ? messages.unreadIn(conv) : 0
}

const open = reactive({ communities: true, friends: true, groups: true })
try {
  Object.assign(open, JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}'))
} catch {
  // sem preferência salva
}
watch(open, (value) => {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(value))
  } catch {
    // localStorage indisponível
  }
})

const communitiesModal = ref(false)
const creatingGroup = ref(false)

const shownCommunities = computed(() => groups.myCommunities.slice(0, COMMUNITIES_SHOWN))
const hiddenCommunities = computed(() =>
  Math.max(0, groups.myCommunities.length - COMMUNITIES_SHOWN),
)

const presence = computed(() => social.connectionsPresence)
const onlineCount = computed(() => presence.value.filter((p) => p.status === 'online').length)

function lastSeen(minutesAgo = 0): string {
  return relativeTime(new Date(Date.now() - minutesAgo * 60_000).toISOString())
}

const STATUS = {
  online: { dot: 'bg-emerald-500', label: 'Online' },
  away: { dot: 'bg-amber-400', label: 'Ausente' },
  offline: { dot: 'bg-muted/50', label: 'Offline' },
} as const

const action =
  'grid h-6 w-6 cursor-pointer place-items-center rounded-md text-muted transition hover:bg-surface-2 hover:text-text'
const row =
  'flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm no-underline transition hover:bg-surface-2'
</script>

<template>
  <nav class="flex h-full flex-col" aria-label="Comunidades, amigos e grupos">
    <!-- Comunidades -->
    <SidebarSection
      id="side-communities"
      title="Comunidades"
      tone="pop"
      :count="groups.myCommunities.length"
      :open="open.communities"
      class="shrink-0"
      @toggle="open.communities = !open.communities"
    >
      <template #actions>
        <RouterLink to="/comunidades" :class="action" title="Explorar comunidades">
          <i class="bi bi-compass text-xs" aria-hidden="true" />
          <span class="sr-only">Explorar comunidades</span>
        </RouterLink>
      </template>
      <ul class="px-2 pb-2">
        <li v-for="community in shownCommunities" :key="community.id">
          <RouterLink :to="`/c/${community.slug}`" :class="row">
            <span
              class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent"
              aria-hidden="true"
            >
              <i :class="['bi text-sm', community.icon]" />
            </span>
            <span class="truncate font-semibold text-text">{{ community.name }}</span>
          </RouterLink>
        </li>
        <li v-if="hiddenCommunities">
          <button
            type="button"
            class="w-full cursor-pointer rounded-lg px-2 py-1.5 text-left text-xs font-bold text-accent hover:bg-surface-2"
            @click="communitiesModal = true"
          >
            Mostrar mais ({{ hiddenCommunities }})
          </button>
        </li>
        <li v-if="!groups.loaded" class="px-2 py-1.5">
          <RowSkeleton :count="2" label="Carregando…" />
        </li>
        <li v-else-if="groups.failed.communities && !groups.myCommunities.length" class="px-1 py-1">
          <LoadError
            compact
            message="Não deu pra carregar as comunidades."
            @retry="groups.retry()"
          />
        </li>
        <li v-else-if="!groups.myCommunities.length" class="px-2 py-1.5 text-xs text-muted">
          Você não participa de nenhuma.
          <RouterLink to="/comunidades" class="font-bold text-accent no-underline"
            >Explorar</RouterLink
          >
        </li>
      </ul>
    </SidebarSection>

    <!-- Amigos online -->
    <SidebarSection
      id="side-friends"
      title="Amigos online"
      tone="grow"
      :count="onlineCount"
      :open="open.friends"
      class="shrink"
      @toggle="open.friends = !open.friends"
    >
      <template #actions>
        <button
          type="button"
          :class="action"
          title="Ver todos"
          @click="social.openPeople(undefined, 'seguindo')"
        >
          <i class="bi bi-people text-xs" aria-hidden="true" />
          <span class="sr-only">Ver todas as pessoas</span>
        </button>
      </template>
      <ul class="scrollbar-theme max-h-full overflow-y-auto px-2 pb-2">
        <li v-for="item in presence" :key="item.person.id" class="relative">
          <!-- A linha toda abre a caixa de conversa (estilo freelancer.com);
               a foto e o nome levam pro perfil. -->
          <button
            type="button"
            class="absolute inset-0 cursor-pointer rounded-lg transition hover:bg-surface-2"
            :aria-label="`Conversar com ${item.person.name}`"
            @click="messages.openDock(item.person.id)"
          />
          <div
            class="pointer-events-none relative flex items-center gap-2.5 px-2 py-1.5 text-sm"
            :class="item.status === 'offline' ? 'opacity-60' : ''"
          >
            <RouterLink
              :to="`/u/${item.person.handle}`"
              class="pointer-events-auto relative shrink-0 rounded-full"
              :aria-label="`Perfil de ${item.person.name}`"
            >
              <SocialAvatar :author="item.person" size="sm" />
              <span
                class="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full ring-2 ring-surface"
                :class="STATUS[item.status].dot"
                :title="STATUS[item.status].label"
              />
            </RouterLink>
            <span class="min-w-0 flex-1">
              <RouterLink
                :to="`/u/${item.person.handle}`"
                class="pointer-events-auto inline-block max-w-full truncate align-top font-semibold text-text no-underline hover:underline"
                tabindex="-1"
                >{{ item.person.name }}</RouterLink
              >
              <span class="block truncate text-[length:calc(11px*var(--font-scale,1))] text-muted">
                <span class="sr-only">{{ STATUS[item.status].label }} · </span>
                {{
                  item.status === 'online'
                    ? (item.activity ?? 'Online')
                    : item.status === 'away'
                      ? `Ausente · ${lastSeen(item.minutesAgo)}`
                      : `Visto ${lastSeen(item.minutesAgo)}`
                }}
              </span>
            </span>
            <span
              v-if="unreadFrom(item.person.id)"
              class="rounded-full bg-accent px-1.5 text-[length:calc(10px*var(--font-scale,1))] font-bold text-on-accent"
              :aria-label="`${unreadFrom(item.person.id)} mensagens não lidas`"
              >{{ unreadFrom(item.person.id) }}</span
            >
          </div>
        </li>
        <li v-if="!social.loaded" class="px-2 py-1.5">
          <RowSkeleton :count="3" label="Carregando…" />
        </li>
        <li v-else-if="social.failed.me && !presence.length" class="px-1 py-1">
          <LoadError compact message="Não deu pra carregar seus amigos." @retry="social.loadMe()" />
        </li>
        <li v-else-if="!presence.length" class="px-2 py-3 text-xs text-muted">
          Siga pessoas pra ver quem está estudando agora.
          <button
            type="button"
            class="cursor-pointer font-bold text-accent hover:underline"
            @click="social.openPeople(undefined, 'sugestoes')"
          >
            Sugestões
          </button>
        </li>
      </ul>
    </SidebarSection>

    <!-- Grupos -->
    <SidebarSection
      id="side-groups"
      title="Grupos"
      tone="accent-2"
      :count="groups.myGroups.length"
      :open="open.groups"
      class="shrink"
      @toggle="open.groups = !open.groups"
    >
      <template #actions>
        <button type="button" :class="action" title="Criar grupo" @click="creatingGroup = true">
          <i class="bi bi-plus-lg text-xs" aria-hidden="true" />
          <span class="sr-only">Criar grupo</span>
        </button>
        <RouterLink to="/grupos" :class="action" title="Todos os grupos">
          <i class="bi bi-grid text-xs" aria-hidden="true" />
          <span class="sr-only">Todos os grupos</span>
        </RouterLink>
      </template>
      <ul
        class="scrollbar-theme overflow-y-auto px-2 pb-3"
        :class="open.friends ? 'max-h-[28vh]' : 'max-h-full'"
      >
        <li v-for="group in groups.myGroups" :key="group.id">
          <RouterLink :to="`/grupos/${group.id}`" :class="row">
            <span
              class="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-lg bg-accent/12 text-accent"
              aria-hidden="true"
            >
              <img
                loading="lazy"
                decoding="async"
                v-if="group.avatarUrl"
                :src="group.avatarUrl"
                alt=""
                class="h-full w-full object-cover"
              />
              <i v-else class="bi bi-person-workspace text-sm" />
            </span>
            <span class="min-w-0 flex-1 truncate font-semibold text-text">{{ group.name }}</span>
            <span
              v-if="groups.roleIn(group) === 'admin' && group.requests.length"
              class="rounded-full bg-accent px-1.5 text-[length:calc(10px*var(--font-scale,1))] font-bold text-on-accent"
              :title="`${group.requests.length} pedido(s) pra entrar`"
              >{{ group.requests.length }}</span
            >
          </RouterLink>
        </li>
        <li v-if="!groups.loaded" class="px-2 py-1.5">
          <RowSkeleton :count="2" label="Carregando…" />
        </li>
        <li v-else-if="groups.failed.groups && !groups.myGroups.length" class="px-1 py-1">
          <LoadError compact message="Não deu pra carregar seus grupos." @retry="groups.retry()" />
        </li>
        <li v-else-if="!groups.myGroups.length" class="px-2 py-1.5 text-xs text-muted">
          Nenhum grupo ainda.
          <button
            type="button"
            class="cursor-pointer font-bold text-accent hover:underline"
            @click="creatingGroup = true"
          >
            Criar
          </button>
        </li>
      </ul>
    </SidebarSection>

    <MyCommunitiesModal v-model:open="communitiesModal" />
    <CreateGroupModal v-model:open="creatingGroup" />
  </nav>
</template>
