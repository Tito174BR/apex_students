import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { sessionAccess } from '../../core/identity/mfa.js';
import type { Duplex } from 'node:stream';
import { OnApplicationShutdown } from '@nestjs/common';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import type { AuthRepository } from '../../core/ports/auth-repository.js';
import type {
  RealtimeEvent,
  RealtimePublisher,
} from '../../core/ports/realtime-publisher.js';
import type { TokenService } from '../../core/ports/token-service.js';

interface ClientState {
  userId: string;
  sessionId: string;
  alive: boolean;
}

const MAX_CONNECTIONS_PER_USER = 5;

export class RealtimeHub implements RealtimePublisher, OnApplicationShutdown {
  private readonly server = new WebSocketServer({
    noServer: true,
    maxPayload: 1_024,
  });
  private readonly clients = new Map<WebSocket, ClientState>();
  /** Índice por usuário: publicar um evento não varre todas as conexões. */
  private readonly byUser = new Map<string, Set<WebSocket>>();
  private heartbeat: NodeJS.Timeout | null = null;
  private attached = false;
  private checking = false;

  constructor(
    private readonly tokens: TokenService | null,
    private readonly accounts: AuthRepository | null,
    private readonly heartbeatMs = 30_000,
  ) {
    this.server.on('connection', (socket) => {
      // `ws` reports protocol and payload violations through this event. Keep
      // them scoped to the offending connection instead of crashing Nest.
      socket.on('error', () => this.drop(socket));
      socket.on('pong', () => {
        const client = this.clients.get(socket);
        if (client) client.alive = true;
      });
      socket.on('message', (data) => this.onMessage(socket, data));
      socket.on('close', () => this.drop(socket));
      socket.send(
        JSON.stringify({
          type: 'realtime.ready',
          occurredAt: new Date().toISOString(),
          data: {},
        }),
      );
    });
  }

  attach(httpServer: HttpServer): void {
    if (this.attached) return;
    this.attached = true;
    httpServer.on('upgrade', (request, socket, head) => {
      void this.upgrade(request, socket, head);
    });
    this.heartbeat = setInterval(() => {
      this.pingClients();
      void this.dropEndedSessions();
    }, this.heartbeatMs);
    this.heartbeat.unref();
  }

  publishToUser(userId: string, event: RealtimeEvent): void {
    const message = JSON.stringify(event);
    for (const socket of this.byUser.get(userId) ?? []) {
      if (socket.readyState === WebSocket.OPEN) socket.send(message);
    }
  }

  onApplicationShutdown(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const socket of this.clients.keys()) socket.close(1001, 'shutdown');
    this.server.close();
  }

  private async upgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): Promise<void> {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (path !== '/api/v1/realtime') return;
    try {
      if (!this.tokens || !this.accounts) throw new Error('unavailable');
      const ticket = protocolTicket(request.headers['sec-websocket-protocol']);
      const claims = this.tokens.verifyRealtimeTicket(ticket);
      const account = await this.accounts.findByActiveSessionForUser(
        claims.sub,
        claims.sid,
      );
      if (
        !account ||
        account.role !== claims.role ||
        account.closedBetaLocked ||
        sessionAccess(account) === 'REAUTH'
      )
        throw new Error('invalid session');
      const sameUser = [...this.clients].filter(
        ([, state]) => state.userId === account.id,
      );
      while (sameUser.length >= MAX_CONNECTIONS_PER_USER) {
        const [oldest] = sameUser.shift()!;
        this.drop(oldest);
        oldest.close(1008, 'connection limit');
      }
      this.server.handleUpgrade(request, socket, head, (websocket) => {
        this.add(websocket, {
          userId: account.id,
          sessionId: claims.sid,
          alive: true,
        });
        this.server.emit('connection', websocket, request);
      });
    } catch {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
    }
  }

  private onMessage(socket: WebSocket, data: RawData): void {
    if (rawDataText(data) === 'ping') socket.send('pong');
  }

  private add(socket: WebSocket, state: ClientState): void {
    this.clients.set(socket, state);
    const sockets = this.byUser.get(state.userId) ?? new Set<WebSocket>();
    sockets.add(socket);
    this.byUser.set(state.userId, sockets);
  }

  private drop(socket: WebSocket): void {
    const state = this.clients.get(socket);
    if (!state) return;
    this.clients.delete(socket);
    const sockets = this.byUser.get(state.userId);
    sockets?.delete(socket);
    if (sockets?.size === 0) this.byUser.delete(state.userId);
  }

  /**
   * Logout, troca de senha, suspensão e exclusão revogam a sessão; sem esta conferência a
   * conexão já aberta seguiria recebendo eventos. Erro de banco não derruba ninguém.
   * shortcut: uma consulta por conexão a cada batimento; com milhares de conexões, trocar
   * por uma consulta em lote.
   */
  private async dropEndedSessions(): Promise<void> {
    if (!this.accounts || this.checking) return;
    this.checking = true;
    try {
      for (const [socket, state] of [...this.clients]) {
        const account = await this.accounts
          .findByActiveSessionForUser(state.userId, state.sessionId)
          .catch(() => undefined);
        if (account === null) {
          socket.close(4401, 'session ended');
          this.drop(socket);
        }
      }
    } finally {
      this.checking = false;
    }
  }

  private pingClients(): void {
    for (const [socket, state] of this.clients) {
      if (!state.alive) {
        socket.terminate();
        this.drop(socket);
        continue;
      }
      state.alive = false;
      socket.ping();
    }
  }
}

function rawDataText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return data.toString('utf8');
}

function protocolTicket(value: string | string[] | undefined): string {
  const protocols = (Array.isArray(value) ? value.join(',') : (value ?? ''))
    .split(',')
    .map((item) => item.trim());
  if (!protocols.includes('kairya.realtime.v1')) {
    throw new Error('unsupported realtime protocol');
  }
  const token = protocols.find((item) => item.startsWith('ticket.'))?.slice(7);
  if (!token) throw new Error('realtime ticket is required');
  return token;
}
