<script setup lang="ts">
// Publicação no feed (resumida, abre em modal) ou completa (dentro do modal e
// em /p/:id). A reação é "Útil" em vez de curtida: valoriza o que ajudou a
// aprender, sem ranking de popularidade (docs/pedagogia, regra 13).
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import SocialAvatar from './SocialAvatar.vue'
import RichText from './RichText.vue'
import PostMenu from './PostMenu.vue'
import { postLink } from '@/composables/usePostModal'
import { usePostPlace } from '@/composables/usePostPlace'
import { POST_KINDS, profileLink } from '@/lib/socialKinds'
import { relativeTime } from '@/lib/relativeTime'
import { ME_ID, useSocialStore } from '@/stores/social'
import { useUiStore } from '@/stores/ui'
import type { SocialPost } from '@/types/social'

const props = withDefaults(
  defineProps<{ post: SocialPost; full?: boolean; hidePlace?: boolean }>(),
  { full: false, hidePlace: false },
)
const emit = defineEmits<{ open: []; comment: []; removed: [] }>()

const social = useSocialStore()
const ui = useUiStore()
const { placeInfo } = usePostPlace()
const place = computed(() => (props.hidePlace ? null : placeInfo(props.post.place)))

const kind = computed(() => POST_KINDS[props.post.kind])
const isOwn = computed(() => props.post.author.id === ME_ID)
const answered = computed(() => props.post.kind === 'duvida' && !!props.post.acceptedCommentId)
const acceptedAnswer = computed(() =>
  !props.full && props.post.acceptedCommentId
    ? (social.comments[props.post.id]?.find((c) => c.id === props.post.acceptedCommentId) ?? null)
    : null,
)
// No feed, texto longo fica cortado (o resto abre no modal).
const long = computed(() => !props.full && props.post.body.length > 280)

async function share(): Promise<void> {
  const url = postLink(props.post.id)
  try {
    if (navigator.share) await navigator.share({ title: 'Apex Student', url })
    else {
      await navigator.clipboard.writeText(url)
      ui.toast('Link copiado')
    }
  } catch {
    // compartilhamento cancelado
  }
}

const action =
  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition hover:bg-surface-2 disabled:cursor-default disabled:hover:bg-transparent'

// Cada tipo de publicação com uma cor do tema ativo (paletas próprias por tema).
// Texto sempre escuro/claro do tema sobre fundo suave, para manter o contraste.
const KIND_TONE: Record<string, string> = {
  duvida: 'bg-pop text-on-pop',
  material: 'bg-grow/20 text-text',
  discussao: 'bg-accent/10 text-accent',
}
</script>

<template>
  <article
    class="rounded-[18px] border border-border bg-surface"
    :class="full ? '' : 'transition hover:border-accent/30'"
    :aria-labelledby="`post-${post.id}-author`"
  >
    <header class="flex items-start gap-3 px-4 pt-4 sm:px-5">
      <RouterLink :to="profileLink(post.author)" tabindex="-1" aria-hidden="true">
        <SocialAvatar :author="post.author" />
      </RouterLink>
      <div class="min-w-0 flex-1">
        <p class="flex flex-wrap items-baseline gap-x-1.5 text-sm">
          <RouterLink
            :id="`post-${post.id}-author`"
            :to="profileLink(post.author)"
            class="font-extrabold text-text no-underline hover:underline"
            >{{ post.author.name }}</RouterLink
          >
          <span v-if="isOwn" class="text-xs font-bold text-muted">· você</span>
        </p>
        <p v-if="post.author.headline" class="truncate text-xs text-muted">
          {{ post.author.headline }}
        </p>
        <p class="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
          <time :datetime="post.createdAt">{{ relativeTime(post.createdAt) }}</time>
          <template v-if="place">
            ·
            <RouterLink
              :to="place.path"
              class="inline-flex min-w-0 items-center gap-1 font-bold text-muted no-underline hover:text-accent"
            >
              <i :class="['bi', place.icon]" aria-hidden="true" />
              <span class="truncate">{{ place.label }}</span>
            </RouterLink>
          </template>
          <template v-if="post.visibility === 'followers'">
            · <i class="bi bi-people" aria-label="Só seguidores" title="Só seguidores" />
          </template>
        </p>
      </div>
      <PostMenu :post="post" @removed="emit('removed')" />
    </header>

    <div class="px-4 pt-3 sm:px-5">
      <div class="flex flex-wrap items-center gap-1.5">
        <span
          class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[length:calc(11px*var(--font-scale,1))] font-extrabold"
          :class="KIND_TONE[post.kind]"
        >
          <i :class="['bi', kind.icon]" aria-hidden="true" /> {{ kind.label }}
        </span>
        <span
          v-if="post.topic"
          class="rounded-full border border-border px-2 py-0.5 text-[length:calc(11px*var(--font-scale,1))] font-bold text-muted"
        >
          {{ post.topic.label }}
        </span>
        <span
          v-if="answered"
          class="inline-flex items-center gap-1 rounded-full border border-grow/50 bg-grow/10 px-2 py-0.5 text-[length:calc(11px*var(--font-scale,1))] font-extrabold text-text"
        >
          <i class="bi bi-check2-circle text-grow" aria-hidden="true" /> Respondida
        </span>
      </div>

      <p
        class="mt-2.5 text-[length:calc(15px*var(--font-scale,1))] leading-relaxed whitespace-pre-line text-text"
        :class="{ 'line-clamp-5': long }"
      >
        <RichText :text="post.body" />
      </p>
      <button
        v-if="long"
        type="button"
        class="mt-1 cursor-pointer text-xs font-bold text-accent hover:underline"
        @click="emit('open')"
      >
        Ver publicação completa
      </button>

      <!-- Prévia da resposta aceita -->
      <button
        v-if="acceptedAnswer"
        type="button"
        class="mt-3 block w-full cursor-pointer rounded-xl border border-accent/30 bg-accent/5 px-3 py-2.5 text-left"
        @click="emit('open')"
      >
        <span class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold text-accent">
          <i class="bi bi-check2-circle" aria-hidden="true" /> Resposta aceita ·
          {{ acceptedAnswer.author.name }}
        </span>
        <span class="mt-0.5 line-clamp-2 block text-sm text-text">{{ acceptedAnswer.body }}</span>
      </button>
    </div>

    <footer class="mt-3 flex items-center gap-1 border-t border-border px-2 py-1.5 sm:px-3">
      <button
        type="button"
        :class="[action, post.useful ? 'text-accent' : 'text-muted hover:text-text']"
        :aria-pressed="post.useful"
        :disabled="isOwn"
        :title="isOwn ? 'Sua publicação' : 'Marcar como útil'"
        @click="social.toggleUseful(post.id)"
      >
        <i
          :class="['bi', post.useful ? 'bi-lightbulb-fill text-pop-2' : 'bi-lightbulb']"
          aria-hidden="true"
        />
        Útil<span v-if="post.usefulCount" class="tabular-nums">· {{ post.usefulCount }}</span>
      </button>
      <button
        type="button"
        :class="[action, 'text-muted hover:text-text']"
        @click="full ? emit('comment') : emit('open')"
      >
        <i class="bi bi-chat" aria-hidden="true" />
        {{ post.kind === 'duvida' ? 'Responder' : 'Comentar'
        }}<span v-if="post.commentCount" class="tabular-nums">· {{ post.commentCount }}</span>
      </button>
      <button
        type="button"
        :class="[action, 'ml-auto', post.saved ? 'text-accent' : 'text-muted hover:text-text']"
        :aria-pressed="post.saved"
        :aria-label="post.saved ? 'Remover dos salvos' : 'Salvar'"
        :title="post.saved ? 'Remover dos salvos' : 'Salvar'"
        @click="social.toggleSave(post.id)"
      >
        <i
          :class="['bi', post.saved ? 'bi-bookmark-fill text-pop-2' : 'bi-bookmark']"
          aria-hidden="true"
        />
      </button>
      <button
        type="button"
        :class="[action, 'text-muted hover:text-text']"
        aria-label="Compartilhar"
        title="Compartilhar"
        @click="share"
      >
        <i class="bi bi-share" aria-hidden="true" />
      </button>
    </footer>
  </article>
</template>
