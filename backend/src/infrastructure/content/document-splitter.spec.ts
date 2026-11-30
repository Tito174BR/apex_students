import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { FileDocumentSplitter } from './document-splitter.js';

const splitter = new FileDocumentSplitter();

async function pdf(pages: number) {
  const document = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) document.addPage();
  return document.save();
}

describe('FileDocumentSplitter', () => {
  it('divide PDF em duas metades por página sem perder nenhuma', async () => {
    const halves = await splitter.split(await pdf(5), 'apostila.pdf');
    expect(halves).not.toBeNull();
    const counts = await Promise.all(
      halves!.map(async (half) =>
        (await PDFDocument.load(half)).getPageCount(),
      ),
    );
    expect(counts).toEqual([3, 2]);
  });

  it('PDF de uma página e DOCX não são divididos', async () => {
    expect(await splitter.split(await pdf(1), 'a.pdf')).toBeNull();
    expect(await splitter.split(new Uint8Array(10), 'a.docx')).toBeNull();
  });

  it('texto divide na quebra de linha mais perto do meio, sem perder bytes', async () => {
    const text = Buffer.from('linha um\nlinha dois\nlinha três é\nquatro\n');
    const halves = await splitter.split(text, 'notas.md');
    expect(halves).not.toBeNull();
    const [first, second] = halves!;
    expect(Buffer.concat([first, second]).equals(text)).toBe(true);
    expect(first.at(-1)).toBe(0x0a);
  });

  it('texto sem quebra de linha não é dividido', async () => {
    expect(await splitter.split(Buffer.from('sem quebra'), 'a.txt')).toBeNull();
  });
});
