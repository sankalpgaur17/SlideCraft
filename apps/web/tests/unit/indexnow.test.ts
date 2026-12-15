import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { buildPayload, findKey, sitemapUrls } from '../../scripts/indexnow.mjs';

describe('IndexNow', () => {
  it('finds the one public key file and checks its content equals its name', () => {
    const key = findKey(join(__dirname, '../../public'));
    expect(key).toMatch(/^[a-f0-9]{32}$/);
  });

  it('reads the page URLs of the sitemap, only this host, no duplicates', () => {
    const xml = `<urlset>
      <url><loc>https://slidedeck.in</loc></url>
      <url><loc>https://slidedeck.in/tools</loc></url>
      <url><loc>https://slidedeck.in/tools</loc></url>
      <url><loc>https://other.example/x</loc></url>
      <url><loc>not a url</loc></url>
    </urlset>`;
    expect(sitemapUrls(xml)).toEqual(['https://slidedeck.in', 'https://slidedeck.in/tools']);
  });

  it('builds the IndexNow payload with the public key location', () => {
    const p = buildPayload('a'.repeat(32), ['https://slidedeck.in/tools']);
    expect(p).toEqual({
      host: 'slidedeck.in',
      key: 'a'.repeat(32),
      keyLocation: `https://slidedeck.in/${'a'.repeat(32)}.txt`,
      urlList: ['https://slidedeck.in/tools'],
    });
  });
});
