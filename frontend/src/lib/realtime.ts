import { api } from '@/lib/api'

export interface RealtimeEvent {
  type: string
  occurredAt: string
  data: Record<string, unknown>
}

type Listener = (event: RealtimeEvent) => void

class RealtimeClient {
  private socket: WebSocket | null = null
  private connecting: Promise<void> | null = null
  private listeners = new Set<Listener>()
  private shouldReconnect = false
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null

  connect(): Promise<void> {
    if (typeof WebSocket === 'undefined') return Promise.resolve()
    if (this.socket?.readyState === WebSocket.OPEN) return Promise.resolve()
    if (this.connecting) return this.connecting
    this.shouldReconnect = true
    this.connecting = this.open()
      .catch((error: unknown) => {
        this.scheduleReconnect()
        throw error
      })
      .finally(() => {
        this.connecting = null
      })
    return this.connecting
  }

  disconnect(): void {
    this.shouldReconnect = false
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.socket?.close(1000, 'logout')
    this.socket = null
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private async open(): Promise<void> {
    const { ticket, protocol, path } = await api.createRealtimeTicket()
    const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(`${scheme}//${window.location.host}${path}`, [
      protocol,
      `ticket.${ticket}`,
    ])
    this.socket = socket
    socket.addEventListener('message', (message) => {
      if (typeof message.data !== 'string') return
      try {
        const event = JSON.parse(message.data) as RealtimeEvent
        if (!event || typeof event.type !== 'string' || typeof event.data !== 'object') return
        for (const listener of this.listeners) listener(event)
      } catch {
        // Eventos inválidos são ignorados; nunca alteram estado da aplicação.
      }
    })
    socket.addEventListener('close', () => {
      if (this.socket === socket) this.socket = null
      this.scheduleReconnect()
    })
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true })
      socket.addEventListener('error', () => reject(new Error('realtime connection failed')), {
        once: true,
      })
    })
  }

  private scheduleReconnect(): void {
    if (!this.shouldReconnect) return
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      void this.connect().catch(() => undefined)
    }, 2_000)
  }
}

export const realtime = new RealtimeClient()
