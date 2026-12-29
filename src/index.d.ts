export interface NewsFilters {
  /** Rolling publication window, in hours. Default 24. */
  hours?: number;
  /** Maximum number of results requested before deduplication. Default 10. */
  limit?: number;
  /** Hostnames and their subdomains, for example ["example.org"]. */
  domains?: string[];
}
export interface SearchOptions extends NewsFilters {
  language?: 'th' | 'en';
  apiKey?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}
export interface Article {
  /** Search services that returned this URL when using collectNews. */
  via?: NewsSource[];
  title: string;
  url: string;
  source: string;
  published: string;
  excerpt: string;
}
export interface Story extends Article {
  id: number;
  alsoReportedBy: Article[];
}
export interface Digest {
  since: string;
  until: string;
  received: number;
  stories: Story[];
}
export class NewsSearchError extends Error {
  constructor(message: string, status?: number);
  status?: number;
}
export function searchNews(topic: string, options?: SearchOptions): Promise<Digest>;
export type NewsSource = 'rss' | 'exa' | 'serper' | 'tavily';
export interface CollectOptions extends SearchOptions {
  sources?: NewsSource[];
  keys?: Partial<Record<Exclude<NewsSource, 'rss'>, string>>;
}
export interface CollectedDigest extends Digest {
  sources: Array<{
    source: NewsSource;
    status: 'ok' | 'partial' | 'failed';
    received: number;
    failedFeeds?: number;
    httpStatus?: number;
  }>;
}
export function collectNews(topic: string, options?: CollectOptions): Promise<CollectedDigest>;
export function siftNews(rows: readonly unknown[], options?: NewsFilters & { now?: Date }): Digest;
export function toMarkdown(digest: Digest): string;
