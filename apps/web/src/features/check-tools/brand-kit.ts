import { parseBrandKit } from '@slidecraft/tools';
import type { BrandKit } from '@slidecraft/tools';

/** Where the brand kit is kept: this browser only (localStorage), never sent anywhere. */
export const BRAND_KIT_KEY = 'slidedeck.brandKit';

/** The saved brand kit, or null when there is none (or storage is blocked). */
export function loadBrandKit(
  storage: Pick<Storage, 'getItem'> | null = safeStorage(),
): BrandKit | null {
  try {
    const raw = storage?.getItem(BRAND_KIT_KEY);
    return raw ? parseBrandKit(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** Saves the kit; false when the browser does not allow it. */
export function saveBrandKit(
  kit: BrandKit,
  storage: Pick<Storage, 'setItem'> | null = safeStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(BRAND_KIT_KEY, JSON.stringify(kit));
    return true;
  } catch {
    return false;
  }
}

export function forgetBrandKit(storage: Pick<Storage, 'removeItem'> | null = safeStorage()): void {
  try {
    storage?.removeItem(BRAND_KIT_KEY);
  } catch {
    // nothing to forget
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The form's text fields. */
export interface KitForm {
  fonts: string;
  colours: string;
  slideSize: 'any' | '16:9' | '4:3';
  title: string;
  body: string;
  logo: { hash: string; name: string } | null;
}

export const EMPTY_FORM: KitForm = {
  fonts: '',
  colours: '',
  slideSize: 'any',
  title: '',
  body: '',
  logo: null,
};

const SIZES = { '16:9': { cx: 12192000, cy: 6858000 }, '4:3': { cx: 9144000, cy: 6858000 } };

const num = (s: string): number | undefined => {
  const n = Number(s.trim());
  return s.trim() !== '' && Number.isFinite(n) && n >= 1 && n <= 400 ? n : undefined;
};

/** Form → kit (fonts and colours split on commas or new lines). */
export function kitFromForm(f: KitForm): BrandKit {
  const split = (s: string) =>
    s
      .split(/[,\n;]/)
      .map((x) => x.trim())
      .filter(Boolean);
  const title = num(f.title);
  const body = num(f.body);
  return parseBrandKit({
    fonts: split(f.fonts),
    colours: split(f.colours),
    ...(f.slideSize !== 'any' ? { slideSize: SIZES[f.slideSize] } : {}),
    ...(title !== undefined || body !== undefined ? { sizes: { title, body } } : {}),
    ...(f.logo ? { logo: f.logo } : {}),
  });
}

/** Kit → form. */
export function formFromKit(k: BrandKit): KitForm {
  const r = k.slideSize ? k.slideSize.cx / k.slideSize.cy : 0;
  return {
    fonts: k.fonts.join(', '),
    colours: k.colours.map((c) => `#${c}`).join(', '),
    slideSize: Math.abs(r - 16 / 9) < 0.02 ? '16:9' : Math.abs(r - 4 / 3) < 0.02 ? '4:3' : 'any',
    title: k.sizes?.title !== undefined ? String(k.sizes.title) : '',
    body: k.sizes?.body !== undefined ? String(k.sizes.body) : '',
    logo: k.logo ?? null,
  };
}

/** The kit sets at least one rule. */
export const kitHasRules = (k: BrandKit): boolean =>
  k.fonts.length > 0 ||
  k.colours.length > 0 ||
  !!k.logo ||
  !!k.slideSize ||
  k.sizes?.title !== undefined ||
  k.sizes?.body !== undefined;
