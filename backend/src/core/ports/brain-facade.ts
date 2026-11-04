export interface BrainContextRequest {
  studentId: string;
  objectiveId?: string;
  sessionId?: string;
}

export interface BrainContext {
  observations: readonly string[];
  evidence: readonly string[];
  confidence: number;
}

export interface BrainFacade {
  getContext(request: BrainContextRequest): Promise<BrainContext>;
}
