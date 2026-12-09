import { createHash } from 'node:crypto';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import type { Deck, PptxPackage, Shape } from '@slidecraft/pptx-core';

/** Facts about one deck that the oracles compare between input and output. */
export interface DeckFacts {
  slideCount: number;
  slideSize: { cx: number; cy: number };
  slides: SlideFacts[];
  /** sha1 of every media part (images, video, audio). */
  media: string[];
  chartParts: number;
  integrity: string[];
  malformedXml: string[];
}

export interface SlideFacts {
  index: number;
  part: string;
  hidden: boolean;
  /** Numbers, currency symbols, %, URLs and e-mails in slide text (footer placeholders and fields left out). */
  tokens: string[];
  /** Every run text, joined per paragraph. */
  paragraphs: string[];
  tableCells: string[];
  notes: string;
  /** `<p:par>` count inside `<p:timing>` (0 without animations). */
  animations: number;
  transition: boolean;
  duplicateIds: number[];
  shapes: ShapeFacts[];
  charts: number;
  pictures: number;
}

export interface ShapeFacts {
  id: string;
  kind: string;
  name: string;
  bounds: { x: number; y: number; cx: number; cy: number } | null;
  /** Frame aspect corrected by the crop (stretch pictures only): equal before and after = undistorted. */
  pictureShape: number | null;
}

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')]+/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const NUM_RE = /\d+(?:[.,]\d+)*/g;
const SYM_RE = /[$€£₹¥%]/g;

/** Tokens a tool must preserve: numbers (separators normalised away), currency symbols, %, URLs, e-mails. */
export function tokensOf(text: string): string[] {
  const out: string[] = [];
  let rest = text;
  for (const re of [URL_RE, EMAIL_RE]) {
    rest = rest.replace(re, (m) => {
      out.push(`${re === URL_RE ? 'url' : 'mail'}:${m.replace(/[.,;:]+$/, '').toLowerCase()}`);
      return ' ';
    });
  }
  for (const m of rest.matchAll(NUM_RE)) out.push(`n:${m[0].replace(/[.,]/g, '')}`);
  for (const m of rest.matchAll(SYM_RE)) out.push(`s:${m[0]}`);
  return out;
}

const FOOTER = new Set(['dt', 'ftr', 'sldNum', 'hdr']);

export function flat(shapes: readonly Shape[], out: Shape[] = []): Shape[] {
  for (const s of shapes) {
    out.push(s);
    flat(s.children, out);
  }
  return out;
}

const sha1 = (b: Uint8Array): string => createHash('sha1').update(b).digest('hex');


function slideFacts(deck: Deck, pkg: PptxPackage, i: number): SlideFacts {
  const slide = deck.slides[i]!;
  const xml = new TextDecoder().decode(pkg.getBytes(slide.partName));
  const tokens: string[] = [];
  const paragraphs: string[] = [];
  const tableCells: string[] = [];
  const shapes: ShapeFacts[] = [];
  let charts = 0;
  let pictures = 0;
  for (const s of flat(slide.shapes)) {
    if (s.kind === 'chart') charts++;
    if (s.kind === 'picture') pictures++;
    const footer = s.placeholder !== null && FOOTER.has(s.placeholder.type);
    const paras = [...s.paragraphs, ...(s.table?.cells.flatMap((c) => c.paragraphs) ?? [])];
    for (const p of paras) {
      const t = p.runs
        .filter((r) => r.kind !== 'field')
        .map((r) => r.text)
        .join('');
      paragraphs.push(t);
      if (!footer) tokens.push(...tokensOf(t));
    }
    for (const c of s.table?.cells ?? [])
      tableCells.push(c.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n'));
    let bounds: ShapeFacts['bounds'] = null;
    let pictureShape: number | null = null;
    try {
      const b = deck.resolveShape(s.id).bounds.value;
      if (b) bounds = { x: b.x, y: b.y, cx: b.cx, cy: b.cy };
      if (s.kind === 'picture' && b && b.cx > 0 && b.cy > 0) {
        const info = deck.pictureInfo(s.id);
        const f = info?.fillRect;
        if (info && info.mode === 'stretch' && f && !f.l && !f.t && !f.r && !f.b) {
          const c = info.srcRect;
          const visW = 1 - (c.l + c.r) / 100000;
          const visH = 1 - (c.t + c.b) / 100000;
          if (visW > 0 && visH > 0) pictureShape = b.cx / b.cy / (visW / visH);
        }
      }
    } catch {
      // unresolvable geometry stays null
    }
    shapes.push({ id: s.id, kind: s.kind, name: s.name, bounds, pictureShape });
  }
  const timing = /<p:timing\b[\s\S]*<\/p:timing>/.exec(xml)?.[0] ?? '';
  const ids = [...xml.matchAll(/<p:cNvPr\b[^>]*?\sid="(\d+)"/g)].map((m) => Number(m[1]));
  const seen = new Set<number>();
  const dup = new Set<number>();
  for (const id of ids) (seen.has(id) ? dup : seen).add(id);
  return {
    index: slide.index,
    part: slide.partName,
    hidden: slide.hidden,
    tokens: tokens.sort(),
    paragraphs,
    tableCells,
    notes: (slide.notesText ?? '').trim(),
    animations: (timing.match(/<p:par\b/g) ?? []).length,
    transition: /<p:transition\b/.test(xml),
    duplicateIds: [...dup],
    shapes,
    charts,
    pictures,
  };
}

/** Reads every fact once; throws what pptx-core throws for files it cannot open. */
export function deckFacts(bytes: Uint8Array): DeckFacts {
  const pkg = openPackage(bytes);
  const deck = loadDeck(pkg);
  const malformedXml: string[] = [];
  for (const part of pkg.listParts()) {
    const type = pkg.contentType(part) ?? '';
    const xml = /\+xml$/.test(type) || type === 'application/xml' || type === 'text/xml';
    if (!xml && !part.endsWith('.rels') && !part.endsWith('.xml')) continue;
    try {
      pkg.getXml(part);
    } catch (e) {
      malformedXml.push(`${part}: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  const media = pkg
    .listParts()
    .filter((p) => /\/media\//.test(p))
    .map((p) => sha1(pkg.getBytes(p)))
    .sort();
  let integrity: string[];
  try {
    integrity = verifyPackage(bytes).problems.map((p) => `${p.code}: ${p.detail}`);
  } catch (e) {
    integrity = [`VERIFY_THREW: ${(e as Error).message}`];
  }
  return {
    slideCount: deck.slides.length,
    slideSize: { cx: deck.slideSize.cx, cy: deck.slideSize.cy },
    slides: deck.slides.map((_, i) => slideFacts(deck, pkg, i)),
    media,
    chartParts: pkg.listParts().filter((p) => /\/charts\/chart[^/]*\.xml$/i.test(p)).length,
    integrity,
    malformedXml,
  };
}

export { sha1 };
