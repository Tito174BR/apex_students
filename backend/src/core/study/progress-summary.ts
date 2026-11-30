// Resumo de progresso do estudante a partir do histórico de sessões
// concluídas e do progresso por assunto: totais, sequência de dias,
// atividade diária (heatmap) e domínio por disciplina. Regra pura.
//
// Datas são agrupadas pelo dia LOCAL do estudante: quem chama informa o
// deslocamento do fuso (minutos a somar ao UTC; Brasília = -180).

import type { TopicProgress, TopicStatus } from './topic-progress.js';

export interface SessionRecord {
  topicId: string;
  disciplineId: string;
  discipline: string;
  completedAt: string;
  minutes: number;
  correct: number;
  total: number;
  /** Registros antigos podem não ter este campo. */
  guessed?: number;
}

export interface ProgressSummaryInput {
  history: readonly SessionRecord[];
  progress: readonly (TopicProgress & {
    disciplineId: string;
    discipline: string;
  })[];
  now: string;
  timezoneOffsetMinutes: number;
  /** Quantos dias o heatmap cobre (terminando hoje). */
  days?: number;
}

export interface DailyActivity {
  date: string; // AAAA-MM-DD local
  minutes: number;
  sessions: number;
}

export interface DisciplineMastery {
  disciplineId: string;
  discipline: string;
  /** Média do domínio dos assuntos estudados da disciplina (0–1). */
  mastery: number;
  topics: number;
}

export interface ProgressSummary {
  totalMinutes: number;
  sessions: number;
  /** Questões resolvidas no total. */
  questions: number;
  /** Acerto nas questões (0–1); null se nenhuma questão foi registrada. */
  accuracy: number | null;
  currentStreak: number;
  bestStreak: number;
  activeDays: number;
  daily: DailyActivity[];
  byDiscipline: DisciplineMastery[];
  statusCounts: Record<TopicStatus, number>;
}

export const DEFAULT_HEATMAP_DAYS = 112; // 16 semanas
export const MAX_HEATMAP_DAYS = 371; // 53 semanas
const DAY_MS = 86_400_000;

export function summarizeProgress(
  input: ProgressSummaryInput,
): ProgressSummary {
  const now = Date.parse(input.now);
  if (Number.isNaN(now)) throw new Error('now must be an ISO date');
  const offset = input.timezoneOffsetMinutes;
  if (!Number.isInteger(offset) || Math.abs(offset) > 14 * 60) {
    throw new Error('timezoneOffsetMinutes must be an integer within ±840');
  }
  const days = input.days ?? DEFAULT_HEATMAP_DAYS;
  if (!Number.isInteger(days) || days < 1 || days > MAX_HEATMAP_DAYS) {
    throw new Error(
      `days must be an integer between 1 and ${MAX_HEATMAP_DAYS}`,
    );
  }
  for (const record of input.history) assertRecord(record);

  const localDay = (iso: string) =>
    new Date(Date.parse(iso) + offset * 60_000).toISOString().slice(0, 10);
  const today = localDay(input.now);

  // Atividade por dia local.
  const byDay = new Map<string, DailyActivity>();
  for (const record of input.history) {
    const date = localDay(record.completedAt);
    const day = byDay.get(date) ?? { date, minutes: 0, sessions: 0 };
    day.minutes += record.minutes;
    day.sessions += 1;
    byDay.set(date, day);
  }

  const daily: DailyActivity[] = [];
  const todayMs = Date.parse(`${today}T00:00:00.000Z`);
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(todayMs - i * DAY_MS).toISOString().slice(0, 10);
    daily.push(byDay.get(date) ?? { date, minutes: 0, sessions: 0 });
  }

  // Sequência atual: conta dias seguidos com estudo terminando hoje — ou
  // ontem, porque o dia de hoje ainda não acabou.
  const active = new Set(byDay.keys());
  const dayBefore = (date: string) =>
    new Date(Date.parse(`${date}T00:00:00.000Z`) - DAY_MS)
      .toISOString()
      .slice(0, 10);
  let cursor = active.has(today) ? today : dayBefore(today);
  let currentStreak = 0;
  while (active.has(cursor)) {
    currentStreak += 1;
    cursor = dayBefore(cursor);
  }

  let bestStreak = 0;
  let run = 0;
  let previous: string | null = null;
  for (const date of [...active].sort()) {
    run = previous !== null && dayBefore(date) === previous ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    previous = date;
  }

  const questions = input.history.reduce((sum, r) => sum + r.total, 0);
  const correct = input.history.reduce(
    (sum, r) => sum + r.correct - (r.guessed ?? 0),
    0,
  );

  // Domínio por disciplina: só assuntos já estudados entram na média.
  const disciplines = new Map<
    string,
    { discipline: string; sum: number; topics: number }
  >();
  const statusCounts: Record<TopicStatus, number> = {
    NOT_STARTED: 0,
    LEARNING: 0,
    REVIEWING: 0,
    MASTERED: 0,
  };
  for (const p of input.progress) {
    statusCounts[p.status] += 1;
    if (p.sessions === 0) continue;
    const entry = disciplines.get(p.disciplineId) ?? {
      discipline: p.discipline,
      sum: 0,
      topics: 0,
    };
    entry.sum += p.mastery;
    entry.topics += 1;
    disciplines.set(p.disciplineId, entry);
  }

  return {
    totalMinutes: input.history.reduce((sum, r) => sum + r.minutes, 0),
    sessions: input.history.length,
    questions,
    accuracy:
      questions > 0 ? Math.round((correct / questions) * 100) / 100 : null,
    currentStreak,
    bestStreak,
    activeDays: active.size,
    daily,
    byDiscipline: [...disciplines.entries()]
      .map(([disciplineId, d]) => ({
        disciplineId,
        discipline: d.discipline,
        mastery: Math.round((d.sum / d.topics) * 100) / 100,
        topics: d.topics,
      }))
      .sort((a, b) => b.mastery - a.mastery),
    statusCounts,
  };
}

function assertRecord(record: SessionRecord): void {
  if (Number.isNaN(Date.parse(record.completedAt))) {
    throw new Error('completedAt must be an ISO date');
  }
  if (!Number.isFinite(record.minutes) || record.minutes < 0) {
    throw new Error('minutes must be a non-negative number');
  }
  if (
    !Number.isInteger(record.total) ||
    !Number.isInteger(record.correct) ||
    record.correct < 0 ||
    record.correct > record.total
  ) {
    throw new Error('correct must be an integer between 0 and total');
  }
  if (
    record.guessed !== undefined &&
    (!Number.isInteger(record.guessed) ||
      record.guessed < 0 ||
      record.guessed > record.correct)
  ) {
    throw new Error('guessed must be an integer between 0 and correct');
  }
}
