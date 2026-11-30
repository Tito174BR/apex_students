<script setup lang="ts">
// Flashcards: cartões próprios com revisão espaçada. O limite de cartões novos
// por dia e o calendário das revisões vêm do servidor (BR-STUDY-008 a 010).
import { computed, onMounted, ref } from 'vue'
import { useFlashcardsStore } from '@/stores/flashcards'
import UpgradeNudge from '@/components/app/billing/UpgradeNudge.vue'
import type { Flashcard, FlashcardRating } from '@/lib/api'

const store = useFlashcardsStore()
const tab = ref<'review' | 'cards'>('review')
const front = ref('')
const back = ref('')
const discipline = ref('')
const flipped = ref(false)
const editingId = ref<string | null>(null)

onMounted(() => void store.load())

const current = computed(() => store.due[0] ?? null)

// Treino livre: repassa os cartões que você já viu, sem mexer no calendário das revisões (o servidor
// continua dono do agendamento). "Errei" manda o cartão para o fim da fila; "Lembrei" tira da fila.
const free = ref<Flashcard[] | null>(null)
const seen = computed(() => store.items.filter((card) => card.reviews > 0))
const shown = computed(() => (free.value ? (free.value[0] ?? null) : current.value))

function startFree(): void {
  const deck = [...seen.value]
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j]!, deck[i]!]
  }
  free.value = deck
  flipped.value = false
}

function exitFree(): void {
  free.value = null
  flipped.value = false
}

function freeRate(remembered: boolean): void {
  const [card, ...rest] = free.value ?? []
  if (!card) return
  free.value = remembered ? rest : [...rest, card]
  flipped.value = false
}
const summary = computed(() => store.summary)
const formValid = computed(() => front.value.trim() !== '' && back.value.trim() !== '')

const RATINGS: { rating: FlashcardRating; label: string; hint: string; tone: string }[] = [
  { rating: 'AGAIN', label: 'Errei', hint: 'volta já', tone: 'border-danger/50 text-danger' },
  {
    rating: 'HARD',
    label: 'Difícil',
    hint: 'repete o intervalo',
    tone: 'border-amber-500/50 text-amber-500',
  },
  { rating: 'GOOD', label: 'Bom', hint: 'avança', tone: 'border-grow/50 text-grow' },
  {
    rating: 'EASY',
    label: 'Fácil',
    hint: 'avança dobrado',
    tone: 'border-emerald-500/50 text-emerald-500',
  },
]

async function save(): Promise<void> {
  if (!formValid.value || store.saving) return
  const input = {
    front: front.value,
    back: back.value,
    ...(discipline.value.trim() ? { discipline: discipline.value } : {}),
  }
  const ok = editingId.value
    ? await store.update(editingId.value, input)
    : await store.create(input)
  if (ok) cancelEdit()
}

function edit(id: string): void {
  const card = store.items.find((item) => item.id === id)
  if (!card) return
  editingId.value = id
  front.value = card.front
  back.value = card.back
  discipline.value = card.discipline ?? ''
  tab.value = 'cards'
}

function cancelEdit(): void {
  editingId.value = null
  front.value = ''
  back.value = ''
  discipline.value = ''
}

async function rate(rating: FlashcardRating): Promise<void> {
  const card = current.value
  if (!card) return
  flipped.value = false
  await store.review(card.id, rating)
}

function nextLabel(dueAt: string): string {
  const days = Math.round((new Date(dueAt).getTime() - Date.now()) / 86_400_000)
  if (new Date(dueAt).getTime() <= Date.now()) return 'agora'
  return days <= 1 ? 'amanhã' : `em ${days} dias`
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold tracking-[-0.03em] text-text">Flashcards</h1>
        <p class="mt-1 text-sm text-muted">
          Crie cartões com o que você precisa fixar. As revisões voltam no tempo certo: 1, 3, 7 e 21
          dias.
        </p>
      </div>
      <p
        v-if="summary"
        class="rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-bold text-muted"
        data-testid="flashcard-quota"
      >
        Cartões novos hoje:
        <span :class="summary.remainingToday === 0 ? 'text-danger' : 'text-text'"
          >{{ summary.createdToday }} de {{ summary.limitPerDay }}</span
        >
      </p>
    </header>

    <UpgradeNudge reason="flashcards" />

    <div class="flex gap-1 border-b border-border" role="tablist" aria-label="Flashcards">
      <button
        v-for="item in [
          { id: 'review' as const, label: `Revisar${summary ? ` (${summary.due})` : ''}` },
          { id: 'cards' as const, label: `Meus cartões${summary ? ` (${summary.total})` : ''}` },
        ]"
        :key="item.id"
        type="button"
        role="tab"
        :aria-selected="tab === item.id"
        class="-mb-px cursor-pointer border-b-2 px-4 py-2.5 text-sm font-bold transition"
        :class="
          tab === item.id
            ? 'border-accent text-text'
            : 'border-transparent text-muted hover:text-text'
        "
        @click="tab = item.id"
      >
        {{ item.label }}
      </button>
    </div>

    <p
      v-if="store.status === 'error'"
      role="alert"
      class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      Não foi possível carregar seus flashcards.
      <button type="button" class="cursor-pointer font-bold underline" @click="store.load()">
        Tentar de novo
      </button>
    </p>

    <!-- Revisar -->
    <section v-if="tab === 'review'" aria-label="Revisar flashcards">
      <div
        v-if="shown"
        class="mx-auto flex w-full max-w-xl flex-col gap-4"
        data-testid="review-card"
      >
        <p
          v-if="free"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent/8 px-3 py-2 text-xs text-text"
          data-testid="free-banner"
        >
          <span><strong>Treino livre.</strong> Não muda o calendário das suas revisões.</span>
          <button type="button" class="cursor-pointer font-bold text-accent" @click="exitFree">
            Sair do treino
          </button>
        </p>
        <button
          type="button"
          class="min-h-56 cursor-pointer rounded-3xl border border-border bg-surface p-6 text-left shadow-sm transition hover:border-accent/50"
          :aria-label="flipped ? 'Mostrar a frente' : 'Mostrar o verso'"
          @click="flipped = !flipped"
        >
          <span
            class="text-[length:calc(11px*var(--font-scale,1))] font-bold tracking-wide text-muted uppercase"
          >
            {{ flipped ? 'Verso' : 'Frente' }}
            <template v-if="shown.discipline"> · {{ shown.discipline }}</template>
          </span>
          <span
            class="mt-3 block text-lg leading-relaxed font-semibold whitespace-pre-line text-text"
          >
            {{ flipped ? shown.back : shown.front }}
          </span>
          <span v-if="!flipped" class="mt-6 block text-xs text-muted"
            >Toque para ver a resposta</span
          >
        </button>

        <div v-if="flipped && free" class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="cursor-pointer rounded-xl border border-danger/50 bg-surface px-3 py-2.5 text-sm font-extrabold text-danger transition hover:bg-surface-2"
            data-testid="free-again"
            @click="freeRate(false)"
          >
            Errei
            <span
              class="block text-[length:calc(10px*var(--font-scale,1))] font-semibold text-muted"
              >volta ao fim da fila</span
            >
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-xl border border-grow/50 bg-surface px-3 py-2.5 text-sm font-extrabold text-grow transition hover:bg-surface-2"
            data-testid="free-got-it"
            @click="freeRate(true)"
          >
            Lembrei
            <span
              class="block text-[length:calc(10px*var(--font-scale,1))] font-semibold text-muted"
              >sai da fila</span
            >
          </button>
        </div>
        <div v-else-if="flipped" class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            v-for="option in RATINGS"
            :key="option.rating"
            type="button"
            class="cursor-pointer rounded-xl border bg-surface px-3 py-2.5 text-sm font-extrabold transition hover:bg-surface-2"
            :class="option.tone"
            @click="rate(option.rating)"
          >
            {{ option.label }}
            <span
              class="block text-[length:calc(10px*var(--font-scale,1))] font-semibold text-muted"
              >{{ option.hint }}</span
            >
          </button>
        </div>
        <p class="text-center text-xs text-muted">
          <template v-if="free"
            >Faltam {{ free.length }} {{ free.length === 1 ? 'cartão' : 'cartões' }} neste
            treino.</template
          >
          <template v-else
            >Restam {{ store.due.length }} {{ store.due.length === 1 ? 'cartão' : 'cartões' }} para
            revisar agora.</template
          >
        </p>
        <button
          v-if="!free && seen.length"
          type="button"
          class="cursor-pointer self-center text-xs font-bold text-accent hover:underline"
          data-testid="free-start"
          @click="startFree"
        >
          <i class="bi bi-arrow-repeat" aria-hidden="true" /> Repetir os que já vi ({{
            seen.length
          }})
        </button>
      </div>

      <p
        v-else-if="store.status === 'ready'"
        class="rounded-[18px] border border-dashed border-grow/40 bg-grow/8 px-5 py-6 text-center text-sm text-text"
      >
        <i class="bi bi-check2-circle text-xl text-grow" aria-hidden="true" /><br />
        {{
          free
            ? 'Você repassou todos os cartões deste treino.'
            : store.items.length
              ? 'Nenhum cartão para revisar agora. Volte mais tarde: eles reaparecem no tempo certo.'
              : 'Você ainda não tem cartões. Crie o primeiro na aba "Meus cartões".'
        }}
        <template v-if="free">
          <br />
          <button
            type="button"
            class="mt-2 cursor-pointer text-xs font-bold text-accent hover:underline"
            @click="exitFree"
          >
            Sair do treino
          </button>
        </template>
        <template v-else-if="seen.length">
          <br />
          <button
            type="button"
            class="secondary-button compact mt-3"
            data-testid="free-start"
            @click="startFree"
          >
            <i class="bi bi-arrow-repeat" aria-hidden="true" /> Repetir os que já vi ({{
              seen.length
            }})
          </button>
        </template>
      </p>
    </section>

    <!-- Meus cartões -->
    <section v-else class="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]" aria-label="Meus cartões">
      <form
        class="flex flex-col gap-3 rounded-[18px] border border-border bg-surface p-4"
        @submit.prevent="save"
      >
        <h2 class="text-sm font-extrabold text-text">
          {{ editingId ? 'Editar cartão' : 'Novo cartão' }}
        </h2>
        <label class="text-xs font-bold text-muted">
          Frente
          <textarea
            v-model="front"
            rows="2"
            maxlength="300"
            class="mt-1 w-full resize-none rounded-xl border border-border bg-bg px-3 py-2 text-sm font-normal text-text outline-none focus:border-accent"
            placeholder="Pergunta ou termo"
          />
        </label>
        <label class="text-xs font-bold text-muted">
          Verso
          <textarea
            v-model="back"
            rows="3"
            maxlength="1000"
            class="mt-1 w-full resize-none rounded-xl border border-border bg-bg px-3 py-2 text-sm font-normal text-text outline-none focus:border-accent"
            placeholder="Resposta ou explicação"
          />
        </label>
        <label class="text-xs font-bold text-muted">
          Matéria (opcional)
          <input
            v-model="discipline"
            maxlength="200"
            class="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm font-normal text-text outline-none focus:border-accent"
            placeholder="Ex.: Matemática"
          />
        </label>
        <p
          v-if="store.error"
          role="alert"
          class="text-xs text-danger"
          data-testid="flashcard-error"
        >
          {{ store.error }}
        </p>
        <p v-else-if="!editingId && !store.canCreate" class="text-xs text-muted">
          Você usou os cartões novos de hoje. Revisar continua liberado.
        </p>
        <div class="flex gap-2">
          <button
            type="submit"
            class="cursor-pointer rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="!formValid || store.saving || (!editingId && !store.canCreate)"
          >
            {{ store.saving ? 'Salvando…' : editingId ? 'Salvar' : 'Criar cartão' }}
          </button>
          <button
            v-if="editingId"
            type="button"
            class="cursor-pointer rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-text"
            @click="cancelEdit"
          >
            Cancelar
          </button>
        </div>
      </form>

      <ul class="flex flex-col gap-2" data-testid="flashcard-list">
        <li
          v-for="card in store.items"
          :key="card.id"
          class="flex items-start justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3"
        >
          <div class="min-w-0">
            <p class="truncate text-sm font-bold text-text">{{ card.front }}</p>
            <p class="mt-0.5 line-clamp-2 text-xs text-muted">{{ card.back }}</p>
            <p class="mt-1.5 text-[length:calc(11px*var(--font-scale,1))] text-muted">
              <template v-if="card.discipline">{{ card.discipline }} · </template>
              Próxima revisão {{ nextLabel(card.dueAt) }} · caixa {{ card.box }}
            </p>
          </div>
          <div class="flex shrink-0 gap-1">
            <button
              type="button"
              class="cursor-pointer rounded-lg px-2 py-1 text-muted hover:bg-surface-2 hover:text-text"
              :aria-label="`Editar ${card.front}`"
              @click="edit(card.id)"
            >
              <i class="bi bi-pencil" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="cursor-pointer rounded-lg px-2 py-1 text-muted hover:bg-danger/10 hover:text-danger"
              :aria-label="`Excluir ${card.front}`"
              @click="store.remove(card.id)"
            >
              <i class="bi bi-trash" aria-hidden="true" />
            </button>
          </div>
        </li>
        <li v-if="!store.items.length && store.status === 'ready'" class="text-sm text-muted">
          Nenhum cartão ainda.
        </li>
      </ul>
    </section>
  </div>
</template>
