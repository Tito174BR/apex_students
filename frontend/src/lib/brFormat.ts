// Máscaras de exibição. O backend valida e normaliza os dígitos (core/subscription/billing.ts).
export const digits = (value: string): string => value.replace(/\D/g, '')

export function maskCpfCnpj(value: string): string {
  const d = digits(value).slice(0, 14)
  if (d.length <= 11)
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}

export const maskCep = (value: string): string =>
  digits(value)
    .slice(0, 8)
    .replace(/(\d{5})(\d)/, '$1-$2')

export const maskPhone = (value: string): string =>
  digits(value)
    .slice(0, 11)
    .replace(/^(\d{2})(\d)/, '($1) $2')
    .replace(/(\d)(\d{4})$/, '$1-$2')

export interface CepAddress {
  street: string
  neighborhood: string
  city: string
  state: string
}

/** Endereço público pelo CEP (BrasilAPI v2). Falha ou CEP inexistente → null; o aluno digita. */
export async function lookupCep(cep: string): Promise<CepAddress | null> {
  const d = digits(cep)
  if (d.length !== 8) return null
  try {
    const res = await fetch(`https://brasilapi.com.br/api/cep/v2/${d}`, {
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return null
    const body = (await res.json()) as Partial<CepAddress>
    return {
      street: body.street ?? '',
      neighborhood: body.neighborhood ?? '',
      city: body.city ?? '',
      state: body.state ?? '',
    }
  } catch {
    return null
  }
}

export type CardBrand =
  'elo' | 'hipercard' | 'amex' | 'diners' | 'discover' | 'jcb' | 'visa' | 'mastercard'

// Ordem importa: Elo e Hipercard usam faixas que começam como Visa/Mastercard/Discover.
const BRANDS: [CardBrand, RegExp][] = [
  [
    'elo',
    /^(4011(78|79)|43(1274|8935)|45(1416|7393|763[12])|50(4175|6699|67[0-7]\d|9\d{3})|627780|63(6297|6368)|650(03[1-3]|04\d|05[01]|4[0-3]\d|48[5-9]|49\d|5[0-2]\d|9[01]\d|920)|6516(5[2-9]|[67]\d)|6550([01]\d|2[1-9]|[34]\d|5[0-8]))/,
  ],
  ['hipercard', /^(606282|3841(0|4|6)0)/],
  ['amex', /^3[47]/],
  ['diners', /^3(0[0-5]|[68])/],
  ['discover', /^6(011|5)/],
  ['jcb', /^35(2[89]|[3-8])/],
  ['visa', /^4/],
  ['mastercard', /^(5[1-5]|2(2[2-9]|[3-6]|7[01]|720))/],
]

export const cardBrand = (value: string): CardBrand | null =>
  BRANDS.find(([, re]) => re.test(digits(value)))?.[0] ?? null

/** Amex usa 4-6-5; os demais, grupos de 4 (até 19 dígitos). */
export function maskCardNumber(value: string): string {
  const d = digits(value).slice(0, 19)
  if (cardBrand(d) === 'amex')
    return d.replace(/^(\d{4})(\d{1,6})?(\d{1,5})?.*/, (_, a, b, c) =>
      [a, b, c].filter(Boolean).join(' '),
    )
  return d.replace(/(\d{4})(?=\d)/g, '$1 ')
}

/** Troca por • os dígitos do meio, mantendo os 4 primeiros, os 4 últimos e os espaços. */
export function hideCardMiddle(value: string): string {
  const total = digits(value).length
  if (total <= 8) return value
  let seen = 0
  return value.replace(/\d/g, (d) => (++seen > 4 && seen <= total - 4 ? '•' : d))
}

export function luhn(value: string): boolean {
  const d = digits(value)
  if (d.length < 13 || d.length > 19) return false
  let sum = 0
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i])
    if (i % 2 === 1 && (n *= 2) > 9) n -= 9
    sum += n
  }
  return sum % 10 === 0
}

export interface CnpjCompany {
  name: string
  postalCode: string
  street: string
  number: string
  neighborhood: string
  phone: string
}

/** Dados públicos da empresa (BrasilAPI CNPJ v1). Falha ou CNPJ inexistente → null; o aluno digita. */
export async function lookupCnpj(cnpj: string): Promise<CnpjCompany | null> {
  const d = digits(cnpj)
  if (d.length !== 14) return null
  try {
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`, {
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return null
    const b = (await res.json()) as Record<string, string | null | undefined>
    const s = (v: string | null | undefined) => (v ?? '').trim()
    return {
      name: s(b.nome_fantasia) || s(b.razao_social),
      postalCode: digits(s(b.cep)),
      street: [s(b.descricao_tipo_de_logradouro), s(b.logradouro)].filter(Boolean).join(' '),
      number: s(b.numero),
      neighborhood: s(b.bairro),
      phone: digits(s(b.ddd_telefone_1)),
    }
  } catch {
    return null
  }
}
