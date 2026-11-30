<script setup lang="ts">
import UpgradeNudge from '@/components/app/billing/UpgradeNudge.vue'
import { confirmAction } from '@/composables/useConfirm'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { api, type AgentDocument, type AgentMemory, type AsyncJob } from '@/lib/api'
import { friendlyUploadError, portugueseMessage, precheckUpload } from '@/lib/uploadErrors'
import { useOrganizationStore } from '@/stores/organization'
import FileDropZone from '@/components/app/FileDropZone.vue'
import HelpTip from '@/components/app/HelpTip.vue'
import AgentDocumentsModal from '@/components/app/AgentDocumentsModal.vue'
import ImportSuggestions from '@/components/app/ImportSuggestions.vue'

const organizations = useOrganizationStore()
const documents = ref<AgentDocument[]>([])
const memories = ref<AgentMemory[]>([])
const jobs = ref<AsyncJob[]>([])
const loading = ref(false)
const uploading = ref(false)
const discovering = ref(false)
// Id do documento/memória sendo excluído: mostra o spinner e trava os outros botões.
const deleting = ref('')
const sourceUrl = ref('')
const error = ref('')
const memoryText = ref('')
const visibility = ref<'PRIVATE' | 'ORGANIZATION'>('PRIVATE')
const sending = ref('')
const libraryOpen = ref(false)
const importList = ref<InstanceType<typeof ImportSuggestions> | null>(null)
// Fechar a biblioteca pode ter levado ou tirado documentos da trilha: atualiza a lista.
watch(libraryOpen, (open) => {
  if (!open) void importList.value?.load()
})
const FORMATS = [
  { icon: 'bi-file-earmark-pdf', label: '.pdf' },
  { icon: 'bi-file-earmark-word', label: '.docx' },
  { icon: 'bi-markdown', label: '.md' },
  { icon: 'bi-file-earmark-text', label: '.txt' },
]
const VISIBILITY = [
  {
    value: 'PRIVATE' as const,
    icon: 'bi-lock-fill',
    label: 'Privado',
    hint: 'Só você usa este documento.',
  },
  {
    value: 'ORGANIZATION' as const,
    icon: 'bi-people-fill',
    label: 'Organização',
    hint: 'Toda a organização usa.',
  },
]
const canWrite = computed(() => organizations.active?.role !== 'VIEWER')
const failedCount = computed(
  () => documents.value.filter((document) => document.indexStatus === 'FAILED').length,
)
const activeJobs = computed(() =>
  jobs.value.filter((job) => job.status === 'PENDING' || job.status === 'PROCESSING'),
)
let refreshTimer: ReturnType<typeof setTimeout> | null = null
// Indexar um PDF grande leva minutos: sem novidade a espera dobra (2 s até 15 s); quando o
// progresso de algum job muda, volta a 2 s para a barra acompanhar o worker.
const REFRESH_FIRST_MS = 2_000
const REFRESH_MAX_MS = 15_000
let refreshDelay = REFRESH_FIRST_MS
const jobsSignature = (items: AsyncJob[]) =>
  items.map((job) => `${job.id}:${job.status}:${job.progress}`).join('|')

function message(value: unknown): string {
  return portugueseMessage(value, 'Não foi possível concluir a operação.')
}

async function load(): Promise<void> {
  if (!organizations.activeId) return
  loading.value = true
  error.value = ''
  try {
    const [documentResult, memoryResult, jobResult] = await Promise.all([
      api.listAgentDocuments(),
      api.listAgentMemories(),
      api.listJobs(),
    ])
    documents.value = documentResult.items
    memories.value = memoryResult.items
    jobs.value = jobResult.items
    refreshDelay = REFRESH_FIRST_MS
    scheduleRefresh()
  } catch (cause) {
    error.value = message(cause)
  } finally {
    loading.value = false
  }
}

function scheduleRefresh(): void {
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = null
  if (!activeJobs.value.length || !organizations.activeId) return
  refreshTimer = setTimeout(() => void refreshJobs(), refreshDelay)
  refreshDelay = Math.min(refreshDelay * 2, REFRESH_MAX_MS)
}

async function refreshJobs(): Promise<void> {
  // Aba oculta não consulta; ao voltar a ficar visível consulta na hora (onVisible).
  if (document.hidden) return scheduleRefresh()
  try {
    const before = jobsSignature(activeJobs.value)
    const [documentResult, jobResult] = await Promise.all([
      api.listAgentDocuments(),
      api.listJobs(),
    ])
    documents.value = documentResult.items
    jobs.value = jobResult.items
    if (jobsSignature(activeJobs.value) !== before) refreshDelay = REFRESH_FIRST_MS
  } catch (cause) {
    error.value = message(cause)
  } finally {
    scheduleRefresh()
  }
}

// Um envio por arquivo, em sequência: a API aceita um arquivo por requisição e a falha
// de um não impede os demais.
async function upload(files: File[]): Promise<void> {
  if (!canWrite.value || uploading.value) return
  uploading.value = true
  error.value = ''
  const errors: string[] = []
  for (const file of files) {
    // Formato e tamanho conferidos aqui: a pessoa nem espera um envio que o servidor recusaria.
    const problem = precheckUpload(file)
    if (problem) {
      errors.push(problem)
      continue
    }
    sending.value =
      files.length > 1 ? `${file.name} (${files.indexOf(file) + 1} de ${files.length})` : file.name
    try {
      await api.uploadAgentDocument(file, visibility.value)
    } catch (cause) {
      const reason = friendlyUploadError(cause)
      errors.push(files.length > 1 ? `${file.name}: ${reason}` : reason)
    }
  }
  uploading.value = false
  sending.value = ''
  await load()
  if (errors.length) error.value = errors.join(' · ')
}

async function discover(): Promise<void> {
  const url = sourceUrl.value.trim()
  if (!url || !canWrite.value) return
  discovering.value = true
  error.value = ''
  try {
    await api.discoverAgentDocument(url, visibility.value)
    sourceUrl.value = ''
    await load()
  } catch (cause) {
    error.value = message(cause)
  } finally {
    discovering.value = false
  }
}

async function reindex(document: AgentDocument): Promise<void> {
  try {
    await api.reindexAgentDocument(document.id)
    await load()
  } catch (cause) {
    error.value = message(cause)
  }
}

async function removeDocument(document: AgentDocument): Promise<void> {
  if (deleting.value) return
  const confirmed = await confirmAction({
    title: 'Excluir documento?',
    message: `"${document.filename}" sai da biblioteca e do índice do Agent.`,
    confirmLabel: 'Excluir',
    danger: true,
  })
  if (!confirmed) return
  deleting.value = document.id
  try {
    await api.deleteAgentDocument(document.id)
    await load()
  } catch (cause) {
    error.value = message(cause)
  } finally {
    deleting.value = ''
  }
}

async function cancelJob(job: AsyncJob): Promise<void> {
  try {
    await api.cancelJob(job.id)
    await refreshJobs()
  } catch (cause) {
    error.value = message(cause)
  }
}

async function remember(): Promise<void> {
  const content = memoryText.value.trim()
  if (!content || !canWrite.value) return
  try {
    await api.createAgentMemory(content, visibility.value)
    memoryText.value = ''
    await load()
  } catch (cause) {
    error.value = message(cause)
  }
}

async function forget(memory: AgentMemory): Promise<void> {
  if (deleting.value) return
  deleting.value = memory.id
  try {
    await api.deleteAgentMemory(memory.id)
    await load()
  } catch (cause) {
    error.value = message(cause)
  } finally {
    deleting.value = ''
  }
}

watch(
  () => organizations.activeId,
  () => void load(),
  { immediate: true },
)
function onVisible(): void {
  if (document.hidden || !refreshTimer) return
  refreshDelay = REFRESH_FIRST_MS
  void refreshJobs()
}
onMounted(() => document.addEventListener('visibilitychange', onVisible))
onUnmounted(() => {
  document.removeEventListener('visibilitychange', onVisible)
  if (refreshTimer) clearTimeout(refreshTimer)
})
</script>

<template>
  <section class="space-y-8" @dragover.prevent @drop.prevent>
    <header>
      <p class="text-sm font-bold text-accent">APEX Agent</p>
      <h1 class="mt-1 text-3xl font-black text-text">Conhecimento e memória</h1>
      <p class="mt-2 text-sm text-muted">
        Tudo abaixo pertence à organização ativa e passa pela autorização do servidor.
      </p>
    </header>

    <UpgradeNudge reason="personal-contents" />

    <p
      v-if="error"
      role="alert"
      class="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
    >
      {{ error }}
    </p>
    <p
      v-if="!organizations.activeId"
      class="rounded-xl border border-border bg-surface p-4 text-muted"
    >
      Crie ou selecione uma organização para usar o Agent Core.
    </p>

    <div v-else class="grid gap-6 lg:grid-cols-2">
      <section class="rounded-2xl border border-border bg-surface p-5">
        <div class="flex items-center gap-2">
          <h2 class="text-lg font-extrabold text-text">Biblioteca de documentos</h2>
          <HelpTip label="Como funciona a biblioteca" testid="agent-library-help">
            <p class="mb-2 font-bold">Como funciona a biblioteca</p>
            <ul class="space-y-2">
              <li class="flex gap-2">
                <i class="bi bi-file-earmark-check mt-0.5 text-accent" aria-hidden="true" />
                <span>PDF, Word, Markdown, texto e arquivos de código, até 5 MB cada.</span>
              </li>
              <li class="flex gap-2">
                <i class="bi bi-search mt-0.5 text-accent" aria-hidden="true" />
                <span>O arquivo é lido e indexado para o Agent consultar nas respostas.</span>
              </li>
              <li class="flex gap-2">
                <i class="bi bi-lock mt-0.5 text-accent" aria-hidden="true" />
                <span
                  ><strong>Privado</strong> é só seu; <strong>Organização</strong> todos
                  consultam.</span
                >
              </li>
              <li class="flex gap-2">
                <i class="bi bi-files mt-0.5 text-accent" aria-hidden="true" />
                <span>O mesmo arquivo não entra duas vezes na organização.</span>
              </li>
            </ul>
          </HelpTip>
        </div>
        <template v-if="canWrite">
          <fieldset class="mt-4" :disabled="uploading">
            <legend class="text-xs font-bold tracking-wide text-muted uppercase">
              Quem pode usar
            </legend>
            <div class="mt-2 grid grid-cols-2 gap-2">
              <label
                v-for="option in VISIBILITY"
                :key="option.value"
                class="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition focus-within:border-accent"
                :class="
                  visibility === option.value
                    ? 'border-accent bg-accent/10 text-text'
                    : 'border-border text-muted hover:border-accent/50'
                "
              >
                <input
                  v-model="visibility"
                  type="radio"
                  class="sr-only"
                  name="visibility"
                  :value="option.value"
                />
                <i
                  :class="['bi', option.icon, visibility === option.value ? 'text-accent' : '']"
                  aria-hidden="true"
                />
                <span class="min-w-0">
                  <span class="block font-bold">{{ option.label }}</span>
                  <span
                    class="block truncate text-[length:calc(11px*var(--font-scale,1))] font-normal text-muted"
                    >{{ option.hint }}</span
                  >
                </span>
              </label>
            </div>
          </fieldset>
          <FileDropZone
            class="mt-3"
            compact
            :disabled="uploading"
            :formats="FORMATS"
            multiple
            note="até 5 MB cada"
            testid="agent-library-drop"
            input-testid="agent-library-file"
            @files="upload"
            @reject="error = $event"
          />
          <p
            v-if="uploading"
            role="status"
            class="mt-3 flex items-center gap-2 text-sm text-accent"
          >
            <i
              class="bi bi-arrow-repeat inline-block animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            Enviando e indexando <strong class="truncate">{{ sending }}</strong
            >…
          </p>
        </template>
        <div v-if="activeJobs.length" class="mt-4 space-y-2" aria-live="polite">
          <article
            v-for="job in activeJobs"
            :key="job.id"
            class="rounded-xl border border-border bg-bg p-3"
          >
            <div class="flex items-center justify-between gap-3 text-xs">
              <span class="font-semibold text-text">
                {{
                  job.name === 'AGENT_DOCUMENT_DISCOVERY' ? 'Importando URL' : 'Indexando documento'
                }}
              </span>
              <button class="font-bold text-danger" @click="cancelJob(job)">Cancelar</button>
            </div>
            <div class="mt-2 h-2 overflow-hidden rounded-full bg-border">
              <div
                class="h-full rounded-full bg-gradient-to-r from-accent to-grow transition-all"
                :style="{ width: `${job.progress}%` }"
              />
            </div>
            <p class="mt-1 text-xs text-muted">
              {{ job.progress }}% · {{ job.progressMessage || 'Aguardando worker' }} · tentativa
              {{ job.attempts }}/{{ job.maxAttempts }}
            </p>
          </article>
        </div>
        <form v-if="canWrite" class="mt-4 flex flex-wrap gap-3" @submit.prevent="discover">
          <input
            v-model="sourceUrl"
            type="url"
            inputmode="url"
            required
            maxlength="2048"
            placeholder="https://site-publico.com/conteudo"
            class="min-w-0 flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text"
          />
          <button
            :disabled="discovering || !sourceUrl.trim()"
            class="rounded-lg border border-accent px-4 py-2 text-sm font-bold text-accent disabled:opacity-50"
          >
            {{ discovering ? 'Descobrindo…' : 'Importar URL' }}
          </button>
        </form>
        <button
          v-if="documents.length"
          type="button"
          class="mt-4 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-bg px-4 py-3 text-left transition hover:border-accent/60"
          data-testid="agent-library-open"
          @click="libraryOpen = true"
        >
          <i class="bi bi-collection text-xl text-accent" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-bold text-text">Ver conteúdos importados</span>
            <span class="block text-xs text-muted">
              {{ documents.length }} {{ documents.length === 1 ? 'arquivo' : 'arquivos' }}
              <span v-if="failedCount" class="text-danger">· {{ failedCount }} com falha</span>
            </span>
          </span>
          <i class="bi bi-chevron-right text-muted" aria-hidden="true" />
        </button>
        <p v-else-if="!loading" class="py-5 text-sm text-muted">Nenhum documento autorizado.</p>
      </section>

      <section class="rounded-2xl border border-border bg-surface p-5">
        <h2 class="text-lg font-extrabold text-text">Memórias autorizadas</h2>
        <form v-if="canWrite" class="mt-4 space-y-3" @submit.prevent="remember">
          <textarea
            v-model="memoryText"
            maxlength="8000"
            required
            class="min-h-24 w-full rounded-xl border border-border bg-bg p-3 text-sm text-text"
            placeholder="O que você quer que a APEX lembre?"
          />
          <button class="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-on-accent">
            Salvar memória
          </button>
        </form>
        <div class="mt-4 divide-y divide-border">
          <article v-for="memory in memories" :key="memory.id" class="flex gap-3 py-3">
            <p class="flex-1 text-sm text-text">
              {{ memory.content }}
              <span class="text-xs text-muted"
                >· {{ memory.visibility === 'PRIVATE' ? 'Privado' : 'Organização' }}</span
              >
            </p>
            <button
              v-if="canWrite"
              :aria-label="deleting === memory.id ? 'Excluindo memória' : 'Excluir memória'"
              :aria-busy="deleting === memory.id"
              :disabled="!!deleting"
              class="text-danger disabled:cursor-wait disabled:opacity-60"
              @click="forget(memory)"
            >
              <i
                :class="
                  deleting === memory.id
                    ? 'bi bi-arrow-repeat inline-block animate-spin motion-reduce:animate-none'
                    : 'bi bi-trash'
                "
                aria-hidden="true"
              />
            </button>
          </article>
          <p v-if="!loading && !memories.length" class="py-5 text-sm text-muted">
            Nenhuma memória registrada.
          </p>
        </div>
      </section>
    </div>
    <ImportSuggestions v-if="organizations.activeId" ref="importList" />
    <AgentDocumentsModal
      v-if="libraryOpen"
      :documents="documents"
      :can-write="canWrite"
      :deleting="deleting"
      @close="libraryOpen = false"
      @reindex="reindex"
      @remove="removeDocument"
    />
  </section>
</template>
