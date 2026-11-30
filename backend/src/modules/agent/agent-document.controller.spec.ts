import { BadGatewayException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import { AgentDocumentController } from './agent-document.controller.js';
import type { AgentDocumentService } from './agent-document.service.js';
import { DuplicateDocumentError } from './system-error.js';

const account = { id: 'u1', role: 'STUDENT' } as AuthAccount;
const org = { id: 'o1', role: 'OWNER' } as OrganizationMembership;
const id = '00000000-0000-4000-8000-0000000000aa';

function controller(error: unknown) {
  const service = {
    remove: vi.fn().mockRejectedValue(error),
  } as unknown as AgentDocumentService;
  return new AgentDocumentController(service);
}

describe('AgentDocumentController: falha de infraestrutura', () => {
  it('armazenamento fora do ar vira 502 com mensagem clara, sem endereço interno', async () => {
    const down = Object.assign(
      new Error('connect ECONNREFUSED 127.0.0.1:9000'),
      {
        code: 'ECONNREFUSED',
      },
    );
    const failure = await controller(down)
      .remove(account, org, 's', id)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(BadGatewayException);
    const body = JSON.stringify((failure as BadGatewayException).getResponse());
    expect(body).toContain('indisponível');
    expect(body).not.toContain('127.0.0.1');
    expect(body).not.toContain('ECONNREFUSED');
  });

  it('erro de regra continua com a própria mensagem e status', async () => {
    await expect(
      controller(new Error('unsupported document type')).remove(
        account,
        org,
        's',
        id,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('arquivo duplicado vira 409 com código e mensagem clara, sem texto do banco', async () => {
    const failure = await controller(new DuplicateDocumentError())
      .remove(account, org, 's', id)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ConflictException);
    const body = (failure as ConflictException).getResponse() as {
      code: string;
      message: string;
    };
    expect(body.code).toBe('DOCUMENT_DUPLICATE');
    expect(body.message).toContain('já foi enviado');
    expect(body.message).not.toContain('constraint');
  });
});
