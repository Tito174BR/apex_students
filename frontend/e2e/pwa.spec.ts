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
