<script setup lang="ts">
// Seguir / Seguindo / Solicitado. Perfil fechado vira pedido; "Seguindo"
// mostra "Deixar de seguir" no hover/foco (padrão do GitHub/X).
import { computed, ref } from 'vue'
import { useSocialStore } from '@/stores/social'
import type { SocialPerson } from '@/types/social'

const props = withDefaults(
  defineProps<{ person: SocialPerson; size?: 'sm' | 'md'; compact?: boolean }>(),
  { size: 'sm', compact: false },
)
const social = useSocialStore()
const state = computed(() => social.followState(props.person.id))
const followsMe = computed(() => social.followsMe(props.person.id))
const hovering = ref(false)

const label = computed(() => {
  // Versão curta pra listas estreitas (lateral do feed).
  if (props.compact) {
    if (state.value === 'following') return hovering.value ? 'Deixar' : 'Seguindo'
    if (state.value === 'requested') return hovering.value ? 'Cancelar' : 'Solicitado'
    return props.person.visibility !== 'public' ? 'Pedir' : 'Seguir'
  }
  if (state.value === 'following') return hovering.value ? 'Deixar de seguir' : 'Seguindo'
  if (state.value === 'requested') return hovering.value ? 'Cancelar pedido' : 'Solicitado'
  if (props.person.visibility !== 'public') return 'Pedir pra seguir'
  return followsMe.value ? 'Seguir de volta' : 'Seguir'
})

function toggle(): void {
  if (state.value === 'none') social.follow(props.person.id)
  else social.unfollow(props.person.id)
  hovering.value = false
}
</script>

<template>
  <button
    type="button"
    class="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg font-bold whitespace-nowrap transition"
    :class="[
      compact
        ? 'min-w-[76px] px-2.5 py-1.5 text-xs'
        : size === 'sm'
          ? 'min-w-[96px] px-3 py-1.5 text-xs'
          : 'min-w-[120px] px-4 py-2 text-sm',
      state === 'none'
        ? 'bg-accent text-on-accent hover:brightness-110'
        : hovering
          ? 'border border-danger/50 text-danger'
          : 'border border-border text-text',
    ]"
    :aria-pressed="state !== 'none'"
    :aria-label="`${compact && state === 'none' && person.visibility !== 'public' ? 'Pedir pra seguir' : label}: ${person.name}`"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
    @focus="hovering = true"
    @blur="hovering = false"
    @click="toggle"
  >
    <i
      v-if="state === 'none'"
      :class="['bi', person.visibility === 'public' ? 'bi-person-plus' : 'bi-lock']"
      aria-hidden="true"
    />
    {{ label }}
  </button>
</template>
