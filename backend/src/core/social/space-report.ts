// Denúncia de grupo ou comunidade (BR-SOCIAL-016): vira um feedback para a equipe triar no
// painel. O nome do espaço vem do servidor; só o motivo e o comentário vêm do cliente.
import { validateFeedback, type ValidFeedback } from '../feedback/feedback.js';

export const SPACE_REPORT_REASONS = {
  ABUSE: 'Ofensas, assédio ou discurso de ódio',
  SEXUAL: 'Conteúdo sexual ou impróprio',
  SPAM: 'Spam ou divulgação indevida',
  MISINFO: 'Desinformação ou golpe',
  OTHER: 'Outro problema',
} as const;
export type SpaceReportReason = keyof typeof SPACE_REPORT_REASONS;
export const SPACE_REPORT_COMMENT_MAX = 500;

export function spaceReportFeedback(input: {
  kind: 'group' | 'community';
  id: string;
  name: string;
  reason: unknown;
  comment: unknown;
}): ValidFeedback {
  const reason = input.reason as SpaceReportReason;
  if (!Object.hasOwn(SPACE_REPORT_REASONS, reason)) {
    throw new Error('Escolha o motivo.');
  }
  const comment =
    typeof input.comment === 'string'
      ? input.comment.trim().slice(0, SPACE_REPORT_COMMENT_MAX)
      : '';
  const label = input.kind === 'group' ? 'Grupo' : 'Comunidade';
  const lines = [
    `${label} denunciado — ${SPACE_REPORT_REASONS[reason]}`,
    `${label}: ${input.name}`,
    `Id: ${input.id}`,
  ];
  if (comment) lines.push(`Comentário de quem denunciou: ${comment}`);
  return validateFeedback({
    category: 'outro',
    message: lines.join('\n'),
    page: `${input.kind === 'group' ? '/grupos/' : '/c/'}${input.id}`,
  });
}
