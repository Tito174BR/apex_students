import { ref } from 'vue'

export type ThemeMode = 'light' | 'dark'

const STORAGE_KEY = 'apex-student-theme'

const mode = ref<ThemeMode>('light')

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

function initTheme(): void {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(STORAGE_KEY)
  } catch {
    stored = null
  }
  const preferred =
    stored === 'dark' || stored === 'light'
      ? stored
      : window.matchMedia?.('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
  applyTheme(preferred)
}

export function useTheme() {
  return { mode, applyTheme, initTheme }
}
