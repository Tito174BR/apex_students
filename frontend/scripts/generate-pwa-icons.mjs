// Gera os assets PNG/JPEG do PWA a partir do símbolo da marca (public/favicon.svg).
// Uso: yarn workspace @app-estudantes/frontend icons  (requer o Chromium do Playwright instalado)
// Screenshots do manifest: suba `yarn build && yarn preview` e rode com PWA_BASE_URL=http://localhost:4173
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
const symbol = await readFile(`${publicDir}favicon.svg`, 'utf8')
const BG = '#0b1222'

// Fundo slate da identidade escura; o símbolo ocupa `scale` do lado do ícone.
// Ícones "any" têm cantos arredondados (Windows/Linux/macOS exibem como estão);
// maskable e apple-touch preenchem tudo, pois o sistema aplica a própria máscara.
// monochrome: silhueta branca sem fundo; o Android 13+ usa só o alfa (ícones temáticos).
const icons = [
  { file: 'pwa-64x64.png', size: 64, scale: 0.62, radius: 0.22 },
  { file: 'pwa-192x192.png', size: 192, scale: 0.62, radius: 0.22 },
  { file: 'pwa-512x512.png', size: 512, scale: 0.62, radius: 0.22 },
  { file: 'maskable-icon-512x512.png', size: 512, scale: 0.5, radius: 0 },
  { file: 'monochrome-icon-512x512.png', size: 512, scale: 0.5, radius: 0, monochrome: true },
  { file: 'apple-touch-icon-180x180.png', size: 180, scale: 0.58, radius: 0 },
]

// Splash do iOS (apple-touch-startup-image): o iOS só aceita a imagem com o tamanho exato do
// aparelho; sem ela o app instalado abre numa tela branca. Mantenha em sincronia com o index.html.
// shortcut: só retrato e os aparelhos mais comuns; landscape cai no fundo padrão. Inclua novos modelos quando lançados.
const splashScreens = [
  { width: 375, height: 667, dpr: 2 }, // iPhone SE 2/3, 8
  { width: 414, height: 896, dpr: 2 }, // iPhone XR, 11
  { width: 375, height: 812, dpr: 3 }, // iPhone X, XS, 11 Pro, 12/13 mini
  { width: 390, height: 844, dpr: 3 }, // iPhone 12, 13, 14
  { width: 393, height: 852, dpr: 3 }, // iPhone 14 Pro, 15, 15 Pro, 16
  { width: 402, height: 874, dpr: 3 }, // iPhone 16 Pro, 17, 17 Pro
  { width: 414, height: 896, dpr: 3 }, // iPhone XS Max, 11 Pro Max
  { width: 428, height: 926, dpr: 3 }, // iPhone 12/13 Pro Max, 14 Plus
  { width: 430, height: 932, dpr: 3 }, // iPhone 14 Pro Max, 15 Plus, 16 Plus
  { width: 440, height: 956, dpr: 3 }, // iPhone 16 Pro Max, 17 Pro Max
  { width: 820, height: 1180, dpr: 2 }, // iPad Air, iPad 10ª geração
  { width: 834, height: 1194, dpr: 2 }, // iPad Pro 11"
  { width: 1024, height: 1366, dpr: 2 }, // iPad Pro 12.9"
]

const browser = await chromium.launch()
const page = await browser.newPage()

for (const { file, size, scale, radius, monochrome } of icons) {
  const glyph = Math.round(size * scale)
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<!doctype html>
    <style>
      html, body { margin: 0; background: transparent; }
      .tile {
        width: ${size}px; height: ${size}px; display: grid; place-items: center;
        border-radius: ${Math.round(size * radius)}px;
        background: ${monochrome ? 'transparent' : `radial-gradient(circle at 30% 20%, #16223a, ${BG} 70%)`};
      }
      svg { width: ${glyph}px; height: ${glyph}px; ${monochrome ? 'filter: brightness(0) invert(1);' : ''} }
    </style>
    <div class="tile">${symbol}</div>`)
  await page.locator('.tile').screenshot({ path: `${publicDir}${file}`, omitBackground: true })
  console.log(`gerado ${file}`)
}

await mkdir(`${publicDir}splash`, { recursive: true })
for (const { width, height, dpr } of splashScreens) {
  const splash = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr })
  await splash.setContent(`<!doctype html>
    <style>
      html, body { margin: 0; height: 100%; background: ${BG}; display: grid; place-items: center; }
      svg { width: ${Math.round(Math.min(width, height) * 0.28)}px; height: auto; }
    </style>
    ${symbol}`)
  const file = `splash/apple-splash-${width * dpr}x${height * dpr}.png`
  await splash.screenshot({ path: `${publicDir}${file}` })
  await splash.close()
  console.log(`gerado ${file}`)
}

// Screenshots do manifest habilitam o diálogo de instalação rico do Chrome (Android e desktop).
if (process.env.PWA_BASE_URL) {
  await mkdir(`${publicDir}screenshots`, { recursive: true })
  const shots = [
    { file: 'screenshots/home-narrow.jpg', width: 412, height: 915 },
    { file: 'screenshots/home-wide.jpg', width: 1280, height: 800 },
  ]
  for (const { file, width, height } of shots) {
    // Sem service worker: o toast "Pronto para uso offline" não pode aparecer na imagem.
    const context = await browser.newContext({
      viewport: { width, height },
      serviceWorkers: 'block',
    })
    const shot = await context.newPage()
    await shot.goto(process.env.PWA_BASE_URL, { waitUntil: 'networkidle' })
    await shot.screenshot({ path: `${publicDir}${file}`, type: 'jpeg', quality: 80 })
    await context.close()
    console.log(`gerado ${file}`)
  }
}

await browser.close()
