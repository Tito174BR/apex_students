import { Injectable } from '@nestjs/common';
import { ExamBlueprint } from '../../core/exam/exam-blueprint.js';

@Injectable()
export class ExamService {
  private readonly enem2026 = new ExamBlueprint({
    exam: 'ENEM',
    edition: 2026,
    officialSource: 'PENDING_OFFICIAL_SOURCE_REGISTRATION',
    allowedSubjects: [
      'Linguagens',
      'Matemática',
      'Ciências Humanas',
      'Ciências da Natureza',
      'Redação',
    ],
  });

  validateSubject(subject: string) {
    return this.enem2026.validateSubject(subject);
  }
}
