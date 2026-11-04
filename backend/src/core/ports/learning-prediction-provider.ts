export interface LearningPredictionInput {
  studentId: string;
  conceptId: string;
  features: Readonly<Record<string, number>>;
}

export interface LearningPrediction {
  score: number;
  confidence: number;
  modelVersion: string;
}

export interface LearningPredictionProvider {
  predict(input: LearningPredictionInput): Promise<LearningPrediction>;
}
