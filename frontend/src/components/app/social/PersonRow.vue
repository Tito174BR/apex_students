<script setup lang="ts">
// Uma pessoa numa lista (amigos, seguidores, sugestões). As ações vêm pelo
// slot; sem slot, mostra o botão de seguir.
import { RouterLink } from 'vue-router'
import SocialAvatar from './SocialAvatar.vue'
import FollowButton from './FollowButton.vue'
import RankBadge from './RankBadge.vue'
import { useSocialStore } from '@/stores/social'
import type { SocialPerson } from '@/types/social'

defineProps<{ person: SocialPerson; reason?: string; compact?: boolean }>()
const social = useSocialStore()
</script>

<template>
  <div class="flex items-center gap-3">
    <RouterLink :to="`/u/${person.handle}`" class="shrink-0" tabindex="-1" aria-hidden="true">
      <SocialAvatar :author="person" />
    </RouterLink>
    <div class="min-w-0 flex-1">
      <p class="flex min-w-0 items-baseline gap-x-1.5 text-sm">
        <RouterLink
          :to="`/u/${person.handle}`"
          class="min-w-0 truncate font-extrabold text-text no-underline hover:underline"
          >{{ person.name }}</RouterLink
        >
        <i
          v-if="person.visibility !== 'public'"
          class="bi bi-lock shrink-0 text-xs text-muted"
          :aria-label="person.visibility === 'private' ? 'Perfil privado' : 'Só seguidores'"
        />
        <span
          v-if="!compact && social.followsMe(person.id)"
          class="shrink-0 rounded bg-surface-2 px-1.5 py-px text-[length:calc(10px*var(--font-scale,1))] font-bold text-muted"
          >Segue você</span
        >
      </p>
      <p class="truncate text-xs text-muted">
        {{ compact && social.followsMe(person.id) ? 'Segue você' : person.headline }}
      </p>
      <RankBadge v-if="!compact" :rank="person.rank" class="mt-1 scale-90 origin-left" />
      <p
        v-if="reason"
        class="mt-0.5 truncate text-[length:calc(11px*var(--font-scale,1))] font-bold text-accent"
      >
        {{ reason }}
      </p>
    </div>
    <slot>
      <FollowButton :person="person" :compact="compact" />
    </slot>
  </div>
</template>
