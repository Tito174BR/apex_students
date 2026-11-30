export type InlineToken =
  | { type: 'text'; content: string }
  | { type: 'strong'; content: string }
  | { type: 'emphasis'; content: string }
  | { type: 'code'; content: string }

export type TutorBlock =
  | { type: 'paragraph'; tokens: InlineToken[] }
  | { type: 'heading'; level: number; tokens: InlineToken[] }
  | { type: 'list'; ordered: boolean; items: InlineToken[][] }
  | { type: 'table'; headers: InlineToken[][]; rows: InlineToken[][][] }
  | { type: 'code'; language: string; content: string }
  | { type: 'math'; content: string }
  | { type: 'quote'; tokens: InlineToken[] }
  | { type: 'divider' }

/** Sem fechamento, o código termina em: título, questão numerada, alternativa A–D, negrito ou gabarito. */
const UNCLOSED_FENCE_BOUNDARY = /^(?:#{1,4}\s|\d+[.)]\s|[A-D][.)]\s|\*\*|Gabarito\s*:)/i

export function parseTutorMarkdown(markdown: string): TutorBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const blocks: TutorBlock[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index] ?? ''
    if (!line.trim()) {
      index += 1
      continue
    }

    const fence = /^```([^`]*)$/.exec(line.trim())
    if (fence) {
      // O bloco pode vir indentado (dentro de uma lista): o fechamento também, e o recuo sai do código.
      const indent = /^\s*/.exec(line)![0].length
      const content: string[] = []
      index += 1
      const start = index
      const closeAt = lines.findIndex((l, i) => i >= start && /^\s*```\s*$/.test(l))
      // Bloco que a IA não fechou: o código acaba onde começa outra coisa (título, questão, alternativa,
      // gabarito), em vez de engolir o resto da resposta.
      const boundary = lines.findIndex((l, i) => i > start && UNCLOSED_FENCE_BOUNDARY.test(l))
      const end = closeAt >= 0 ? closeAt : boundary >= 0 ? boundary : lines.length
      while (index < end) {
        content.push((lines[index] ?? '').replace(new RegExp(`^\\s{0,${indent}}`), ''))
        index += 1
      }
      if (closeAt >= 0) index += 1
      blocks.push({ type: 'code', language: fence[1]?.trim() ?? '', content: content.join('\n') })
      continue
    }

    if (isUnfencedCodeStart(line)) {
      const content: string[] = []
      let braceDepth = 0
      let openedBlock = false
      while (index < lines.length) {
        const codeLine = lines[index] ?? ''
        content.push(codeLine)
        braceDepth += count(codeLine, '{') - count(codeLine, '}')
        if (braceDepth > 0) openedBlock = true
        index += 1
        if (openedBlock && braceDepth <= 0) break
      }
      const code = content.join('\n').trimEnd()
      blocks.push({ type: 'code', language: inferCodeLanguage(code), content: code })
      continue
    }

    if (line.trim() === '$$') {
      const content: string[] = []
      index += 1
      while (index < lines.length && lines[index]?.trim() !== '$$') {
        content.push(lines[index] ?? '')
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push({ type: 'math', content: content.join('\n').trim() })
      continue
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line.trim())
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1]!.length,
        tokens: parseInline(heading[2]!),
      })
      index += 1
      continue
    }

    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      blocks.push({ type: 'divider' })
      index += 1
      continue
    }

    if (isTableStart(lines, index)) {
      const headers = splitTableRow(line).map(parseInline)
      index += 2
      const rows: InlineToken[][][] = []
      while (index < lines.length && isTableRow(lines[index] ?? '')) {
        rows.push(splitTableRow(lines[index] ?? '').map(parseInline))
        index += 1
      }
      blocks.push({ type: 'table', headers, rows })
      continue
    }

    const list = /^\s*(?:(\d+)[.)]|[-*+])\s+(.+)$/.exec(line)
    if (list) {
      const ordered = Boolean(list[1])
      const items: InlineToken[][] = []
      while (index < lines.length) {
        const item = /^\s*(?:(\d+)[.)]|[-*+])\s+(.+)$/.exec(lines[index] ?? '')
        if (!item || Boolean(item[1]) !== ordered) break
        items.push(parseInline(item[2]!))
        index += 1
      }
      blocks.push({ type: 'list', ordered, items })
      continue
    }

    const quote = /^\s*>\s?(.*)$/.exec(line)
    if (quote) {
      const parts: string[] = []
      while (index < lines.length) {
        const part = /^\s*>\s?(.*)$/.exec(lines[index] ?? '')
        if (!part) break
        parts.push(part[1] ?? '')
        index += 1
      }
      blocks.push({ type: 'quote', tokens: parseInline(parts.join(' ')) })
      continue
    }

    const paragraph: string[] = [line.trim()]
    index += 1
    while (index < lines.length && lines[index]?.trim() && !startsBlock(lines, index)) {
      paragraph.push(lines[index]!.trim())
      index += 1
    }
    blocks.push({ type: 'paragraph', tokens: parseInline(paragraph.join('\n')) })
  }

  return blocks
}

export function parseInline(value: string): InlineToken[] {
  const tokens: InlineToken[] = []
  const pattern =
    /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|(?<!\*)\*[^*\n]+\*(?!\*)|(?<!_)_[^_\n]+_(?!_))/g
  let cursor = 0
  for (const match of value.matchAll(pattern)) {
    const position = match.index
    if (position > cursor) tokens.push({ type: 'text', content: value.slice(cursor, position) })
    const raw = match[0]
    if (raw.startsWith('`')) tokens.push({ type: 'code', content: raw.slice(1, -1) })
    else if (raw.startsWith('**') || raw.startsWith('__'))
      tokens.push({ type: 'strong', content: raw.slice(2, -2) })
    else tokens.push({ type: 'emphasis', content: raw.slice(1, -1) })
    cursor = position + raw.length
  }
  if (cursor < value.length) tokens.push({ type: 'text', content: value.slice(cursor) })
  return tokens
}

export function normalizeTutorFormula(value: string): string {
  const formula = value.trim()
  if (!formula.includes('\\\\') || /\\begin\{(?:aligned|array|gathered)\}/.test(formula)) {
    return formula
  }
  return `\\begin{aligned}${formula}\\end{aligned}`
}

function startsBlock(lines: string[], index: number): boolean {
  const line = lines[index] ?? ''
  return (
    line.trim().startsWith('```') ||
    line.trim() === '$$' ||
    /^(?:#{1,4})\s+/.test(line.trim()) ||
    /^\s*(?:(?:\d+)[.)]|[-*+])\s+/.test(line) ||
    /^\s*>/.test(line) ||
    /^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line) ||
    isTableStart(lines, index)
  )
}

function isTableStart(lines: string[], index: number): boolean {
  return (
    isTableRow(lines[index] ?? '') &&
    /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(lines[index + 1] ?? '')
  )
}

function isTableRow(line: string): boolean {
  return line.includes('|') && Boolean(line.trim())
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
}

function isUnfencedCodeStart(line: string): boolean {
  return /^\s*(?:export\s+)?(?:async\s+)?function\s+[A-Za-z_$][\w$]*\s*\(/.test(line)
}

function inferCodeLanguage(code: string): string {
  return /:\s*(?:string|number|boolean|unknown|void)\b|\b(?:interface|type)\s+\w+/.test(code)
    ? 'typescript'
    : 'javascript'
}

function count(value: string, character: string): number {
  return value.split(character).length - 1
}
