import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useOnboardingStore } from '../onboarding'

function createMemoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: (index) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size
    },
  }
}

describe('useOnboardingStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', createMemoryStorage())
  })

  it('primeiro objetivo criado no app (cadastro pulou o plano) conclui o plano', () => {
    const onboarding = useOnboardingStore()
    expect(onboarding.completed).toBe(false)
    onboarding.addObjective({ goal: 'enem', focusId: null, focusLabel: 'ENEM' })
    expect(onboarding.completed).toBe(true)
  })

  it('conteúdo personalizado vira um objetivo próprio, com a próxima cor do ciclo, uma vez só', () => {
    const onboarding = useOnboardingStore()
    const base = {
      goal: 'enem' as const,
      focusId: null,
      focusLabel: 'ENEM',
      palette: 'sky' as const,
    }
    onboarding.addObjective(base)
    const first = onboarding.ensurePersonalObjective()
    expect(first).toMatchObject({
      goal: 'livre',
      focusId: 'conteudo-pessoal',
      focusLabel: 'Conteúdo personalizado',
      palette: 'rose', // azul já está em uso: entra a próxima do ciclo
      configured: true,
    })
    expect(onboarding.currentObjective?.id).toBe(first.id)
    // Chamar de novo só reativa: não duplica nem troca a cor.
    onboarding.addObjective({ ...base, goal: 'tecnico', focusId: 'seg', focusLabel: 'Segurança' })
    const again = onboarding.ensurePersonalObjective()
    expect(again.id).toBe(first.id)
    expect(again.palette).toBe('rose')
    expect(onboarding.objectives.filter((o) => o.focusId === 'conteudo-pessoal')).toHaveLength(1)
    expect(onboarding.currentObjective?.id).toBe(first.id)
  })

  it('aprender por conta própria e reforço escolar viram um único objetivo de conteúdo próprio, sem matérias', async () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('goals', ['livre', 'reforco', 'enem'])
    onboarding.setField('primaryGoal', 'livre')
    onboarding.setField('subjects', ['matematica']) // sobra de outro caminho: não vale para o conteúdo próprio
    await onboarding.finish(null)
    const personal = onboarding.objectives.filter((o) => o.focusId === 'conteudo-pessoal')
    expect(personal).toHaveLength(1)
    expect(personal[0]).toMatchObject({
      goal: 'livre',
      focusLabel: 'Conteúdo personalizado',
      configured: true,
      subjects: [],
      palette: 'sky',
    })
    // O ENEM continua um objetivo normal, a configurar.
    expect(onboarding.objectives.find((o) => o.goal === 'enem')?.configured).toBe(false)
    expect(onboarding.objectives.map((o) => o.goal)).toEqual(['livre', 'enem'])
  })

  it('com as três cores já em uso, o ciclo recomeça', () => {
    const onboarding = useOnboardingStore()
    for (const palette of ['sky', 'rose', 'emerald'] as const)
      onboarding.addObjective({ goal: 'enem', focusId: palette, focusLabel: palette, palette })
    expect(onboarding.ensurePersonalObjective().palette).toBe('sky') // 3 objetivos: índice 3 % 3
  })

  it('começa no passo 0 sem respostas', () => {
    const onboarding = useOnboardingStore()
    expect(onboarding.step).toBe(0)
    expect(onboarding.answers.name).toBe('')
    expect(onboarding.answers.subjects).toEqual([])
  })

  it('navega para um passo específico', () => {
    const onboarding = useOnboardingStore()
    onboarding.goToStep(3)
    expect(onboarding.step).toBe(3)
    onboarding.goToStep(1)
    expect(onboarding.step).toBe(1)
  })

  it('não permite passo negativo', () => {
    const onboarding = useOnboardingStore()
    onboarding.goToStep(-2)
    expect(onboarding.step).toBe(0)
  })

  it('alterna matérias selecionadas', () => {
    const onboarding = useOnboardingStore()
    onboarding.toggleSubject('Matemática')
    onboarding.toggleSubject('Física')
    expect(onboarding.answers.subjects).toEqual(['Matemática', 'Física'])
    onboarding.toggleSubject('Matemática')
    expect(onboarding.answers.subjects).toEqual(['Física'])
  })

  it('persiste e restaura o progresso do localStorage', () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.toggleGoal('vestibular')
    onboarding.goToStep(2)

    const onboarding2 = useOnboardingStore()
    onboarding2.step = 0
    onboarding2.answers.name = ''
    onboarding2.restore()

    expect(onboarding2.step).toBe(2)
    expect(onboarding2.answers.name).toBe('Ana')
    expect(onboarding2.answers.goals).toEqual(['vestibular'])
  })

  it('toggleGoal adiciona e remove objetivos, limpando o principal se removido', () => {
    const onboarding = useOnboardingStore()
    onboarding.toggleGoal('enem')
    onboarding.toggleGoal('concurso')
    expect(onboarding.answers.goals).toEqual(['enem', 'concurso'])

    onboarding.setField('primaryGoal', 'enem')
    onboarding.toggleGoal('enem')
    expect(onboarding.answers.goals).toEqual(['concurso'])
    expect(onboarding.answers.primaryGoal).toBeNull()
  })

  it('finish() mantém as respostas persistidas (o dashboard depende delas)', () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.finish()
    expect(onboarding.completed).toBe(true)
    expect(localStorage.getItem('apex-student-onboarding')).not.toBeNull()

    const onboarding2 = useOnboardingStore()
    onboarding2.restore()
    expect(onboarding2.completed).toBe(true)
    expect(onboarding2.answers.name).toBe('Ana')
  })

  it('reset() volta tudo ao estado inicial', () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.goToStep(2)
    onboarding.reset()
    expect(onboarding.step).toBe(0)
    expect(onboarding.answers.name).toBe('')
    expect(onboarding.completed).toBe(false)
  })

  it('applyGooglePrefill preenche nome e e-mail vindos do login com Google', () => {
    const onboarding = useOnboardingStore()
    onboarding.applyGooglePrefill({ name: 'Ana Beatriz', email: 'ana@gmail.com' })
    expect(onboarding.answers.name).toBe('Ana Beatriz')
    expect(onboarding.prefillEmail).toBe('ana@gmail.com')
  })

  it('applyGooglePrefill não sobrescreve um nome já preenchido', () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Nome Digitado')
    onboarding.applyGooglePrefill({ name: 'Ana Beatriz', email: 'ana@gmail.com' })
    expect(onboarding.answers.name).toBe('Nome Digitado')
  })

  it('reset() limpa o prefillEmail', () => {
    const onboarding = useOnboardingStore()
    onboarding.applyGooglePrefill({ name: 'Ana', email: 'ana@gmail.com' })
    onboarding.reset()
    expect(onboarding.prefillEmail).toBe('')
  })

  it('currentGoal cai pro objetivo principal quando nenhum ambiente foi escolhido', () => {
    const onboarding = useOnboardingStore()
    onboarding.toggleGoal('enem')
    onboarding.setField('primaryGoal', 'enem')
    expect(onboarding.currentGoal).toBe('enem')
  })

  it('finish cria o objetivo principal configurado e os outros tipos a configurar', () => {
    const onboarding = useOnboardingStore()
    onboarding.toggleGoal('tecnico')
    onboarding.toggleGoal('concurso')
    onboarding.setField('primaryGoal', 'tecnico')
    onboarding.setField('courseOption', 'tecnico-seguranca-trabalho')
    onboarding.finish()

    expect(onboarding.objectives.map((o) => [o.goal, o.focusId, o.configured])).toEqual([
      ['tecnico', 'tecnico-seguranca-trabalho', true],
      ['concurso', null, false],
    ])
    expect(onboarding.currentObjective?.goal).toBe('tecnico')
    expect(onboarding.isPrimaryActive).toBe(true)
  })

  it('migra dados antigos (ambiente por tipo) pra objetivos', () => {
    localStorage.setItem(
      'apex-student-onboarding',
      JSON.stringify({
        step: 0,
        completed: true,
        activeGoal: 'concurso',
        secondaryPalette: 'rose',
        excludedDisciplines: { tecnico: ['ergonomia'] },
        answers: {
          goals: ['tecnico', 'concurso'],
          primaryGoal: 'tecnico',
          courseOption: 'tecnico-informatica',
        },
      }),
    )
    const onboarding = useOnboardingStore()
    onboarding.restore()
    expect(onboarding.objectives.map((o) => o.id)).toEqual(['obj-tecnico', 'obj-concurso'])
    expect(onboarding.currentObjective?.goal).toBe('concurso')
    expect(onboarding.excludedFor('obj-tecnico')).toEqual(['ergonomia'])
  })

  it('dois cursos técnicos convivem; troca, configura e remove objetivos', () => {
    const onboarding = useOnboardingStore()
    onboarding.toggleGoal('tecnico')
    onboarding.toggleGoal('concurso')
    onboarding.setField('primaryGoal', 'tecnico')
    onboarding.setField('courseOption', 'tecnico-seguranca-trabalho')
    onboarding.finish()

    const informatica = onboarding.addObjective({
      goal: 'tecnico',
      focusId: 'tecnico-informatica',
      focusLabel: 'Técnico em Informática',
    })
    expect(onboarding.currentObjective?.id).toBe(informatica.id)
    expect(onboarding.objectiveLabel(onboarding.currentObjective)).toBe('Técnico em Informática')
    expect(onboarding.isPrimaryActive).toBe(false)

    onboarding.configureObjective('obj-concurso', {
      focusId: 'tribunais',
      focusLabel: 'Tribunais',
    })
    expect(onboarding.objectiveByRef('obj-concurso')?.configured).toBe(true)

    onboarding.excludeDiscipline(informatica.id, 'redes-computadores')
    onboarding.removeObjective(informatica.id)
    expect(onboarding.objectives).toHaveLength(2)
    expect(onboarding.activeObjectiveId).toBeNull()
    expect(onboarding.excludedFor(informatica.id)).toEqual([])

    // O principal não sai.
    onboarding.removeObjective('obj-tecnico')
    expect(onboarding.objectives[0]?.id).toBe('obj-tecnico')

    const reloaded = useOnboardingStore()
    reloaded.$reset()
    reloaded.restore()
    expect(reloaded.objectives.map((o) => o.focusLabel)).toEqual(['', 'Tribunais'])
  })

  it('setSecondaryPalette troca e persiste a cor do segundo ambiente', () => {
    const onboarding = useOnboardingStore()
    onboarding.setSecondaryPalette('emerald')
    expect(onboarding.secondaryPalette).toBe('emerald')

    const onboarding2 = useOnboardingStore()
    onboarding2.restore()
    expect(onboarding2.secondaryPalette).toBe('emerald')
  })

  it('remove e restaura disciplinas da trilha por objetivo, e lembra depois do reload', () => {
    const store = useOnboardingStore()
    store.excludeDiscipline('tecnico', 'ergonomia')
    store.excludeDiscipline('tecnico', 'ergonomia')
    store.excludeDiscipline('tecnico', 'primeiros-socorros')
    expect(store.excludedFor('tecnico')).toEqual(['ergonomia', 'primeiros-socorros'])
    expect(store.excludedFor('enem')).toEqual([])

    store.restoreDiscipline('tecnico', 'ergonomia')
    const reloaded = useOnboardingStore()
    reloaded.$reset()
    reloaded.restore()
    expect(reloaded.excludedFor('tecnico')).toEqual(['primeiros-socorros'])
  })

  it('cada objetivo tem tema próprio (azul pode repetir) e dados antigos herdam a paleta', () => {
    const onboarding = useOnboardingStore()
    onboarding.toggleGoal('tecnico')
    onboarding.setField('primaryGoal', 'tecnico')
    onboarding.finish()
    expect(onboarding.objectives[0]?.palette).toBe('sky')

    const second = onboarding.addObjective({
      goal: 'concurso',
      focusId: 'if-analista-ti',
      focusLabel: 'IF',
      palette: 'sky',
    })
    expect(second.palette).toBe('sky')
    onboarding.setObjectivePalette(second.id, 'emerald')
    expect(onboarding.currentObjective?.palette).toBe('emerald')

    // Objetivo salvo antes do tema por objetivo.
    const saved = JSON.parse(localStorage.getItem('apex-student-onboarding')!)
    saved.secondaryPalette = 'rose'
    saved.objectives = saved.objectives.map(({ palette: _palette, ...o }: { palette: string }) => o)
    localStorage.setItem('apex-student-onboarding', JSON.stringify(saved))
    const reloaded = useOnboardingStore()
    reloaded.$reset()
    reloaded.restore()
    expect(reloaded.objectives.map((o) => o.palette)).toEqual(['sky', 'rose'])
  })

  it('assunto em comum pertence aos dois objetivos', () => {
    const onboarding = useOnboardingStore()
    onboarding.toggleGoal('concurso')
    onboarding.setField('primaryGoal', 'concurso')
    onboarding.finish()
    const trt = onboarding.addObjective({
      goal: 'concurso',
      focusId: 'trt-analista-ti',
      focusLabel: 'TRT',
    })
    const topic = { objectives: ['obj-concurso', trt.id] }
    expect(onboarding.topicBelongsTo(topic, 'obj-concurso')).toBe(true)
    expect(onboarding.topicBelongsTo(topic, trt.id)).toBe(true)
    // Dado antigo sem lista: vale o principal.
    expect(onboarding.topicBelongsTo({}, 'obj-concurso')).toBe(true)
    expect(onboarding.topicBelongsTo({}, trt.id)).toBe(false)
  })
})
