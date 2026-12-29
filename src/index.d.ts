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
export function siftNews(rows: readonly unknown[], options?: NewsFilters & { now?: Date }): Digest;
export function toMarkdown(digest: Digest): string;
