import { describe, expect, it } from 'vitest'
import { EXPLICIT_LIMIT, PORN_LIMIT, decideScreen } from '../imageScreen'

const p = (className: string, probability: number) => ({ className, probability })

describe('decideScreen (checagem prévia no navegador)', () => {
  it('libera imagem neutra ou desenho', () => {
    expect(decideScreen([p('Neutral', 0.9), p('Drawing', 0.08), p('Porn', 0.02)])).toEqual({
      allowed: true,
    })
  })

  it('recusa quando pornografia e hentai somam o limite', () => {
    expect(decideScreen([p('Porn', 0.4), p('Hentai', 0.25), p('Neutral', 0.35)])).toEqual({
      allowed: false,
      reason: 'SEXUAL',
    })
    expect(PORN_LIMIT).toBe(0.6)
  })

  it('recusa quando o conteúdo sexual em geral (com "sexy") passa de 85%', () => {
    expect(decideScreen([p('Sexy', 0.7), p('Porn', 0.2), p('Neutral', 0.1)]).allowed).toBe(false)
    expect(EXPLICIT_LIMIT).toBe(0.85)
  })

  it('"sexy" sozinho abaixo do limite não bloqueia (foto de praia, esporte)', () => {
    expect(decideScreen([p('Sexy', 0.5), p('Neutral', 0.5)]).allowed).toBe(true)
  })

  it('sem previsões, libera (o servidor ainda confere)', () => {
    expect(decideScreen([]).allowed).toBe(true)
  })
})
