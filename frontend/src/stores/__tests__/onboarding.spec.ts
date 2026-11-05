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

  it('finish() limpa o rascunho persistido', () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.finish()
    expect(onboarding.completed).toBe(true)
    expect(localStorage.getItem('apex-student-onboarding')).toBeNull()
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
})
