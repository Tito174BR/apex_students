export type StudyActivity =
  | 'LEARN'
  | 'PRACTICE'
  | 'REVIEW'
  | 'REMEDIATE'
  | 'PREREQUISITE_REVIEW'
  | 'ASSESS'
  | 'ADVANCE';

export interface StudySignals {
  mastery: number;
  retention: number;
  prerequisiteMastery: number;
  misconceptionCount: number;
  reviewDue: boolean;
}

export interface StudyDecision {
  activity: StudyActivity;
  reason: string;
  policy: 'KAIRYA_STUDY_V1';
  confidence: number;
}

export function decideNextActivity(signals: StudySignals): StudyDecision {
  assertProbability(signals.mastery, 'mastery');
  assertProbability(signals.retention, 'retention');
  assertProbability(signals.prerequisiteMastery, 'prerequisiteMastery');

  if (signals.prerequisiteMastery < 0.6) {
    return decision(
      'PREREQUISITE_REVIEW',
      'Critical prerequisite mastery is below 60%',
      0.95,
    );
  }

  if (signals.misconceptionCount >= 2) {
    return decision(
      'REMEDIATE',
      'Recurring errors indicate a possible misconception',
      0.9,
    );
  }

  if (signals.reviewDue || signals.retention < 0.55) {
    return decision(
      'REVIEW',
      'Review is due or estimated retention is low',
      0.85,
    );
  }

  if (signals.mastery < 0.4) {
    return decision(
      'LEARN',
      'Current mastery requires concept instruction',
      0.8,
    );
  }

  if (signals.mastery < 0.75) {
    return decision(
      'PRACTICE',
      'Current mastery benefits from deliberate practice',
      0.8,
    );
  }

  return decision('ADVANCE', 'Mastery and retention support progression', 0.8);
}

function decision(
  activity: StudyActivity,
  reason: string,
  confidence: number,
): StudyDecision {
  return { activity, reason, policy: 'KAIRYA_STUDY_V1', confidence };
}

function assertProbability(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${field} must be a number between 0 and 1`);
  }
}
