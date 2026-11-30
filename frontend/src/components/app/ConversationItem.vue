<script setup lang="ts">
// Uma linha do histórico do tutor: abrir, renomear, arquivar/desarquivar e
// excluir (com confirmação na própria linha).
import { nextTick, ref } from 'vue'
import { useTutorStore, type Conversation } from '@/stores/tutor'

const props = defineProps<{
  conversation: Conversation
  highlight?: (text: string) => { text: string; hit: boolean }[]
}>()

const tutor = useTutorStore()
const renaming = ref(false)
const renameValue = ref('')
const renameInput = ref<HTMLInputElement | null>(null)
const confirming = ref(false)

function startOfToday(): number {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
}

function timeLabel(iso: string): string {
  const date = new Date(iso)
  return date.getTime() >= startOfToday()
    ? date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')
}

function preview(): string {
  const last = props.conversation.messages[props.conversation.messages.length - 1]
  return last ? last.content.replace(/\s+/g, ' ') : ''
}

async function startRename(): Promise<void> {
  confirming.value = false
  renaming.value = true
  renameValue.value = props.conversation.title
  await nextTick()
  renameInput.value?.select()
}

function commitRename(): void {
  if (!renaming.value) return
  tutor.rename(props.conversation.id, renameValue.value)
  renaming.value = false
}

function parts(text: string) {
  return props.highlight ? props.highlight(text) : [{ text, hit: false }]
}

const isActive = () => props.conversation.id === tutor.activeId
</script>

<template>
  <li class="group relative">
    <form
      v-if="renaming"
      class="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2"
      @submit.prevent="commitRename"
    >
      <input
        ref="renameInput"
        v-model="renameValue"
        aria-label="Novo nome da conversa"
        maxlength="80"
        class="min-w-0 flex-1 rounded-lg border border-accent bg-bg px-2.5 py-1.5 text-sm text-text outline-none"
        @keydown.esc.prevent.stop="renaming = false"
        @blur="commitRename"
      />
    </form>

    <div
      v-else-if="confirming"
      class="flex items-center gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5"
      role="alert"
    >
      <span class="min-w-0 flex-1 truncate text-sm font-bold text-text"
        >Excluir “{{ conversation.title }}”?</span
      >
      <button
        type="button"
        class="cursor-pointer rounded-lg bg-danger px-2.5 py-1 text-xs font-bold text-white"
        @click="tutor.remove(conversation.id)"
      >
        Excluir
      </button>
      <button
        type="button"
        class="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-muted hover:text-text"
        @click="confirming = false"
      >
        Cancelar
      </button>
    </div>

    <template v-else>
      <button
        type="button"
        class="flex w-full cursor-pointer flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left transition"
        :class="isActive() ? 'bg-accent/10' : 'hover:bg-surface-2'"
        :aria-current="isActive() ? 'true' : undefined"
        @click="tutor.select(conversation.id)"
      >
        <span class="flex items-center gap-2">
          <span
            class="min-w-0 flex-1 truncate text-sm font-bold group-focus-within:mr-20 group-hover:mr-20 [@media(hover:none)]:mr-20"
            :class="isActive() ? 'text-accent' : 'text-text'"
          >
            <template v-for="(part, i) in parts(conversation.title)" :key="i">
              <mark v-if="part.hit" class="rounded-sm bg-accent/20 text-inherit">{{
                part.text
              }}</mark>
              <template v-else>{{ part.text }}</template>
            </template>
          </span>
          <span
            class="shrink-0 text-[length:calc(11px*var(--font-scale,1))] text-muted group-focus-within:hidden group-hover:hidden [@media(hover:none)]:hidden"
            >{{ timeLabel(conversation.updatedAt) }}</span
          >
        </span>
        <span class="truncate text-xs text-muted">{{ preview() }}</span>
        <span class="mt-1 flex flex-wrap gap-1.5">
          <span
            v-if="conversation.context"
            class="inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-surface-2 px-2 py-0.5 text-[length:calc(10px*var(--font-scale,1))] font-bold text-muted"
          >
            <i class="bi bi-book text-accent" aria-hidden="true" /> {{ conversation.context.topic }}
          </span>
          <span
            v-if="conversation.archived"
            class="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[length:calc(10px*var(--font-scale,1))] font-bold text-muted"
          >
            <i class="bi bi-archive" aria-hidden="true" /> Arquivada
          </span>
        </span>
      </button>
      <!-- Ações no lugar do horário (sempre visíveis em telas de toque) -->
      <div
        class="absolute top-2 right-2 flex gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <button
          type="button"
          class="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface hover:text-text"
          :aria-label="`Renomear “${conversation.title}”`"
          title="Renomear"
          @click="startRename"
        >
          <i class="bi bi-pencil" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface hover:text-text"
          :aria-label="`${conversation.archived ? 'Desarquivar' : 'Arquivar'} “${conversation.title}”`"
          :title="conversation.archived ? 'Desarquivar' : 'Arquivar'"
          @click="tutor.archive(conversation.id, !conversation.archived)"
        >
          <i
            class="bi"
            :class="conversation.archived ? 'bi-box-arrow-up' : 'bi-archive'"
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          class="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface hover:text-danger"
          :aria-label="`Excluir “${conversation.title}”`"
          title="Excluir"
          @click="confirming = true"
        >
          <i class="bi bi-trash3" aria-hidden="true" />
        </button>
      </div>
    </template>
  </li>
</template>
