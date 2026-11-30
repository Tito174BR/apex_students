import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ConfirmDialog from '../ConfirmDialog.vue'
import { answerConfirm, confirmAction } from '@/composables/useConfirm'

afterEach(() => answerConfirm(false))

describe('ConfirmDialog', () => {
  it('mostra a pergunta e resolve true ao confirmar', async () => {
    const wrapper = mount(ConfirmDialog, { attachTo: document.body })
    const answer = confirmAction({
      title: 'Excluir documento?',
      message: 'Some da lista.',
      danger: true,
    })
    await flushPromises()
    expect(wrapper.get('[role=alertdialog]').text()).toContain('Excluir documento?')
    expect(document.activeElement?.getAttribute('data-testid')).toBe('confirm-cancel')
    await wrapper.get('[data-testid=confirm-accept]').trigger('click')
    await expect(answer).resolves.toBe(true)
    expect(wrapper.find('[role=alertdialog]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('Esc, clique fora e Cancelar resolvem false', async () => {
    const wrapper = mount(ConfirmDialog, { attachTo: document.body })
    for (const close of [
      () => wrapper.get('[role=alertdialog]').trigger('keydown', { key: 'Escape' }),
      () => wrapper.get('[role=alertdialog]').trigger('mousedown'),
      () => wrapper.get('[data-testid=confirm-cancel]').trigger('click'),
    ]) {
      const answer = confirmAction({ title: 'Continuar?' })
      await flushPromises()
      await close()
      await expect(answer).resolves.toBe(false)
    }
    wrapper.unmount()
  })

  it('nova pergunta cancela a anterior', async () => {
    const first = confirmAction({ title: 'A?' })
    const second = confirmAction({ title: 'B?' })
    await expect(first).resolves.toBe(false)
    answerConfirm(true)
    await expect(second).resolves.toBe(true)
  })
})
