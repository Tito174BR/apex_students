// Recomendações por assunto (BR-RECO-001): vídeos, perfis do Instagram, livros gratuitos e páginas
// sobre um assunto do catálogo. Vêm de posts da comunidade (primeiro) e de busca automática na web,
// que entra pendente e só aparece depois que a equipe aprova. Tudo é cartão com link, nunca embed.
// Link externo é dado não confiável: só HTTPS público, sem credencial, porta ou IP.

export const RECOMMENDATION_KINDS = [
  'VIDEO',
  'INSTAGRAM',
  'BOOK',
  'PAGE',
] as const;
export type RecommendationKind = (typeof RECOMMENDATION_KINDS)[number];

export const RECOMMENDATION_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
] as const;
export type RecommendationStatus = (typeof RECOMMENDATION_STATUSES)[number];

/** Um assunto só é pesquisado de novo depois deste intervalo. */
export const RECOMMENDATION_REFRESH_DAYS = 30;
/** Links novos por busca de assunto (a equipe aprova um a um). */
export const RECOMMENDATION_MAX_PER_SEARCH = 9;
export const RECOMMENDATION_TITLE_MAX = 300;
const URL_MAX = 2000;

const VIDEO_HOSTS = ['youtube.com', 'youtu.be'];
const INSTAGRAM_HOSTS = ['instagram.com'];
// Acervos de livros gratuitos e de domínio público conhecidos; PDF em qualquer site também conta.
const BOOK_HOSTS = [
  'dominiopublico.gov.br',
  'gutenberg.org',
  'archive.org',
  'openlibrary.org',
  'books.scielo.org',
  'openstax.org',
];
const TRACKING = /^(utm_|fbclid$|gclid$|igshid$|si$)/;

function hostIs(host: string, list: readonly string[]): boolean {
  return list.some((item) => host === item || host.endsWith(`.${item}`));
}

/** Link aceito e normalizado (sem âncora nem rastreio), ou `null` se não pode virar recomendação. */
export function classifyLink(
  raw: string,
): { url: string; kind: RecommendationKind } | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !host.includes('.') ||
    /^[\d.]+$/.test(host) ||
    host.includes(':') ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return null;
  }
  url.hash = '';
  for (const key of [...url.searchParams.keys()])
    if (TRACKING.test(key)) url.searchParams.delete(key);
  const href = url.toString();
  if (href.length > URL_MAX) return null;
  const kind: RecommendationKind = hostIs(host, VIDEO_HOSTS)
    ? 'VIDEO'
    : hostIs(host, INSTAGRAM_HOSTS)
      ? 'INSTAGRAM'
      : hostIs(host, BOOK_HOSTS) || url.pathname.toLowerCase().endsWith('.pdf')
        ? 'BOOK'
        : 'PAGE';
  return { url: href, kind };
}

/** Links HTTPS de um post da comunidade, válidos e sem repetição (no máximo 3). */
export function extractLinks(
  text: string,
): { url: string; kind: RecommendationKind }[] {
  const found = new Map<string, RecommendationKind>();
  for (const match of text.matchAll(/https:\/\/[^\s<>"')\]]+/g)) {
    const link = classifyLink(match[0].replace(/[.,;:!?]+$/, ''));
    if (link && !found.has(link.url)) found.set(link.url, link.kind);
    if (found.size === 3) break;
  }
  return [...found].map(([url, kind]) => ({ url, kind }));
}

/** Buscas na web de um assunto: vídeo-aula, perfil do Instagram e livro gratuito. */
export function discoveryQueries(topic: string, discipline: string): string[] {
  const subject = `${topic} ${discipline}`.replace(/\s+/g, ' ').trim();
  return [
    `${subject} vídeo aula youtube`,
    `${subject} perfil instagram para estudar`,
    `${subject} livro gratuito pdf domínio público`,
  ];
}

/** Título curto e sem quebras para o cartão; vazio cai no domínio do link. */
export function recommendationTitle(title: string, url: string): string {
  const clean = title.replace(/\s+/g, ' ').trim();
  return (clean || new URL(url).hostname).slice(0, RECOMMENDATION_TITLE_MAX);
}
