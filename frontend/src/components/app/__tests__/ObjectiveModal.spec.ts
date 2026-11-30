import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  validateObjective: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getObjectiveLimits: vi.fn<() => Promise<unknown>>(async () => ({
    limits: { free: 2, pro: 4, apex: 10 },
  })),
  getSharedTopics: vi.fn<() => Promise<unknown>>(async () => ({ shared: [] })),
  push: vi.fn<(path: string) => void>(),
}))
vi.mock('@/lib/api', () => ({ api: mocks }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }))

import ObjectiveModal from '../ObjectiveModal.vue'
import { useOnboardingStore } from '@/stores/onboarding'
import { useUiStore } from '@/stores/ui'
import { PERSONAL_OBJECTIVE_FOCUS } from '@/lib/personalTopics'

async function open() {
  const wrapper = mount(ObjectiveModal, { attachTo: document.body })
  useUiStore().openNewObjective()
  await flushPromises()
  return wrapper
}

const goalButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('ul button')].find((b) =>
    b.textContent?.includes(label),
  )!

describe('ObjectiveModal: conteúdo próprio (BR-PERSONAL-009)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  it('vestibular, faculdade/pós e técnico aparecem desabilitados como "Em breve"', async () => {
    await open()
    for (const label of ['Vestibular', 'Faculdade', 'Curso técnico']) {
      const button = goalButton(label)
      expect(button.disabled).toBe(true)
      expect(button.textContent).toContain('Em breve')
    }
    expect(goalButton('ENEM').disabled).toBe(false)
    expect(goalButton('Concurso').disabled).toBe(false)
  })

  it('"Personalizado" vira o objetivo de conteúdo próprio, validado no servidor', async () => {
    mocks.validateObjective.mockResolvedValue({ ok: true })
    const wrapper = await open()
    goalButton('Personalizado').click()
    await flushPromises()
    ;[...document.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Criar objetivo'))!
      .click()
    await flushPromises()

    expect(mocks.validateObjective).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ goal: 'livre', focusId: PERSONAL_OBJECTIVE_FOCUS }),
    )
    const [created] = useOnboardingStore().objectives
    expect(created).toMatchObject({ goal: 'livre', focusId: PERSONAL_OBJECTIVE_FOCUS })
    expect(mocks.push).toHaveBeenCalledWith('/trilha')
    wrapper.unmount()
  })

  it('se o servidor recusa (limite do plano), nada é criado e o motivo aparece', async () => {
    mocks.validateObjective.mockResolvedValue({ ok: false, message: 'Limite do plano atingido.' })
    const wrapper = await open()
    goalButton('Personalizado').click()
    await flushPromises()
    ;[...document.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Criar objetivo'))!
      .click()
    await flushPromises()

    expect(useOnboardingStore().objectives).toHaveLength(0)
    expect(document.body.textContent).toContain('Limite do plano atingido.')
    wrapper.unmount()
  })

  it('fechar o modal cancela a prévia pendente (o timer não roda depois de desmontar)', async () => {
    useOnboardingStore().addObjective({ goal: 'enem', focusId: 'enem', focusLabel: 'ENEM' })
    const wrapper = await open()
    goalButton('Personalizado').click()
    await flushPromises()
    wrapper.unmount()
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(mocks.getSharedTopics).not.toHaveBeenCalled()
  })
})
