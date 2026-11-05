import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import {
  isSessionStatus,
  validateSessionTransition,
  type SessionStatus,
} from '../../core/session/session-state.js';

interface TransitionRequest {
  from?: SessionStatus;
  to?: SessionStatus;
}

@Controller('sessions')
export class SessionController {
  @Post('transition')
  @HttpCode(200)
  transition(@Body() body: TransitionRequest) {
    if (!isSessionStatus(body.from) || !isSessionStatus(body.to)) {
      throw new BadRequestException(
        'from and to must be valid session statuses',
      );
    }

    return validateSessionTransition(body.from, body.to);
  }
}
