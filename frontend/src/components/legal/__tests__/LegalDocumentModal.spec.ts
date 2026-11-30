import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import LegalDocumentModal from '../LegalDocumentModal.vue'
import { LEGAL_DOCUMENTS, PRIVACY_VERSION, SUPPORT_EMAIL } from '@/lib/legal'
import { useUiStore } from '@/stores/ui'

describe('LegalDocumentModal: política de privacidade', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Element.prototype.scrollIntoView = () => undefined
  })

  it('fica fechado até alguém abrir um documento', () => {
    expect(mount(LegalDocumentModal).find('[role="dialog"]').exists()).toBe(false)
  })

  it('abre a política com versão, data e índice', () => {
    useUiStore().openLegal('privacy')
    const wrapper = mount(LegalDocumentModal)
    expect(wrapper.get('#legal-title').text()).toBe('Política de Privacidade e Cookies')
    expect(wrapper.get('[data-testid="legal-version"]').text()).toContain(PRIVACY_VERSION)
    expect(wrapper.get('[data-testid="legal-version"]').text()).toContain('15 de novembro de 2026')
    const toc = wrapper.get('[data-testid="legal-toc"]').findAll('button')
    expect(toc).toHaveLength(LEGAL_DOCUMENTS.privacy.sections.length)
    expect(toc[0]?.text()).toBe('Em resumo')
  })

  it('o e-mail de suporte vira link e o resumo aparece em destaque', () => {
    useUiStore().openLegal('privacy')
    const wrapper = mount(LegalDocumentModal)
    const link = wrapper.find(`a[href="mailto:${SUPPORT_EMAIL}"]`)
    expect(link.exists()).toBe(true)
    expect(wrapper.find('.legal-highlight').text()).toContain('Não vendemos seus dados')
  })

  it('fecha pelo botão Entendi', async () => {
    const ui = useUiStore()
    ui.openLegal('privacy')
    const wrapper = mount(LegalDocumentModal)
    await wrapper.get('.legal-footer button').trigger('click')
    expect(ui.legalDocument).toBeNull()
  })

  it('os termos continuam abrindo, com a versão dos termos', () => {
    useUiStore().openLegal('terms')
    const wrapper = mount(LegalDocumentModal)
    expect(wrapper.get('#legal-title').text()).toBe('Termos de Uso')
    expect(wrapper.get('[data-testid="legal-version"]').text()).not.toContain('atualizada em')
  })
})

describe('conteúdo da política de privacidade', () => {
  const text = LEGAL_DOCUMENTS.privacy.sections
    .flatMap((s) => [s.title, ...s.paragraphs])
    .join('\n')

  it('cobre o que o app realmente coleta e faz', () => {
    for (const topic of [
      'flashcards',
      'tutor de IA',
      'mensagens diretas',
      'Aurora Payments',
      'hCaptcha',
      'sinais de risco',
      'LGPD',
      'ANPD',
      'excluí-la em Configurações',
      'hash',
    ]) {
      expect(text, `deveria citar "${topic}"`).toContain(topic)
    }
  })

  it('não promete o que não existe: a exportação é pedida por e-mail', () => {
    expect(text).toContain('A exportação dos seus dados ainda não está disponível')
  })

  it('só deixa em aberto o que depende de dado real ou do jurídico', () => {
    const placeholders = text.match(/\[[^\]]+\]/g) ?? []
    expect(placeholders).toEqual([
      '[Preencher: razão social e CNPJ.]',
      '[Preencher: nome do encarregado.]',
      '[Definir com o jurídico a idade mínima e o consentimento do responsável (LGPD, art. 14).]',
    ])
  })
})
