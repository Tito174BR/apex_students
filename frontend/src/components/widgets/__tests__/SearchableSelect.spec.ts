import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SearchableSelect from '../SearchableSelect.vue'

const options = [
  { id: 'CONCURSO_BB', label: 'Banco do Brasil — Escriturário', group: 'Nacional', partial: true },
  { id: 'CONCURSO_TRT', label: 'TRT-4', group: 'Rio Grande do Sul (RS)' },
]

describe('SearchableSelect', () => {
  it('marca programa parcial e explica ao escolher (sem cursor no celular)', async () => {
    const wrapper = mount(SearchableSelect, { props: { options, modelValue: null } })
    const tags = wrapper.findAll('.content-tag')
    expect(tags).toHaveLength(1)
    expect(tags[0]!.text()).toContain('Parcial')
    expect(wrapper.find('[role="note"]').exists()).toBe(false)
    await wrapper.setProps({ modelValue: 'CONCURSO_BB' })
    expect(wrapper.find('[role="note"]').text()).toContain('conteúdo parcial')
    await wrapper.setProps({ modelValue: 'CONCURSO_TRT' })
    expect(wrapper.find('[role="note"]').exists()).toBe(false)
  })

  it('busca também pelo grupo (estado)', async () => {
    const wrapper = mount(SearchableSelect, { props: { options, modelValue: null } })
    await wrapper.find('input').setValue('rio grande')
    expect(wrapper.findAll('.option-list li')).toHaveLength(1)
    expect(wrapper.text()).toContain('TRT-4')
  })
})
