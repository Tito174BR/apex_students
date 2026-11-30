import { ref } from 'vue'

// Preferência visual de cada navegador (não é dado da conta): desenhos no fundo da
// área logada. Desligado por padrão.
const STORAGE_KEY = 'apex-student-backdrop-motif'

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}

const enabled = ref(readStored())

function setBackdropMotif(on: boolean): void {
  enabled.value = on
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
  } catch {
    // localStorage indisponível (modo privado etc.): vale só nesta aba
  }
}

export function useBackdropMotif() {
  return { enabled, setBackdropMotif }
}
