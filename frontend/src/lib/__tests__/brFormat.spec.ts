import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cardBrand,
  hideCardMiddle,
  lookupCep,
  lookupCnpj,
  luhn,
  maskCardNumber,
  maskCep,
  maskCpfCnpj,
  maskPhone,
} from '../brFormat'

describe('brFormat', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('formata CPF, CNPJ, CEP e celular enquanto digita', () => {
    expect(maskCpfCnpj('1234')).toBe('123.4')
    expect(maskCpfCnpj('12345678909')).toBe('123.456.789-09')
    expect(maskCpfCnpj('12.345.678/0001-95x9')).toBe('12.345.678/0001-95')
    expect(maskCep('01001000')).toBe('01001-000')
    expect(maskPhone('11987654321')).toBe('(11) 98765-4321')
    expect(maskPhone('1133334444')).toBe('(11) 3333-4444')
  })

  it('CEP consulta a BrasilAPI v2 e devolve null quando falha', async () => {
    const fetch = vi.fn<(url: string) => Promise<unknown>>().mockResolvedValue({
      ok: true,
      json: async () => ({
        street: 'Praça da Sé',
        neighborhood: 'Sé',
        city: 'São Paulo',
        state: 'SP',
      }),
    })
    vi.stubGlobal('fetch', fetch)
    expect(await lookupCep('01001-000')).toEqual({
      street: 'Praça da Sé',
      neighborhood: 'Sé',
      city: 'São Paulo',
      state: 'SP',
    })
    expect(fetch.mock.calls[0]![0]).toBe('https://brasilapi.com.br/api/cep/v2/01001000')

    fetch.mockResolvedValue({ ok: false })
    expect(await lookupCep('99999999')).toBeNull()
    fetch.mockRejectedValue(new Error('offline'))
    expect(await lookupCep('01001000')).toBeNull()
    expect(await lookupCep('123')).toBeNull()
  })

  it('CNPJ consulta a BrasilAPI v1, cai na razão social sem fantasia e devolve null quando falha', async () => {
    const fetch = vi.fn<(url: string) => Promise<unknown>>().mockResolvedValue({
      ok: true,
      json: async () => ({ razao_social: 'EMPRESA LTDA', nome_fantasia: '', cep: '70040-912' }),
    })
    vi.stubGlobal('fetch', fetch)
    expect(await lookupCnpj('12.345.678/0001-95')).toMatchObject({
      name: 'EMPRESA LTDA',
      postalCode: '70040912',
    })
    expect(fetch.mock.calls[0]![0]).toBe('https://brasilapi.com.br/api/cnpj/v1/12345678000195')
    fetch.mockResolvedValue({ ok: false })
    expect(await lookupCnpj('12345678000195')).toBeNull()
    expect(await lookupCnpj('12345678909')).toBeNull()
  })

  it('cartão: bandeira (Elo antes de Visa), máscara e Luhn', () => {
    expect(cardBrand('4111 1111')).toBe('visa')
    expect(cardBrand('5555')).toBe('mastercard')
    expect(cardBrand('2221')).toBe('mastercard')
    expect(cardBrand('4389 35')).toBe('elo')
    expect(cardBrand('5067 00')).toBe('elo')
    expect(cardBrand('6062 82')).toBe('hipercard')
    expect(cardBrand('3782')).toBe('amex')
    expect(cardBrand('9999')).toBeNull()
    expect(maskCardNumber('41111111111111119999')).toBe('4111 1111 1111 1111 999')
    expect(maskCardNumber('378282246310005')).toBe('3782 822463 10005')
    expect(luhn('4111 1111 1111 1111')).toBe(true)
    expect(luhn('4111111111111112')).toBe(false)
    expect(luhn('0000')).toBe(false)
    expect(hideCardMiddle('4111 1111 1111 1111')).toBe('4111 •••• •••• 1111')
    expect(hideCardMiddle('3782 822463 10005')).toBe('3782 •••••• •0005')
    expect(hideCardMiddle('4111 1111')).toBe('4111 1111')
  })
})
