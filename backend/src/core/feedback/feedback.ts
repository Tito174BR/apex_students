// Feedback do beta (BR-BETA-001): a pessoa conta o que achou ou o que quebrou. Regras puras.

export const FEEDBACK_CATEGORIES = [
  'bug',
  'sugestao',
  'elogio',
  'outro',
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_MESSAGE_MIN = 5;
export const FEEDBACK_MESSAGE_MAX = 2_000;
export const FEEDBACK_PAGE_MAX = 200;

export interface ValidFeedback {
  category: FeedbackCategory;
  message: string;
  /** Rota do app onde a pessoa estava (ajuda a reproduzir o problema). */
  page: string | null;
}

export function validateFeedback(input: {
  category?: unknown;
  message?: unknown;
  page?: unknown;
}): ValidFeedback {
  if (!FEEDBACK_CATEGORIES.includes(input.category as FeedbackCategory)) {
    throw new Error('Escolha o tipo do feedback.');
  }
  const message =
    typeof input.message === 'string'
      ? input.message.trim().replace(/\n{3,}/g, '\n\n')
      : '';
  if (message.length < FEEDBACK_MESSAGE_MIN) {
    throw new Error(
      `Conte um pouco mais (pelo menos ${FEEDBACK_MESSAGE_MIN} caracteres).`,
    );
  }
  if (message.length > FEEDBACK_MESSAGE_MAX) {
    throw new Error(
      `O feedback pode ter até ${FEEDBACK_MESSAGE_MAX} caracteres.`,
    );
  }
  // Só o caminho da rota: nada de endereço completo com parâmetros que possam ter dado pessoal.
  const rawPage = typeof input.page === 'string' ? input.page.trim() : '';
  const path = rawPage.split(/[?#]/)[0] ?? '';
  const page = path.startsWith('/') ? path.slice(0, FEEDBACK_PAGE_MAX) : null;
  return { category: input.category as FeedbackCategory, message, page };
}
