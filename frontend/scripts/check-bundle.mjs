// Orçamento do bundle (roda depois do `vite build`, também no CI): mostra o tamanho comprimido do que
// toda visita baixa e do layout logado, lista os maiores arquivos e falha se algum limite estourar.
// Estourou? Veja no relatório o que entrou e prefira import dinâmico (`defineAsyncComponent`,
// `import()`) para o que só aparece depois de um clique. Subir o limite é a última opção.
//   node scripts/check-bundle.mjs [pasta-do-build]
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

/** KB comprimidos (gzip). Medido em 2026-11-17: entrada ~96, CSS 14, layout logado 22 + 16. */
export const BUDGET_KB = {
  'JS da entrada (toda visita)': 115,
  'CSS da entrada (toda visita)': 20,
  'JS do layout logado': 30,
  'CSS do layout logado': 22,
}

const dist = process.argv[2] ?? 'dist'
const kb = (file) => gzipSync(readFileSync(join(dist, file))).length / 1024
const html = readFileSync(join(dist, 'index.html'), 'utf8')
const refs = (pattern) => [...html.matchAll(pattern)].map((m) => m[1].replace(/^\//, ''))
const assets = readdirSync(join(dist, 'assets'))
const layout = (ext) =>
  assets.filter((f) => f.startsWith('AppLayout-') && f.endsWith(ext)).map((f) => `assets/${f}`)

const groups = {
  'JS da entrada (toda visita)': [
    ...refs(/<script type="module"[^>]*src="([^"]+)"/g),
    ...refs(/<link rel="modulepreload"[^>]*href="([^"]+)"/g),
  ],
  'CSS da entrada (toda visita)': refs(/<link rel="stylesheet"[^>]*href="([^"]+)"/g),
  'JS do layout logado': layout('.js'),
  'CSS do layout logado': layout('.css'),
}

let failed = false
console.log('\nOrçamento do bundle (KB gzip)')
for (const [name, files] of Object.entries(groups)) {
  const size = files.reduce((sum, file) => sum + kb(file), 0)
  const limit = BUDGET_KB[name]
  const ok = files.length > 0 && size <= limit
  if (!ok) failed = true
  console.log(`  ${ok ? 'ok ' : 'ERRO'} ${name}: ${size.toFixed(1)} / ${limit}`)
}

console.log('\nMaiores arquivos JS/CSS (KB gzip; os que só carregam sob demanda também aparecem)')
assets
  .filter((f) => /\.(js|css)$/.test(f))
  .map((f) => ({ f, size: kb(`assets/${f}`) }))
  .sort((a, b) => b.size - a.size)
  .slice(0, 10)
  .forEach(({ f, size }) => console.log(`  ${size.toFixed(1).padStart(7)}  ${f}`))

if (failed) {
  console.error('\nOrçamento estourado: veja o cabeçalho de scripts/check-bundle.mjs.')
  process.exit(1)
}
