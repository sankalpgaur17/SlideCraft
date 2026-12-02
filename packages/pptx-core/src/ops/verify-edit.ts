import { ErrorCode, PptxError } from '../errors.js';
import { loadDeck } from '../model/deck.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import { elementOf } from '../model/shapes.js';
import type { Fill, Paragraph, Resolved, ResolvedRun, Run, Script, Shape } from '../model/types.js';
import type { XmlElement } from '../xml/tree.js';
import { partKey } from '../opc/names.js';
import { crc32 } from '../zip/crc32.js';
import type { ZipEntry } from '../zip/read.js';
import { openPackage } from '../open.js';
import type { PptxPackage } from '../package.js';
import { verifyPackage } from '../verify.js';
import type { FontSlot } from './types.js';

/** What an edit was allowed to change. */
export interface EditExpectations {
  /** Parts (by part name) the edit may change. */
  allowedParts: (partName: string) => boolean;
  /** Run id → expected font per slot after the edit; every other run keeps its fonts. */
  expectedFonts: ReadonlyMap<string, Partial<Record<FontSlot, string>>>;
}

export interface EditDifference {
  kind:
    | 'integrity'
    | 'slideCount'
    | 'shapes'
    | 'paragraphs'
    | 'runs'
    | 'text'
    | 'part'
    | 'font'
    | 'property'
    | 'notes'
    | 'hidden'
    | 'kind'
    | 'geometry'
    | 'background';
  /** Part name or model id. */
  where: string;
  detail: string;
}

export interface EditReport {
  ok: boolean;
  differences: EditDifference[];
  /** Parts whose bytes differ (or that exist in only one of the two packages). */
  changedParts: string[];
  /** Counts in the original deck. */
  counts: { slides: number; shapes: number; runs: number };
}

const SCRIPT_SLOT: Record<Script, FontSlot> = {
  Latn: 'latin',
  other: 'latin',
  Hans: 'eastAsian',
  Hant: 'eastAsian',
  Jpan: 'eastAsian',
  Hang: 'eastAsian',
  Deva: 'complexScript',
  Arab: 'complexScript',
  Hebr: 'complexScript',
  Thai: 'complexScript',
};
const SLOTS: FontSlot[] = ['latin', 'eastAsian', 'complexScript'];

/**
 * Fonts of a run as the reader sees them: each slot's resolved typeface, with the run's own
 * script slot replaced by the effective font (which follows theme script entries).
 */
export function fontView(r: ResolvedRun): Record<FontSlot, string | undefined> {
  const view: Record<FontSlot, string | undefined> = {
    latin: r.fonts.latin.value,
    eastAsian: r.fonts.eastAsian.value,
    complexScript: r.fonts.complexScript.value,
  };
  view[SCRIPT_SLOT[r.script]] = r.effectiveFont.value;
  return view;
}

interface Flat {
  shapes: Shape[];
  paragraphs: Map<string, Paragraph[]>;
}

function flatten(deck: Deck, slideIndex: number): Flat {
  const shapes: Shape[] = [];
  const paragraphs = new Map<string, Paragraph[]>();
  const walk = (list: readonly Shape[]): void => {
    for (const s of list) {
      shapes.push(s);
      const paras = [...s.paragraphs];
      for (const c of s.table?.cells ?? []) paras.push(...c.paragraphs);
      paragraphs.set(s.id, paras);
      walk(s.children);
    }
  };
  walk(deck.slides[slideIndex - 1]!.shapes);
  return { shapes, paragraphs };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const show = (v: unknown): string => (v === undefined ? 'unknown' : JSON.stringify(v));

const RUN_PROPS = [
  'size',
  'bold',
  'italic',
  'underline',
  'strike',
  'caps',
  'baseline',
  'colour',
  'highlight',
  'lang',
] as const;
const PARA_PROPS = [
  'alignment',
  'indent',
  'marginLeft',
  'lineSpacing',
  'spaceBefore',
  'spaceAfter',
  'bullet',
  'rtl',
] as const;

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The part's archive entry while its bytes are still the original ones (not edited or added). */
function cleanEntry(pkg: PptxPackage, name: string): ZipEntry | undefined {
  const key = partKey(name);
  return pkg.dirty.has(key) ? undefined : pkg.index.get(key)?.entry;
}

/** Same bytes: told from CRC and size where they differ or the stored data is identical. */
function sameContent(a: PptxPackage, b: PptxPackage, name: string): boolean {
  const ea = cleanEntry(a, name);
  const eb = cleanEntry(b, name);
  if (ea && eb) {
    if (ea.crc32 !== eb.crc32 || ea.uncompressedSize !== eb.uncompressedSize) return false;
    if (ea.method === eb.method && equalBytes(ea.raw, eb.raw)) return true;
  }
  return equalBytes(a.getBytes(name), b.getBytes(name));
}

export function compareParts(a: PptxPackage, b: PptxPackage): string[] {
  const names = new Map<string, string>();
  for (const p of [...a.listParts(), ...b.listParts()]) names.set(p.toLowerCase(), p);
  const changed: string[] = [];
  for (const [, name] of names) {
    if (!a.hasPart(name) || !b.hasPart(name)) changed.push(name);
    else if (!sameContent(a, b, name)) changed.push(name);
  }
  return changed;
}

/** How one slide of the original is compared with its counterpart in the output. */
export interface SlideCompareOptions {
  expectedFonts?: ReadonlyMap<string, Partial<Record<FontSlot, string>>>;
  /** Original run ids whose `hyperlink` and `colour` may differ (their link was removed). */
  linkMayChange?: (runId: string) => boolean;
  /**
   * Original image parts whose bytes may differ in the output (re-encoded by Compress); a
   * picture showing one only has to still show an image.
   */
  imageMayChange?: (partName: string) => boolean;
  /**
   * The deck's presentation-wide default text style changed (Merge): a paragraph or run property
   * whose original value came from those defaults (`presentationDefault`) may differ; each such
   * difference is counted here instead of reported.
   */
  defaultsMayChange?: { count: number };
  /** Original shapes that may be missing from the output (with their children), e.g. zooms to removed slides. */
  shapeMayGo?: (shape: Shape) => boolean;
}

/** Pushes `d` unless the original value came from presentation defaults that may change. */
function report(
  diffs: EditDifference[],
  d: EditDifference,
  from: Resolved<unknown> | undefined,
  drift: { count: number } | undefined,
): void {
  if (drift && from?.source === 'presentationDefault') drift.count++;
  else diffs.push(d);
}

const MAY_CHANGE = 'image (may change)';

/** Deep equality where `MAY_CHANGE` on the original's side matches any image on the output's. */
function matches(x: unknown, y: unknown): boolean {
  if (x === MAY_CHANGE) return typeof y === 'string' && y.startsWith('image ');
  if (Array.isArray(x))
    return Array.isArray(y) && x.length === y.length && x.every((v, i) => matches(v, y[i]));
  if (x !== null && typeof x === 'object') {
    if (y === null || typeof y !== 'object' || Array.isArray(y)) return false;
    const kx = Object.keys(x);
    const xo = x as Record<string, unknown>;
    const yo = y as Record<string, unknown>;
    return (
      kx.length === Object.keys(yo).length &&
      kx.every((k) => Object.hasOwn(yo, k) && matches(xo[k], yo[k]))
    );
  }
  return x === y;
}

const imageHashes = new WeakMap<PptxPackage, Map<string, string>>();

/** Content identity of the image a relationship of `part` points at. */
function imageKey(
  pkg: PptxPackage,
  part: string | undefined,
  relId: string | null,
  mayChange: ((partName: string) => boolean) | undefined,
): string {
  if (relId === null || part === undefined) return 'none';
  const rel = pkg.relationships(part).find((r) => r.id === relId);
  if (!rel) return `missing ${relId}`;
  if (rel.targetMode === 'External') return `external ${rel.target}`;
  const target = pkg.resolve(part, rel);
  if (target === null || !pkg.hasPart(target)) return 'missing';
  if (mayChange?.(target)) return MAY_CHANGE;
  let cache = imageHashes.get(pkg);
  if (!cache) imageHashes.set(pkg, (cache = new Map()));
  const k = target.toLowerCase();
  let hash = cache.get(k);
  if (hash === undefined) {
    // the archive's CRC and size identify the content without inflating it
    const e = cleanEntry(pkg, target);
    const bytes = e ? null : pkg.getBytes(target);
    hash = e
      ? `image ${e.uncompressedSize}:${e.crc32.toString(16)}`
      : `image ${bytes!.length}:${crc32(bytes!).toString(16)}`;
    cache.set(k, hash);
  }
  return hash;
}

/** A fill as comparable data: a picture fill's relationship id becomes its image's identity. */
function fillKey(
  pkg: PptxPackage,
  r: Resolved<Fill>,
  mayChange: ((partName: string) => boolean) | undefined,
): unknown {
  const f = r.value;
  if (f?.type !== 'picture') return f;
  return { type: 'picture', image: imageKey(pkg, r.part, f.relId, mayChange) };
}

/** Images of every `r:embed` / `r:link` inside a picture's `p:blipFill` (e.g. SVG blips). */
function blipKeys(
  deck: Deck,
  s: Shape,
  part: string,
  mayChange: ((partName: string) => boolean) | undefined,
): Array<[string, string]> {
  const el = elementOf.get(s);
  if (!el || s.kind !== 'picture') return [];
  const v = nsView(deck.pkg.getXml(part));
  const bf = v.child(el, NS.P, 'blipFill');
  const out: Array<[string, string]> = [];
  const walk = (e: XmlElement): void => {
    for (const name of ['embed', 'link']) {
      const id = v.attr(e, name, NS.R);
      if (id) out.push([name, imageKey(deck.pkg, part, id, mayChange)]);
    }
    for (const c of v.children(e)) walk(c);
  };
  if (bf) walk(bf);
  return out;
}

/** What a shape looks like apart from its text: geometry, fill, outline and picture images. */
function visualKey(
  deck: Deck,
  s: Shape,
  mayChange: ((partName: string) => boolean) | undefined,
): Record<string, unknown> {
  const r = deck.resolveShape(s.id);
  const part = deck.slides[s.slideIndex - 1]!.partName;
  return {
    bounds: r.bounds.value,
    rotation: r.rotation.value,
    flip: [r.flipH, r.flipV],
    fill: fillKey(deck.pkg, r.fill, mayChange),
    outline: r.outline.value,
    images: blipKeys(deck, s, part, mayChange),
  };
}

function compareRun(
  diffs: EditDifference[],
  r0: Run,
  idB: string,
  a: Deck,
  b: Deck,
  expected: Partial<Record<FontSlot, string>> | undefined,
  linkMayChange: boolean,
  drift: { count: number } | undefined,
): void {
  const x = a.resolveRun(r0.id);
  const y = b.resolveRun(idB);
  if (r0.kind !== 'break') {
    const before = fontView(x);
    const after = fontView(y);
    for (const slot of SLOTS) {
      const want = expected && slot in expected ? expected[slot] : before[slot];
      if (after[slot] !== want)
        report(
          diffs,
          {
            kind: 'font',
            where: r0.id,
            detail: `${slot} font ${show(before[slot])} → ${show(after[slot])}${expected && slot in expected ? ` (expected ${show(want)})` : ''}`,
          },
          SCRIPT_SLOT[x.script] === slot ? x.effectiveFont : x.fonts[slot],
          drift,
        );
    }
    if (x.fonts.symbol.value !== y.fonts.symbol.value)
      report(
        diffs,
        {
          kind: 'font',
          where: r0.id,
          detail: `symbol font ${show(x.fonts.symbol.value)} → ${show(y.fonts.symbol.value)}`,
        },
        x.fonts.symbol,
        drift,
      );
  }
  for (const k of RUN_PROPS) {
    if (k === 'colour' && linkMayChange) continue;
    if (!same(x[k].value, y[k].value))
      report(
        diffs,
        {
          kind: 'property',
          where: r0.id,
          detail: `${k} ${show(x[k].value)} → ${show(y[k].value)}`,
        },
        x[k],
        drift,
      );
  }
  if (x.renderedSize !== y.renderedSize)
    report(
      diffs,
      {
        kind: 'property',
        where: r0.id,
        detail: `renderedSize ${show(x.renderedSize)} → ${show(y.renderedSize)}`,
      },
      x.size,
      drift,
    );
  if (x.hyperlink !== y.hyperlink && !linkMayChange)
    diffs.push({
      kind: 'property',
      where: r0.id,
      detail: `hyperlink ${show(x.hyperlink)} → ${show(y.hyperlink)}`,
    });
}

/** Model id `s{ia}-…` of the original as it reads on output slide `ib`. */
const moveId = (id: string, ib: number): string => id.replace(/^s\d+-/, `s${ib}-`);
const localId = (id: string): string => id.replace(/^s\d+-/, '');

/**
 * Compares original slide `ia` with output slide `ib`: shapes, paragraphs, runs, text and every
 * resolved paragraph and run property. Counts shapes and runs of the original into `counts`.
 */
export function compareSlidePair(
  diffs: EditDifference[],
  a: Deck,
  b: Deck,
  ia: number,
  ib: number,
  opts: SlideCompareOptions,
  counts: EditReport['counts'],
): void {
  const fb = flatten(b, ib);
  const fa = flatten(a, ia);
  if (opts.shapeMayGo) {
    const inB = new Set(fb.shapes.map((s) => localId(s.id)));
    const gone = new Set<string>();
    for (const s of fa.shapes)
      if (
        (s.parentId !== null && gone.has(s.parentId)) ||
        (!inB.has(localId(s.id)) && opts.shapeMayGo(s))
      )
        gone.add(s.id);
    fa.shapes = fa.shapes.filter((s) => !gone.has(s.id));
  }
  const where = `slide ${ia}`;
  counts.shapes += fa.shapes.length;
  const shapeSig = (f: Flat) => f.shapes.map((s) => `${localId(s.id)}:${s.kind}`).join(',');
  if (shapeSig(fa) !== shapeSig(fb)) {
    diffs.push({
      kind: 'shapes',
      where,
      detail: `shapes [${shapeSig(fa)}] → [${shapeSig(fb)}]`,
    });
    return;
  }
  const bgA = fillKey(a.pkg, a.resolveBackground(ia), opts.imageMayChange);
  const bgB = fillKey(b.pkg, b.resolveBackground(ib), undefined);
  if (!matches(bgA, bgB))
    diffs.push({ kind: 'background', where, detail: `background ${show(bgA)} → ${show(bgB)}` });
  for (const s of fa.shapes) {
    const va = visualKey(a, s, opts.imageMayChange);
    const vb = visualKey(b, b.getShape(moveId(s.id, ib)), undefined);
    for (const k of Object.keys(va))
      if (!matches(va[k], vb[k]))
        diffs.push({
          kind: 'geometry',
          where: s.id,
          detail: `${k} ${show(va[k])} → ${show(vb[k])}`,
        });
    const pa = fa.paragraphs.get(s.id)!;
    const pb = fb.paragraphs.get(moveId(s.id, ib))!;
    counts.runs += pa.reduce((n, p) => n + p.runs.length, 0);
    if (
      !same(
        pa.map((p) => localId(p.id)),
        pb.map((p) => localId(p.id)),
      )
    ) {
      diffs.push({
        kind: 'paragraphs',
        where: s.id,
        detail: `${pa.length} paragraphs → ${pb.length}`,
      });
      continue;
    }
    pa.forEach((p, i) => {
      const q = pb[i]!;
      const sig = (x: Paragraph) => x.runs.map((r) => `${localId(r.id)}:${r.kind}`).join(',');
      if (sig(p) !== sig(q)) {
        diffs.push({ kind: 'runs', where: p.id, detail: `runs [${sig(p)}] → [${sig(q)}]` });
        return;
      }
      const xa = a.resolveParagraph(p.id);
      const xb = b.resolveParagraph(q.id);
      for (const k of PARA_PROPS)
        if (!same(xa[k].value, xb[k].value))
          report(
            diffs,
            {
              kind: 'property',
              where: p.id,
              detail: `${k} ${show(xa[k].value)} → ${show(xb[k].value)}`,
            },
            xa[k],
            opts.defaultsMayChange,
          );
      p.runs.forEach((r, j) => {
        const t = q.runs[j]!;
        if (r.text !== t.text) {
          diffs.push({ kind: 'text', where: r.id, detail: `text changed` });
          return;
        }
        compareRun(
          diffs,
          r,
          t.id,
          a,
          b,
          opts.expectedFonts?.get(r.id),
          opts.linkMayChange?.(r.id) ?? false,
          opts.defaultsMayChange,
        );
      });
    });
  }
}

/**
 * Compares an edited package with the original it came from (both re-opened from bytes):
 * integrity, structure, text, changed parts and every run's resolved fonts and properties.
 * Any difference not allowed by `expectations` is reported; `ok` is true only without any.
 */
export function verifyEdit(
  original: Uint8Array,
  output: Uint8Array,
  expectations: EditExpectations,
): EditReport {
  const diffs: EditDifference[] = [];
  const counts = { slides: 0, shapes: 0, runs: 0 };
  const done = (changedParts: string[] = []): EditReport => ({
    ok: diffs.length === 0,
    differences: diffs,
    changedParts,
    counts,
  });
  const pa = openPackage(original);
  const a = loadDeck(pa);
  counts.slides = a.slides.length;
  let pb: PptxPackage;
  try {
    pb = openPackage(output);
    const baseline = verifyPackage(original);
    const known = new Set(baseline.problems.map((p) => `${p.code}|${p.part}|${p.detail}`));
    const integrity = verifyPackage(output, baseline);
    // problems the original already had are not caused by the edit
    for (const p of integrity.problems.filter((x) => !known.has(`${x.code}|${x.part}|${x.detail}`)))
      diffs.push({ kind: 'integrity', where: p.part ?? '', detail: `${p.code}: ${p.detail}` });
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    diffs.push({ kind: 'integrity', where: '', detail: `output cannot be opened: ${e.code}` });
    return done();
  }
  const changedParts = compareParts(pa, pb);
  for (const part of changedParts)
    if (!pa.hasPart(part) || !pb.hasPart(part))
      diffs.push({
        kind: 'part',
        where: part,
        detail: pa.hasPart(part) ? 'part removed' : 'part added',
      });
    else if (!expectations.allowedParts(part))
      diffs.push({ kind: 'part', where: part, detail: 'part changed but is not allowed to' });

  const b = loadDeck(pb);
  if (a.slides.length !== b.slides.length) {
    diffs.push({
      kind: 'slideCount',
      where: '',
      detail: `${a.slides.length} slides → ${b.slides.length}`,
    });
    return done(changedParts);
  }
  for (const slide of a.slides)
    compareSlidePair(
      diffs,
      a,
      b,
      slide.index,
      slide.index,
      { expectedFonts: expectations.expectedFonts },
      counts,
    );
  return done(changedParts);
}

/** Throws `EDIT_VERIFY_FAILED` (with `detail.differences`) unless the report is ok. */
export function assertEditOk(report: EditReport): void {
  if (report.ok) return;
  const first = report.differences[0]!;
  throw new PptxError(
    ErrorCode.EDIT_VERIFY_FAILED,
    `The edited file failed verification (${report.differences.length} difference(s); first: ${first.kind} at ${first.where}: ${first.detail})`,
    { differences: report.differences },
  );
}
