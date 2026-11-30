// Termos de Uso publicados pelo painel (BR-TERMS-001). A versão é gerada pelo servidor (data +
// contador do dia); o texto é `## Título` seguido de parágrafos separados por linha em branco.

export const TERMS_BODY_MIN = 200;
export const TERMS_BODY_MAX = 60_000;
export const TERMS_SUMMARY_MIN = 10;
export const TERMS_SUMMARY_MAX = 600;
/** Tentativas de e-mail por pessoa e por versão antes de desistir. */
export const TERMS_EMAIL_ATTEMPTS = 3;

export interface TermsInput {
  body: string;
  summary: string;
}

export function validateTermsInput(value: unknown): TermsInput {
  const raw = (value ?? {}) as Record<string, unknown>;
  const body = typeof raw.body === 'string' ? raw.body.trim() : '';
  const summary = typeof raw.summary === 'string' ? raw.summary.trim() : '';
  if (body.length < TERMS_BODY_MIN || body.length > TERMS_BODY_MAX)
    throw new Error(
      `O texto dos termos deve ter de ${TERMS_BODY_MIN} a ${TERMS_BODY_MAX} caracteres.`,
    );
  if (!/^##\s+\S/m.test(body))
    throw new Error(
      'O texto precisa de ao menos uma seção iniciada por "## ".',
    );
  if (summary.length < TERMS_SUMMARY_MIN || summary.length > TERMS_SUMMARY_MAX)
    throw new Error(
      `Descreva o que mudou em ${TERMS_SUMMARY_MIN} a ${TERMS_SUMMARY_MAX} caracteres: é o que o aluno lê no aviso e no e-mail.`,
    );
  return { body, summary };
}

/** `terms-AAAA-MM-DD`, com `-2`, `-3`… se o dia já teve publicação. */
export function nextTermsVersion(
  now: Date,
  existing: readonly string[],
): string {
  const base = `terms-${now.toISOString().slice(0, 10)}`;
  let version = base;
  for (let n = 2; existing.includes(version); n += 1) version = `${base}-${n}`;
  return version;
}
