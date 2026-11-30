import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import PersonalContentsCard from '../PersonalContentsCard.vue'
import type { PersonalTopic } from '@/lib/api'

const topic = (over: Partial<PersonalTopic>): PersonalTopic =>
  ({
    id: 't',
    title: 'Assunto',
    importId: 'i1',
    sessions: 0,
    reviewDue: false,
    ...over,
  }) as PersonalTopic

function mountCard(props: InstanceType<typeof PersonalContentsCard>['$props']) {
  const router = createRouter({ history: createMemoryHistory(), routes: [] })
  return mount(PersonalContentsCard, { props, global: { plugins: [router] } })
}

describe('PersonalContentsCard (home do conteúdo personalizado)', () => {
  const contents = [
    { importId: 'i1', name: 'Plano IFPA' },
    { importId: 'i2', name: 'Apostila' },
  ]

  it('mostra um cartão por conteúdo, com progresso e o próximo passo', () => {
    const wrapper = mountCard({
      topics: [
        topic({ id: 'a', title: 'Pods', sessions: 2 }),
        topic({ id: 'b', title: 'Services' }),
        topic({ id: 'c', title: 'Anatomia', importId: 'i2', sessions: 1, reviewDue: true }),
      ],
      contents,
      limit: 3,
    })
    const cards = wrapper.findAll('[data-testid=personal-content-card]')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.text()).toContain('Plano IFPA')
    expect(cards[0]!.text()).toContain('2 assuntos · 1 estudado')
    expect(cards[0]!.text()).toContain('Próximo: Services')
    expect(cards[0]!.get('[role=progressbar]').attributes('aria-valuenow')).toBe('50')
    // Revisão vencida é o próximo passo e a ação vira "Revisar".
    expect(cards[1]!.text()).toContain('Revisar')
    expect(wrapper.text()).toContain('2 de 3 no seu plano')
  })

  it('dentro do limite oferece adicionar outro; no limite, leva aos planos', () => {
    const topics = [topic({ id: 'a' }), topic({ id: 'b', importId: 'i2' })]
    const open = mountCard({ topics, contents, limit: 3 })
    expect(open.get('[data-testid=personal-content-add]').text()).toContain(
      'Adicionar outro conteúdo',
    )
    expect(open.find('a[href="/agent"]').exists()).toBe(true)
    const full = mountCard({ topics, contents, limit: 2 })
    expect(full.get('[data-testid=personal-content-add]').text()).toContain(
      'Limite do plano atingido',
    )
    expect(full.find('a[href="/planos"]').exists()).toBe(true)
  })

  it('sem limite (administrador) nunca trava o atalho de adicionar', () => {
    const wrapper = mountCard({
      topics: [topic({ id: 'a' })],
      contents: [contents[0]!],
      limit: null,
    })
    expect(wrapper.text()).not.toContain('no seu plano')
    expect(wrapper.find('a[href="/agent"]').exists()).toBe(true)
  })
})
