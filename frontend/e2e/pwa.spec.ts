import { test, expect } from '@playwright/test'

test.describe('PWA', () => {
  test('expõe manifest instalável com ícones válidos', async ({ page, request }) => {
    await page.goto('/')
    const href = await page.locator('link[rel="manifest"]').getAttribute('href')
    test.skip(!href, 'O manifest só é injetado no build de produção (CI=1 usa vite preview).')

    const manifest = await (await request.get(href!)).json()
    expect(manifest).toMatchObject({
      name: 'Apex Student',
      start_url: expect.stringMatching(/^\//),
      display: 'standalone',
    })
    // Critério de instalabilidade do Chromium (Windows/macOS/Linux): ícones 192 e 512.
    const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes)
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable')).toBe(
      true,
    )
    // Android: ícone temático (monochrome) e diálogo rico de instalação (screenshots).
    expect(manifest.icons.map((icon: { purpose?: string }) => icon.purpose)).toContain('monochrome')
    expect(
      manifest.screenshots.map((shot: { form_factor: string }) => shot.form_factor).sort(),
    ).toEqual(['narrow', 'wide'])
    for (const shot of manifest.screenshots) {
      expect((await request.get(shot.src)).headers()['content-type']).toContain('image/jpeg')
    }

    for (const icon of manifest.icons) {
      const response = await request.get(icon.src)
      expect(response.ok(), icon.src).toBe(true)
      expect(response.headers()['content-type']).toContain('image/png')
    }
  })

  test('abre o app sem conexão após a primeira visita', async ({ page, context, browserName }) => {
    test.skip(!process.env.CI, 'Service worker só existe no build de produção (CI=1).')
    test.skip(browserName !== 'chromium', 'Offline com service worker validado no Chromium.')

    await page.goto('/')
    await page.evaluate(() => navigator.serviceWorker.ready)
    // Recarrega para a página passar a ser controlada pelo service worker.
    await page.reload()

    await context.setOffline(true)
    await page.goto('/radar-do-futuro')
    await expect(page.getByRole('button', { name: 'Simular futuros' })).toBeVisible()

    // A API nunca é servida do cache: offline ela precisa falhar.
    const apiStatus = await page.evaluate(() =>
      fetch('/api/v1/system/context').then(
        (response) => response.status,
        () => 'network-error',
      ),
    )
    expect(apiStatus).toBe('network-error')
  })
})

test.describe('PWA no iOS', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  })

  test('ensina a adicionar à Tela de Início e tem splash para o aparelho', async ({
    page,
    request,
  }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Instalar o Apex Student como aplicativo' }).click()
    const dialog = page.getByRole('dialog', { name: 'Instalar o Apex Student' })
    await expect(dialog).toContainText('Adicionar à Tela de Início')

    // iPhone 12–14 (390×844 @3x): o iOS só usa a splash com o tamanho exato do aparelho.
    const splash = page.locator(
      'link[rel="apple-touch-startup-image"][media*="device-width: 390px"][media*="ratio: 3"]',
    )
    const response = await request.get((await splash.getAttribute('href'))!)
    expect(response.headers()['content-type']).toContain('image/png')
  })
})
