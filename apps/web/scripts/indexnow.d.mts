export const HOST: string;
export const ENDPOINT: string;
export function findKey(publicDir: string): string;
export function sitemapUrls(xml: string, host?: string): string[];
export function buildPayload(
  key: string,
  urls: string[],
  host?: string,
): { host: string; key: string; keyLocation: string; urlList: string[] };
