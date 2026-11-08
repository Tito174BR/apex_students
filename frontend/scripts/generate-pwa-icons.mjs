// Gera os ícones PNG do PWA a partir do símbolo da marca (public/favicon.svg).
// Uso: npm run icons --workspace frontend  (requer o Chromium do Playwright instalado)
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
const symbol = await readFile(`${publicDir}favicon.svg`, 'utf8')

// Fundo slate da identidade escura; o símbolo ocupa `scale` do lado do ícone.
// Ícones "any" têm cantos arredondados (Windows/Linux/macOS exibem como estão);
// maskable e apple-touch preenchem tudo, pois o sistema aplica a própria máscara.
const icons = [
  { file: 'pwa-64x64.png', size: 64, scale: 0.62, radius: 0.22 },
  { file: 'pwa-192x192.png', size: 192, scale: 0.62, radius: 0.22 },
  { file: 'pwa-512x512.png', size: 512, scale: 0.62, radius: 0.22 },
  { file: 'maskable-icon-512x512.png', size: 512, scale: 0.5, radius: 0 },
  { file: 'apple-touch-icon-180x180.png', size: 180, scale: 0.58, radius: 0 },
]

const browser = await chromium.launch()
const page = await browser.newPage()

for (const { file, size, scale, radius } of icons) {
  const glyph = Math.round(size * scale)
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<!doctype html>
    <style>
      html, body { margin: 0; background: transparent; }
      .tile {
        width: ${size}px; height: ${size}px; display: grid; place-items: center;
        border-radius: ${Math.round(size * radius)}px;
        background: radial-gradient(circle at 30% 20%, #16223a, #0b1222 70%);
      }
      svg { width: ${glyph}px; height: ${glyph}px; }
    </style>
    <div class="tile">${symbol}</div>`)
  await page.locator('.tile').screenshot({ path: `${publicDir}${file}`, omitBackground: true })
  console.log(`gerado ${file}`)
}

await browser.close()
