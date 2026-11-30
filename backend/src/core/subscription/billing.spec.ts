import { describe, expect, it } from 'vitest';
import {
  BillingRuleError,
  brazilDate,
  entitledPlan,
  fromProviderPlan,
  isOpenSubscription,
  normalizeCheckoutRequest,
  resolveSubscriptionStart,
  toProviderPlan,
} from './billing.js';

const TODAY = '2026-10-19';

describe('billing rules', () => {
  it('libera o plano só com período pago vigente e escolhe o maior', () => {
    expect(entitledPlan([], TODAY)).toBe('free');
    expect(
      entitledPlan(
        [{ plan: 'pro', status: 'AWAITING_PAYMENT', paidUntil: null }],
        TODAY,
      ),
    ).toBe('free');
    expect(
      entitledPlan(
        [
          { plan: 'pro', status: 'ACTIVE', paidUntil: '2026-11-19' },
          { plan: 'apex', status: 'ACTIVE', paidUntil: '2026-11-02' },
        ],
        TODAY,
      ),
    ).toBe('apex');
  });

  it('período pago que termina hoje já não dá acesso; cancelada mantém até o fim do pago', () => {
    expect(
      entitledPlan(
        [{ plan: 'pro', status: 'PAST_DUE', paidUntil: TODAY }],
        TODAY,
      ),
    ).toBe('free');
    expect(
      entitledPlan(
        [{ plan: 'pro', status: 'CANCELED', paidUntil: '2026-10-30' }],
        TODAY,
      ),
    ).toBe('pro');
  });

  it('usa a data civil de São Paulo', () => {
    // 02:30 UTC ainda é o dia anterior em São Paulo (UTC-3).
    expect(brazilDate(new Date('2026-10-20T02:30:00Z'))).toBe('2026-10-19');
  });

  it('converte os planos para o contrato da Aurora Payments', () => {
    expect(toProviderPlan('pro')).toBe('PRO');
    expect(toProviderPlan('apex')).toBe('APEX');
    expect(fromProviderPlan('APEX')).toBe('apex');
    expect(fromProviderPlan('FREE')).toBeNull();
  });

  it('só canceladas e falhas encerram a assinatura', () => {
    expect(isOpenSubscription('AWAITING_PAYMENT')).toBe(true);
    expect(isOpenSubscription('PAST_DUE')).toBe(true);
    expect(isOpenSubscription('CANCELED')).toBe(false);
    expect(isOpenSubscription('FAILED')).toBe(false);
  });

  describe('pedido de assinatura', () => {
    it('PIX exige plano pago e documento; normaliza o CPF', () => {
      expect(
        normalizeCheckoutRequest({
          plan: 'pro',
          method: 'PIX',
          cpfCnpj: '123.456.789-09',
        }),
      ).toEqual({
        plan: 'pro',
        method: 'PIX',
        cpfCnpj: '12345678909',
        card: null,
        encryptedCard: null,
      });
    });

    it('recusa plano gratuito, meio desconhecido e documento inválido', () => {
      expect(() =>
        normalizeCheckoutRequest({
          plan: 'free',
          method: 'PIX',
          cpfCnpj: '12345678909',
        }),
      ).toThrow(BillingRuleError);
      expect(() =>
        normalizeCheckoutRequest({
          plan: 'pro',
          method: 'DEBIT_CARD',
          cpfCnpj: '12345678909',
        }),
      ).toThrow('Escolha PIX ou cartão de crédito.');
      expect(() =>
        normalizeCheckoutRequest({
          plan: 'pro',
          method: 'PIX',
          cpfCnpj: '123',
        }),
      ).toThrow('Informe um CPF ou CNPJ válido.');
    });

    it('cartão exige faturamento completo e o cartão cifrado, nunca o número aberto', () => {
      const billing = {
        plan: 'apex',
        method: 'CREDIT_CARD',
        cpfCnpj: '12345678909',
        holderName: 'ALUNO TESTE',
        mobilePhone: '11987654321',
        postalCode: '01310100',
        address: 'Av. Paulista',
        addressNumber: '1000',
        province: 'Bela Vista',
      };
      const envelope = {
        kid: 'a1b2c3d4e5f60718',
        key: 'QUJD',
        iv: 'AAAAAAAAAAAAAAAA',
        data: 'REVGR0g=',
      };
      expect(() => normalizeCheckoutRequest(billing)).toThrow(
        'número, nome, validade e CVV',
      );
      expect(() =>
        normalizeCheckoutRequest({
          ...billing,
          encryptedCard: { ...envelope, data: '4111 1111 1111 1111' },
        }),
      ).toThrow('número, nome, validade e CVV');
      expect(
        normalizeCheckoutRequest({
          ...billing,
          encryptedCard: { ...envelope, number: '4111111111111111' },
        }).encryptedCard,
      ).toEqual(envelope);
    });

    it('cartão exige celular, CEP, endereço, número e bairro', () => {
      expect(() =>
        normalizeCheckoutRequest({
          plan: 'apex',
          method: 'CREDIT_CARD',
          cpfCnpj: '12345678909',
        }),
      ).toThrow('Para pagar com cartão');
      expect(
        normalizeCheckoutRequest({
          plan: 'apex',
          method: 'CREDIT_CARD',
          cpfCnpj: '12345678909',
          holderName: ' ALUNO TESTE ',
          mobilePhone: '(11) 98765-4321',
          postalCode: '01310-100',
          address: 'Av. Paulista',
          addressNumber: '1000',
          province: 'Bela Vista',
          encryptedCard: {
            kid: 'a1b2c3d4e5f60718',
            key: 'QUJD',
            iv: 'AAAAAAAAAAAAAAAA',
            data: 'REVGR0g=',
          },
        }).card,
      ).toEqual({
        name: 'ALUNO TESTE',
        mobilePhone: '11987654321',
        postalCode: '01310100',
        address: 'Av. Paulista',
        addressNumber: '1000',
        province: 'Bela Vista',
      });
    });

    it('ignora qualquer preço enviado pelo cliente', () => {
      const request = normalizeCheckoutRequest({
        plan: 'pro',
        method: 'PIX',
        cpfCnpj: '12345678909',
        priceCents: 1,
      });
      expect(request).not.toHaveProperty('priceCents');
    });
  });

  describe('uma assinatura aberta por conta', () => {
    it('sem assinatura aberta cria; o mesmo pedido pendente é retomado', () => {
      expect(
        resolveSubscriptionStart(null, { plan: 'pro', method: 'PIX' }),
      ).toBe('create');
      expect(
        resolveSubscriptionStart(
          { plan: 'pro', method: 'PIX', status: 'AWAITING_PAYMENT' },
          { plan: 'pro', method: 'PIX' },
        ),
      ).toBe('resume');
    });

    it('trocar de plano ou meio, ou assinar de novo com uma ativa, exige cancelar', () => {
      expect(() =>
        resolveSubscriptionStart(
          { plan: 'pro', method: 'PIX', status: 'AWAITING_PAYMENT' },
          { plan: 'apex', method: 'PIX' },
        ),
      ).toThrow('aguardando pagamento');
      expect(() =>
        resolveSubscriptionStart(
          { plan: 'pro', method: 'PIX', status: 'ACTIVE' },
          { plan: 'pro', method: 'PIX' },
        ),
      ).toThrow('Cancele-a antes');
    });

    it('cartão cobra na hora: tentativa em aberto não é retomada, exige cancelar', () => {
      expect(() =>
        resolveSubscriptionStart(
          { plan: 'pro', method: 'CREDIT_CARD', status: 'AWAITING_PAYMENT' },
          { plan: 'pro', method: 'CREDIT_CARD' },
        ),
      ).toThrow('aguardando pagamento');
    });
  });
});
