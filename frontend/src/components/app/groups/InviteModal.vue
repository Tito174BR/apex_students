<script setup lang="ts">
// Convidar pro grupo: link de convite (entra direto, mesmo fechado). Pra
// amigos, "Convidar" manda o link numa mensagem direta (as mensagens só
// existem entre amigos — regra do backend).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import PersonRow from '@/components/app/social/PersonRow.vue'
import { useSocialStore } from '@/stores/social'
import { useMessagesStore } from '@/stores/messages'
import { useUiStore } from '@/stores/ui'
import type { StudyGroup } from '@/types/social'

const props = defineProps<{ group: StudyGroup }>()
const open = defineModel<boolean>('open', { required: true })
const social = useSocialStore()
const ui = useUiStore()
const messages = useMessagesStore()
const sending = ref<string | null>(null)
const invited = ref(new Set<string>())

const link = computed(() => `${window.location.origin}/grupos/convite/${props.group.inviteCode}`)
// Só amigos recebem o convite por mensagem.
const candidates = computed(() => social.friends.filter((p) => !props.group.members.includes(p.id)))

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(link.value)
    ui.toast('Link de convite copiado')
  } catch {
    ui.toast(link.value)
  }
}

async function invite(id: string): Promise<void> {
  sending.value = id
  const sent = await messages.sendTo(
    id,
    `Bora estudar junto? Entra no grupo "${props.group.name}": ${link.value}`,
  )
  sending.value = null
  if (!sent) {
    ui.toast('Não deu pra enviar o convite agora.')
    return
  }
  invited.value = new Set(invited.value).add(id)
  ui.toast('Convite enviado por mensagem')
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}
watch(open, (value) => {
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
          class="flex max-h-[calc(100dvh-1rem)] w-full max-w-md flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-title"
        >
          <header class="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div class="min-w-0">
              <h2 id="invite-title" class="text-base font-extrabold text-text">Convidar</h2>
              <p class="truncate text-xs text-muted">{{ group.name }}</p>
            </div>
            <button
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Fechar"
              @click="open = false"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </header>

          <div class="scrollbar-theme min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <p class="text-xs font-extrabold tracking-wide text-muted uppercase">Link de convite</p>
            <div class="mt-2 flex gap-2">
              <input
                :value="link"
                readonly
                aria-label="Link de convite"
                class="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2 text-xs text-text outline-none"
                @focus="($event.target as HTMLInputElement).select()"
              />
              <button type="button" class="primary-button compact" @click="copy">
                <i class="bi bi-link-45deg" aria-hidden="true" /> Copiar
              </button>
            </div>
            <p class="mt-1.5 text-xs text-muted">
              Quem abrir o link entra direto{{
                group.privacy === 'closed' ? ', sem precisar de aprovação' : ''
              }}. Mande só pra quem você conhece.
            </p>

            <p class="mt-6 text-xs font-extrabold tracking-wide text-muted uppercase">
              Seus amigos
            </p>
            <ul v-if="candidates.length" class="mt-3 space-y-3">
              <li v-for="person in candidates" :key="person.id">
                <PersonRow :person="person" compact>
                  <button
                    type="button"
                    class="shrink-0 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition"
                    :class="
                      invited.has(person.id)
                        ? 'border border-border text-muted'
                        : 'bg-accent text-on-accent hover:brightness-110'
                    "
                    :disabled="invited.has(person.id) || sending === person.id"
                    @click="invite(person.id)"
                  >
                    {{ invited.has(person.id) ? 'Convidado' : 'Convidar' }}
                  </button>
                </PersonRow>
              </li>
            </ul>
            <p v-else class="mt-2 text-sm text-muted">
              Convite por mensagem vai só pra amigos (quem se segue mutuamente). Pros outros, mande
              o link.
            </p>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
