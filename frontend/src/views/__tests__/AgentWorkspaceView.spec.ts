import { beforeEach, describe, expect, it, vi } from 'vitest'

const confirmMock = vi.hoisted(() => vi.fn<(...a: unknown[]) => Promise<boolean>>())
vi.mock('@/composables/useConfirm', () => ({ confirmAction: confirmMock }))
const routerPush = vi.hoisted(() => vi.fn<(to: string) => Promise<void>>())
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push: routerPush }),
}))
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useOnboardingStore } from '@/stores/onboarding'

const mocks = vi.hoisted(() => ({
  listAgentDocuments: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  listAgentMemories: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  uploadAgentDocument: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  listJobs: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  deleteAgentDocument: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  getAgentDocumentPreview: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  getAgentDocumentImport: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  eraseContentImport: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  listContentImports: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  listPersonalTopics: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  validateObjective: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: mocks,
}))

import AgentWorkspaceView from '../AgentWorkspaceView.vue'
import ContentImportModal from '@/components/app/ContentImportModal.vue'
import { ApiError } from '@/lib/api'
import { useOrganizationStore } from '@/stores/organization'
import { useAuthStore } from '@/stores/auth'

const doc = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  filename: 'Plano.pdf',
  contentType: 'application/pdf',
  visibility: 'PRIVATE',
  indexStatus: 'FAILED',
  indexError: 'RAG indisponível: o serviço de leitura de documentos não está configurado.',
  ownerUserId: 'u',
  createdAt: 'x',
  updatedAt: 'x',
  ...over,
})

function mountView() {
  const organizations = useOrganizationStore()
  organizations.items = [{ id: 'o1', name: 'A', slug: 'a', role: 'OWNER' }] as never
  organizations.activeId = 'o1'
  return mount(AgentWorkspaceView, { attachTo: document.body })
}

const drop = (zone: Element, files: File[]) => {
  const event = new Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', { value: { files } })
  zone.dispatchEvent(event)
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.listAgentDocuments.mockResolvedValue({ items: [doc()] })
  mocks.listAgentMemories.mockResolvedValue({ items: [] })
  mocks.listJobs.mockResolvedValue({ items: [] })
  mocks.getAgentDocumentPreview.mockResolvedValue({ supported: true, sections: [] })
  mocks.getAgentDocumentImport.mockResolvedValue({ import: null })
  mocks.listContentImports.mockResolvedValue({ items: [] })
  useAuthStore().user = { id: 'u' } as never
})

async function openLibrary(wrapper: ReturnType<typeof mountView>) {
  await wrapper.get('[data-testid=agent-library-open]').trigger('click')
  await flushPromises()
}

describe('AgentWorkspaceView: biblioteca de documentos', () => {
  it('arrastar e soltar envia com a visibilidade escolhida e recarrega a lista', async () => {
    mocks.uploadAgentDocument.mockResolvedValue(doc({ indexStatus: 'READY', indexError: null }))
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('input[value=ORGANIZATION]').setValue(true)

    const file = new File(['x'], 'apostila.pdf')
    drop(wrapper.get('[data-testid=agent-library-drop]').element, [file])
    await flushPromises()

    expect(mocks.uploadAgentDocument).toHaveBeenCalledWith(file, 'ORGANIZATION')
    expect(mocks.listAgentDocuments).toHaveBeenCalledTimes(2)
    expect(wrapper.find('input[type=file]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('mostra a mensagem clara quando o arquivo já foi enviado, sem texto do banco', async () => {
    mocks.uploadAgentDocument.mockRejectedValue(
      new ApiError(409, 'DOCUMENT_DUPLICATE', 'Este arquivo já foi enviado para esta organização.'),
    )
    const wrapper = mountView()
    await flushPromises()
    drop(wrapper.get('[data-testid=agent-library-drop]').element, [new File(['x'], 'Plano.pdf')])
    await flushPromises()
    const alert = wrapper.get('[role=alert]').text()
    expect(alert).toContain('já foi enviado')
    expect(alert).not.toContain('constraint')
    wrapper.unmount()
  })

  it('arquivo acima de 5 MB ou vazio nem sai do navegador e recebe aviso amigável', async () => {
    const wrapper = mountView()
    await flushPromises()
    const big = new File([new Uint8Array(6 * 1024 * 1024)], 'livro.pdf')
    const wrong = new File([], 'vazio.pdf')
    drop(wrapper.get('[data-testid=agent-library-drop]').element, [big, wrong])
    await flushPromises()
    expect(mocks.uploadAgentDocument).not.toHaveBeenCalled()
    const alert = wrapper.get('[role=alert]').text()
    expect(alert).toContain('livro.pdf')
    expect(alert).toContain('limite é de 5 MB')
    expect(alert).toContain('vazio.pdf')
    expect(alert).not.toMatch(/413|HTTP/)
    wrapper.unmount()
  })

  it('vários arquivos vão um por vez e a falha de um não impede os demais', async () => {
    mocks.uploadAgentDocument
      .mockRejectedValueOnce(new ApiError(413, undefined, 'Arquivo grande demais'))
      .mockResolvedValue(doc({ indexStatus: 'PENDING', indexError: null }))
    const wrapper = mountView()
    await flushPromises()
    const files = [new File(['a'], 'a.pdf'), new File(['b'], 'b.pdf')]
    drop(wrapper.get('[data-testid=agent-library-drop]').element, files)
    await flushPromises()

    expect(mocks.uploadAgentDocument).toHaveBeenNthCalledWith(1, files[0], 'PRIVATE')
    expect(mocks.uploadAgentDocument).toHaveBeenNthCalledWith(2, files[1], 'PRIVATE')
    expect(wrapper.get('[role=alert]').text()).toContain('a.pdf: Esse arquivo é grande demais')
    wrapper.unmount()
  })

  it('enquanto indexa, consulta com espera crescente e para quando termina', async () => {
    vi.useFakeTimers()
    try {
      mocks.listJobs.mockResolvedValue({ items: [{ id: 'j1', status: 'PROCESSING' }] })
      const wrapper = mountView()
      await flushPromises()
      expect(mocks.listJobs).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(2_000)
      expect(mocks.listJobs).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(3_999)
      expect(mocks.listJobs).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect(mocks.listJobs).toHaveBeenCalledTimes(3)

      mocks.listJobs.mockResolvedValue({ items: [{ id: 'j1', status: 'DONE' }] })
      await vi.advanceTimersByTimeAsync(8_000)
      expect(mocks.listJobs).toHaveBeenCalledTimes(4)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(mocks.listJobs).toHaveBeenCalledTimes(4)
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('enquanto exclui, o botão mostra carregamento e não aceita outro clique', async () => {
    let finish!: () => void
    mocks.deleteAgentDocument.mockReturnValue(new Promise<void>((r) => (finish = r)))
    confirmMock.mockResolvedValue(true)
    const wrapper = mountView()
    await flushPromises()
    await openLibrary(wrapper)
    const button = wrapper.get('button[aria-label="Excluir documento"]')
    await button.trigger('click')
    const busy = wrapper.get('button[aria-busy=true]')
    expect(busy.attributes('aria-label')).toBe('Excluindo documento')
    expect(busy.attributes('disabled')).toBeDefined()
    expect(busy.find('.animate-spin').exists()).toBe(true)
    await busy.trigger('click')
    expect(mocks.deleteAgentDocument).toHaveBeenCalledTimes(1)
    finish()
    await flushPromises()
    expect(wrapper.find('button[aria-busy=true]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('em vez da lista, um botão com a contagem abre a modal dos conteúdos', async () => {
    mocks.listAgentDocuments.mockResolvedValue({
      items: [doc(), doc({ id: 'd2', filename: 'b.md', indexStatus: 'READY', indexError: null })],
    })
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).not.toContain('Plano.pdf')
    const open = wrapper.get('[data-testid=agent-library-open]')
    expect(open.text()).toContain('2 arquivos')
    expect(open.text()).toContain('1 com falha')
    await openLibrary(wrapper)
    expect(wrapper.find('[data-testid=agent-documents-modal]').exists()).toBe(true)
    await wrapper.get('button[aria-label="Fechar"]').trigger('click')
    expect(wrapper.find('[data-testid=agent-documents-modal]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('selecionar um documento mostra os assuntos e o conteúdo dele', async () => {
    mocks.listAgentDocuments.mockResolvedValue({
      items: [doc(), doc({ id: 'd2', filename: 'funcoes.md', indexStatus: 'READY' })],
    })
    mocks.getAgentDocumentPreview.mockImplementation(async (id) =>
      id === 'd2'
        ? {
            supported: true,
            sections: [
              { title: 'Funções afins', items: ['Definição e gráfico.', 'Coeficiente angular.'] },
            ],
          }
        : { supported: true, sections: [] },
    )
    const wrapper = mountView()
    await flushPromises()
    await openLibrary(wrapper)
    expect(mocks.getAgentDocumentPreview).toHaveBeenCalledWith('d1')
    const second = wrapper.findAll('[aria-label="Arquivos importados"] button')[1]!
    await second.trigger('click')
    await flushPromises()
    const detail = wrapper.get('[data-testid=agent-document-detail]').text()
    expect(detail).toContain('funcoes.md')
    expect(detail).toContain('Funções afins')
    expect(detail).toContain('Definição e gráfico.')
    const section = wrapper.get('[data-testid=agent-preview-section]')
    expect(section.get('h4').text()).toBe('Funções afins')
    expect(section.findAll('ol > li').map((li) => li.text())).toEqual([
      'Definição e gráfico.',
      'Coeficiente angular.',
    ])
    expect(second.attributes('aria-current')).toBe('true')
    wrapper.unmount()
  })

  it('quando o progresso muda, volta a consultar em 2 s', async () => {
    vi.useFakeTimers()
    try {
      const job = (progress: number) => ({ items: [{ id: 'j1', status: 'PROCESSING', progress }] })
      mocks.listJobs.mockResolvedValue(job(0))
      const wrapper = mountView()
      await flushPromises()
      await vi.advanceTimersByTimeAsync(2_000)
      await vi.advanceTimersByTimeAsync(4_000)
      expect(mocks.listJobs).toHaveBeenCalledTimes(3)
      mocks.listJobs.mockResolvedValue(job(25))
      await vi.advanceTimersByTimeAsync(8_000)
      expect(mocks.listJobs).toHaveBeenCalledTimes(4)
      await vi.advanceTimersByTimeAsync(2_000)
      expect(mocks.listJobs).toHaveBeenCalledTimes(5)
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  describe('levar para a trilha (BR-IMPORT-008)', () => {
    const ready = (over: Record<string, unknown> = {}) =>
      doc({ filename: 'apostila.pdf', indexStatus: 'READY', indexError: null, ...over })

    it('o dono vê o botão; documento de outra pessoa não', async () => {
      mocks.listAgentDocuments.mockResolvedValue({ items: [ready()] })
      let wrapper = mountView()
      await flushPromises()
      await openLibrary(wrapper)
      expect(wrapper.get('[data-testid=agent-document-to-trail]').text()).toBe(
        'Levar para a trilha',
      )
      wrapper.unmount()

      mocks.listAgentDocuments.mockResolvedValue({ items: [ready({ ownerUserId: 'outra' })] })
      wrapper = mountView()
      await flushPromises()
      await openLibrary(wrapper)
      expect(wrapper.find('[data-testid=agent-document-trail]').exists()).toBe(false)
      wrapper.unmount()
    })

    it('análise pronta mostra os assuntos que a IA identificou (BR-IMPORT-009)', async () => {
      mocks.listAgentDocuments.mockResolvedValue({ items: [ready()] })
      mocks.getAgentDocumentImport.mockResolvedValue({
        import: { id: 'i1', status: 'ANALISADA', titles: ['Kubernetes: Pods', 'Lei 8.112/1990'] },
      })
      const wrapper = mountView()
      await flushPromises()
      await openLibrary(wrapper)
      const subjects = wrapper.get('[aria-label="Assuntos identificados"]')
      expect(subjects.findAll('li').map((li) => li.text())).toEqual([
        'Kubernetes: Pods',
        'Lei 8.112/1990',
      ])
      expect(wrapper.get('[data-testid=agent-document-to-trail]').text()).toBe('Continuar')
      wrapper.unmount()
    })

    it('já aplicado mostra ✓ e ✗ e remove da trilha depois de confirmar', async () => {
      mocks.listAgentDocuments.mockResolvedValue({ items: [ready()] })
      mocks.getAgentDocumentImport.mockResolvedValue({
        import: {
          id: 'i1',
          status: 'APLICADA',
          addedTopics: 1,
          matched: [{ heading: 'Funções', topicId: 't1', topic: 'Funções', subject: 'Matemática' }],
          unmatched: ['Química orgânica'],
        },
      })
      mocks.eraseContentImport.mockResolvedValue(undefined)
      const wrapper = mountView()
      await flushPromises()
      await openLibrary(wrapper)
      const trail = wrapper.get('[data-testid=agent-document-trail]')
      expect(trail.text()).toContain('1 assunto somado')
      expect(trail.find('.bi-check-circle-fill').exists()).toBe(true)
      expect(trail.text()).toContain('Química orgânica')

      confirmMock.mockResolvedValue(false)
      await trail.get('[data-testid=agent-document-remove-from-trail]').trigger('click')
      await flushPromises()
      expect(mocks.eraseContentImport).not.toHaveBeenCalled()

      confirmMock.mockResolvedValue(true)
      mocks.getAgentDocumentImport.mockResolvedValue({ import: null })
      await wrapper.get('[data-testid=agent-document-remove-from-trail]').trigger('click')
      await flushPromises()
      expect(mocks.eraseContentImport).toHaveBeenCalledWith('i1')
      expect(wrapper.find('[data-testid=agent-document-to-trail]').exists()).toBe(true)
      wrapper.unmount()
    })

    it('só com assuntos pessoais criados vira "Ir para a trilha", sem repetir o processo', async () => {
      mocks.listAgentDocuments.mockResolvedValue({ items: [ready()] })
      mocks.getAgentDocumentImport.mockResolvedValue({
        import: { id: 'i1', status: 'ANALISADA', titles: ['Kubernetes: Pods'] },
      })
      mocks.listPersonalTopics.mockResolvedValue({
        items: [
          { id: 'p1', importId: 'i1' },
          { id: 'p2', importId: 'i1' },
          { id: 'p3', importId: 'outra' },
        ],
      })
      const wrapper = mountView()
      await flushPromises()
      await openLibrary(wrapper)
      expect(wrapper.find('[data-testid=agent-document-to-trail]').exists()).toBe(false)
      expect(wrapper.get('[data-testid=agent-document-personal]').text()).toContain(
        '2 assuntos pessoais criados',
      )
      routerPush.mockResolvedValue(undefined)
      mocks.validateObjective.mockResolvedValue({ ok: true })
      await wrapper.get('[data-testid=agent-document-go-trail]').trigger('click')
      await flushPromises()
      expect(routerPush).toHaveBeenCalledWith('/trilha')
      // O conteúdo importado virou um objetivo próprio (BR-PERSONAL-009).
      expect(useOnboardingStore().objectives.some((o) => o.focusId === 'conteudo-pessoal')).toBe(
        true,
      )
      wrapper.unmount()
    })

    it('sem vaga no plano, fica na tela e mostra o motivo, sem criar o objetivo', async () => {
      mocks.listAgentDocuments.mockResolvedValue({ items: [ready()] })
      mocks.getAgentDocumentImport.mockResolvedValue({
        import: { id: 'i1', status: 'ANALISADA', titles: ['Kubernetes: Pods'] },
      })
      mocks.listPersonalTopics.mockResolvedValue({
        items: [{ id: 'p1', importId: 'i1' }],
      })
      mocks.validateObjective.mockResolvedValue({
        ok: false,
        reason: 'LIMIT_REACHED',
        message: 'No plano gratuito você estuda até 2 objetivos ao mesmo tempo.',
      })
      routerPush.mockClear()
      const wrapper = mountView()
      await flushPromises()
      await openLibrary(wrapper)
      await wrapper.get('[data-testid=agent-document-go-trail]').trigger('click')
      await flushPromises()
      expect(wrapper.get('[data-testid=agent-document-trail-error]').text()).toContain(
        'até 2 objetivos',
      )
      expect(routerPush).not.toHaveBeenCalled()
      expect(useOnboardingStore().objectives).toHaveLength(0)
      wrapper.unmount()
    })

    it('ao concluir o processo vai direto para a trilha', async () => {
      mocks.listAgentDocuments.mockResolvedValue({ items: [ready()] })
      mocks.getAgentDocumentImport.mockResolvedValue({ import: null })
      routerPush.mockResolvedValue(undefined)
      const wrapper = mountView()
      await flushPromises()
      await openLibrary(wrapper)
      mocks.validateObjective.mockResolvedValue({ ok: true })
      wrapper.findComponent(ContentImportModal).vm.$emit('applied', 0, 3)
      await flushPromises()
      expect(routerPush).toHaveBeenCalledWith('/trilha')
      wrapper.unmount()
    })
  })

  it('a lista mostra a situação com texto e ícone, e o motivo da falha em destaque', async () => {
    const wrapper = mountView()
    await flushPromises()
    await openLibrary(wrapper)
    const text = wrapper.text()
    expect(text).toContain('Falhou')
    expect(text).toContain('Privado')
    expect(text).toContain('RAG indisponível')
    expect(text).not.toContain('FAILED')
    expect(wrapper.get('[data-testid=agent-library-help-toggle]').attributes('aria-label')).toBe(
      'Como funciona a biblioteca',
    )
    wrapper.unmount()
  })
})
