import { describe, expect, it, vi } from 'vitest';
import { AccountConflictError } from '../../core/ports/auth-repository.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresAuthRepository } from './postgres-auth.repository.js';

describe('PostgresAuthRepository.resetPassword', () => {
  const repo = (query: ReturnType<typeof vi.fn>) =>
    new PostgresAuthRepository({
      runAsService: vi.fn((operation) => operation({ query })),
    } as unknown as RlsDatabaseContext);

  it('troca a senha, gasta o token e derruba as sessões, nessa ordem', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ id: 'user-1' }], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });
    await expect(repo(query).resetPassword('hash', 'novo')).resolves.toEqual({
      userId: 'user-1',
    });
    expect(query.mock.calls[0]?.[0]).toContain('FOR UPDATE');
    expect(query.mock.calls[1]?.[0]).toContain(
      'password_reset_tokens SET used_at',
    );
    expect(query.mock.calls[2]?.[0]).toContain('auth_sessions SET revoked_at');
  });

  it('token inválido ou conta que não pode trocar não gasta nada', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await expect(repo(query).resetPassword('hash', 'novo')).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('PostgresAuthRepository', () => {
  it('cria conta e organização pessoal OWNER na mesma transação', async () => {
    const userId = '00000000-0000-4000-8000-000000000001';
    const organizationId = '00000000-0000-4000-8000-000000000002';
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ id: userId }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 2 })
      .mockResolvedValueOnce({
        rows: [{ id: organizationId }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [
          {
            id: userId,
            email: 'student@example.com',
            password_hash: '$argon2id$mock',
            role: 'STUDENT',
            plan: 'free',
            status: 'ACTIVE',
            email_verified_at: null,
            display_name: 'Maria da Silva',
            birth_date: '2000-01-01',
            timezone: 'America/Sao_Paulo',
            username: 'maria_da_silva',
            discriminator: '1234',
            avatar_url: null,
            cover_url: null,
            terms_version: '2026-10-18',
            terms_accepted_at: '2026-10-18T12:00:00.000Z',
          },
        ],
        rowCount: 1,
      });
    const database = {
      runAsService: vi.fn((operation) => operation({ query })),
    } as unknown as RlsDatabaseContext;

    await new PostgresAuthRepository(database).createPasswordAccount({
      email: 'student@example.com',
      passwordHash: '$argon2id$mock',
      status: 'ACTIVE',
      emailVerified: false,
      name: 'Maria da Silva',
      birthDate: '2000-01-01',
      username: 'maria_da_silva',
      discriminator: '1234',
      termsVersion: '2026-10-18',
    });

    expect(query).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('INSERT INTO identity.organizations'),
      ['Maria da Silva — pessoal', `personal-${userId}`, userId],
    );
    expect(query).toHaveBeenNthCalledWith(
      5,
      expect.stringContaining('INSERT INTO identity.organization_members'),
      [organizationId, userId],
    );
  });

  it('persiste o perfil com SQL bruto parametrizado e devolve a conta atualizada', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            email: 'student@example.com',
            password_hash: '$argon2id$mock',
            role: 'STUDENT',
            plan: 'free',
            status: 'ACTIVE',
            email_verified_at: null,
            display_name: 'Nome Novo',
            birth_date: '2000-01-01',
            timezone: 'America/Sao_Paulo',
            username: 'nome_novo',
            discriminator: '1234',
            avatar_url: null,
            cover_url: null,
            terms_version: '2026-10-18',
            terms_accepted_at: '2026-10-18T12:00:00.000Z',
          },
        ],
        rowCount: 1,
      });
    const database = {
      runAsUser: vi.fn((_id, _role, operation) => operation({ query })),
    } as unknown as RlsDatabaseContext;
    const repository = new PostgresAuthRepository(database);

    await expect(
      repository.updateProfile('00000000-0000-4000-8000-000000000001', {
        name: 'Nome Novo',
        username: 'nome_novo',
        discriminator: '1234',
      }),
    ).resolves.toMatchObject({
      name: 'Nome Novo',
      username: 'nome_novo',
      discriminator: '1234',
    });
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('UPDATE identity.student_profiles'),
      [
        '00000000-0000-4000-8000-000000000001',
        'Nome Novo',
        'nome_novo',
        '1234',
      ],
    );
  });

  it('maps a Sequelize-wrapped PostgreSQL unique violation', async () => {
    const database = {
      runAsService: vi.fn().mockRejectedValue({
        name: 'SequelizeUniqueConstraintError',
        original: {
          code: '23505',
          constraint: 'users_email_active_uq',
        },
      }),
    } as unknown as RlsDatabaseContext;
    const repository = new PostgresAuthRepository(database);

    const promise = repository.createPasswordAccount({
      email: 'student@example.com',
      passwordHash: '$argon2id$mock',
      status: 'ACTIVE',
      emailVerified: true,
      name: 'Student',
      birthDate: null,
      username: 'student',
      discriminator: '0001',
      termsVersion: '2026-10-18',
    });

    await expect(promise).rejects.toEqual(
      new AccountConflictError('email', 'email already registered'),
    );
  });
});
