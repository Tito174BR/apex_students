import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, apiRequest, setAccessToken } from '../api'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('auth refresh concurrency', () => {
  beforeEach(() => {
    setAccessToken(null)
    vi.stubGlobal('fetch', vi.fn())
  })

  it('compartilha um único refresh entre requisições 401 simultâneas', async () => {
    let refreshCalls = 0
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const path = String(input)
      const headers = init?.headers as Record<string, string>
      if (path.endsWith('/auth/refresh')) {
        refreshCalls += 1
        await Promise.resolve()
        return jsonResponse({
          accessToken: 'renewed',
          expiresIn: 900,
          user: {},
        })
      }
      if (headers.Authorization === 'Bearer renewed') {
        return jsonResponse({ apiVersion: 'v1' })
      }
      return jsonResponse({ message: 'Unauthorized' }, 401)
    })
    setAccessToken('expired')

    const [first, second] = await Promise.all([api.getContext(), api.getContext()])

    expect(first.apiVersion).toBe('v1')
    expect(second.apiVersion).toBe('v1')
    expect(refreshCalls).toBe(1)
  })

  it('espera um refresh pendente antes do logout e limpa o token renovado', async () => {
    let releaseRefresh: ((response: Response) => void) | undefined
    let logoutCalls = 0
    let authorizationAfterLogout: string | undefined
    vi.mocked(fetch).mockImplementation((input, init) => {
      const path = String(input)
      const headers = init?.headers as Record<string, string>
      if (path.endsWith('/auth/refresh')) {
        return new Promise<Response>((resolve) => {
          releaseRefresh = resolve
        })
      }
      if (path.endsWith('/auth/logout')) {
        logoutCalls += 1
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      authorizationAfterLogout = headers.Authorization
      return Promise.resolve(
        jsonResponse({
          product: 'Kairya',
          architecture: 'modular-monolith',
          apiVersion: 'v1',
          capabilities: [],
        }),
      )
    })

    const refreshing = api.refreshSession()
    const loggingOut = api.logout()
    await Promise.resolve()
    expect(logoutCalls).toBe(0)

    releaseRefresh?.(jsonResponse({ accessToken: 'renewed', expiresIn: 900, user: {} }))
    await refreshing
    await loggingOut
    await api.getContext()

    expect(logoutCalls).toBe(1)
    expect(authorizationAfterLogout).toBeUndefined()
  })
})

describe('reportStudyQuestion (captura de tela opcional)', () => {
  beforeEach(() => {
    setAccessToken(null)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: true })),
    )
  })

  it('sem imagem manda JSON, como antes', async () => {
    await api.reportStudyQuestion('quiz-1', 'q2', { reason: 'UNCLEAR', comment: 'confuso' })
    const [, init] = vi.mocked(fetch).mock.calls[0]!
    expect(init?.body).toBe(JSON.stringify({ reason: 'UNCLEAR', comment: 'confuso' }))
    const headers = (init?.headers ?? {}) as Record<string, string>
    expect(headers['Content-Type']).toBe('application/json')
  })

  it('com imagem manda multipart e deixa o navegador definir o Content-Type', async () => {
    const image = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })
    await api.reportStudyQuestion('quiz-1', 'q2', {
      reason: 'WRONG_ANSWER',
      comment: 'a certa é outra',
      screenshot: image,
    })
    const [url, init] = vi.mocked(fetch).mock.calls[0]!
    expect(String(url)).toContain('/learning/study/quiz/quiz-1/questions/q2/report')
    const body = init?.body as FormData
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('reason')).toBe('WRONG_ANSWER')
    expect(body.get('comment')).toBe('a certa é outra')
    expect(body.get('screenshot')).toBeInstanceOf(Blob)
    const headers = (init?.headers ?? {}) as Record<string, string>
    expect(headers['Content-Type']).toBeUndefined()
  })
})

describe('erro de gateway (502/504) sem JSON', () => {
  it('mostra mensagem amigável quando o Cloudflare devolve a página HTML', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 })),
    )
    await expect(apiRequest('/learning/anything')).rejects.toMatchObject({
      status: 502,
      message: expect.stringContaining('indisponível'),
    })
  })
})

describe('413 do nginx sem JSON', () => {
  it('não mostra "Erro HTTP 413"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>413</html>', { status: 413 })),
    )
    await expect(apiRequest('/x')).rejects.toMatchObject({
      status: 413,
      message: 'O envio é grande demais.',
    })
  })
})

describe('recusa por limite de plano (429)', () => {
  it('avisa o app com o código para mostrar o anúncio de plano', async () => {
    const { setUpgradeHandler } = await import('../api')
    const handler = vi.fn<(code: string) => void>()
    setUpgradeHandler(handler)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ code: 'AI_HEARTS_EMPTY', message: 'sem corações' }, 429)),
    )
    await expect(apiRequest('/learning/anything')).rejects.toMatchObject({ status: 429 })
    expect(handler).toHaveBeenCalledWith('AI_HEARTS_EMPTY')
    setUpgradeHandler(null)
  })
})
