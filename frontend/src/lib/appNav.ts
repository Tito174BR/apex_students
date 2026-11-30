// Páginas da área autenticada — usadas pelas abas do header e pelo drawer.
export const APP_NAV = [
  { to: '/dashboard', label: 'Home', icon: 'bi-grid-1x2' },
  { to: '/progresso', label: 'Progresso', icon: 'bi-graph-up' },
  { to: '/trilha', label: 'Trilha', icon: 'bi-signpost-split' },
  { to: '/praticar', label: 'Praticar', icon: 'bi-controller' },
  { to: '/agent', label: 'Agent', icon: 'bi-stars' },
  { to: '/flashcards', label: 'Flashcards', icon: 'bi-card-text' },
  { to: '/feed', label: 'Feed', icon: 'bi-collection' },
] as const
