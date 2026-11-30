import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { ragDocumentIds } from '../../core/content/agent-document-parts.js';
import type { AccountDeletionHook } from '../../core/ports/account-deletion-hook.js';
import type { AgentDocumentRepository } from '../../core/ports/agent-document-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import type { OrganizationRole } from '../../core/organization/organization-policy.js';
import type { ApexRagClient } from '../../infrastructure/ai/apex-rag.client.js';

/**
 * Antes de excluir a conta (BR-AUTH-006), apaga os documentos dela no RAG e no
 * storage. Depois da exclusão o banco já não diz onde estão, então isto roda antes e,
 * se algum arquivo não puder ser removido, a exclusão não acontece.
 */
export class AgentAccountCleanup implements AccountDeletionHook {
  private readonly logger = new Logger(AgentAccountCleanup.name);

  constructor(
    private readonly documents: AgentDocumentRepository | null,
    private readonly storage: ObjectStorage | null,
    private readonly rag: ApexRagClient | null,
  ) {}

  async beforeDelete(account: AuthAccount): Promise<void> {
    if (!this.documents) return;
    const files = await this.documents.listOwnedFiles(account.id);
    const failures: string[] = [];
    for (const file of files) {
      try {
        if (!this.rag || !this.storage) throw new Error('serviço indisponível');
        for (const ragId of ragDocumentIds(file))
          await this.rag.remove(
            {
              userId: account.id,
              organizationId: file.organizationId,
              role: file.organizationRole as OrganizationRole,
              sessionId: account.id,
            },
            ragId,
          );
        await this.storage.remove(file.storageKey);
      } catch (error) {
        failures.push(file.id);
        this.logger.error(
          `falha ao apagar documento ${file.id} da conta: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
        );
      }
    }
    if (failures.length > 0) {
      throw new ServiceUnavailableException(
        'Não foi possível apagar seus documentos agora. Tente de novo em instantes; nada foi excluído.',
      );
    }
  }
}
