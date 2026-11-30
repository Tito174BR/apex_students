export interface DiscoverySource {
  url: string;
}

export function validateDiscoveryUrl(value: unknown): DiscoverySource {
  if (typeof value !== 'string' || value.length > 2_048) {
    throw new Error('a valid source URL is required');
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('a valid source URL is required');
  }
  if (url.protocol !== 'https:') {
    throw new Error('source URL must use https');
  }
  if (url.username || url.password || (url.port && url.port !== '443')) {
    throw new Error('source URL contains forbidden credentials or port');
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (isForbiddenHostname(hostname)) {
    throw new Error('source URL host is not public');
  }
  url.hash = '';
  return { url: url.toString() };
}

function isForbiddenHostname(hostname: string): boolean {
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    return true;
  }
  if (/^(?:10|127)\./.test(hostname)) return true;
  if (hostname.startsWith('169.254.')) return true;
  if (hostname.startsWith('192.168.')) return true;
  const match = /^172\.(\d{1,3})\./.exec(hostname);
  if (match && Number(match[1]) >= 16 && Number(match[1]) <= 31) return true;
  if (
    hostname === '::1' ||
    (hostname.includes(':') &&
      (hostname.startsWith('fc') || hostname.startsWith('fd')))
  ) {
    return true;
  }
  return false;
}
