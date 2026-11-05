import { api } from '@/lib/api'
import type { CatalogOption, CourseLevel, SubjectTopics } from '@/types/api'

// Catálogos (cursos, provas-alvo, grades de concurso, matérias do ENEM) vêm
// de um mock no backend pra não pesar o bundle do front com essas listas.
// Uma vez buscado, o resultado fica em cache no localStorage — não precisa
// buscar de novo a cada vez que o usuário passa pela mesma pergunta do
// onboarding.
const CACHE_PREFIX = 'apex-student-catalog:'

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function writeCache<T>(key: string, items: T): void {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(items))
  } catch {
    // localStorage indisponível (modo privado, cota cheia etc.) — segue sem cache
  }
}

async function cached<T>(key: string, fetcher: () => Promise<{ items: T }>): Promise<T> {
  const hit = readCache<T>(key)
  if (hit) return hit
  const { items } = await fetcher()
  writeCache(key, items)
  return items
}

export const onboardingCatalog = {
  examTargets: (goal: string): Promise<CatalogOption[]> =>
    cached(`exam-targets:${goal}`, () => api.getExamTargets(goal)),
  courses: (level: CourseLevel): Promise<CatalogOption[]> =>
    cached(`courses:${level}`, () => api.getCourses(level)),
  concursoGrades: (): Promise<CatalogOption[]> =>
    cached('concurso-grades', () => api.getConcursoGrades()),
  enemSubjects: (): Promise<SubjectTopics[]> =>
    cached('enem-subjects', () => api.getEnemSubjects()),
}
