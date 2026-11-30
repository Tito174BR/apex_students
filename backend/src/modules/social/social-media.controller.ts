import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '../../core/ports/object-storage.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';

const MEDIA_FILE = /^(.*)\.(jpeg|png|webp)$/i;

/** Arquivos públicos usam nomes UUID imprevisíveis; nenhuma credencial S3 vai ao cliente. */
@Controller('social/media')
export class SocialMediaController {
  constructor(
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage | null,
  ) {}

  @Get(':file')
  @Throttle(ROUTE_LIMITS.mediaFile)
  async read(
    @Param('file') file: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const match = MEDIA_FILE.exec(file);
    if (!this.storage || !match || !UUID_PATTERN.test(match[1]!)) {
      throw new NotFoundException('Imagem não encontrada.');
    }
    const body = await this.storage.get(`social/media/${file}`);
    if (!body) throw new NotFoundException('Imagem não encontrada.');
    response.set({
      'Content-Type': `image/${match[2]!.toLowerCase()}`,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    return new StreamableFile(body);
  }
}
