import { Controller, Get } from '@nestjs/common';

@Controller()
export class SystemController {
  @Get('health')
  health() {
    return { status: 'ok', service: 'app-estudantes-api', apiVersion: 'v1' };
  }

  @Get('system/context')
  context() {
    return {
      product: 'Kairya',
      architecture: 'modular-monolith',
      apiVersion: 'v1',
      capabilities: [
        'exam-subject-validation',
        'study-next-activity',
        'session-transition',
        'ai-tutor-chat',
      ],
    };
  }
}
