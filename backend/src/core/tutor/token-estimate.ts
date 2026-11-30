/**
 * Estimativa de tokens quando o serviço que respondeu não informa o uso (ex.: o
 * agente com RAG). Português gasta cerca de 3 caracteres por token; é uma
 * aproximação para a cota (BR-AI-003) nunca ficar em zero, não uma contagem exata.
 */
const CHARS_PER_TOKEN = 3;

export function estimateTokens(...texts: readonly string[]): number {
  const chars = texts.reduce((sum, text) => sum + text.length, 0);
  return Math.ceil(chars / CHARS_PER_TOKEN);
}
