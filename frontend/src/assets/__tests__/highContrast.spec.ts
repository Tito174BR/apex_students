import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(process.cwd(), 'src')
const css = readFileSync(join(ROOT, 'assets/main.css'), 'utf8')
const block = css.slice(css.indexOf("html[data-contrast='high'] {"))

describe('alto contraste (main.css)', () => {
  it('usa amarelo forte sobre preto, nos dois temas e nas cores por objetivo', () => {
    expect(block).toContain('--accent: #ffe600 !important')
    expect(block).toContain('--bg: #000000 !important')
    expect(block).toContain('--border: rgba(255, 230, 0, 0.9) !important')
    expect(block).toMatch(/html\[data-contrast='high'\] \[data-palette\]/)
    expect(block).not.toContain(':not(.dark)') // não depende do claro/escuro
  })

  it('aumenta todas as fontes em 16%: raiz em rem e a variável dos tamanhos em px', () => {
    expect(block).toContain('--font-scale: 1.16')
    expect(block).toContain('font-size: calc(100% * var(--font-scale))')
  })

  it('o texto do projeto escala pela variável (nenhum tamanho em px fica de fora)', () => {
    const offenders: string[] = []
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__') walk(full)
        } else if (/\.(vue|css)$/.test(entry.name)) {
          const text = readFileSync(full, 'utf8')
          if (/font-size:\s*\d+(\.\d+)?px/.test(text) || /text-\[\d+(\.\d+)?px\]/.test(text))
            offenders.push(relative(ROOT, full))
        }
      }
    }
    walk(ROOT)
    expect(offenders).toEqual([])
  })
})
