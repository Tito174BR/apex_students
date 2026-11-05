import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import { ExamService } from './exam.service.js';

interface ValidateSubjectRequest {
  subject?: unknown;
}

@Controller('exams')
export class ExamController {
  constructor(private readonly examService: ExamService) {}

  @Post('validate-subject')
  @HttpCode(200)
  validateSubject(@Body() body: ValidateSubjectRequest) {
    if (typeof body.subject !== 'string' || !body.subject.trim()) {
      throw new BadRequestException('subject must be a non-empty string');
    }

    return this.examService.validateSubject(body.subject);
  }
}
