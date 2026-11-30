import { Logger } from '@nestjs/common';
import type { AiProvider } from '../../core/ports/ai-provider.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { OutlineLine } from '../../core/content/content-import.js';
import {
  documentDigest,
  parseSubjects,
  subjectsPrompt,
} from '../../core/content/import-subjects.js';
import type { AiUsageService } from '../ai/ai-usage.service.js';

/** Por que a análise não usou a IA: a cota da conta acabou, ou a IA falhou/está fora. */
export type AnalysisNotice = 'AI_UNAVAILABLE' | 'AI_QUOTA';
export interface SubjectReading {
  subjects: string[];
  notice: AnalysisNotice | null;
}

type Usage = Pick<AiUsageService, 'status' | 'reserve' | 'record' | 'release'>;

/**
 * BR-IMPORT-009: a IA lê o arquivo e sugere os assuntos de estudo; o Core valida. Cota de
 * `learning.plan` reservada antes e devolvida em falha. Sem cota, sem IA ou resposta
 * inválida: lista vazia, e a importação usa os títulos do arquivo como antes.
 */
export class ImportSubjectReader {
  private readonly logger = new Logger(ImportSubjectReader.name);

  constructor(
    private readonly provider: Pick<AiProvider, 'chat'>,
    private readonly usage: Usage,
  ) {}

  async read(
    account: AuthAccount,
    lines: readonly OutlineLine[],
  ): Promise<SubjectReading> {
    const digest = documentDigest(lines);
    if (!digest) return { subjects: [], notice: null };
    try {
      if (!(await this.usage.status(account, 'learning.plan')).allowed)
        return { subjects: [], notice: 'AI_QUOTA' };
      const reservation = await this.usage.reserve(account, 'learning.plan');
      const startedAt = Date.now();
      let reply: string;
      try {
        const response = await this.provider.chat({
          messages: subjectsPrompt(digest),
          temperature: 0,
          maxOutputTokens: 1_800,
          reasoning: 'low',
        });
        await this.usage.record(account, reservation, {
          model: response.model,
          operation: 'learning.plan',
          promptTokens: response.usage.promptTokens,
          completionTokens: response.usage.completionTokens,
          latencyMs: Date.now() - startedAt,
        });
        reply = response.content;
      } catch (error) {
        await this.usage.release(account, reservation);
        throw error;
      }
      const subjects = parseSubjects(reply);
      return { subjects, notice: subjects.length ? null : 'AI_UNAVAILABLE' };
    } catch (error) {
      this.logger.warn(
        `assuntos pela IA indisponíveis: ${error instanceof Error ? error.message : 'erro'}`,
      );
      return { subjects: [], notice: 'AI_UNAVAILABLE' };
    }
  }
}
