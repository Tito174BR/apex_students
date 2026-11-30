import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  reportGroup: vi.fn<(...a: unknown[]) => Promise<void>>(),
  reportCommunity: vi.fn<(...a: unknown[]) => Promise<void>>(),
}))
vi.mock('@/lib/socialApi', () => ({ socialApi: api }))

import ReportSpaceModal from '../ReportSpaceModal.vue'
import { useUiStore } from '@/stores/ui'

function mountModal(kind: 'group' | 'community') {
  return mount(ReportSpaceModal, {
    props: { open: true, kind, id: 'x1', name: 'Revisão BB' },
    global: { stubs: { Teleport: true } },
  })
}

describe('ReportSpaceModal (BR-SOCIAL-016)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    api.reportGroup.mockReset()
    api.reportCommunity.mockReset()
  })

  it('denuncia o grupo com motivo e comentário e avisa quem denunciou', async () => {
    api.reportGroup.mockResolvedValue(undefined)
    const wrapper = mountModal('group')
    await wrapper.get('input[value=SPAM]').setValue(true)
    await wrapper.get('textarea').setValue('  vendem curso  ')
    await wrapper.get('[data-testid=report-space]').trigger('submit')
    await flushPromises()
    expect(api.reportGroup).toHaveBeenCalledWith('x1', { reason: 'SPAM', comment: 'vendem curso' })
    expect(useUiStore().toastMessage).toContain('Denúncia enviada')
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('comunidade usa a rota da comunidade e mostra o erro sem fechar', async () => {
    api.reportCommunity.mockRejectedValue(new Error('boom'))
    const wrapper = mountModal('community')
    await wrapper.get('[data-testid=report-space]').trigger('submit')
    await flushPromises()
    expect(api.reportCommunity).toHaveBeenCalledWith('x1', { reason: 'ABUSE', comment: undefined })
    expect(wrapper.get('[role=alert]').text()).toContain('Não foi possível')
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })
})
