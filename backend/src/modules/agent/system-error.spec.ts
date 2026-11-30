import { describe, expect, it } from 'vitest';
import { isDuplicateDocument, isSystemError } from './system-error.js';

const withCode = (code: string, message = 'x') =>
  Object.assign(new Error(message), { code });

describe('isSystemError', () => {
  it('reconhece erro de rede, direto ou dentro de cause', () => {
    expect(
      isSystemError(
        withCode('ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:9000'),
      ),
    ).toBe(true);
    expect(isSystemError(withCode('ETIMEDOUT'))).toBe(true);
    expect(
      isSystemError(
        Object.assign(new TypeError('fetch failed'), {
          cause: withCode('ECONNREFUSED'),
        }),
      ),
    ).toBe(true);
    expect(isSystemError(new TypeError('fetch failed'))).toBe(true);
    expect(
      isSystemError(Object.assign(new Error('x'), { name: 'TimeoutError' })),
    ).toBe(true);
  });

  it('não confunde com erro de regra ou de validação', () => {
    expect(isSystemError(new Error('unsupported document type'))).toBe(false);
    expect(isSystemError(new Error('document not found'))).toBe(false);
    expect(isSystemError(withCode('23505', 'duplicate key'))).toBe(false);
    expect(isSystemError('texto')).toBe(false);
    expect(isSystemError(undefined)).toBe(false);
  });
});

describe('isDuplicateDocument', () => {
  const constraint = 'documents_organization_id_content_hash_key';
  it('reconhece o mesmo arquivo enviado duas vezes, no formato do pg e do Sequelize', () => {
    expect(
      isDuplicateDocument(
        Object.assign(new Error('x'), { code: '23505', constraint }),
      ),
    ).toBe(true);
    expect(
      isDuplicateDocument({
        name: 'SequelizeUniqueConstraintError',
        original: { code: '23505', constraint },
      }),
    ).toBe(true);
    expect(
      isDuplicateDocument(
        new Error(
          `duplicate key value violates unique constraint "${constraint}"`,
        ),
      ),
    ).toBe(true);
  });
  it('não confunde com outra violação única nem com outros erros', () => {
    expect(
      isDuplicateDocument(
        Object.assign(new Error('x'), {
          code: '23505',
          constraint: 'users_email_uq',
        }),
      ),
    ).toBe(false);
    expect(isDuplicateDocument(new Error('document not found'))).toBe(false);
    expect(isDuplicateDocument(undefined)).toBe(false);
  });
});
