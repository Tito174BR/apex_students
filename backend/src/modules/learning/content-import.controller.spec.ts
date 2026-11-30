import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { ContentImportController } from './content-import.controller.js';
import type { ContentImportService } from './content-import.service.js';

const account = { id: 'u1', role: 'STUDENT' } as AuthAccount;
const id = '00000000-0000-4000-8000-0000000000aa';

describe('POST users/me/content-imports/:id/suggestion (BR-IMPORT-006)', () => {
  it('sem consentimento explícito (true) não chega ao serviço', () => {
    const suggest = vi.fn();
    const controller = new ContentImportController({
      suggest,
    } as unknown as ContentImportService);
    for (const body of [
      {},
      undefined,
      { consent: 'true' },
      { consent: 1 },
      { consent: false },
    ]) {
      expect(() =>
        controller.suggest(account, id, body as { consent?: unknown }),
      ).toThrow(BadRequestException);
    }
    expect(suggest).not.toHaveBeenCalled();
  });

  it('com consentimento chama o serviço; o teto por conta vira 409', async () => {
    const suggest = vi.fn().mockResolvedValue({ id });
    const controller = new ContentImportController({
      suggest,
    } as unknown as ContentImportService);
    await controller.suggest(account, id, { consent: true });
    expect(suggest).toHaveBeenCalledWith(account, id);

    const { ImportRuleError } =
      await import('../../core/content/content-import.js');
    suggest.mockRejectedValue(
      new ImportRuleError('IMPORT_SUGGESTION_LIMIT', 'teto'),
    );
    await expect(
      controller.suggest(account, id, { consent: true }),
    ).rejects.toMatchObject({ status: 409 });
  });
});
