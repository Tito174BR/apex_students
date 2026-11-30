import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(process.cwd(), 'src')
const pkg = dirname(createRequire(import.meta.url).resolve('bootstrap-icons/package.json'))
const all = new Set(
  [
    ...readFileSync(join(pkg, 'font/bootstrap-icons.css'), 'utf8').matchAll(
      /\.bi-([a-z0-9-]+)::before/g,
    ),
  ].map((m) => m[1]),
)
const subset = readFileSync(join(ROOT, 'assets/icons/bootstrap-icons-subset.css'), 'utf8')

function used(dir: string, names = new Set<string>()): Set<string> {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (entry === '__tests__') continue
    if (statSync(path).isDirectory()) used(path, names)
    else if (/\.(vue|ts)$/.test(entry))
      for (const m of readFileSync(path, 'utf8').matchAll(/\bbi-([a-z0-9]+(?:-[a-z0-9]+)*)/g))
        if (all.has(m[1]!)) names.add(m[1]!)
  }
  return names
}

describe('subset do Bootstrap Icons', () => {
  it('tem todo ícone usado no código (senão rode scripts/subset-icons.mjs)', () => {
    const missing = [...used(ROOT)].filter((name) => !subset.includes(`.bi-${name}::before`))
    expect(missing).toEqual([])
  })
})
