// Foto e capa chegam recortadas/reduzidas do navegador como data URL e são
// validadas antes de seguir para o object storage.

export type ImageKind = 'avatar' | 'cover';

/** Tamanho máximo do data URL (base64) por tipo. */
export const IMAGE_MAX_CHARS: Record<ImageKind, number> = {
  avatar: 200_000,
  cover: 700_000,
};

const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export interface ParsedImage {
  body: Uint8Array;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpeg' | 'png' | 'webp';
}

/** `null` remove a imagem; texto precisa ser data URL de imagem válido. */
export function validateImage(value: unknown, kind: ImageKind): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !DATA_URL.test(value)) {
    throw new Error('Imagem inválida.');
  }
  if (value.length > IMAGE_MAX_CHARS[kind]) {
    throw new Error('Imagem grande demais.');
  }
  return value;
}

export function parseImageDataUrl(value: string, kind: ImageKind): ParsedImage {
  const valid = validateImage(value, kind);
  if (valid === null) throw new Error('Imagem inválida.');
  const separator = valid.indexOf(',');
  const extension = valid.slice('data:image/'.length, valid.indexOf(';')) as
    'jpeg' | 'png' | 'webp';
  return {
    body: Buffer.from(valid.slice(separator + 1), 'base64'),
    contentType: `image/${extension}`,
    extension,
  };
}
