export const LENS_ACTIONS = ['EXPLAIN', 'SUMMARIZE', 'QUESTION'] as const;
export type LensAction = (typeof LENS_ACTIONS)[number];

export interface LensRequest {
  action: LensAction;
  content: string;
}

export function parseLensRequest(input: {
  action: unknown;
  content: unknown;
}): LensRequest {
  if (!LENS_ACTIONS.includes(input.action as LensAction)) {
    throw new Error('action must be EXPLAIN, SUMMARIZE or QUESTION');
  }
  if (
    typeof input.content !== 'string' ||
    !input.content.trim() ||
    input.content.length > 12_000
  ) {
    throw new Error('content must contain between 1 and 12000 characters');
  }

  return { action: input.action as LensAction, content: input.content.trim() };
}
