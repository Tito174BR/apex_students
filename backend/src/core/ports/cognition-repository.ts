import type {
  ConfirmMisconceptionInput,
  MisconceptionStatus,
} from '../study/misconception.js';
import type { StudyDecision, StudySignals } from '../study/study-decision.js';

export const COGNITION_REPOSITORY = Symbol('COGNITION_REPOSITORY');

export interface CognitionAccount {
  id: string;
  role: string;
}

export interface StoredMisconception {
  id: string;
  conceptId: string;
  description: string;
  status: MisconceptionStatus;
  evidenceCount: number;
  confidence: number;
  createdAt: string;
  updatedAt: string;
}

/** Decisões explicáveis e equívocos confirmados do próprio aluno (cognition.*). */
export interface CognitionRepository {
  /** `null` quando a sessão não é do aluno. */
  recordDecision(
    account: CognitionAccount,
    sessionId: string,
    signals: StudySignals,
    decision: StudyDecision,
  ): Promise<{ id: string; decision: StudyDecision } | null>;
  /** `null` quando o conceito não existe. */
  confirmMisconception(
    account: CognitionAccount,
    input: ConfirmMisconceptionInput,
  ): Promise<StoredMisconception | null>;
  updateMisconceptionStatus(
    account: CognitionAccount,
    id: string,
    status: Exclude<MisconceptionStatus, 'CONFIRMED'>,
    allowedCurrent: readonly MisconceptionStatus[],
  ): Promise<StoredMisconception | null>;
}
