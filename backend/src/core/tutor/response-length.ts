/** Aproximação conservadora para português: ~3 caracteres por token. */
const CHARS_PER_TOKEN = 3;

/** Teto de tokens de saída que cabe em `maxChars` caracteres, com folga para o fim da frase. */
export function outputTokensFor(maxChars: number): number {
  return Math.max(1, Math.ceil(maxChars / CHARS_PER_TOKEN) + 20);
}

/** Instrução de tamanho que vai no prompt do sistema. */
export function lengthInstruction(maxChars: number): string {
  return `Responda de forma completa, mas em no máximo ${maxChars} caracteres (cerca de ${Math.floor(maxChars / 6)} palavras). Priorize o essencial e termine a frase.`;
}

/**
 * Garante o limite do plano mesmo que o modelo o ultrapasse: corta no fim da
 * última frase que cabe; sem frase completa, na última palavra, com reticências.
 */
export function fitToLimit(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;

  const window = clean.slice(0, maxChars);
  const sentenceEnd = Math.max(
    window.lastIndexOf('. '),
    window.lastIndexOf('! '),
    window.lastIndexOf('? '),
    window.lastIndexOf('.\n'),
    window.endsWith('.') || window.endsWith('!') || window.endsWith('?')
      ? window.length - 1
      : -1,
  );
  if (sentenceEnd >= maxChars * 0.5)
    return window.slice(0, sentenceEnd + 1).trim();

  const room = maxChars - 1;
  const lastSpace = window.slice(0, room).lastIndexOf(' ');
  const cut = lastSpace > room * 0.5 ? lastSpace : room;
  return `${window.slice(0, cut).trimEnd()}…`;
}
