<script setup lang="ts">
// Recomendações do assunto do próximo passo (BR-RECO-001): primeiro o que a comunidade postou,
// depois os links que a equipe aprovou da busca na web. Só cartão com link, nada incorporado.
import { ref, watch } from 'vue'
import { api } from '@/lib/api'
import type { RecommendationKind } from '@/types/api'

const props = defineProps<{
  /** Id do assunto como a tela o conhece: `<disciplina>:<assunto>`. */
  topicRef: string
  topicTitle: string
}>()

interface Item {
  url: string
  kind: RecommendationKind
  title: string
  community: boolean
}

const KIND: Record<RecommendationKind, { icon: string; label: string }> = {
  VIDEO: { icon: 'bi-youtube', label: 'Vídeo' },
  INSTAGRAM: { icon: 'bi-instagram', label: 'Instagram' },
  BOOK: { icon: 'bi-book', label: 'Livro' },
  PAGE: { icon: 'bi-link-45deg', label: 'Página' },
}

const items = ref<Item[]>([])
const loading = ref(true)
const failed = ref(false)

async function load(): Promise<void> {
  loading.value = true
  failed.value = false
  const topicId = props.topicRef.split(':').slice(-1)[0]!
  const [community, approved] = await Promise.allSettled([
    api.getTopicCommunityLinks(topicId),
    api.getTopicRecommendations(props.topicRef),
  ])
  const seen = new Set<string>()
  const merged: Item[] = []
  if (community.status === 'fulfilled')
    for (const link of community.value.items)
      merged.push({
        url: link.url,
        kind: link.kind,
        title: link.author ? `Postado por ${link.author.name}` : 'Postado na comunidade',
        community: true,
      })
  if (approved.status === 'fulfilled')
    for (const item of approved.value.items) merged.push({ ...item, community: false })
  items.value = merged.filter((item) => !seen.has(item.url) && seen.add(item.url))
  failed.value = community.status === 'rejected' && approved.status === 'rejected'
  loading.value = false
}

watch(() => props.topicRef, load, { immediate: true })

function host(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '')
}
</script>

<template>
  <section
    class="rounded-2xl border border-border bg-surface p-5 shadow-sm"
    aria-labelledby="recommendations-title"
    data-testid="recommendations"
  >
    <h2
      id="recommendations-title"
      class="flex items-center gap-2 text-[length:calc(15px*var(--font-scale,1))] font-extrabold text-text"
    >
      <i class="bi bi-lightbulb text-accent" aria-hidden="true" /> Para estudar mais
    </h2>
    <p
      class="mt-0.5 truncate text-[length:calc(11px*var(--font-scale,1))] font-semibold text-muted"
    >
      {{ topicTitle }}
    </p>

    <div v-if="loading" class="mt-4 space-y-2" aria-hidden="true">
      <div v-for="n in 3" :key="n" class="h-12 animate-pulse rounded-xl bg-surface-2" />
    </div>
    <p
      v-else-if="failed"
      class="mt-4 text-[length:calc(12px*var(--font-scale,1))] text-muted"
      role="status"
    >
      Não foi possível carregar as recomendações agora.
    </p>
    <p
      v-else-if="!items.length"
      class="mt-4 text-[length:calc(12px*var(--font-scale,1))] text-muted"
      role="status"
    >
      Ainda não há recomendações para este assunto. Poste um link útil na comunidade marcando o
      assunto e ele aparece aqui.
    </p>
    <ul v-else class="mt-4 space-y-2">
      <li v-for="item in items" :key="item.url">
        <a
          :href="item.url"
          target="_blank"
          rel="noopener noreferrer nofollow"
          class="flex items-center gap-3 rounded-xl border border-border p-3 transition hover:border-accent/60 hover:bg-surface-2"
        >
          <span
            class="grid h-9 w-9 flex-none place-items-center rounded-lg bg-accent/12 text-accent"
            aria-hidden="true"
          >
            <i class="bi" :class="KIND[item.kind].icon" />
          </span>
          <span class="min-w-0 flex-1">
            <span
              class="block truncate text-[length:calc(13px*var(--font-scale,1))] font-bold text-text"
              >{{ item.title }}</span
            >
            <span class="block truncate text-[length:calc(11px*var(--font-scale,1))] text-muted">
              {{ KIND[item.kind].label }} · {{ host(item.url) }}
            </span>
          </span>
          <span
            v-if="item.community"
            class="flex-none rounded-full bg-pop px-1.5 py-px text-[length:calc(9px*var(--font-scale,1))] font-extrabold text-on-pop uppercase"
            >Comunidade</span
          >
          <span class="sr-only">(abre em nova aba)</span>
        </a>
      </li>
    </ul>
  </section>
</template>
