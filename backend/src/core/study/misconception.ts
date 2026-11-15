export const MISCONCEPTION_DESCRIPTION_MIN = 10;
export const MISCONCEPTION_DESCRIPTION_MAX = 280;

export type MisconceptionStatus = 'CONFIRMED' | 'WEAKENING' | 'RESOLVED';

export interface ConfirmMisconceptionInput {
  conceptId: string;
  description: string;
  confidence: number;
}

export function confirmedMisconception(
  input: ConfirmMisconceptionInput,
): ConfirmMisconceptionInput {
  const description = input.description.trim();
  if (
    description.length < MISCONCEPTION_DESCRIPTION_MIN ||
    description.length > MISCONCEPTION_DESCRIPTION_MAX
  ) {
    throw new Error('invalid misconception description');
  }
  if (
    !Number.isFinite(input.confidence) ||
    input.confidence < 0 ||
    input.confidence > 1
  ) {
    throw new Error('invalid misconception confidence');
  }
  return { ...input, description };
}

export function allowedMisconceptionSources(
  next: Exclude<MisconceptionStatus, 'CONFIRMED'>,
): readonly MisconceptionStatus[] {
  return next === 'WEAKENING' ? ['CONFIRMED'] : ['CONFIRMED', 'WEAKENING'];
}
