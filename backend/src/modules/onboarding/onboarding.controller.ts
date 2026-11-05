import { Controller, Get, Query } from '@nestjs/common';
import {
  getConcursoGrades,
  getCourses,
  getEnemSubjects,
  getExamTargets,
} from './onboarding.catalog.js';

@Controller('onboarding')
export class OnboardingController {
  @Get('exam-targets')
  examTargets(@Query('goal') goal = '') {
    return { items: getExamTargets(goal) };
  }

  @Get('courses')
  courses(@Query('level') level?: string) {
    return { items: getCourses(level) };
  }

  @Get('concurso-grades')
  concursoGrades() {
    return { items: getConcursoGrades() };
  }

  @Get('enem-subjects')
  enemSubjects() {
    return { items: getEnemSubjects() };
  }
}
