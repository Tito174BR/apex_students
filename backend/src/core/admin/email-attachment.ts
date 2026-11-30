// Anexos do e-mail enviado pelo painel: só PDF e imagens. O tipo vem da extensão e do começo do
// arquivo, nunca do `Content-Type` que o cliente declara (quem manda pode mentir sobre ele).

const TYPES: Record<
  string,
  { contentType: string; startsWith: (b: Buffer) => boolean }
> = {
  pdf: {
    contentType: 'application/pdf',
    startsWith: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
  },
  png: {
    contentType: 'image/png',
    startsWith: (b) =>
      b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  },
  jpg: {
    contentType: 'image/jpeg',
    startsWith: (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  },
  webp: {
    contentType: 'image/webp',
    startsWith: (b) =>
      b.subarray(0, 4).toString('latin1') === 'RIFF' &&
      b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
};
TYPES.jpeg = TYPES.jpg!;

export const ATTACHMENT_EXTENSIONS_LABEL = 'PDF, PNG, JPG ou WEBP';

/** Tipo do anexo se a extensão é permitida e o conteúdo bate com ela; `null` caso contrário. */
export function attachmentContentType(
  filename: string,
  content: Buffer,
): string | null {
  const extension = filename.toLowerCase().split('.').pop() ?? '';
  const type = Object.hasOwn(TYPES, extension) ? TYPES[extension] : undefined;
  return type && type.startsWith(content) ? type.contentType : null;
}

/** Nome seguro para o cabeçalho do e-mail: sem barras nem quebra de linha. */
export function safeAttachmentName(filename: string): string {
  return filename.replace(/[\\/\r\n]/g, '_').slice(0, 180);
}
