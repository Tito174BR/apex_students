import type { Pool, PoolClient } from 'pg';
import {
  decideNextActivity,
  type StudyDecision,
  type StudySignals,
} from '../../core/study/study-decision.js';
import {
  validateSessionTransition,
  type SessionStatus,
} from '../../core/session/session-state.js';

export interface StudySession {
  id: string;
  objectiveId: string;
  status: SessionStatus;
  startedAt: string;
  endedAt: string | null;
  lastActivityAt: string;
  version: number;
}

export interface StudyObjective {
  id: string;
  name: string;
  targetDate: string | null;
  priority: number;
}

export interface StudyActivity {
  id: string;
  conceptId: string | null;
  type: string;
  sequence: number;
  policy: string;
  reason: string;
  confidence: number | null;
  payload: Record<string, unknown>;
  completedAt: string | null;
}

export interface ActivityInput {
  conceptId?: string | null;
  type: string;
  policy: string;
  reason: string;
  confidence?: number | null;
  payload?: Record<string, unknown>;
}

export interface GeneratedActivity {
  activity: StudyActivity;
  decision: StudyDecision;
}

export interface SessionCheckpoint {
  id: string;
  sequence: number;
  state: Record<string, unknown>;
  createdAt: string;
}

export interface AttemptInput {
  answer: Record<string, unknown>;
  correct?: boolean;
  score: number;
  latencyMs?: number;
  hintCount?: number;
}

export interface ConceptState {
  conceptId: string;
  mastery: number;
  retention: number;
  confidence: number;
  evidenceCount: number;
  nextReviewAt: string;
}

export interface StudyProgress {
  conceptId: string;
  conceptName: string;
  topicName: string;
  mastery: number;
  retention: number;
  confidence: number;
  evidenceCount: number;
  nextReviewAt: string | null;
}

export interface AttemptResult {
  id: string;
  conceptState: ConceptState;
}

export class SessionRepository {
  constructor(private readonly pool: Pool | null) {}

  get available(): boolean {
    return this.pool !== null;
  }

  async start(studentId: string, objectiveId: string): Promise<StudySession> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<SessionRow>(
        `INSERT INTO learning.study_sessions (student_id, student_objective_id)
         SELECT student_id, id
         FROM learning.student_objectives
         WHERE id = $1 AND student_id = $2 AND active
         RETURNING id, student_objective_id, status, started_at, ended_at,
                   last_activity_at, version`,
        [objectiveId, studentId],
      );
      if (!result.rows[0]) throw new Error('objective not found');
      return toSession(result.rows[0]);
    });
  }

  async findActive(studentId: string): Promise<StudySession | null> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<SessionRow>(
        `SELECT id, student_objective_id, status, started_at, ended_at,
                last_activity_at, version
         FROM learning.study_sessions
         WHERE student_id = $1 AND status = 'ACTIVE'
         ORDER BY last_activity_at DESC
         LIMIT 1`,
        [studentId],
      );
      return result.rows[0] ? toSession(result.rows[0]) : null;
    });
  }

  async listObjectives(studentId: string): Promise<StudyObjective[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<StudyObjectiveRow>(
        `SELECT so.id, o.name, so.target_date, so.priority
         FROM learning.student_objectives so
         JOIN learning.objectives o ON o.id = so.objective_id
         WHERE so.student_id = $1 AND so.active
         ORDER BY so.priority DESC, o.name`,
        [studentId],
      );
      return result.rows.map(toObjective);
    });
  }

  async listProgress(studentId: string): Promise<StudyProgress[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<StudyProgressRow>(
        `SELECT state.concept_id, concept.name AS concept_name, topic.name AS topic_name,
                state.mastery, state.retention, state.confidence,
                state.evidence_count, state.next_review_at
         FROM cognition.student_concept_state state
         JOIN catalog.concepts concept ON concept.id = state.concept_id
         JOIN catalog.topics topic ON topic.id = concept.topic_id
         WHERE state.student_id = $1
         ORDER BY state.next_review_at NULLS FIRST, state.mastery, concept.name`,
        [studentId],
      );
      return result.rows.map((row) => ({
        conceptId: row.concept_id,
        conceptName: row.concept_name,
        topicName: row.topic_name,
        mastery: Number(row.mastery),
        retention: Number(row.retention),
        confidence: Number(row.confidence),
        evidenceCount: Number(row.evidence_count),
        nextReviewAt: row.next_review_at,
      }));
    });
  }

  async listActivities(
    studentId: string,
    sessionId: string,
  ): Promise<StudyActivity[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<StudyActivityRow>(
        `SELECT a.id, a.concept_id, a.type, a.sequence, a.policy, a.reason,
                a.confidence, a.payload, a.completed_at
         FROM learning.activities a
         JOIN learning.study_sessions s ON s.id = a.session_id
         WHERE a.session_id = $1 AND s.student_id = $2
         ORDER BY a.sequence`,
        [sessionId, studentId],
      );
      return result.rows.map(toActivity);
    });
  }

  async createActivity(
    studentId: string,
    sessionId: string,
    input: ActivityInput,
  ): Promise<StudyActivity> {
    return this.withServiceContext(async (client) => {
      const session = await client.query<{ id: string }>(
        `SELECT id FROM learning.study_sessions
         WHERE id = $1 AND student_id = $2 AND status IN ('ACTIVE', 'PAUSED')
         FOR UPDATE`,
        [sessionId, studentId],
      );
      if (!session.rows[0]) throw new Error('session not found');

      const result = await client.query<StudyActivityRow>(
        `INSERT INTO learning.activities
          (session_id, concept_id, type, sequence, policy, reason, confidence, payload)
         SELECT $1, $2, $3::learning.activity_type,
                COALESCE(MAX(sequence), 0) + 1, $4, $5, $6, $7::jsonb
         FROM learning.activities
         WHERE session_id = $1
         RETURNING id, concept_id, type, sequence, policy, reason,
                   confidence, payload, completed_at`,
        [
          sessionId,
          input.conceptId || null,
          input.type,
          input.policy,
          input.reason,
          input.confidence ?? null,
          JSON.stringify(input.payload || {}),
        ],
      );
      await client.query(
        `UPDATE learning.study_sessions
         SET last_activity_at = now(), version = version + 1, updated_at = now()
         WHERE id = $1`,
        [sessionId],
      );
      return toActivity(result.rows[0]);
    });
  }

  async generateNextActivity(
    studentId: string,
    sessionId: string,
    signals: StudySignals,
    conceptId?: string | null,
  ): Promise<GeneratedActivity> {
    return this.withServiceContext(async (client) => {
      const evidence = conceptId
        ? await client.query<{ total: string | number }>(
            `SELECT coalesce(sum(evidence_count), 0) AS total
             FROM cognition.misconceptions
             WHERE student_id = $1 AND concept_id = $2 AND status = 'CONFIRMED'`,
            [studentId, conceptId],
          )
        : null;
      const effectiveSignals = {
        ...signals,
        ...(evidence
          ? { misconceptionCount: Number(evidence.rows[0]?.total ?? 0) }
          : {}),
      };
      const decision = decideNextActivity(effectiveSignals);
      return this.appendGeneratedActivity(
        client,
        studentId,
        sessionId,
        decision,
        effectiveSignals,
        conceptId,
      );
    });
  }

  async generateNextActivityFromState(
    studentId: string,
    sessionId: string,
  ): Promise<GeneratedActivity> {
    return this.withServiceContext(async (client) => {
      const target = await client.query<AdaptiveTargetRow>(
        `SELECT concept.id AS concept_id,
                COALESCE(state.mastery, 0) AS mastery,
                COALESCE(state.retention, 0) AS retention,
                COALESCE(state.next_review_at <= now(), false) AS review_due,
                COALESCE(SUM(misconception.evidence_count) FILTER (
                  WHERE misconception.status = 'CONFIRMED'
                ), 0)::integer AS misconception_count
         FROM catalog.concepts concept
         LEFT JOIN cognition.student_concept_state state
           ON state.concept_id = concept.id AND state.student_id = $1
         LEFT JOIN cognition.misconceptions misconception
           ON misconception.concept_id = concept.id AND misconception.student_id = $1
         WHERE concept.active
         GROUP BY concept.id, state.mastery, state.retention, state.next_review_at
         ORDER BY COALESCE(state.next_review_at <= now(), false) DESC,
                  COALESCE(state.mastery, 0), COALESCE(state.retention, 0), concept.name
         LIMIT 1`,
        [studentId],
      );
      const row = target.rows[0];
      if (!row) throw new Error('no active concepts found');
      const signals: StudySignals = {
        mastery: Number(row.mastery),
        retention: Number(row.retention),
        prerequisiteMastery: 1,
        misconceptionCount: Number(row.misconception_count),
        reviewDue: row.review_due,
      };
      const decision = decideNextActivity(signals);
      return this.appendGeneratedActivity(
        client,
        studentId,
        sessionId,
        decision,
        signals,
        row.concept_id,
      );
    });
  }

  async checkpoint(
    studentId: string,
    sessionId: string,
    state: Record<string, unknown>,
  ): Promise<SessionCheckpoint> {
    return this.withServiceContext(async (client) => {
      const session = await client.query<{ id: string }>(
        `SELECT id FROM learning.study_sessions
         WHERE id = $1 AND student_id = $2 AND status IN ('ACTIVE', 'PAUSED')
         FOR UPDATE`,
        [sessionId, studentId],
      );
      if (!session.rows[0]) throw new Error('session not found');

      const result = await client.query<CheckpointRow>(
        `INSERT INTO learning.session_checkpoints (session_id, sequence, state)
         SELECT $1, COALESCE(MAX(sequence), 0) + 1, $2::jsonb
         FROM learning.session_checkpoints
         WHERE session_id = $1
         RETURNING id, sequence, state, created_at`,
        [sessionId, JSON.stringify(state)],
      );
      await client.query(
        `UPDATE learning.study_sessions
         SET last_activity_at = now(), version = version + 1, updated_at = now()
         WHERE id = $1`,
        [sessionId],
      );
      return toCheckpoint(result.rows[0]);
    });
  }

  async transition(
    studentId: string,
    sessionId: string,
    to: SessionStatus,
  ): Promise<StudySession | null> {
    return this.withServiceContext(async (client) => {
      const current = await client.query<SessionRow>(
        `SELECT id, student_objective_id, status, started_at, ended_at,
                last_activity_at, version
         FROM learning.study_sessions
         WHERE id = $1 AND student_id = $2
         FOR UPDATE`,
        [sessionId, studentId],
      );
      const session = current.rows[0];
      if (!session) return null;
      if (!validateSessionTransition(session.status, to).allowed) {
        throw new Error(
          `invalid session transition: ${session.status} -> ${to}`,
        );
      }

      const result = await client.query<SessionRow>(
        `UPDATE learning.study_sessions
         SET status = $2,
             ended_at = CASE WHEN $2 IN ('COMPLETED', 'ABANDONED', 'ARCHIVED')
                             THEN now() ELSE NULL END,
             last_activity_at = now(), version = version + 1, updated_at = now()
         WHERE id = $1
         RETURNING id, student_objective_id, status, started_at, ended_at,
                   last_activity_at, version`,
        [sessionId, to],
      );
      return toSession(result.rows[0]);
    });
  }

  async recordAttempt(
    studentId: string,
    sessionId: string,
    activityId: string,
    input: AttemptInput,
  ): Promise<AttemptResult> {
    return this.withServiceContext(async (client) => {
      const activity = await client.query<{ concept_id: string | null }>(
        `SELECT a.concept_id
         FROM learning.activities a
         JOIN learning.study_sessions s ON s.id = a.session_id
         WHERE a.id = $1 AND a.session_id = $2 AND s.student_id = $3
           AND s.status IN ('ACTIVE', 'PAUSED')`,
        [activityId, sessionId, studentId],
      );
      const conceptId = activity.rows[0]?.concept_id;
      if (!conceptId) throw new Error('activity or concept not found');

      const attempt = await client.query<{ id: string }>(
        `INSERT INTO learning.attempts
          (activity_id, student_id, answer, correct, score, latency_ms, hint_count)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7)
         RETURNING id`,
        [
          activityId,
          studentId,
          JSON.stringify(input.answer),
          input.correct ?? null,
          input.score,
          input.latencyMs ?? null,
          input.hintCount ?? 0,
        ],
      );
      const state = await client.query<ConceptStateRow>(
        `INSERT INTO cognition.student_concept_state
          (student_id, concept_id, mastery, retention, confidence,
           evidence_count, last_evidence_at, next_review_at)
         VALUES ($1, $2, $3, $3, 0.5, 1, now(),
                 now() + CASE WHEN $3 >= 0.8
                              THEN interval '7 days' ELSE interval '1 day' END)
         ON CONFLICT (student_id, concept_id) DO UPDATE SET
           mastery = greatest(0, least(1,
             cognition.student_concept_state.mastery * 0.8 + EXCLUDED.mastery * 0.2)),
           retention = greatest(0, least(1,
             cognition.student_concept_state.retention * 0.7 + EXCLUDED.retention * 0.3)),
           confidence = greatest(0, least(1,
             cognition.student_concept_state.confidence + 0.05)),
           evidence_count = cognition.student_concept_state.evidence_count + 1,
           last_evidence_at = now(),
           next_review_at = EXCLUDED.next_review_at,
           updated_at = now()
         RETURNING concept_id, mastery, retention, confidence,
                   evidence_count, next_review_at`,
        [studentId, conceptId, input.score],
      );
      await client.query(
        `UPDATE learning.study_sessions
         SET last_activity_at = now(), version = version + 1, updated_at = now()
         WHERE id = $1`,
        [sessionId],
      );
      return {
        id: attempt.rows[0].id,
        conceptState: toConceptState(state.rows[0]),
      };
    });
  }

  private async appendGeneratedActivity(
    client: PoolClient,
    studentId: string,
    sessionId: string,
    decision: StudyDecision,
    signals: StudySignals,
    conceptId?: string | null,
  ): Promise<GeneratedActivity> {
    const session = await client.query<{ id: string }>(
      `SELECT id FROM learning.study_sessions
       WHERE id = $1 AND student_id = $2 AND status IN ('ACTIVE', 'PAUSED')
       FOR UPDATE`,
      [sessionId, studentId],
    );
    if (!session.rows[0]) throw new Error('session not found');

    const activity = await client.query<StudyActivityRow>(
      `INSERT INTO learning.activities
        (session_id, concept_id, type, sequence, policy, reason, confidence)
       SELECT $1, $2, $3::learning.activity_type,
              COALESCE(MAX(sequence), 0) + 1, $4, $5, $6
       FROM learning.activities
       WHERE session_id = $1
       RETURNING id, concept_id, type, sequence, policy, reason,
                 confidence, payload, completed_at`,
      [
        sessionId,
        conceptId || null,
        decision.activity,
        decision.policy,
        decision.reason,
        decision.confidence,
      ],
    );
    await client.query(
      `INSERT INTO cognition.decisions
        (student_id, session_id, decision_type, decision, reason, policy,
         confidence, evidence)
       VALUES ($1, $2, 'NEXT_ACTIVITY', $3::jsonb, $4, $5, $6, $7::jsonb)`,
      [
        studentId,
        sessionId,
        JSON.stringify(decision),
        decision.reason,
        decision.policy,
        decision.confidence,
        JSON.stringify([signals]),
      ],
    );
    await client.query(
      `UPDATE learning.study_sessions
       SET last_activity_at = now(), version = version + 1, updated_at = now()
       WHERE id = $1`,
      [sessionId],
    );
    return { activity: toActivity(activity.rows[0]), decision };
  }

  private async withServiceContext<T>(
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    if (!this.pool) throw new Error('database is not configured');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('app.current_role', 'SERVICE', true)",
      );
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

interface SessionRow {
  id: string;
  student_objective_id: string;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  last_activity_at: string;
  version: number;
}

interface StudyObjectiveRow {
  id: string;
  name: string;
  target_date: string | null;
  priority: number;
}

interface StudyProgressRow {
  concept_id: string;
  concept_name: string;
  topic_name: string;
  mastery: number | string;
  retention: number | string;
  confidence: number | string;
  evidence_count: number | string;
  next_review_at: string | null;
}

interface AdaptiveTargetRow {
  concept_id: string;
  mastery: number | string;
  retention: number | string;
  review_due: boolean;
  misconception_count: number | string;
}

interface StudyActivityRow {
  id: string;
  concept_id: string | null;
  type: string;
  sequence: number;
  policy: string;
  reason: string;
  confidence: number | null;
  payload: Record<string, unknown>;
  completed_at: string | null;
}

interface CheckpointRow {
  id: string;
  sequence: number;
  state: Record<string, unknown>;
  created_at: string;
}

interface ConceptStateRow {
  concept_id: string;
  mastery: number;
  retention: number;
  confidence: number;
  evidence_count: number;
  next_review_at: string;
}

function toSession(row: SessionRow): StudySession {
  return {
    id: row.id,
    objectiveId: row.student_objective_id,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    lastActivityAt: row.last_activity_at,
    version: row.version,
  };
}

function toObjective(row: StudyObjectiveRow): StudyObjective {
  return {
    id: row.id,
    name: row.name,
    targetDate: row.target_date,
    priority: row.priority,
  };
}

function toActivity(row: StudyActivityRow): StudyActivity {
  return {
    id: row.id,
    conceptId: row.concept_id,
    type: row.type,
    sequence: row.sequence,
    policy: row.policy,
    reason: row.reason,
    confidence: row.confidence === null ? null : Number(row.confidence),
    payload: row.payload,
    completedAt: row.completed_at,
  };
}

function toCheckpoint(row: CheckpointRow): SessionCheckpoint {
  return {
    id: row.id,
    sequence: row.sequence,
    state: row.state,
    createdAt: row.created_at,
  };
}

function toConceptState(row: ConceptStateRow): ConceptState {
  return {
    conceptId: row.concept_id,
    mastery: Number(row.mastery),
    retention: Number(row.retention),
    confidence: Number(row.confidence),
    evidenceCount: Number(row.evidence_count),
    nextReviewAt: row.next_review_at,
  };
}
