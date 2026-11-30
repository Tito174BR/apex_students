import { describe, expect, it } from 'vitest';
import {
  attachmentContentType,
  safeAttachmentName,
} from './email-attachment.js';

const pdf = Buffer.from('%PDF-1.7 ...');
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const webp = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WEBPVP8 '),
]);

describe('attachmentContentType', () => {
  it('aceita PDF e imagens cujo conteúdo bate com a extensão, em qualquer caixa', () => {
    expect(attachmentContentType('Proposta.PDF', pdf)).toBe('application/pdf');
    expect(attachmentContentType('a.png', png)).toBe('image/png');
    expect(attachmentContentType('a.jpg', jpg)).toBe('image/jpeg');
    expect(attachmentContentType('a.jpeg', jpg)).toBe('image/jpeg');
    expect(attachmentContentType('a.webp', webp)).toBe('image/webp');
  });

  it('recusa extensão fora da lista, arquivo sem extensão e nomes que imitam propriedades', () => {
    for (const name of [
      'a.exe',
      'a.html',
      'a.svg',
      'a.pdf.exe',
      'semextensao',
      'a.constructor',
      'a.__proto__',
    ])
      expect(attachmentContentType(name, pdf)).toBeNull();
  });

  it('recusa conteúdo que não bate com a extensão (executável renomeado)', () => {
    expect(
      attachmentContentType('a.pdf', Buffer.from('MZ\x90\x00')),
    ).toBeNull();
    expect(attachmentContentType('a.png', pdf)).toBeNull();
    expect(attachmentContentType('a.pdf', Buffer.alloc(0))).toBeNull();
  });
});

describe('safeAttachmentName', () => {
  it('troca barras e quebras de linha e corta em 180 caracteres', () => {
    expect(safeAttachmentName('a/b\\c\r\nd.pdf')).toBe('a_b_c__d.pdf');
    expect(safeAttachmentName('x'.repeat(300))).toHaveLength(180);
  });
});
