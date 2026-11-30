<script setup lang="ts">
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
// Nova conversa: escolhe um amigo (quem se segue mutuamente).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import SocialAvatar from './SocialAvatar.vue'
import { useMessagesStore } from '@/stores/messages'
import { useSocialStore } from '@/stores/social'

const open = defineModel<boolean>('open', { required: true })
const social = useSocialStore()
const messages = useMessagesStore()
const router = useRouter()
const search = ref('')

const friends = computed(() => {
  const term = search.value.trim().toLowerCase()
  return social.friends.filter(
    (p) => !term || p.name.toLowerCase().includes(term) || p.handle.includes(term),
  )
})

async function start(personId: string): Promise<void> {
  const conv = await messages.openWith(personId)
  if (!conv) return
  open.value = false
  void router.push(`/mensagens/${conv.id}`)
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}
watch(open, (value) => {
  search.value = ''
  if (value) window.addEventListener('keydown', onKey)
  else window.removeEventListener('keydown', onKey)
})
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
          aria-labelledby="new-conv-title"
        >
          <header class="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <h2
              id="new-conv-title"
              class="flex items-center gap-2.5 text-base font-extrabold text-text"
            >
              <ModalTitleIcon icon="bi-chat-dots-fill" tone="grow" />Nova conversa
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
              aria-label="Buscar amigos"
              class="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-text transition outline-none placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15"
              placeholder="Buscar amigos"
            />
            <p class="mt-2 text-xs text-muted">
              <i class="bi bi-shield-check text-accent" aria-hidden="true" /> Só amigos (vocês se
              seguem) trocam mensagens.
            </p>
          </div>
          <ul class="scrollbar-theme min-h-0 flex-1 overflow-y-auto px-3 py-3">
            <li v-for="person in friends" :key="person.id">
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-2"
                @click="start(person.id)"
              >
                <SocialAvatar :author="person" />
                <span class="min-w-0">
                  <span class="block truncate text-sm font-bold text-text">{{ person.name }}</span>
                  <span class="block truncate text-xs text-muted">{{ person.headline }}</span>
                </span>
              </button>
            </li>
            <li v-if="!friends.length" class="px-2 py-8 text-center text-sm text-muted">
              {{
                search.trim()
                  ? 'Nenhum amigo encontrado.'
                  : 'Você ainda não tem amigos. Siga de volta quem segue você.'
              }}
            </li>
          </ul>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
