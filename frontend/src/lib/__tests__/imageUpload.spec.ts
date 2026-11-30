import { describe, expect, it } from 'vitest'
import { coverCrop, validateImageFile, viewCrop } from '../imageUpload'

describe('validateImageFile', () => {
  const MB = 1024 * 1024

  it('perfil até 5MB e capa até 10MB, com 12,5% de folga', () => {
    expect(validateImageFile({ type: 'image/png', size: 1024 }, 'avatar')).toBeNull()
    expect(validateImageFile({ type: 'image/jpeg', size: 5.6 * MB }, 'avatar')).toBeNull()
    expect(validateImageFile({ type: 'image/webp', size: 11.2 * MB }, 'cover')).toBeNull()
  })

  it('recusa tipo errado e arquivo acima da folga, dizendo o limite do tipo', () => {
    expect(validateImageFile({ type: 'application/pdf', size: 10 }, 'avatar')).toMatch(/JPG/)
    expect(validateImageFile({ type: 'image/svg+xml', size: 10 }, 'cover')).toMatch(/JPG/)
    expect(validateImageFile({ type: 'image/jpeg', size: 5.7 * MB }, 'avatar')).toMatch(/5MB/)
    expect(validateImageFile({ type: 'image/jpeg', size: 11.3 * MB }, 'cover')).toMatch(/10MB/)
  })
})

describe('coverCrop', () => {
  it('imagem mais larga que o destino: corta as laterais, centralizado', () => {
    expect(coverCrop(2000, 1000, 300, 300)).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000 })
  })

  it('imagem mais alta que o destino: corta em cima e embaixo', () => {
    expect(coverCrop(1200, 1200, 1200, 400)).toEqual({ sx: 0, sy: 400, sw: 1200, sh: 400 })
  })

  it('mesma proporção: usa a imagem inteira', () => {
    expect(coverCrop(600, 200, 1200, 400)).toEqual({ sx: 0, sy: 0, sw: 600, sh: 200 })
  })
})

describe('viewCrop', () => {
  it('sem zoom, no centro, é o recorte central', () => {
    expect(viewCrop(2000, 1000, 1, 1, 1000, 500)).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000 })
  })

  it('zoom reduz a área e o centro escolhe a parte', () => {
    expect(viewCrop(2000, 1000, 1, 2, 600, 300)).toEqual({ sx: 350, sy: 50, sw: 500, sh: 500 })
  })

  it('não deixa o recorte sair da imagem nem o zoom passar dos limites', () => {
    expect(viewCrop(1200, 1200, 3, 1, 0, 9999)).toEqual({ sx: 0, sy: 800, sw: 1200, sh: 400 })
    expect(viewCrop(1000, 1000, 1, 99, 0, 0).sw).toBe(250)
    expect(viewCrop(1000, 1000, 1, 0.1, 500, 500).sw).toBe(1000)
  })
})
