import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  startContentImport: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getContentImport: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  applyContentImport: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  listPersonalTopics: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  personalizeContentImport: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', () => ({ api: mocks }))

import ContentImportModal from '../ContentImportModal.vue'

const analysed = {
  id: 'i1',
  kind: 'md',
  status: 'ANALISADA',
  failureReason: null,
  headings: 3,
  titles: ['Funções', 'Química orgânica', 'Ética'],
  matched: [
    {
      heading: 'Funções',
      topicId: 't1',
      topic: 'Funções',
      subject: 'Matemática',
      inObjective: true,
    },
    { heading: 'Ética', topicId: 't2', topic: 'Ética', subject: 'Filosofia', inObjective: false },
  ],
  unmatched: ['Química orgânica'],
  addedTopics: 0,
  createdAt: '2026-11-09T12:00:00Z',
}

function choose(file: File): void {
  const input = document.querySelector<HTMLInputElement>('[data-testid=content-import-file]')!
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  input.dispatchEvent(new Event('change'))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listPersonalTopics.mockResolvedValue({
    researchAvailable: true,
    researchLimit: 5,
    researchLeft: 3,
    items: [],
  })
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('ContentImportModal', () => {
  it('explica o formato pelo botão de ajuda, também pelo teclado', async () => {
    const wrapper = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    const toggle = document.querySelector<HTMLButtonElement>(
      '[data-testid=content-import-help-toggle]',
    )!
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    toggle.click()
    await flushPromises()
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('[data-testid=content-import-help]')!.textContent).toContain(
      'escaneado',
    )
    toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(document.querySelector('[data-testid=content-import-help]')).toBeNull()
    expect(wrapper.emitted('close')).toBeUndefined()
    wrapper.unmount()
  })

  it('envia, acompanha a leitura e adiciona à trilha só o que é do objetivo', async () => {
    vi.useFakeTimers()
    mocks.startContentImport.mockResolvedValue({ id: 'i1', status: 'RECEBIDA' })
    mocks.getContentImport
      .mockResolvedValueOnce({ ...analysed, status: 'LIDA', matched: [], unmatched: [] })
      .mockResolvedValue(analysed)
    mocks.applyContentImport.mockResolvedValue({ ...analysed, status: 'APLICADA', addedTopics: 1 })
    const wrapper = mount(ContentImportModal, {
      props: { open: true, objectiveId: 'o1' },
      attachTo: document.body,
    })

    choose(new File(['# Funções'], 'ementa.md'))
    await flushPromises()
    expect(mocks.startContentImport).toHaveBeenCalledWith(expect.any(File), 'o1')
    expect(document.body.textContent).toContain('Procurando os assuntos')

    await vi.advanceTimersByTimeAsync(2000)
    await vi.advanceTimersByTimeAsync(2000)
    const result = document.querySelector('[data-testid=content-import-result]')!
    expect(result.textContent).toContain('Vai para a sua trilha')
    expect(result.textContent).toContain('Temos, em outro objetivo')
    expect(result.textContent).toContain('Química orgânica')

    const apply = document.querySelector<HTMLButtonElement>('[data-testid=content-import-apply]')!
    expect(apply.textContent).toContain('Adicionar 1 à trilha')
    apply.click()
    await flushPromises()
    expect(mocks.applyContentImport).toHaveBeenCalledWith('i1', 'o1', ['t1'])
    expect(wrapper.emitted('applied')).toEqual([[1, 0]])
    wrapper.unmount()
  })

  it('só envia o que o aluno deixou marcado', async () => {
    vi.useFakeTimers()
    mocks.startContentImport.mockResolvedValue({ id: 'i1', status: 'RECEBIDA' })
    mocks.getContentImport.mockResolvedValue({
      ...analysed,
      matched: [
        {
          heading: 'Funções',
          topicId: 't1',
          topic: 'Funções',
          subject: 'Matemática',
          inObjective: true,
        },
        {
          heading: 'Trigonometria',
          topicId: 't3',
          topic: 'Trigonometria',
          subject: 'Matemática',
          inObjective: true,
        },
      ],
    })
    mocks.applyContentImport.mockResolvedValue({ ...analysed, status: 'APLICADA', addedTopics: 1 })
    const wrapper = mount(ContentImportModal, {
      props: { open: true, objectiveId: 'o1' },
      attachTo: document.body,
    })
    choose(new File(['# Funções'], 'ementa.md'))
    await vi.advanceTimersByTimeAsync(2000)
    await vi.advanceTimersByTimeAsync(500)

    const boxes = document.querySelectorAll<HTMLInputElement>(
      '[data-testid=content-import-result] li input[type=checkbox]',
    )
    expect([...boxes].map((box) => box.checked)).toEqual([true, true])
    boxes[0]!.click()
    await flushPromises()
    const apply = document.querySelector<HTMLButtonElement>('[data-testid=content-import-apply]')!
    expect(apply.textContent).toContain('Adicionar 1 à trilha')
    apply.click()
    await flushPromises()
    expect(mocks.applyContentImport).toHaveBeenCalledWith('i1', 'o1', ['t3'])
    wrapper.unmount()
  })

  it('um erro passageiro de rede não encerra o acompanhamento', async () => {
    vi.useFakeTimers()
    mocks.startContentImport.mockResolvedValue({ id: 'i1', status: 'RECEBIDA' })
    mocks.getContentImport
      .mockResolvedValueOnce({ ...analysed, status: 'LIDA', matched: [], unmatched: [] })
      .mockResolvedValueOnce({ ...analysed, status: 'LIDA', matched: [], unmatched: [] })
      .mockResolvedValueOnce({ ...analysed, status: 'LIDA', matched: [], unmatched: [] })
      .mockResolvedValueOnce({ ...analysed, status: 'LIDA', matched: [], unmatched: [] })
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValue(analysed)
    const wrapper = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    choose(new File(['# Funções'], 'ementa.md'))
    await vi.advanceTimersByTimeAsync(2000 * 7)
    expect(document.querySelector('[role=alert]')).toBeNull()
    expect(document.querySelector('[data-testid=content-import-result]')).not.toBeNull()
    wrapper.unmount()
  })

  it('adiciona os não encontrados como assuntos pessoais, com pesquisa só se o aluno marcar', async () => {
    vi.useFakeTimers()
    mocks.startContentImport.mockResolvedValue({ id: 'i1', status: 'RECEBIDA' })
    mocks.getContentImport.mockResolvedValue(analysed)
    mocks.applyContentImport.mockResolvedValue({ ...analysed, status: 'APLICADA', addedTopics: 1 })
    mocks.personalizeContentImport.mockResolvedValue({ created: 1, items: [] })
    const wrapper = mount(ContentImportModal, {
      props: { open: true, objectiveId: 'o1' },
      attachTo: document.body,
    })
    choose(new File(['# Funções'], 'ementa.md'))
    await vi.advanceTimersByTimeAsync(2500)

    expect(document.querySelector('[data-testid=content-import-research]')).toBeNull()
    const personal = document.querySelector<HTMLInputElement>(
      '[data-testid=content-import-personalize]',
    )!
    personal.click()
    await flushPromises()
    const research = document.querySelector<HTMLInputElement>(
      '[data-testid=content-import-research]',
    )!
    expect(research.disabled).toBe(false)
    research.click()
    await flushPromises()

    document.querySelector<HTMLButtonElement>('[data-testid=content-import-apply]')!.click()
    await flushPromises()
    expect(mocks.personalizeContentImport).toHaveBeenCalledWith('i1', true)
    expect(wrapper.emitted('applied')).toEqual([[1, 1]])
    wrapper.unmount()
  })

  it('sem pesquisa disponível a opção fica travada, e se o passo pessoal falha não repete o apply', async () => {
    vi.useFakeTimers()
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: false,
      researchLimit: 0,
      researchLeft: 0,
      items: [],
    })
    mocks.startContentImport.mockResolvedValue({ id: 'i1', status: 'RECEBIDA' })
    mocks.getContentImport.mockResolvedValue(analysed)
    mocks.applyContentImport.mockResolvedValue({ ...analysed, status: 'APLICADA', addedTopics: 1 })
    mocks.personalizeContentImport
      .mockRejectedValueOnce(new Error('Limite'))
      .mockResolvedValue({ created: 1, items: [] })
    const wrapper = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    choose(new File(['# Funções'], 'ementa.md'))
    await vi.advanceTimersByTimeAsync(2500)
    document.querySelector<HTMLInputElement>('[data-testid=content-import-personalize]')!.click()
    await flushPromises()
    expect(
      document.querySelector<HTMLInputElement>('[data-testid=content-import-research]')!.disabled,
    ).toBe(true)

    const apply = document.querySelector<HTMLButtonElement>('[data-testid=content-import-apply]')!
    apply.click()
    await flushPromises()
    expect(document.querySelector('[role=alert]')!.textContent).toContain('Limite')
    apply.click()
    await flushPromises()
    expect(mocks.applyContentImport).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('applied')).toEqual([[1, 1]])
    wrapper.unmount()
  })

  it('mostra o motivo quando a leitura falha', async () => {
    mocks.startContentImport.mockResolvedValue({ id: 'i2', status: 'RECEBIDA' })
    mocks.getContentImport.mockResolvedValue({
      ...analysed,
      id: 'i2',
      status: 'FALHOU',
      failureReason: 'Este PDF não tem texto (parece escaneado).',
    })
    const wrapper = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    choose(new File(['%PDF'], 'ementa.pdf'))
    await flushPromises()
    expect(document.querySelector('[role=alert]')!.textContent).toContain('escaneado')
    wrapper.unmount()
  })

  it('mostra quantas pesquisas restam no mês e trava a opção quando acabaram', async () => {
    vi.useFakeTimers()
    mocks.startContentImport.mockResolvedValue({ id: 'i1', status: 'RECEBIDA' })
    mocks.getContentImport.mockResolvedValue(analysed)
    const wrapper = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    choose(new File(['# Funções'], 'ementa.md'))
    await vi.advanceTimersByTimeAsync(2500)
    document.querySelector<HTMLInputElement>('[data-testid=content-import-personalize]')!.click()
    await flushPromises()
    const research = () =>
      document.querySelector<HTMLInputElement>('[data-testid=content-import-research]')!
    expect(research().disabled).toBe(false)
    expect(document.body.textContent).toContain('Restam 3 de 5 pesquisas este mês')
    // A opção de assuntos pessoais também avisa que é experimental.
    expect(document.querySelector('[data-testid=experimental-badge]')).not.toBeNull()
    wrapper.unmount()

    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: true,
      researchLimit: 5,
      researchLeft: 0,
      items: [],
    })
    const spent = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    choose(new File(['# Funções'], 'ementa.md'))
    await vi.advanceTimersByTimeAsync(2500)
    document.querySelector<HTMLInputElement>('[data-testid=content-import-personalize]')!.click()
    await flushPromises()
    expect(research().disabled).toBe(true)
    expect(document.body.textContent).toContain('Você usou as 5 pesquisas do seu plano este mês')
    spent.unmount()
  })

  it('teto global do mês esgotado: explica que é de todos os usuários, não do plano do aluno', async () => {
    vi.useFakeTimers()
    mocks.listPersonalTopics.mockResolvedValue({
      researchAvailable: false,
      researchPaused: true,
      researchLimit: 6,
      researchLeft: 0,
      items: [],
    })
    mocks.startContentImport.mockResolvedValue({ id: 'i1', status: 'RECEBIDA' })
    mocks.getContentImport.mockResolvedValue(analysed)
    const wrapper = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    choose(new File(['# Funções'], 'ementa.md'))
    await vi.advanceTimersByTimeAsync(2500)
    document.querySelector<HTMLInputElement>('[data-testid=content-import-personalize]')!.click()
    await flushPromises()
    expect(
      document.querySelector<HTMLInputElement>('[data-testid=content-import-research]')!.disabled,
    ).toBe(true)
    expect(document.body.textContent).toContain('somando todos os usuários')
    expect(document.body.textContent).not.toContain('pesquisas do seu plano este mês')
    wrapper.unmount()
  })

  it('a ajuda abre ao passar o cursor e ao focar pelo teclado, e fecha ao sair', async () => {
    const wrapper = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    const toggle = document.querySelector<HTMLButtonElement>(
      '[data-testid=content-import-help-toggle]',
    )!
    const area = toggle.parentElement!
    const help = () => document.querySelector('[data-testid=content-import-help]')

    area.dispatchEvent(new MouseEvent('mouseenter'))
    await flushPromises()
    expect(help()!.getAttribute('role')).toBe('tooltip')
    expect(toggle.getAttribute('aria-describedby')).toBe(help()!.id)
    area.dispatchEvent(new MouseEvent('mouseleave'))
    await flushPromises()
    expect(help()).toBeNull()

    toggle.focus()
    await flushPromises()
    expect(help()!.textContent).toContain('Guardamos só os títulos')
    toggle.blur()
    await flushPromises()
    expect(help()).toBeNull()
    wrapper.unmount()
  })

  it('arrastar e soltar envia o arquivo; dois arquivos de uma vez são recusados', async () => {
    mocks.startContentImport.mockResolvedValue({ id: 'i1', status: 'RECEBIDA' })
    mocks.getContentImport.mockResolvedValue({
      ...analysed,
      status: 'RECEBIDA',
      titles: [],
      matched: [],
      unmatched: [],
    })
    const wrapper = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    const zone = document.querySelector<HTMLElement>('[data-testid=content-import-drop]')!
    const drop = (files: File[]) => {
      const event = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: { files } })
      zone.dispatchEvent(event)
    }

    zone.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(zone.textContent).toContain('Solte para enviar')

    drop([new File(['a'], 'a.md'), new File(['b'], 'b.md')])
    await flushPromises()
    expect(document.querySelector('[role=alert]')!.textContent).toContain('um arquivo por vez')
    expect(mocks.startContentImport).not.toHaveBeenCalled()

    drop([new File(['# Funções'], 'ementa.md')])
    await flushPromises()
    expect(mocks.startContentImport).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('ementa.md')
    wrapper.unmount()
  })

  it('mostra os títulos na ordem do arquivo e marca cada um com ✓ ou ✗, um por vez', async () => {
    vi.useFakeTimers()
    mocks.startContentImport.mockResolvedValue({ id: 'i1', status: 'RECEBIDA' })
    mocks.getContentImport
      .mockResolvedValueOnce({ ...analysed, status: 'LIDA', matched: [], unmatched: [] })
      .mockResolvedValue(analysed)
    const wrapper = mount(ContentImportModal, { props: { open: true }, attachTo: document.body })
    const states = () =>
      [...document.querySelectorAll('[data-testid=content-import-rows] li')].map((li) => [
        li.querySelector('.truncate')!.textContent,
        li.getAttribute('data-state'),
      ])

    choose(new File(['# Funções'], 'ementa.md'))
    await flushPromises()
    // Lido, ainda não conferido: os títulos já aparecem, todos "conferindo".
    expect(states()).toEqual([
      ['Funções', 'pending'],
      ['Química orgânica', 'pending'],
      ['Ética', 'pending'],
    ])
    expect(document.querySelector('[data-testid=content-import-apply]')).toBeNull()

    await vi.advanceTimersByTimeAsync(2000) // chega o resultado
    await vi.advanceTimersByTimeAsync(130) // confere o primeiro
    expect(states().map(([, state]) => state)).toEqual(['trail', 'pending', 'pending'])
    await vi.advanceTimersByTimeAsync(1000)
    expect(states()).toEqual([
      ['Funções', 'trail'],
      ['Química orgânica', 'missing'],
      ['Ética', 'elsewhere'],
    ])
    const rows = document.querySelectorAll('[data-testid=content-import-rows] li')
    expect(rows[0]!.querySelector('.bi-check-circle-fill')).not.toBeNull()
    expect(rows[1]!.querySelector('.bi-x-circle-fill')).not.toBeNull()
    expect(rows[1]!.textContent).toContain('Ainda não temos')
    expect(document.body.textContent).toContain('3 de 3 conferidos')
    wrapper.unmount()
  })
})
