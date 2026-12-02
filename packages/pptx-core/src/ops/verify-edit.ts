import { ErrorCode, PptxError } from '../errors.js';
import { loadDeck } from '../model/deck.js';
import type { Deck } from '../model/deck.js';
import type { Paragraph, ResolvedRun, Run, Script, Shape } from '../model/types.js';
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
    | 'kind';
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

export function compareParts(a: PptxPackage, b: PptxPackage): string[] {
  const names = new Map<string, string>();
  for (const p of [...a.listParts(), ...b.listParts()]) names.set(p.toLowerCase(), p);
  const changed: string[] = [];
  for (const [, name] of names) {
    if (!a.hasPart(name) || !b.hasPart(name)) changed.push(name);
    else if (!equalBytes(a.getBytes(name), b.getBytes(name))) changed.push(name);
  }
  return changed;
}

/** How one slide of the original is compared with its counterpart in the output. */
export interface SlideCompareOptions {
  expectedFonts?: ReadonlyMap<string, Partial<Record<FontSlot, string>>>;
  /** Original run ids whose `hyperlink` and `colour` may differ (their link was removed). */
  linkMayChange?: (runId: string) => boolean;
}

function compareRun(
  diffs: EditDifference[],
  r0: Run,
  idB: string,
  a: Deck,
  b: Deck,
  expected: Partial<Record<FontSlot, string>> | undefined,
  linkMayChange: boolean,
): void {
  const x = a.resolveRun(r0.id);
  const y = b.resolveRun(idB);
  if (r0.kind !== 'break') {
    const before = fontView(x);
    const after = fontView(y);
    for (const slot of SLOTS) {
      const want = expected && slot in expected ? expected[slot] : before[slot];
      if (after[slot] !== want)
        diffs.push({
          kind: 'font',
          where: r0.id,
          detail: `${slot} font ${show(before[slot])} → ${show(after[slot])}${expected && slot in expected ? ` (expected ${show(want)})` : ''}`,
        });
    }
    if (x.fonts.symbol.value !== y.fonts.symbol.value)
      diffs.push({
        kind: 'font',
        where: r0.id,
        detail: `symbol font ${show(x.fonts.symbol.value)} → ${show(y.fonts.symbol.value)}`,
      });
  }
  for (const k of RUN_PROPS) {
    if (k === 'colour' && linkMayChange) continue;
    if (!same(x[k].value, y[k].value))
      diffs.push({
        kind: 'property',
        where: r0.id,
        detail: `${k} ${show(x[k].value)} → ${show(y[k].value)}`,
      });
  }
  if (x.renderedSize !== y.renderedSize)
    diffs.push({
      kind: 'property',
      where: r0.id,
      detail: `renderedSize ${show(x.renderedSize)} → ${show(y.renderedSize)}`,
    });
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
  const fa = flatten(a, ia);
  const fb = flatten(b, ib);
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
  for (const s of fa.shapes) {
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
          diffs.push({
            kind: 'property',
            where: p.id,
            detail: `${k} ${show(xa[k].value)} → ${show(xb[k].value)}`,
          });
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
