import type { CardEncryptionKey, CardEnvelope } from '@/lib/api'

// O cartão é cifrado aqui e só a Aurora Payments abre (RSA-OAEP-256 embrulha uma chave
// AES-256-GCM de uso único). O id da conta entra como AAD: o envelope não serve para outra conta.
export interface CardInput {
  holderName: string
  number: string
  expiryMonth: string
  expiryYear: string
  ccv: string
}

const b64 = (bytes: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))

export async function encryptCard(
  key: CardEncryptionKey,
  accountId: string,
  card: CardInput,
): Promise<CardEnvelope> {
  const spki = Uint8Array.from(atob(key.spki), (c) => c.charCodeAt(0))
  const rsa = await crypto.subtle.importKey(
    'spki',
    spki,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['wrapKey'],
  )
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = new TextEncoder().encode(JSON.stringify({ ...card, ts: Date.now() }))
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(accountId) },
    aes,
    plain,
  )
  const wrapped = await crypto.subtle.wrapKey('raw', aes, rsa, { name: 'RSA-OAEP' })
  return { kid: key.kid, key: b64(wrapped), iv: b64(iv), data: b64(data) }
}
