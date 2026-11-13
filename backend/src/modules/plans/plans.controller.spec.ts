import { PlansController } from './plans.controller.js';

describe('PlansController', () => {
  it('lists plans from the persisted catalog', async () => {
    const plans = {
      available: true,
      list: vi.fn().mockResolvedValue([{ code: 'FREE', name: 'Gratuito' }]),
    };
    const auth = { available: true };
    const usage = { available: true };
    const controller = new PlansController(
      plans as never,
      auth as never,
      usage as never,
    );

    await expect(controller.list()).resolves.toEqual({
      items: [{ code: 'FREE', name: 'Gratuito' }],
    });
    expect(plans.list).toHaveBeenCalledOnce();
  });

  it('returns the authenticated user plan from the session cookie', async () => {
    const plans = {
      available: true,
      findForUser: vi.fn().mockResolvedValue({ code: 'PRO' }),
    };
    const auth = {
      available: true,
      findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
    };
    const usage = { available: true };
    const controller = new PlansController(
      plans as never,
      auth as never,
      usage as never,
    );

    await expect(
      controller.current({
        headers: { cookie: 'apex_session=session-token' },
      } as never),
    ).resolves.toEqual({ code: 'PRO' });
    expect(auth.findByToken).toHaveBeenCalledWith('session-token');
    expect(plans.findForUser).toHaveBeenCalledWith('student-1');
  });
});
