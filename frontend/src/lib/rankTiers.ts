// Visual dos elos (estilo LoL): cores e ícone fixos de cada elo — identidade
// do ranking, não do tema. Os pontos e a escada são do backend
// (core/social/rank.ts).
import type { RankTier } from '@/types/api'

export const RANK_TIERS: Record<
  RankTier,
  { name: string; from: string; to: string; icon: string }
> = {
  IRON: { name: 'Ferro', from: '#6b6460', to: '#a39a94', icon: 'bi-shield-fill' },
  BRONZE: { name: 'Bronze', from: '#8c5a3c', to: '#c98b5e', icon: 'bi-shield-fill' },
  SILVER: { name: 'Prata', from: '#7d8a96', to: '#c9d3dc', icon: 'bi-shield-fill' },
  GOLD: { name: 'Ouro', from: '#b8862b', to: '#f2cf63', icon: 'bi-shield-fill' },
  PLATINUM: { name: 'Platina', from: '#2b8a8a', to: '#7fd6c8', icon: 'bi-shield-fill' },
  EMERALD: { name: 'Esmeralda', from: '#0f8a5f', to: '#4fd69c', icon: 'bi-gem' },
  DIAMOND: { name: 'Diamante', from: '#4a6fd6', to: '#a9c3ff', icon: 'bi-gem' },
  MASTER: { name: 'Mestre', from: '#8a3fd1', to: '#d29cff', icon: 'bi-award-fill' },
  GRANDMASTER: { name: 'Grão-Mestre', from: '#c0392b', to: '#ff8a7a', icon: 'bi-award-fill' },
  CHALLENGER: { name: 'Desafiante', from: '#2f7fd6', to: '#f5d67a', icon: 'bi-trophy-fill' },
}

export function tierGradient(tier: RankTier): string {
  const t = RANK_TIERS[tier]
  return `linear-gradient(135deg, ${t.from}, ${t.to})`
}
