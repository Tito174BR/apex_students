import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket, { type RawData } from 'ws';
import type {
  AuthAccount,
  AuthRepository,
} from '../../core/ports/auth-repository.js';
import type { TokenService } from '../../core/ports/token-service.js';
import { RealtimeHub } from './realtime-hub.js';

const account: AuthAccount = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'student@example.com',
  passwordHash: null,
  role: 'STUDENT',
  plan: 'free',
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

const servers: Array<ReturnType<typeof createServer>> = [];
const hubs: RealtimeHub[] = [];

afterEach(async () => {
  for (const hub of hubs.splice(0)) hub.onApplicationShutdown();
  await Promise.all(
    servers
      .splice(0)
      .map(
        (server) =>
          new Promise<void>((resolve) => server.close(() => resolve())),
      ),
  );
});

describe('RealtimeHub', () => {
  it('authenticates a persisted session and publishes only to its user', async () => {
    const tokens = {
      verifyRealtimeTicket: vi.fn().mockReturnValue({
        sub: account.id,
        sid: '00000000-0000-4000-8000-000000000002',
        role: account.role,
      }),
    } as unknown as TokenService;
    const findByActiveSessionForUser = vi.fn().mockResolvedValue(account);
    const accounts = {
      findByActiveSessionForUser,
    } as unknown as AuthRepository;
    const { hub, url } = await startHub(tokens, accounts);
    const socket = new WebSocket(url, [
      'kairya.realtime.v1',
      'ticket.test-ticket',
    ]);
    const ready = await nextJson(socket);
    expect(ready.type).toBe('realtime.ready');

    hub.publishToUser(account.id, {
      type: 'progress.updated',
      occurredAt: '2026-10-17T12:00:00.000Z',
      data: { topicId: 'topic-1' },
    });
    await expect(nextJson(socket)).resolves.toMatchObject({
      type: 'progress.updated',
      data: { topicId: 'topic-1' },
    });
    expect(findByActiveSessionForUser).toHaveBeenCalledOnce();
    socket.close();
  });

  it('rejects an invalid or revoked session during upgrade', async () => {
    const tokens = {
      verifyRealtimeTicket: vi.fn().mockReturnValue({
        sub: account.id,
        sid: '00000000-0000-4000-8000-000000000002',
        role: account.role,
      }),
    } as unknown as TokenService;
    const accounts = {
      findByActiveSessionForUser: vi.fn().mockResolvedValue(null),
    } as unknown as AuthRepository;
    const { url } = await startHub(tokens, accounts);
    const socket = new WebSocket(url, ['kairya.realtime.v1', 'ticket.revoked']);
    await expect(
      new Promise<number>((resolve, reject) => {
        socket.once('unexpected-response', (_request, response) =>
          resolve(response.statusCode ?? 0),
        );
        socket.once('error', reject);
      }),
    ).resolves.toBe(401);
    socket.terminate();
  });

  it('closes a connection whose session was revoked after it opened', async () => {
    const tokens = {
      verifyRealtimeTicket: vi.fn().mockReturnValue({
        sub: account.id,
        sid: '00000000-0000-4000-8000-000000000002',
        role: account.role,
      }),
    } as unknown as TokenService;
    const findByActiveSessionForUser = vi
      .fn()
      .mockResolvedValueOnce(account)
      .mockResolvedValue(null);
    const accounts = {
      findByActiveSessionForUser,
    } as unknown as AuthRepository;
    const { hub, url } = await startHub(tokens, accounts, 50);
    const socket = new WebSocket(url, ['kairya.realtime.v1', 'ticket.t']);
    await nextJson(socket);
    const closed = new Promise<number>((resolve) =>
      socket.once('close', (code) => resolve(code)),
    );
    await expect(closed).resolves.toBe(4401);
    // depois de fechada, a conexão sai do índice e nada mais é entregue
    expect(() =>
      hub.publishToUser(account.id, {
        type: 'x',
        occurredAt: '2026-10-17T12:00:00.000Z',
        data: {},
      }),
    ).not.toThrow();
  });

  it('closes connections that send more than 1 KiB', async () => {
    const tokens = {
      verifyRealtimeTicket: vi.fn().mockReturnValue({
        sub: account.id,
        sid: '00000000-0000-4000-8000-000000000002',
        role: account.role,
      }),
    } as unknown as TokenService;
    const accounts = {
      findByActiveSessionForUser: vi.fn().mockResolvedValue(account),
    } as unknown as AuthRepository;
    const { url } = await startHub(tokens, accounts);
    const socket = new WebSocket(url, [
      'kairya.realtime.v1',
      'ticket.payload-limit',
    ]);
    await nextJson(socket);
    const closed = new Promise<number>((resolve) => {
      socket.once('close', (code) => resolve(code));
    });
    socket.send(Buffer.alloc(1_025, 'a'));
    await expect(closed).resolves.toBe(1009);
  });

  it('keeps at most five realtime connections per user', async () => {
    const tokens = {
      verifyRealtimeTicket: vi.fn().mockReturnValue({
        sub: account.id,
        sid: '00000000-0000-4000-8000-000000000002',
        role: account.role,
      }),
    } as unknown as TokenService;
    const accounts = {
      findByActiveSessionForUser: vi.fn().mockResolvedValue(account),
    } as unknown as AuthRepository;
    const { hub, url } = await startHub(tokens, accounts);
    const sockets: WebSocket[] = [];
    for (let index = 0; index < 5; index += 1) {
      const socket = new WebSocket(url, [
        'kairya.realtime.v1',
        `ticket.connection-${index}`,
      ]);
      sockets.push(socket);
      await nextJson(socket);
    }
    const oldestClosed = new Promise<number>((resolve) => {
      sockets[0]!.once('close', (code) => resolve(code));
    });
    const sixth = new WebSocket(url, [
      'kairya.realtime.v1',
      'ticket.connection-5',
    ]);
    sockets.push(sixth);
    await nextJson(sixth);

    await expect(oldestClosed).resolves.toBe(1008);
    // a conexão despejada sai também do índice por usuário (senão vaza memória)
    const byUser = (hub as unknown as { byUser: Map<string, Set<WebSocket>> })
      .byUser;
    expect(byUser.get(account.id)?.size).toBe(5);
    for (const socket of sockets.slice(1)) socket.close();
  });
});

async function startHub(
  tokens: TokenService,
  accounts: AuthRepository,
  heartbeatMs?: number,
) {
  const server = createServer();
  servers.push(server);
  const hub = new RealtimeHub(tokens, accounts, heartbeatMs);
  hubs.push(hub);
  hub.attach(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return { hub, url: `ws://127.0.0.1:${port}/api/v1/realtime` };
}

function nextJson(socket: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    socket.once('message', (data) =>
      resolve(JSON.parse(rawDataText(data)) as Record<string, unknown>),
    );
    socket.once('error', reject);
  });
}

function rawDataText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return data.toString('utf8');
}
