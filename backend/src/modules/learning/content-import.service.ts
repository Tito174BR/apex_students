import { Logger } from '@nestjs/common';
import {
  ImportRuleError,
  assertCanStartImport,
  assertCanSuggest,
  assertSuggestionQuota,
  effectiveImportStatus,
  headingsOf,
  importKindOf,
  markdownOutline,
  matchHeadings,
  selectionAfterErase,
  topicsToAdd,
  type OutlineLine,
} from '../../core/content/content-import.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { ImportSubjectReader } from './import-subject-reader.js';
import { groundedSubjects } from '../../core/content/import-subjects.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import type {
  ContentImportRecord,
  ContentImportRepository,
} from '../../core/ports/content-import-repository.js';
import {
  ExtractionRejected,
  type ApexRagClient,
} from '../../infrastructure/ai/apex-rag.client.js';
import {
  StudentLearningError,
  type StudentLearningService,
} from './student-learning.service.js';

export interface ImportUpload {
  originalname: string;
  size: number;
  buffer: Buffer;
}

type Outline = Pick<ApexRagClient, 'extractOutline'>;
/** Arquivo de um documento do Agent do próprio aluno (AgentDocumentService). */
export interface AgentDocumentFiles {
  readOwnFile(
    account: AuthAccount,
    org: OrganizationMembership,
    id: string,
  ): Promise<{ filename: string; bytes: Uint8Array }>;
}

const RECENT_IMPORTS = 10;
const SOURCE_TEXT_MAX = 500_000;
type Background = (task: () => Promise<void>) => void;

/**
 * Importação de conteúdo, Fase 0 (BR-IMPORT-001 a 004): o envio responde na hora e a
 * leitura segue em segundo plano neste processo; a tela acompanha pela situação gravada.
 * shortcut: sem fila externa; com mais de uma réplica da API ou leituras longas, mover
 * `process` para um worker com a porta JobQueue.
 */
export class ContentImportService {
  private readonly logger = new Logger(ContentImportService.name);

  constructor(
    private readonly repository: ContentImportRepository | null,
    private readonly learning: StudentLearningService,
    private readonly outline: Outline | null,
    private readonly background: Background = (task) => void task(),
    private readonly agentFiles: AgentDocumentFiles | null = null,
    /** BR-IMPORT-009: assuntos lidos pela IA; sem ele (ou sem resposta), os títulos do arquivo. */
    private readonly subjects: Pick<ImportSubjectReader, 'read'> | null = null,
  ) {}

  async start(
    account: AuthAccount,
    file: ImportUpload | undefined,
    objectiveId?: string,
    source?: { documentId: string; organizationId: string },
  ) {
    const repository = this.required();
    if (!file?.buffer.length)
      throw new ImportRuleError('IMPORT_FILE_SIZE', 'Envie um arquivo.');
    const kind = importKindOf(file.originalname, file.size);
    if (kind !== 'md' && !this.outline) {
      throw new StudentLearningError(
        'UNAVAILABLE',
        'A leitura de PDF e DOCX está indisponível agora. Envie um arquivo .md.',
      );
    }
    const id = await repository.create(
      account.id,
      account.role,
      kind,
      assertCanStartImport,
      source,
    );
    this.background(() => this.process(account, id, kind, file, objectiveId));
    return { id, status: 'RECEBIDA' as const };
  }

  async process(
    account: AuthAccount,
    id: string,
    kind: string,
    file: ImportUpload,
    objectiveId?: string,
  ): Promise<void> {
    const repository = this.required();
    const fail = (failureReason: string) =>
      repository.update(account.id, account.role, id, {
        status: 'FALHOU',
        failureReason,
      });
    try {
      const lines: OutlineLine[] =
        kind === 'md'
          ? markdownOutline(file.buffer.toString('utf8'))
          : await this.outline!.extractOutline({
              filename: file.originalname,
              bytes: file.buffer,
            });
      // BR-IMPORT-001: o texto fica guardado (contexto ao ensinar e conferência dos assuntos).
      const sourceText = lines
        .map(({ text }) => text)
        .join('\n')
        .slice(0, SOURCE_TEXT_MAX);
      const reading = this.subjects
        ? await this.subjects.read(account, lines)
        : { subjects: [], notice: null };
      // BR-IMPORT-009: assunto da IA sem apoio no texto do arquivo não entra.
      const fromAi = groundedSubjects(reading.subjects, sourceText);
      const headings = fromAi.length ? fromAi : headingsOf(lines);
      await repository.update(account.id, account.role, id, {
        status: 'LIDA',
        headings,
        sourceText,
        analysisNotice: fromAi.length ? null : reading.notice,
      });
      if (headings.length === 0) {
        await fail(
          'Não encontramos títulos no arquivo. Use títulos como Capítulo, Módulo ou Unidade.',
        );
        return;
      }
      const program = new Set(
        (await this.learning.topicChoices(account, objectiveId)).topics.map(
          ({ id }) => id,
        ),
      );
      const catalog = (
        await repository.catalogTopics(account.id, account.role)
      ).map((topic) => ({ ...topic, inObjective: program.has(topic.id) }));
      const { matched, unmatched } = matchHeadings(headings, catalog);
      await repository.update(account.id, account.role, id, {
        status: 'ANALISADA',
        matched,
        unmatched,
      });
    } catch (error) {
      if (error instanceof ExtractionRejected) {
        await fail(error.message).catch(() => undefined);
        return;
      }
      this.logger.error(
        `importação ${id} falhou: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
      await fail('Não foi possível ler o arquivo agora. Tente de novo.').catch(
        () => undefined,
      );
    }
  }

  /** BR-IMPORT-008: o mesmo fluxo, lendo o arquivo já enviado à biblioteca do Agent. */
  async startFromAgentDocument(
    account: AuthAccount,
    org: OrganizationMembership,
    documentId: string,
    objectiveId?: string,
  ) {
    if (!this.agentFiles)
      throw new StudentLearningError(
        'UNAVAILABLE',
        'A biblioteca do Agent está indisponível agora.',
      );
    const { filename, bytes } = await this.agentFiles.readOwnFile(
      account,
      org,
      documentId,
    );
    const buffer = Buffer.from(bytes);
    return this.start(
      account,
      { originalname: filename, size: buffer.length, buffer },
      objectiveId,
      { documentId, organizationId: org.id },
    );
  }

  /** A importação mais recente do documento, ou `null`. */
  async forAgentDocument(account: AuthAccount, documentId: string) {
    const [latest] = await this.required().listByAgentDocument(
      account.id,
      account.role,
      documentId,
    );
    return latest ? view(latest) : null;
  }

  /** Documento saiu da biblioteca: as importações dele saem junto (BR-IMPORT-007/008). */
  async eraseForAgentDocument(account: AuthAccount, documentId: string) {
    if (!this.repository) return;
    const records = await this.repository.listByAgentDocument(
      account.id,
      account.role,
      documentId,
    );
    for (const record of records) {
      if (record.headings.length === 0 && record.addedTopicIds.length === 0) {
        const status = effectiveImportStatus(
          record.status,
          record.updatedAt,
          new Date(),
        );
        if (status === 'FALHOU') continue;
      }
      await this.erase(account, record.id);
    }
  }

  async get(account: AuthAccount, id: string) {
    return view(await this.find(account, id));
  }

  /** BR-IMPORT-004: soma à trilha os assuntos que casaram e são do objetivo atual. */
  async apply(
    account: AuthAccount,
    id: string,
    objectiveId?: string,
    chosenTopicIds?: readonly string[],
  ) {
    const record = await this.find(account, id);
    if (
      effectiveImportStatus(record.status, record.updatedAt, new Date()) !==
      'ANALISADA'
    ) {
      throw new StudentLearningError(
        'CONFLICT',
        'Esta importação não está pronta para ser aplicada.',
      );
    }
    const current = await this.learning.topicChoices(account, objectiveId);
    const toAdd = topicsToAdd(
      record.matched,
      current.topics.map(({ id: topicId }) => topicId),
      chosenTopicIds,
    );
    if (!current.studentObjectiveId || toAdd.length === 0) {
      throw new StudentLearningError(
        'CONFLICT',
        'Nenhum assunto marcado faz parte do seu objetivo atual.',
      );
    }
    const selected = current.topics
      .filter(({ selected: chosen }) => chosen)
      .map(({ id: topicId }) => topicId);
    // Só os que ainda não estavam: apagar a importação tira exatamente estes (BR-IMPORT-007).
    const addedIds = toAdd.filter((topicId) => !selected.includes(topicId));
    const added = addedIds.length;
    await this.learning.chooseTopics(
      account,
      [...new Set([...selected, ...toAdd])],
      current.studentObjectiveId,
    );
    const addedTopicIds = [...new Set([...record.addedTopicIds, ...addedIds])];
    await this.required().update(account.id, account.role, id, {
      status: 'APLICADA',
      addedTopics: addedTopicIds.length,
      addedTopicIds,
      appliedObjectiveId: current.studentObjectiveId,
    });
    return view({
      ...record,
      status: 'APLICADA',
      addedTopics: addedTopicIds.length,
      addedTopicIds,
      appliedObjectiveId: current.studentObjectiveId,
    });
  }

  /** As últimas importações da conta, com os títulos (para o aluno ver o que sugeriria). */
  async listMine(account: AuthAccount) {
    const records = await this.required().listMine(
      account.id,
      account.role,
      RECENT_IMPORTS,
    );
    return {
      items: records.map(view),
    };
  }

  /** BR-IMPORT-006: o aluno consente em mostrar os títulos desta importação à equipe. */
  async suggest(account: AuthAccount, id: string) {
    const record = await this.find(account, id);
    assertCanSuggest({
      status: effectiveImportStatus(
        record.status,
        record.updatedAt,
        new Date(),
      ),
      headings: record.headings.length,
    });
    const suggestedAt = await this.required().suggest(
      account.id,
      account.role,
      id,
      assertSuggestionQuota,
    );
    if (!suggestedAt)
      throw new StudentLearningError('NOT_FOUND', 'Importação não encontrada.');
    return view({ ...record, suggestedAt });
  }

  /** BR-IMPORT-007: o aluno apaga o conteúdo da importação quando quiser. */
  async erase(account: AuthAccount, id: string) {
    const record = await this.find(account, id);
    const status = effectiveImportStatus(
      record.status,
      record.updatedAt,
      new Date(),
    );
    const open = status === 'RECEBIDA' || status === 'LIDA';
    if (open) {
      throw new StudentLearningError(
        'CONFLICT',
        'Espere a leitura terminar para apagar.',
      );
    }
    // BR-IMPORT-007: primeiro a trilha (repetir é inofensivo), depois o registro e os
    // assuntos pessoais, numa transação; falha no meio pode ser repetida.
    if (record.addedTopicIds.length && record.appliedObjectiveId) {
      const current = await this.learning.topicChoices(
        account,
        record.appliedObjectiveId,
      );
      const selected = current.topics
        .filter(({ selected: chosen }) => chosen)
        .map(({ id: topicId }) => topicId);
      const next = selectionAfterErase(
        selected,
        record.addedTopicIds,
        await this.required().topicsAddedByOthers(account.id, account.role, id),
      );
      if (next.length !== selected.length)
        await this.learning.chooseTopics(
          account,
          next,
          record.appliedObjectiveId,
        );
    }
    if (!(await this.required().erase(account.id, account.role, id))) {
      throw new StudentLearningError(
        'CONFLICT',
        'Não foi possível apagar agora. Tente de novo.',
      );
    }
  }

  /** O consentimento é revogável a qualquer momento (LGPD). */
  async withdraw(account: AuthAccount, id: string) {
    if (
      !(await this.required().withdrawSuggestion(account.id, account.role, id))
    ) {
      throw new StudentLearningError('NOT_FOUND', 'Importação não encontrada.');
    }
  }

  private async find(account: AuthAccount, id: string) {
    const record = await this.required().find(account.id, account.role, id);
    if (!record)
      throw new StudentLearningError('NOT_FOUND', 'Importação não encontrada.');
    return record;
  }

  private required(): ContentImportRepository {
    if (!this.repository) {
      throw new StudentLearningError(
        'UNAVAILABLE',
        'A importação exige o banco de dados.',
      );
    }
    return this.repository;
  }
}

function view(record: ContentImportRecord) {
  const status = effectiveImportStatus(
    record.status,
    record.updatedAt,
    new Date(),
  );
  return {
    id: record.id,
    kind: record.kind,
    status,
    failureReason:
      status === 'FALHOU' && record.status !== 'FALHOU'
        ? 'A leitura foi interrompida. Envie o arquivo de novo.'
        : record.failureReason,
    headings: record.headings.length,
    // Títulos na ordem do arquivo: a tela mostra cada um sendo conferido (já sem dado pessoal).
    titles: record.headings,
    matched: record.matched,
    unmatched: record.unmatched,
    addedTopics: record.addedTopics,
    agentDocumentId: record.agentDocumentId,
    analysisNotice: record.analysisNotice,
    suggestedAt: record.suggestedAt,
    createdAt: record.createdAt,
  };
}
