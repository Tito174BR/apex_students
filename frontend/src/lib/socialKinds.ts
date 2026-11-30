// Rótulos e ícones dos tipos de publicação e links de perfil — só apresentação.
import type { PostKind, SocialAuthor } from '@/types/social'

export const POST_KINDS: Record<PostKind, { label: string; icon: string; hint: string }> = {
  duvida: {
    label: 'Dúvida',
    icon: 'bi-question-circle',
    hint: 'Conte o que você já tentou e onde travou — ajuda quem vai responder a explicar, não só dar a resposta.',
  },
  material: {
    label: 'Material',
    icon: 'bi-journal-text',
    hint: 'Resumo, mapa, lista de erros comuns… Escreva com as suas palavras e cite a fonte se usar uma.',
  },
  discussao: {
    label: 'Discussão',
    icon: 'bi-chat-square-text',
    hint: 'Uma pergunta aberta pra comunidade: método de estudo, organização, experiência de prova.',
  },
}

/** Seu perfil é /perfil; o dos outros, /u/:handle. */
export function profileLink(author: SocialAuthor): string {
  return author.id === 'me' || !author.handle ? '/perfil' : `/u/${author.handle}`
}
