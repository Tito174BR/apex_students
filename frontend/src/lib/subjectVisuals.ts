// Ilustrações das disciplinas nos cards (painel, trilha, busca, feed e
// página de estudo). São SVGs próprios em `assets/subjects/`, gerados por
// `frontend/scripts/gen-subject-art.py` — mesmo estilo para todas, sem
// crédito obrigatório nem hotlink. Para mudar uma arte, edite o script e
// gere de novo.
//
// A imagem é só identificação visual (não ensina nada): disciplinas sem
// arte própria reaproveitam a mais próxima, e alguns assuntos têm uma arte
// mais específica que a da disciplina.

export interface SubjectVisual {
  icon: string
  imageUrl: string
}

const ART = import.meta.glob<string>('../assets/subjects/*.svg', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
})

function art(key: string): string {
  const url = ART[`../assets/subjects/${key}.svg`]
  if (!url) throw new Error(`missing subject art: ${key}`)
  return url
}

const ICONS = {
  matematica: 'bi-calculator',
  geometria: 'bi-triangle',
  calculo: 'bi-graph-up',
  algebra: 'bi-grid-3x3',
  estatistica: 'bi-bar-chart-line',
  financas: 'bi-coin',
  contabilidade: 'bi-journal-text',
  logica: 'bi-diagram-2',
  programacao: 'bi-code-slash',
  dados: 'bi-database',
  redes: 'bi-diagram-3',
  informatica: 'bi-laptop',
  linguagens: 'bi-book',
  literatura: 'bi-feather',
  ingles: 'bi-translate',
  redacao: 'bi-pencil-square',
  historia: 'bi-hourglass-split',
  geografia: 'bi-globe-americas',
  filosofia: 'bi-question-circle',
  sociologia: 'bi-people',
  fisica: 'bi-lightning-charge',
  eletricidade: 'bi-plug',
  quimica: 'bi-droplet-half',
  biologia: 'bi-virus',
  saude: 'bi-heart-pulse',
  direito: 'bi-bank2',
  seguranca: 'bi-cone-striped',
  engenharia: 'bi-gear',
  gestao: 'bi-diagram-3-fill',
  pesquisa: 'bi-search',
  geral: 'bi-journal-bookmark',
} as const

type VisualKey = keyof typeof ICONS

const VISUALS = Object.fromEntries(
  (Object.keys(ICONS) as VisualKey[]).map((key) => [key, { icon: ICONS[key], imageUrl: art(key) }]),
) as Record<VisualKey, SubjectVisual>

// Códigos conhecidos de disciplinas publicadas no catálogo -> arte.
const SUBJECT_ALIASES: Record<string, VisualKey> = {
  matematica: 'matematica',
  'raciocinio-logico': 'logica',
  calculo: 'calculo',
  'algebra-linear': 'algebra',
  'matematica-financeira': 'financas',
  contabilidade: 'contabilidade',
  portugues: 'linguagens',
  literatura: 'literatura',
  ingles: 'ingles',
  redacao: 'redacao',
  quimica: 'quimica',
  bioquimica: 'quimica',
  fisica: 'fisica',
  biologia: 'biologia',
  anatomia: 'saude',
  'fundamentos-enfermagem': 'saude',
  'saude-publica': 'saude',
  'primeiros-socorros': 'saude',
  historia: 'historia',
  geografia: 'geografia',
  topografia: 'geografia',
  filosofia: 'filosofia',
  sociologia: 'sociologia',
  informatica: 'informatica',
  'logica-programacao': 'programacao',
  'desenvolvimento-web': 'programacao',
  'engenharia-software': 'programacao',
  'banco-de-dados': 'dados',
  'redes-computadores': 'redes',
  'infraestrutura-ti': 'redes',
  'direito-constitucional': 'direito',
  'direito-administrativo': 'direito',
  'direito-trabalho': 'direito',
  'legislacao-trabalhista': 'direito',
  'legislacao-servidor': 'direito',
  'metodologia-cientifica': 'pesquisa',
  'seguranca-trabalho': 'seguranca',
  'higiene-ocupacional': 'seguranca',
  'prevencao-incendio': 'seguranca',
  ergonomia: 'seguranca',
  'gestao-pessoas': 'gestao',
  'circuitos-eletricos': 'eletricidade',
  'instalacoes-eletricas': 'eletricidade',
  'desenho-tecnico': 'engenharia',
  'resistencia-materiais': 'engenharia',
  'processos-fabricacao': 'engenharia',
  'materiais-construcao': 'engenharia',
}

// Assuntos com arte mais específica que a da disciplina.
const TOPIC_ALIASES: Record<string, VisualKey> = {
  'geometria-plana': 'geometria',
  'geometria-espacial': 'geometria',
  funcoes: 'calculo',
  matrizes: 'algebra',
  'sistemas-lineares': 'algebra',
  'estatistica-probabilidade': 'estatistica',
  'analise-graficos': 'estatistica',
  planilhas: 'estatistica',
  'porcentagem-juros': 'financas',
  proposicoes: 'logica',
  'fisica-eletricidade': 'eletricidade',
  biomoleculas: 'quimica',
  enzimas: 'quimica',
  cartografia: 'geografia',
  'seguranca-informacao': 'redes',
  'normas-abnt': 'pesquisa',
  'projeto-pesquisa': 'pesquisa',
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function getSubjectVisual(subject: string, topic?: string): SubjectVisual {
  const topicKey = topic ? TOPIC_ALIASES[normalize(topic)] : undefined
  const subjectKey = SUBJECT_ALIASES[normalize(subject)]
  return VISUALS[topicKey ?? subjectKey ?? 'geral']
}

export const GENERIC_VISUAL = VISUALS.geral
