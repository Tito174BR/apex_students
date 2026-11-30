import {
  DEFAULT_THRESHOLDS,
  type ModerationThresholds,
} from '../../core/social/image-moderation.js';

export interface ModerationConfig {
  /** `off` desliga o filtro (desenvolvimento); `local` roda os modelos no servidor. */
  mode: 'off' | 'local';
  cacheDir: string;
  thresholds: ModerationThresholds;
}

export function loadModerationConfig(
  env: NodeJS.ProcessEnv = process.env,
): ModerationConfig {
  // Em produção o filtro é sempre ligado; fora dela é opt-in porque o primeiro
  // uso baixa ~250 MB de modelos.
  const mode =
    env.APP_ENV === 'production' || env.IMAGE_MODERATION === 'local'
      ? 'local'
      : 'off';
  const number = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 && parsed <= 1
      ? parsed
      : fallback;
  };
  return {
    mode,
    cacheDir: env.MODEL_CACHE_DIR?.trim() || '.cache/models',
    thresholds: {
      rejectSexual: number(
        env.MODERATION_REJECT_SEXUAL,
        DEFAULT_THRESHOLDS.rejectSexual,
      ),
      strikeSexual: number(
        env.MODERATION_STRIKE_SEXUAL,
        DEFAULT_THRESHOLDS.strikeSexual,
      ),
      rejectViolence: number(
        env.MODERATION_REJECT_VIOLENCE,
        DEFAULT_THRESHOLDS.rejectViolence,
      ),
      strikeViolence: number(
        env.MODERATION_STRIKE_VIOLENCE,
        DEFAULT_THRESHOLDS.strikeViolence,
      ),
    },
  };
}
