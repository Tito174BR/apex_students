import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../core/social/image-moderation.js';
import { loadModerationConfig } from './moderation-config.js';

describe('loadModerationConfig', () => {
  it('fora de produção o filtro é opt-in', () => {
    expect(loadModerationConfig({}).mode).toBe('off');
    expect(loadModerationConfig({ IMAGE_MODERATION: 'local' }).mode).toBe(
      'local',
    );
    expect(loadModerationConfig({ IMAGE_MODERATION: 'off' }).mode).toBe('off');
  });

  it('em produção é sempre ligado, mesmo se alguém tentar desligar', () => {
    expect(
      loadModerationConfig({ APP_ENV: 'production', IMAGE_MODERATION: 'off' })
        .mode,
    ).toBe('local');
  });

  it('usa limiares padrão e aceita ajustes válidos', () => {
    expect(loadModerationConfig({}).thresholds).toEqual(DEFAULT_THRESHOLDS);
    const tuned = loadModerationConfig({
      MODERATION_REJECT_SEXUAL: '0.5',
      MODERATION_STRIKE_SEXUAL: 'abc',
      MODERATION_STRIKE_VIOLENCE: '2',
    });
    expect(tuned.thresholds.rejectSexual).toBe(0.5);
    expect(tuned.thresholds.strikeSexual).toBe(DEFAULT_THRESHOLDS.strikeSexual);
    expect(tuned.thresholds.strikeViolence).toBe(
      DEFAULT_THRESHOLDS.strikeViolence,
    );
  });
});
