// Prévia de um documento do Agent (BR-CONTENT-010): assuntos (títulos) e começo do texto,
// calculados na hora a partir do arquivo. Nada disso é gravado (BR-IMPORT-001).

import type { OrganizationRole } from '../organization/organization-policy.js';
import {
  headingOf,
  markdownOutline,
  type OutlineLine,
} from './content-import.js';
import type {
  DocumentReviewStatus,
  DocumentVisibility,
} from './agent-document-review.js';

export const PREVIEW_MAX_SECTIONS = 30;
export const PREVIEW_MAX_ITEMS = 6;
export const PREVIEW_ITEM_CHARS = 220;
/** A partir de quantas ocorrências uma linha é tratada como cabeçalho/rodapé. */
const REPEATED_LINE = 3;
// Número de página ("Página 2", "Página 3 de 44", "12") sozinho na linha.
const NOISE_LINE =
  /^(?:p[áa]g(?:ina)?\.?\s*)?\d{1,4}(?:\s*(?:de|\/)\s*\d{1,4})?$/i;

/** Arquivos lidos como texto aqui; os demais (pdf/docx) passam pelo /extract do RAG. */
const TEXT_EXTENSIONS = new Set(['md', 'markdown', 'txt']);
const EXTRACT_EXTENSIONS = new Set(['pdf', 'docx']);

export type PreviewSource = 'TEXT' | 'EXTRACT' | 'UNSUPPORTED';

export function previewSourceOf(filename: string): PreviewSource {
  const extension = filename.includes('.')
    ? (filename.toLowerCase().split('.').pop() ?? '')
    : '';
  if (TEXT_EXTENSIONS.has(extension)) return 'TEXT';
  if (EXTRACT_EXTENSIONS.has(extension)) return 'EXTRACT';
  return 'UNSUPPORTED';
}

/**
 * Quem lê o conteúdo: o dono sempre; documento da organização só aprovado, ou por
 * OWNER/ADMIN, que precisam ler para revisar. RLS do banco continua valendo antes disto.
 */
export function canPreviewDocument(
  document: {
    visibility: DocumentVisibility;
    reviewStatus: DocumentReviewStatus;
    ownerUserId: string;
  },
  userId: string,
  role: OrganizationRole,
): boolean {
  if (document.ownerUserId === userId) return true;
  if (document.visibility !== 'ORGANIZATION') return false;
  return (
    document.reviewStatus === 'APPROVED' || role === 'OWNER' || role === 'ADMIN'
  );
}

export function textOutline(text: string): OutlineLine[] {
  return markdownOutline(text);
}

export interface PreviewSection {
  /** `null`: texto antes do primeiro título. */
  title: string | null;
  items: string[];
}

const BULLET = /^(?:[-*•·▪–]|\(?[a-z0-9]{1,2}[).])\s+/i;
const SENTENCE_END = /[.!?:;]$/;

/**
 * Assuntos (títulos) e, em cada um, os primeiros pontos: marcadores sem o símbolo e
 * frases que o PDF quebrou em linhas são juntadas. Célula solta de tabela (uma palavra,
 * número) e cabeçalho/rodapé repetido ficam de fora.
 */
/**
 * Linhas de conteúdo, com o texto limpo: sem vazias, sem número de página e sem a linha
 * que se repete em várias páginas (cabeçalho ou rodapé).
 */
export function contentLines(
  lines: readonly OutlineLine[],
): Array<OutlineLine & { clean: string }> {
  const clean = (text: string) => text.replace(/\s+/g, ' ').trim();
  const seen = new Map<string, number>();
  for (const line of lines) {
    const text = clean(line.text);
    seen.set(text, (seen.get(text) ?? 0) + 1);
  }
  return lines
    .map((line) => ({ ...line, clean: clean(line.text) }))
    .filter(
      ({ clean: text }) =>
        text && !NOISE_LINE.test(text) && (seen.get(text) ?? 0) < REPEATED_LINE,
    );
}

export function buildPreview(lines: readonly OutlineLine[]): {
  sections: PreviewSection[];
} {
  const raw: { title: string | null; items: string[] }[] = [];
  let current: { title: string | null; items: string[] } | null = null;
  for (const line of contentLines(lines)) {
    const text = line.clean;
    const title = headingOf(line);
    if (title) {
      if (raw.length === PREVIEW_MAX_SECTIONS) break;
      current = { title, items: [] };
      raw.push(current);
      continue;
    }
    if (!current) {
      current = { title: null, items: [] };
      raw.push(current);
    }
    const bullet = BULLET.test(text);
    const body = text.replace(BULLET, '');
    const last = current.items.at(-1);
    // Continuação de frase quebrada pelo PDF: começa em minúscula e a anterior não fechou.
    if (last && !bullet && /^\p{Ll}/u.test(body) && !SENTENCE_END.test(last))
      current.items[current.items.length - 1] = `${last} ${body}`;
    else current.items.push(body);
  }
  const sections = raw.map(({ title, items }) => ({
    title,
    items: items
      .filter((item) => {
        const words = item.split(' ').length;
        return words >= 3 || (words === 2 && SENTENCE_END.test(item));
      })
      .slice(0, PREVIEW_MAX_ITEMS)
      .map((item) =>
        item.length > PREVIEW_ITEM_CHARS
          ? `${item.slice(0, PREVIEW_ITEM_CHARS).trimEnd()}…`
          : item,
      ),
  }));
  return {
    sections: sections.filter(({ title, items }) => title || items.length),
  };
}
