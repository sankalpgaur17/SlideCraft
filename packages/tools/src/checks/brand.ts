import { imageUsage, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck, Fill, PptxPackage, ResolvedColour, Shape, Slide } from '@slidecraft/pptx-core';
import { deltaE00, hexToLab } from '../colour/delta-e.js';
import { ToolError, ToolErrorCode } from '../errors.js';
import { flatShapes, shapeLabel, shapeParagraphs } from '../fixers/common.js';
import { NEUTRAL_CHROMA } from '../fixers/colours.js';
import { aspectOf } from '../fixers/slide-size.js';
import { judgeItems } from '../ai/judge.js';
import { aiReportOf } from '../ai/judged.js';
import type { AiOptions, AiReport, MaybeProvider, NoProvider, WithProvider } from '../ai/judged.js';

/** A brand as rules: what fonts, colours, logo, slide size and type sizes it allows. */
export interface BrandKit {
  /** Font families allowed (empty: fonts are not checked). */
  fonts: string[];
  /** Colours allowed, `RRGGBB` (empty: colours are not checked). */
  colours: string[];
  /** The logo picture (by content hash, see `imageHash`) every slide should show. */
  logo?: { hash: string; name: string };
  /** Slide size (EMU). */
  slideSize?: { cx: number; cy: number };
  /** Point sizes of slide titles and of body text (level 1). */
  sizes?: { title?: number; body?: number };
  /** Count black, white and greys as brand colours (default true). */
  allowNeutrals?: boolean;
}

export type BrandRule =
  | 'slide-size'
  | 'theme-font'
  | 'theme-colour'
  | 'font'
  | 'title-size'
  | 'body-size'
  | 'colour'
  | 'logo';

export const BRAND_RULES: Readonly<Record<BrandRule, { title: string; fixTool?: string }>> = {
  'slide-size': { title: 'Slide size', fixTool: '4-3-to-16-9' },
  'theme-font': { title: 'Theme fonts', fixTool: 'fix-fonts' },
  'theme-colour': { title: 'Theme colours', fixTool: 'colours-and-theme' },
  font: { title: 'Fonts', fixTool: 'fix-fonts' },
  'title-size': { title: 'Title sizes', fixTool: 'font-sizes' },
  'body-size': { title: 'Body text sizes', fixTool: 'font-sizes' },
  colour: { title: 'Colours', fixTool: 'colours-and-theme' },
  logo: { title: 'Logo' },
};

export interface BrandDeviation {
  rule: BrandRule;
  /** 1-based slide; 0 for the whole deck. */
  slide: number;
  /** Shape id, or `deck` / `slide:N`. */
  id: string;
  /** What the user recognises (shape name, font, colour). */
  text: string;
  detail: string;
  fixTool?: string;
  /** The AI's view (with a provider; report only): `keep` = looks deliberate, `apply` = an error. */
  ai?: { decision: 'apply' | 'keep'; reason: string };
}

export interface BrandResult {
  deviations: BrandDeviation[];
  slides: number;
  /** Slides without a deviation of their own. */
  slidesOnBrand: number;
  /** What the AI layer did; only present when a provider was given. */
  ai?: AiReport;
}

export interface BrandOptions extends AiOptions {
  /** ΔE00 within which a colour counts as a brand colour; default 3. */
  colourTolerance?: number;
}

export const DEFAULT_BRAND_TOLERANCE = 3;
const SIZE_TOLERANCE = 0.5;
const MIN_EMU = 914400;
const MAX_EMU = 51206400;

/** Content hash of an image file (FNV-1a, 32 bit, with the length): `<len hex>-<hash hex>`. */
export function imageHash(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${bytes.length.toString(16)}-${h.toString(16).padStart(8, '0')}`;
}

const THEME_SLOTS = [
  'dk1',
  'lt1',
  'dk2',
  'lt2',
  'accent1',
  'accent2',
  'accent3',
  'accent4',
  'accent5',
  'accent6',
] as const;
/** Theme slots checked against the brand (dk1/lt1 are text and background, usually neutral). */
const CHECKED_SLOTS = THEME_SLOTS;

const isTitle = (s: Shape): boolean =>
  s.placeholder?.type === 'title' || s.placeholder?.type === 'ctrTitle';
const isBody = (s: Shape): boolean =>
  s.placeholder?.type === 'body' || s.placeholder?.type === 'obj';
const chroma = (hex: string): number => {
  const [, a, b] = hexToLab(hex);
  return Math.hypot(a, b);
};
const mostCommon = <T>(counts: Map<T, number>): T | undefined =>
  [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
const bump = <T>(m: Map<T, number>, k: T, n = 1): void => {
  m.set(k, (m.get(k) ?? 0) + n);
};
const inchText = (emu: number): string => `${Math.round((emu / 914400) * 100) / 100}`;
const sizeText = (s: { cx: number; cy: number }): string => {
  const a = aspectOf(s);
  return `${a === 'other' ? 'custom' : a} (${inchText(s.cx)} × ${inchText(s.cy)} in)`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Explicit (non-theme) colour of a fill, or null. */
const solidOf = (f: Fill | undefined): ResolvedColour | null =>
  f?.type === 'solid' && f.colour.alpha > 0 ? f.colour : null;

/** Image hashes each slide shows (on the slide, its layout or its master, unless hidden). */
function slideImages(pkg: PptxPackage, deck: Deck): Map<number, Set<string>> {
  const byPart = new Map<string, Set<string>>();
  for (const [image, uses] of imageUsage(pkg)) {
    if (!pkg.hasPart(image)) continue;
    const hash = imageHash(pkg.getBytes(image));
    for (const u of uses) {
      const set = byPart.get(u.part.toLowerCase()) ?? new Set<string>();
      set.add(hash);
      byPart.set(u.part.toLowerCase(), set);
    }
  }
  const out = new Map<number, Set<string>>();
  for (const s of deck.slides) {
    const set = new Set<string>();
    // a slide (or layout) that hides master shapes does not show the logo they carry
    const parts = [s.partName];
    if (s.layoutPart && deck.showsMasterShapes(s.partName)) {
      parts.push(s.layoutPart);
      if (s.masterPart && deck.showsMasterShapes(s.layoutPart)) parts.push(s.masterPart);
    }
    for (const part of parts) for (const h of byPart.get(part.toLowerCase()) ?? []) set.add(h);
    out.set(s.index, set);
  }
  return out;
}

function textRuns(deck: Deck, s: Shape) {
  return shapeParagraphs(s).flatMap(({ para }) =>
    para.runs
      .filter((r) => r.kind !== 'break' && r.text.trim() !== '')
      .map((r) => ({ level: para.level, rr: deck.resolveRun(r.id) })),
  );
}

/**
 * A brand kit read from a reference deck: its theme fonts and the fonts its text uses, its
 * theme colours and the colours used on slides, the picture most slides show (the logo, when
 * on at least half of them, at least two), its slide size and its most common title and body
 * sizes.
 */
export function brandKitFromDeck(bytes: Uint8Array): BrandKit {
  const pkg = openPackage(bytes);
  const deck = loadDeck(pkg);
  const fonts = new Map<string, string>();
  const addFont = (f: string | undefined) => {
    if (f && !f.startsWith('+')) fonts.set(f.toLowerCase(), fonts.get(f.toLowerCase()) ?? f);
  };
  const colours = new Set<string>();
  for (const master of deck.masterParts) {
    const tf = deck.themeFonts(master);
    if (tf) {
      addFont(tf.major.latin);
      addFont(tf.minor.latin);
    }
    const tc = deck.themeColours({ master });
    for (const slot of THEME_SLOTS) {
      const c = tc?.get(slot);
      if (c) colours.add(c.toUpperCase());
    }
  }
  const titleSizes = new Map<number, number>();
  const bodySizes = new Map<number, number>();
  for (const slide of deck.slides)
    for (const s of flatShapes(slide.shapes)) {
      const r = deck.resolveShape(s.id);
      for (const f of [solidOf(r.fill.value), solidOf(r.outline.value?.fill)])
        if (f) colours.add(f.rgb);
      for (const { level, rr } of textRuns(deck, s)) {
        addFont(rr.effectiveFont.value);
        const c = rr.colour.value;
        if (c && c.ref.kind !== 'scheme') colours.add(c.rgb);
        const size = rr.size.value;
        if (size === undefined) continue;
        if (isTitle(s)) bump(titleSizes, size);
        else if (isBody(s) && level === 0) bump(bodySizes, size);
      }
    }
  const kit: BrandKit = {
    fonts: [...fonts.values()].sort((a, b) => a.localeCompare(b)),
    colours: [...colours].sort(),
    slideSize: { ...deck.slideSize },
  };
  // logo
  const shown = new Map<string, number>();
  for (const set of slideImages(pkg, deck).values()) for (const h of set) bump(shown, h);
  const n = deck.slides.length;
  const best = [...shown].sort((a, b) => b[1] - a[1])[0];
  if (best && best[1] >= Math.max(2, Math.ceil(n / 2))) {
    const part = [...imageUsage(pkg).keys()].find(
      (p) => pkg.hasPart(p) && imageHash(pkg.getBytes(p)) === best[0],
    )!;
    kit.logo = { hash: best[0], name: part.split('/').pop()! };
  }
  const title = mostCommon(titleSizes);
  const body = mostCommon(bodySizes);
  if (title !== undefined || body !== undefined)
    kit.sizes = {
      ...(title !== undefined ? { title } : {}),
      ...(body !== undefined ? { body } : {}),
    };
  return kit;
}

const bad = (message: string, detail?: Record<string, unknown>): never => {
  throw new ToolError(ToolErrorCode.INVALID_OPTION, message, detail);
};

/** Checks and normalises a brand kit (e.g. one read back from browser storage). */
export function parseBrandKit(v: unknown): BrandKit {
  if (typeof v !== 'object' || v === null) return bad('A brand kit must be an object');
  const o = v as Record<string, unknown>;
  const list = (name: string): string[] => {
    const x = o[name] ?? [];
    if (!Array.isArray(x) || x.some((s) => typeof s !== 'string'))
      return bad(`${name} must be a list of strings`);
    return x as string[];
  };
  const fonts = new Map<string, string>();
  for (const f of list('fonts')) {
    const t = f.trim();
    if (t && !fonts.has(t.toLowerCase())) fonts.set(t.toLowerCase(), t);
  }
  const colours = new Set<string>();
  for (const c of list('colours')) {
    const hex = c.trim().replace(/^#/, '').toUpperCase();
    if (/^[0-9A-F]{6}$/.test(hex)) colours.add(hex);
  }
  const kit: BrandKit = { fonts: [...fonts.values()], colours: [...colours] };
  if (o.slideSize !== undefined && o.slideSize !== null) {
    const s = o.slideSize as Record<string, unknown>;
    const ok = (n: unknown) =>
      typeof n === 'number' && Number.isInteger(n) && n >= MIN_EMU && n <= MAX_EMU;
    if (typeof s !== 'object' || !ok(s.cx) || !ok(s.cy))
      bad('slideSize must have cx and cy from 914400 to 51206400 EMU');
    kit.slideSize = { cx: s.cx as number, cy: s.cy as number };
  }
  if (o.sizes !== undefined && o.sizes !== null) {
    const s = o.sizes as Record<string, unknown>;
    const sizes: NonNullable<BrandKit['sizes']> = {};
    for (const k of ['title', 'body'] as const) {
      const n = s[k];
      if (n === undefined || n === null) continue;
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 1 || n > 400)
        bad(`sizes.${k} must be a number of points from 1 to 400`, { [k]: n });
      sizes[k] = n as number;
    }
    if (sizes.title !== undefined || sizes.body !== undefined) kit.sizes = sizes;
  }
  if (o.logo !== undefined && o.logo !== null) {
    const l = o.logo as Record<string, unknown>;
    if (typeof l.hash !== 'string' || l.hash === '') bad('logo must have a hash');
    kit.logo = { hash: l.hash as string, name: typeof l.name === 'string' ? l.name : 'logo' };
  }
  if (typeof o.allowNeutrals === 'boolean') kit.allowNeutrals = o.allowNeutrals;
  return kit;
}

class BrandChecker {
  readonly out: BrandDeviation[] = [];
  private readonly labs: Array<ReturnType<typeof hexToLab>>;
  private readonly fonts: Set<string>;

  constructor(
    private readonly deck: Deck,
    private readonly kit: BrandKit,
    private readonly tolerance: number,
  ) {
    this.labs = kit.colours.map(hexToLab);
    this.fonts = new Set(kit.fonts.map((f) => f.toLowerCase()));
  }

  add(rule: BrandRule, slide: number, id: string, text: string, detail: string): void {
    const fixTool = BRAND_RULES[rule].fixTool;
    this.out.push({ rule, slide, id, text, detail, ...(fixTool ? { fixTool } : {}) });
  }

  onBrand(rgb: string): boolean {
    if (this.kit.allowNeutrals !== false && chroma(rgb) < NEUTRAL_CHROMA) return true;
    const lab = hexToLab(rgb);
    return this.labs.some((b) => deltaE00(lab, b) <= this.tolerance);
  }

  deckWide(): void {
    const { deck, kit } = this;
    if (kit.slideSize) {
      const a = deck.slideSize;
      const b = kit.slideSize;
      if (Math.abs(a.cx / a.cy / (b.cx / b.cy) - 1) > 0.01) {
        const pair = new Set([aspectOf(a), aspectOf(b)]);
        this.add(
          'slide-size',
          0,
          'deck',
          '',
          `Slides are ${sizeText(a)}; the brand uses ${sizeText(b)}`,
        );
        if (!(pair.has('16:9') && pair.has('4:3'))) delete this.out[this.out.length - 1]!.fixTool;
      }
    }
    const seenFont = new Set<string>();
    const seenColour = new Set<string>();
    for (const master of deck.masterParts) {
      const tf = deck.themeFonts(master);
      if (tf && this.fonts.size)
        for (const [what, face] of [
          ['heading', tf.major.latin],
          ['body', tf.minor.latin],
        ] as const)
          if (face && !this.fonts.has(face.toLowerCase()) && !seenFont.has(face)) {
            seenFont.add(face);
            this.add(
              'theme-font',
              0,
              'deck',
              face,
              `Theme ${what} font ${face} is not a brand font`,
            );
          }
      const tc = deck.themeColours({ master });
      if (tc && this.labs.length)
        for (const slot of CHECKED_SLOTS) {
          const c = tc.get(slot)?.toUpperCase();
          if (c && !this.onBrand(c) && !seenColour.has(`${slot}${c}`)) {
            seenColour.add(`${slot}${c}`);
            this.add(
              'theme-colour',
              0,
              'deck',
              `#${c}`,
              `Theme colour ${slot} #${c} is not a brand colour`,
            );
          }
        }
    }
  }

  slide(slide: Slide, images: Set<string> | undefined): number {
    const { deck, kit } = this;
    const before = this.out.length;
    const fonts = new Map<string, { n: number; id: string }>();
    const colours = new Map<string, { n: number; id: string; where: string }>();
    const titleOff = new Map<number, number>();
    const bodyOff = new Map<number, number>();
    let titleId = '';
    let bodyId = '';
    const colour = (rgb: string, id: string, where: string) => {
      if (!this.labs.length || this.onBrand(rgb)) return;
      const key = `${rgb}|${where}`;
      const hit = colours.get(key);
      if (hit) hit.n++;
      else colours.set(key, { n: 1, id, where });
    };
    for (const s of flatShapes(slide.shapes)) {
      if (s.kind === 'picture') continue;
      const r = deck.resolveShape(s.id);
      const fill = solidOf(r.fill.value);
      if (fill && fill.ref.kind !== 'scheme') colour(fill.rgb, s.id, 'a shape fill');
      const line = solidOf(r.outline.value?.fill);
      if (line && line.ref.kind !== 'scheme') colour(line.rgb, s.id, 'an outline');
      for (const { level, rr } of textRuns(deck, s)) {
        const font = rr.effectiveFont.value;
        if (font && this.fonts.size && !this.fonts.has(font.toLowerCase())) {
          const hit = fonts.get(font);
          if (hit) hit.n++;
          else fonts.set(font, { n: 1, id: s.id });
        }
        const c = rr.colour.value;
        if (c && c.ref.kind !== 'scheme') colour(c.rgb, s.id, 'text');
        const size = rr.size.value;
        if (size === undefined) continue;
        if (isTitle(s) && kit.sizes?.title !== undefined) {
          if (Math.abs(size - kit.sizes.title) > SIZE_TOLERANCE) {
            bump(titleOff, size);
            titleId ||= s.id;
          }
        } else if (isBody(s) && level === 0 && kit.sizes?.body !== undefined) {
          if (Math.abs(size - kit.sizes.body) > SIZE_TOLERANCE) {
            bump(bodyOff, size);
            bodyId ||= s.id;
          }
        }
      }
    }
    for (const [font, { n, id }] of fonts)
      this.add('font', slide.index, id, font, `Text in ${font} (${plural(n, 'piece')})`);
    const t = mostCommon(titleOff);
    if (t !== undefined)
      this.add(
        'title-size',
        slide.index,
        titleId,
        shapeLabel(deck.getShape(titleId)),
        `Title text is ${t} pt; the brand uses ${kit.sizes!.title} pt`,
      );
    const b = mostCommon(bodyOff);
    if (b !== undefined)
      this.add(
        'body-size',
        slide.index,
        bodyId,
        shapeLabel(deck.getShape(bodyId)),
        `Body text is ${b} pt; the brand uses ${kit.sizes!.body} pt`,
      );
    for (const [key, { n, id, where }] of colours) {
      const rgb = key.split('|')[0]!;
      this.add(
        'colour',
        slide.index,
        id,
        `#${rgb}`,
        `Colour #${rgb} on ${where} (${plural(n, 'use')}) is not a brand colour`,
      );
    }
    if (kit.logo && images && !images.has(kit.logo.hash))
      this.add('logo', slide.index, `slide:${slide.index}`, '', 'The logo is not on this slide');
    return this.out.length - before;
  }
}

/**
 * Brand compliance: checks a deck against a brand kit (from `brandKitFromDeck` or a form) and
 * reports every deviation per slide, each with the tool that fixes it. Read-only.
 */
export function checkBrand(
  bytes: Uint8Array,
  kit: BrandKit,
  options: BrandOptions & WithProvider,
): Promise<BrandResult>;
export function checkBrand(
  bytes: Uint8Array,
  kit: BrandKit,
  options: BrandOptions & MaybeProvider,
): BrandResult | Promise<BrandResult>;
export function checkBrand(
  bytes: Uint8Array,
  kit: BrandKit,
  options?: BrandOptions & NoProvider,
): BrandResult;
export function checkBrand(
  bytes: Uint8Array,
  kit: BrandKit,
  options: BrandOptions = {},
): BrandResult | Promise<BrandResult> {
  if (!options.provider) return brandCore(bytes, kit, options);
  return judgeBrand(brandCore(bytes, kit, options), kit, options as BrandOptions & WithProvider);
}

/** Most deviations sent to the AI (the rest are listed without its view). */
const MAX_BRAND_JUDGED = 100;

/** Asks the AI, per deviation, whether it looks deliberate or like an error (report text only). */
async function judgeBrand(
  result: BrandResult,
  kit: BrandKit,
  options: BrandOptions & WithProvider,
): Promise<BrandResult> {
  const sent = result.deviations.slice(0, MAX_BRAND_JUDGED);
  const brand = `fonts: ${kit.fonts.join(', ') || 'any'}; colours: ${kit.colours.join(', ') || 'any'}`;
  const { decisions, info } = await judgeItems(
    options.provider,
    sent.map((d, i) => ({
      id: `d${i}`,
      kind: 'brandDeviation' as const,
      slide: d.slide,
      facts: { rule: d.rule, what: d.text, detail: d.detail, brand },
    })),
    {
      ...(options.sensitive !== undefined ? { sensitive: options.sensitive } : {}),
      ...(options.aiTimeoutMs !== undefined ? { timeoutMs: options.aiTimeoutMs } : {}),
    },
  );
  const ai = aiReportOf(info);
  if (result.deviations.length > sent.length)
    ai.notes.push(
      `${result.deviations.length - sent.length} deviations were listed without the AI's view`,
    );
  sent.forEach((d, i) => {
    const j = decisions.get(`d${i}`)!;
    ai.decisions.push({
      id: d.id,
      kind: 'brandDeviation',
      slide: d.slide,
      text: d.text,
      decision: j.decision,
      reason: j.reason,
      source: j.source,
      outcome: j.source === 'ai' && j.decision === 'keep' ? 'kept' : 'unsure',
    });
    if (j.source === 'ai') d.ai = { decision: j.decision, reason: j.reason };
  });
  return { ...result, ai };
}

function brandCore(bytes: Uint8Array, kit: BrandKit, options: BrandOptions): BrandResult {
  const k = parseBrandKit(kit);
  const tolerance = options.colourTolerance ?? DEFAULT_BRAND_TOLERANCE;
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 50)
    bad('colourTolerance must be a number from 0 to 50');
  const pkg = openPackage(bytes);
  const deck = loadDeck(pkg);
  const checker = new BrandChecker(deck, k, tolerance);
  checker.deckWide();
  const images = k.logo ? slideImages(pkg, deck) : null;
  const logoNowhere =
    !!k.logo && deck.slides.every((s) => !images!.get(s.index)!.has(k.logo!.hash));
  if (logoNowhere)
    checker.add(
      'logo',
      0,
      'deck',
      k.logo!.name,
      `The logo (${k.logo!.name}) is on none of the slides`,
    );
  let onBrand = 0;
  for (const slide of deck.slides)
    if (
      checker.slide(slide, logoNowhere ? undefined : (images?.get(slide.index) ?? undefined)) === 0
    )
      onBrand++;
  return { deviations: checker.out, slides: deck.slides.length, slidesOnBrand: onBrand };
}
