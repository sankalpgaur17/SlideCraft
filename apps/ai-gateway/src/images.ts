import type { FetchLike } from '@slidecraft/ai-providers';
import { type Env, intVar } from './config.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Add images: free stock photos from Pexels, fetched by the gateway so the website never talks to
 * a third party. Only `api.pexels.com` (search) and `images.pexels.com` (photos) are ever
 * fetched, redirects are refused, types and sizes are checked: no open proxy. Change the limits
 * here; the global hourly fuse is the `PEXELS_HOURLY_CAP` var.
 */
export const IMAGES = {
  /** Candidates per search. */
  perSearch: 4,
  /** Searches and photo downloads per pass (or per IP in dev mode) and hour. */
  searchesPerHour: 60,
  photosPerHour: 120,
  /** All Pexels API calls (cache misses) per hour; Pexels allows 200 an hour on a free key. */
  defaultHourlyCap: 180,
  /** Search results are kept this long (per isolate), at most `cacheEntries` of them. */
  cacheTtlMs: 15 * MINUTE,
  cacheEntries: 40,
  /** Largest photo, thumbnail and API answer the gateway reads. */
  maxPhotoBytes: 3 * 1024 * 1024,
  maxThumbBytes: 150 * 1024,
  maxApiBytes: 512 * 1024,
  /** Every upstream request gives up after this long. */
  timeoutMs: 10_000,
  /** Width of thumbnails and of the photo put on the slide. */
  thumbWidth: 320,
  photoWidth: 1600,
  /** Largest request body (a query or a photo address). */
  maxBodyBytes: 1024,
} as const;

export const IMAGE_ROUTES = ['/v1/images/search', '/v1/images/photo'] as const;
export type ImageRoute = (typeof IMAGE_ROUTES)[number];
export const isImageRoute = (p: string): p is ImageRoute =>
  (IMAGE_ROUTES as readonly string[]).includes(p);

const API = 'https://api.pexels.com/v1/search';
/** A photo's address as Pexels gives it (`src.original` without its query). */
const PHOTO_RE =
  /^https:\/\/images\.pexels\.com\/photos\/(\d{1,12})\/([A-Za-z0-9._-]{1,120})\.(jpe?g|png|webp)$/;
const ORIENTATIONS = ['landscape', 'portrait', 'square'] as const;
type Orientation = (typeof ORIENTATIONS)[number];
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
type PhotoType = (typeof PHOTO_TYPES)[number];

/** Words a search never carries (stock photo search for business slides). */
const BLOCKED = new Set(
  'nude naked nudity porn porno sex sexy erotic xxx gore corpse blood bloody murder suicide kill killing beheading torture weapon gun guns'.split(
    ' ',
  ),
);

/** Whether this gateway can search photos: a Pexels key is set. */
export const imagesReady = (env: Env): boolean => !!env.PEXELS_API_KEY?.trim();
export const pexelsHourlyCap = (env: Env): number =>
  intVar(env.PEXELS_HOURLY_CAP, IMAGES.defaultHourlyCap);

type Parsed<T> = { ok: true; value: T } | { ok: false; details: string[] };

/** `{ query, orientation? }`: 2 to 80 characters of letters, spaces and hyphens. */
export function parseSearch(body: unknown): Parsed<{ query: string; orientation?: Orientation }> {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return { ok: false, details: ['body: must be an object'] };
  const { query, orientation, ...rest } = body as Record<string, unknown>;
  const details: string[] = Object.keys(rest).map((k) => `${k}: not allowed`);
  let q = '';
  if (typeof query !== 'string') details.push('query: must be a string');
  else {
    q = query.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
    if (q.length < 2 || q.length > 80) details.push('query: 2 to 80 characters');
    else if (!/^[\p{L}\p{M}]+(?:[ -][\p{L}\p{M}]+)*$/u.test(q))
      details.push('query: letters, spaces and hyphens only');
    else if (q.split(/[ -]/).some((w) => BLOCKED.has(w))) details.push('query: not allowed');
  }
  if (orientation !== undefined && !(ORIENTATIONS as readonly unknown[]).includes(orientation))
    details.push('orientation: landscape, portrait or square');
  if (details.length) return { ok: false, details };
  return {
    ok: true,
    value: { query: q, ...(orientation ? { orientation: orientation as Orientation } : {}) },
  };
}

/** `{ src }`: a Pexels photo address as a search returned it. */
export function parsePhoto(body: unknown): Parsed<{ src: string }> {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return { ok: false, details: ['body: must be an object'] };
  const { src, ...rest } = body as Record<string, unknown>;
  const details: string[] = Object.keys(rest).map((k) => `${k}: not allowed`);
  if (typeof src !== 'string' || !PHOTO_RE.test(src))
    details.push('src: must be a Pexels photo address');
  if (details.length) return { ok: false, details };
  return { ok: true, value: { src: src as string } };
}

/** One search result, as the browser gets it. */
export interface PhotoCandidate {
  id: string;
  width: number;
  height: number;
  photographer: string;
  alt: string;
  /** A small JPEG/PNG/WebP preview as a `data:` URL (the site allows no image hosts). */
  thumb: string;
  /** The photo's address, for `/v1/images/photo`. */
  src: string;
}

/** Upstream trouble, answered 503 IMAGES_UNAVAILABLE (with `retryAfterS` when Pexels is busy). */
export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly retryAfterS?: number,
  ) {
    super(message);
    this.name = 'UpstreamError';
  }
}

/** The response body up to `max` bytes, else null (stops reading there). */
async function readBytes(res: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel();
    return null;
  }
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return all;
}

/** The type the bytes really are (magic numbers), or null. */
export function sniffImage(b: Uint8Array): PhotoType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v))
    return 'image/png';
  if (
    b.length >= 12 &&
    String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' &&
    String.fromCharCode(...b.subarray(8, 12)) === 'WEBP'
  )
    return 'image/webp';
  return null;
}

/** Fetches one upstream address (Pexels hosts only, no redirects, a timeout). */
async function get(
  fetch: FetchLike,
  url: string,
  headers: Record<string, string> = {},
): Promise<Response> {
  const host = new URL(url).hostname;
  if (host !== 'api.pexels.com' && host !== 'images.pexels.com')
    throw new UpstreamError('host not allowed');
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(IMAGES.timeoutMs),
    });
  } catch {
    throw new UpstreamError('fetch failed');
  }
  if (res.status === 429) {
    await res.body?.cancel();
    throw new UpstreamError('busy', intVar(res.headers.get('retry-after') ?? undefined, 60));
  }
  if (res.status !== 200) {
    await res.body?.cancel();
    throw new UpstreamError(`status ${res.status}`);
  }
  return res;
}

/** An image from `images.pexels.com`, checked: a declared and real JPEG/PNG/WebP within `max`. */
export async function fetchImage(
  fetch: FetchLike,
  url: string,
  max: number,
): Promise<{ bytes: Uint8Array; type: PhotoType }> {
  if (new URL(url).hostname !== 'images.pexels.com') throw new UpstreamError('host not allowed');
  const res = await get(fetch, url);
  const declared = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (!(PHOTO_TYPES as readonly string[]).includes(declared)) {
    await res.body?.cancel();
    throw new UpstreamError('not an image');
  }
  const bytes = await readBytes(res, max);
  if (!bytes) throw new UpstreamError('too large');
  const type = sniffImage(bytes);
  if (type !== declared) throw new UpstreamError('not an image');
  return { bytes, type };
}

const base64 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

const text = (v: unknown, max: number): string =>
  typeof v === 'string'
    ? v
        .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/** The canonical address of a Pexels `src.original`, or null when it is not one. */
export function canonicalSrc(original: unknown): string | null {
  if (typeof original !== 'string') return null;
  const bare = original.split('?')[0]!;
  return PHOTO_RE.test(bare) ? bare : null;
}

/** The address the photo is downloaded from: a JPEG `photoWidth` wide, compressed by Pexels. */
export const photoUrl = (src: string): string =>
  `${src}?auto=compress&cs=tinysrgb&fm=jpg&w=${IMAGES.photoWidth}`;
const thumbUrl = (src: string): string => `${src}?auto=compress&cs=tinysrgb&w=${IMAGES.thumbWidth}`;

/** Search results by query and orientation (per isolate, short lived, oldest dropped first). */
export class SearchCache {
  private readonly entries = new Map<string, { value: PhotoCandidate[]; expiresAt: number }>();

  constructor(private readonly now: () => number) {}

  get(key: string): PhotoCandidate[] | null {
    const e = this.entries.get(key);
    if (!e) return null;
    if (e.expiresAt <= this.now()) {
      this.entries.delete(key);
      return null;
    }
    return e.value;
  }

  put(key: string, value: PhotoCandidate[]): void {
    this.entries.delete(key);
    while (this.entries.size >= IMAGES.cacheEntries)
      this.entries.delete(this.entries.keys().next().value as string);
    this.entries.set(key, { value, expiresAt: this.now() + IMAGES.cacheTtlMs });
  }

  get size(): number {
    return this.entries.size;
  }
}

/**
 * One Pexels search (the API key goes to `api.pexels.com` only), then a thumbnail of each photo.
 * Results with an unexpected address or size are dropped; a thumbnail that fails drops its photo.
 */
export async function searchPexels(
  fetch: FetchLike,
  key: string,
  q: { query: string; orientation?: Orientation },
): Promise<PhotoCandidate[]> {
  const params = new URLSearchParams({
    query: q.query,
    per_page: String(IMAGES.perSearch),
    ...(q.orientation ? { orientation: q.orientation } : {}),
  });
  const res = await get(fetch, `${API}?${params}`, { authorization: key });
  const raw = await readBytes(res, IMAGES.maxApiBytes);
  if (!raw) throw new UpstreamError('too large');
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new UpstreamError('bad answer');
  }
  const photos = (json as { photos?: unknown })?.photos;
  if (!Array.isArray(photos)) throw new UpstreamError('bad answer');
  const found: Omit<PhotoCandidate, 'thumb'>[] = [];
  for (const p of photos.slice(0, IMAGES.perSearch) as Record<string, unknown>[]) {
    if (!p || typeof p !== 'object') continue;
    const src = canonicalSrc((p.src as Record<string, unknown> | undefined)?.original);
    const { width, height } = p;
    if (
      !src ||
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      (width as number) < 1 ||
      (height as number) < 1 ||
      (width as number) > 100_000 ||
      (height as number) > 100_000
    )
      continue;
    found.push({
      id: String(PHOTO_RE.exec(src)![1]),
      width: width as number,
      height: height as number,
      photographer: text(p.photographer, 80),
      alt: text(p.alt, 200),
      src,
    });
  }
  const withThumbs = await Promise.all(
    found.map(async (c) => {
      try {
        const t = await fetchImage(fetch, thumbUrl(c.src), IMAGES.maxThumbBytes);
        return { ...c, thumb: `data:${t.type};base64,${base64(t.bytes)}` };
      } catch {
        return null;
      }
    }),
  );
  return withThumbs.filter((c): c is PhotoCandidate => c !== null);
}
