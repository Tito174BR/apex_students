import { Logger } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { ContentImportRepository } from '../../core/ports/content-import-repository.js';
import type { OrganizationRepository } from '../../core/ports/organization-repository.js';
import type { PersonalTopicRepository } from '../../core/ports/personal-topic-repository.js';
import type { AgentDocumentService } from '../agent/agent-document.service.js';
import { passagesFor } from '../../core/content/import-subjects.js';

export const PERSONAL_PREFIX = 'personal:';
/** Trechos do documento por pedido e tamanho de cada um no prompt. */
const DOCUMENT_EXCERPTS = 4;
const EXCERPT_CHARS = 900;
/** Mesmo teto do tutor para o material da web gravado no assunto. */
const WEB_MATERIAL_CHARS = 4_000;
/** Junto com os trechos do documento, a web entra mais curta (o prompt cabe no limite do provedor). */
const WEB_WITH_DOCUMENT_CHARS = 2_000;

export interface StudyExcerpt {
  title: string;
  body: string;
}

/** O que a IA recebe para estudar um assunto pessoal; tudo é dado do aluno, não verificado. */
export interface PersonalStudyContext {
  title: string;
  source: 'DOCUMENT' | 'WEB' | 'DOCUMENT_AND_WEB' | 'NONE';
  excerpts: StudyExcerpt[];
}

type Documents = Pick<AgentDocumentService, 'retrieveFromDocument'>;

/**
 * BR-PERSONAL-007: estudar um assunto pessoal usa trechos do documento do Agent de onde ele
 * veio, buscados no RAG a cada pedido (nada do texto é gravado, BR-IMPORT-001). Sem documento
 * (ou documento apagado/sem acesso), usa o material da web já gravado no assunto. Título e
 * material vêm do banco com RLS do dono, nunca do corpo da requisição.
 */
export class PersonalStudyMaterialService {
  private readonly logger = new Logger(PersonalStudyMaterialService.name);

  constructor(
    private readonly topics: PersonalTopicRepository | null,
    private readonly imports: ContentImportRepository | null,
    private readonly organizations: OrganizationRepository | null,
    private readonly documents: Documents | null,
  ) {}

  /** Título do assunto, só se for da conta (barato: não lê documento nem busca trechos). */
  async title(
    account: AuthAccount,
    personalId: string,
  ): Promise<string | null> {
    const topic = await this.topics?.get(account.id, account.role, personalId);
    return topic?.title ?? null;
  }

  /** `null` quando o assunto não existe ou não é da conta. */
  async context(
    account: AuthAccount,
    sessionId: string,
    personalId: string,
    query: string,
  ): Promise<PersonalStudyContext | null> {
    if (!this.topics) return null;
    const topic = await this.topics.get(account.id, account.role, personalId);
    if (!topic) return null;
    const fromDocument = await this.documentExcerpts(
      account,
      sessionId,
      topic.importId,
      `${topic.title}. ${query}`.slice(0, 1_000),
      topic.title,
    );
    // Documento do aluno primeiro; a web (pesquisa do assunto, já gravada) complementa.
    const material = clean(
      topic.material ?? '',
      fromDocument.length ? WEB_WITH_DOCUMENT_CHARS : WEB_MATERIAL_CHARS,
    );
    const web = material ? [{ title: 'Material da web', body: material }] : [];
    const source = fromDocument.length
      ? web.length
        ? 'DOCUMENT_AND_WEB'
        : 'DOCUMENT'
      : web.length
        ? 'WEB'
        : 'NONE';
    return { title: topic.title, source, excerpts: [...fromDocument, ...web] };
  }

  private async documentExcerpts(
    account: AuthAccount,
    sessionId: string,
    importId: string | null,
    question: string,
    title: string,
  ): Promise<StudyExcerpt[]> {
    if (!importId || !this.imports) return [];
    const fromRag = await this.ragExcerpts(
      account,
      sessionId,
      importId,
      question,
    );
    if (fromRag.length) return fromRag;
    // Sem RAG (documento fora do Agent, RAG fora do ar): o texto guardado do arquivo (BR-IMPORT-001).
    try {
      const text = await this.imports.sourceText(
        account.id,
        account.role,
        importId,
      );
      return passagesFor(title, text ?? '')
        .map((body, index) => ({
          title: `Trecho ${index + 1} do arquivo`,
          body: clean(body, EXCERPT_CHARS),
        }))
        .filter((excerpt) => excerpt.body);
    } catch (error) {
      this.logger.warn(
        `texto do arquivo indisponível: ${error instanceof Error ? error.message : 'erro'}`,
      );
      return [];
    }
  }

  private async ragExcerpts(
    account: AuthAccount,
    sessionId: string,
    importId: string,
    question: string,
  ): Promise<StudyExcerpt[]> {
    if (!this.imports || !this.organizations || !this.documents) return [];
    try {
      const record = await this.imports.find(
        account.id,
        account.role,
        importId,
      );
      if (!record?.agentDocumentId || !record.agentOrganizationId) return [];
      const membership = await this.organizations.findMembership(
        account.id,
        account.role,
        record.agentOrganizationId,
      );
      if (!membership) return [];
      const sources = await this.documents.retrieveFromDocument(
        account,
        membership,
        sessionId,
        record.agentDocumentId,
        question,
        DOCUMENT_EXCERPTS,
      );
      // Caminho e id do arquivo ficam fora: o modelo só vê "Trecho N".
      return sources
        .map((source, index) => ({
          title: `Trecho ${index + 1} do documento${source.page ? `, página ${source.page}` : ''}`,
          body: clean(String(source.text ?? ''), EXCERPT_CHARS),
        }))
        .filter((excerpt) => excerpt.body);
    } catch (error) {
      // RAG fora do ar não impede o estudo: segue com o texto guardado ou a web.
      this.logger.warn(
        `trechos do documento indisponíveis: ${error instanceof Error ? error.message : 'erro'}`,
      );
      return [];
    }
  }
}

/** Texto do aluno vai delimitado no prompt: `<`/`>` não podem fechar a delimitação. */
function clean(text: string, max: number): string {
  return text.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
