import type { ValidFeedback } from '../feedback/feedback.js';
import type { AccountRole } from './auth-repository.js';

export interface FeedbackRepository {
  create(
    userId: string,
    role: AccountRole,
    feedback: ValidFeedback,
    userAgent: string | null,
    /** Captura de tela já guardada no armazenamento (chave opaca e tipo). */
    screenshot?: { key: string; contentType: string },
  ): Promise<{ id: string; createdAt: string }>;
}

export const FEEDBACK_REPOSITORY = Symbol('FEEDBACK_REPOSITORY');
