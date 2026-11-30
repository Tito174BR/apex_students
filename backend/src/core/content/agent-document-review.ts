// Quem pode entrar no índice do apex-rag e quem pode recuperar (BR-CONTENT-008).
// PRIVATE é material do próprio aluno; ORGANIZATION só depois de aprovação humana
// de um OWNER/ADMIN que não seja quem enviou. A migration 039 repete a guarda no banco.

import type { OrganizationRole } from '../organization/organization-policy.js';

export type DocumentVisibility = 'PRIVATE' | 'ORGANIZATION';
export type DocumentReviewStatus =
  'NOT_REQUIRED' | 'PENDING' | 'APPROVED' | 'REJECTED';
export type DocumentReviewDecision = 'APPROVED' | 'REJECTED';
export const DOCUMENT_REVIEW_REASON_MAX = 500;

interface ReviewableDocument {
  visibility: DocumentVisibility;
  reviewStatus: DocumentReviewStatus;
  ownerUserId: string;
}

export function canIndexDocument(
  document: Pick<ReviewableDocument, 'visibility' | 'reviewStatus'>,
): boolean {
  return document.visibility === 'PRIVATE'
    ? document.reviewStatus === 'NOT_REQUIRED'
    : document.reviewStatus === 'APPROVED';
}

export function isRetrievableBy(
  document: ReviewableDocument & { indexStatus: string },
  userId: string,
): boolean {
  return (
    document.indexStatus === 'READY' &&
    canIndexDocument(document) &&
    (document.visibility === 'ORGANIZATION' || document.ownerUserId === userId)
  );
}

export function validateDocumentReview(input: {
  document: ReviewableDocument;
  reviewerId: string;
  reviewerRole: OrganizationRole;
  decision: unknown;
  reason: unknown;
}): { decision: DocumentReviewDecision; reason: string | null } {
  if (input.reviewerRole !== 'OWNER' && input.reviewerRole !== 'ADMIN')
    throw new Error('only OWNER or ADMIN can review documents');
  if (
    input.document.visibility !== 'ORGANIZATION' ||
    input.document.reviewStatus !== 'PENDING'
  )
    throw new Error('document is not awaiting review');
  if (input.document.ownerUserId === input.reviewerId)
    throw new Error('reviewer must differ from the uploader');
  if (input.decision !== 'APPROVED' && input.decision !== 'REJECTED')
    throw new Error('invalid review decision');
  if (
    input.reason !== undefined &&
    input.reason !== null &&
    typeof input.reason !== 'string'
  )
    throw new Error('invalid review reason');
  const reason = (input.reason ?? '').trim();
  if (reason.length > DOCUMENT_REVIEW_REASON_MAX)
    throw new Error('review reason exceeds 500 characters');
  if (input.decision === 'REJECTED' && !reason)
    throw new Error('rejection requires a reason');
  return { decision: input.decision, reason: reason || null };
}
