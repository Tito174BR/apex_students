import { describe, expect, it } from 'vitest';
import {
  canIndexDocument,
  isRetrievableBy,
  validateDocumentReview,
} from './agent-document-review.js';

const shared = {
  visibility: 'ORGANIZATION' as const,
  reviewStatus: 'PENDING' as const,
  ownerUserId: 'uploader',
};

describe('agent document review (BR-CONTENT-008)', () => {
  it('indexa PRIVATE sem revisão e ORGANIZATION só aprovado', () => {
    expect(
      canIndexDocument({ visibility: 'PRIVATE', reviewStatus: 'NOT_REQUIRED' }),
    ).toBe(true);
    expect(
      canIndexDocument({ visibility: 'ORGANIZATION', reviewStatus: 'PENDING' }),
    ).toBe(false);
    expect(
      canIndexDocument({
        visibility: 'ORGANIZATION',
        reviewStatus: 'REJECTED',
      }),
    ).toBe(false);
    expect(
      canIndexDocument({
        visibility: 'ORGANIZATION',
        reviewStatus: 'APPROVED',
      }),
    ).toBe(true);
    expect(
      canIndexDocument({ visibility: 'PRIVATE', reviewStatus: 'APPROVED' }),
    ).toBe(false);
  });

  it('recupera PRIVATE só do dono e compartilhado só pronto e aprovado', () => {
    const privateDoc = {
      visibility: 'PRIVATE' as const,
      reviewStatus: 'NOT_REQUIRED' as const,
      ownerUserId: 'a',
      indexStatus: 'READY',
    };
    expect(isRetrievableBy(privateDoc, 'a')).toBe(true);
    expect(isRetrievableBy(privateDoc, 'b')).toBe(false);
    expect(isRetrievableBy({ ...shared, indexStatus: 'READY' }, 'b')).toBe(
      false,
    );
    expect(
      isRetrievableBy(
        { ...shared, reviewStatus: 'APPROVED', indexStatus: 'READY' },
        'b',
      ),
    ).toBe(true);
    expect(
      isRetrievableBy(
        { ...shared, reviewStatus: 'APPROVED', indexStatus: 'FAILED' },
        'b',
      ),
    ).toBe(false);
  });

  it('exige OWNER/ADMIN diferente de quem enviou e motivo na rejeição', () => {
    const base = {
      document: shared,
      reviewerId: 'admin',
      reviewerRole: 'ADMIN' as const,
    };
    expect(
      validateDocumentReview({
        ...base,
        decision: 'APPROVED',
        reason: undefined,
      }),
    ).toEqual({
      decision: 'APPROVED',
      reason: null,
    });
    expect(() =>
      validateDocumentReview({
        ...base,
        reviewerRole: 'MEMBER',
        decision: 'APPROVED',
        reason: null,
      }),
    ).toThrow(/OWNER or ADMIN/);
    expect(() =>
      validateDocumentReview({
        ...base,
        reviewerId: 'uploader',
        decision: 'APPROVED',
        reason: null,
      }),
    ).toThrow(/differ/);
    expect(() =>
      validateDocumentReview({ ...base, decision: 'REJECTED', reason: '  ' }),
    ).toThrow(/reason/);
    expect(() =>
      validateDocumentReview({
        ...base,
        document: { ...shared, reviewStatus: 'APPROVED' },
        decision: 'REJECTED',
        reason: 'x',
      }),
    ).toThrow(/not awaiting/);
    expect(() =>
      validateDocumentReview({ ...base, decision: 'MAYBE', reason: null }),
    ).toThrow(/decision/);
  });
});
