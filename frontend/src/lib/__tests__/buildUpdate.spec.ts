import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import { createBuildWatcher, entryScript, isChunkLoadError, lazyComponent } from '../buildUpdate'

const ENTRY = '/assets/index-OLD.js'

function setup(index: string | Error = `<script type="module" src="${ENTRY}"></script>`) {
  let clock = 0
  const store = new Map<string, string>()
  const navigate = vi.fn<(url: string) => void>()
  const watcher = createBuildWatcher({
    entry: ENTRY,
    fetchIndex: () => (index instanceof Error ? Promise.reject(index) : Promise.resolve(index)),
    storage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
      removeItem: (k) => void store.delete(k),
    },
    navigate,
    now: () => clock,
  })
  return { watcher, navigate, advance: (ms: number) => (clock += ms) }
}

describe('buildUpdate', () => {
  it('lê o script de entrada do documento', () => {
    document.body.innerHTML = `<script type="module" src="${ENTRY}"></script>`
    expect(entryScript(document)).toBe(ENTRY)
  })

  it('troca a próxima navegação por carregamento completo quando sai build novo', async () => {
    const { watcher, navigate, advance } = setup('<script src="/assets/index-NEW.js"></script>')
    await watcher.check()
    expect(watcher.reloadIfOutdated('/dashboard')).toBe(false) // antes de 15 min não consulta
    advance(15 * 60_000)
    await watcher.check()
    expect(watcher.reloadIfOutdated('/dashboard')).toBe(true)
    expect(navigate).toHaveBeenCalledWith('/dashboard')
  })

  it('mesmo build ou falha de rede não recarregam', async () => {
    for (const index of [undefined, new Error('offline')]) {
      const { watcher, advance } = setup(index)
      advance(15 * 60_000)
      await watcher.check()
      expect(watcher.reloadIfOutdated('/dashboard')).toBe(false)
    }
  })

  it('chunk que falha recarrega uma vez no destino, sem laço', () => {
    const { watcher, navigate } = setup()
    const error = new TypeError('Failed to fetch dynamically imported module: /assets/X.js')
    expect(watcher.reloadOnChunkError(error, '/beta')).toBe(true)
    expect(watcher.reloadOnChunkError(error, '/beta')).toBe(false)
    expect(navigate).toHaveBeenCalledTimes(1)
    watcher.navigated()
    expect(watcher.reloadOnChunkError(error, '/beta')).toBe(true)
    expect(watcher.reloadOnChunkError(new Error('outro erro'), '/x')).toBe(false)
  })

  it('reconhece a mensagem de cada navegador', () => {
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/a.css'))).toBe(true)
  })
})

// Modal aberto depois de um deploy: o arquivo do build antigo sumiu (achado 1 do review).
describe('lazyComponent', () => {
  // O erro que o componente repassa ao desistir vai para o handler do Vue, não vira falha solta.
  const quiet = { global: { config: { errorHandler: () => undefined } } }
  const stale = new TypeError('Failed to fetch dynamically imported module: /assets/Old.js')

  function storage() {
    const store = new Map<string, string>()
    return {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    }
  }

  it('recarrega a página uma vez quando o arquivo do componente sumiu, e não entra em laço', async () => {
    const navigate = vi.fn<(url: string) => void>()
    const deps = { storage: storage(), navigate }
    const Lazy = lazyComponent(() => Promise.reject(stale), deps)
    mount({ render: () => h(Lazy) }, quiet)
    await flushPromises()
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith(window.location.pathname)

    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    mount({ render: () => h(lazyComponent(() => Promise.reject(stale), deps)) }, quiet)
    await flushPromises()
    expect(navigate).toHaveBeenCalledTimes(1)
  })

  it('outro erro não recarrega, e o componente carrega normalmente quando o arquivo existe', async () => {
    const navigate = vi.fn<(url: string) => void>()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    mount(
      {
        render: () =>
          h(
            lazyComponent(() => Promise.reject(new Error('boom')), {
              storage: storage(),
              navigate,
            }),
          ),
      },
      quiet,
    )
    await flushPromises()
    expect(navigate).not.toHaveBeenCalled()

    const ok = mount({
      render: () => h(lazyComponent(() => Promise.resolve({ render: () => h('p', 'aberto') }))),
    })
    await flushPromises()
    expect(ok.text()).toBe('aberto')
  })
})
