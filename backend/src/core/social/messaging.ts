// Mensagens diretas e chat de grupo. Regras puras.
//
// Decisão protetora (enquanto a regra para menores não é definida — ver
// docs/BACKEND_PENDENCIAS.md §5): conversa direta só entre amigos (quem se
// segue mutuamente). Chat de grupo: só membros.

export const MESSAGE_MAX = 2000;

export function validateMessage(body: unknown): string {
  if (typeof body !== 'string') throw new Error('message must be a string');
  const text = body.trim();
  if (!text) throw new Error('message is required');
  if (text.length > MESSAGE_MAX) {
    throw new Error(`message must have at most ${MESSAGE_MAX} characters`);
  }
  return text;
}

export function canSendDirect(input: {
  senderId: string;
  recipientId: string;
  areFriends: boolean;
}): boolean {
  return input.senderId !== input.recipientId && input.areFriends;
}

export function canUseGroupChat(isGroupMember: boolean): boolean {
  return isGroupMember;
}
