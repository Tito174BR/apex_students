import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const confirmMock = vi.hoisted(() => vi.fn<(...a: unknown[]) => Promise<boolean>>())
vi.mock('@/composables/useConfirm', () => ({ confirmAction: confirmMock }))
import { flushPromises, mount as baseMount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  listPersonalTopics: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getPersonalTopic: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deletePersonalTopic: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  studyPersonalTopic: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  retryPersonalResearch: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  renamePersonalContent: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', () => ({ api: mocks }))

import PersonalTopics from '../PersonalTopics.vue'
import { useLearningStore } from '@/stores/learning'

const mount = (component: typeof PersonalTopics) =>
  baseMount(component, { global: { stubs: { RouterLink: RouterLinkStub } } })
import { useTutorStore } from '@/stores/tutor'
import { useUiStore } from '@/stores/ui'

const topic = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  importId: 'i1',
  title: 'Química orgânica',
  position: 0,
  research: 'READY',
  sources: [{ title: 'Aula', url: 'https://a.edu.br/x' }],
  hasMaterial: true,
  prerequisites: [],
  status: 'NOT_STARTED',
  sessions: 0,
  nextReviewAt: null,
  reviewDue: false,
  createdAt: 'x',
  ...over,
})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})
afterEach(() => vi.useRealTimers())

describe('PersonalTopics', () => {
  it('não aparece sem assuntos pessoais', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      items: [],
    })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    expect(wrapper.find('[data-testid=personal-topics]').exists()).toBe(false)
  })

  it('marca a seção como experimental, com texto e explicação', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 2,
      researchLeft: 2,
      items: [topic()],
    })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    const badge = wrapper.get('[data-testid=experimental-badge]')
    expect(badge.text()).toContain('Experimental')
    expect(badge.attributes('title')).toContain('experimental')
    expect(wrapper.get('h2').text()).toContain('Aprender sozinho')
  })

  it('avisa que é privado, sem rank e não verificado, e mostra o conselho de pré-requisito', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      items: [topic({ prerequisites: [{ id: 'p0', title: 'Química geral' }] })],
    })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    const text = wrapper.text()
    expect(text).toContain('Não dão pontos de rank')
    expect(text).toContain('não foi verificado pela equipe')
    expect(text).toContain('Sugestão da IA: veja antes Química geral')
  })

  it('o material aparece renderizado (título, negrito, tabela e divisor), não como markdown cru', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      items: [topic()],
    })
    mocks.getPersonalTopic.mockResolvedValue({
      ...topic(),
      material: [
        '## Desvios e Perdas',
        '**Análise e Tratamento**',
        '---',
        '### 1. Conceito',
        'Um conjunto de práticas.',
        '| Etapa | O que acontece |',
        '|-------|----------------|',
        '| **Identificação** | Detectar o desvio. |',
      ].join('\n'),
    })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    await wrapper.get('[data-testid=personal-material-toggle]').trigger('click')
    await flushPromises()
    const material = wrapper.get('[data-testid=personal-material]')
    expect(material.find('h2').text()).toBe('Desvios e Perdas')
    expect(material.find('h3').text()).toBe('1. Conceito')
    expect(material.find('strong').text()).toBe('Análise e Tratamento')
    expect(material.find('table th').text()).toBe('Etapa')
    expect(material.find('td strong').text()).toBe('Identificação')
    expect(material.text()).not.toMatch(/##|\*\*|\|---/)
  })

  it('abre o material com as fontes em link seguro e apaga com confirmação', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      items: [topic()],
    })
    mocks.getPersonalTopic.mockResolvedValue({ ...topic(), material: '## Aula\ntexto do material' })
    mocks.deletePersonalTopic.mockResolvedValue(undefined)
    const wrapper = mount(PersonalTopics)
    await flushPromises()

    await wrapper.get('[data-testid=personal-material-toggle]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid=personal-material]').text()).toContain('texto do material')
    const link = wrapper.get('a[href="https://a.edu.br/x"]')
    expect(link.attributes('rel')).toContain('noopener')

    confirmMock.mockResolvedValue(false)
    await wrapper.get('[data-testid=personal-remove]').trigger('click')
    expect(mocks.deletePersonalTopic).not.toHaveBeenCalled()
    confirmMock.mockResolvedValue(true)
    await wrapper.get('[data-testid=personal-remove]').trigger('click')
    await flushPromises()
    expect(mocks.deletePersonalTopic).toHaveBeenCalledWith('p1')
  })

  it('abre o tutor com o assunto como contexto', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      items: [topic({ hasMaterial: false })],
    })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    const tutor = useTutorStore()
    const spy = vi.spyOn(tutor, 'openWithDraft').mockImplementation(() => {})
    await wrapper.get('[data-testid=personal-tutor]').trigger('click')
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('Química orgânica'), {
      topicId: 'personal:p1',
      topic: 'Química orgânica',
      discipline: 'Assunto pessoal',
    })
    expect(wrapper.find('[data-testid=personal-material-toggle]').exists()).toBe(false)
  })

  it('estuda pelo passo a passo da trilha e mostra o progresso do servidor (BR-PERSONAL-007)', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      items: [
        topic(),
        topic({
          id: 'p2',
          title: 'Genética',
          status: 'LEARNING',
          mastery: 0.4,
          sessions: 1,
          reviewStage: 1,
          lastStudiedAt: '2026-11-09T12:00:00Z',
          nextReviewAt: '2026-11-10T12:00:00Z',
          reviewDue: true,
        }),
      ],
    })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    const links = wrapper.findAllComponents(RouterLinkStub)
    expect(links.map((link) => link.props('to'))).toEqual([
      '/aprender/personal/p1',
      '/aprender/personal/p2',
    ])
    expect(links.map((link) => link.text())).toEqual(['Estudar', 'Revisar'])
    expect(wrapper.text()).toContain('Aprendendo · 1 sessão')

    // A página de estudo acha o assunto e o progresso mesmo depois de um reload.
    const learning = useLearningStore()
    expect(learning.topics['personal:p1']).toMatchObject({
      topic: 'Química orgânica',
      disciplineId: 'personal',
    })
    expect(learning.progress['personal:p1']).toBeUndefined()
    expect(learning.progress['personal:p2']).toMatchObject({ mastery: 0.4, sessions: 1 })
  })

  it('enquanto há pesquisa em andamento, consulta de novo até terminar', async () => {
    vi.useFakeTimers()
    mocks.listPersonalTopics
      .mockResolvedValueOnce({
        researchAvailable: true,
        researchLimit: 6,
        researchLeft: 6,
        items: [topic({ research: 'PENDING', hasMaterial: false })],
      })
      .mockResolvedValue({
        researchAvailable: true,
        researchLimit: 6,
        researchLeft: 6,
        items: [topic()],
      })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    expect(wrapper.text()).toContain('Pesquisando na web')
    await vi.advanceTimersByTimeAsync(4100)
    expect(mocks.listPersonalTopics).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Material da web encontrado')
    await vi.advanceTimersByTimeAsync(20000)
    expect(mocks.listPersonalTopics).toHaveBeenCalledTimes(2)
  })

  it('pesquisa que falhou mostra "Tentar de novo" e refaz a pesquisa', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      items: [topic({ research: 'FAILED', hasMaterial: false })],
    })
    mocks.retryPersonalResearch.mockResolvedValue({ id: 'p1', title: 'Química orgânica' })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    await wrapper.get('[data-testid=personal-retry]').trigger('click')
    await flushPromises()
    expect(mocks.retryPersonalResearch).toHaveBeenCalledWith('p1')
    expect(mocks.listPersonalTopics).toHaveBeenCalledTimes(2)
  })

  it('sem falha não oferece "Tentar de novo"', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      items: [topic()],
    })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    expect(wrapper.find('[data-testid=personal-retry]').exists()).toBe(false)
  })

  it('agrupa por documento com o nome padrão e deixa renomear', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      contentLimit: 2,
      contents: [{ importId: 'i1', name: 'Conteúdo pessoal' }],
      items: [topic()],
    })
    mocks.renamePersonalContent.mockResolvedValue({ importId: 'i1', name: 'Plano IFPA' })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    expect(wrapper.get('[data-testid=personal-group]').text()).toContain('Conteúdo pessoal')
    expect(wrapper.text()).toContain('1 de 2 no seu plano')
    await wrapper.get('[data-testid=personal-rename]').trigger('click')
    await wrapper.get('[data-testid=personal-rename-input]').setValue('Plano IFPA')
    await wrapper.get('[data-testid=personal-rename-input]').trigger('keydown.enter')
    await flushPromises()
    expect(mocks.renamePersonalContent).toHaveBeenCalledWith('i1', 'Plano IFPA')

    // Sem mudar o nome, não chama a API de novo.
    mocks.renamePersonalContent.mockClear()
    await wrapper.get('[data-testid=personal-rename]').trigger('click')
    await wrapper.get('[data-testid=personal-rename-input]').trigger('keydown.enter')
    await flushPromises()
    expect(mocks.renamePersonalContent).not.toHaveBeenCalled()
  })

  it('com falha mostra o aviso de suporte que abre o feedback', async () => {
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      items: [topic({ research: 'FAILED', hasMaterial: false })],
    })
    const wrapper = mount(PersonalTopics)
    await flushPromises()
    await wrapper.get('[data-testid=personal-support]').trigger('click')
    const ui = useUiStore()
    expect(ui.feedbackOpen).toBe(true)
    expect(ui.feedbackDraft?.category).toBe('bug')
    expect(ui.feedbackDraft?.message).toContain('Química orgânica')
  })

  describe('zona "Aprender sozinho"', () => {
    const response = (items: unknown[], contents: { importId: string; name: string }[]) => ({
      researchAvailable: true,
      researchLimit: 6,
      researchLeft: 6,
      contentLimit: 5,
      contents,
      items,
    })

    it('com mais de um conteúdo mostra o seletor e só os assuntos do escolhido', async () => {
      mocks.listPersonalTopics.mockResolvedValue(
        response(
          [
            topic({ id: 'a1', importId: 'i1', title: 'Assunto do primeiro' }),
            topic({ id: 'b1', importId: 'i2', title: 'Assunto do segundo' }),
          ],
          [
            { importId: 'i1', name: 'Plano IFPA' },
            { importId: 'i2', name: 'Apostila de enfermagem' },
          ],
        ),
      )
      const wrapper = mount(PersonalTopics)
      await flushPromises()
      const select = wrapper.get('[data-testid=personal-content-select]')
      expect(select.findAll('option').map((o) => o.text())).toEqual([
        'Todos os conteúdos (2)',
        'Plano IFPA (1)',
        'Apostila de enfermagem (1)',
      ])
      // O seletor nasce com "Todos" marcado (não em branco) e a trilha mostra os dois conteúdos.
      expect((select.element as HTMLSelectElement).value).toBe('all')
      expect(wrapper.text()).toContain('Assunto do primeiro')
      expect(wrapper.text()).toContain('Assunto do segundo')
      expect(wrapper.findAll('[data-testid=personal-group]')).toHaveLength(2)

      await select.setValue('i2')
      expect(wrapper.text()).toContain('Assunto do segundo')
      expect(wrapper.text()).not.toContain('Assunto do primeiro')
      await select.setValue('all')
      expect(wrapper.findAll('[data-testid=personal-group]')).toHaveLength(2)
    })

    it('com um só conteúdo (plano Gratuito) não há seletor', async () => {
      mocks.listPersonalTopics.mockResolvedValue(
        response([topic()], [{ importId: 'i1', name: 'Conteúdo pessoal' }]),
      )
      const wrapper = mount(PersonalTopics)
      await flushPromises()
      expect(wrapper.find('[data-testid=personal-content-select]').exists()).toBe(false)
      expect(wrapper.text()).toContain('Química orgânica')
    })
  })
})
