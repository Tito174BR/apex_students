// Texto da seção "Como funciona" da home. Só descreve o que o produto já faz
// (objetivo no cadastro, plano de estudos, tutor de IA, flashcards, progresso);
// sem números, prazos ou promessas de resultado.

export type HowItWorksVisual = 'goal' | 'plan' | 'support' | 'progress'
export type HowItWorksTheme = 'ink' | 'paper' | 'blue' | 'sun'

export interface HowItWorksStep {
  title: string
  /** Linhas do título grande (cada uma é revelada separadamente). */
  lines: string[]
  text: string
  points: string[]
  visual: HowItWorksVisual
  theme: HowItWorksTheme
}

export const HOW_IT_WORKS: HowItWorksStep[] = [
  {
    title: 'Escolha o objetivo',
    lines: ['Escolha', 'o objetivo.'],
    text: 'ENEM, concurso ou um plano personalizado com os seus próprios materiais. Você diz onde quer chegar e quanto tempo tem por semana, e o resto parte daí. Vestibulares, faculdade e cursos técnicos chegam em breve.',
    points: [
      'Mais de um objetivo na mesma conta',
      'Dá para trocar o foco depois',
      'Leva poucos minutos',
    ],
    visual: 'goal',
    theme: 'ink',
  },
  {
    title: 'Receba um plano',
    lines: ['Receba', 'um plano.'],
    text: 'O plano organiza o que estudar primeiro, encaixa as revisões na sua semana e muda conforme você avança. Sem planilha, sem adivinhar.',
    points: [
      'Ordem de estudo pensada para o seu prazo',
      'Revisões no momento certo',
      'Muda quando a sua rotina muda',
    ],
    visual: 'plan',
    theme: 'paper',
  },
  {
    title: 'Estude com apoio',
    lines: ['Estude', 'com apoio.'],
    text: 'Travou numa questão? O tutor de IA explica no seu ritmo, quantas vezes precisar. Os flashcards trazem de volta o que você estava prestes a esquecer.',
    points: [
      'Explicações passo a passo',
      'Flashcards com revisão espaçada',
      'O seu histórico deixa as respostas mais certeiras',
    ],
    visual: 'support',
    theme: 'blue',
  },
  {
    title: 'Acompanhe o progresso',
    lines: ['Acompanhe', 'o progresso.'],
    text: 'Veja, matéria por matéria, o que você já domina e o que ainda pede revisão. Você sempre sabe qual é o próximo passo.',
    points: [
      'Progresso por objetivo e por matéria',
      'O que precisa de revisão aparece primeiro',
      'Seus dados, sob o seu controle',
    ],
    visual: 'progress',
    theme: 'sun',
  },
]
