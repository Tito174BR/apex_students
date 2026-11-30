// Mensagens amigáveis para envio de arquivo (Agent): o servidor responde 413 cru do nginx ou do
// multer, ou erros em inglês ("document exceeds 5 MB"). A pessoa só vê português claro.
import { ApiError } from '@/lib/api'

/** Mesmo teto do servidor (5 MB por arquivo). */
export const UPLOAD_MAX_MB = 5
const FORMATS = 'PDF, DOCX, texto ou código'

const TOO_LARGE = `Esse arquivo é grande demais. O limite é de ${UPLOAD_MAX_MB} MB por arquivo: comprima o PDF ou divida em partes menores e envie de novo.`
const WRONG_FORMAT = `Esse formato de arquivo não é aceito. Envie ${FORMATS}.`
const GENERIC = 'Não foi possível enviar esse arquivo agora. Tente de novo em instantes.'

const megabytes = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1).replace('.', ',')

/** Confere tamanho e arquivo vazio; o formato quem decide é o servidor (aceita também código). */
export function precheckUpload(file: Pick<File, 'name' | 'size'>): string | null {
  if (file.size === 0) return `“${file.name}” está vazio.`
  if (file.size > UPLOAD_MAX_MB * 1024 * 1024) {
    return `“${file.name}” tem ${megabytes(file.size)} MB e o limite é de ${UPLOAD_MAX_MB} MB por arquivo. Comprima o arquivo ou divida em partes menores.`
  }
  return null
}

/**
 * Texto de erro de qualquer ação: só mostra a mensagem do servidor quando ela traz `code` (as
 * nossas, em português); as sem código vêm em inglês ou só com o status HTTP.
 */
export function portugueseMessage(cause: unknown, fallback: string): string {
  return cause instanceof ApiError && cause.code ? cause.message : fallback
}

/** Traduz qualquer falha de envio para uma frase amigável. */
export function friendlyUploadError(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.status === 413 || /too large/i.test(cause.message)) return TOO_LARGE
    if (cause.status === 415 || /unsupported/i.test(cause.message)) {
      return WRONG_FORMAT
    }
    if (cause.status === 429)
      return 'Muitos envios em pouco tempo. Espere um instante e tente de novo.'
    if (cause.status === 401) return 'Sua sessão expirou. Entre de novo para enviar arquivos.'
    if (cause.status >= 500)
      return 'O serviço de documentos está indisponível agora. Tente de novo em instantes.'
    return portugueseMessage(cause, GENERIC)
  }
  // fetch lança TypeError quando não há rede (ou o envio foi cortado no caminho).
  if (cause instanceof TypeError) {
    return 'Não deu para enviar: parece que a conexão caiu. Confira a internet e tente de novo.'
  }
  return GENERIC
}
