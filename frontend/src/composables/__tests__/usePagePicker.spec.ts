import { describe, expect, it } from 'vitest'
import { extractElementText } from '../usePagePicker'

describe('extractElementText', () => {
  it('junta o texto em linhas limpas e respeita o limite', () => {
    const el = document.createElement('section')
    el.innerHTML = '<h2>  Mitose  </h2><p>Divisão   celular\n\n em <b>quatro</b> fases</p>'
    expect(extractElementText(el)).toBe('Mitose Divisão celular\nem quatro fases')
    expect(extractElementText(el, 6)).toBe('Mitose')
  })

  it('sem texto usa o rótulo acessível', () => {
    const img = document.createElement('img')
    img.setAttribute('alt', 'Gráfico de progresso')
    expect(extractElementText(img)).toBe('Gráfico de progresso')
  })
})
