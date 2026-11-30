import type {
  CatalogTopicRef,
  ImportKind,
  ImportMatch,
  ImportStatus,
} from '../content/content-import.js';
import type { AccountRole } from './auth-repository.js';

export interface ContentImportRecord {
  id: string;
  kind: ImportKind;
  status: ImportStatus;
  failureReason: string | null;
  headings: string[];
  matched: ImportMatch[];
  unmatched: string[];
  addedTopics: number;
  /** BR-IMPORT-007: assuntos do catálogo que esta importação somou à trilha, e onde. */
  addedTopicIds: string[];
  appliedObjectiveId: string | null;
  /** BR-IMPORT-008: documento do Agent de onde veio, e a organização dele; `null` = enviado direto. */
  agentDocumentId: string | null;
  agentOrganizationId: string | null;
  /** Por que a análise usou os títulos em vez da IA (BR-IMPORT-009); `null` = usou a IA. */
  analysisNotice: 'AI_UNAVAILABLE' | 'AI_QUOTA' | null;
  /** BR-IMPORT-006: quando o aluno consentiu em mostrar os títulos à equipe; `null` = não. */
  suggestedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Estrutura sugerida ao catálogo, como o painel a vê: sem a conta. */
export interface ImportSuggestion {
  id: string;
  kind: ImportKind;
  headings: string[];
  unmatched: number;
  suggestedAt: string;
}

export interface ContentImportUsage {
  inProgress: number;
  startedToday: number;
}

export interface ContentImportPatch {
  status: ImportStatus;
  failureReason?: string;
  headings?: readonly string[];
  matched?: readonly ImportMatch[];
  unmatched?: readonly string[];
  addedTopics?: number;
  addedTopicIds?: readonly string[];
  appliedObjectiveId?: string;
  /** Texto do arquivo (BR-IMPORT-001, até 500 mil caracteres). */
  sourceText?: string;
  analysisNotice?: 'AI_UNAVAILABLE' | 'AI_QUOTA' | null;
}

export interface ImportGap {
  term: string;
  accounts: number;
  requests: number;
  lastSeenAt: string;
}

export interface ContentImportRepository {
  /**
   * Cria a importação se a regra do Core ainda permitir, na mesma transação e com a
   * conta travada (dois envios juntos não furam "uma por vez"). `check` lança o erro.
   */
  create(
    userId: string,
    role: AccountRole,
    kind: ImportKind,
    check: (usage: ContentImportUsage) => void,
    source?: { documentId: string; organizationId: string },
  ): Promise<string>;
  update(
    userId: string,
    role: AccountRole,
    id: string,
    patch: ContentImportPatch,
  ): Promise<void>;
  find(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<ContentImportRecord | null>;
  /** Assuntos ativos do catálogo aprovado; `inObjective` é preenchido pelo serviço. */
  catalogTopics(
    userId: string,
    role: AccountRole,
  ): Promise<Omit<CatalogTopicRef, 'inObjective'>[]>;
  /** As importações da conta, da mais nova para a mais antiga. */
  listMine(
    userId: string,
    role: AccountRole,
    limit: number,
  ): Promise<ContentImportRecord[]>;
  /**
   * BR-IMPORT-006: marca a sugestão se o teto do Core ainda permitir, na mesma transação e com
   * a conta travada (dois envios juntos não furam o teto). `check` recebe quantas outras
   * sugestões a conta tem. Devolve a data do consentimento (a do primeiro, se já estava
   * marcada) ou `null` se a importação não é da conta.
   */
  suggest(
    userId: string,
    role: AccountRole,
    id: string,
    check: (others: number) => void,
  ): Promise<string | null>;
  /** Retira a sugestão. `false` se a importação não é da conta. */
  withdrawSuggestion(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<boolean>;
  /**
   * BR-IMPORT-007: apaga o conteúdo de uma importação já terminada (títulos, ligações e sugestão)
   * e os assuntos pessoais que ela criou, e mantém só a linha mínima (tipo e datas), que continua
   * contando no teto diário. `false` se não é da conta ou ainda está sendo lida.
   */
  erase(userId: string, role: AccountRole, id: string): Promise<boolean>;
  /** Texto guardado do arquivo, só para o dono; `null` sem texto ou importação apagada. */
  sourceText(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<string | null>;
  /** Importações feitas a partir deste documento do Agent, da mais nova. */
  listByAgentDocument(
    userId: string,
    role: AccountRole,
    agentDocumentId: string,
  ): Promise<ContentImportRecord[]>;
  /** Assuntos que outras importações aplicadas da conta também somaram (não saem da trilha). */
  topicsAddedByOthers(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<string[]>;
  /** BR-IMPORT-005: títulos sem correspondência, agregados e sem identificar a conta. */
  gaps(adminId: string, days: number): Promise<ImportGap[]>;
  /** BR-IMPORT-006: estruturas sugeridas no período, da mais nova, sem identificar a conta. */
  suggestions(adminId: string, days: number): Promise<ImportSuggestion[]>;
  /** BR-IMPORT-010: o material como a equipe o revisa (com o aluno e o texto); `null` se não existe. */
  forReview(adminId: string, id: string): Promise<ImportForReview | null>;
  /** BR-IMPORT-010: grava a decisão e audita com o motivo; `false` se não existe. */
  review(
    adminId: string,
    id: string,
    status: ImportReviewStatus,
    reason: string,
  ): Promise<boolean>;
}

export type ImportReviewStatus = 'APPROVED' | 'REJECTED';

export interface ImportForReview {
  id: string;
  kind: ImportKind;
  status: ImportStatus;
  failureReason: string | null;
  personalName: string | null;
  headings: string[];
  matched: ImportMatch[];
  unmatched: string[];
  sourceText: string | null;
  suggestedAt: string | null;
  createdAt: string;
  student: { id: string; name: string; email: string };
  review: {
    status: ImportReviewStatus;
    at: string;
    by: string | null;
  } | null;
}

export const CONTENT_IMPORT_REPOSITORY = Symbol('CONTENT_IMPORT_REPOSITORY');
