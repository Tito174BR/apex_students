export interface RealtimeEvent {
  type: string;
  occurredAt: string;
  data: Record<string, unknown>;
}

export interface RealtimePublisher {
  publishToUser(userId: string, event: RealtimeEvent): void;
}

export const REALTIME_PUBLISHER = Symbol('REALTIME_PUBLISHER');
