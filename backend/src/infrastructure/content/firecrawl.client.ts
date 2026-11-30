import type {
  ExtractedWebContent,
  WebContentExtractor,
} from '../../core/ports/web-content-extractor.js';
import type { FirecrawlConfig } from '../../platform/config/firecrawl-config.js';

type JsonRecord = Record<string, unknown>;

export class FirecrawlClient implements WebContentExtractor {
  constructor(
    private readonly config: FirecrawlConfig,
    private readonly request: typeof fetch = fetch,
  ) {}

  async extract(url: string): Promise<ExtractedWebContent> {
    const response = await this.request(`${this.config.baseUrl}/v2/scrape`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url,
        formats: ['markdown'],
        onlyMainContent: true,
      }),
      signal: AbortSignal.timeout(this.config.timeoutMs),
    });
    const payload: unknown = await response.json().catch(() => ({}));
    const root = isRecord(payload) ? payload : {};
    const data = isRecord(root.data) ? root.data : {};
    if (!response.ok || root.success !== true) {
      throw new Error(`Firecrawl extraction failed (${response.status})`);
    }
    const metadata = isRecord(data.metadata) ? data.metadata : {};
    const statusCode = Number(metadata.statusCode ?? 200);
    if (
      !Number.isInteger(statusCode) ||
      (statusCode !== 304 && (statusCode < 200 || statusCode >= 300))
    ) {
      throw new Error(`source page returned status ${statusCode}`);
    }
    if (typeof data.markdown !== 'string' || data.markdown.trim().length < 20) {
      throw new Error('Firecrawl returned no usable content');
    }
    const markdown = data.markdown.trim();
    if (markdown.length > this.config.maxCharacters) {
      throw new Error('extracted content is too large');
    }
    return {
      url,
      title:
        typeof metadata.title === 'string' && metadata.title.trim()
          ? metadata.title.trim().slice(0, 180)
          : new URL(url).hostname,
      markdown,
      contentType:
        typeof metadata.contentType === 'string' && metadata.contentType
          ? metadata.contentType
          : 'text/markdown',
    };
  }
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
