<script setup lang="ts">
// Card de grupo de estudo (lista de grupos e aba "Grupos" da comunidade).
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import SocialAvatar from '@/components/app/social/SocialAvatar.vue'
import { useGroupsStore } from '@/stores/groups'
import { ME_ID, useSocialStore } from '@/stores/social'
import type { SocialAuthor, StudyGroup } from '@/types/social'

const props = withDefaults(defineProps<{ group: StudyGroup; showCommunity?: boolean }>(), {
  showCommunity: true,
})

const groups = useGroupsStore()
const social = useSocialStore()

const memberFaces = computed<SocialAuthor[]>(() =>
  props.group.members
    .slice(0, 4)
    .map((id) => (id === ME_ID ? social.me : social.personById(id)))
    .filter((p): p is SocialAuthor => !!p),
)
const community = computed(() =>
  props.showCommunity && props.group.communityId
    ? groups.communityById(props.group.communityId)
    : null,
)

const card = 'rounded-[18px] border border-border bg-surface'
</script>

<template>
  <RouterLink
    :to="`/grupos/${group.id}`"
    :class="[card, 'flex h-full flex-col p-5 no-underline transition hover:border-accent/40']"
  >
    <div class="flex items-start gap-3">
      <span
        class="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-accent/12 text-xl text-accent"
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
        <i v-else class="bi bi-person-workspace" />
      </span>
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-extrabold text-text">{{ group.name }}</p>
        <p class="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <span
            ><i
              :class="['bi', group.privacy === 'closed' ? 'bi-lock' : 'bi-globe2']"
              aria-hidden="true"
            />
            {{ group.privacy === 'closed' ? 'Fechado' : 'Aberto' }}</span
          >
          <span v-if="community">
            · <i :class="['bi', community.icon]" aria-hidden="true" /> {{ community.name }}</span
          >
          <span v-else-if="group.topic">· {{ group.topic }}</span>
        </p>
      </div>
      <span
        v-if="groups.roleIn(group) === 'admin' && group.requests.length"
        class="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[length:calc(11px*var(--font-scale,1))] font-bold text-on-accent"
        :title="`${group.requests.length} pedido(s) pra entrar`"
        >{{ group.requests.length }}</span
      >
      <span
        v-else-if="groups.roleIn(group) === 'requested'"
        class="shrink-0 rounded-full border border-border px-2 py-0.5 text-[length:calc(11px*var(--font-scale,1))] font-bold text-muted"
        >Solicitado</span
      >
    </div>
    <p class="mt-3 line-clamp-2 flex-1 text-sm text-muted">
      {{ group.description || 'Sem descrição.' }}
    </p>
    <div class="mt-4 flex items-center gap-2">
      <span class="flex -space-x-2">
        <SocialAvatar
          v-for="face in memberFaces"
          :key="face.id"
          :author="face"
          size="sm"
          class="ring-2 ring-surface"
        />
      </span>
      <span class="text-xs font-bold text-muted">
        {{ group.members.length }} {{ group.members.length === 1 ? 'membro' : 'membros' }}
      </span>
    </div>
  </RouterLink>
</template>
