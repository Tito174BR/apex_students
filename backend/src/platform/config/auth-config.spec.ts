import { loadAuthConfig } from './auth-config.js';

describe('loadAuthConfig', () => {
  it('reads explicit settings', () => {
    expect(
      loadAuthConfig({
        HCAPTCHA_SECRET_KEY: '0x0000000000000000000000000000000000000000',
        GOOGLE_CLIENT_ID: 'abc123.apps.googleusercontent.com',
      }),
    ).toEqual({
      hcaptchaSecretKey: '0x0000000000000000000000000000000000000000',
      googleClientId: 'abc123.apps.googleusercontent.com',
    });
  });

  it('leaves settings undefined instead of inventing placeholders', () => {
    const config = loadAuthConfig({});
    expect(config.hcaptchaSecretKey).toBeUndefined();
    expect(config.googleClientId).toBeUndefined();
  });

  it('trims whitespace and ignores blank values', () => {
    expect(
      loadAuthConfig({ HCAPTCHA_SECRET_KEY: '  ', GOOGLE_CLIENT_ID: ' abc ' }),
    ).toEqual({
      hcaptchaSecretKey: undefined,
      googleClientId: 'abc',
    });
  });
});
