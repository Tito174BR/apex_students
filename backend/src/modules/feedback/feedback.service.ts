import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { validateFeedback } from '../../core/feedback/feedback.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { FeedbackRepository } from '../../core/ports/feedback-repository.js';

export class FeedbackService {
  constructor(private readonly repository: FeedbackRepository | null) {}

  async submit(
    account: AuthAccount,
    body: Record<string, unknown>,
    userAgent: string | null,
  ) {
    let feedback;
    try {
      feedback = validateFeedback(body);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    if (!this.repository) {
      throw new ServiceUnavailableException(
        'O feedback exige o banco de dados.',
      );
    }
    const saved = await this.repository.create(
      account.id,
      account.role,
      feedback,
      userAgent,
    );
    return { ok: true as const, id: saved.id };
  }
}
