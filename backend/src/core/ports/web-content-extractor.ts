export interface ExtractedWebContent {
  url: string;
  title: string;
  markdown: string;
  contentType: string;
}

export interface WebContentExtractor {
  extract(url: string): Promise<ExtractedWebContent>;
}

export const WEB_CONTENT_EXTRACTOR = Symbol('WEB_CONTENT_EXTRACTOR');
