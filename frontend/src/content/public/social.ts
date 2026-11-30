// Redes oficiais do Apex Student, mostradas no rodapé. Só entra no rodapé quem tem
// `url`: preencha com o endereço real (https://...) e o ícone aparece, sem mexer no layout.
export interface SocialLink {
  id: string
  label: string
  /** Classe do Bootstrap Icons. */
  icon: string
  url: string
}

export const SOCIAL_LINKS: SocialLink[] = [
  { id: 'instagram', label: 'Instagram', icon: 'bi-instagram', url: '' },
  { id: 'linkedin', label: 'LinkedIn', icon: 'bi-linkedin', url: '' },
  { id: 'youtube', label: 'YouTube', icon: 'bi-youtube', url: '' },
  { id: 'tiktok', label: 'TikTok', icon: 'bi-tiktok', url: '' },
  { id: 'x', label: 'X (Twitter)', icon: 'bi-twitter-x', url: '' },
]

export const activeSocialLinks = (): SocialLink[] => SOCIAL_LINKS.filter((link) => link.url)
