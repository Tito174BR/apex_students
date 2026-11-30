import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import {
  ATTACHMENT_TEXT_MAX,
  assessTutorInput,
  sanitizeAttachment,
  sanitizePageSelection,
  sanitizeTutorText,
  type TutorBlockReason,
} from '../../core/tutor/input-guard.js';

const logger = new Logger('TutorInput');

/** 422 com código estável: o cliente mostra a mensagem e nada é cobrado (BR-AI-012). */
export class TutorInputBlockedException extends HttpException {
  constructor(
    readonly reason: TutorBlockReason,
    message: string,
  ) {
    super(
      {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'AI_INPUT_BLOCKED',
        reason,
        message,
      },
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}

/** Sanitiza a mensagem e barra o uso indevido antes de reservar cota ou chamar o modelo. */
export function guardTutorMessage(raw: string, max: number): string {
  const message = sanitizeTutorText(raw, max);
  if (!message) throw new BadRequestException('message is required');
  const verdict = assessTutorInput(message);
  if (!verdict.allowed) {
    // Só a categoria vai ao log: o texto do aluno nunca.
    logger.warn(`mensagem ao tutor bloqueada: ${verdict.reason}`);
    throw new TutorInputBlockedException(verdict.reason, verdict.message);
  }
  return message;
}

/** Trecho da página escolhido pelo aluno (BR-AI-013): opcional, limpo e curto. */
export function optionalPageSelection(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 20_000) {
    throw new BadRequestException('invalid selection');
  }
  return sanitizePageSelection(value) || undefined;
}

/** Anexo reenviado pelo navegador a cada pergunta (BR-AI-015): limpo e cortado de novo aqui. */
export function optionalAttachment(
  value: unknown,
): { name: string; text: string } | undefined {
  if (value === undefined || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  if (
    typeof value !== 'object' ||
    typeof raw.name !== 'string' ||
    typeof raw.text !== 'string' ||
    raw.text.length > ATTACHMENT_TEXT_MAX * 2
  ) {
    throw new BadRequestException('invalid attachment');
  }
  const clean = sanitizeAttachment(raw.name, raw.text);
  return clean ? { name: clean.name, text: clean.text } : undefined;
}
