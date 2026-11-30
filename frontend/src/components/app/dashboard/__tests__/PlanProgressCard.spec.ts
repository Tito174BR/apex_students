import { describe, expect, it } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'
import PlanProgressCard, { type PlanProgress } from '../PlanProgressCard.vue'

const progress = (pace: PlanProgress['pace']): PlanProgress => ({
  studied: 3,
  total: 12,
  mastered: 1,
  dueReviews: 2,
  pace,
})

function mountCard(props: Partial<InstanceType<typeof PlanProgressCard>['$props']> = {}) {
  return mount(PlanProgressCard, {
    props: {
      goalLabel: 'ENEM',
      loading: false,
      progress: progress({ weeksLeft: 7, onTrack: true }),
      next: { title: 'Regra de três', detail: 'Revisão · Matemática', to: '/aprender/mat/r3' },
      deadlineLabel: '1 a 3 meses',
      ...props,
    },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
}

describe('PlanProgressCard (BR-STUDY-019)', () => {
  it('mostra o próximo passo, as revisões vencidas e o ritmo dentro do prazo', () => {
    const wrapper = mountCard()
    expect(wrapper.get('[data-testid=plan-next]').text()).toContain('Regra de três')
    expect(wrapper.findAllComponents(RouterLinkStub)[0]!.props('to')).toBe('/aprender/mat/r3')
    expect(wrapper.get('[data-testid=plan-reviews]').text()).toContain('2 revisões para hoje')
    expect(wrapper.text()).toContain('3 de 12 assuntos estudados')
    expect(wrapper.get('[data-testid=plan-pace]').text()).toContain('faltam ~7 semanas')
    expect(wrapper.get('[data-testid=plan-pace]').text()).toContain('Dentro do prazo (1 a 3 meses)')
  })

  it('acima do prazo, sem prazo para comparar e antes da primeira sessão', () => {
    expect(
      mountCard({ progress: progress({ weeksLeft: 30, onTrack: false }) })
        .get('[data-testid=plan-pace]')
        .text(),
    ).toContain('Acima do prazo')
    const noDeadline = mountCard({ progress: progress({ weeksLeft: 30, onTrack: null }) })
    expect(noDeadline.get('[data-testid=plan-pace]').text()).not.toContain('prazo')
    expect(
      mountCard({ progress: progress(null), next: null })
        .get('[data-testid=plan-pace]')
        .text(),
    ).toContain('depois da primeira sessão')
  })

  it('sem próximo passo nem revisão, não inventa conteúdo', () => {
    const wrapper = mountCard({ next: null, progress: { ...progress(null), dueReviews: 0 } })
    expect(wrapper.find('[data-testid=plan-next]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=plan-reviews]').text()).toContain('Nenhuma revisão vencida')
  })
})
