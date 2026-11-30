import { ref } from 'vue'

export type ThemeMode = 'light' | 'dark'

const STORAGE_KEY = 'apex-student-theme'
const CONTRAST_KEY = 'apex-student-contrast'

const mode = ref<ThemeMode>('dark')
// Alto contraste vale por cima do claro ou do escuro (`html[data-contrast='high']`, em main.css).
const contrast = ref(false)

function applyTheme(next: ThemeMode): void {
  mode.value = next
  const root = document.documentElement
  root.classList.toggle('dark', next === 'dark')
  root.style.colorScheme = next
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // localStorage indisponível (modo privado etc.) — segue sem persistir
  }
}

function applyContrast(on: boolean): void {
  contrast.value = on
  const root = document.documentElement
  if (on) root.dataset.contrast = 'high'
  else delete root.dataset.contrast
  try {
    if (on) localStorage.setItem(CONTRAST_KEY, 'high')
    else localStorage.removeItem(CONTRAST_KEY)
  } catch {
    // sem persistir: vale nesta visita
  }
}

function initTheme(): void {
  let stored: string | null = null
  let storedContrast: string | null = null
  try {
    stored = localStorage.getItem(STORAGE_KEY)
    storedContrast = localStorage.getItem(CONTRAST_KEY)
  } catch {
    stored = null
  }
  // Escuro (slate) é a identidade padrão; o claro só entra por escolha explícita.
  applyTheme(stored === 'light' ? 'light' : 'dark')
  applyContrast(storedContrast === 'high')
}

export function useTheme() {
  return {
    mode,
    contrast,
    applyTheme,
    applyContrast,
    toggleContrast: () => applyContrast(!contrast.value),
    initTheme,
  }
}
