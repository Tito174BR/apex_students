// Checagem prévia de imagem no navegador (BR-SOCIAL-011): evita mandar ao servidor
// uma imagem que ele recusaria. É só conforto: quem decide é o servidor, que repete a
// checagem com outros modelos; este filtro pode ser contornado e por isso não pune.
// Carrega sob demanda (~4 MB) para não pesar na abertura do app.

export interface NsfwPrediction {
  className: string
  probability: number
}

export type ScreenResult = { allowed: true } | { allowed: false; reason: 'SEXUAL' }

/** Soma de pornografia e hentai a partir da qual a imagem é recusada. */
export const PORN_LIMIT = 0.6
/** Soma de tudo o que é sexual explícito (inclui "sexy") a partir da qual é recusada. */
export const EXPLICIT_LIMIT = 0.85

export function decideScreen(predictions: readonly NsfwPrediction[]): ScreenResult {
  const score = (...names: string[]) =>
    predictions
      .filter((p) => names.includes(p.className))
      .reduce((sum, p) => sum + p.probability, 0)
  const porn = score('Porn', 'Hentai')
  const explicit = porn + score('Sexy')
  return porn >= PORN_LIMIT || explicit >= EXPLICIT_LIMIT
    ? { allowed: false, reason: 'SEXUAL' }
    : { allowed: true }
}

export const SCREEN_MESSAGE =
  'Esta imagem não pode ser usada: conteúdo sexual ou nudez não é permitido no Apex Student.'

type NsfwModel = { classify(img: HTMLImageElement): Promise<NsfwPrediction[]> }
let modelPromise: Promise<NsfwModel> | null = null

function loadModel(): Promise<NsfwModel> {
  if (!modelPromise) {
    modelPromise = (async () => {
      await import('@tensorflow/tfjs')
      const { load } = await import('nsfwjs/core')
      const { MobileNetV2Model } = await import('nsfwjs/models/mobilenet_v2')
      return (await load('MobileNetV2', { modelDefinitions: [MobileNetV2Model] })) as NsfwModel
    })().catch((error: unknown) => {
      modelPromise = null
      throw error
    })
  }
  return modelPromise
}

function toImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('imagem ilegível'))
    image.src = dataUrl
  })
}

/**
 * Se o modelo não carregar (sem rede, sem WebGL…), libera: o servidor ainda confere.
 */
export async function screenImage(dataUrl: string): Promise<ScreenResult> {
  try {
    const [model, image] = await Promise.all([loadModel(), toImage(dataUrl)])
    return decideScreen(await model.classify(image))
  } catch {
    return { allowed: true }
  }
}
