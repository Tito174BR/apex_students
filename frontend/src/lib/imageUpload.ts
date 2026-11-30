// Foto e capa (perfil e grupo): lê a imagem escolhida, recorta pro formato
// (quadrado ou faixa 3:1) e reduz antes de guardar. Enquanto não há storage no
// backend, o resultado (data URL JPEG) fica no localStorage — por isso o
// tamanho final é pequeno. Validação definitiva (tipo real, tamanho,
// moderação) será do backend no upload.

export type ImageKind = 'avatar' | 'cover'

// Tamanho anunciado por tipo; aceita 12,5% a mais de folga (foto de celular perto do limite,
// MB x MiB). O navegador reduz antes de enviar, então o servidor nunca recebe isso tudo.
export const MAX_INPUT_MB: Record<ImageKind, number> = { avatar: 5, cover: 10 }
const TOLERANCE = 1.125
export const maxInputBytes = (kind: ImageKind) => MAX_INPUT_MB[kind] * TOLERANCE * 1024 * 1024
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

const OUTPUT: Record<ImageKind, { width: number; height: number; quality: number }> = {
  avatar: { width: 320, height: 320, quality: 0.85 },
  cover: { width: 1200, height: 400, quality: 0.8 },
}

/** Mensagem de erro (em português) ou null se o arquivo pode ser usado. */
export function validateImageFile(
  file: { type: string; size: number },
  kind: ImageKind,
): string | null {
  if (!ACCEPTED_TYPES.includes(file.type)) return 'Use uma imagem JPG, PNG, WebP ou GIF.'
  if (file.size > maxInputBytes(kind)) return `A imagem deve ter no máximo ${MAX_INPUT_MB[kind]}MB.`
  return null
}

/**
 * Recorte central que preenche o destino (como `object-fit: cover`):
 * devolve a área da imagem original que vai pro canvas.
 */
export function coverCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const targetRatio = targetWidth / targetHeight
  const sourceRatio = sourceWidth / sourceHeight
  if (sourceRatio > targetRatio) {
    const sw = sourceHeight * targetRatio
    return { sx: (sourceWidth - sw) / 2, sy: 0, sw, sh: sourceHeight }
  }
  const sh = sourceWidth / targetRatio
  return { sx: 0, sy: (sourceHeight - sh) / 2, sw: sourceWidth, sh }
}

/** Proporção (largura/altura) do resultado de cada tipo. */
export const CROP_RATIO: Record<ImageKind, number> = {
  avatar: OUTPUT.avatar.width / OUTPUT.avatar.height,
  cover: OUTPUT.cover.width / OUTPUT.cover.height,
}
export const MAX_ZOOM = 4

export interface CropRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

/**
 * Área escolhida no editor de recorte: o maior recorte na proporção do tipo, reduzido pelo zoom
 * (1 = imagem inteira na largura ou altura) e centrado em (cx, cy), sem sair da imagem.
 */
export function viewCrop(
  sourceWidth: number,
  sourceHeight: number,
  ratio: number,
  zoom: number,
  cx: number,
  cy: number,
): CropRect {
  const base = coverCrop(sourceWidth, sourceHeight, ratio, 1)
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom))
  const sw = base.sw / z
  const sh = base.sh / z
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max)
  return {
    sx: clamp(cx - sw / 2, sourceWidth - sw),
    sy: clamp(cy - sh / 2, sourceHeight - sh),
    sw,
    sh,
  }
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Não deu pra abrir essa imagem.'))
    }
    image.src = url
  })
}

/** `crop` vem do editor de recorte; sem ele, recorte central. */
export async function processImage(file: File, kind: ImageKind, crop?: CropRect): Promise<string> {
  const error = validateImageFile(file, kind)
  if (error) throw new Error(error)
  const image = await loadImage(file)
  const out = OUTPUT[kind]
  // Não aumenta imagem pequena além do original (nem o pedaço recortado dela).
  const scale = crop
    ? Math.min(1, crop.sw / out.width)
    : Math.min(1, Math.max(image.naturalWidth / out.width, image.naturalHeight / out.height))
  const width = Math.round(out.width * scale) || out.width
  const height = Math.round(out.height * scale) || out.height
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Seu navegador não conseguiu processar a imagem.')
  // Fundo neutro pra PNG transparente não virar preto no JPEG.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  const area = crop ?? coverCrop(image.naturalWidth, image.naturalHeight, width, height)
  context.drawImage(image, area.sx, area.sy, area.sw, area.sh, 0, 0, width, height)
  return canvas.toDataURL('image/jpeg', out.quality)
}
