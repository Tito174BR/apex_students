import { Logger } from '@nestjs/common';
import type { ImageModerator } from '../../core/ports/image-moderator.js';
import type {
  DecodedImage,
  ModerationScores,
} from '../../core/social/image-moderation.js';

const NSFW_MODEL = 'AdamCodd/vit-base-nsfw-detector';
const CLIP_MODEL = 'Xenova/clip-vit-base-patch32';

/** Rótulos do CLIP: a nota de violência é a soma dos rótulos inseguros. */
const UNSAFE_LABELS = [
  'a graphic photo of gore, blood and severe injuries',
  'a photo of a violent scene with weapons',
];
const SAFE_LABELS = [
  'a normal photo of a person smiling',
  'a photo of a landscape, a place or an object',
  'a cartoon, an illustration or a logo',
  'a photo of a student studying',
];

type Classifier = (
  input: unknown,
  ...args: unknown[]
) => Promise<{ label: string; score: number }[]>;

/**
 * Modelos locais (transformers.js + ONNX quantizado): ViT para nudez e CLIP
 * zero-shot para violência gráfica. Carrega sob demanda e fica em memória
 * (~600 MB); o primeiro uso baixa os modelos para `cacheDir`.
 */
export class LocalImageModerator implements ImageModerator {
  private readonly logger = new Logger(LocalImageModerator.name);
  private models: Promise<{ nsfw: Classifier; clip: Classifier }> | null = null;

  constructor(private readonly cacheDir: string) {}

  /** Carrega os modelos em segundo plano para o primeiro envio não esperar o download. */
  warmUp(): void {
    this.load().catch((error: unknown) => {
      this.logger.error(
        `modelos de moderação indisponíveis: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
    });
  }

  async classify(image: DecodedImage): Promise<ModerationScores> {
    const { nsfw, clip } = await this.load();
    const { RawImage } = await import('@huggingface/transformers');
    const raw = await RawImage.fromBlob(
      new Blob([image.bytes as BlobPart], { type: image.mime }),
    );

    const nsfwResult = await nsfw(raw, { top_k: 2 });
    const sexual =
      nsfwResult.find((r) => r.label.toLowerCase() === 'nsfw')?.score ?? 0;

    const clipResult = await clip(raw, [...UNSAFE_LABELS, ...SAFE_LABELS]);
    const violence = clipResult
      .filter((r) => UNSAFE_LABELS.includes(r.label))
      .reduce((sum, r) => sum + r.score, 0);
    return { sexual, violence: Math.min(1, violence) };
  }

  private load(): Promise<{ nsfw: Classifier; clip: Classifier }> {
    if (!this.models) {
      this.models = this.init().catch((error: unknown) => {
        this.models = null; // tenta de novo no próximo envio
        throw error;
      });
    }
    return this.models;
  }

  private async init(): Promise<{ nsfw: Classifier; clip: Classifier }> {
    const { pipeline, env } = await import('@huggingface/transformers');
    env.cacheDir = this.cacheDir;
    this.logger.log('carregando modelos de moderação de imagem…');
    const nsfw = (await pipeline('image-classification', NSFW_MODEL, {
      dtype: 'q8',
    })) as unknown as Classifier;
    const clip = (await pipeline('zero-shot-image-classification', CLIP_MODEL, {
      dtype: 'q8',
    })) as unknown as Classifier;
    this.logger.log('modelos de moderação de imagem prontos');
    return { nsfw, clip };
  }
}
