import { describe, expect, it, vi } from 'vitest';
import { ExtractionRejected } from '../../infrastructure/ai/apex-rag.client.js';
import { TutorAttachmentService } from './tutor-attachment.service.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';

const account = { id: 'u1', plan: 'free', role: 'STUDENT' } as AuthAccount;
const usage = () => ({
  reserve: vi.fn().mockResolvedValue({ id: 1, before: {} }),
  record: vi.fn().mockResolvedValue({}),
  release: vi.fn().mockResolvedValue(undefined),
});
const noVision = { chat: vi.fn() };
const make = (extractor: unknown) =>
  new TutorAttachmentService(
    extractor as never,
    noVision as never,
    usage() as never,
  );

const upload = (originalname: string, text: string) => {
  const buffer = Buffer.from(text, 'utf8');
  return { originalname, size: buffer.length, buffer };
};

describe('TutorAttachmentService (BR-AI-015)', () => {
  it('lê TXT/MD aqui, sem chamar o apex-rag', async () => {
    const extractOutline = vi.fn();
    const service = make({ extractOutline });
    await expect(
      service.read(account, upload('notas.md', '# Mitose\nDivisão celular')),
    ).resolves.toEqual({
      name: 'notas.md',
      text: '# Mitose\nDivisão celular',
      truncated: false,
    });
    expect(extractOutline).not.toHaveBeenCalled();
  });

  it('PDF passa pelo /extract e perde número de página e cabeçalho repetido', async () => {
    const lines = [
      { text: 'Apostila', level: null },
      { text: 'Mitose', level: 1 },
      { text: '1', level: null },
      { text: 'Apostila', level: null },
      { text: 'Fases da mitose', level: null },
      { text: 'Apostila', level: null },
    ];
    const service = make({
      extractOutline: vi.fn().mockResolvedValue(lines),
    });
    const result = await service.read(account, upload('aula.pdf', '%PDF'));
    expect(result.text).toBe('Mitose\nFases da mitose');
  });

  it('recusa tipo não aceito, arquivo sem texto e leitura recusada pelo RAG', async () => {
    const service = make({
      extractOutline: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockRejectedValueOnce(new ExtractionRejected('PDF protegido.')),
    });
    await expect(
      service.read(account, upload('foto.png', 'x')),
    ).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      service.read(account, upload('scan.pdf', 'x')),
    ).rejects.toMatchObject({
      status: 422,
    });
    await expect(
      service.read(account, upload('trava.pdf', 'x')),
    ).rejects.toMatchObject({
      status: 422,
      message: 'PDF protegido.',
    });
    await expect(service.read(account, undefined)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('sem apex-rag ou com ele fora, PDF dá 503 e TXT continua', async () => {
    const offline = make(null);
    await expect(
      offline.read(account, upload('a.pdf', 'x')),
    ).rejects.toMatchObject({
      status: 503,
    });
    await expect(
      offline.read(account, upload('a.txt', 'ok')),
    ).resolves.toMatchObject({
      text: 'ok',
    });
    const down = make({
      extractOutline: vi.fn().mockRejectedValue(new Error('timeout')),
    });
    await expect(
      down.read(account, upload('a.docx', 'x')),
    ).rejects.toMatchObject({
      status: 503,
    });
  });

  it('foto vai uma vez ao modelo com visão, com cota, e o texto vira anexo', async () => {
    const counters = usage();
    const chat = vi.fn().mockResolvedValue({
      model: 'qwen/qwen3.8-27b',
      content: 'x² + 1 = 0',
      finishReason: 'stop',
      usage: { promptTokens: 2100, completionTokens: 9, totalTokens: 2109 },
    });
    const service = new TutorAttachmentService(
      null,
      { chat } as never,
      counters as never,
    );
    // Bytes de PNG com nome .txt: o tipo vem do conteúdo, não do nome.
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0,
    ]);
    const result = await service.read(account, {
      originalname: 'caderno.txt',
      size: png.length,
      buffer: png,
    });
    expect(result.text).toBe('x² + 1 = 0');
    expect(counters.reserve).toHaveBeenCalledWith(account, 'tutor.attachment');
    expect(counters.record).toHaveBeenCalledWith(
      account,
      expect.anything(),
      expect.objectContaining({ operation: 'tutor.attachment' }),
    );
    const request = chat.mock.calls[0]![0] as {
      models: string[];
      messages: { images?: string[] }[];
    };
    expect(request.models).toEqual(['qwen/qwen3.8-27b']);
    expect(request.messages[1]!.images![0]).toMatch(/^data:image\/png;base64,/);
  });

  it('modelo fora devolve a cota e responde 503; foto grande dá 413 sem chamar a IA', async () => {
    const counters = usage();
    const chat = vi.fn().mockRejectedValue(new Error('down'));
    const service = new TutorAttachmentService(
      null,
      { chat } as never,
      counters as never,
    );
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]);
    await expect(
      service.read(account, { originalname: 'a.jpg', size: 5, buffer: jpeg }),
    ).rejects.toMatchObject({ status: 503 });
    expect(counters.release).toHaveBeenCalledTimes(1);
    await expect(
      service.read(account, {
        originalname: 'a.jpg',
        size: 4 * 1024 * 1024,
        buffer: jpeg,
      }),
    ).rejects.toMatchObject({ status: 413 });
    expect(chat).toHaveBeenCalledTimes(1);
  });
});
