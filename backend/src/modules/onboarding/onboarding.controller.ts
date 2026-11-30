import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { StudyGoalId } from '../../core/study/starter-topics.js';
import {
  MAX_OBJECTIVES_BY_PLAN,
  type ObjectiveRef,
} from '../../core/study/objectives.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import {
  CatalogUnavailableError,
  OnboardingService,
  type StarterTopicsInput,
} from './onboarding.service.js';

const GOALS: readonly StudyGoalId[] = [
  'enem',
  'vestibular',
  'concurso',
  'faculdade-pos',
  'tecnico',
  'reforco',
  'livre',
];

interface StarterTopicsBody {
  goal?: unknown;
  courseId?: unknown;
  subjects?: unknown;
  subjectTopics?: unknown;
  excludedDisciplineIds?: unknown;
  focusId?: unknown;
}

interface ObjectiveBody {
  existing?: unknown;
  candidate?: unknown;
}

@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly service: OnboardingService) {}

  @Get('exam-targets')
  async examTargets(@Query('goal') goal = '') {
    return { items: await this.service.examTargets(goal) };
  }

  @Get('courses')
  async courses(@Query('level') level?: string) {
    return { items: await this.service.courses(level) };
  }

  @Get('concurso-grades')
  async concursoGrades() {
    return { items: await this.service.concursoGrades() };
  }

  @Get('enem-subjects')
  async enemSubjects() {
    return { items: await this.service.enemSubjects() };
  }

  @Get('subjects')
  async subjects(@Query('goal') goal?: string) {
    if (!goal || !GOALS.includes(goal as StudyGoalId)) {
      throw new BadRequestException('invalid goal');
    }
    return { items: await this.service.subjects(goal as StudyGoalId) };
  }

  @Post('starter-topics')
  @HttpCode(200)
  async starterTopics(@Body() body: StarterTopicsBody) {
    return this.catalogResponse(async () => ({
      items: await this.service.starterTopics(parsePlanInput(body)),
    }));
  }

  @Get('objectives/limits')
  objectiveLimits() {
    return { limits: MAX_OBJECTIVES_BY_PLAN };
  }

  @Post('objectives/validate')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  async validateObjective(
    @CurrentAccount() account: AuthAccount,
    @Body() body: ObjectiveBody,
  ) {
    if (
      !Array.isArray(body.existing) ||
      body.existing.length > 20 ||
      !body.existing.every(isObjectiveRef) ||
      !isObjectiveRef(body.candidate)
    ) {
      throw new BadRequestException('invalid objectives');
    }
    return this.service.validateObjective({
      existing: body.existing,
      candidate: body.candidate,
      plan: account.plan,
    });
  }

  @Post('shared-topics')
  @HttpCode(200)
  async sharedTopics(@Body() body: { objectives?: unknown }) {
    if (
      !Array.isArray(body.objectives) ||
      body.objectives.length > 10 ||
      !body.objectives.every(
        (objective: unknown) =>
          typeof objective === 'object' &&
          objective !== null &&
          typeof (objective as { id?: unknown }).id === 'string',
      )
    ) {
      throw new BadRequestException('objectives must be a list with ids');
    }
    return this.catalogResponse(() =>
      this.service.sharedTopics(
        (body.objectives as Array<StarterTopicsBody & { id: string }>).map(
          (objective) => ({ id: objective.id, ...parsePlanInput(objective) }),
        ),
      ),
    );
  }

  @Post('curriculum')
  @HttpCode(200)
  async curriculum(@Body() body: StarterTopicsBody) {
    return this.catalogResponse(() =>
      this.service.curriculum(parsePlanInput(body)),
    );
  }

  private async catalogResponse<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof CatalogUnavailableError) {
        throw new ServiceUnavailableException(error.message);
      }
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException(
        error instanceof Error ? error.message : 'invalid catalog request',
      );
    }
  }
}

function isObjectiveRef(value: unknown): value is ObjectiveRef {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.goal === 'string' &&
    GOALS.includes(candidate.goal as StudyGoalId) &&
    (candidate.focusId === null || typeof candidate.focusId === 'string')
  );
}

function parsePlanInput(body: StarterTopicsBody): StarterTopicsInput {
  if (
    typeof body.goal !== 'string' ||
    !GOALS.includes(body.goal as StudyGoalId)
  ) {
    throw new BadRequestException('invalid goal');
  }
  if (
    body.excludedDisciplineIds !== undefined &&
    !isStringArray(body.excludedDisciplineIds)
  ) {
    throw new BadRequestException(
      'excludedDisciplineIds must be a list of ids',
    );
  }
  return {
    goal: body.goal as StudyGoalId,
    focusId:
      typeof body.focusId === 'string'
        ? body.focusId
        : typeof body.courseId === 'string'
          ? body.courseId
          : null,
    subjects: isStringArray(body.subjects) ? body.subjects : [],
    subjectTopics: isSelections(body.subjectTopics) ? body.subjectTopics : {},
    excludedDisciplineIds: body.excludedDisciplineIds ?? [],
  };
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isSelections(value: unknown): value is Record<string, string[]> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(isStringArray)
  );
}
