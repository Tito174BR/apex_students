import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
} from '@nestjs/common';
import { AI_PROVIDER, type AiProvider } from '../../core/ports/ai-provider.js';
import { TutorService, type TutorRequest } from './tutor.service.js';

interface TutorChatBody {
  message?: unknown;
  temperature?: unknown;
  maxOutputTokens?: unknown;
}

@Controller()
export class AiController {
  constructor(
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
    private readonly tutorService: TutorService,
  ) {}

  @Get('ai/health')
  async health() {
    return { available: await this.aiProvider.health() };
  }

  @Get('ai/models')
  async models() {
    try {
      return { data: await this.aiProvider.listModels() };
    } catch {
      throw new BadGatewayException('AI provider is unavailable');
    }
  }

  @Post('tutor/chat')
  @HttpCode(200)
  async chat(@Body() body: TutorChatBody) {
    if (
      typeof body.message !== 'string' ||
      !body.message.trim() ||
      body.message.length > 12_000
    ) {
      throw new BadRequestException(
        'message must contain between 1 and 12000 characters',
      );
    }
    if (
      body.temperature !== undefined &&
      typeof body.temperature !== 'number'
    ) {
      throw new BadRequestException('temperature must be a number');
    }
    if (
      body.maxOutputTokens !== undefined &&
      typeof body.maxOutputTokens !== 'number'
    ) {
      throw new BadRequestException('maxOutputTokens must be a number');
    }

    const request: TutorRequest = {
      message: body.message.trim(),
      ...(body.temperature !== undefined
        ? { temperature: body.temperature }
        : {}),
      ...(body.maxOutputTokens !== undefined
        ? { maxOutputTokens: body.maxOutputTokens }
        : {}),
    };

    try {
      return await this.tutorService.reply(request);
    } catch (error) {
      if (
        error instanceof Error &&
        /temperature|maxOutputTokens/.test(error.message)
      ) {
        throw new BadRequestException(error.message);
      }
      throw new BadGatewayException('AI provider is unavailable');
    }
  }
}
