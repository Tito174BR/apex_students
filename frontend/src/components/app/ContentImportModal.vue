<script setup lang="ts">
// Importar conteúdo de um arquivo (BR-IMPORT-001 a 004). A leitura, a ligação ao
// catálogo e os limites são do backend; aqui só envio, acompanhamento e confirmação.
import { analysisNoticeMessage } from '@/lib/analysisNotice'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { api, type ContentImportMatch, type ContentImportView } from '@/lib/api'
import ExperimentalBadge from '@/components/app/ExperimentalBadge.vue'
import FileDropZone from '@/components/app/FileDropZone.vue'
import HelpTip from '@/components/app/HelpTip.vue'

const props = defineProps<{
  open: boolean
  objectiveId?: string
  /** BR-IMPORT-008: lê o documento já enviado à biblioteca do Agent, sem pedir o arquivo. */
  agentDocument?: { id: string; filename: string }
}>()
const emit = defineEmits<{ close: []; applied: [added: number, personal: number] }>()

const POLL_MS = 2000
const MAX_POLLS = 90
const MAX_FAILURES = 3
/** A conferência inteira leva no máximo isto, com muitos ou poucos títulos. */
const REVEAL_TOTAL_MS = 4000

type RowState = 'pending' | 'trail' | 'elsewhere' | 'missing'
interface Row {
  title: string
  state: RowState
  match?: ContentImportMatch
}

const STEPS = ['Enviar', 'Ler', 'Confirmar'] as const
const FORMATS = [
  { icon: 'bi-markdown', label: '.md' },
  { icon: 'bi-file-earmark-word', label: '.docx' },
  { icon: 'bi-file-earmark-pdf', label: '.pdf' },
]
const ROW_LABEL: Record<RowState, string> = {
  pending: 'Conferindo…',
  trail: 'Vai para a sua trilha',
  elsewhere: 'Temos, em outro objetivo',
  missing: 'Ainda não temos',
}

const result = ref<ContentImportView | null>(null)
const sending = ref(false)
const applying = ref(false)
const error = ref('')
const fileLabel = ref('')
/** Quantos títulos já foram conferidos na tela (o servidor já conferiu todos). */
const shown = ref(0)
// Itens da trilha que o aluno deixou marcados na confirmação.
const chosen = ref(new Set<string>())
// Assuntos pessoais (Fase 1): o que o catálogo não tem, só para o aluno e sem pontos de rank.
const personalize = ref(false)
const research = ref(false)
const researchAvailable = ref(false)
const researchLimit = ref<number | null>(0)
const researchLeft = ref<number | null>(0)
const researchPaused = ref(false)
// Se a trilha já foi atualizada e só o passo seguinte falhou, o reenvio não repete o `apply`.
const appliedAdded = ref<number | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
let pollTimer: ReturnType<typeof setTimeout> | null = null
let revealTimer: ReturnType<typeof setInterval> | null = null

const analysed = computed(() => result.value?.status === 'ANALISADA')
/** Títulos na ordem do arquivo, cada um com a situação que o servidor deu. */
const settled = computed<Row[]>(() => {
  const current = result.value
  if (!current) return []
  const matches = new Map(current.matched.map((match) => [match.heading, match]))
  const missing = new Set(current.unmatched)
  const ordered = new Set([
    ...(current.titles ?? []),
    ...current.matched.map((match) => match.heading),
    ...current.unmatched,
  ])
  return [...ordered].flatMap((title): Row[] => {
    const match = matches.get(title)
    if (match) return [{ title, match, state: match.inObjective ? 'trail' : 'elsewhere' }]
    if (missing.has(title)) return [{ title, state: 'missing' }]
    // Título repetido de um assunto que já casou não vira linha depois da análise.
    return analysed.value ? [] : [{ title, state: 'pending' }]
  })
})
/** O que a tela mostra: cada linha fica "conferindo" até a vez dela. */
const rows = computed<Row[]>(() =>
  settled.value.map((row, index) => (index < shown.value ? row : { ...row, state: 'pending' })),
)
const listing = computed(() => rows.value.length > 0)
const reading = computed(() => sending.value && !listing.value)
const checking = computed(() => rows.value.some((row) => row.state === 'pending'))
const step = computed(() =>
  analysed.value && !checking.value ? 2 : sending.value || listing.value ? 1 : 0,
)
const toTrail = computed(() => result.value?.matched.filter((m) => m.inObjective) ?? [])
const elsewhere = computed(() => result.value?.matched.filter((m) => !m.inObjective) ?? [])
const chosenCount = computed(() => toTrail.value.filter((m) => chosen.value.has(m.topicId)).length)
const canSubmit = computed(
  () => chosenCount.value > 0 || (personalize.value && (result.value?.unmatched.length ?? 0) > 0),
)
const total = computed(
  () => (result.value?.matched.length ?? 0) + (result.value?.unmatched.length ?? 0),
)
const checkedCount = computed(() => rows.value.filter((row) => row.state !== 'pending').length)
const progress = computed(() =>
  rows.value.length ? Math.round((checkedCount.value / rows.value.length) * 100) : 0,
)
const STATS = computed(() => [
  {
    icon: 'bi-check-circle-fill',
    tone: 'text-grow',
    count: toTrail.value.length,
    label: 'na sua trilha',
  },
  {
    icon: 'bi-check-circle',
    tone: 'text-grow',
    count: elsewhere.value.length,
    label: 'em outro objetivo',
  },
  {
    icon: 'bi-x-circle-fill',
    tone: 'text-danger',
    count: result.value?.unmatched.length ?? 0,
    label: 'ainda não temos',
  },
])

watch(
  () => props.open,
  async (open) => {
    if (!open) return reset()
    await nextTick()
    closeButton.value?.focus()
    if (props.agentDocument) void readAgentDocument()
  },
  { immediate: true },
)
onBeforeUnmount(reset)

function reset(): void {
  stopTimers()
  result.value = null
  sending.value = false
  applying.value = false
  error.value = ''
  fileLabel.value = ''
  shown.value = 0
  chosen.value = new Set()
  personalize.value = false
  research.value = false
  researchAvailable.value = false
  researchLimit.value = 0
  researchLeft.value = 0
  researchPaused.value = false
  appliedAdded.value = null
}

function stopTimers(): void {
  if (pollTimer) clearTimeout(pollTimer)
  if (revealTimer) clearInterval(revealTimer)
  pollTimer = null
  revealTimer = null
}

function sizeOf(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

async function send(file: File): Promise<void> {
  stopTimers()
  error.value = ''
  result.value = null
  shown.value = 0
  sending.value = true
  fileLabel.value = `${file.name} · ${sizeOf(file.size)}`
  try {
    const started = await api.startContentImport(file, props.objectiveId)
    // `sending` fica ligado até a consulta terminar: a tela não volta à área de soltar no meio da leitura.
    void poll(started.id, 0, 0)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível enviar agora.'
    sending.value = false
  }
}

// Retoma a análise do documento se já existe (não gasta outra importação do dia); senão começa.
async function readAgentDocument(): Promise<void> {
  const document = props.agentDocument
  if (!document) return
  stopTimers()
  error.value = ''
  result.value = null
  shown.value = 0
  sending.value = true
  fileLabel.value = document.filename
  try {
    const { import: latest } = await api.getAgentDocumentImport(document.id)
    const reusable =
      latest &&
      (latest.status === 'RECEBIDA' || latest.status === 'LIDA' || latest.status === 'ANALISADA')
    const id = reusable
      ? latest.id
      : (await api.startAgentDocumentImport(document.id, props.objectiveId)).id
    void poll(id, 0, 0)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível ler o documento agora.'
    sending.value = false
  }
}

async function poll(id: string, attempt: number, failures: number): Promise<void> {
  try {
    const current = await api.getContentImport(id)
    if (!props.open) return
    result.value = current
    if (current.status === 'ANALISADA') {
      sending.value = false
      chosen.value = new Set(toTrail.value.map((m) => m.topicId))
      // Vindo da biblioteca do Agent, a ideia é estudar o documento: o que não temos já vem
      // marcado para virar assunto pessoal (o aluno pode desmarcar).
      if (props.agentDocument && current.unmatched.length) personalize.value = true
      if (current.unmatched.length) void checkResearch()
      return reveal()
    }
    if (current.status === 'FALHOU' || attempt >= MAX_POLLS) {
      error.value = current.failureReason ?? 'A leitura demorou demais. Tente de novo.'
      result.value = null
      sending.value = false
      return
    }
    failures = 0
  } catch {
    // Só falhas seguidas contam: um erro passageiro de rede não encerra a importação.
    if (failures + 1 >= MAX_FAILURES) {
      error.value = 'Perdemos a conexão com a importação. Tente de novo.'
      result.value = null
      sending.value = false
      return
    }
    failures += 1
  }
  pollTimer = setTimeout(() => void poll(id, attempt + 1, failures), POLL_MS)
}

// Cada título troca "conferindo" por ✓ ou ✗, um a um; quem pede menos movimento vê tudo de uma vez.
function reveal(): void {
  const count = rows.value.length
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  if (reduced || count === 0) {
    shown.value = count
    return
  }
  shown.value = 0
  revealTimer = setInterval(
    () => {
      shown.value += 1
      if (shown.value >= count && revealTimer) clearInterval(revealTimer)
    },
    Math.max(25, Math.min(120, REVEAL_TOTAL_MS / count)),
  )
}

async function checkResearch(): Promise<void> {
  try {
    const status = await api.listPersonalTopics()
    researchLimit.value = status.researchLimit
    researchLeft.value = status.researchLeft
    researchPaused.value = status.researchPaused
    // Sem pesquisas restantes no mês a opção fica travada, como quando o serviço não existe.
    researchAvailable.value =
      status.researchAvailable && (status.researchLeft === null || status.researchLeft > 0)
    // Vindo do Agent, o estudo usa o documento e a web: a pesquisa já vem marcada se couber.
    const unmatched = result.value?.unmatched.length ?? 0
    if (
      props.agentDocument &&
      researchAvailable.value &&
      (status.researchLeft === null || status.researchLeft >= unmatched)
    )
      research.value = true
  } catch {
    researchAvailable.value = false
  }
}

function toggle(topicId: string): void {
  const next = new Set(chosen.value)
  if (next.has(topicId)) next.delete(topicId)
  else next.add(topicId)
  chosen.value = next
}

async function apply(): Promise<void> {
  if (!result.value) return
  applying.value = true
  error.value = ''
  try {
    if (appliedAdded.value === null) {
      appliedAdded.value =
        chosenCount.value > 0
          ? (await api.applyContentImport(result.value.id, props.objectiveId, [...chosen.value]))
              .addedTopics
          : 0
    }
    const personal =
      personalize.value && result.value.unmatched.length
        ? (await api.personalizeContentImport(result.value.id, research.value)).created
        : 0
    emit('applied', appliedAdded.value, personal)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível aplicar agora.'
  } finally {
    applying.value = false
  }
}

function onKeydown(event: KeyboardEvent): void {
  // A ajuda trata o próprio Esc; chegando aqui, o Esc é do modal.
  if (event.key === 'Escape') emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[115] grid place-items-center bg-black/50 p-2 sm:p-4"
      @click.self="emit('close')"
      @keydown="onKeydown"
      @dragover.prevent
      @drop.prevent
    >
      <div
        class="flex max-h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="content-import-title"
        data-testid="content-import-modal"
      >
        <header class="border-b border-border px-5 pt-4 pb-3 sm:px-6">
          <div class="flex items-center gap-3">
            <div class="min-w-0 flex-1">
              <p
                class="text-[length:calc(11px*var(--font-scale,1))] font-extrabold tracking-wide text-accent uppercase"
              >
                {{ agentDocument ? 'Levar para a trilha' : 'Importar conteúdo' }}
              </p>
              <div class="relative flex items-center gap-2">
                <h2 id="content-import-title" class="truncate text-lg font-extrabold text-text">
                  {{ agentDocument ? agentDocument.filename : 'Traga a sua ementa ou apostila' }}
                </h2>
                <HelpTip label="Como enviar o arquivo" testid="content-import-help">
                  <p class="mb-2 font-bold">Como enviar o arquivo</p>
                  <ul class="space-y-2">
                    <li class="flex gap-2">
                      <i class="bi bi-file-earmark-check mt-0.5 text-accent" aria-hidden="true" />
                      <span>
                        <strong>.md</strong>, <strong>.docx</strong> ou <strong>.pdf</strong>, até 5
                        MB.
                      </span>
                    </li>
                    <li class="flex gap-2">
                      <i class="bi bi-fonts mt-0.5 text-accent" aria-hidden="true" />
                      <span>
                        O PDF precisa ter texto selecionável. PDF escaneado (foto da página) não
                        funciona.
                      </span>
                    </li>
                    <li class="flex gap-2">
                      <i class="bi bi-list-ol mt-0.5 text-accent" aria-hidden="true" />
                      <span>
                        Usamos os <strong>títulos</strong>: “Capítulo”, “Módulo”, “Unidade” ou
                        numeração (1.2). No Word, use os estilos de Título; no Markdown, linhas com
                        <code>#</code>.
                      </span>
                    </li>
                    <li class="flex gap-2">
                      <i class="bi bi-shield-lock mt-0.5 text-accent" aria-hidden="true" />
                      <span>Guardamos só os títulos, não o arquivo.</span>
                    </li>
                  </ul>
                </HelpTip>
              </div>
            </div>
            <button
              ref="closeButton"
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Fechar"
              @click="emit('close')"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </div>

          <!-- Etapas: onde o aluno está no envio. -->
          <ol class="mt-3 flex items-center gap-2" aria-label="Etapas da importação">
            <li
              v-for="(name, index) in STEPS"
              :key="name"
              class="flex flex-1 items-center gap-2 text-xs font-bold"
              :class="index <= step ? 'text-accent' : 'text-muted'"
              :aria-current="index === step ? 'step' : undefined"
            >
              <span
                class="grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[length:calc(10px*var(--font-scale,1))] transition"
                :class="
                  index < step
                    ? 'border-accent bg-accent text-on-accent'
                    : index === step
                      ? 'border-accent'
                      : 'border-border'
                "
              >
                <i v-if="index < step" class="bi bi-check-lg" aria-hidden="true" />
                <template v-else>{{ index + 1 }}</template>
              </span>
              {{ name }}
              <span
                v-if="index < STEPS.length - 1"
                class="h-px flex-1 transition"
                :class="index < step ? 'bg-accent' : 'bg-border'"
                aria-hidden="true"
              />
            </li>
          </ol>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          <!-- Lendo o arquivo: ainda sem títulos. -->
          <div v-if="reading" class="py-8 text-center" role="status" aria-live="polite">
            <svg
              class="mx-auto h-28 w-28 text-accent"
              viewBox="0 0 120 120"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="60" cy="60" r="52" class="fill-current opacity-10" />
              <rect
                x="36"
                y="24"
                width="48"
                height="64"
                rx="7"
                class="fill-surface stroke-current"
                stroke-width="2.5"
              />
              <path
                d="M45 40h30M45 50h30M45 60h22M45 70h26"
                class="stroke-current opacity-40"
                stroke-width="2.5"
                stroke-linecap="round"
              />
              <rect x="32" y="34" width="56" height="5" rx="2.5" class="scan fill-current" />
              <circle
                cx="88"
                cy="88"
                r="13"
                class="fill-surface stroke-current"
                stroke-width="2.5"
              />
              <path
                d="M97 97l9 9"
                class="stroke-current"
                stroke-width="3.5"
                stroke-linecap="round"
              />
            </svg>
            <p class="mt-3 text-sm font-bold text-text">Lendo os títulos do arquivo…</p>
            <p v-if="fileLabel" class="mt-1 truncate text-xs text-muted">{{ fileLabel }}</p>
          </div>

          <!-- Títulos do arquivo, cada um sendo conferido na nossa base. -->
          <div v-else-if="listing" data-testid="content-import-result">
            <p
              v-if="analysisNoticeMessage(result?.analysisNotice)"
              role="status"
              class="mb-3 rounded-xl border border-pop/40 bg-pop/10 p-3 text-xs text-text"
              data-testid="content-import-notice"
            >
              <i class="bi bi-exclamation-triangle mr-1 text-pop-2" aria-hidden="true" />
              {{ analysisNoticeMessage(result?.analysisNotice) }}
            </p>
            <div class="flex items-center gap-3">
              <svg class="h-12 w-12 shrink-0 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
                <circle cx="22" cy="22" r="18" fill="none" class="stroke-border" stroke-width="5" />
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  class="progress-ring stroke-accent"
                  stroke-width="5"
                  stroke-linecap="round"
                  pathLength="100"
                  stroke-dasharray="100"
                  :stroke-dashoffset="100 - progress"
                />
              </svg>
              <div class="min-w-0">
                <p v-if="checking" class="text-sm font-bold text-text" role="status">
                  Procurando os assuntos na nossa base…
                </p>
                <p v-else class="text-sm text-text" aria-live="polite">
                  Encontramos <strong>{{ result!.matched.length }}</strong> de {{ total }} assuntos
                  na nossa base.
                </p>
                <p class="truncate text-xs text-muted">
                  {{ checkedCount }} de {{ rows.length }} conferidos<template v-if="fileLabel">
                    · {{ fileLabel }}</template
                  >
                </p>
              </div>
            </div>

            <ul v-if="analysed && !checking" class="mt-3 grid grid-cols-3 gap-2">
              <li
                v-for="stat in STATS"
                :key="stat.label"
                class="rounded-xl border border-border bg-surface-2 px-3 py-2"
              >
                <p class="flex items-center gap-1.5 text-lg font-extrabold text-text">
                  <i :class="['bi text-base', stat.icon, stat.tone]" aria-hidden="true" />
                  {{ stat.count }}
                </p>
                <p class="text-[length:calc(11px*var(--font-scale,1))] text-muted">
                  {{ stat.label }}
                </p>
              </li>
            </ul>

            <ul
              class="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border"
              :aria-busy="checking"
              data-testid="content-import-rows"
            >
              <li v-for="row in rows" :key="row.title" :data-state="row.state">
                <component
                  :is="row.state === 'trail' ? 'label' : 'div'"
                  class="flex items-center gap-3 px-3 py-2.5"
                  :class="row.state === 'trail' ? 'cursor-pointer hover:bg-surface-2' : ''"
                >
                  <i
                    v-if="row.state === 'pending'"
                    class="bi bi-arrow-repeat inline-block animate-spin text-base text-muted motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <i
                    v-else
                    class="mark bi text-base"
                    :class="
                      row.state === 'missing'
                        ? 'bi-x-circle-fill text-danger'
                        : row.state === 'trail'
                          ? 'bi-check-circle-fill text-grow'
                          : 'bi-check-circle text-grow'
                    "
                    aria-hidden="true"
                  />
                  <span class="min-w-0 flex-1">
                    <span
                      class="block truncate text-sm"
                      :class="row.state === 'pending' ? 'text-muted' : 'text-text'"
                      >{{ row.title }}</span
                    >
                    <span class="block truncate text-xs text-muted">
                      {{ ROW_LABEL[row.state]
                      }}<template v-if="row.match && row.state !== 'pending'">
                        · {{ row.match.topic }} ({{ row.match.subject }})</template
                      >
                    </span>
                  </span>
                  <input
                    v-if="row.state === 'trail'"
                    type="checkbox"
                    class="h-4 w-4 shrink-0 accent-[var(--accent)]"
                    :aria-label="`Adicionar ${row.match!.topic} à trilha`"
                    :checked="chosen.has(row.match!.topicId)"
                    @change="toggle(row.match!.topicId)"
                  />
                </component>
              </li>
            </ul>

            <section v-if="analysed && !checking && result!.unmatched.length" class="mt-4">
              <p class="flex items-start gap-2 text-xs text-muted">
                <i class="bi bi-megaphone mt-0.5" aria-hidden="true" />
                O que ainda não temos fica registrado para a equipe avaliar o que incluir na base.
              </p>
              <div
                class="mt-3 rounded-xl border border-border bg-surface-2 p-3"
                data-testid="content-import-personal"
              >
                <label class="flex cursor-pointer items-start gap-2 text-sm text-text">
                  <input
                    v-model="personalize"
                    type="checkbox"
                    class="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                    data-testid="content-import-personalize"
                  />
                  <span>
                    Estudar estes {{ result!.unmatched.length }} como
                    <strong>assuntos pessoais</strong> <ExperimentalBadge class="ml-1" />
                    <span class="block text-xs text-muted">
                      Só você vê, não dão pontos de rank e a equipe não verificou o conteúdo.
                    </span>
                  </span>
                </label>
                <label
                  v-if="personalize"
                  class="mt-2 ml-6 flex items-start gap-2 text-sm"
                  :class="researchAvailable ? 'cursor-pointer text-text' : 'text-muted'"
                >
                  <input
                    v-model="research"
                    type="checkbox"
                    class="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                    :disabled="!researchAvailable"
                    data-testid="content-import-research"
                  />
                  <span>
                    <i class="bi bi-globe2 text-accent" aria-hidden="true" />
                    Pesquisar na web e juntar material
                    <span class="block text-xs text-muted">
                      {{
                        researchAvailable && researchLeft === null
                          ? 'Usamos só os títulos na busca; confira as fontes. Pesquisas sem limite no seu acesso.'
                          : researchAvailable
                            ? `Usamos só os títulos na busca; confira as fontes. Restam ${researchLeft} de ${researchLimit} pesquisas este mês no seu plano, uma por assunto.`
                            : researchPaused
                              ? 'O limite de pesquisas na web deste mês, somando todos os usuários, foi atingido. Adicione sem pesquisar: ela volta no próximo mês.'
                              : (researchLimit ?? 0) > 0 && researchLeft === 0
                                ? `Você usou as ${researchLimit} pesquisas do seu plano este mês. Adicione sem pesquisar ou espere o mês virar.`
                                : 'A pesquisa na web não está disponível agora.'
                      }}
                    </span>
                  </span>
                </label>
              </div>
            </section>
          </div>

          <!-- Documento do Agent que falhou na leitura: tentar de novo, sem área de soltar. -->
          <div v-else-if="agentDocument" class="py-8 text-center">
            <p class="truncate text-sm font-bold text-text">{{ agentDocument.filename }}</p>
            <button
              type="button"
              class="mt-3 cursor-pointer rounded-xl border border-accent px-4 py-2 text-sm font-bold text-accent"
              @click="readAgentDocument"
            >
              Ler de novo
            </button>
          </div>

          <!-- Área de soltar o arquivo. -->
          <FileDropZone
            v-else
            accept=".md,.markdown,.docx,.pdf"
            :formats="FORMATS"
            note="até 5 MB"
            testid="content-import-drop"
            input-testid="content-import-file"
            @file="send"
            @reject="error = $event"
          />
        </div>

        <footer
          class="flex items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6"
        >
          <p
            v-if="error"
            role="alert"
            class="flex min-w-0 flex-1 items-start gap-2 text-sm text-danger"
          >
            <i class="bi bi-exclamation-circle mt-0.5" aria-hidden="true" />
            {{ error }}
          </p>
          <p v-else class="flex min-w-0 flex-1 items-start gap-2 text-xs text-muted">
            <i class="bi bi-shield-lock mt-0.5" aria-hidden="true" />
            O arquivo é só seu. A equipe vê apenas os assuntos que faltam, sem o seu nome.
          </p>
          <button
            v-if="analysed && !checking"
            type="button"
            class="shrink-0 cursor-pointer rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="applying || !canSubmit"
            data-testid="content-import-apply"
            @click="apply"
          >
            {{
              applying
                ? 'Adicionando…'
                : chosenCount
                  ? `Adicionar ${chosenCount} à trilha`
                  : canSubmit
                    ? 'Adicionar como assuntos pessoais'
                    : 'Nada marcado'
            }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.scan {
  opacity: 0.55;
  animation: scan 1.6s ease-in-out infinite alternate;
}
.progress-ring {
  transition: stroke-dashoffset 0.2s linear;
}
.mark {
  animation: pop 0.25s ease-out;
}
@keyframes scan {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(42px);
  }
}
@keyframes pop {
  from {
    transform: scale(0.4);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .scan,
  .mark {
    animation: none;
  }
  .progress-ring {
    transition: none;
  }
}
</style>
