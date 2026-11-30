import type {
  DecodedImage,
  ModerationScores,
} from '../social/image-moderation.js';

export interface ImageModerator {
  /** Notas de 0 a 1 por categoria. Lança se o modelo não estiver disponível. */
  classify(image: DecodedImage): Promise<ModerationScores>;
}

export const IMAGE_MODERATOR = Symbol('IMAGE_MODERATOR');
