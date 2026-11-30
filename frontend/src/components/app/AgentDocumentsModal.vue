<script setup lang="ts">
import { analysisNoticeMessage } from '@/lib/analysisNotice'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  api,
  ApiError,
  type AgentDocument,
  type AgentDocumentPreview,
  type ContentImportView,
} from '@/lib/api'
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
import ContentImportModal from '@/components/app/ContentImportModal.vue'
import { confirmAction } from '@/composables/useConfirm'
import { useAuthStore } from '@/stores/auth'
import { startPersonalObjective } from '@/composables/useStartPersonalObjective'

const props = defineProps<{
  documents: AgentDocument[]
  canWrite: boolean
  /** Id do documento sendo excluído (o pai controla a exclusão). */
  deleting: string
}>()
const emit = defineEmits<{
  close: []
  reindex: [document: AgentDocument]
  remove: [document: AgentDocument]
}>()

const STATUS: Record<AgentDocument['indexStatus'], { label: string; icon: string; tone: string }> =
  {
    PENDING: { label: 'Na fila', icon: 'bi-hourglass-split', tone: 'text-muted' },
    INDEXING: {
      label: 'Indexando',
      icon: 'bi-arrow-repeat animate-spin motion-reduce:animate-none',
      tone: 'text-accent',
    },
    READY: { label: 'Pronto', icon: 'bi-check-circle-fill', tone: 'text-grow' },
    FAILED: { label: 'Falhou', icon: 'bi-x-circle-fill', tone: 'text-danger' },
    DELETED: { label: 'Apagado', icon: 'bi-trash', tone: 'text-muted' },
  }

const auth = useAuthStore()
// Levar para a trilha (BR-IMPORT-008): só o dono, e só os tipos que a importação lê.
const TRAIL_KINDS = /\.(md|markdown|docx|pdf)$/i
const trailImport = ref<ContentImportView | null>(null)
const loadingImport = ref(false)
const importOpen = ref(false)
const erasingImport = ref(false)
// Assuntos pessoais criados por esta importação: ela só soma assuntos do catálogo (APLICADA) se o
// aluno escolher, então só com assuntos pessoais o status fica ANALISADA e o botão repetiria tudo.
const personalCount = ref(0)
const router = useRouter()
const canTakeToTrail = computed(
  () =>
    !!selected.value &&
    selected.value.ownerUserId === auth.user?.id &&
    selected.value.indexStatus === 'READY' &&
    TRAIL_KINDS.test(selected.value.filename),
)

const isInTrail = computed(
  () => trailImport.value?.status === 'APLICADA' || personalCount.value > 0,
)

async function countPersonalTopics(importId: string): Promise<number> {
  try {
    const { items } = await api.listPersonalTopics()
    return items.filter((topic) => topic.importId === importId).length
  } catch {
    return 0
  }
}

async function loadImport(): Promise<void> {
  trailImport.value = null
  personalCount.value = 0
  if (!canTakeToTrail.value || !selected.value) return
  const id = selected.value.id
  loadingImport.value = true
  try {
    const { import: latest } = await api.getAgentDocumentImport(id)
    if (selectedId.value === id) {
      trailImport.value = latest
      if (latest && latest.status !== 'FALHOU')
        personalCount.value = await countPersonalTopics(latest.id)
    }
  } catch {
    // Sem a situação da trilha, o botão de levar continua disponível.
  } finally {
    loadingImport.value = false
  }
}

async function removeFromTrail(): Promise<void> {
  const current = trailImport.value
  if (!current || erasingImport.value) return
  const confirmed = await confirmAction({
    title: 'Remover da trilha?',
    message:
      'Os assuntos que este documento somou à sua trilha e os assuntos pessoais criados por ele saem. O documento continua na biblioteca.',
    confirmLabel: 'Remover',
    danger: true,
  })
  if (!confirmed) return
  erasingImport.value = true
  try {
    await api.eraseContentImport(current.id)
    await loadImport()
  } catch (cause) {
    previewError.value =
      cause instanceof ApiError ? cause.message : 'Não foi possível remover agora.'
  } finally {
    erasingImport.value = false
  }
}

function closeImport(): void {
  importOpen.value = false
  void loadImport()
}

/** Levar para a trilha terminou (ou já estava feito): fecha a biblioteca e abre a trilha. */
const trailError = ref('')

async function goToTrail(): Promise<void> {
  // Conteúdo importado vira um objetivo próprio, com a próxima cor do ciclo; ele ocupa uma vaga do
  // plano, então sem vaga a pessoa fica aqui e vê o motivo.
  trailError.value = ''
  const started = await startPersonalObjective()
  if (!started.ok) {
    trailError.value = started.message
    return
  }
  importOpen.value = false
  emit('close')
  void router?.push('/trilha')
}

const selectedId = ref(props.documents[0]?.id ?? '')
const selected = computed(() => props.documents.find((d) => d.id === selectedId.value) ?? null)
const preview = ref<AgentDocumentPreview | null>(null)
const previewError = ref('')
const loadingPreview = ref(false)
const dialog = ref<HTMLElement | null>(null)
// Mesma versão do arquivo não é lida duas vezes enquanto a modal está aberta.
const cache = new Map<string, AgentDocumentPreview>()

async function loadPreview(document: AgentDocument | null): Promise<void> {
  preview.value = null
  previewError.value = ''
  if (!document) return
  const key = `${document.id}:${document.updatedAt}`
  const cached = cache.get(key)
  if (cached) {
    preview.value = cached
    return
  }
  loadingPreview.value = true
  try {
    const result = await api.getAgentDocumentPreview(document.id)
    cache.set(key, result)
    if (selectedId.value === document.id) preview.value = result
  } catch (cause) {
    if (selectedId.value === document.id)
      previewError.value =
        cause instanceof ApiError && cause.status === 404 && cause.code !== 'DOCUMENT_FILE_MISSING'
          ? 'Documento não encontrado ou sem acesso.'
          : cause instanceof ApiError
            ? cause.message
            : 'Não foi possível ler o documento.'
  } finally {
    loadingPreview.value = false
  }
}

watch(selected, (document, before) => {
  if (document?.id !== before?.id || document?.updatedAt !== before?.updatedAt) {
    void loadPreview(document)
    void loadImport()
  }
})
// Documento excluído some da lista: seleciona o próximo.
watch(
  () => props.documents,
  (items) => {
    if (!items.some((d) => d.id === selectedId.value)) selectedId.value = items[0]?.id ?? ''
  },
)
onMounted(() => {
  void loadPreview(selected.value)
  void loadImport()
  void nextTick(() => dialog.value?.focus())
})
</script>

<template>
  <div
    class="fixed inset-0 z-[110] grid place-items-center bg-black/60 p-2 sm:p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="agent-documents-title"
    data-testid="agent-documents-modal"
    @keydown.esc="!importOpen && emit('close')"
    @mousedown.self="emit('close')"
  >
    <div
      ref="dialog"
      tabindex="-1"
      class="flex h-[calc(100dvh-1rem)] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-border bg-surface p-4 shadow-2xl outline-none sm:h-[min(85dvh,760px)] sm:p-6"
    >
      <div class="flex items-start justify-between gap-3">
        <h2
          id="agent-documents-title"
          class="flex items-center gap-2.5 text-xl font-extrabold tracking-[-0.02em] text-text"
        >
          <ModalTitleIcon icon="bi-collection" />
          Conteúdos importados
        </h2>
        <button
          type="button"
          aria-label="Fechar"
          class="cursor-pointer rounded-lg p-1 text-muted hover:text-text"
          @click="emit('close')"
        >
          <i class="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <p v-if="!documents.length" class="mt-6 text-sm text-muted">Nenhum documento autorizado.</p>

      <div
        v-else
        class="mt-4 flex min-h-0 flex-1 flex-col gap-3 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-[minmax(0,1fr)] md:gap-4"
      >
        <ul
          class="max-h-36 shrink-0 space-y-1 overflow-y-auto overscroll-contain md:max-h-none md:min-h-0"
          aria-label="Arquivos importados"
        >
          <li v-for="document in documents" :key="document.id">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left transition"
              :class="
                selectedId === document.id
                  ? 'border-accent bg-accent/10'
                  : 'border-transparent hover:border-border'
              "
              :aria-current="selectedId === document.id ? 'true' : undefined"
              @click="selectedId = document.id"
            >
              <i class="bi bi-file-earmark-text text-lg text-accent" aria-hidden="true" />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-semibold text-text">{{
                  document.filename
                }}</span>
                <span
                  :class="[
                    'inline-flex items-center gap-1 text-xs font-bold',
                    STATUS[document.indexStatus].tone,
                  ]"
                >
                  <i :class="['bi', STATUS[document.indexStatus].icon]" aria-hidden="true" />
                  {{ STATUS[document.indexStatus].label }}
                  <span class="font-normal text-muted"
                    >· {{ document.visibility === 'PRIVATE' ? 'Privado' : 'Organização' }}</span
                  >
                </span>
              </span>
            </button>
          </li>
        </ul>

        <section
          v-if="selected"
          class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-bg p-3 sm:p-4"
          aria-live="polite"
          data-testid="agent-document-detail"
        >
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h3 class="truncate font-extrabold text-text">{{ selected.filename }}</h3>
              <a
                v-if="selected.sourceUrl"
                :href="selected.sourceUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="block truncate text-xs text-accent"
              >
                Fonte: {{ selected.sourceUrl }}
              </a>
              <p v-if="selected.indexError" class="mt-1 text-xs break-words text-danger">
                {{ selected.indexError }}
              </p>
            </div>
            <button
              v-if="canWrite && selected.indexStatus === 'FAILED'"
              type="button"
              class="cursor-pointer text-xs font-bold text-accent hover:underline"
              @click="emit('reindex', selected)"
            >
              Reindexar
            </button>
            <button
              v-if="canWrite"
              type="button"
              :aria-label="deleting === selected.id ? 'Excluindo documento' : 'Excluir documento'"
              :aria-busy="deleting === selected.id"
              :disabled="!!deleting"
              class="cursor-pointer text-danger disabled:cursor-wait disabled:opacity-60"
              @click="emit('remove', selected)"
            >
              <i
                :class="
                  deleting === selected.id
                    ? 'bi bi-arrow-repeat inline-block animate-spin motion-reduce:animate-none'
                    : 'bi bi-trash'
                "
                aria-hidden="true"
              />
            </button>
          </div>

          <div class="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
            <section
              v-if="canTakeToTrail"
              class="rounded-xl border border-border p-3"
              data-testid="agent-document-trail"
            >
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-xs font-bold tracking-wide text-muted uppercase">Na trilha</h4>
                <span v-if="loadingImport" role="status" class="text-xs text-muted">
                  <i
                    class="bi bi-arrow-repeat inline-block animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  Verificando…
                </span>
              </div>
              <template v-if="!loadingImport">
                <template v-if="isInTrail && trailImport">
                  <p v-if="trailImport.status === 'APLICADA'" class="mt-1 text-sm text-text">
                    {{ trailImport.addedTopics }}
                    {{ trailImport.addedTopics === 1 ? 'assunto somado' : 'assuntos somados' }}
                    à sua trilha.
                  </p>
                  <p
                    v-if="personalCount"
                    class="mt-1 text-sm text-text"
                    data-testid="agent-document-personal"
                  >
                    {{ personalCount }}
                    {{
                      personalCount === 1 ? 'assunto pessoal criado' : 'assuntos pessoais criados'
                    }}
                    em "Aprender sozinho".
                  </p>
                  <ul v-if="trailImport.status === 'APLICADA'" class="mt-2 space-y-1 text-sm">
                    <li
                      v-for="match in trailImport.matched"
                      :key="`m-${match.heading}`"
                      class="flex items-start gap-2"
                    >
                      <i class="bi bi-check-circle-fill mt-0.5 text-grow" aria-hidden="true" />
                      <span class="text-text"
                        >{{ match.topic }}
                        <span class="text-xs text-muted">· {{ match.subject }}</span></span
                      >
                    </li>
                    <li
                      v-for="title in trailImport.unmatched"
                      :key="`u-${title}`"
                      class="flex items-start gap-2"
                    >
                      <i class="bi bi-x-circle-fill mt-0.5 text-danger" aria-hidden="true" />
                      <span class="text-text"
                        >{{ title }} <span class="text-xs text-muted">· ainda não temos</span></span
                      >
                    </li>
                  </ul>
                  <p
                    v-if="trailError"
                    role="alert"
                    class="mt-3 text-xs text-danger"
                    data-testid="agent-document-trail-error"
                  >
                    {{ trailError }}
                  </p>
                  <div class="mt-3 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      class="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-on-accent"
                      data-testid="agent-document-go-trail"
                      @click="goToTrail"
                    >
                      Ir para a trilha
                    </button>
                    <button
                      type="button"
                      class="cursor-pointer text-xs font-bold text-danger hover:underline disabled:cursor-wait disabled:opacity-60"
                      data-testid="agent-document-remove-from-trail"
                      :disabled="erasingImport"
                      :aria-busy="erasingImport"
                      @click="removeFromTrail"
                    >
                      {{ erasingImport ? 'Removendo…' : 'Remover da trilha' }}
                    </button>
                  </div>
                </template>
                <template v-else>
                  <p class="mt-1 text-sm text-muted">
                    {{
                      trailImport && trailImport.status !== 'FALHOU'
                        ? 'A análise dos assuntos está pronta para você confirmar.'
                        : 'A IA lê o conteúdo e separa os assuntos de estudo para a sua trilha.'
                    }}
                  </p>
                  <p
                    v-if="analysisNoticeMessage(trailImport?.analysisNotice)"
                    role="status"
                    class="mt-2 rounded-lg border border-pop/40 bg-pop/10 p-2 text-xs text-text"
                  >
                    {{ analysisNoticeMessage(trailImport?.analysisNotice) }}
                  </p>
                  <ul
                    v-if="trailImport?.status === 'ANALISADA' && trailImport.titles.length"
                    class="mt-2 flex flex-wrap gap-1.5"
                    aria-label="Assuntos identificados"
                  >
                    <li
                      v-for="title in trailImport.titles"
                      :key="title"
                      class="rounded-full border border-border px-2.5 py-0.5 text-xs text-text"
                    >
                      {{ title }}
                    </li>
                  </ul>
                  <button
                    v-if="canWrite"
                    type="button"
                    class="mt-2 cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-on-accent"
                    data-testid="agent-document-to-trail"
                    @click="importOpen = true"
                  >
                    {{
                      trailImport && trailImport.status !== 'FALHOU'
                        ? 'Continuar'
                        : 'Levar para a trilha'
                    }}
                  </button>
                </template>
              </template>
            </section>

            <div v-if="loadingPreview" role="status" class="space-y-2" aria-label="Lendo documento">
              <div class="h-4 w-1/3 animate-pulse rounded bg-border" />
              <div class="h-3 w-full animate-pulse rounded bg-border" />
              <div class="h-3 w-5/6 animate-pulse rounded bg-border" />
            </div>
            <p v-else-if="previewError" role="alert" class="text-sm text-danger">
              {{ previewError }}
            </p>
            <p v-else-if="preview && !preview.supported" class="text-sm text-muted">
              Prévia disponível só para PDF, Word, Markdown e texto.
            </p>
            <!-- Trechos crus do arquivo: os assuntos de estudo são os de "Na trilha". -->
            <details v-else-if="preview" class="group" data-testid="agent-preview">
              <summary
                class="flex cursor-pointer list-none items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase"
              >
                <i
                  class="bi bi-chevron-right transition group-open:rotate-90 motion-reduce:transition-none"
                  aria-hidden="true"
                />
                Ver trechos do arquivo
              </summary>
              <div class="mt-3 space-y-4">
                <p v-if="!preview.sections.length" class="text-sm text-muted">
                  Não encontramos texto legível no arquivo.
                </p>
                <article
                  v-for="(section, index) in preview.sections"
                  :key="`${index}-${section.title}`"
                  class="break-words"
                  data-testid="agent-preview-section"
                >
                  <h4 v-if="section.title" class="text-sm font-extrabold text-text">
                    {{ section.title }}
                  </h4>
                  <ol
                    v-if="section.items.length"
                    class="mt-1 list-[lower-alpha] space-y-1 pl-6 text-sm leading-relaxed text-text marker:text-muted"
                  >
                    <li v-for="item in section.items" :key="item">{{ item }}</li>
                  </ol>
                </article>
              </div>
            </details>
          </div>
        </section>
      </div>
    </div>
    <ContentImportModal
      v-if="selected"
      :open="importOpen"
      :agent-document="{ id: selected.id, filename: selected.filename }"
      @close="closeImport"
      @applied="goToTrail"
    />
  </div>
</template>
