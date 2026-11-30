// Janela de contexto do chat com o tutor: quais mensagens anteriores da
// conversa vão junto com a pergunta atual. Regra pura — mantém as mais
// recentes dentro de um limite de mensagens e de caracteres, sempre em
// ordem cronológica e começando por uma fala do estudante.

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface WindowLimits {
  maxTurns: number;
  maxChars: number;
}

export const DEFAULT_WINDOW: WindowLimits = { maxTurns: 12, maxChars: 8_000 };

export function selectConversationWindow(
  history: readonly ConversationTurn[],
  limits: WindowLimits = DEFAULT_WINDOW,
): ConversationTurn[] {
  if (!Number.isInteger(limits.maxTurns) || limits.maxTurns < 0) {
    throw new Error('maxTurns must be a non-negative integer');
  }
  if (!Number.isInteger(limits.maxChars) || limits.maxChars < 0) {
    throw new Error('maxChars must be a non-negative integer');
  }

  const window: ConversationTurn[] = [];
  let chars = 0;
  // Percorre do fim pro começo: as mais recentes têm prioridade.
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const turn = history[i]!;
    const content = turn.content.trim();
    if (!content) continue;
    if (window.length >= limits.maxTurns) break;
    if (chars + content.length > limits.maxChars) break;
    window.unshift({ role: turn.role, content });
    chars += content.length;
  }

  // Uma resposta do tutor sem a pergunta que a originou só confunde o modelo.
  while (window[0]?.role === 'assistant') window.shift();
  return window;
}
