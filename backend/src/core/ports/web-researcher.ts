import type { WebResult } from '../content/personal-topic.js';
import type { AiMessage } from './ai-provider.js';

/** Busca na web por um assunto. Trocar de provedor é só trocar o adaptador (Firecrawl hoje). */
export interface WebResearcher {
  search(query: string): Promise<WebResult[]>;
}

export const WEB_RESEARCHER = Symbol('WEB_RESEARCHER');

/** IA com busca na web que lê as páginas e responde ao pedido, com as páginas que visitou. */
export interface WebBrowser {
  browse(input: {
    messages: readonly AiMessage[];
    maxOutputTokens: number;
    signal?: AbortSignal;
  }): Promise<{ text: string; sources: Array<{ url: string; title: string }> }>;
}

export const WEB_BROWSER = Symbol('WEB_BROWSER');
