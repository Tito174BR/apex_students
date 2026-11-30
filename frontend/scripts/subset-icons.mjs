// Gera o subset do Bootstrap Icons só com os ícones que o código usa: a fonte completa tem ~2.000
// glifos (130 KB); o app usa poucas centenas. Rode depois de usar um ícone novo:
//   PYFTSUBSET=/caminho/pyftsubset node scripts/subset-icons.mjs
// (pyftsubset vem do pacote Python `fonttools` com `brotli`). O teste
// src/assets/__tests__/iconSubset.spec.ts falha se algum ícone usado não estiver no subset.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = dirname(createRequire(import.meta.url).resolve('bootstrap-icons/package.json'))
const css = readFileSync(join(pkg, 'font/bootstrap-icons.css'), 'utf8')
const codepoints = new Map(
  [...css.matchAll(/\.bi-([a-z0-9-]+)::before \{ content: "\\([0-9a-f]+)"; \}/g)].map((m) => [
    m[1],
    m[2],
  ]),
)

export function usedIcons(dir = join(root, 'src')) {
  const names = new Set()
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (entry === '__tests__') continue
    if (statSync(path).isDirectory()) for (const name of usedIcons(path)) names.add(name)
    else if (/\.(vue|ts)$/.test(entry))
      for (const m of readFileSync(path, 'utf8').matchAll(/\bbi-([a-z0-9]+(?:-[a-z0-9]+)*)/g))
        if (codepoints.has(m[1])) names.add(m[1])
  }
  return names
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = [...usedIcons()].sort()
  const out = join(root, 'src/assets/icons')
  execFileSync(process.env.PYFTSUBSET ?? 'pyftsubset', [
    join(pkg, 'font/fonts/bootstrap-icons.woff2'),
    `--unicodes=${names.map((n) => `U+${codepoints.get(n)}`).join(',')}`,
    '--flavor=woff2',
    '--no-hinting',
    `--output-file=${join(out, 'bootstrap-icons-subset.woff2')}`,
  ])
  const header = css.slice(css.indexOf('.bi::before'), css.indexOf('.bi-123::before'))
  writeFileSync(
    join(out, 'bootstrap-icons-subset.css'),
    [
      '/* Gerado por scripts/subset-icons.mjs: não edite à mão. Bootstrap Icons (MIT). */',
      '@font-face {',
      '  font-display: block;',
      '  font-family: "bootstrap-icons";',
      '  src: url("./bootstrap-icons-subset.woff2") format("woff2");',
      '}',
      '',
      header.trim(),
      '',
      ...names.map((n) => `.bi-${n}::before { content: "\\${codepoints.get(n)}"; }`),
      '',
    ].join('\n'),
  )
  console.log(`${names.length} ícones no subset`)
}
