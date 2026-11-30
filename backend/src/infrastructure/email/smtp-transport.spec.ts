import { describe, expect, it, vi } from 'vitest';
import { attachInlineLogo } from './smtp-transport.js';

describe('attachInlineLogo', () => {
  it('anexa o logo inline quando o HTML usa cid:apex-logo', () => {
    const done = vi.fn();
    const mail = { data: { html: '<img src="cid:apex-logo">' } as never };
    attachInlineLogo(mail, done);
    expect(done).toHaveBeenCalledOnce();
    expect(mail.data).toMatchObject({
      attachments: [
        {
          cid: 'apex-logo',
          contentType: 'image/png',
          content: expect.any(Buffer),
        },
      ],
    });
  });

  it('não mexe em e-mail sem o logo e preserva anexos existentes', () => {
    const plain = { data: { html: '<p>oi</p>' } as never };
    attachInlineLogo(plain, vi.fn());
    expect(plain.data).not.toHaveProperty('attachments');

    const withFile = {
      data: {
        html: 'cid:apex-logo',
        attachments: [{ filename: 'a.txt' }],
      } as never,
    };
    attachInlineLogo(withFile, vi.fn());
    expect(
      (withFile.data as { attachments: unknown[] }).attachments,
    ).toHaveLength(2);
  });
});
