// Importação de conteúdo pelo estudante, Fase 0 (BR-IMPORT-001 a 005). Regras puras:
// o arquivo vira uma lista de títulos, os títulos são ligados ao catálogo aprovado e o
// que não casa vira lacuna. O texto do arquivo é dado, nunca instrução, e não cria
// conteúdo: só aponta para o que já existe no catálogo.

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
/** shortcut: teto único para todos os planos; trocar pela cota por plano quando ela for definida. */
export const IMPORT_DAILY_LIMIT = 10;
/** Importação parada há mais que isto (processo reiniciou) deixa de contar como em andamento. */
export const IMPORT_STALE_MS = 2 * 60_000;
export const IMPORT_MAX_HEADINGS = 200;
const HEADING_MAX_CHARS = 120;
const HEADING_MAX_WORDS = 14;

export const IMPORT_KINDS = ['md', 'docx', 'pdf'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const IMPORT_STATUSES = [
  'RECEBIDA',
  'LIDA',
  'ANALISADA',
  'FALHOU',
  'APLICADA',
] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export type ImportRuleCode =
  | 'IMPORT_FILE_TYPE'
  | 'IMPORT_FILE_SIZE'
  | 'IMPORT_IN_PROGRESS'
  | 'IMPORT_DAILY_LIMIT'
  | 'IMPORT_NOT_READY'
  | 'IMPORT_SUGGESTION_LIMIT';

export class ImportRuleError extends Error {
  constructor(
    readonly code: ImportRuleCode,
    message: string,
  ) {
    super(message);
  }
}

const EXTENSION: Record<string, ImportKind> = {
  md: 'md',
  markdown: 'md',
  docx: 'docx',
  pdf: 'pdf',
};

/** BR-IMPORT-001: só `.md`, `.docx` e `.pdf`, até 5 MB. */
export function importKindOf(filename: string, size: number): ImportKind {
  const extension = filename.toLowerCase().split('.').pop() ?? '';
  const kind = filename.includes('.') ? EXTENSION[extension] : undefined;
  if (!kind) {
    throw new ImportRuleError(
      'IMPORT_FILE_TYPE',
      'Envie um arquivo .md, .docx ou .pdf.',
    );
  }
  if (size <= 0 || size > IMPORT_MAX_BYTES) {
    throw new ImportRuleError(
      'IMPORT_FILE_SIZE',
      'O arquivo precisa ter até 5 MB.',
    );
  }
  return kind;
}

/** BR-IMPORT-002: uma importação por vez e um teto diário por conta. */
export function assertCanStartImport(usage: {
  inProgress: number;
  startedToday: number;
}): void {
  if (usage.inProgress > 0) {
    throw new ImportRuleError(
      'IMPORT_IN_PROGRESS',
      'Espere a importação anterior terminar.',
    );
  }
  if (usage.startedToday >= IMPORT_DAILY_LIMIT) {
    throw new ImportRuleError(
      'IMPORT_DAILY_LIMIT',
      `Você já fez ${IMPORT_DAILY_LIMIT} importações hoje. Tente amanhã.`,
    );
  }
}

/**
 * BR-IMPORT-006: só se sugere ao catálogo uma importação lida com sucesso e com títulos. O que
 * vai à equipe é só a lista de títulos (já sem dado pessoal, BR-IMPORT-003), nunca o arquivo.
 */
/** shortcut: teto único por conta; a lista do painel mostra as 100 mais novas do período. */
export const SUGGESTION_ACTIVE_LIMIT = 5;

/** `others`: sugestões ativas da conta, sem contar a que está sendo (re)enviada. */
export function assertSuggestionQuota(others: number): void {
  if (others >= SUGGESTION_ACTIVE_LIMIT) {
    throw new ImportRuleError(
      'IMPORT_SUGGESTION_LIMIT',
      `Você já sugeriu ${SUGGESTION_ACTIVE_LIMIT} arquivos. Retire uma sugestão para enviar outra.`,
    );
  }
}

export function assertCanSuggest(input: {
  status: ImportStatus;
  headings: number;
}): void {
  if (input.status !== 'ANALISADA' && input.status !== 'APLICADA') {
    throw new ImportRuleError(
      'IMPORT_NOT_READY',
      'Só dá para sugerir uma importação que já foi lida.',
    );
  }
  if (input.headings === 0) {
    throw new ImportRuleError(
      'IMPORT_NOT_READY',
      'Esta importação não tem títulos para sugerir.',
    );
  }
}

/** Importação que parou no meio (o processo caiu) aparece como falha, não como eterna. */
export function effectiveImportStatus(
  status: ImportStatus,
  updatedAt: string,
  now: Date,
): ImportStatus {
  const open = status === 'RECEBIDA' || status === 'LIDA';
  return open && now.getTime() - Date.parse(updatedAt) > IMPORT_STALE_MS
    ? 'FALHOU'
    : status;
}

/** Linha extraída do arquivo; `level` vem da estrutura (Markdown `#`, estilo do DOCX, índice do PDF). */
export interface OutlineLine {
  text: string;
  level: number | null;
}

export function markdownOutline(markdown: string): OutlineLine[] {
  const lines: OutlineLine[] = [];
  let fenced = false;
  for (const raw of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const heading = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(raw);
    lines.push(
      heading
        ? { text: heading[2]!, level: heading[1]!.length }
        : { text: raw, level: null },
    );
  }
  return lines;
}

const SECTION_WORD =
  '(?:cap[ií]tulo|m[óo]dulo|unidade|aula|parte|se[çc][ãa]o|t[óo]pico|tema|li[çc][ãa]o)';
const SECTION_LINE = new RegExp(
  `^${SECTION_WORD}\\s+(?:\\d{1,3}|[ivxlc]{1,6}|[a-z])\\b`,
  'i',
);
const NUMBERED_LINE = /^\d{1,2}(?:\.\d{1,2}){0,3}[.)]?\s+\p{L}/u;
const PREFIX = new RegExp(
  `^(?:${SECTION_WORD}\\s+(?:\\d{1,3}|[ivxlc]{1,6}|[a-z])\\b|\\d{1,2}(?:\\.\\d{1,2}){0,3}[.)]?(?=\\s))\\s*[-–—:.)]?\\s*`,
  'i',
);
// Títulos com dado pessoal não são guardados nem mostrados no painel (K1 adiantado).
const PERSONAL_DATA =
  /[\w.+-]+@[\w-]+\.[\w.]+|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\(?\b\d{2}\)?\s?9?\d{4}-?\d{4}\b|\b\d{5}-?\d{3}\b|https?:\/\//i;

/** O título limpo desta linha, ou `null` quando ela não é título (BR-IMPORT-003). */
export function headingOf(line: OutlineLine): string | null {
  const text = line.text.replace(/\s+/g, ' ').trim();
  if (!text || text.length > HEADING_MAX_CHARS) return null;
  const structural = line.level !== null;
  const looksLikeHeading =
    SECTION_LINE.test(text) ||
    (NUMBERED_LINE.test(text) && !/[.;]$/.test(text));
  if (!structural && !looksLikeHeading) return null;
  if (PERSONAL_DATA.test(text)) return null;
  const title = text
    .replace(PREFIX, '')
    .replace(/[*_`]/g, '')
    .replace(/[:\s]+$/, '')
    .trim();
  if (!title || title.split(' ').length > HEADING_MAX_WORDS) return null;
  // Sem estrutura, "12 h" ou "5 dias depois" (célula de tabela) não é título: exige
  // começar em maiúscula e ter ao menos uma palavra de verdade.
  if (!structural && !/^\p{Lu}/u.test(title)) return null;
  if (!/\p{L}{3}/u.test(title)) return null;
  return title;
}

/** Títulos e subtítulos do arquivo, limpos e sem repetição (BR-IMPORT-003). */
export function headingsOf(lines: readonly OutlineLine[]): string[] {
  const headings: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const title = headingOf(line);
    if (!title) continue;
    const key = normalizeTitle(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    headings.push(title);
    if (headings.length === IMPORT_MAX_HEADINGS) break;
  }
  return headings;
}

const STOPWORDS = new Set([
  'a',
  'o',
  'as',
  'os',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'e',
  'em',
  'na',
  'no',
  'nas',
  'nos',
  'para',
  'com',
  'um',
  'uma',
  'ao',
  'aos',
  'por',
  'introducao',
]);

/** Sem acento, caixa, pontuação e palavras vazias: "Introdução às Funções" → "funcoes". */
export function normalizeTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word && !STOPWORDS.has(word))
    .join(' ');
}

/**
 * Subtítulos de molde que se repetem em cada capítulo de apostila e não nomeiam assunto algum.
 * Chaves já normalizadas (`normalizeTitle`). Sem isto cada um vira "assunto sem correspondência":
 * gasta uma pesquisa na web e domina o relatório de lacunas do painel.
 */
const GENERIC_HEADINGS = new Set(
  [
    'finalidade',
    'finalidades',
    'materiais',
    'material',
    'metodo',
    'metodos',
    'procedimento',
    'procedimentos',
    'indicacoes',
    'objetivo',
    'objetivos',
    'tipos',
    'tipo',
    'observacoes',
    'observacoes gerais',
    'regras gerais',
    'exercicios',
    'exercicios fixacao',
    'valor normal',
    'terminologias especificas',
    'terminologias',
    'sumario',
    'resumo',
    'conclusao',
    'referencias',
    'bibliografia',
    'glossario',
    'anexos',
    'apendice',
  ].map(normalizeTitle),
);

export function isGenericHeading(title: string): boolean {
  return GENERIC_HEADINGS.has(normalizeTitle(title));
}

export interface CatalogTopicRef {
  id: string;
  name: string;
  subject: string;
  /** Faz parte do programa do objetivo atual do aluno (pode entrar na trilha). */
  inObjective: boolean;
}

export interface ImportMatch {
  heading: string;
  topicId: string;
  topic: string;
  subject: string;
  inObjective: boolean;
}

/**
 * BR-IMPORT-003: liga cada título a um assunto do catálogo, sem IA. Casa quando o nome
 * normalizado é igual ou aparece inteiro dentro do título ("Funções do 1º grau" contém
 * "funcoes 1 grau"); entre vários, ganha o do objetivo e depois o nome mais longo.
 */
export function matchHeadings(
  headings: readonly string[],
  catalog: readonly CatalogTopicRef[],
): { matched: ImportMatch[]; unmatched: string[] } {
  const topics = catalog
    .map((topic) => ({ topic, key: normalizeTitle(topic.name) }))
    .filter(({ key }) => key.length >= 3);
  const matched: ImportMatch[] = [];
  const unmatched: string[] = [];
  const used = new Set<string>();
  for (const heading of headings) {
    const key = normalizeTitle(heading);
    const padded = ` ${key} `;
    let best: { topic: CatalogTopicRef; score: number } | null = null;
    for (const { topic, key: name } of topics) {
      const exact = name === key;
      if (!exact && !padded.includes(` ${name} `)) continue;
      const score =
        (exact ? 1000 : 0) + (topic.inObjective ? 500 : 0) + name.length;
      if (!best || score > best.score) best = { topic, score };
    }
    if (!best) {
      // Genérico só deixa de ser lacuna se não casou: se o catálogo o tem, casou acima.
      if (!isGenericHeading(heading)) unmatched.push(heading);
      continue;
    }
    if (used.has(best.topic.id)) continue;
    used.add(best.topic.id);
    matched.push({
      heading,
      topicId: best.topic.id,
      topic: best.topic.name,
      subject: best.topic.subject,
      inObjective: best.topic.inObjective,
    });
  }
  return { matched, unmatched };
}

/**
 * BR-IMPORT-004: só entra na trilha o que casou e é do programa do objetivo atual; se o
 * aluno desmarcou itens na confirmação (`chosen`), só os marcados.
 */
export function topicsToAdd(
  matched: readonly ImportMatch[],
  programTopicIds: readonly string[],
  chosen?: readonly string[],
): string[] {
  const program = new Set(programTopicIds);
  const picked = chosen && new Set(chosen);
  return [...new Set(matched.map(({ topicId }) => topicId))].filter(
    (id) => program.has(id) && (!picked || picked.has(id)),
  );
}

/**
 * BR-IMPORT-007: ao apagar a importação, a trilha perde só o que ela somou e que nenhuma
 * outra importação aplicada também somou. Devolve a nova seleção.
 */
export function selectionAfterErase(
  selected: readonly string[],
  addedByThis: readonly string[],
  addedByOthers: readonly string[],
): string[] {
  const kept = new Set(addedByOthers);
  const remove = new Set(addedByThis.filter((id) => !kept.has(id)));
  return selected.filter((id) => !remove.has(id));
}
