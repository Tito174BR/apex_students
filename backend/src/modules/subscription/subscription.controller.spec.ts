import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  BillingEventsController,
  CurrentPlanController,
  PublicPlansController,
} from './subscription.controller.js';
import { BillingService } from './billing.service.js';

const account: AuthAccount = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'student@example.com',
  passwordHash: null,
  role: 'STUDENT',
  plan: 'pro',
  status: 'ACTIVE',
  emailVerifiedAt: null,
  name: 'Student',
  birthDate: null,
  timezone: 'America/Sao_Paulo',
  username: 'student',
  discriminator: '0001',
  avatarUrl: null,
  coverUrl: null,
  termsVersion: null,
  termsAcceptedAt: null,
  beta: null,
  closedBeta: null,
  panelAreas: [],
};

describe('subscription controllers', () => {
  it('returns the canonical public catalog', async () => {
    const controller = new PublicPlansController(
      new BillingService(null, null),
    );
    const { items } = await controller.list();
    expect(items.map((plan) => [plan.id, plan.priceCents])).toEqual([
      ['free', 0],
      ['pro', null],
      ['apex', null],
    ]);
  });

  it('returns the authenticated account plan instead of client input', () => {
    expect(new CurrentPlanController().current(account).id).toBe('pro');
  });

  it('rejects an internal event without the shared webhook token', () => {
    const receiveGatewayEvent = vi.fn();
    const service = { receiveGatewayEvent } as unknown as BillingService;
    const controller = new BillingEventsController(service, 't'.repeat(40));
    expect(() => controller.event('wrong', {})).toThrow(
      'Evento de pagamento não autorizado.',
    );
    expect(receiveGatewayEvent).not.toHaveBeenCalled();
  });

  it('forwards an authenticated internal event to the billing use-case', () => {
    const receiveGatewayEvent = vi.fn(() => Promise.resolve({ applied: true }));
    const service = { receiveGatewayEvent } as unknown as BillingService;
    const token = 't'.repeat(40);
    const controller = new BillingEventsController(service, token);
    const body = { type: 'ENTITLEMENT_CHANGED' };
    expect(controller.event(token, body)).toBeInstanceOf(Promise);
    expect(receiveGatewayEvent).toHaveBeenCalledWith(body);
  });
});
