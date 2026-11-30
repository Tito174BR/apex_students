import type {
  CorrectnessSample,
  LogisticModel,
  TrainingReport,
} from '../study/correctness-model.js';

export type PredictionModelStatus = 'CANDIDATE' | 'ACTIVE' | 'RETIRED';

export interface PredictionModelSummary {
  version: string;
  status: PredictionModelStatus;
  metrics: Omit<TrainingReport, 'model'>;
  trainedAt: string;
  promotedAt: string | null;
  promotedBy: string | null;
}

/** Modelos de previsão de acerto (BR-STUDY-013). Promover exige uma conta ADMIN. */
export interface PredictionModelRepository {
  active(): Promise<LogisticModel | null>;
  /** Todos os modelos, do mais recente ao mais antigo, para a revisão do ADMIN. */
  list(): Promise<PredictionModelSummary[]>;
  /** Sessões com o estado anterior de cada aluno/assunto, de todos os alunos. */
  trainingSamples(): Promise<CorrectnessSample[]>;
  /** Grava o candidato e a ação na auditoria; `adminId` null = linha de comando. */
  saveCandidate(
    report: TrainingReport,
    adminId: string | null,
    reason: string,
  ): Promise<void>;
  /** Ativa um candidato elegível e aposenta o ativo anterior, numa transação. */
  promote(version: string, adminId: string, reason: string): Promise<void>;
}
