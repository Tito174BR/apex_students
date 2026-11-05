export interface ExamBlueprintProps {
  exam: string;
  edition: number;
  officialSource: string;
  allowedSubjects: readonly string[];
}

export interface SubjectValidation {
  allowed: boolean;
  reason: 'SUBJECT_ALLOWED' | 'SUBJECT_OUTSIDE_BLUEPRINT';
  blueprint: Pick<ExamBlueprintProps, 'exam' | 'edition' | 'officialSource'>;
}

export class ExamBlueprint {
  private readonly allowedSubjects: ReadonlySet<string>;

  constructor(private readonly props: ExamBlueprintProps) {
    if (!props.exam.trim() || !props.officialSource.trim()) {
      throw new Error('Exam and official source are required');
    }

    this.allowedSubjects = new Set(props.allowedSubjects.map(normalizeSubject));
  }

  validateSubject(subject: string): SubjectValidation {
    const allowed = this.allowedSubjects.has(normalizeSubject(subject));

    return {
      allowed,
      reason: allowed ? 'SUBJECT_ALLOWED' : 'SUBJECT_OUTSIDE_BLUEPRINT',
      blueprint: {
        exam: this.props.exam,
        edition: this.props.edition,
        officialSource: this.props.officialSource,
      },
    };
  }
}

function normalizeSubject(subject: string): string {
  return subject.trim().toLocaleLowerCase('pt-BR');
}
