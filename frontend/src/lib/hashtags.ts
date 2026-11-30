// Hashtags nas publicações: só pra mostrar (links no texto, contagem no
// composer). A extração oficial, que vai pro banco, é do backend
// (core/social/content.ts) — mesma normalização: "#Frações" = "#fracoes".

export const MAX_TAGS_PER_POST = 10

// "#" no começo ou depois de algo que não é letra/número (evita "a#b" e
// âncoras de URL tipo "site.com/#topo"); 2 a 40 letras, números ou "_".
const HASHTAG = /(^|[^\p{L}\p{N}_/&])#([\p{L}\p{N}_]{2,40})(?![\p{L}\p{N}_])/gu

export function tagKey(tag: string): string {
  return tag.replace(/^#/, '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Chaves únicas, na ordem em que aparecem, até o limite. Só número não conta. */
export function extractHashtags(text: string, max = MAX_TAGS_PER_POST): string[] {
  const keys: string[] = []
  for (const match of text.matchAll(HASHTAG)) {
    const key = tagKey(match[2]!)
    if (/^\d+$/.test(key) || keys.includes(key)) continue
    keys.push(key)
    if (keys.length === max) break
  }
  return keys
}

/** Quantas tags diferentes o texto tem (pra avisar quando passa do limite). */
export function countHashtags(text: string): number {
  return extractHashtags(text, Number.POSITIVE_INFINITY).length
}

export type TextSegment =
  { type: 'text'; value: string } | { type: 'tag'; value: string; key: string }

/** Quebra o texto em pedaços pra renderizar as hashtags como links. */
export function splitHashtags(text: string): TextSegment[] {
  const segments: TextSegment[] = []
  let last = 0
  for (const match of text.matchAll(HASHTAG)) {
    const key = tagKey(match[2]!)
    if (/^\d+$/.test(key)) continue
    const start = match.index! + match[1]!.length
    if (start > last) segments.push({ type: 'text', value: text.slice(last, start) })
    segments.push({ type: 'tag', value: `#${match[2]}`, key })
    last = start + match[2]!.length + 1
  }
  if (last < text.length) segments.push({ type: 'text', value: text.slice(last) })
  return segments
}
