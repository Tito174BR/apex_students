<script setup lang="ts">
// Convite por link (/grupos/convite/:codigo): mostra o grupo e entra direto,
// mesmo se for fechado (o backend confere o código).
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useGroupsStore } from '@/stores/groups'
import { useUiStore } from '@/stores/ui'
import type { StudyGroup } from '@/types/social'

const route = useRoute()
const router = useRouter()
const groups = useGroupsStore()
const ui = useUiStore()

const group = ref<StudyGroup | null>(null)
const loading = ref(true)
const joining = ref(false)
const already = computed(
  () =>
    !!group.value &&
    groups.roleIn(group.value) !== 'none' &&
    groups.roleIn(group.value) !== 'requested',
)

onMounted(async () => {
  group.value = await groups.loadInvite(String(route.params.code))
  loading.value = false
})

async function accept(): Promise<void> {
  joining.value = true
  const joined = await groups.joinByCode(String(route.params.code))
  joining.value = false
  if (!joined) {
    ui.toast('Não deu pra entrar com esse convite.')
    return
  }
  ui.toast('Bem-vindo ao grupo!')
  void router.replace(`/grupos/${joined.id}`)
}
</script>

<template>
  <div
    class="mx-auto flex max-w-md flex-col items-center gap-3 rounded-[18px] border border-border bg-surface px-8 py-10 text-center"
  >
    <p v-if="loading" class="py-6 text-sm text-muted">Carregando convite…</p>
    <template v-else-if="group">
      <span
        class="grid h-16 w-16 place-items-center rounded-2xl bg-accent/12 text-3xl text-accent"
        aria-hidden="true"
      >
        <i class="bi bi-person-workspace" />
      </span>
      <p class="text-xs font-bold text-muted">Você foi convidado pra</p>
      <h1 class="text-xl font-extrabold text-text">{{ group.name }}</h1>
      <p class="text-sm text-muted">
        {{ group.members.length }} membros<template v-if="group.topic">
          · {{ group.topic }}</template
        >
      </p>
      <p v-if="group.description" class="line-clamp-3 text-sm text-text">{{ group.description }}</p>
      <RouterLink v-if="already" :to="`/grupos/${group.id}`" class="primary-button compact mt-2">
        Você já participa — abrir grupo
      </RouterLink>
      <button
        v-else
        type="button"
        class="primary-button compact mt-2"
        :disabled="joining"
        @click="accept"
      >
        Entrar no grupo
      </button>
    </template>
    <template v-else>
      <i class="bi bi-link-45deg text-3xl text-accent" aria-hidden="true" />
      <h1 class="text-xl font-extrabold text-text">Convite inválido</h1>
      <p class="text-sm text-muted">O link pode ter expirado ou o grupo foi excluído.</p>
      <RouterLink to="/grupos" class="primary-button compact mt-2">Ver grupos</RouterLink>
    </template>
  </div>
</template>
