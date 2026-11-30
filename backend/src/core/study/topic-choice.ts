// BR-STUDY-012: dentro de um objetivo o aluno escolhe os assuntos que quer estudar.
// Regra pura — recebe o programa do objetivo e a escolha, devolve o que fica de fora.

/** Assuntos do programa que não foram escolhidos; recusa escolha vazia ou fora do programa. */
export function excludedTopicIds(
  programTopicIds: readonly string[],
  selected: unknown,
): string[] {
  if (
    !Array.isArray(selected) ||
    selected.some((id) => typeof id !== 'string')
  ) {
    throw new Error('Lista de assuntos inválida.');
  }
  const program = new Set(programTopicIds);
  if (selected.some((id: string) => !program.has(id))) {
    throw new Error('Há assunto fora do programa desse objetivo.');
  }
  const chosen = new Set<string>(selected);
  if (chosen.size === 0) {
    throw new Error('Escolha pelo menos um assunto para estudar.');
  }
  return programTopicIds.filter((id) => !chosen.has(id));
}
