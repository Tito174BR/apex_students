import type { ProfileCover } from '@/types/api'

// Capas do perfil. Usam as variáveis de cor, então acompanham o tema
// (claro/escuro) e a paleta do ambiente ativo.
export const PROFILE_COVERS: { id: ProfileCover; label: string; style: Record<string, string> }[] =
  [
    {
      id: 'theme',
      label: 'Gradiente',
      style: {
        background: 'linear-gradient(120deg, var(--accent-3), var(--accent) 55%, var(--accent-2))',
      },
    },
    {
      id: 'night',
      label: 'Noite',
      style: {
        background:
          'radial-gradient(420px 220px at 18% 30%, color-mix(in srgb, var(--accent) 55%, transparent), transparent 70%), radial-gradient(380px 240px at 85% 75%, color-mix(in srgb, var(--accent-2) 45%, transparent), transparent 70%), #0a1020',
      },
    },
    {
      id: 'paper',
      label: 'Caderno',
      style: {
        background:
          'repeating-linear-gradient(0deg, transparent 0 23px, color-mix(in srgb, var(--accent) 22%, transparent) 23px 24px), linear-gradient(90deg, transparent 0 64px, color-mix(in srgb, var(--danger) 35%, transparent) 64px 66px, transparent 66px), var(--surface-2)',
      },
    },
    {
      id: 'bold',
      label: 'Listras',
      style: {
        background:
          'repeating-linear-gradient(135deg, rgb(255 255 255 / 0.09) 0 14px, transparent 14px 28px), linear-gradient(135deg, var(--accent), var(--accent-3))',
      },
    },
  ]

/** Capa enviada pela pessoa (imagem) tem prioridade sobre a capa pronta. */
export function coverBackground(
  imageUrl: string | null | undefined,
  id: ProfileCover | undefined,
): Record<string, string> {
  if (!imageUrl) return coverStyle(id)
  return {
    backgroundImage: `url("${imageUrl}")`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  }
}

export function coverStyle(id: ProfileCover | undefined): Record<string, string> {
  return (PROFILE_COVERS.find((c) => c.id === id) ?? PROFILE_COVERS[0]!).style
}
