import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Patch,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import {
  getConcursoGrades,
  getCourses,
  getEnemSubjects,
  getExamTargets,
} from './onboarding.catalog.js';
import {
  OnboardingCatalogRepository,
  type CatalogApprovalStatus,
} from './onboarding.catalog.repository.js';

interface ReviewCatalogBody {
  approvalStatus?: unknown;
}

@Controller('onboarding')
export class OnboardingController {
  constructor(
    @Inject(OnboardingCatalogRepository)
    private readonly catalog: OnboardingCatalogRepository,
    @Inject(AuthContextRepository) private readonly auth: AuthContextRepository,
  ) {}

  @Get('catalog/options')
  async adminOptions(
    @Query('status') status: string | undefined,
    @Req() request: Request,
  ) {
    await this.reviewer(request);
    if (status && !isApprovalStatus(status))
      throw new BadRequestException('status is invalid');
    return this.catalog.listAdminOptions(
      status as CatalogApprovalStatus | undefined,
    );
  }

  @Patch('catalog/options/:kind/:code')
  async reviewOption(
    @Param('kind') kind: string,
    @Param('code') code: string,
    @Body() body: ReviewCatalogBody,
    @Req() request: Request,
  ) {
    await this.reviewer(request);
    if (!isCatalogKind(kind)) throw new BadRequestException('kind is invalid');
    if (!isApprovalStatus(body.approvalStatus))
      throw new BadRequestException('approvalStatus is invalid');
    const option = await this.catalog.reviewOption(
      kind,
      code,
      body.approvalStatus,
    );
    if (!option) throw new BadRequestException('catalog option not found');
    return option;
  }

  @Get('exam-targets')
  async examTargets(@Query('goal') goal = '') {
    return {
      items: await this.read(
        () => this.catalog.examTargets(goal),
        () => getExamTargets(goal),
      ),
    };
  }

  @Get('courses')
  async courses(@Query('level') level?: string) {
    return {
      items: await this.read(
        () => this.catalog.courses(level as 'tecnico' | 'superior' | undefined),
        () => getCourses(level),
      ),
    };
  }

  @Get('concurso-grades')
  async concursoGrades() {
    return {
      items: await this.read(
        () => this.catalog.concursoGrades(),
        getConcursoGrades,
      ),
    };
  }

  @Get('enem-subjects')
  async enemSubjects() {
    return {
      items: await this.read(
        () => this.catalog.enemSubjects(),
        getEnemSubjects,
      ),
    };
  }

  private async read<T>(
    query: () => Promise<T>,
    fallback: () => T,
  ): Promise<T> {
    if (!this.catalog.available) return fallback();
    try {
      return await query();
    } catch {
      throw new ServiceUnavailableException('catalog is unavailable');
    }
  }

  private async reviewer(request: Request): Promise<void> {
    if (!this.catalog.available || !this.auth.available)
      throw new ServiceUnavailableException('database is not configured');
    const token =
      request.headers.cookie
        ?.split(';')
        .find((item) => item.trim().startsWith('apex_session='))
        ?.trim()
        .slice('apex_session='.length) || '';
    const context = await this.auth.findByToken(token);
    if (!context) throw new BadRequestException('no active session');
    if (context.user.role !== 'ADMIN' && context.user.role !== 'REVIEWER')
      throw new ForbiddenException('reviewer role required');
  }
}

function isApprovalStatus(value: unknown): value is CatalogApprovalStatus {
  return value === 'DRAFT' || value === 'APPROVED' || value === 'ARCHIVED';
}

function isCatalogKind(value: string): boolean {
  return (
    value === 'EXAM_TARGET' || value === 'COURSE' || value === 'CONCURSO_GRADE'
  );
}
