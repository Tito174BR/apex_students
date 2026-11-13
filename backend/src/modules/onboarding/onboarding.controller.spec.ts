import { describe, expect, it, vi } from 'vitest';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { OnboardingController } from './onboarding.controller.js';
import { OnboardingCatalogRepository } from './onboarding.catalog.repository.js';

describe('OnboardingController catalog moderation', () => {
  const catalog = {
    available: true,
    listAdminOptions: vi.fn().mockResolvedValue([]),
    reviewOption: vi.fn().mockResolvedValue({
      kind: 'COURSE',
      code: 'direito',
      approvalStatus: 'APPROVED',
      version: 2,
    }),
  } as unknown as OnboardingCatalogRepository;
  const auth = {
    available: true,
    findByToken: vi.fn().mockResolvedValue({
      user: { id: 'reviewer-1', role: 'REVIEWER' },
    }),
  } as unknown as AuthContextRepository;
  const controller = new OnboardingController(catalog, auth);
  const request = { headers: { cookie: 'apex_session=token' } } as never;

  it('lists catalog options for reviewers', async () => {
    await controller.adminOptions('DRAFT', request);
    expect(catalog.listAdminOptions).toHaveBeenCalledWith('DRAFT');
  });

  it('reviews an option and advances its version', async () => {
    await expect(
      controller.reviewOption(
        'COURSE',
        'direito',
        { approvalStatus: 'APPROVED' },
        request,
      ),
    ).resolves.toMatchObject({ approvalStatus: 'APPROVED', version: 2 });
    expect(catalog.reviewOption).toHaveBeenCalledWith(
      'COURSE',
      'direito',
      'APPROVED',
    );
  });
});
