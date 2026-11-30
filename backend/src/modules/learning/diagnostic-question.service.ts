import { Inject, Injectable } from '@nestjs/common';
import {
  AI_PROVIDER,
  type AiProvider,
  type AiUsage,
} from '../../core/ports/ai-provider.js';
import type {
  ConceptRef,
  QuestionDifficulty,
  QuestionSource,
} from '../../core/study/diagnostic-placement.js';
import type { SessionTopicRef } from '../../core/study/session-plan.js';

export type OptionKey = 'A' | 'B' | 'C' | 'D';

export interface DiagnosticQuestion {
  id: string;
  source: QuestionSource;
  prompt: string;
  options: Array<{ key: OptionKey; text: string }>;
  correctKey: OptionKey;
  difficulty: QuestionDifficulty;
  concept?: ConceptRef;
  explanation: string;
}

export interface DiagnosticQuestionsRequest {
  topic: SessionTopicRef;
  concepts?: readonly ConceptRef[];
}

const OPTION_KEYS: readonly OptionKey[] = ['A', 'B', 'C', 'D'];
const EXPECTED_DIFFICULTIES = [1, 1, 2, 2, 3] as const;
const MAX_CONCEPTS = 50;
const MAX_TEXT = 4_000;

@Injectable()
export class DiagnosticQuestionService {
  constructor(@Inject(AI_PROVIDER) private readonly aiProvider: AiProvider) {}

  async generate(request: DiagnosticQuestionsRequest): Promise<{
    questions: DiagnosticQuestion[];
    model: string;
    usage: AiUsage;
  }> {
    assertConcepts(request.concepts ?? []);
    let lastError = 'invalid response';
    const usage: AiUsage = {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    };

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await this.aiProvider.chat({
          messages: [
            { role: 'system', content: systemPrompt(request.concepts ?? []) },
            {
              role: 'user',
              content: userPrompt(request, attempt === 0 ? null : lastError),
            },
          ],
          temperature: 0.25,
          maxOutputTokens: 1_800,
        });
        usage.promptTokens += response.usage.promptTokens;
        usage.completionTokens += response.usage.completionTokens;
        usage.totalTokens += response.usage.totalTokens;
        const parsed = parseJson(response.content);
        return {
          questions: validateQuestions(parsed, request.concepts ?? []),
          model: response.model,
          usage,
        };
      } catch (error) {
        lastError = error instanceof Error ? error.message : 'invalid response';
      }
    }

    throw new Error(`invalid diagnostic questions: ${lastError}`);
  }
}

function systemPrompt(concepts: readonly ConceptRef[]): string {
  const conceptRule = concepts.length
    ? `Use somente um destes conceitos em cada questão e copie id/name exatamente: ${JSON.stringify(concepts)}.`
    : 'Não inclua o campo concept.';
  return `Você gera questões diagnósticas educacionais em português do Brasil.
Não define escopo oficial de prova e não inventa conceitos. ${conceptRule}
Responda somente JSON válido, sem markdown, neste formato:
{"questions":[{"prompt":"...","options":[{"key":"A","text":"..."},{"key":"B","text":"..."},{"key":"C","text":"..."},{"key":"D","text":"..."}],"correctKey":"A","difficulty":1,"concept":{"id":"...","name":"..."},"explanation":"..."}]}
Gere exatamente 5 questões, com dificuldades [1,1,2,2,3], quatro alternativas distintas e apenas uma correta.`;
}

function userPrompt(
  request: DiagnosticQuestionsRequest,
  previousError: string | null,
): string {
  return `Disciplina: ${request.topic.discipline}
Assunto: ${request.topic.topic}
Id do assunto: ${request.topic.id}${
    previousError
      ? `\nA resposta anterior foi rejeitada: ${previousError}. Corrija e gere todo o JSON novamente.`
      : ''
  }`;
}

function parseJson(content: string): unknown {
  const trimmed = content.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(withoutFence) as unknown;
}

function validateQuestions(
  value: unknown,
  allowedConcepts: readonly ConceptRef[],
): DiagnosticQuestion[] {
  if (!isRecord(value) || !Array.isArray(value.questions)) {
    throw new Error('questions must be an array');
  }
  if (value.questions.length !== 5) {
    throw new Error('exactly 5 questions are required');
  }

  const questions = value.questions.map((raw, index) =>
    validateQuestion(raw, index, allowedConcepts),
  );
  const difficulties = questions
    .map((question) => question.difficulty)
    .sort((a, b) => a - b);
  if (
    difficulties.some(
      (difficulty, index) => difficulty !== EXPECTED_DIFFICULTIES[index],
    )
  ) {
    throw new Error('question difficulties must be [1,1,2,2,3]');
  }
  return questions;
}

function validateQuestion(
  value: unknown,
  index: number,
  allowedConcepts: readonly ConceptRef[],
): DiagnosticQuestion {
  if (!isRecord(value)) throw new Error('question must be an object');
  const prompt = textField(value.prompt, 'prompt');
  const explanation = textField(value.explanation, 'explanation');
  if (!Array.isArray(value.options) || value.options.length !== 4) {
    throw new Error('each question must have 4 options');
  }
  const options = value.options.map((option) => {
    if (!isRecord(option) || !isOptionKey(option.key)) {
      throw new Error('invalid option key');
    }
    return { key: option.key, text: textField(option.text, 'option text') };
  });
  if (
    new Set(options.map(({ key }) => key)).size !== 4 ||
    !OPTION_KEYS.every((key) => options.some((option) => option.key === key))
  ) {
    throw new Error('option keys must be A, B, C and D');
  }
  if (
    new Set(options.map(({ text }) => text.toLocaleLowerCase('pt-BR'))).size !==
    4
  ) {
    throw new Error('option texts must be distinct');
  }
  if (!isOptionKey(value.correctKey)) {
    throw new Error('correctKey must be A, B, C or D');
  }
  if (!isDifficulty(value.difficulty)) {
    throw new Error('difficulty must be 1, 2 or 3');
  }

  const concept = resolveConcept(value.concept, allowedConcepts);
  return {
    id: `diagnostic-${index + 1}`,
    source: 'AI_UNREVIEWED',
    prompt,
    options,
    correctKey: value.correctKey,
    difficulty: value.difficulty,
    ...(concept ? { concept } : {}),
    explanation,
  };
}

function resolveConcept(
  value: unknown,
  allowedConcepts: readonly ConceptRef[],
): ConceptRef | undefined {
  if (allowedConcepts.length === 0) return undefined;
  if (!isRecord(value) || typeof value.name !== 'string') {
    throw new Error('concept is required when concepts are provided');
  }
  const conceptName = value.name;
  const match = allowedConcepts.find((allowed) => {
    if (typeof value.id === 'string' && allowed.id)
      return value.id === allowed.id;
    return normalize(conceptName) === normalize(allowed.name);
  });
  if (!match)
    throw new Error('question references a concept outside the catalog');
  return match;
}

function assertConcepts(concepts: readonly ConceptRef[]): void {
  if (concepts.length > MAX_CONCEPTS) throw new Error('too many concepts');
  for (const concept of concepts) {
    if (
      !concept ||
      typeof concept.name !== 'string' ||
      !concept.name.trim() ||
      concept.name.length > 200 ||
      (concept.id !== undefined &&
        (typeof concept.id !== 'string' ||
          !concept.id.trim() ||
          concept.id.length > 200))
    ) {
      throw new Error('invalid concept');
    }
  }
}

function textField(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_TEXT) {
    throw new Error(`${field} must be non-empty text`);
  }
  return value.trim();
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase('pt-BR');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isOptionKey(value: unknown): value is OptionKey {
  return OPTION_KEYS.includes(value as OptionKey);
}

function isDifficulty(value: unknown): value is QuestionDifficulty {
  return value === 1 || value === 2 || value === 3;
}
