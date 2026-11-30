import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getTopicCommunityLinks: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getTopicRecommendations: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', () => ({ api: mocks }))

import RecommendationsCard from '../RecommendationsCard.vue'

const props = { topicRef: 'mat-uuid:topic-uuid', topicTitle: 'Regra de três' }

describe('RecommendationsCard (BR-RECO-001)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('comunidade primeiro, depois o aprovado, sem repetir link e abrindo em nova aba', async () => {
    mocks.getTopicCommunityLinks.mockResolvedValue({
      items: [
        {
          kind: 'VIDEO',
          url: 'https://youtu.be/a',
          postId: 'p1',
          author: { id: 'u', name: 'Ana' },
          usefulCount: 3,
        },
      ],
    })
    mocks.getTopicRecommendations.mockResolvedValue({
      items: [
        { id: 'r1', kind: 'VIDEO', url: 'https://youtu.be/a', title: 'Repetido' },
        { id: 'r2', kind: 'BOOK', url: 'https://www.gutenberg.org/x', title: 'Livro livre' },
      ],
    })
    const wrapper = mount(RecommendationsCard, { props })
    await flushPromises()

    expect(mocks.getTopicCommunityLinks).toHaveBeenCalledWith('topic-uuid')
    expect(mocks.getTopicRecommendations).toHaveBeenCalledWith('mat-uuid:topic-uuid')
    const links = wrapper.findAll('a')
    expect(links.map((a) => a.attributes('href'))).toEqual([
      'https://youtu.be/a',
      'https://www.gutenberg.org/x',
    ])
    expect(links[0]!.text()).toContain('Postado por Ana')
    expect(links[0]!.text()).toContain('Comunidade')
    expect(links[1]!.text()).toContain('Livro · gutenberg.org')
    expect(links[1]!.attributes('target')).toBe('_blank')
    expect(links[1]!.attributes('rel')).toContain('noopener')
  })

  it('vazio convida a postar; as duas fontes falhando mostram o erro', async () => {
    mocks.getTopicCommunityLinks.mockResolvedValue({ items: [] })
    mocks.getTopicRecommendations.mockResolvedValue({ items: [] })
    const empty = mount(RecommendationsCard, { props })
    await flushPromises()
    expect(empty.text()).toContain('Ainda não há recomendações')

    mocks.getTopicCommunityLinks.mockRejectedValue(new Error('x'))
    mocks.getTopicRecommendations.mockRejectedValue(new Error('x'))
    const failed = mount(RecommendationsCard, { props })
    await flushPromises()
    expect(failed.text()).toContain('Não foi possível carregar')
  })
})
