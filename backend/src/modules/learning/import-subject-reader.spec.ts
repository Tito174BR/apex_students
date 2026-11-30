import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { ImportSubjectReader } from './import-subject-reader.js';

const account = { id: 'u1', role: 'STUDENT' } as AuthAccount;
const lines = [{ text: 'Semana 1: Kubernetes e Lei 8.112', level: null }];

function setup(
  options: { allowed?: boolean; chat?: () => Promise<unknown> } = {},
) {
  const usage = {
    status: vi.fn(async () => ({ allowed: options.allowed ?? true })),
    reserve: vi.fn(async () => ({ id: 'r1' })),
    record: vi.fn(async () => ({})),
    release: vi.fn(async () => undefined),
  };
  const chat = vi.fn(
    options.chat ??
      (async () => ({
        content:
          '{"assuntos":["Kubernetes: arquitetura","Lei 8.112/1990: regime disciplinar"]}',
        model: 'm',
        usage: { promptTokens: 10, completionTokens: 5 },
      })),
  );
  const reader = new ImportSubjectReader({ chat } as never, usage as never);
  return { reader, usage, chat };
}

describe('ImportSubjectReader (BR-IMPORT-009)', () => {
  it('reserva cota, pergunta à IA e devolve os assuntos validados', async () => {
    const { reader, usage, chat } = setup();
    await expect(reader.read(account, lines)).resolves.toEqual({
      subjects: [
        'Kubernetes: arquitetura',
        'Lei 8.112/1990: regime disciplinar',
      ],
      notice: null,
    });
    expect(usage.reserve).toHaveBeenCalledWith(account, 'learning.plan');
    expect(usage.record).toHaveBeenCalled();
    expect(chat).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0, reasoning: 'low' }),
    );
  });

  it('sem cota não chama a IA', async () => {
    const { reader, chat } = setup({ allowed: false });
    await expect(reader.read(account, lines)).resolves.toEqual({
      subjects: [],
      notice: 'AI_QUOTA',
    });
    expect(chat).not.toHaveBeenCalled();
  });

  it('falha da IA devolve a cota e segue sem assuntos', async () => {
    const { reader, usage } = setup({
      chat: () => Promise.reject(new Error('offline')),
    });
    await expect(reader.read(account, lines)).resolves.toEqual({
      subjects: [],
      notice: 'AI_UNAVAILABLE',
    });
    expect(usage.release).toHaveBeenCalled();
  });

  it('arquivo sem texto não gasta nada', async () => {
    const { reader, usage } = setup();
    await expect(reader.read(account, [])).resolves.toEqual({
      subjects: [],
      notice: null,
    });
    expect(usage.reserve).not.toHaveBeenCalled();
  });
});
