<script setup lang="ts">
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
// "Novo post": modal global (abre do menu ☰, do feed ou de qualquer página).
// O rascunho fica guardado se fechar sem publicar. A validação de verdade
// (tamanho, conteúdo, quem vê) será do backend social.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SocialAvatar from './SocialAvatar.vue'
import { POST_KINDS } from '@/lib/socialKinds'
import { countHashtags, extractHashtags, MAX_TAGS_PER_POST } from '@/lib/hashtags'
import { useLearningStore } from '@/stores/learning'
import { useGroupsStore } from '@/stores/groups'
import { usePostPlace } from '@/composables/usePostPlace'
import { POST_MAX, useSocialStore } from '@/stores/social'
import { useUiStore } from '@/stores/ui'
import type { PostKind, PostVisibility } from '@/types/social'

const social = useSocialStore()
const learning = useLearningStore()
const groups = useGroupsStore()
const { placeInfo, placeValue, parsePlace } = usePostPlace()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()

const textarea = ref<HTMLTextAreaElement | null>(null)
const topicText = ref('')

const draft = computed(() => social.draft)
const length = computed(() => draft.value?.body.length ?? 0)
const tooLong = computed(() => length.value > POST_MAX)
const canPublish = computed(() => !!draft.value?.body.trim() && !tooLong.value)

// Hashtags: as detectadas no texto e sugestões das mais usadas que faltam.
const tags = computed(() => extractHashtags(draft.value?.body ?? ''))
const tooManyTags = computed(() => countHashtags(draft.value?.body ?? '') > MAX_TAGS_PER_POST)
const suggestedTags = computed(() =>
  social
    .trendingTags(8)
    .map((t) => t.tag)
    .filter((t) => !tags.value.includes(t))
    .slice(0, 5),
)

function addTag(tag: string): void {
  if (!draft.value) return
  const body = draft.value.body
  draft.value.body = `${body}${body && !/\s$/.test(body) ? ' ' : ''}#${tag} `
  textarea.value?.focus()
}

// Sugestões de assunto: os da sua trilha primeiro, depois os da comunidade.
const topicOptions = computed(() => {
  const mine = Object.values(learning.topics).map((t) => ({ id: t.id, label: t.topic }))
  const labels = new Set(mine.map((t) => t.label))
  return [
    ...mine,
    ...social.topics.filter((l) => !labels.has(l)).map((label) => ({ id: undefined, label })),
  ]
})

function syncTopic(): void {
  if (!draft.value) return
  const label = topicText.value.trim().slice(0, 60)
  const known = topicOptions.value.find((t) => t.label.toLowerCase() === label.toLowerCase())
  draft.value.topic = label ? { id: known?.id, label: known?.label ?? label } : null
}

function setKind(kind: PostKind): void {
  if (draft.value) draft.value.kind = kind
}

// Onde publicar: feed geral, uma comunidade que você participa ou um grupo seu.
const isGroupPlace = computed(() => draft.value?.place?.type === 'group')

function setPlace(event: Event): void {
  if (draft.value) draft.value.place = parsePlace((event.target as HTMLSelectElement).value)
}

function setVisibility(event: Event): void {
  if (draft.value)
    draft.value.visibility = (event.target as HTMLSelectElement).value as PostVisibility
}

const publishing = ref(false)

async function publish(): Promise<void> {
  if (publishing.value) return
  syncTopic()
  publishing.value = true
  const post = await social.publish()
  publishing.value = false
  if (!post) {
    ui.toast('Não deu pra publicar agora. Tente de novo.')
    return
  }
  ui.toast('Publicado na comunidade')
  // Vai pra onde o post foi parar (se já não estiver lá).
  const target = placeInfo(post.place)?.path ?? '/feed'
  if (route.path !== target) void router.push(target)
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') social.closeComposer()
}

watch(
  () => social.composerOpen,
  async (open) => {
    if (open) {
      topicText.value = social.draft?.topic?.label ?? ''
      window.addEventListener('keydown', onKey)
      await nextTick()
      textarea.value?.focus()
    } else window.removeEventListener('keydown', onKey)
  },
  { immediate: true },
)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const KIND_ORDER: PostKind[] = ['duvida', 'material', 'discussao']
const label = 'mb-1.5 block text-xs font-extrabold tracking-wide text-muted uppercase'
const field =
  'w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-sm text-text outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15'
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
        v-if="social.composerOpen && draft"
        class="fixed inset-0 z-[72] grid place-items-center bg-black/50 p-2 sm:p-4"
        @click.self="social.closeComposer()"
      >
        <form
          class="flex max-h-[calc(100dvh-1rem)] w-full max-w-xl flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl sm:max-h-[88dvh]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="composer-title"
          @submit.prevent="publish"
        >
          <header class="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div class="flex min-w-0 items-center gap-3">
              <SocialAvatar :author="social.me" />
              <div class="min-w-0">
                <h2
                  id="composer-title"
                  class="flex items-center gap-2.5 text-base font-extrabold text-text"
                >
                  <ModalTitleIcon icon="bi-pencil-square" tone="pop" />
                  Nova publicação
                </h2>
                <p class="truncate text-xs text-muted">{{ social.me.name }}</p>
              </div>
            </div>
            <button
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Fechar (o rascunho fica salvo)"
              @click="social.closeComposer()"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </header>

          <div class="scrollbar-theme min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <fieldset>
              <legend :class="label">Tipo</legend>
              <div class="grid grid-cols-3 gap-2" role="radiogroup">
                <label
                  v-for="kind in KIND_ORDER"
                  :key="kind"
                  class="flex cursor-pointer flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-bold transition focus-within:ring-3 focus-within:ring-accent/25"
                  :class="
                    draft.kind === kind
                      ? 'border-accent bg-accent/10 text-accent'
                      : 'border-border text-text hover:border-accent/50'
                  "
                >
                  <input
                    type="radio"
                    name="post-kind"
                    class="sr-only"
                    :value="kind"
                    :checked="draft.kind === kind"
                    @change="setKind(kind)"
                  />
                  <i :class="['bi text-base', POST_KINDS[kind].icon]" aria-hidden="true" />
                  {{ POST_KINDS[kind].label }}
                </label>
              </div>
              <p class="mt-2 text-xs text-muted">{{ POST_KINDS[draft.kind].hint }}</p>
            </fieldset>

            <div>
              <label for="composer-body" :class="label">Texto</label>
              <textarea
                id="composer-body"
                ref="textarea"
                v-model="draft.body"
                rows="7"
                :class="[field, 'resize-y', tooLong ? '!border-danger' : '']"
                :placeholder="
                  draft.kind === 'duvida'
                    ? 'Ex.: Não entendo por que… Já tentei… Travei em…'
                    : 'Escreva aqui…'
                "
                @keydown.ctrl.enter="publish"
                @keydown.meta.enter="publish"
              />
              <div class="mt-1.5 flex items-start justify-between gap-3">
                <div class="flex min-w-0 flex-wrap items-center gap-1 text-xs">
                  <template v-if="tags.length">
                    <span
                      v-for="tag in tags"
                      :key="tag"
                      class="rounded-full bg-accent/10 px-2 py-0.5 font-bold text-accent"
                      >#{{ tag }}</span
                    >
                  </template>
                  <template v-else-if="suggestedTags.length">
                    <span class="text-muted">Use # pra marcar, ex.:</span>
                  </template>
                  <button
                    v-for="tag in suggestedTags.slice(0, tags.length ? 3 : 5)"
                    :key="`s-${tag}`"
                    type="button"
                    class="cursor-pointer rounded-full border border-dashed border-border px-2 py-0.5 font-bold text-muted transition hover:border-accent/50 hover:text-accent"
                    :aria-label="`Adicionar #${tag}`"
                    @click="addTag(tag)"
                  >
                    + #{{ tag }}
                  </button>
                </div>
                <span
                  class="shrink-0 text-xs tabular-nums"
                  :class="tooLong ? 'text-danger' : 'text-muted'"
                  >{{ length }}/{{ POST_MAX }}</span
                >
              </div>
              <p v-if="tooManyTags" class="mt-1 text-xs text-danger" role="status">
                Só as {{ MAX_TAGS_PER_POST }} primeiras hashtags valem pra busca.
              </p>
            </div>

            <div>
              <label for="composer-place" :class="label">Publicar em</label>
              <select
                id="composer-place"
                :class="field"
                :value="placeValue(draft.place)"
                @change="setPlace"
              >
                <option value="">Feed geral (sem comunidade)</option>
                <optgroup v-if="groups.myCommunities.length" label="Suas comunidades">
                  <option
                    v-for="community in groups.myCommunities"
                    :key="community.id"
                    :value="`community:${community.id}`"
                  >
                    {{ community.name }}
                  </option>
                </optgroup>
                <optgroup v-if="groups.myGroups.length" label="Seus grupos (só membros veem)">
                  <option
                    v-for="group in groups.myGroups"
                    :key="group.id"
                    :value="`group:${group.id}`"
                  >
                    {{ group.name }}
                  </option>
                </optgroup>
              </select>
            </div>

            <div
              class="grid gap-4"
              :class="isGroupPlace ? '' : 'sm:grid-cols-[minmax(0,1fr)_170px]'"
            >
              <div>
                <label for="composer-topic" :class="label">Assunto (opcional)</label>
                <input
                  id="composer-topic"
                  v-model="topicText"
                  list="composer-topics"
                  maxlength="60"
                  :class="field"
                  placeholder="Ex.: Frações"
                  @change="syncTopic"
                />
                <datalist id="composer-topics">
                  <option v-for="topic in topicOptions" :key="topic.label" :value="topic.label" />
                </datalist>
              </div>
              <div v-if="!isGroupPlace">
                <label for="composer-visibility" :class="label">Quem vê</label>
                <select
                  id="composer-visibility"
                  :class="field"
                  :value="draft.visibility"
                  @change="setVisibility"
                >
                  <option value="public">Todo mundo</option>
                  <option value="followers">Só seguidores</option>
                </select>
              </div>
            </div>

            <p class="flex items-start gap-2 rounded-xl bg-bg px-3 py-2.5 text-xs text-muted">
              <i class="bi bi-shield-check mt-px text-accent" aria-hidden="true" />
              Não publique dados pessoais (telefone, endereço, documentos) nem respostas de provas
              em andamento.
            </p>
          </div>

          <footer
            class="flex items-center justify-between gap-3 border-t border-border px-5 py-3.5"
          >
            <button
              v-if="draft.body.trim()"
              type="button"
              class="cursor-pointer text-xs font-bold text-muted hover:text-danger"
              @click="social.discardDraft()"
            >
              Descartar rascunho
            </button>
            <span v-else class="hidden text-xs text-muted sm:inline">Ctrl + Enter publica</span>
            <div class="ml-auto flex gap-2">
              <button
                type="button"
                class="cursor-pointer rounded-lg px-4 py-2 text-sm font-bold text-muted transition hover:bg-surface-2 hover:text-text"
                @click="social.closeComposer()"
              >
                Fechar
              </button>
              <button type="submit" class="primary-button compact" :disabled="!canPublish">
                Publicar
              </button>
            </div>
          </footer>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>
