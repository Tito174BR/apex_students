import type { AccountRole } from '../ports/auth-repository.js';
import {
  CONTENT_AUTHORITIES,
  type ContentAuthority,
} from './catalog-import.js';

export const KNOWLEDGE_CONTENT_TYPES = [
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
] as const;

export interface KnowledgeDocumentMetadata {
  title: string;
  sourceUrl: string | null;
  authority: ContentAuthority;
  researcher: string;
}

export function validateKnowledgeDocumentMetadata(
  value: unknown,
): KnowledgeDocumentMetadata {
  if (!record(value)) throw new Error('document metadata must be an object');
  const authority = value.authority;
  if (!CONTENT_AUTHORITIES.includes(authority as ContentAuthority)) {
    throw new Error('invalid source authority');
  }
  return {
    title: text(value.title, 'title', 300),
    sourceUrl:
      value.sourceUrl === undefined || value.sourceUrl === null
        ? null
        : httpUrl(value.sourceUrl),
    authority: authority as ContentAuthority,
    researcher: text(value.researcher, 'researcher', 120),
  };
}

export function assertKnowledgeContentType(value: string): void {
  if (!KNOWLEDGE_CONTENT_TYPES.includes(value as never)) {
    throw new Error(
      `unsupported document content type; accepted: ${KNOWLEDGE_CONTENT_TYPES.join(', ')}`,
    );
  }
}

export function decodeKnowledgeText(bytes: Uint8Array): string {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
  if (!text) throw new Error('document is empty');
  return text;
}

export function chunkKnowledgeText(
  text: string,
  maxCharacters = 3_500,
): string[] {
  if (!Number.isInteger(maxCharacters) || maxCharacters < 500) {
    throw new Error('invalid chunk size');
  }
  const paragraphs = text
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  for (const paragraph of paragraphs) {
    const pieces = splitLongParagraph(paragraph, maxCharacters);
    for (const piece of pieces) {
      if (!current) {
        current = piece;
      } else if (current.length + 2 + piece.length <= maxCharacters) {
        current += `\n\n${piece}`;
      } else {
        chunks.push(current);
        current = piece;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function canManageKnowledge(role: AccountRole): boolean {
  return role === 'REVIEWER' || role === 'ADMIN';
}

function splitLongParagraph(value: string, max: number): string[] {
  if (value.length <= max) return [value];
  const pieces: string[] = [];
  for (let offset = 0; offset < value.length; offset += max) {
    pieces.push(value.slice(offset, offset + max));
  }
  return pieces;
}

function httpUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2_000) {
    throw new Error('sourceUrl must be a valid URL');
  }
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('sourceUrl must use http or https');
  }
  return parsed.toString();
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`${field} is required`);
  }
  return value.trim();
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
