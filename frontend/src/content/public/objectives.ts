import type { StudyGoal } from '@/stores/onboarding'

// Texto de apresentação das páginas públicas. NÃO é o catálogo: não tem id de
// catálogo, contagem nem promessa de conteúdo pronto. O conteúdo real de cada
// objetivo vem do catálogo aprovado no backend, depois que a pessoa cria a conta.

export type ObjectiveCategory = 'concursos' | 'enem-vestibular' | 'cursos'
export type ObjectiveTone = 'blue' | 'sun' | 'orange' | 'mint'

export interface PublicObjective {
  slug: string
  title: string
  category: ObjectiveCategory
  tone: ObjectiveTone
  /** Valor de GOAL_OPTIONS usado para pré-preencher o cadastro. */
  goal: StudyGoal
  /** O que a pessoa faz no app com este objetivo. Uma frase, sem prometer edital. */
  blurb: string
  tags: string[]
  icon: string
  popular?: boolean
}

export const OBJECTIVE_CATEGORIES: { id: ObjectiveCategory; label: string; icon: string }[] = [
  { id: 'concursos', label: 'Concursos', icon: 'bi-bank' },
  { id: 'enem-vestibular', label: 'ENEM e vestibulares', icon: 'bi-mortarboard' },
  { id: 'cursos', label: 'Cursos', icon: 'bi-journal-medical' },
]

const PLAN_TEXT =
  'Estude em sessões guiadas, tire dúvidas com o tutor socrático e acompanhe o domínio por conceito.'

export const PUBLIC_OBJECTIVES: PublicObjective[] = [
  {
    slug: 'tecnico-judiciario',
    title: 'Técnico Judiciário',
    category: 'concursos',
    tone: 'blue',
    goal: 'concurso',
    blurb: PLAN_TEXT,
    tags: ['TJ', 'TRT', 'TRF', 'TRE'],
    icon: 'bi-bank2',
    popular: true,
  },
  {
    slug: 'analista-judiciario',
    title: 'Analista Judiciário',
    category: 'concursos',
    tone: 'blue',
    goal: 'concurso',
    blurb: PLAN_TEXT,
    tags: ['TJ', 'TRT', 'TRF', 'TRE'],
    icon: 'bi-briefcase',
    popular: true,
  },
  {
    slug: 'tse-unificado',
    title: 'TSE Unificado',
    category: 'concursos',
    tone: 'blue',
    goal: 'concurso',
    blurb: PLAN_TEXT,
    tags: ['TSE', 'TRE', 'Justiça Eleitoral'],
    icon: 'bi-check2-square',
    popular: true,
  },
  {
    slug: 'analista-de-sistemas',
    title: 'Analista de Sistemas / TI',
    category: 'concursos',
    tone: 'blue',
    goal: 'concurso',
    blurb: PLAN_TEXT,
    tags: ['Tecnologia da informação', 'Programação', 'Banco de dados'],
    icon: 'bi-cpu',
    popular: true,
  },
  {
    slug: 'carreiras-bancarias',
    title: 'Carreiras bancárias',
    category: 'concursos',
    tone: 'blue',
    goal: 'concurso',
    blurb: PLAN_TEXT,
    tags: ['Banco do Brasil', 'Caixa'],
    icon: 'bi-cash-coin',
  },
  {
    slug: 'inss',
    title: 'INSS: Técnico do Seguro Social',
    category: 'concursos',
    tone: 'blue',
    goal: 'concurso',
    blurb: PLAN_TEXT,
    tags: ['INSS', 'Previdência'],
    icon: 'bi-shield-check',
  },
  {
    slug: 'carreiras-policiais',
    title: 'Carreiras policiais',
    category: 'concursos',
    tone: 'blue',
    goal: 'concurso',
    blurb: PLAN_TEXT,
    tags: ['PF', 'PRF', 'Polícia Civil'],
    icon: 'bi-person-badge',
  },
  {
    slug: 'enfermeiro-concurso',
    title: 'Enfermeiro em concurso público',
    category: 'concursos',
    tone: 'blue',
    goal: 'concurso',
    blurb: PLAN_TEXT,
    tags: ['Saúde', 'SUS', 'Hospitais'],
    icon: 'bi-heart-pulse',
  },
  {
    slug: 'enem',
    title: 'ENEM',
    category: 'enem-vestibular',
    tone: 'sun',
    goal: 'enem',
    blurb: PLAN_TEXT,
    tags: ['Redação', 'Matemática', 'Linguagens', 'Ciências'],
    icon: 'bi-mortarboard',
    popular: true,
  },
  {
    slug: 'vestibulares',
    title: 'FUVEST, UNICAMP e UNESP',
    category: 'enem-vestibular',
    tone: 'orange',
    goal: 'vestibular',
    blurb: PLAN_TEXT,
    tags: ['FUVEST', 'UNICAMP', 'UNESP'],
    icon: 'bi-journal-bookmark',
  },
  {
    slug: 'enfermagem',
    title: 'Enfermagem',
    category: 'cursos',
    tone: 'mint',
    goal: 'faculdade-pos',
    blurb: PLAN_TEXT,
    tags: ['Graduação', 'Saúde'],
    icon: 'bi-bandaid',
    popular: true,
  },
  {
    slug: 'biomedicina',
    title: 'Biomedicina',
    category: 'cursos',
    tone: 'mint',
    goal: 'faculdade-pos',
    blurb: PLAN_TEXT,
    tags: ['Graduação', 'Saúde'],
    icon: 'bi-virus',
    popular: true,
  },
  {
    slug: 'medicina',
    title: 'Medicina',
    category: 'cursos',
    tone: 'mint',
    goal: 'faculdade-pos',
    blurb: PLAN_TEXT,
    tags: ['Graduação', 'Saúde'],
    icon: 'bi-heart-pulse-fill',
  },
  {
    slug: 'direito',
    title: 'Direito',
    category: 'cursos',
    tone: 'mint',
    goal: 'faculdade-pos',
    blurb: PLAN_TEXT,
    tags: ['Graduação', 'OAB'],
    icon: 'bi-hammer',
  },
  {
    slug: 'psicologia',
    title: 'Psicologia',
    category: 'cursos',
    tone: 'mint',
    goal: 'faculdade-pos',
    blurb: PLAN_TEXT,
    tags: ['Graduação'],
    icon: 'bi-chat-heart',
  },
  {
    slug: 'engenharias',
    title: 'Engenharias',
    category: 'cursos',
    tone: 'mint',
    goal: 'faculdade-pos',
    blurb: PLAN_TEXT,
    tags: ['Civil', 'Elétrica', 'Computação'],
    icon: 'bi-rulers',
  },
]

export const popularObjectives = (): PublicObjective[] =>
  PUBLIC_OBJECTIVES.filter((objective) => objective.popular)

const normalize = (value: string): string =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** Filtra por categoria e por busca em título e tags (sem acento, sem caixa). */
export function filterObjectives(
  list: readonly PublicObjective[],
  filter: { category?: ObjectiveCategory | null; search?: string },
): PublicObjective[] {
  const query = normalize(filter.search ?? '')
  return list.filter((objective) => {
    if (filter.category && objective.category !== filter.category) return false
    if (!query) return true
    return [objective.title, ...objective.tags].some((text) => normalize(text).includes(query))
  })
}

/** Link do cadastro já com o objetivo escolhido (o onboarding valida o valor). */
export const startLink = (goal: StudyGoal): string => `/comecar?objetivo=${goal}`
