import { createHash, randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresAgentDocumentRepository } from './postgres-agent-document.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresAgentDocumentRepository revisão (PostgreSQL real, BR-CONTENT-008)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresAgentDocumentRepository;
    const orgId = randomUUID();
    const [owner, admin, member] = [randomUUID(), randomUUID(), randomUUID()];
    const as = (userId: string) => ({
      userId,
      accountRole: 'STUDENT' as const,
      organizationId: orgId,
    });

    function create(visibility: 'PRIVATE' | 'ORGANIZATION') {
      const id = randomUUID();
      return repository.create({
        ...as(member),
        id,
        filename: 'material.md',
        contentType: 'text/markdown',
        visibility,
        contentHash: createHash('sha256').update(id).digest('hex'),
        storageKey: `test/${id}.md`,
      });
    }

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      repository = new PostgresAgentDocumentRepository(
        new RlsDatabaseContext(sequelize),
      );
      for (const id of [owner, admin, member])
        await sequelize.query(
          `INSERT INTO identity.users(id,email,role,status) VALUES($1,$2,'STUDENT','ACTIVE')`,
          { bind: [id, `ci-${id}@example.test`] },
        );
      await sequelize.query(
        `INSERT INTO identity.organizations(id,name,slug,created_by) VALUES($1,'Org revisão',$2,$3)`,
        { bind: [orgId, `rev-${orgId.slice(0, 8)}`, owner] },
      );
      await sequelize.query(
        `INSERT INTO identity.organization_members(organization_id,user_id,role)
         VALUES($1,$2,'OWNER'),($1,$3,'ADMIN'),($1,$4,'MEMBER')`,
        { bind: [orgId, owner, admin, member] },
      );
    });

    afterAll(async () => {
      await sequelize?.close();
    });

    it('INSERT define o estado inicial pela visibilidade', async () => {
      expect((await create('PRIVATE')).reviewStatus).toBe('NOT_REQUIRED');
      expect((await create('ORGANIZATION')).reviewStatus).toBe('PENDING');
    });

    it('quem enviou e MEMBER não revisam, nem por SQL direto', async () => {
      const document = await create('ORGANIZATION');
      // O MEMBER é o dono: RLS deixa atualizar, o trigger barra a autorrevisão.
      await expect(
        repository.review({
          ...as(member),
          id: document.id,
          decision: 'APPROVED',
          reason: null,
        }),
      ).rejects.toThrow(/invalid document review/);
      const reloaded = await repository.find({ ...as(admin), id: document.id });
      expect(reloaded?.reviewStatus).toBe('PENDING');
    });

    it('ADMIN aprova uma vez; segunda decisão não altera nada', async () => {
      const document = await create('ORGANIZATION');
      expect(
        await repository.review({
          ...as(admin),
          id: document.id,
          decision: 'APPROVED',
          reason: null,
        }),
      ).toBe(true);
      expect(
        await repository.review({
          ...as(owner),
          id: document.id,
          decision: 'REJECTED',
          reason: 'x',
        }),
      ).toBe(false);
      const reloaded = await repository.find({
        ...as(member),
        id: document.id,
      });
      expect(reloaded).toMatchObject({
        reviewStatus: 'APPROVED',
        reviewedBy: admin,
      });
      expect(reloaded?.reviewedAt).toBeTruthy();
    });

    it('guarda as partes do RAG e status sem partes não as apaga (BR-CONTENT-009)', async () => {
      const document = await create('PRIVATE');
      expect(document.ragPartIds).toEqual([]);
      const parts = [document.id, randomUUID()];
      await repository.setIndexStatus({
        ...as(member),
        id: document.id,
        status: 'READY',
        ragDocumentId: document.id,
        ragPartIds: parts,
      });
      await repository.setIndexStatus({
        ...as(member),
        id: document.id,
        status: 'INDEXING',
      });
      expect(
        (await repository.find({ ...as(member), id: document.id }))?.ragPartIds,
      ).toEqual(parts);
      const files = await repository.listOwnedFiles(member);
      expect(files.find((file) => file.id === document.id)?.ragPartIds).toEqual(
        parts,
      );
      await expect(
        repository.setIndexStatus({
          ...as(member),
          id: document.id,
          status: 'READY',
          ragPartIds: Array.from({ length: 201 }, () => randomUUID()),
        }),
      ).rejects.toThrow();
    });

    it('reenviar o mesmo arquivo depois de removê-lo é aceito; ativo repetido não', async () => {
      const first = await create('PRIVATE');
      const again = (id: string) =>
        repository.create({
          ...as(member),
          id,
          filename: 'material.md',
          contentType: 'text/markdown',
          visibility: 'PRIVATE',
          contentHash: first.contentHash,
          storageKey: `test/${id}.md`,
        });
      await expect(again(randomUUID())).rejects.toThrow();
      expect(await repository.remove({ ...as(member), id: first.id })).toBe(
        true,
      );
      const second = await again(randomUUID());
      expect(second.contentHash).toBe(first.contentHash);
    });

    it('conta ADMIN da plataforma não vê documento PRIVATE de outro membro (REG-AGENT-004)', async () => {
      const document = await create('PRIVATE');
      // RLS libera ADMIN da plataforma (is_privileged); o predicado da consulta segura.
      const platformAdmin = { ...as(admin), accountRole: 'ADMIN' as const };
      expect(
        (await repository.list(platformAdmin)).some(
          (item) => item.id === document.id,
        ),
      ).toBe(false);
      expect(
        await repository.find({ ...platformAdmin, id: document.id }),
      ).toBeNull();
      expect(
        (await repository.find({ ...as(member), id: document.id }))?.id,
      ).toBe(document.id);
    });

    it('reenvio do mesmo arquivo pela conta ADMIN não reaproveita PRIVATE alheio (REG-AGENT-005)', async () => {
      const document = await create('PRIVATE');
      const platformAdmin = { ...as(admin), accountRole: 'ADMIN' as const };
      // Se achasse, o upload devolvia o documento e o find seguinte dava 404.
      expect(
        await repository.findByContentHash({
          ...platformAdmin,
          contentHash: document.contentHash,
        }),
      ).toBeNull();
      expect(
        (
          await repository.findByContentHash({
            ...as(member),
            contentHash: document.contentHash,
          })
        )?.id,
      ).toBe(document.id);
    });

    it('documento PRIVATE não entra em revisão', async () => {
      const document = await create('PRIVATE');
      expect(
        await repository.review({
          ...as(admin),
          id: document.id,
          decision: 'APPROVED',
          reason: null,
        }),
      ).toBe(false);
    });
  },
);
