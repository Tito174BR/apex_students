import { readFileSync } from 'node:fs';
import { loadAuthConfig } from './auth-config.js';

describe('loadAuthConfig', () => {
  // REG-AUTH-006: o cadastro envia a versão do frontend; se divergir, falha com "terms version is outdated".
  it('usa por padrão a mesma versão dos termos que o frontend envia', () => {
    const legal = readFileSync(
      new URL('../../../../frontend/src/lib/legal.ts', import.meta.url),
      'utf8',
    );
    const frontend = /TERMS_VERSION = '([^']+)'/.exec(legal)?.[1];
    expect(loadAuthConfig({}).termsVersion).toBe(frontend);
  });

  it('reads explicit settings', () => {
    expect(
      loadAuthConfig({
        HCAPTCHA_SECRET_KEY: '0x0000000000000000000000000000000000000000',
        GOOGLE_CLIENT_ID: 'abc123.apps.googleusercontent.com',
      }),
    ).toMatchObject({
      hcaptchaSecretKey: '0x0000000000000000000000000000000000000000',
      googleClientId: 'abc123.apps.googleusercontent.com',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlDays: 30,
      requireEmailVerification: false,
    });
  });

  it('dispensa o MFA só com APP_ENV=dev ou development', () => {
    const skip = (APP_ENV?: string) => loadAuthConfig({ APP_ENV }).skipMfa;
    expect([skip('dev'), skip('development')]).toEqual([true, true]);
    expect([skip('staging'), skip('production'), skip()]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('dispensa o captcha local só com APP_ENV=dev ou development', () => {
    const skip = (APP_ENV?: string) =>
      loadAuthConfig({ APP_ENV }).skipCaptchaOnLocalhost;
    expect([skip('dev'), skip('development')]).toEqual([true, true]);
    expect([skip('staging'), skip('production'), skip()]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('leaves settings undefined instead of inventing placeholders', () => {
    const config = loadAuthConfig({});
    expect(config.hcaptchaSecretKey).toBeUndefined();
    expect(config.googleClientId).toBeUndefined();
  });

  it('trims whitespace and ignores blank values', () => {
    expect(
      loadAuthConfig({ HCAPTCHA_SECRET_KEY: '  ', GOOGLE_CLIENT_ID: ' abc ' }),
    ).toMatchObject({
      hcaptchaSecretKey: undefined,
      googleClientId: 'abc',
    });
  });
});
