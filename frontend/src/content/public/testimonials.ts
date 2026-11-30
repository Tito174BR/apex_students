// Depoimentos reais entram aqui quando existirem. Nunca preencha com texto de
// exemplo: com a lista vazia, a seção mostra o convite para enviar feedback.
export interface Testimonial {
  name: string
  /** Ex.: "Estudando para o ENEM". */
  context: string
  quote: string
  avatarUrl?: string
}

export const TESTIMONIALS: Testimonial[] = []
