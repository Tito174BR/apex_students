import type { AccountRole } from './auth-repository.js';

export type MemoryVisibility = 'PRIVATE' | 'ORGANIZATION';
export interface AgentMemory {
  id: string;
  content: string;
  visibility: MemoryVisibility;
  origin: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
}
export interface AgentMemoryRepository {
  list(input: {
    userId: string;
    accountRole: AccountRole;
    organizationId: string;
    query?: string;
  }): Promise<AgentMemory[]>;
  create(input: {
    userId: string;
    accountRole: AccountRole;
    organizationId: string;
    content: string;
    visibility: MemoryVisibility;
  }): Promise<AgentMemory>;
  remove(input: {
    userId: string;
    accountRole: AccountRole;
    organizationId: string;
    id: string;
  }): Promise<boolean>;
}
export const AGENT_MEMORY_REPOSITORY = Symbol('AGENT_MEMORY_REPOSITORY');
