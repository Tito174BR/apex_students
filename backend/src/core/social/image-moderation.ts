// Moderação de imagens enviadas (foto e capa de perfil e de grupo), BR-SOCIAL-011
// a 013. A decisão e a escada de penalidades são regras puras; o modelo que dá as
// notas é um adaptador (infrastructure/moderation). O navegador faz uma checagem
// prévia, mas só o servidor decide: o cliente pode ser contornado.

/** Notas de 0 a 1 devolvidas pelo classificador local. */
export interface ModerationScores {
  /** Pornografia e nudez explícita. */
  sexual: number;
  /** Violência gráfica e gore. */
  violence: number;
}

export type ModerationVerdict =
  /** Imagem liberada. */
  | { action: 'allow' }
  /** Recusada, sem punição: o modelo não tem certeza (pode ser engano). */
  | { action: 'reject'; reason: ModerationReason }
  /** Recusada e registrada como tentativa: o modelo tem certeza alta. */
  | { action: 'strike'; reason: ModerationReason };

export type ModerationReason = 'SEXUAL' | 'VIOLENCE';

export interface ModerationThresholds {
  rejectSexual: number;
  strikeSexual: number;
  rejectViolence: number;
  strikeViolence: number;
}

/**
 * Valores de partida, conservadores. A faixa entre "recusar" e "punir" existe
 * para que um falso positivo do modelo nunca vire punição de quem enviou uma
 * foto comum; só a certeza alta gera ocorrência.
 */
export const DEFAULT_THRESHOLDS: ModerationThresholds = {
  rejectSexual: 0.7,
  strikeSexual: 0.95,
  rejectViolence: 0.75,
  strikeViolence: 0.95,
};

export function judgeImage(
  scores: ModerationScores,
  thresholds: ModerationThresholds = DEFAULT_THRESHOLDS,
): ModerationVerdict {
  const worst: {
    reason: ModerationReason;
    score: number;
    reject: number;
    strike: number;
  } =
    scores.sexual >= scores.violence
      ? {
          reason: 'SEXUAL',
          score: scores.sexual,
          reject: thresholds.rejectSexual,
          strike: thresholds.strikeSexual,
        }
      : {
          reason: 'VIOLENCE',
          score: scores.violence,
          reject: thresholds.rejectViolence,
          strike: thresholds.strikeViolence,
        };
  if (worst.score >= worst.strike)
    return { action: 'strike', reason: worst.reason };
  if (worst.score >= worst.reject)
    return { action: 'reject', reason: worst.reason };
  return { action: 'allow' };
}

// --- Escada de penalidades ------------------------------------------------------

/** Ocorrências dos últimos 30 dias (mesma janela do grau de suspeita). */
export interface ImagePenalty {
  strikes: number;
  /** Pontos de rank retirados nesta ocorrência. */
  pointsLost: number;
  /** A conta passa a aparecer como "com sinais de risco" para os outros. */
  markedSuspicious: boolean;
  /** Mensagens diretas ficam restritas (efeito do grau de suspeita). */
  directMessagesRestricted: boolean;
  /** Conta banida. */
  banned: boolean;
}

export const BAN_AT_STRIKES = 5;

/**
 * Escada, por número de ocorrências em 30 dias: 1 aviso; 2 perde 50 pontos;
 * 3 perde 150 e fica marcada como suspeita; 4 perde 300 e tem mensagens
 * diretas restritas; 5 ou mais é banida.
 */
export function imagePenaltyFor(strikesIn30Days: number): ImagePenalty {
  const strikes = Math.max(0, Math.floor(strikesIn30Days));
  const pointsLost =
    strikes >= 4 ? 300 : strikes === 3 ? 150 : strikes === 2 ? 50 : 0;
  return {
    strikes,
    pointsLost,
    markedSuspicious: strikes >= 3,
    directMessagesRestricted: strikes >= 4,
    banned: strikes >= BAN_AT_STRIKES,
  };
}

// --- Imagem recebida --------------------------------------------------------------

const DATA_URL =
  /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export interface DecodedImage {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  bytes: Uint8Array;
}

/** Extrai o conteúdo de um data URL já validado por `validateImage`. */
export function decodeImageDataUrl(value: string): DecodedImage {
  const match = DATA_URL.exec(value);
  if (!match) throw new Error('Imagem inválida.');
  return {
    mime: match[1] as DecodedImage['mime'],
    bytes: Uint8Array.from(Buffer.from(match[2]!, 'base64')),
  };
}

export const REJECTION_MESSAGES: Readonly<Record<ModerationReason, string>> = {
  SEXUAL:
    'Esta imagem não pode ser usada: conteúdo sexual ou nudez não é permitido no Apex Student.',
  VIOLENCE:
    'Esta imagem não pode ser usada: violência gráfica não é permitida no Apex Student.',
};
