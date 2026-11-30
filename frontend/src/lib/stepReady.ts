// Quando "Concluir etapa" pode ser clicado. O estudo guiado (BR-STUDY-013) só libera depois da aula
// em páginas e das 3 perguntas: GuidedLesson grava `${stepId}:done` nas anotações da sessão.
// Etapa já concluída (voltar para revisar) e etapas de outro tipo nunca travam.
export function stepIsReady(
  step: { id: string; kind: string },
  notes: Readonly<Record<string, string>>,
  completedSteps: readonly string[],
): boolean {
  if (step.kind !== 'GUIDED_STUDY') return true
  return Boolean(notes[`${step.id}:done`]) || completedSteps.includes(step.id)
}
