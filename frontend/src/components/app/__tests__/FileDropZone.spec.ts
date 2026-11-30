import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import FileDropZone from '../FileDropZone.vue'

const drop = (zone: Element, files: File[]) => {
  const event = new Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', { value: { files } })
  zone.dispatchEvent(event)
}

describe('FileDropZone', () => {
  it('soltar um arquivo entrega o arquivo; dois de uma vez são recusados', async () => {
    const wrapper = mount(FileDropZone, { props: { testid: 'zona' } })
    const zone = wrapper.get('[data-testid=zona]').element
    zone.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Solte para enviar')

    drop(zone, [new File(['a'], 'a.md'), new File(['b'], 'b.md')])
    expect(wrapper.emitted('reject')![0]).toEqual(['Envie um arquivo por vez.'])
    expect(wrapper.emitted('file')).toBeUndefined()

    const one = new File(['x'], 'plano.pdf')
    drop(zone, [one])
    expect(wrapper.emitted('file')![0]).toEqual([one])
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Arraste o arquivo')
  })

  it('escolher pelo clique também entrega, e desligada não entrega nada', async () => {
    const wrapper = mount(FileDropZone, { props: { inputTestid: 'campo', testid: 'zona' } })
    const input = wrapper.get('[data-testid=campo]').element as HTMLInputElement
    const file = new File(['x'], 'a.md')
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change'))
    expect(wrapper.emitted('file')![0]).toEqual([file])

    await wrapper.setProps({ disabled: true })
    drop(wrapper.get('[data-testid=zona]').element, [new File(['y'], 'b.md')])
    expect(wrapper.emitted('file')).toHaveLength(1)
  })

  it('com multiple entrega todos os arquivos juntos, soltos ou escolhidos', () => {
    const wrapper = mount(FileDropZone, {
      props: { multiple: true, testid: 'zona', inputTestid: 'campo' },
    })
    const files = [new File(['a'], 'a.md'), new File(['b'], 'b.md')]
    drop(wrapper.get('[data-testid=zona]').element, files)
    expect(wrapper.emitted('files')![0]).toEqual([files])
    expect(wrapper.emitted('reject')).toBeUndefined()

    const input = wrapper.get('[data-testid=campo]').element as HTMLInputElement
    expect(input.multiple).toBe(true)
    Object.defineProperty(input, 'files', { value: files, configurable: true })
    input.dispatchEvent(new Event('change'))
    expect(wrapper.emitted('files')![1]).toEqual([files])
  })

  it('mostra os formatos aceitos', () => {
    const wrapper = mount(FileDropZone, {
      props: { formats: [{ icon: 'bi-file-earmark-pdf', label: '.pdf' }], note: 'até 5 MB' },
    })
    expect(wrapper.text()).toContain('.pdf')
    expect(wrapper.text()).toContain('até 5 MB')
  })

  it('arquivo solto fora da área (ou com a área desligada) não faz o navegador sair da página', async () => {
    const wrapper = mount(FileDropZone, {
      props: { testid: 'zona', disabled: true },
      attachTo: document.body,
    })
    const fileDrag = (type: string) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [] } })
      document.body.dispatchEvent(event)
      return event
    }
    expect(fileDrag('dragover').defaultPrevented).toBe(true)
    expect(fileDrag('drop').defaultPrevented).toBe(true)
    // Arrastar texto não é interceptado.
    const text = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(text, 'dataTransfer', { value: { types: ['text/plain'] } })
    document.body.dispatchEvent(text)
    expect(text.defaultPrevented).toBe(false)
    wrapper.unmount()
  })
})
