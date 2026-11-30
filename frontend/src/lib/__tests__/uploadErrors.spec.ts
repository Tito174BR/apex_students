import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { friendlyUploadError, precheckUpload } from '../uploadErrors'

const MB = 1024 * 1024

describe('precheckUpload', () => {
  it('aceita formato e tamanho válidos', () => {
    expect(precheckUpload({ name: 'Apostila.PDF', size: 2 * MB })).toBeNull()
    expect(precheckUpload({ name: 'notas.md', size: 5 * MB })).toBeNull()
  })

  it('arquivo grande: avisa o tamanho e o limite, sem número de erro', () => {
    const message = precheckUpload({ name: 'livro.pdf', size: 12.34 * MB })!
    expect(message).toContain('12,3 MB')
    expect(message).toContain('5 MB')
    expect(message).not.toContain('413')
  })

  it('vazio é barrado; formato fica com o servidor (aceita código também)', () => {
    expect(precheckUpload({ name: 'a.pdf', size: 0 })).toContain('vazio')
    expect(precheckUpload({ name: 'consulta.sql', size: MB })).toBeNull()
  })
})

describe('friendlyUploadError', () => {
  it('413 (nginx ou multer) e "too large" viram aviso de arquivo grande', () => {
    for (const error of [
      new ApiError(413, undefined, 'Erro HTTP 413'),
      new ApiError(413, undefined, 'File too large'),
      new ApiError(400, undefined, 'File too large'),
    ]) {
      expect(friendlyUploadError(error)).toContain('grande demais')
    }
  })

  it('formato não aceito, limite de envios, queda de rede e serviço fora', () => {
    expect(
      friendlyUploadError(new ApiError(400, undefined, 'unsupported file extension')),
    ).toContain('formato')
    expect(friendlyUploadError(new ApiError(429, undefined, 'x'))).toContain('Muitos envios')
    expect(friendlyUploadError(new TypeError('Failed to fetch'))).toContain('conexão')
    expect(friendlyUploadError(new ApiError(502, undefined, 'Bad Gateway'))).toContain(
      'indisponível',
    )
  })

  it('mantém a mensagem em português do servidor e esconde a em inglês ou o código', () => {
    const duplicate = 'Este arquivo já foi enviado para esta organização.'
    expect(friendlyUploadError(new ApiError(409, 'DOCUMENT_DUPLICATE', duplicate))).toBe(duplicate)
    for (const raw of ['invalid visibility', 'VIEWER cannot upload documents', 'awaiting review']) {
      expect(friendlyUploadError(new ApiError(400, undefined, raw))).toContain('Não foi possível')
    }
    expect(friendlyUploadError(new ApiError(404, undefined, 'Erro HTTP 404'))).toContain(
      'Não foi possível',
    )
    expect(friendlyUploadError(new Error('boom'))).toContain('Não foi possível')
  })
})
