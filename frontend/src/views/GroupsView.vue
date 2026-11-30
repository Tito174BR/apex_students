<script setup lang="ts">
// Grupos de estudo: os seus e os que dá pra descobrir. Criar é modal; cada
// grupo tem página própria (/grupos/:id). Dados do backend social.
import { onMounted, computed, ref } from 'vue'
import CreateGroupModal from '@/components/app/groups/CreateGroupModal.vue'
import GroupCard from '@/components/app/groups/GroupCard.vue'
import { useGroupsStore } from '@/stores/groups'
import type { StudyGroup } from '@/types/social'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import LoadError from '@/components/ui/LoadError.vue'

const groups = useGroupsStore()
onMounted(() => void groups.loadGroups())
const creating = ref(false)
const search = ref('')

function matches(group: StudyGroup): boolean {
  const term = search.value.trim().toLowerCase()
  return (
    !term ||
    group.name.toLowerCase().includes(term) ||
    group.topic.toLowerCase().includes(term) ||
    group.description.toLowerCase().includes(term)
  )
}

const mine = computed(() => groups.myGroups.filter(matches))
const discover = computed(() => groups.discoverGroups.filter(matches))

const card = 'rounded-[18px] border border-border bg-surface'
</script>

<template>
  <div class="mx-auto flex max-w-4xl flex-col gap-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Grupos de estudo</h1>
        <p class="mt-1 text-sm text-muted">
          Estude junto com poucas pessoas: cronograma, revisão em dupla e desafios.
        </p>
      </div>
      <button type="button" class="primary-button compact" @click="creating = true">
        <i class="bi bi-plus-lg" aria-hidden="true" /> Criar grupo
      </button>
    </header>

    <label class="relative block">
      <span class="sr-only">Buscar grupos</span>
      <i
        class="bi bi-search pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm text-muted"
        aria-hidden="true"
      />
      <input
        v-model="search"
        type="search"
        class="w-full rounded-xl border border-border bg-surface py-2.5 pr-3.5 pl-10 text-sm text-text transition outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
        placeholder="Buscar por nome ou foco"
      />
    </label>

    <section
      v-for="block in [
        { id: 'mine', title: 'Seus grupos', list: mine },
        { id: 'discover', title: 'Descobrir', list: discover },
      ]"
      :key="block.id"
      :aria-labelledby="`${block.id}-title`"
    >
      <h2 :id="`${block.id}-title`" class="mb-3 text-base font-extrabold text-text">
        {{ block.title }} <span class="font-bold text-muted">· {{ block.list.length }}</span>
      </h2>
      <LoadError
        v-if="groups.failed.groups && !block.list.length"
        compact
        message="Não foi possível carregar os grupos agora."
        @retry="groups.retry()"
      />
      <div
        v-else-if="!groups.loaded"
        class="grid gap-4 sm:grid-cols-2"
        role="status"
        aria-busy="true"
      >
        <span class="sr-only">Carregando grupos…</span>
        <SkeletonBlock v-for="n in 2" :key="n" tone="surface" class="h-36 rounded-[18px]" />
      </div>
      <ul v-else-if="block.list.length" class="grid gap-4 sm:grid-cols-2">
        <li v-for="group in block.list" :key="group.id">
          <GroupCard :group="group" />
        </li>
      </ul>
      <div
        v-else
        :class="[card, 'flex flex-col items-center gap-2 border-dashed px-6 py-8 text-center']"
      >
        <i class="bi bi-person-workspace text-2xl text-muted" aria-hidden="true" />
        <p class="text-sm text-muted">
          {{
            search.trim()
              ? 'Nenhum grupo encontrado.'
              : block.id === 'mine'
                ? 'Você ainda não está em nenhum grupo.'
                : 'Nada pra descobrir por agora.'
          }}
        </p>
        <button
          v-if="block.id === 'mine' && !search.trim()"
          type="button"
          class="mt-1 cursor-pointer text-sm font-bold text-accent hover:underline"
          @click="creating = true"
        >
          Criar o primeiro
        </button>
      </div>
    </section>

    <CreateGroupModal v-model:open="creating" />
  </div>
</template>
