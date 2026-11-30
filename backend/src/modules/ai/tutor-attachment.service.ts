import {
  BadRequestException,
  Logger,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  contentLines,
  previewSourceOf,
} from '../../core/content/agent-document-preview.js';
import { IMPORT_MAX_BYTES } from '../../core/content/content-import.js';
import { sanitizeAttachment } from '../../core/tutor/input-guard.js';
import { detectScreenshot } from '../../core/feedback/screenshot.js';
import {
  ATTACHMENT_PHOTO_MAX_BYTES,
  ATTACHMENT_VISION_MODEL,
  PHOTO_READING_MAX_OUTPUT_TOKENS,
  photoReadingPrompt,
  photoReadingText,
} from '../../core/tutor/photo-reading.js';
import type { AiProvider } from '../../core/ports/ai-provider.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { AiUsageService } from './ai-usage.service.js';
import {
  ExtractionRejected,
  type ApexRagClient,
} from '../../infrastructure/ai/apex-rag.client.js';

export interface AttachmentUpload {
  originalname: string;
  size: number;
  buffer: Buffer;
}

type Extractor = Pick<ApexRagClient, 'extractOutline'>;
type Usage = Pick<AiUsageService, 'reserve' | 'record' | 'release'>;

/**
 * BR-AI-015: lê o texto de um arquivo anexado ao chat do tutor. Nada é gravado: o texto
 * volta ao navegador e segue junto das perguntas daquela conversa. PDF e DOCX passam pelo
 * /extract do apex-rag (sem estado); TXT e MD são lidos aqui; foto (PNG, JPEG, WEBP) vai uma
 * vez ao modelo com visão, com cota reservada antes e devolvida em falha.
 */
export class TutorAttachmentService {
  private readonly logger = new Logger(TutorAttachmentService.name);

  constructor(
    private readonly extractor: Extractor | null,
    private readonly vision: Pick<AiProvider, 'chat'>,
    private readonly usage: Usage,
  ) {}

  async read(account: AuthAccount, file: AttachmentUpload | undefined) {
    if (!file?.buffer.length)
      throw new BadRequestException('Envie um arquivo.');
    if (file.size > IMPORT_MAX_BYTES)
      throw new PayloadTooLargeException('O arquivo passa de 5 MB.');
    // O tipo da foto vem dos bytes, nunca do nome ou do Content-Type do navegador.
    const photo = detectScreenshot(file.buffer);
    const source = photo ? 'PHOTO' : previewSourceOf(file.originalname);
    if (source === 'UNSUPPORTED')
      throw new BadRequestException(
        'Envie um PDF, DOCX, TXT, MD ou uma foto (PNG, JPG, WEBP).',
      );
    const text =
      source === 'TEXT'
        ? new TextDecoder('utf-8').decode(file.buffer)
        : photo
          ? await this.readPhoto(account, file, photo.contentType)
          : await this.extract(file);
    const attachment = sanitizeAttachment(file.originalname, text);
    if (!attachment)
      throw new UnprocessableEntityException(
        'Não achamos texto no arquivo. PDF escaneado (só imagem) não é lido.',
      );
    return attachment;
  }

  private async readPhoto(
    account: AuthAccount,
    file: AttachmentUpload,
    contentType: string,
  ): Promise<string> {
    if (file.size > ATTACHMENT_PHOTO_MAX_BYTES)
      throw new PayloadTooLargeException('A foto passa de 3 MB.');
    // Sem cota: 429 AI_QUOTA_EXCEEDED, como no chat.
    const reservation = await this.usage.reserve(account, 'tutor.attachment');
    const startedAt = Date.now();
    let reply: string;
    try {
      const response = await this.vision.chat({
        messages: photoReadingPrompt(
          `data:${contentType};base64,${file.buffer.toString('base64')}`,
        ),
        models: [ATTACHMENT_VISION_MODEL],
        temperature: 0,
        maxOutputTokens: PHOTO_READING_MAX_OUTPUT_TOKENS,
      });
      await this.usage.record(account, reservation, {
        model: response.model,
        operation: 'tutor.attachment',
        promptTokens: response.usage.promptTokens,
        completionTokens: response.usage.completionTokens,
        latencyMs: Date.now() - startedAt,
      });
      reply = response.content;
    } catch (error) {
      await this.usage.release(account, reservation);
      this.logger.warn(
        `leitura da foto falhou: ${error instanceof Error ? error.name : 'erro'}`,
      );
      throw new ServiceUnavailableException(
        'Não foi possível ler a foto agora. Tente de novo em instantes.',
      );
    }
    const text = photoReadingText(reply);
    if (!text)
      throw new UnprocessableEntityException(
        'Não achamos conteúdo de estudo na foto.',
      );
    return text;
  }

  private async extract(file: AttachmentUpload): Promise<string> {
    if (!this.extractor)
      throw new ServiceUnavailableException(
        'A leitura de PDF e DOCX está indisponível agora.',
      );
    try {
      const lines = await this.extractor.extractOutline({
        filename: file.originalname,
        bytes: file.buffer,
      });
      return contentLines(lines)
        .map((line) => line.clean)
        .join('\n');
    } catch (error) {
      if (error instanceof ExtractionRejected)
        throw new UnprocessableEntityException(error.message);
      // Só o tipo do erro: o conteúdo e o nome do arquivo não vão ao log.
      this.logger.warn(
        `leitura do anexo falhou: ${error instanceof Error ? error.name : 'erro'}`,
      );
      throw new ServiceUnavailableException(
        'Não foi possível ler o arquivo agora. Tente de novo em instantes.',
      );
    }
  }
}
