import {
  BadRequestException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { validateReason } from '../../core/admin/admin-policy.js';
import {
  classifyLink,
  discoveryQueries,
  RECOMMENDATION_MAX_PER_SEARCH,
  RECOMMENDATION_REFRESH_DAYS,
  type RecommendationKind,
  type RecommendationStatus,
  recommendationTitle,
} from '../../core/content/recommendations.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { RecommendationRepository } from '../../core/ports/recommendation-repository.js';
import type { SharedStudyRepository } from '../../core/ports/shared-study-repository.js';
import type { WebResearcher } from '../../core/ports/web-researcher.js';
import { isUuid } from '../../core/shared/uuid.js';

type Background = (task: () => Promise<void>) => void;

/**
 * Recomendações de um assunto do catálogo (BR-RECO-001). O aluno vê só o aprovado; abrir o assunto
 * dispara, no máximo uma vez a cada 30 dias, a busca na web que grava links pendentes para a equipe.
 * shortcut: a busca roda em segundo plano nesta réplica da API; perder uma no restart só adia para
 * a próxima visita ao assunto. Com mais réplicas ou buscas caras, mover para a fila do worker.
 */
export class RecommendationService {
  private readonly logger = new Logger(RecommendationService.name);

  constructor(
    private readonly repository: RecommendationRepository | null,
    private readonly catalog: Pick<
      SharedStudyRepository,
      'catalogTopic'
    > | null,
    private readonly researcher: WebResearcher | null,
    private readonly background: Background = (task) => void task(),
  ) {}

  async forTopic(account: AuthAccount, topicRef: unknown) {
    const repository = this.required();
    const [subjectId, topicId, extra] =
      typeof topicRef === 'string' ? topicRef.split(':') : [];
    if (extra !== undefined || !isUuid(subjectId) || !isUuid(topicId))
      throw new BadRequestException('topicId inválido.');
    // Nome e disciplina vêm do catálogo publicado: o navegador não escolhe o que vai para a busca.
    const topic = await this.catalog?.catalogTopic(
      account.id,
      account.role,
      subjectId,
      topicId,
    );
    if (!topic) throw new NotFoundException('Assunto não encontrado.');
    const items = await repository.approved(account.id, account.role, topicId);
    if (this.researcher) this.background(() => this.discover(topicId, topic));
    return {
      items: items.map(({ id, kind, url, title }) => ({
        id,
        kind,
        url,
        title,
      })),
    };
  }

  forReview(account: AuthAccount, status: unknown) {
    const wanted = (
      ['PENDING', 'APPROVED', 'REJECTED'] as RecommendationStatus[]
    ).includes(status as RecommendationStatus)
      ? (status as RecommendationStatus)
      : 'PENDING';
    return this.required()
      .forReview(account.id, wanted, 100)
      .then((items) => ({ items }));
  }

  async review(account: AuthAccount, id: string, body: unknown) {
    const input = (body ?? {}) as { status?: unknown; reason?: unknown };
    if (input.status !== 'APPROVED' && input.status !== 'REJECTED')
      throw new BadRequestException('status deve ser APPROVED ou REJECTED.');
    if (!isUuid(id)) throw new BadRequestException('id inválido.');
    let reason: string;
    try {
      reason = validateReason(input.reason);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    const reviewed = await this.required().review(
      account.id,
      id,
      input.status,
      reason,
    );
    if (!reviewed) throw new NotFoundException('Recomendação não encontrada.');
    return reviewed;
  }

  /** Busca na web e grava os links novos como pendentes; falha só vai para o log. */
  private async discover(
    topicId: string,
    topic: { topic: string; discipline: string },
  ): Promise<void> {
    try {
      const repository = this.required();
      const queries = discoveryQueries(topic.topic, topic.discipline);
      const claimed = await repository.claimSearch(
        topicId,
        queries.length,
        RECOMMENDATION_REFRESH_DAYS,
      );
      if (!claimed) return;
      const found = new Map<
        string,
        { kind: RecommendationKind; url: string; title: string }
      >();
      for (const query of queries) {
        let results: Awaited<ReturnType<WebResearcher['search']>> = [];
        try {
          results = await this.researcher!.search(query);
        } catch (error) {
          this.logger.warn(`busca de recomendações falhou: ${message(error)}`);
        }
        for (const result of results) {
          const link = classifyLink(result.url);
          if (link && !found.has(link.url))
            found.set(link.url, {
              ...link,
              title: recommendationTitle(result.title, link.url),
            });
        }
      }
      const added = await repository.addPending(
        topicId,
        [...found.values()].slice(0, RECOMMENDATION_MAX_PER_SEARCH),
      );
      if (added) this.logger.log(`recomendações pendentes: ${added}`);
    } catch (error) {
      this.logger.warn(`recomendações indisponíveis: ${message(error)}`);
    }
  }

  private required(): RecommendationRepository {
    if (!this.repository)
      throw new ServiceUnavailableException(
        'As recomendações exigem o banco de dados.',
      );
    return this.repository;
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'erro';
}
