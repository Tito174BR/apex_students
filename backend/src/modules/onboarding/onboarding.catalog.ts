export interface CatalogOption {
  id: string;
  label: string;
  group?: string;
}

export interface SubjectTopics {
  id: string;
  label: string;
  topics: CatalogOption[];
}

export type CourseLevel = 'tecnico' | 'superior';

// NOTE: dados mock pra alimentar o onboarding do frontend sem embutir essas
// listas no bundle. Quando houver uma fonte real (ex: tabela de IES/cursos,
// integração com um provedor de editais), troque a leitura destes arrays por
// uma consulta real mantendo o mesmo formato de resposta.

const EXAM_TARGETS_BY_GOAL: Record<string, CatalogOption[]> = {
  // "ENEM" virou um objetivo próprio (não precisa perguntar "qual prova" pra
  // quem já escolheu ENEM) — aqui fica só vestibular institucional específico.
  vestibular: [
    { id: 'fuvest', label: 'FUVEST (USP)' },
    { id: 'comvest', label: 'COMVEST (Unicamp)' },
    { id: 'uerj', label: 'UERJ' },
    { id: 'ufrj', label: 'UFRJ' },
    { id: 'ita', label: 'ITA' },
    { id: 'ime', label: 'IME' },
    { id: 'vunesp', label: 'VUNESP (Unesp)' },
  ],
  concurso: [
    { id: 'receita-federal', label: 'Receita Federal' },
    { id: 'inss', label: 'INSS' },
    { id: 'banco-do-brasil', label: 'Banco do Brasil' },
    { id: 'caixa', label: 'Caixa Econômica Federal' },
    { id: 'trf', label: 'Tribunal Regional Federal (TRF)' },
    { id: 'trt', label: 'Tribunal Regional do Trabalho (TRT)' },
    { id: 'policia-federal', label: 'Polícia Federal' },
    { id: 'prf', label: 'Polícia Rodoviária Federal' },
    { id: 'correios', label: 'Correios' },
  ],
  'faculdade-pos': [
    { id: 'vestibular-seriado', label: 'Vestibular seriado / contínuo' },
    { id: 'processo-pos', label: 'Processo seletivo de pós-graduação' },
    { id: 'mestrado-academico', label: 'Mestrado acadêmico' },
    { id: 'mestrado-profissional', label: 'Mestrado profissional' },
    { id: 'doutorado', label: 'Doutorado' },
    { id: 'mba', label: 'MBA' },
  ],
  tecnico: [
    { id: 'etec', label: 'ETEC' },
    { id: 'senai', label: 'SENAI' },
    { id: 'senac', label: 'SENAC' },
    { id: 'if', label: 'Instituto Federal (IF)' },
    { id: 'colegio-tecnico-estadual', label: 'Colégio técnico estadual' },
  ],
};

// "superior" (faculdade/pós/ENEM) e "tecnico" são catálogos separados —
// cursos de nível técnico não fazem sentido pra quem está mirando faculdade,
// e vice-versa, então cada nível vem com seu próprio grupo de opções.
const COURSES: Array<CatalogOption & { level: CourseLevel }> = [
  {
    id: 'engenharia-civil',
    label: 'Engenharia Civil',
    group: 'Exatas',
    level: 'superior',
  },
  {
    id: 'engenharia-computacao',
    label: 'Engenharia da Computação',
    group: 'Exatas',
    level: 'superior',
  },
  {
    id: 'engenharia-mecanica',
    label: 'Engenharia Mecânica',
    group: 'Exatas',
    level: 'superior',
  },
  {
    id: 'ciencia-da-computacao',
    label: 'Ciência da Computação',
    group: 'Exatas',
    level: 'superior',
  },
  { id: 'matematica', label: 'Matemática', group: 'Exatas', level: 'superior' },
  { id: 'fisica', label: 'Física', group: 'Exatas', level: 'superior' },
  {
    id: 'arquitetura',
    label: 'Arquitetura e Urbanismo',
    group: 'Exatas',
    level: 'superior',
  },
  {
    id: 'administracao',
    label: 'Administração',
    group: 'Exatas',
    level: 'superior',
  },
  { id: 'economia', label: 'Economia', group: 'Exatas', level: 'superior' },
  { id: 'medicina', label: 'Medicina', group: 'Biológicas', level: 'superior' },
  {
    id: 'enfermagem',
    label: 'Enfermagem',
    group: 'Biológicas',
    level: 'superior',
  },
  {
    id: 'odontologia',
    label: 'Odontologia',
    group: 'Biológicas',
    level: 'superior',
  },
  { id: 'farmacia', label: 'Farmácia', group: 'Biológicas', level: 'superior' },
  {
    id: 'biomedicina',
    label: 'Biomedicina',
    group: 'Biológicas',
    level: 'superior',
  },
  {
    id: 'veterinaria',
    label: 'Medicina Veterinária',
    group: 'Biológicas',
    level: 'superior',
  },
  { id: 'nutricao', label: 'Nutrição', group: 'Biológicas', level: 'superior' },
  {
    id: 'fisioterapia',
    label: 'Fisioterapia',
    group: 'Biológicas',
    level: 'superior',
  },
  { id: 'direito', label: 'Direito', group: 'Humanas', level: 'superior' },
  {
    id: 'psicologia',
    label: 'Psicologia',
    group: 'Humanas',
    level: 'superior',
  },
  { id: 'pedagogia', label: 'Pedagogia', group: 'Humanas', level: 'superior' },
  { id: 'letras', label: 'Letras', group: 'Humanas', level: 'superior' },
  { id: 'historia', label: 'História', group: 'Humanas', level: 'superior' },
  {
    id: 'jornalismo',
    label: 'Jornalismo',
    group: 'Humanas',
    level: 'superior',
  },
  {
    id: 'relacoes-internacionais',
    label: 'Relações Internacionais',
    group: 'Humanas',
    level: 'superior',
  },
  {
    id: 'servico-social',
    label: 'Serviço Social',
    group: 'Humanas',
    level: 'superior',
  },
  {
    id: 'tecnico-informatica',
    label: 'Técnico em Informática',
    group: 'Técnico',
    level: 'tecnico',
  },
  {
    id: 'tecnico-enfermagem',
    label: 'Técnico em Enfermagem',
    group: 'Técnico',
    level: 'tecnico',
  },
  {
    id: 'tecnico-administracao',
    label: 'Técnico em Administração',
    group: 'Técnico',
    level: 'tecnico',
  },
  {
    id: 'tecnico-eletrotecnica',
    label: 'Técnico em Eletrotécnica',
    group: 'Técnico',
    level: 'tecnico',
  },
  {
    id: 'tecnico-mecanica',
    label: 'Técnico em Mecânica',
    group: 'Técnico',
    level: 'tecnico',
  },
  {
    id: 'tecnico-edificacoes',
    label: 'Técnico em Edificações',
    group: 'Técnico',
    level: 'tecnico',
  },
];

const ENEM_SUBJECTS: SubjectTopics[] = [
  {
    id: 'linguagens',
    label: 'Linguagens e Códigos',
    topics: [
      { id: 'interpretacao-texto', label: 'Interpretação de texto' },
      { id: 'funcoes-linguagem', label: 'Funções da linguagem' },
      { id: 'figuras-linguagem', label: 'Figuras de linguagem' },
      { id: 'generos-textuais', label: 'Gêneros textuais' },
      { id: 'literatura-movimentos', label: 'Movimentos literários' },
      { id: 'ingles-espanhol', label: 'Interpretação em inglês/espanhol' },
    ],
  },
  {
    id: 'matematica',
    label: 'Matemática',
    topics: [
      { id: 'regra-de-tres', label: 'Regra de três' },
      { id: 'porcentagem', label: 'Porcentagem' },
      { id: 'geometria-plana', label: 'Geometria plana' },
      { id: 'geometria-espacial', label: 'Geometria espacial' },
      { id: 'funcoes', label: 'Funções (1º e 2º grau)' },
      { id: 'estatistica-probabilidade', label: 'Estatística e probabilidade' },
      { id: 'analise-graficos', label: 'Leitura e análise de gráficos' },
    ],
  },
  {
    id: 'ciencias-humanas',
    label: 'Ciências Humanas',
    topics: [
      { id: 'historia-brasil', label: 'História do Brasil' },
      { id: 'historia-geral', label: 'História geral' },
      { id: 'geografia-brasil', label: 'Geografia do Brasil' },
      { id: 'geopolitica', label: 'Geopolítica e atualidades' },
      { id: 'filosofia', label: 'Filosofia' },
      { id: 'sociologia', label: 'Sociologia' },
    ],
  },
  {
    id: 'ciencias-natureza',
    label: 'Ciências da Natureza',
    topics: [
      { id: 'quimica-organica', label: 'Química orgânica' },
      { id: 'quimica-geral', label: 'Química geral e estequiometria' },
      { id: 'fisica-mecanica', label: 'Física: mecânica' },
      { id: 'fisica-eletricidade', label: 'Física: eletricidade e ondas' },
      { id: 'biologia-ecologia', label: 'Biologia: ecologia' },
      { id: 'biologia-genetica', label: 'Biologia: genética e evolução' },
    ],
  },
  {
    id: 'redacao',
    label: 'Redação',
    topics: [
      {
        id: 'estrutura-dissertativa',
        label: 'Estrutura dissertativo-argumentativa',
      },
      { id: 'proposta-intervencao', label: 'Proposta de intervenção' },
      { id: 'coesao-coerencia', label: 'Coesão e coerência' },
      { id: 'repertorio-sociocultural', label: 'Repertório sociocultural' },
    ],
  },
];

const CONCURSO_GRADES: CatalogOption[] = [
  {
    id: 'rf-auditor',
    label: 'Receita Federal — Auditor Fiscal',
    group: 'Federal',
  },
  {
    id: 'inss-tecnico',
    label: 'INSS — Técnico do Seguro Social',
    group: 'Federal',
  },
  { id: 'pf-agente', label: 'Polícia Federal — Agente', group: 'Federal' },
  { id: 'trf-analista', label: 'TRF — Analista Judiciário', group: 'Federal' },
  { id: 'bacen-analista', label: 'Banco Central — Analista', group: 'Federal' },
  { id: 'correios-carteiro', label: 'Correios — Carteiro', group: 'Federal' },
  {
    id: 'correios-agente',
    label: 'Correios — Agente de Correios',
    group: 'Federal',
  },
  {
    id: 'pc-investigador',
    label: 'Polícia Civil — Investigador',
    group: 'Estadual',
  },
  { id: 'pm-soldado', label: 'Polícia Militar — Soldado', group: 'Estadual' },
  { id: 'sefaz-auditor', label: 'SEFAZ — Auditor Fiscal', group: 'Estadual' },
  {
    id: 'tj-analista',
    label: 'Tribunal de Justiça — Analista',
    group: 'Estadual',
  },
  {
    id: 'prefeitura-agente',
    label: 'Prefeitura — Agente Administrativo',
    group: 'Municipal',
  },
  { id: 'guarda-municipal', label: 'Guarda Municipal', group: 'Municipal' },
  {
    id: 'camara-assistente',
    label: 'Câmara Municipal — Assistente Legislativo',
    group: 'Municipal',
  },
];

export function getExamTargets(goal: string): CatalogOption[] {
  return EXAM_TARGETS_BY_GOAL[goal] ?? [];
}

export function getCourses(level?: string): CatalogOption[] {
  if (level !== 'tecnico' && level !== 'superior') return COURSES;
  return COURSES.filter((course) => course.level === level);
}

export function getConcursoGrades(): CatalogOption[] {
  return CONCURSO_GRADES;
}

export function getEnemSubjects(): SubjectTopics[] {
  return ENEM_SUBJECTS;
}
