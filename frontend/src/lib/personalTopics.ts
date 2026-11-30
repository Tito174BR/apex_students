// Assunto pessoal (BR-PERSONAL-001 a 007) no mesmo fluxo de estudo do catálogo: id
// `personal:<uuid>`, aberto em /aprender/personal/<uuid>. O progresso vem do servidor e
// fica fora do rank (BR-PERSONAL-001).
import type { PersonalTopic } from '@/lib/api'
import type { StarterTopic, TopicProgress } from '@/types/api'

export const PERSONAL_DISCIPLINE_ID = 'personal'
export const PERSONAL_DISCIPLINE = 'Assunto pessoal'
const PREFIX = `${PERSONAL_DISCIPLINE_ID}:`

export function isPersonalTopicId(id: string): boolean {
  return id.startsWith(PREFIX)
}

/** `personal:<uuid>` → `<uuid>`. */
export function personalUuid(id: string): string {
  return id.slice(PREFIX.length)
}

export function personalTopicRef(topic: Pick<PersonalTopic, 'id' | 'title'>): StarterTopic {
  return {
    id: `${PREFIX}${topic.id}`,
    topic: topic.title,
    discipline: PERSONAL_DISCIPLINE,
    disciplineId: PERSONAL_DISCIPLINE_ID,
  }
}

export function personalProgress(topic: PersonalTopic): TopicProgress {
  return {
    topicId: `${PREFIX}${topic.id}`,
    status: topic.status,
    mastery: topic.mastery,
    sessions: topic.sessions,
    reviewStage: topic.reviewStage,
    lastStudiedAt: topic.lastStudiedAt,
    nextReviewAt: topic.nextReviewAt,
  }
}

export function personalLearnPath(topic: Pick<PersonalTopic, 'id'>): string {
  return `/aprender/${PERSONAL_DISCIPLINE_ID}/${topic.id}`
}

/** Objetivo único que reúne todo o conteúdo importado/personalizado (tipo `livre`, foco reservado). */
export const PERSONAL_OBJECTIVE_FOCUS = 'conteudo-pessoal'
export const PERSONAL_OBJECTIVE_LABEL = 'Conteúdo personalizado'
/** Tipos do cadastro ("Aprender por conta própria" e "Reforço escolar") que levam ao conteúdo próprio. */
export const PERSONAL_GOALS = ['livre', 'reforco'] as const
export const isPersonalGoal = (goal: string | null | undefined): boolean =>
  PERSONAL_GOALS.includes(goal as (typeof PERSONAL_GOALS)[number])

export const PERSONAL_CONTENT_DEFAULT_NAME = 'Conteúdo pessoal'

export interface PersonalGroup {
  importId: string | null
  key: string
  name: string
  items: PersonalTopic[]
}

/** Um grupo por documento importado (BR-PERSONAL-008); assunto sem documento fica à parte. */
export function groupPersonalTopics(
  topics: readonly PersonalTopic[],
  contents: readonly { importId: string; name: string }[],
): PersonalGroup[] {
  const byImport = new Map<string | null, PersonalTopic[]>()
  for (const topic of topics)
    byImport.set(topic.importId, [...(byImport.get(topic.importId) ?? []), topic])
  return [...byImport].map(([importId, items]) => ({
    importId,
    key: importId ?? 'sem-documento',
    name: contents.find((c) => c.importId === importId)?.name ?? PERSONAL_CONTENT_DEFAULT_NAME,
    items,
  }))
}
