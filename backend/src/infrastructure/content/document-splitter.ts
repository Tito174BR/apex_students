import { PDFDocument } from 'pdf-lib';
import type { DocumentSplitter } from '../../core/ports/document-splitter.js';

/**
 * PDF divide por páginas (pdf-lib); texto e código, na quebra de linha mais perto
 * do meio. DOCX não é dividido: o RAG extrai o texto do arquivo inteiro.
 */
export class FileDocumentSplitter implements DocumentSplitter {
  async split(
    bytes: Uint8Array,
    filename: string,
  ): Promise<[Uint8Array, Uint8Array] | null> {
    const extension = filename.toLowerCase().split('.').pop() ?? '';
    if (extension === 'pdf') return splitPdf(bytes);
    if (extension === 'docx') return null;
    return splitText(bytes);
  }
}

async function splitPdf(
  bytes: Uint8Array,
): Promise<[Uint8Array, Uint8Array] | null> {
  const source = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = source.getPageCount();
  if (total < 2) return null;
  const middle = Math.ceil(total / 2);
  const part = async (indices: number[]) => {
    const target = await PDFDocument.create();
    for (const page of await target.copyPages(source, indices))
      target.addPage(page);
    return target.save();
  };
  const all = source.getPageIndices();
  return [await part(all.slice(0, middle)), await part(all.slice(middle))];
}

function splitText(bytes: Uint8Array): [Uint8Array, Uint8Array] | null {
  const middle = Math.floor(bytes.length / 2);
  const after = bytes.indexOf(0x0a, middle);
  const before = bytes.lastIndexOf(0x0a, middle);
  // Corta depois de um \n para não partir caractere UTF-8 ao meio.
  const cut =
    after !== -1 && (before === -1 || after - middle <= middle - before)
      ? after + 1
      : before + 1;
  if (cut <= 0 || cut >= bytes.length) return null;
  return [bytes.subarray(0, cut), bytes.subarray(cut)];
}
