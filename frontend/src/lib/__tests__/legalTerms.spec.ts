import { describe, expect, it } from 'vitest'
import { parseTermsBody } from '../legal'

describe('parseTermsBody (BR-TERMS-001)', () => {
  it('transforma "## Título" + parágrafos em seções, ignorando linhas vazias', () => {
    expect(
      parseTermsBody(
        '## O serviço\n\nPrimeiro.\n\nSegundo parágrafo\ncontinua.\n\n## Sua conta\n\nÚnico.\n',
      ),
    ).toEqual([
      { title: 'O serviço', paragraphs: ['Primeiro.', 'Segundo parágrafo\ncontinua.'] },
      { title: 'Sua conta', paragraphs: ['Único.'] },
    ])
  })

  it('texto sem seção não vira documento', () => {
    expect(parseTermsBody('só um texto solto')).toEqual([])
  })
})
