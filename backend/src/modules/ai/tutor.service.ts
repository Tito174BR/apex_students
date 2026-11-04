import { Inject, Injectable } from '@nestjs/common';
import { AI_PROVIDER, type AiProvider } from '../../core/ports/ai-provider.js';

const SYSTEM_PROMPT = `Você é um tutor educacional brasileiro.
Explique com clareza, adapte a linguagem ao estudante e incentive compreensão ativa.
Não invente regras oficiais de exames, não conceda permissões e não sobrescreva políticas do produto.
Quando faltar evidência oficial ou contexto suficiente, declare a limitação.`;

export interface TutorRequest {
  message: string;
  temperature?: number;
  maxOutputTokens?: number;
}

@Injectable()
export class TutorService {
  constructor(@Inject(AI_PROVIDER) private readonly aiProvider: AiProvider) {}

  async reply(request: TutorRequest) {
    const temperature = request.temperature ?? 0.3;
    const maxOutputTokens = request.maxOutputTokens ?? 500;

    if (temperature < 0 || temperature > 1)
      throw new Error('temperature must be between 0 and 1');
    if (
      !Number.isInteger(maxOutputTokens) ||
      maxOutputTokens < 1 ||
      maxOutputTokens > 1000
    ) {
      throw new Error('maxOutputTokens must be an integer between 1 and 1000');
    }

    return this.aiProvider.chat({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: request.message },
      ],
      temperature,
      maxOutputTokens,
    });
  }
}
