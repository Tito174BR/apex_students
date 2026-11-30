// Segurança das mensagens (BR-SOCIAL-008 a 010). Regras puras, sem IA: uma
// lista conservadora de padrões. Ela reduz o risco, não o elimina; por isso
// toda mensagem sinalizada pode ser denunciada e cada ocorrência soma ao grau
// de suspeita da conta.

export type SafetyFlag = 'SEXUAL_CONTENT' | 'CONTACT_EXCHANGE';
export type SafetyVerdict = 'allow' | 'warn' | 'block';

export interface MessageAnalysis {
  flags: SafetyFlag[];
  /** `block`: não é entregue. `warn`: é entregue com aviso a quem escreve e a quem lê. */
  verdict: SafetyVerdict;
}

// Texto sem acento e minúsculo; letras "esticadas" ("ppppporno") viram duas.
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/([a-z])\1{2,}/g, '$1$1');
}

/** Troca de letras por números/símbolos ("p0rn0") só para procurar termos; nunca para telefones. */
function deLeet(text: string): string {
  const map: Record<string, string> = {
    '0': 'o',
    '1': 'i',
    '3': 'e',
    '4': 'a',
    '5': 's',
    $: 's',
    '@': 'a',
  };
  return text.replace(/[013 45$@]/g, (c) => (c === ' ' ? ' ' : (map[c] ?? c)));
}

/** Junta letras separadas por pontos, traços ou espaços: "p o r n o" -> "porno". */
function squeezeLetters(text: string): string {
  return text.replace(/\b(?:[a-z][\s.\-_*]){3,}[a-z]\b/g, (match) =>
    match.replace(/[\s.\-_*]/g, ''),
  );
}

// Só termos explícitos. Palavras com uso escolar ou cotidiano ("sexo" em
// biologia, "pelada" no futebol, "gostoso" na comida) ficam de fora de propósito.
const SEXUAL_TERMS = [
  'porno',
  'pornografia',
  'nudes',
  'punheta',
  'siririca',
  'buceta',
  'boquete',
  'xereca',
  'putaria',
  'sexting',
  'onlyfans',
  'transa comigo',
  'manda foto sem roupa',
];
const SEXUAL_CONTEXT =
  /\b(pack\s+(?:de\s+)?(?:nudes?|fotos?\s+intimas?|pelad[ao]s?))\b/;

const CONTACT_PLATFORMS = [
  'whatsapp',
  'whats',
  'zap',
  'zapzap',
  'wpp',
  'wats',
  'instagram',
  'insta',
  'telegram',
  'tiktok',
  'snapchat',
  'snap',
  'discord',
  'facebook',
  'messenger',
  'kwai',
  'signal',
];

const PHONE =
  /(?:\+?\s?55[\s.-]*)?(?:\(?\d{2}\)?[\s.-]*)?9?[\s.-]*\d{4}[\s.-]*\d{4}/;
const EMAIL =
  /[a-z0-9._%+-]+\s?(?:@|\(at\)|\[at\]|arroba)\s?[a-z0-9.-]+\s?(?:\.|ponto|dot)\s?[a-z]{2,}/;
const HANDLE = /(?:^|\s)@[a-z0-9._]{3,30}\b/;
const LINK =
  /(?:wa\.me|api\.whatsapp\.com|t\.me|instagram\.com|ig\.me|discord\.gg|snapchat\.com|tiktok\.com\/@)/;
const CALL_ME =
  /\b(?:me\s+(?:chama|chame|adiciona|add|segue|manda)|chama\s+no|fala\s+comigo\s+no|meu\s+(?:numero|contato|zap|insta|whats|telegram)|passa\s+(?:seu|o\s+seu)\s+(?:numero|zap|insta|whats|contato)|seu\s+(?:numero|zap|insta|whats)\s+(?:qual|e)|vamos\s+(?:pro|para\s+o)\s+(?:zap|whats|insta|telegram))\b/;

function digitCount(text: string): number {
  return (text.match(/\d/g) ?? []).length;
}

function hasPhone(text: string): boolean {
  const match = PHONE.exec(text);
  return Boolean(match) && digitCount(match![0]) >= 10;
}

function sexual(text: string): boolean {
  const searchable = squeezeLetters(deLeet(text));
  if (SEXUAL_CONTEXT.test(searchable)) return true;
  return SEXUAL_TERMS.some((term) =>
    new RegExp(`(?:^|[^a-z])${term.replace(/\s+/g, '\\s+')}(?:[^a-z]|$)`).test(
      searchable,
    ),
  );
}

function contact(normalized: string, raw: string): boolean {
  if (hasPhone(normalized)) return true;
  if (EMAIL.test(normalized)) return true;
  if (LINK.test(normalized)) return true;
  if (CALL_ME.test(normalized)) return true;
  const mentionsPlatform = CONTACT_PLATFORMS.some((name) =>
    new RegExp(`(?:^|[^a-z])${name}(?:[^a-z]|$)`).test(normalized),
  );
  if (mentionsPlatform && (HANDLE.test(normalized) || digitCount(raw) >= 4)) {
    return true;
  }
  // "instagram: maria_estudos", "insta - maria.estuda"
  const platformHandle = new RegExp(
    `(?:^|[^a-z])(?:${CONTACT_PLATFORMS.join('|')})\\s*[:\\-]\\s*@?[a-z0-9._]{3,}`,
  );
  if (platformHandle.test(normalized)) return true;
  return false;
}

export function analyzeMessage(text: string): MessageAnalysis {
  const normalized = normalize(text);
  const flags: SafetyFlag[] = [];
  if (sexual(normalized)) flags.push('SEXUAL_CONTENT');
  if (contact(normalized, text)) flags.push('CONTACT_EXCHANGE');
  const verdict: SafetyVerdict = flags.includes('SEXUAL_CONTENT')
    ? 'block'
    : flags.length > 0
      ? 'warn'
      : 'allow';
  return { flags, verdict };
}

// --- Grau de suspeita da conta ------------------------------------------------

export type SafetyEventKind =
  'SEXUAL_BLOCKED' | 'CONTACT_EXCHANGE' | 'REPORTED_BY_OTHER' | 'IMAGE_STRIKE';

export type SuspicionLevel = 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';

export interface SafetyEvent {
  kind: SafetyEventKind;
  createdAt: Date | string;
}

/** Peso de cada ocorrência no cálculo do grau. */
export const SAFETY_EVENT_WEIGHT: Readonly<Record<SafetyEventKind, number>> = {
  SEXUAL_BLOCKED: 3,
  CONTACT_EXCHANGE: 1,
  REPORTED_BY_OTHER: 3,
  IMAGE_STRIKE: 3,
};

/** Só as ocorrências dos últimos 30 dias contam: o grau desce sozinho. */
export const SAFETY_WINDOW_DAYS = 30;

const LEVEL_THRESHOLDS: ReadonlyArray<readonly [SuspicionLevel, number]> = [
  ['HIGH', 10],
  ['MEDIUM', 6],
  ['LOW', 3],
];

export function suspicionScore(
  events: readonly SafetyEvent[],
  now: Date,
): number {
  const since = now.getTime() - SAFETY_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  return events.reduce((sum, event) => {
    const at = new Date(event.createdAt).getTime();
    return at >= since && at <= now.getTime()
      ? sum + SAFETY_EVENT_WEIGHT[event.kind]
      : sum;
  }, 0);
}

export function suspicionLevel(
  events: readonly SafetyEvent[],
  now: Date,
): SuspicionLevel {
  const score = suspicionScore(events, now);
  return LEVEL_THRESHOLDS.find(([, min]) => score >= min)?.[0] ?? 'NONE';
}

/** Conta em grau ALTO não inicia nem continua conversas diretas até o grau cair. */
export function canSendDirectMessages(level: SuspicionLevel): boolean {
  return level !== 'HIGH';
}

export function safetyEventFor(flag: SafetyFlag): SafetyEventKind {
  return flag === 'SEXUAL_CONTENT' ? 'SEXUAL_BLOCKED' : 'CONTACT_EXCHANGE';
}
