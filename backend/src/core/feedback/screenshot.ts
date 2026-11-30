// Captura de tela anexada a um reporte (BR-STUDY-013). O tipo vem do começo do arquivo, nunca do
// Content-Type que o navegador declara, e o tamanho tem teto: print de tela cheia cabe em 2 MB.

export const SCREENSHOT_MAX_BYTES = 2 * 1024 * 1024;

export interface DetectedImage {
  contentType: 'image/png' | 'image/jpeg' | 'image/webp';
  extension: 'png' | 'jpg' | 'webp';
}

const ascii = (bytes: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...bytes.subarray(from, to));

/** PNG, JPEG ou WEBP pelo conteúdo; `null` para qualquer outra coisa (inclusive SVG e HTML). */
export function detectScreenshot(bytes: Uint8Array): DetectedImage | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG')
    return { contentType: 'image/png', extension: 'png' };
  if (
    bytes.length > 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  )
    return { contentType: 'image/jpeg', extension: 'jpg' };
  if (
    bytes.length > 12 &&
    ascii(bytes, 0, 4) === 'RIFF' &&
    ascii(bytes, 8, 12) === 'WEBP'
  )
    return { contentType: 'image/webp', extension: 'webp' };
  return null;
}

/** Chave opaca no armazenamento: por conta, com nome sorteado (o arquivo enviado nunca dá o nome). */
export function screenshotKey(
  userId: string,
  id: string,
  image: DetectedImage,
): string {
  return `feedback/${userId}/${id}.${image.extension}`;
}
