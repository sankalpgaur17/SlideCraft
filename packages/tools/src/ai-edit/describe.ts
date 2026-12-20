import type { Deck, Paragraph, Shape } from '@slidecraft/pptx-core';
import { EMU_PER_PT, flatShapes } from '../fixers/common.js';
import { estimateFit } from '../fit/estimate.js';
import { fitSnapshot } from '../fit/report.js';
import { analyseStretchedImages } from '../fixers/stretched-images.js';
import type { FitSnapshot } from '../fit/report.js';

/** Kinds the model sees. */
export type FactKind =
  'text' | 'shape' | 'picture' | 'table' | 'group' | 'chart' | 'line' | 'other';

/** One paragraph as the model sees it (sizes in points; `i` is its index in the shape). */
export interface ParagraphFacts {
  i: number;
  lvl: number;
  text: string;
  size?: number;
  font?: string;
  bold?: true;
  align: string;
  bullet?: true;
  /** Its runs differ in size, font or bold (the values shown are the first run's). */
  mixed?: true;
}

/** One shape as the model sees it; `box` is [x, y, w, h] in points, rounded. */
export interface ShapeFacts {
  id: string;
  kind: FactKind;
  name: string;
  box: [number, number, number, number];
  /** Placeholder type (title, body, ...). */
  ph?: string;
  /** Short id of the group it sits in. */
  in?: string;
  /** Locked against moving or resizing: never move it. */
  locked?: true;
  /** Solid fill colour (#RRGGBB). */
  fill?: string;
  paras?: ParagraphFacts[];
  /** Paragraphs left out to keep the brief short. */
  moreParas?: number;
  /** The text needs this many points more height than its box has. */
  overflowPt?: number;
  /** No text and nothing drawn: may be deleted. */
  empty?: true;
  /** Picture drawn out of its proportions (0.2 = 20 %). */
  stretched?: number;
}

/** A shape drawn by the slide's layout or master: visible, but never edited. */
export interface BackgroundFacts {
  kind: FactKind;
  box: [number, number, number, number];
}

/** The compact brief of one slide sent to the model with its picture. */
export interface SlideStructure {
  slide: number;
  /** Slide width and height in points. */
  size: [number, number];
  rules: {
    /** Smallest body text size for this slide size (14 pt on a 13.33 in wide slide). */
    minBodyPt: number;
    /** The edge margin to keep (points). */
    marginPt: number;
  };
  shapes: ShapeFacts[];
  /** Short ids, top to bottom, left to right. */
  readingOrder: string[];
  /** Pairs of shapes whose text overlaps. */
  overlaps: Array<[string, string]>;
  /** Shapes whose text does not fit their box. */
  overflow: string[];
  /** Shapes reaching outside the slide. */
  offSlide: string[];
  /** Colours used on the slide (#RRGGBB), most used first. */
  colours: string[];
  /** Fonts setFont may use (the deck's own and the theme's). */
  fonts: string[];
  background?: BackgroundFacts[];
  /** Shapes left out to keep the brief short. */
  moreShapes?: number;
}

/** The brief plus the maps from short ids back to the deck's model ids (never sent). */
export interface SlideDescription {
  structure: SlideStructure;
  /** Short id → model shape id. */
  ids: Map<string, string>;
  /** Model shape id → short id. */
  shortOf: Map<string, string>;
  /** Short id → its paragraph ids, by index. */
  paragraphs: Map<string, string[]>;
  /** Short id → the shape's kind as the model sees it. */
  kinds: Map<string, FactKind>;
}

/** Most characters of brief JSON per slide (about 1500 tokens). */
export const MAX_STRUCTURE_CHARS = 6000;
/** Longest paragraph text in the brief before it is cut. */
export const MAX_PARAGRAPH_CHARS = 200;

const round = (n: number): number => Math.round(n);
const pt = (emu: number): number => emu / EMU_PER_PT;

/** Short, stable id of a model shape id: `s` + its key (`s1-4` → `s4`); survives deletions. */
export function shortIdOf(modelId: string): string {
  const key = /^s\d+-([^/]+)/.exec(modelId)?.[1] ?? modelId;
  return `s${key.replace(/[^A-Za-z0-9]/g, '_')}`;
}

const paraText = (p: Paragraph): string =>
  p.runs.map((r) => (r.kind === 'break' ? '\n' : r.text)).join('');

const hasText = (s: Shape): boolean => s.paragraphs.some((p) => paraText(p).trim() !== '');

function kindOf(s: Shape): FactKind {
  switch (s.kind) {
    case 'shape':
      return hasText(s) ? 'text' : 'shape';
    case 'picture':
      return 'picture';
    case 'table':
      return 'table';
    case 'group':
      return 'group';
    case 'chart':
      return 'chart';
    case 'connector':
      return 'line';
    default:
      return 'other';
  }
}

const cut = (t: string, max: number): string => {
  const s = t.replace(/[\t ]+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}...` : s;
};

/** A deck that shows only one slide to `fitSnapshot` (everything else is the real deck). */
export function slideView(deck: Deck, slide: number): Deck {
  return new Proxy(deck, {
    get(t, k) {
      if (k === 'slides') return [t.slides[slide - 1]];
      const v: unknown = Reflect.get(t, k, t);
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
    },
  });
}

/** The fit facts of one slide. */
export const slideFit = (deck: Deck, slide: number): FitSnapshot =>
  fitSnapshot(slideView(deck, slide));

function boxOf(deck: Deck, id: string): [number, number, number, number] | null {
  const b = deck.resolveShape(id).bounds.value;
  if (!b) return null;
  return [round(pt(b.x)), round(pt(b.y)), round(pt(b.cx)), round(pt(b.cy))];
}

function paragraphFacts(deck: Deck, p: Paragraph, i: number, max: number): ParagraphFacts {
  const rp = deck.resolveParagraph(p.id);
  const runs = p.runs.filter((r) => r.kind === 'text' && r.text.trim() !== '');
  const out: ParagraphFacts = {
    i,
    lvl: p.level,
    text: cut(paraText(p), max),
    align: rp.alignment.value ?? 'l',
  };
  if (rp.bullet.value && rp.bullet.value.type !== 'none') out.bullet = true;
  if (runs.length) {
    const rr = runs.map((r) => deck.resolveRun(r.id));
    const first = rr[0]!;
    const size = first.renderedSize ?? first.size.value;
    if (size !== undefined) out.size = Math.round(size * 10) / 10;
    if (first.effectiveFont.value) out.font = first.effectiveFont.value;
    if (first.bold.value) out.bold = true;
    const sig = (r: (typeof rr)[number]) =>
      `${r.size.value}|${r.effectiveFont.value}|${r.bold.value ? 1 : 0}`;
    if (rr.some((r) => sig(r) !== sig(first))) out.mixed = true;
  }
  return out;
}

function themeFontNames(deck: Deck, slide: number): string[] {
  const master = deck.slides[slide - 1]!.masterPart;
  const t = master ? deck.themeFonts(master) : null;
  return t ? [t.major.latin, t.minor.latin].filter((f) => !!f) : [];
}

/** Fonts the deck's slides use (effective Latin font of every text run) and the theme's. */
export function deckFonts(deck: Deck): string[] {
  const count = new Map<string, number>();
  for (const slide of deck.slides) {
    for (const f of themeFontNames(deck, slide.index)) count.set(f, (count.get(f) ?? 0) + 1000);
    for (const s of flatShapes(slide.shapes))
      for (const p of s.paragraphs)
        for (const r of p.runs) {
          if (r.kind !== 'text' || !r.text.trim()) continue;
          const f = deck.resolveRun(r.id).fonts.latin.value;
          if (f && !f.startsWith('+')) count.set(f, (count.get(f) ?? 0) + 1);
        }
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([f]) => f);
}

/**
 * The compact brief of a slide for the `slideEdit` model: its shapes with short stable ids, boxes
 * and text facts in points, reading order, text that overflows or overlaps (fit estimate), shapes
 * off the slide, colours and fonts. Kept under `MAX_STRUCTURE_CHARS`: long text is cut first,
 * then paragraphs, then shapes.
 */
export function describeSlide(deck: Deck, slideIndex: number): SlideDescription {
  const slide = deck.slides[slideIndex - 1];
  if (!slide) throw new RangeError(`No slide ${slideIndex}`);
  const W = pt(deck.slideSize.cx);
  const H = pt(deck.slideSize.cy);
  const scale = W / 960;
  const ids = new Map<string, string>();
  const shortOf = new Map<string, string>();
  const paragraphs = new Map<string, string[]>();
  const kinds = new Map<string, FactKind>();
  const all = flatShapes(slide.shapes).filter((s) => !s.hidden);
  for (const s of all) {
    let short = shortIdOf(s.id);
    while (ids.has(short)) short += 'x';
    ids.set(short, s.id);
    shortOf.set(s.id, short);
    paragraphs.set(
      short,
      s.paragraphs.map((p) => p.id),
    );
    kinds.set(short, kindOf(s));
  }
  const title = all.find(
    (s) => s.placeholder?.type === 'title' || s.placeholder?.type === 'ctrTitle',
  );
  const tb = title ? deck.resolveShape(title.id).bounds.value : undefined;
  const titleX = tb ? pt(tb.x) : -1;
  const marginPt = round(titleX >= W * 0.03 && titleX <= W * 0.12 ? titleX : W * 0.05);

  const snap = slideFit(deck, slideIndex);
  const stretch = new Map<string, number>();
  for (const p of analyseStretchedImages(deck).pictures)
    if (p.slide === slideIndex && (p.status === 'fix' || p.status === 'unsure') && p.distortion)
      stretch.set(p.shapeId, p.distortion);
  const colourCount = new Map<string, number>();
  const addColour = (hex: string | undefined) => {
    if (hex) colourCount.set(`#${hex}`, (colourCount.get(`#${hex}`) ?? 0) + 1);
  };

  const build = (maxText: number, maxParas: number): ShapeFacts[] =>
    all.map((s) => {
      const short = shortOf.get(s.id)!;
      const kind = kinds.get(short)!;
      const f: ShapeFacts = {
        id: short,
        kind,
        name: cut(s.name || kind, 40),
        box: boxOf(deck, s.id) ?? [0, 0, 0, 0],
      };
      if (s.placeholder) f.ph = s.placeholder.type;
      if (s.parentId) {
        const up = shortOf.get(s.parentId);
        if (up) f.in = up;
      }
      if (s.noMove || s.noResize) f.locked = true;
      const fill =
        s.kind === 'shape' || s.kind === 'group' ? deck.resolveShape(s.id).fill.value : undefined;
      if (fill?.type === 'solid') f.fill = `#${fill.colour.rgb}`;
      if (kind === 'text') {
        const list = s.paragraphs.map((p, i) => paragraphFacts(deck, p, i, maxText));
        f.paras = list.slice(0, maxParas);
        if (list.length > maxParas) f.moreParas = list.length - maxParas;
        const e = estimateFit(deck, s.id);
        if (e && !e.fits) f.overflowPt = Math.max(1, round(e.needPt - e.availablePt));
      }
      if (kind === 'shape' && !s.placeholder?.type.includes('itle')) {
        const r = deck.resolveShape(s.id);
        const drawn =
          (r.fill.value && r.fill.value.type !== 'none') ||
          (r.outline.value?.fill && r.outline.value.fill.type !== 'none');
        if (!drawn) f.empty = true;
      }
      if (kind === 'picture') {
        const d = stretch.get(s.id);
        if (d) f.stretched = Math.round(d * 100) / 100;
      }
      return f;
    });

  // colours: text colours and solid fills
  for (const s of all) {
    const fill = s.kind === 'shape' ? deck.resolveShape(s.id).fill.value : undefined;
    if (fill?.type === 'solid') addColour(fill.colour.rgb);
    for (const p of s.paragraphs)
      for (const r of p.runs)
        if (r.kind === 'text' && r.text.trim()) addColour(deck.resolveRun(r.id).colour.value?.rgb);
  }

  const fonts = deckFonts(deck).slice(0, 12);
  const background: BackgroundFacts[] = [];
  const layoutParts = [
    slide.layoutPart,
    deck.showsMasterShapes(slide.layoutPart ?? '') ? slide.masterPart : null,
  ];
  for (const part of layoutParts) {
    if (!part) continue;
    for (const s of deck.partShapes(part)) {
      if (s.placeholder || s.hidden || background.length >= 8) continue;
      const b = deck.resolveShape(s.id).bounds.value;
      if (!b) continue;
      background.push({
        kind: kindOf(s),
        box: [round(pt(b.x)), round(pt(b.y)), round(pt(b.cx)), round(pt(b.cy))],
      });
    }
  }

  const structure = (shapes: ShapeFacts[], more: number): SlideStructure => {
    const st: SlideStructure = {
      slide: slideIndex,
      size: [round(W), round(H)],
      rules: { minBodyPt: Math.round(14 * scale * 2) / 2, marginPt },
      shapes,
      readingOrder: [...shapes]
        .filter((f) => !f.in)
        .sort(
          (a, b) => Math.round(a.box[1] / 18) - Math.round(b.box[1] / 18) || a.box[0] - b.box[0],
        )
        .map((f) => f.id),
      overlaps: [...snap.overlaps.keys()]
        .map((k) => k.split('|').map((id) => shortOf.get(id)) as [string, string])
        .filter(([a, b]) => !!a && !!b),
      overflow: shapes.filter((f) => f.overflowPt !== undefined).map((f) => f.id),
      offSlide: shapes
        .filter(
          (f) =>
            f.box[2] > 0 &&
            (f.box[0] < -1 ||
              f.box[1] < -1 ||
              f.box[0] + f.box[2] > W + 1 ||
              f.box[1] + f.box[3] > H + 1),
        )
        .map((f) => f.id),
      colours: [...colourCount]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([c]) => c),
      fonts,
    };
    if (background.length) st.background = background;
    if (more) st.moreShapes = more;
    return st;
  };

  let shapes = build(MAX_PARAGRAPH_CHARS, 12);
  let out = structure(shapes, 0);
  for (const [maxText, maxParas] of [
    [80, 8],
    [60, 5],
    [40, 3],
  ] as const) {
    if (JSON.stringify(out).length <= MAX_STRUCTURE_CHARS) break;
    shapes = build(maxText, maxParas);
    out = structure(shapes, 0);
  }
  while (JSON.stringify(out).length > MAX_STRUCTURE_CHARS && shapes.length > 1) {
    shapes = shapes.slice(0, Math.max(1, Math.floor(shapes.length * 0.8)));
    out = structure(shapes, all.length - shapes.length);
  }
  return { structure: out, ids, shortOf, paragraphs, kinds };
}
