import { describe, expect, it } from 'vitest'
import { normalizeTutorFormula, parseTutorMarkdown } from '../tutorMarkdown'

describe('parseTutorMarkdown', () => {
  it('bloco de código sem fechamento não engole as questões que vêm depois', () => {
    const blocks = parseTutorMarkdown(
      [
        '1. Qual comando lista os pods?',
        '```bash',
        'kubectl get pods',
        'A) kubectl list',
        'B) kubectl get pods',
        '',
        '2. E os deployments?',
        '',
        'Gabarito:',
        '1. B',
      ].join('\n'),
    )
    const code = blocks.filter((b) => b.type === 'code')
    expect(code).toHaveLength(1)
    expect(code[0]).toMatchObject({ content: 'kubectl get pods' })
    const text = JSON.stringify(blocks)
    expect(text).toContain('kubectl list')
    expect(text).toContain('E os deployments')
    expect(text).toContain('Gabarito')
  })

  it('bloco sem fechamento e sem nada depois vai até o fim', () => {
    const blocks = parseTutorMarkdown('```js\nconst a = 1\nconst b = 2')
    expect(blocks).toEqual([{ type: 'code', language: 'js', content: 'const a = 1\nconst b = 2' }])
  })

  it('bloco de código indentado dentro de lista fecha e não engole o resto da aula', () => {
    const blocks = parseTutorMarkdown(
      [
        '4. **Atualize a imagem**',
        '   ```bash',
        '   kubectl set image deployment/web nginx=nginx:1.21',
        '   ```',
        '   *Por que?* Faz rollout.',
        '',
        '### Pare e pense',
        'Qual comando você usaria?',
      ].join('\n'),
    )
    const code = blocks.find((b) => b.type === 'code')
    expect(code).toMatchObject({
      language: 'bash',
      content: 'kubectl set image deployment/web nginx=nginx:1.21',
    })
    expect(blocks.filter((b) => b.type === 'code')).toHaveLength(1)
    expect(blocks.some((b) => b.type === 'heading')).toBe(true)
  })

  it('formats headings, emphasis, lists and tables as structured data', () => {
    const blocks = parseTutorMarkdown(`### Conceito

Uma **obrigação** exige uma prestação.

- Dar
- Fazer

| Tipo | Exemplo |
| --- | --- |
| Dar | Entregar algo |`)

    expect(blocks.map((block) => block.type)).toEqual(['heading', 'paragraph', 'list', 'table'])
    expect(blocks[1]).toMatchObject({
      tokens: expect.arrayContaining([{ type: 'strong', content: 'obrigação' }]),
    })
  })

  it('keeps HTML as inert text instead of executable markup', () => {
    const blocks = parseTutorMarkdown('<img src=x onerror=alert(1)> **seguro**')
    expect(blocks).toEqual([
      {
        type: 'paragraph',
        tokens: [
          { type: 'text', content: '<img src=x onerror=alert(1)> ' },
          { type: 'strong', content: 'seguro' },
        ],
      },
    ])
  })

  it('recognizes fenced code and display math', () => {
    const blocks = parseTutorMarkdown('```ts\nconst value = 1\n```\n\n$$\n\\frac{A}{B}\n$$')
    expect(blocks).toEqual([
      { type: 'code', language: 'ts', content: 'const value = 1' },
      { type: 'math', content: '\\frac{A}{B}' },
    ])
  })

  it('recovers an unfenced TypeScript function from stored tutor history', () => {
    const content = `function validarCPF(cpf: string): boolean {
  const apenasNumeros = cpf.replace(/\\D/g, '')

  return apenasNumeros.length === 11
}`

    expect(parseTutorMarkdown(content)).toEqual([{ type: 'code', language: 'typescript', content }])
  })

  it('wraps multiline equations in an aligned KaTeX environment', () => {
    expect(normalizeTutorFormula('5X = 20 \\times 7 \\\\ 5X = 140')).toBe(
      '\\begin{aligned}5X = 20 \\times 7 \\\\ 5X = 140\\end{aligned}',
    )
    expect(normalizeTutorFormula('X = \\frac{140}{5}')).toBe('X = \\frac{140}{5}')
  })
})
