import { describe, expect, it } from 'vitest'
import { countHashtags, extractHashtags, splitHashtags, tagKey } from '../hashtags'

describe('hashtags', () => {
  it('normaliza acento e maiúsculas', () => {
    expect(tagKey('#Frações')).toBe('fracoes')
    expect(extractHashtags('#Frações e #fracoes e #ENEM2026')).toEqual(['fracoes', 'enem2026'])
  })

  it('ignora #1, âncoras de URL, palavras coladas e tags de uma letra', () => {
    expect(extractHashtags('questão #1 em site.com/#topo, a#b e #x')).toEqual([])
  })

  it('aceita no começo, depois de pontuação e de quebra de linha', () => {
    expect(extractHashtags('#enem (#redacao)\n#dica_de_estudo.')).toEqual([
      'enem',
      'redacao',
      'dica_de_estudo',
    ])
  })

  it('respeita o limite, mas conta todas', () => {
    const text = Array.from({ length: 12 }, (_, i) => `#tag${i}`).join(' ')
    expect(extractHashtags(text)).toHaveLength(10)
    expect(countHashtags(text)).toBe(12)
  })

  it('quebra o texto mantendo como foi escrito', () => {
    expect(splitHashtags('Bora #Estudar hoje #1')).toEqual([
      { type: 'text', value: 'Bora ' },
      { type: 'tag', value: '#Estudar', key: 'estudar' },
      { type: 'text', value: ' hoje #1' },
    ])
    expect(splitHashtags('#enem')).toEqual([{ type: 'tag', value: '#enem', key: 'enem' }])
  })
})
