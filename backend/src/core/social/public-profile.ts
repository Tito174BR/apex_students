// Campos públicos do perfil do estudante (camada social): título, bio,
// links, capa e visibilidade. Regra pura — valida e normaliza; quem chama
// persiste. Links só aceitam http(s): qualquer outro protocolo (javascript:,
// data:…) vira XSS quando renderizado como <a href>.

export type ProfileVisibility = 'public' | 'followers' | 'private';
export type ProfileCover = 'theme' | 'night' | 'paper' | 'bold';

export interface ProfileLink {
  label: string;
  url: string;
}

export interface PublicProfile {
  headline: string;
  bio: string;
  links: ProfileLink[];
  visibility: ProfileVisibility;
  cover: ProfileCover;
}

export type ProfileField =
  'headline' | 'bio' | 'links' | 'visibility' | 'cover';

export type ProfileValidation =
  | { ok: true; profile: PublicProfile }
  | { ok: false; errors: Partial<Record<ProfileField, string>> };

export const PROFILE_LIMITS = {
  headline: 80,
  bio: 300,
  links: 4,
  linkLabel: 30,
  url: 300,
} as const;

export const PROFILE_VISIBILITIES: readonly ProfileVisibility[] = [
  'public',
  'followers',
  'private',
];
export const PROFILE_COVERS: readonly ProfileCover[] = [
  'theme',
  'night',
  'paper',
  'bold',
];

export const DEFAULT_PROFILE: PublicProfile = {
  headline: '',
  bio: '',
  links: [],
  visibility: 'public',
  cover: 'theme',
};

export function validateProfile(input: {
  headline?: unknown;
  bio?: unknown;
  links?: unknown;
  visibility?: unknown;
  cover?: unknown;
}): ProfileValidation {
  const errors: Partial<Record<ProfileField, string>> = {};

  const headline = collapse(asText(input.headline));
  if (headline.length > PROFILE_LIMITS.headline) {
    errors.headline = `Use até ${PROFILE_LIMITS.headline} caracteres.`;
  }

  // Bio mantém quebras de linha, mas no máximo uma linha em branco seguida.
  const bio = asText(input.bio)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (bio.length > PROFILE_LIMITS.bio) {
    errors.bio = `Use até ${PROFILE_LIMITS.bio} caracteres.`;
  }

  const links: ProfileLink[] = [];
  const rawLinks = input.links ?? [];
  if (!Array.isArray(rawLinks)) {
    errors.links = 'Links inválidos.';
  } else {
    // Linhas totalmente vazias são ignoradas (campo deixado em branco).
    const filled = rawLinks.filter((link) => {
      const l = (link ?? {}) as Record<string, unknown>;
      return asText(l.label).trim() || asText(l.url).trim();
    });
    if (filled.length > PROFILE_LIMITS.links) {
      errors.links = `Adicione no máximo ${PROFILE_LIMITS.links} links.`;
    } else {
      for (const link of filled) {
        const l = link as Record<string, unknown>;
        const label = collapse(asText(l.label));
        const url = normalizeUrl(asText(l.url));
        if (!label || label.length > PROFILE_LIMITS.linkLabel) {
          errors.links = `Cada link precisa de um nome com até ${PROFILE_LIMITS.linkLabel} caracteres.`;
          break;
        }
        if (!url) {
          errors.links = `"${label}" não é um endereço http(s) válido.`;
          break;
        }
        links.push({ label, url });
      }
    }
  }

  const visibility = input.visibility ?? DEFAULT_PROFILE.visibility;
  if (!(PROFILE_VISIBILITIES as readonly unknown[]).includes(visibility)) {
    errors.visibility = 'Visibilidade inválida.';
  }
  const cover = input.cover ?? DEFAULT_PROFILE.cover;
  if (!(PROFILE_COVERS as readonly unknown[]).includes(cover)) {
    errors.cover = 'Capa inválida.';
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    profile: {
      headline,
      bio,
      links,
      visibility: visibility as ProfileVisibility,
      cover: cover as ProfileCover,
    },
  };
}

/** Aceita "github.com/ana" (assume https) e recusa protocolos que não sejam http(s). */
export function normalizeUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > PROFILE_LIMITS.url) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value);
  const candidate = hasScheme ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}
