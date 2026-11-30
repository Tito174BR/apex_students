<script setup lang="ts">
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
// "Mostrar mais" das comunidades na sidebar do feed: todas as que você
// participa, com atalho pra explorar outras.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useGroupsStore } from '@/stores/groups'

const open = defineModel<boolean>('open', { required: true })
const groups = useGroupsStore()
const route = useRoute()
const search = ref('')

const list = computed(() => {
  const term = search.value.trim().toLowerCase()
  return groups.myCommunities.filter((c) => !term || c.name.toLowerCase().includes(term))
})
const fmt = new Intl.NumberFormat('pt-BR', { notation: 'compact' })

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}
watch(open, (value) => {
  search.value = ''
  if (value) window.addEventListener('keydown', onKey)
  else window.removeEventListener('keydown', onKey)
})
watch(
  () => route.fullPath,
  () => (open.value = false),
)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-150"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-[72] grid place-items-center bg-black/50 p-2 sm:p-4"
        @click.self="open = false"
      >
        <div
          class="flex max-h-[min(560px,calc(100dvh-1rem))] w-full max-w-md flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="my-communities-title"
        >
          <header class="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <h2
              id="my-communities-title"
              class="flex items-center gap-2.5 text-base font-extrabold text-text"
            >
              <ModalTitleIcon icon="bi-collection-fill" tone="grow" /> Suas comunidades ·
              {{ groups.myCommunities.length }}
            </h2>
            <button
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Fechar"
              @click="open = false"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </header>
          <div class="px-5 pt-4">
            <input
              v-model="search"
              type="search"
              aria-label="Buscar nas suas comunidades"
              class="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-text transition outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
              placeholder="Buscar"
            />
          </div>
          <ul class="scrollbar-theme min-h-0 flex-1 overflow-y-auto px-3 py-3">
            <li v-for="community in list" :key="community.id">
              <RouterLink
                :to="`/c/${community.slug}`"
                class="flex items-center gap-3 rounded-xl px-2 py-2 no-underline hover:bg-surface-2"
              >
                <span
                  class="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/12 text-lg text-accent"
                  aria-hidden="true"
                >
                  <i :class="['bi', community.icon]" />
                </span>
                <span class="min-w-0">
                  <span class="block truncate text-sm font-bold text-text">{{
                    community.name
                  }}</span>
                  <span class="block text-xs text-muted"
                    >{{ fmt.format(groups.communityMembers(community)) }} membros</span
                  >
                </span>
              </RouterLink>
            </li>
            <li v-if="!list.length" class="px-2 py-6 text-center text-sm text-muted">
              Nenhuma comunidade encontrada.
            </li>
          </ul>
          <footer class="border-t border-border px-5 py-3">
            <RouterLink to="/comunidades" class="text-sm font-bold text-accent no-underline">
              <i class="bi bi-compass" aria-hidden="true" /> Explorar comunidades
            </RouterLink>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
