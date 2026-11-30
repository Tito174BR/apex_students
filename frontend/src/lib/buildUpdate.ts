// Atualização silenciosa do front depois de um deploy. A aba aberta continua com o build
// antigo, e os chunks dele não existem no container novo. Duas defesas, sem pedir nada ao aluno:
// 1) de tempos em tempos confere se o index.html publicado ainda aponta para o mesmo script
//    de entrada; se mudou, a próxima navegação vira um carregamento completo (build novo);
// 2) se mesmo assim um chunk falhar ao carregar (numa rota ou num componente sob demanda, como
//    um modal aberto depois do deploy), recarrega uma vez no destino.
import { defineAsyncComponent, type Component } from 'vue'

const CHECK_EVERY_MS = 15 * 60_000
const RELOAD_KEY = 'apex:stale-build-reload'

/** Script de entrada do build carregado (`/assets/index-<hash>.js`). */
export function entryScript(doc: Document): string | null {
  return doc.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null
}

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  // Chrome, Firefox, Safari e o preload de CSS do Vite, nesta ordem.
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(
    message,
  )
}

type ReloadStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** `true` = recarregou no destino; uma vez por destino, para não entrar em laço (ex.: offline). */
export function reloadOnceOnChunkError(
  error: unknown,
  target: string,
  storage: ReloadStorage,
  navigate: (url: string) => void,
): boolean {
  if (!isChunkLoadError(error)) return false
  try {
    if (storage.getItem(RELOAD_KEY) === target) return false
    storage.setItem(RELOAD_KEY, target)
  } catch {
    return false
  }
  navigate(target)
  return true
}

/**
 * Componente carregado sob demanda. Sem isto, um modal aberto depois de um deploy pediria o
 * arquivo do build antigo, que não existe mais, e simplesmente não abriria.
 */
export function lazyComponent(
  loader: () => Promise<Component | { default: Component }>,
  deps: { storage?: ReloadStorage; navigate?: (url: string) => void } = {},
) {
  return defineAsyncComponent({
    loader,
    onError(error, _retry, fail) {
      const here = window.location.pathname + window.location.search + window.location.hash
      // Acesso tardio: com o armazenamento bloqueado, ler `sessionStorage` já lança.
      const storage = deps.storage ?? {
        getItem: (key) => sessionStorage.getItem(key),
        setItem: (key, value) => sessionStorage.setItem(key, value),
        removeItem: (key) => sessionStorage.removeItem(key),
      }
      const navigate = deps.navigate ?? ((url: string) => window.location.assign(url))
      if (!reloadOnceOnChunkError(error, here, storage, navigate)) fail()
    },
  })
}

export function createBuildWatcher(deps: {
  entry: string | null
  fetchIndex: () => Promise<string>
  storage: ReloadStorage
  navigate: (url: string) => void
  now?: () => number
}) {
  const now = deps.now ?? Date.now
  let lastCheck = now()
  let newBuild = false

  return {
    /** Chamado a cada navegação concluída; no máximo uma consulta a cada 15 min. */
    async check(): Promise<void> {
      if (!deps.entry || newBuild || now() - lastCheck < CHECK_EVERY_MS) return
      lastCheck = now()
      try {
        newBuild = !(await deps.fetchIndex()).includes(deps.entry)
      } catch {
        // Sem rede ou deploy em andamento: tenta de novo no próximo intervalo.
      }
    },
    /** `true` = a navegação foi trocada por um carregamento completo do build novo. */
    reloadIfOutdated(target: string): boolean {
      if (!newBuild) return false
      deps.navigate(target)
      return true
    },
    /** `true` = recarregou no destino; uma vez por destino, para não entrar em laço. */
    reloadOnChunkError(error: unknown, target: string): boolean {
      return reloadOnceOnChunkError(error, target, deps.storage, deps.navigate)
    },
    navigated(): void {
      try {
        deps.storage.removeItem(RELOAD_KEY)
      } catch {
        // Armazenamento bloqueado: só perde a trava contra laço, que já falha fechada.
      }
    },
  }
}
