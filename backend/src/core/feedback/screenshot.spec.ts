import { describe, expect, it } from 'vitest';
import {
  SCREENSHOT_MAX_BYTES,
  detectScreenshot,
  screenshotKey,
} from './screenshot.js';

const png = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0,
]);
const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const webp = Uint8Array.from([
  ...Buffer.from('RIFF'),
  0,
  0,
  0,
  0,
  ...Buffer.from('WEBPVP8 '),
]);

describe('captura de tela do reporte', () => {
  it('reconhece PNG, JPEG e WEBP pelo conteúdo', () => {
    expect(detectScreenshot(png)).toEqual({
      contentType: 'image/png',
      extension: 'png',
    });
    expect(detectScreenshot(jpg)).toEqual({
      contentType: 'image/jpeg',
      extension: 'jpg',
    });
    expect(detectScreenshot(webp)).toEqual({
      contentType: 'image/webp',
      extension: 'webp',
    });
  });

  it('recusa o que não é imagem permitida, mesmo que o navegador diga que é', () => {
    expect(
      detectScreenshot(Buffer.from('<svg onload="x()"></svg>')),
    ).toBeNull();
    expect(
      detectScreenshot(Buffer.from('<html><script>x()</script>')),
    ).toBeNull();
    expect(detectScreenshot(Buffer.from('GIF89a......'))).toBeNull();
    expect(detectScreenshot(Buffer.from('MZ\x90\x00\x03'))).toBeNull();
    expect(detectScreenshot(new Uint8Array())).toBeNull();
    // RIFF que não é WEBP (por exemplo WAV).
    expect(
      detectScreenshot(
        Uint8Array.from([
          ...Buffer.from('RIFF'),
          0,
          0,
          0,
          0,
          ...Buffer.from('WAVEfmt '),
        ]),
      ),
    ).toBeNull();
  });

  it('a chave é por conta e nunca usa nome vindo do cliente; o teto é de 2 MB', () => {
    expect(
      screenshotKey('u1', 'f1', {
        contentType: 'image/jpeg',
        extension: 'jpg',
      }),
    ).toBe('feedback/u1/f1.jpg');
    expect(SCREENSHOT_MAX_BYTES).toBe(2_097_152);
  });
});
