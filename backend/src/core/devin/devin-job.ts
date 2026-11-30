import { UUID_PATTERN } from '../shared/uuid.js';

export const DEVIN_JOB_KINDS = [
  'CONTENT_GAP_ANALYSIS',
  'RESEARCH',
  'ENGINEERING_TASK',
] as const;
export type DevinJobKind = (typeof DEVIN_JOB_KINDS)[number];

export const DEVIN_JOB_STATUSES = [
  'PENDING',
  'STARTING',
  'RUNNING',
  'WAITING',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
] as const;
export type DevinJobStatus = (typeof DEVIN_JOB_STATUSES)[number];

export interface DevinJobRequest {
  kind: DevinJobKind;
  title: string;
  instructions: string;
  reason: string;
}

export function validateDevinJobRequest(value: unknown): DevinJobRequest {
  if (!isRecord(value)) throw new Error('invalid Devin job body');
  const kind = text(value.kind).toUpperCase();
  if (!DEVIN_JOB_KINDS.includes(kind as DevinJobKind)) {
    throw new Error('invalid Devin job kind');
  }
  const title = bounded(value.title, 'title', 3, 120);
  const instructions = bounded(value.instructions, 'instructions', 20, 12_000);
  const reason = bounded(value.reason, 'reason', 5, 200);
  return { kind: kind as DevinJobKind, title, instructions, reason };
}

export function validateJobId(value: string): string {
  if (!UUID_PATTERN.test(value)) {
    throw new Error('invalid Devin job id');
  }
  return value;
}

export function validateDevinReason(value: unknown): string {
  return bounded(value, 'reason', 5, 200);
}

function bounded(
  value: unknown,
  name: string,
  min: number,
  max: number,
): string {
  const normalized = text(value);
  if (normalized.length < min || normalized.length > max) {
    throw new Error(`${name} must have between ${min} and ${max} characters`);
  }
  return normalized;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
