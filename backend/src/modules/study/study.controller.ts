import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import {
  decideNextActivity,
  type StudySignals,
} from '../../core/study/study-decision.js';

@Controller('study')
export class StudyController {
  @Post('next-activity')
  @HttpCode(200)
  nextActivity(@Body() body: Partial<StudySignals>) {
    if (!hasStudySignals(body)) {
      throw new BadRequestException('invalid study signals');
    }

    try {
      return decideNextActivity(body);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'invalid study signals',
      );
    }
  }
}

function hasStudySignals(value: Partial<StudySignals>): value is StudySignals {
  return (
    typeof value.mastery === 'number' &&
    typeof value.retention === 'number' &&
    typeof value.prerequisiteMastery === 'number' &&
    typeof value.misconceptionCount === 'number' &&
    Number.isInteger(value.misconceptionCount) &&
    value.misconceptionCount >= 0 &&
    typeof value.reviewDue === 'boolean'
  );
}
