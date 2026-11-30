<script setup lang="ts">
// Publicação completa + comentários. Numa dúvida, o autor pode marcar uma
// resposta como aceita (ela sobe pro topo). Usado no modal e em /p/:id.
import { computed, nextTick, ref } from 'vue'
import PostCard from './PostCard.vue'
import { RouterLink } from 'vue-router'
import SocialAvatar from './SocialAvatar.vue'
import RichText from './RichText.vue'
import { profileLink } from '@/lib/socialKinds'
import { relativeTime } from '@/lib/relativeTime'
import { COMMENT_MAX, ME_ID, useSocialStore } from '@/stores/social'
import type { SocialPost } from '@/types/social'

const props = defineProps<{ post: SocialPost }>()
const emit = defineEmits<{ removed: [] }>()

const social = useSocialStore()
const comments = computed(() => social.commentsFor(props.post.id))
const isAuthor = computed(() => props.post.author.id === ME_ID)
const isQuestion = computed(() => props.post.kind === 'duvida')

const text = ref('')
const input = ref<HTMLTextAreaElement | null>(null)
const tooLong = computed(() => text.value.length > COMMENT_MAX)

function send(): void {
  if (!text.value.trim() || tooLong.value) return
  social.addComment(props.post.id, text.value)
  text.value = ''
}

async function focusComment(): Promise<void> {
  await nextTick()
  input.value?.focus()
}

defineExpose({ focusComment })
</script>

<template>
  <div class="flex flex-col gap-4">
    <PostCard :post="post" full @comment="focusComment" @removed="emit('removed')" />

    <section
      class="rounded-[18px] border border-border bg-surface p-4 sm:p-5"
      :aria-label="isQuestion ? 'Respostas' : 'Comentários'"
    >
      <h2 class="text-sm font-extrabold text-text">
        {{ isQuestion ? 'Respostas' : 'Comentários' }}
        <span class="font-bold text-muted">· {{ comments.length }}</span>
      </h2>
      <p v-if="isQuestion && isAuthor && comments.length" class="mt-0.5 text-xs text-muted">
        A resposta que te ajudou a entender pode ser marcada como aceita.
      </p>

      <form class="mt-4 flex items-start gap-3" @submit.prevent="send">
        <SocialAvatar :author="social.me" size="sm" />
        <div class="min-w-0 flex-1">
          <label :for="`comment-${post.id}`" class="sr-only">
            {{ isQuestion ? 'Sua resposta' : 'Seu comentário' }}
          </label>
          <textarea
            :id="`comment-${post.id}`"
            ref="input"
            v-model="text"
            rows="2"
            class="w-full resize-y rounded-xl border bg-bg px-3.5 py-2.5 text-sm text-text transition outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
            :class="tooLong ? 'border-danger' : 'border-border'"
            :placeholder="
              isQuestion
                ? 'Explique o raciocínio, não só a resposta final.'
                : 'Escreva um comentário…'
            "
            @keydown.ctrl.enter="send"
            @keydown.meta.enter="send"
          />
          <div class="mt-2 flex items-center justify-between gap-3">
            <span class="text-xs tabular-nums" :class="tooLong ? 'text-danger' : 'text-muted'">
              <template v-if="text.length > COMMENT_MAX * 0.8"
                >{{ text.length }}/{{ COMMENT_MAX }}</template
              >
            </span>
            <button
              type="submit"
              class="primary-button compact"
              :disabled="!text.trim() || tooLong"
            >
              {{ isQuestion ? 'Responder' : 'Comentar' }}
            </button>
          </div>
        </div>
      </form>

      <p v-if="!comments.length" class="mt-5 text-center text-sm text-muted">
        {{
          isQuestion
            ? 'Ninguém respondeu ainda. Que tal ajudar?'
            : 'Seja a primeira pessoa a comentar.'
        }}
      </p>

      <ul v-else class="mt-5 space-y-4">
        <li
          v-for="comment in comments"
          :key="comment.id"
          class="flex items-start gap-3"
          :class="
            comment.id === post.acceptedCommentId
              ? '-mx-2 rounded-xl border border-accent/30 bg-accent/5 p-2'
              : ''
          "
        >
          <SocialAvatar :author="comment.author" size="sm" />
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-baseline gap-x-1.5 text-sm">
              <RouterLink
                :to="profileLink(comment.author)"
                class="font-extrabold text-text no-underline hover:underline"
                >{{ comment.author.name }}</RouterLink
              >
              <time :datetime="comment.createdAt" class="text-xs text-muted">{{
                relativeTime(comment.createdAt)
              }}</time>
              <span
                v-if="comment.id === post.acceptedCommentId"
                class="inline-flex items-center gap-1 text-[length:calc(11px*var(--font-scale,1))] font-extrabold text-accent"
              >
                <i class="bi bi-check2-circle" aria-hidden="true" /> Resposta aceita
              </span>
            </p>
            <p class="mt-0.5 text-sm leading-relaxed whitespace-pre-line text-text">
              <RichText :text="comment.body" />
            </p>
            <div class="mt-1 flex flex-wrap items-center gap-1 text-xs font-bold">
              <button
                type="button"
                class="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 transition hover:bg-surface-2 disabled:cursor-default disabled:hover:bg-transparent"
                :class="comment.useful ? 'text-accent' : 'text-muted hover:text-text'"
                :aria-pressed="comment.useful"
                :disabled="comment.author.id === ME_ID"
                @click="social.toggleCommentUseful(post.id, comment.id)"
              >
                <i
                  :class="['bi', comment.useful ? 'bi-lightbulb-fill' : 'bi-lightbulb']"
                  aria-hidden="true"
                />
                Útil<span v-if="comment.usefulCount" class="tabular-nums">
                  · {{ comment.usefulCount }}</span
                >
              </button>
              <button
                v-if="isQuestion && isAuthor && comment.author.id !== ME_ID"
                type="button"
                class="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-muted transition hover:bg-surface-2 hover:text-accent"
                :aria-pressed="comment.id === post.acceptedCommentId"
                @click="social.acceptAnswer(post.id, comment.id)"
              >
                <i class="bi bi-check2-circle" aria-hidden="true" />
                {{ comment.id === post.acceptedCommentId ? 'Desmarcar' : 'Aceitar resposta' }}
              </button>
              <button
                v-if="comment.author.id === ME_ID"
                type="button"
                class="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-muted transition hover:bg-surface-2 hover:text-danger"
                @click="social.deleteComment(post.id, comment.id)"
              >
                <i class="bi bi-trash" aria-hidden="true" /> Excluir
              </button>
            </div>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
