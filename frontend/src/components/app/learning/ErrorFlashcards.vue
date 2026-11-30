<script setup lang="ts">
// Cartões de revisão feitos a partir do caderno de erros: frente = a questão,
// verso = a regra certa. É recuperação ativa (tentar lembrar antes de virar —
// docs/pedagogia/formatos.md#flashcards) só como autoteste: NÃO mexe no
// progresso nem agenda revisão (isso é regra do backend, por item).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useLearningStore, type ErrorEntry, type ErrorType } from '@/stores/learning'

const open = defineModel<boolean>('open', { required: true })
const learning = useLearningStore()

const TYPE_LABEL: Record<ErrorType, string> = {
  'nao-sabia': 'Não sabia',
  interpretei: 'Interpretei errado',
  distracao: 'Distração',
  chute: 'Chute',
}

// Só entra quem tem o que mostrar no verso.
const deck = computed(() => learning.errorLog.filter((e) => e.rule.trim() || e.why.trim()))

const queue = ref<ErrorEntry[]>([])
const flipped = ref(false)
const remembered = ref(0)
const retried = ref(new Set<string>())

function reset(): void {
  queue.value = [...deck.value]
  flipped.value = false
  remembered.value = 0
  retried.value = new Set()
}

const current = computed(() => queue.value[0] ?? null)
const done = computed(() => open.value && !current.value && deck.value.length > 0)

// "Ainda não" volta uma vez pro fim da fila (recuperar de novo daqui a pouco).
function answer(rememberedIt: boolean): void {
  const card = queue.value.shift()
  if (!card) return
  if (rememberedIt) remembered.value += 1
  else if (!retried.value.has(card.id)) {
    retried.value.add(card.id)
    queue.value.push(card)
  }
  flipped.value = false
}

function topicName(card: ErrorEntry): string {
  return learning.topics[card.topicId]?.topic ?? ''
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
  else if (event.key === ' ' && current.value && !flipped.value) {
    event.preventDefault()
    flipped.value = true
  }
}

watch(open, (value) => {
  if (value) {
    reset()
    window.addEventListener('keydown', onKey)
  } else window.removeEventListener('keydown', onKey)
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
        class="fixed inset-0 z-[72] grid place-items-center bg-black/50 p-3 sm:p-4"
        @click.self="open = false"
      >
        <div
          class="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col rounded-[18px] border border-border bg-surface shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="flashcards-title"
        >
          <header class="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 id="flashcards-title" class="text-base font-extrabold text-text">
                Cartões do caderno de erros
              </h2>
              <p class="text-xs text-muted">
                Tente lembrar antes de virar. É só treino — não muda seu progresso.
              </p>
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

          <div class="min-h-0 overflow-y-auto overscroll-contain p-5">
            <!-- Sem cartões -->
            <div v-if="!deck.length" class="flex flex-col items-center gap-2 py-8 text-center">
              <i class="bi bi-journal-x text-3xl text-muted" aria-hidden="true" />
              <p class="text-sm font-bold text-text">Ainda não há cartões</p>
              <p class="max-w-xs text-xs text-muted">
                Os cartões saem do caderno de erros: registre a regra certa de um erro ou chute numa
                sessão e ele aparece aqui.
              </p>
            </div>

            <!-- Fim da rodada -->
            <div v-else-if="done" class="flex flex-col items-center gap-3 py-6 text-center">
              <span
                class="grid h-14 w-14 place-items-center rounded-2xl bg-accent/12 text-2xl text-accent"
                aria-hidden="true"
              >
                <i class="bi bi-check2-all" />
              </span>
              <p class="text-base font-extrabold text-text">Rodada concluída</p>
              <p class="text-sm text-muted">
                Você lembrou {{ remembered }} de {{ deck.length }}
                {{ deck.length === 1 ? 'cartão' : 'cartões' }} sem consultar.
              </p>
              <button type="button" class="primary-button compact mt-1" @click="reset">
                <i class="bi bi-arrow-repeat" aria-hidden="true" /> Revisar de novo
              </button>
            </div>

            <!-- Cartão -->
            <template v-else-if="current">
              <p class="mb-2 text-xs font-bold text-muted">
                {{ queue.length }}
                {{ queue.length === 1 ? 'cartão restante' : 'cartões restantes' }}
                <template v-if="retried.has(current.id)"> · de novo</template>
              </p>
              <button
                type="button"
                class="flex min-h-48 w-full cursor-pointer flex-col justify-center rounded-2xl border p-5 text-left transition"
                :class="
                  flipped
                    ? 'border-accent/50 bg-accent/6'
                    : 'border-border bg-bg hover:border-accent/40'
                "
                :aria-label="flipped ? 'Verso do cartão' : 'Virar o cartão'"
                @click="flipped = true"
              >
                <span
                  class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
                >
                  {{ topicName(current) }}
                  <template v-if="current.type">
                    ·
                    {{
                      current.type === 'chute' && current.answeredCorrectly
                        ? 'Chute (acertou)'
                        : TYPE_LABEL[current.type]
                    }}</template
                  >
                </span>
                <span class="mt-2 text-base font-bold text-text">
                  {{ current.question || 'Qual era a regra desse erro?' }}
                </span>
                <template v-if="flipped">
                  <span v-if="current.rule" class="mt-4 text-sm text-text">
                    <strong>Regra certa:</strong> {{ current.rule }}
                  </span>
                  <span v-if="current.why" class="mt-2 text-sm text-muted">
                    <strong>Por quê:</strong> {{ current.why }}
                  </span>
                </template>
                <span v-else class="mt-4 text-xs text-muted">
                  <i class="bi bi-arrow-repeat" aria-hidden="true" /> Toque ou aperte espaço pra
                  virar
                </span>
              </button>

              <div v-if="flipped" class="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="cursor-pointer rounded-xl border border-border px-3 py-2.5 text-sm font-bold text-text transition hover:border-accent/50"
                  @click="answer(false)"
                >
                  <i class="bi bi-arrow-counterclockwise text-muted" aria-hidden="true" /> Ainda não
                </button>
                <button
                  type="button"
                  class="cursor-pointer rounded-xl bg-accent px-3 py-2.5 text-sm font-bold text-on-accent transition hover:brightness-110"
                  @click="answer(true)"
                >
                  <i class="bi bi-check-lg" aria-hidden="true" /> Lembrei
                </button>
              </div>
            </template>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
