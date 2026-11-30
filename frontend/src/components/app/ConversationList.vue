<script setup lang="ts">
// Histórico de conversas com o tutor — painel lateral dentro do chat (coluna
// fixa com o chat expandido, drawer por cima da conversa no modo estreito).
import { computed, ref } from 'vue'
import ConversationItem from './ConversationItem.vue'
import LoadError from '@/components/ui/LoadError.vue'
import RowSkeleton from '@/components/ui/RowSkeleton.vue'
import { useTutorStore, type Conversation } from '@/stores/tutor'

const tutor = useTutorStore()
const query = ref('')
const showArchived = ref(false)

const DAY = 86_400_000

function startOfToday(): number {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
}

const GROUPS = [
  { label: 'Hoje', from: () => startOfToday() },
  { label: 'Ontem', from: () => startOfToday() - DAY },
  { label: 'Últimos 7 dias', from: () => startOfToday() - 7 * DAY },
  { label: 'Últimos 30 dias', from: () => startOfToday() - 30 * DAY },
  { label: 'Mais antigas', from: () => -Infinity },
]

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

const term = computed(() => normalize(query.value.trim()))

// Com busca: procura em todas (inclusive arquivadas, que vêm marcadas).
const searchResults = computed(() =>
  tutor.sortedConversations.filter((c) =>
    [c.title, c.context?.topic ?? '', ...c.messages.map((m) => m.content)].some((field) =>
      normalize(field).includes(term.value),
    ),
  ),
)

// Sem busca: conversas não arquivadas, agrupadas por data (já vêm da mais
// recente pra mais antiga, então cada uma cai no primeiro grupo que alcança).
const groups = computed(() => {
  const buckets = GROUPS.map((g) => ({
    label: g.label,
    from: g.from(),
    items: [] as Conversation[],
  }))
  for (const conversation of tutor.activeConversations) {
    const time = Date.parse(conversation.updatedAt)
    buckets.find((b) => time >= b.from)?.items.push(conversation)
  }
  return buckets.filter((b) => b.items.length)
})

function highlight(text: string): { text: string; hit: boolean }[] {
  const t = term.value
  const index = t ? normalize(text).indexOf(t) : -1
  if (index === -1) return [{ text, hit: false }]
  return [
    { text: text.slice(0, index), hit: false },
    { text: text.slice(index, index + t.length), hit: true },
    { text: text.slice(index + t.length), hit: false },
  ]
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="space-y-3 border-b border-border p-3">
      <button
        type="button"
        class="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-on-accent transition hover:brightness-110"
        @click="tutor.newConversation()"
      >
        <i class="bi bi-pencil-square" aria-hidden="true" /> Nova conversa
      </button>
      <label class="relative block">
        <span class="sr-only">Buscar nas conversas</span>
        <i
          class="bi bi-search pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted"
          aria-hidden="true"
        />
        <input
          v-model="query"
          type="search"
          placeholder="Buscar nas conversas"
          class="w-full rounded-xl border border-border bg-bg py-2.5 pr-3 pl-9 text-sm text-text outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
        />
      </label>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3">
      <LoadError
        v-if="tutor.historyStatus === 'error'"
        compact
        class="mx-1"
        message="Não foi possível carregar suas conversas."
        @retry="tutor.load()"
      />
      <RowSkeleton
        v-else-if="tutor.historyStatus !== 'ready'"
        :count="4"
        square
        label="Carregando conversas…"
        class="px-2"
      />
      <!-- Resultado da busca -->
      <template v-else-if="term">
        <ul v-if="searchResults.length" class="space-y-0.5">
          <ConversationItem
            v-for="conversation in searchResults"
            :key="conversation.id"
            :conversation="conversation"
            :highlight="highlight"
          />
        </ul>
        <p v-else class="px-6 py-12 text-center text-sm text-muted">
          Nenhuma conversa com “{{ query }}”.
        </p>
      </template>

      <template v-else>
        <div
          v-if="!groups.length && !tutor.archivedConversations.length"
          class="flex flex-col items-center gap-2 px-6 py-12 text-center"
        >
          <i class="bi bi-chat-square-text text-3xl text-muted" aria-hidden="true" />
          <p class="text-sm font-bold text-text">Nenhuma conversa ainda</p>
          <p class="text-xs text-muted">Suas conversas com o tutor ficam guardadas aqui.</p>
        </div>

        <section v-for="group in groups" :key="group.label" class="mb-4">
          <h3
            class="px-3 pb-1.5 text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
          >
            {{ group.label }}
          </h3>
          <ul class="space-y-0.5">
            <ConversationItem
              v-for="conversation in group.items"
              :key="conversation.id"
              :conversation="conversation"
            />
          </ul>
        </section>

        <!-- Arquivadas (recolhida) -->
        <section v-if="tutor.archivedConversations.length" class="mt-2 border-t border-border pt-2">
          <button
            type="button"
            class="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase hover:bg-surface-2 hover:text-text"
            :aria-expanded="showArchived"
            @click="showArchived = !showArchived"
          >
            <i class="bi bi-archive" aria-hidden="true" />
            Arquivadas ({{ tutor.archivedConversations.length }})
            <i
              class="bi bi-chevron-down ml-auto transition-transform"
              :class="{ 'rotate-180': showArchived }"
              aria-hidden="true"
            />
          </button>
          <ul v-if="showArchived" class="mt-1 space-y-0.5">
            <ConversationItem
              v-for="conversation in tutor.archivedConversations"
              :key="conversation.id"
              :conversation="conversation"
            />
          </ul>
        </section>
      </template>
    </div>
  </div>
</template>
