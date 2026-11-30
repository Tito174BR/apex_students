import type {
  MaterialSource,
  ResearchState,
} from '../content/personal-topic.js';
import type { TopicProgress } from '../study/topic-progress.js';
import type { AccountRole } from './auth-repository.js';

export interface PersonalTopicRecord {
  id: string;
  importId: string | null;
  title: string;
  position: number;
  research: ResearchState;
  researchedAt: string | null;
  sources: MaterialSource[];
  prerequisiteIds: string[];
  hasMaterial: boolean;
  /** BR-PERSONAL-006: `topicId` é o id do assunto pessoal. */
  progress: TopicProgress;
  createdAt: string;
}

export interface PersonalTopicDetail extends PersonalTopicRecord {
  material: string | null;
}

export interface PersonalUsage {
  existing: number;
  /** Pesquisas na web feitas no mês civil de São Paulo (registro só de inclusão). */
  researchThisMonth: number;
  /** Documentos (importações) que já têm assuntos pessoais na conta. */
  contentImportIds: string[];
}

export interface PersonalTopicRepository {
  usage(userId: string, role: AccountRole): Promise<PersonalUsage>;
  /** Pesquisas que ainda cabem no teto global do mês (todas as contas); `null` = sem teto. */
  researchBudgetLeft(userId: string, role: AccountRole): Promise<number | null>;
  list(userId: string, role: AccountRole): Promise<PersonalTopicRecord[]>;
  /** Nome dado a cada documento da conta; `null` = nome padrão. */
  contents(
    userId: string,
    role: AccountRole,
  ): Promise<{ importId: string; name: string | null }[]>;
  /** `false` se o documento não é da conta ou não tem assuntos pessoais. */
  renameContent(
    userId: string,
    role: AccountRole,
    importId: string,
    name: string,
  ): Promise<boolean>;
  get(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<PersonalTopicDetail | null>;
  /**
   * Cria os assuntos se a regra do Core ainda permitir, na mesma transação e com a conta
   * travada (dois pedidos juntos não furam os tetos). Título que a conta já tem é ignorado.
   * Com `research`, nascem `PENDING` e contam no teto mensal do plano.
   */
  create(
    userId: string,
    role: AccountRole,
    input: {
      importId: string | null;
      titles: readonly string[];
      research: boolean;
    },
    check: (usage: PersonalUsage, adding: number) => void,
  ): Promise<{ id: string; title: string }[]>;
  /**
   * Reinicia a pesquisa de um assunto da conta (trava a linha, confere a regra do Core, gasta uma
   * pesquisa do mês e do teto global). `null` se o assunto não é da conta.
   */
  /** Pesquisa que falhou não gasta a cota: devolve uma do mês (e do teto global), até `maxRefunds` no mês (`null` = sem teto). */
  refundResearch(
    userId: string,
    role: AccountRole,
    maxRefunds: number | null,
  ): Promise<void>;
  retryResearch(
    userId: string,
    role: AccountRole,
    id: string,
    check: (
      usage: PersonalUsage,
      topic: { research: ResearchState; researchedAt: string | null },
    ) => void,
  ): Promise<{ id: string; title: string } | null>;
  saveResearch(
    userId: string,
    role: AccountRole,
    id: string,
    result: {
      research: ResearchState;
      material?: string;
      sources?: readonly MaterialSource[];
    },
  ): Promise<void>;
  savePrerequisites(
    userId: string,
    role: AccountRole,
    prerequisites: ReadonlyMap<string, readonly string[]>,
  ): Promise<void>;
  /**
   * Lê o progresso com a linha travada, aplica `next` (regra do Core) e grava, na mesma
   * transação: duas sessões juntas não se sobrescrevem. `null` se o assunto não é da conta.
   */
  /**
   * Aplica uma sessão. Com `sessionKey` igual à última aplicada, devolve o progresso atual sem
   * aplicar de novo (envio repetido).
   */
  updateProgress(
    userId: string,
    role: AccountRole,
    id: string,
    next: (current: TopicProgress) => TopicProgress,
    sessionKey?: string,
  ): Promise<TopicProgress | null>;
  remove(userId: string, role: AccountRole, id: string): Promise<boolean>;
}

export const PERSONAL_TOPIC_REPOSITORY = Symbol('PERSONAL_TOPIC_REPOSITORY');
