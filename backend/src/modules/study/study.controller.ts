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
import {
  forecastRetention,
  type RetentionForecastInput,
} from '../../core/study/retention-forecast.js';

@Controller('study')
export class StudyController {
  @Post('retention-forecast')
  @HttpCode(200)
  retentionForecast(@Body() body: Partial<RetentionForecastInput>) {
    if (!hasRetentionForecastInput(body)) {
      throw new BadRequestException('invalid retention forecast input');
    }

    try {
      return forecastRetention(body);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error
          ? error.message
          : 'invalid retention forecast input',
      );
    }
  }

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

function hasRetentionForecastInput(
  value: Partial<RetentionForecastInput>,
): value is RetentionForecastInput {
  return (
    typeof value.mastery === 'number' &&
    typeof value.retention === 'number' &&
    typeof value.daysUntilGoal === 'number'
  );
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
