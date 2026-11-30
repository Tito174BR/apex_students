import type { ObjectivePalette } from '@/stores/onboarding'

// Temas por objetivo. Azul é a identidade padrão e pode se repetir entre
// objetivos; os bloqueados ainda não existem em tailwind.css.
export interface PaletteSwatch {
  id: ObjectivePalette | 'orange' | 'purple' | 'rainbow'
  label: string
  locked: boolean
  style: Record<string, string>
}

export const PALETTE_SWATCHES: PaletteSwatch[] = [
  {
    id: 'sky',
    label: 'Azul',
    locked: false,
    style: { background: 'linear-gradient(135deg, #2563eb, #22d3ee)' },
  },
  {
    id: 'rose',
    label: 'Rosa',
    locked: false,
    style: { background: 'linear-gradient(135deg, #be123c, #fb7185)' },
  },
  {
    id: 'emerald',
    label: 'Esmeralda',
    locked: false,
    style: { background: 'linear-gradient(135deg, #047857, #22d3ee)' },
  },
  { id: 'orange', label: 'Laranja', locked: true, style: { backgroundColor: '#ea580c' } },
  { id: 'purple', label: 'Roxo', locked: true, style: { backgroundColor: '#9333ea' } },
  {
    id: 'rainbow',
    label: 'Colorido',
    locked: true,
    style: {
      background: 'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #0ea5e9, #8b5cf6, #ef4444)',
    },
  },
]
