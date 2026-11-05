const loaded = new Map<string, Promise<void>>()

/** Carrega uma tag <script src=...> uma única vez, mesmo se chamado várias vezes (ex: modal abrindo de novo). */
export function loadScriptOnce(src: string): Promise<void> {
  const cached = loaded.get(src)
  if (cached) return cached

  const promise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
    if (existing) {
      resolve()
      return
    }
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error(`Falha ao carregar o script: ${src}`))
    document.head.appendChild(script)
  })

  loaded.set(src, promise)
  return promise
}
