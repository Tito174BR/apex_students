<script setup lang="ts">
// "Sugerir ao catálogo" (BR-IMPORT-006): fora do modal de envio, de propósito. O aluno vê a
// lista exata de títulos que a equipe verá e consente antes; pode retirar quando quiser.
// O servidor decide o que pode ser sugerido; aqui só se mostra e se pede.
import { confirmAction } from '@/composables/useConfirm'
import { computed, onMounted, ref } from 'vue'
import { api, ApiError, type ContentImportSummary } from '@/lib/api'

const imports = ref<ContentImportSummary[]>([])
const error = ref('')
/** Importação com a caixa de consentimento aberta. */
const reviewing = ref('')
const consent = ref(false)
const busy = ref(false)

const ready = computed(() =>
  imports.value.filter(
    (item) => (item.status === 'ANALISADA' || item.status === 'APLICADA') && item.titles.length,
  ),
)

async function load(): Promise<void> {
  try {
    imports.value = (await api.listContentImports()).items
    error.value = ''
  } catch {
    error.value = 'Não foi possível carregar os seus arquivos importados.'
  }
}

function open(item: ContentImportSummary): void {
  reviewing.value = reviewing.value === item.id ? '' : item.id
  consent.value = false
}

async function suggest(item: ContentImportSummary): Promise<void> {
  if (!consent.value) return
  busy.value = true
  try {
    const updated = await api.suggestContentImport(item.id)
    item.suggestedAt = updated.suggestedAt
    reviewing.value = ''
    error.value = ''
  } catch (cause) {
    // O teto por conta vem do servidor com a mensagem pronta para o aluno.
    error.value =
      cause instanceof ApiError && cause.code === 'IMPORT_SUGGESTION_LIMIT'
        ? cause.message
        : 'Não foi possível enviar a sugestão agora.'
  } finally {
    busy.value = false
  }
}

async function withdraw(item: ContentImportSummary): Promise<void> {
  busy.value = true
  try {
    await api.withdrawContentImportSuggestion(item.id)
    item.suggestedAt = null
    error.value = ''
  } catch {
    error.value = 'Não foi possível retirar a sugestão agora.'
  } finally {
    busy.value = false
  }
}

async function erase(item: ContentImportSummary): Promise<void> {
  const confirmed = await confirmAction({
    title: 'Apagar os títulos deste arquivo?',
    message:
      'Saem da sua trilha os assuntos que este arquivo somou e os assuntos pessoais criados por ele. A sugestão à equipe, se existir, também é retirada.',
    confirmLabel: 'Apagar',
    danger: true,
  })
  if (!confirmed) return
  busy.value = true
  try {
    await api.eraseContentImport(item.id)
    imports.value = imports.value.filter((other) => other.id !== item.id)
    if (reviewing.value === item.id) reviewing.value = ''
    error.value = ''
  } catch {
    error.value = 'Não foi possível apagar agora.'
  } finally {
    busy.value = false
  }
}

const date = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

onMounted(load)
defineExpose({ load })
</script>

<template>
  <section
    v-if="ready.length || error"
    class="mt-10"
    aria-labelledby="import-suggestions-title"
    data-testid="import-suggestions"
  >
    <h2 id="import-suggestions-title" class="text-lg font-extrabold text-text">
      Seus arquivos importados
    </h2>
    <p class="mt-1 text-sm text-muted">
      Quer ajudar a completar a nossa base? Sugira a lista de títulos de um arquivo à equipe. É
      opcional e você pode retirar quando quiser.
    </p>
    <p v-if="error" role="alert" class="mt-3 text-sm text-red-500">{{ error }}</p>

    <ul class="mt-4 grid gap-3">
      <li
        v-for="item in ready"
        :key="item.id"
        class="rounded-[18px] border border-border bg-surface p-4"
        data-testid="import-item"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="font-bold text-text">
              Arquivo .{{ item.kind }} de {{ date(item.createdAt) }}
            </p>
            <p class="mt-0.5 text-xs text-muted">
              {{ item.titles.length }} {{ item.titles.length === 1 ? 'título' : 'títulos' }}
              <template v-if="item.suggestedAt">
                · Sugerido à equipe em {{ date(item.suggestedAt) }}</template
              >
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-if="item.suggestedAt"
              type="button"
              class="cursor-pointer rounded-xl border border-border px-3 py-1.5 text-sm font-bold text-text transition hover:bg-surface-2 disabled:opacity-50"
              :disabled="busy"
              data-testid="import-withdraw"
              @click="withdraw(item)"
            >
              Retirar sugestão
            </button>
            <button
              v-else
              type="button"
              class="cursor-pointer rounded-xl border border-border px-3 py-1.5 text-sm font-bold text-text transition hover:bg-surface-2"
              :aria-expanded="reviewing === item.id"
              data-testid="import-suggest"
              @click="open(item)"
            >
              Sugerir ao catálogo
            </button>
            <button
              type="button"
              class="cursor-pointer rounded-xl px-3 py-1.5 text-sm font-bold text-muted transition hover:bg-surface-2 hover:text-red-500 disabled:opacity-50"
              :disabled="busy"
              :aria-label="`Apagar o arquivo de ${date(item.createdAt)}`"
              data-testid="import-erase"
              @click="erase(item)"
            >
              Apagar
            </button>
          </div>
        </div>

        <div
          v-if="reviewing === item.id"
          class="mt-3 border-t border-border pt-3"
          data-testid="import-consent"
        >
          <p class="text-sm text-text">
            A equipe verá <strong>só esta lista de títulos</strong>, sem o seu nome e sem o arquivo,
            para decidir o que incluir na base:
          </p>
          <ul class="mt-2 max-h-48 list-disc overflow-y-auto pl-5 text-sm text-muted">
            <li v-for="title in item.titles" :key="title">{{ title }}</li>
          </ul>
          <label class="mt-3 flex items-start gap-2 text-sm text-text">
            <input
              v-model="consent"
              type="checkbox"
              class="mt-0.5"
              data-testid="import-consent-check"
            />
            Concordo em mostrar estes títulos à equipe. Posso retirar a sugestão quando quiser.
          </label>
          <button
            type="button"
            class="primary-button compact mt-3"
            :disabled="!consent || busy"
            data-testid="import-send"
            @click="suggest(item)"
          >
            Enviar sugestão
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>
