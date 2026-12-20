import { beginEdit, loadDeck, openPackage, PptxError, verifyEdit } from '@slidecraft/pptx-core';
import type {
  Bounds,
  ChangeRecord,
  Deck,
  EditExpectations,
  EditReport,
  EditSession,
  Operation,
  TextFit,
} from '@slidecraft/pptx-core';
import { checkTokens } from '../ai-tools/validate.js';
import { animatedShapeIds, clip, EMU_PER_PT, flatShapes, partSet } from '../fixers/common.js';
import type { FixReport } from '../fixers/common.js';
import { analyseStretchedImages, planStretchedImages } from '../fixers/stretched-images.js';
import { estimateFit } from '../fit/estimate.js';
import { fitRegressions } from '../fit/report.js';
import type { FitSnapshot } from '../fit/report.js';
import { describeSlide, slideFit } from './describe.js';
import type { SlideDescription } from './describe.js';
import { checkEditOp } from './schema.js';
import type { EditOp } from './schema.js';

/** Paragraph properties `setParagraphFormat` writes (checked by the editor, not the verifier). */
type ParaProps = Partial<
  Record<
    'alignment' | 'marginLeft' | 'indent' | 'lineSpacing' | 'spaceBefore' | 'spaceAfter',
    unknown
  >
>;

/** What one accepted edit allows the verifier to see changed. */
interface Expect {
  sizes: Map<string, number>;
  fonts: Map<string, string>;
  bounds: Map<string, Bounds>;
  text: Map<string, string>;
  fit: Map<string, TextFit | null>;
  deleted: Set<string>;
  paraProps: Map<string, ParaProps>;
  /** Paragraphs whose runs this edit formats (a typo fix there would clash). */
  formatted: Set<string>;
}

const newExpect = (): Expect => ({
  sizes: new Map(),
  fonts: new Map(),
  bounds: new Map(),
  text: new Map(),
  fit: new Map(),
  deleted: new Set(),
  paraProps: new Map(),
  formatted: new Set(),
});

/** One edit as it ended: applied, or dropped with the reason. */
export interface EditOutcome {
  slide: number;
  op: EditOp;
  status: 'applied' | 'dropped';
  /** Plain sentence for the report ("Slide 2: text size 14 pt in Body"). */
  sentence: string;
  /** Why it was dropped. */
  why?: string;
}

/** Result of finishing an editor (like every fixer, plus the outcome of each edit). */
export interface EditorResult {
  bytes: Uint8Array;
  changes: ChangeRecord[];
  verify: EditReport;
  expectations: EditExpectations;
  report: FixReport;
  outcomes: EditOutcome[];
}

const ORDER: Record<EditOp['op'], number> = {
  deleteEmptyShape: 0,
  setPictureFit: 1,
  setBounds: 2,
  snapToMargin: 3,
  alignShapes: 4,
  distribute: 5,
  setFont: 6,
  setFontSize: 7,
  setParagraphSpacing: 8,
  setIndent: 9,
  setAlignment: 10,
  setTextFit: 11,
  fixTypo: 12,
};

const toEmu = (p: number): number => Math.round(p * EMU_PER_PT);
const ALIGN = { left: 'l', centre: 'ctr', right: 'r', justify: 'just' } as const;

const paraText = (deck: Deck, id: string): string =>
  deck
    .getParagraph(id)
    .runs.map((r) => (r.kind === 'break' ? '\n' : r.text))
    .join('');

class Refused extends Error {}
const refuse = (why: string): never => {
  throw new Refused(why);
};

/** Paragraph ids an op addresses (one paragraph, or every paragraph of the shape). */
function parasOf(desc: SlideDescription, id: string, para?: number): string[] {
  const all = desc.paragraphs.get(id) ?? [];
  return para === undefined ? all : [all[para]!];
}

function textRuns(deck: Deck, paraIds: readonly string[]): string[] {
  return paraIds.flatMap((p) =>
    deck
      .getParagraph(p)
      .runs.filter((r) => r.kind === 'text' && r.text !== '')
      .map((r) => r.id),
  );
}

/**
 * Applies `slideEdit` operations to a deck in one edit session, one at a time and gated: each is
 * planned on the deck as it is, applied through the engine, and undone again when it changes any
 * word, puts a shape off the slide, makes text overflow, wrap or overlap where it did not before
 * (fit guard, against the original), or makes a moved shape newly cover another. `finish` writes
 * and verifies the output against the original (`verifyEdit`); an edit the verifier objects to is
 * undone too. The original bytes are never changed; animations are never removed.
 */
export class SlideEditor {
  readonly input: Uint8Array;
  readonly deck: Deck;
  private readonly session: EditSession;
  private readonly fitBase = new Map<number, FitSnapshot>();
  private readonly textBase = new Map<string, string>();
  private readonly boxBase = new Map<number, Set<string>>();
  private readonly accepted: Array<{ outcome: EditOutcome; expect: Expect; records: string[] }> =
    [];
  private readonly outcomes: EditOutcome[] = [];

  constructor(input: Uint8Array) {
    this.input = input;
    this.deck = loadDeck(openPackage(input.slice()));
    this.session = beginEdit(this.deck);
  }

  /** The slide's brief as the deck is now (short ids stay the same across rounds). */
  describe(slide: number): SlideDescription {
    return describeSlide(this.deck, slide);
  }

  /** The edited deck as it is now (for a new picture between rounds). */
  bytes(): Uint8Array {
    return this.session.write();
  }

  /** Every edit tried so far. */
  results(): readonly EditOutcome[] {
    return this.outcomes;
  }

  private baseline(slide: number): void {
    if (this.fitBase.has(slide)) return;
    this.fitBase.set(slide, slideFit(this.deck, slide));
    this.boxBase.set(slide, this.boxOverlaps(slide));
    for (const s of flatShapes(this.deck.slides[slide - 1]!.shapes))
      for (const p of s.paragraphs) this.textBase.set(p.id, paraText(this.deck, p.id));
  }

  private boxOverlaps(slide: number): Set<string> {
    const out = new Set<string>();
    const shapes = this.deck.slides[slide - 1]!.shapes.filter((s) => !s.hidden);
    const boxes = shapes
      .map((s) => ({ id: s.id, b: this.deck.resolveShape(s.id).bounds.value }))
      .filter((x): x is { id: string; b: Bounds } => !!x.b);
    const min = toEmu(2);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!.b;
        const c = boxes[j]!.b;
        const w = Math.min(a.x + a.cx, c.x + c.cx) - Math.max(a.x, c.x);
        const h = Math.min(a.y + a.cy, c.y + c.cy) - Math.max(a.y, c.y);
        if (w > min && h > min) out.add(`${boxes[i]!.id}|${boxes[j]!.id}`);
      }
    return out;
  }

  /**
   * Checks, orders and applies one slide's operations; refused or harmful ones are dropped and
   * listed. Edits that failed only the fit or overlap checks are tried once more at the end (a
   * box may have grown meanwhile).
   */
  apply(slide: number, ops: readonly unknown[]): EditOutcome[] {
    this.baseline(slide);
    const out: EditOutcome[] = [];
    const desc = this.describe(slide);
    const valid: EditOp[] = [];
    for (const raw of ops) {
      const problems = checkEditOp(raw, desc);
      if (problems.length)
        out.push({
          slide,
          op: raw as EditOp,
          status: 'dropped',
          sentence: `Slide ${slide}: a proposed edit was not valid`,
          why: problems.slice(0, 3).join('; '),
        });
      else valid.push(raw as EditOp);
    }
    valid.sort((a, b) => ORDER[a.op] - ORDER[b.op]);
    const retry: EditOp[] = [];
    for (const op of valid) {
      const r = this.applyOne(slide, op);
      if (r.status === 'dropped' && r.retry) retry.push(op);
      else out.push(r.outcome);
    }
    for (const op of retry) out.push(this.applyOne(slide, op).outcome);
    this.outcomes.push(...out);
    return out;
  }

  private applyOne(
    slide: number,
    op: EditOp,
  ): { status: 'applied' | 'dropped'; outcome: EditOutcome; retry?: boolean } {
    const desc = this.describe(slide);
    const label = (id: string) => desc.structure.shapes.find((s) => s.id === id)?.name ?? id;
    const drop = (why: string, retry = false) => ({
      status: 'dropped' as const,
      retry,
      outcome: {
        slide,
        op,
        status: 'dropped' as const,
        sentence: sentenceOf(slide, op, label),
        why,
      },
    });
    if (checkEditOp(op, desc).length) return drop('no longer valid after earlier edits');
    let plan: { ops: Operation[]; expect: Expect };
    try {
      plan = this.plan(desc, op);
    } catch (e) {
      if (e instanceof Refused) return drop(e.message);
      throw e;
    }
    if (!plan.ops.length) return drop('nothing to change');
    let records: ChangeRecord[];
    try {
      records = this.session.apply(plan.ops);
    } catch (e) {
      if (e instanceof PptxError) return drop(`the engine refused it (${clip(e.message, 80)})`);
      throw e;
    }
    const problem = this.harm(slide, plan.expect);
    if (problem) {
      this.undo(records.map((r) => r.id));
      return drop(problem.why, problem.retry);
    }
    const outcome: EditOutcome = {
      slide,
      op,
      status: 'applied',
      sentence: sentenceOf(slide, op, label),
    };
    this.accepted.push({ outcome, expect: plan.expect, records: records.map((r) => r.id) });
    return { status: 'applied', outcome };
  }

  private undo(ids: readonly string[]): string[] {
    const live = new Set(this.session.changes().map((c) => c.id));
    const undone: string[] = [];
    for (const id of [...ids].reverse()) if (live.has(id)) undone.push(...this.session.undo(id));
    return undone;
  }

  /** What makes an applied edit harmful, or null. */
  private harm(slide: number, ex: Expect): { why: string; retry: boolean } | null {
    const deck = this.deck;
    // words: every paragraph keeps its text, except sanctioned typo fixes
    const sanctioned = this.allText();
    for (const [id, t] of ex.text) sanctioned.set(id, t);
    for (const s of flatShapes(deck.slides[slide - 1]!.shapes))
      for (const p of s.paragraphs) {
        if (ex.deleted.has(s.id)) continue;
        const want = sanctioned.get(p.id) ?? this.textBase.get(p.id);
        if (want !== undefined && paraText(deck, p.id) !== want)
          return { why: 'it would change the words', retry: false };
      }
    // off slide
    const W = deck.slideSize.cx;
    const H = deck.slideSize.cy;
    const tol = toEmu(1);
    for (const id of ex.bounds.keys()) {
      const b = deck.resolveShape(id).bounds.value;
      if (b && (b.x < -tol || b.y < -tol || b.x + b.cx > W + tol || b.y + b.cy > H + tol))
        return { why: 'it would put the shape off the slide', retry: false };
    }
    // fit guard against the original slide
    const regs = fitRegressions(this.fitBase.get(slide)!, slideFit(deck, slide));
    if (regs.length) {
      const k = regs[0]!.kind;
      const why =
        k === 'overflow'
          ? 'text would no longer fit its box'
          : k === 'moreLines'
            ? 'one-line text would wrap'
            : 'text would overlap other text';
      return { why, retry: true };
    }
    // a moved shape newly covering another
    if (ex.bounds.size) {
      const before = this.boxBase.get(slide)!;
      for (const pair of this.boxOverlaps(slide)) {
        if (before.has(pair)) continue;
        const [a, b] = pair.split('|') as [string, string];
        if (ex.bounds.has(a) || ex.bounds.has(b))
          return { why: 'the shape would cover another shape', retry: true };
      }
    }
    return null;
  }

  private allText(): Map<string, string> {
    const m = new Map<string, string>();
    for (const a of this.accepted) for (const [k, v] of a.expect.text) m.set(k, v);
    return m;
  }

  private formatted(): Set<string> {
    const s = new Set<string>();
    for (const a of this.accepted) for (const p of a.expect.formatted) s.add(p);
    return s;
  }

  /** The engine operations and allowances of one checked edit (refused with a reason). */
  private plan(desc: SlideDescription, op: EditOp): { ops: Operation[]; expect: Expect } {
    const deck = this.deck;
    const ex = newExpect();
    const ops: Operation[] = [];
    const model = (id: string) => desc.ids.get(id)!;
    const typoed = new Set(this.allText().keys());
    const boundsOf = (id: string): Bounds => {
      const b = deck.resolveShape(model(id)).bounds.value;
      if (!b) refuse('the shape has no position');
      if (deck.resolveShape(model(id)).groupTransformed)
        refuse('the shape sits in a rotated group');
      return b!;
    };
    const move = (id: string, b: Partial<Bounds>) => {
      const cur = boundsOf(id);
      const next = { ...cur, ...b };
      if (desc.kinds.get(id) === 'group' && (next.cx !== cur.cx || next.cy !== cur.cy))
        refuse('groups are only moved, not resized');
      ops.push({ op: 'setShapeBounds', id: model(id), ...b });
      ex.bounds.set(model(id), next);
    };
    const formatParas = (paras: string[]) => {
      for (const p of paras) {
        if (typoed.has(p)) refuse('its paragraph already had a typo fixed; run again');
        ex.formatted.add(p);
      }
    };
    const marginE = toEmu(desc.structure.rules.marginPt);
    switch (op.op) {
      case 'setBounds': {
        const b: Partial<Bounds> = {};
        if (op.x !== undefined) b.x = toEmu(op.x);
        if (op.y !== undefined) b.y = toEmu(op.y);
        if (op.w !== undefined) b.cx = toEmu(op.w);
        if (op.h !== undefined) b.cy = toEmu(op.h);
        move(op.id, b);
        break;
      }
      case 'snapToMargin': {
        const b = boundsOf(op.id);
        const W = deck.slideSize.cx;
        const H = deck.slideSize.cy;
        const at =
          op.edge === 'left'
            ? { x: marginE }
            : op.edge === 'right'
              ? { x: W - marginE - b.cx }
              : op.edge === 'top'
                ? { y: marginE }
                : { y: H - marginE - b.cy };
        move(op.id, at);
        break;
      }
      case 'alignShapes': {
        const [anchor, ...rest] = op.ids;
        const a = boundsOf(anchor!);
        for (const id of rest) {
          const b = boundsOf(id);
          const to =
            op.edge === 'left'
              ? { x: a.x }
              : op.edge === 'right'
                ? { x: a.x + a.cx - b.cx }
                : op.edge === 'centre'
                  ? { x: Math.round(a.x + a.cx / 2 - b.cx / 2) }
                  : op.edge === 'top'
                    ? { y: a.y }
                    : op.edge === 'bottom'
                      ? { y: a.y + a.cy - b.cy }
                      : { y: Math.round(a.y + a.cy / 2 - b.cy / 2) };
          if ((to.x ?? b.x) !== b.x || (to.y ?? b.y) !== b.y) move(id, to);
        }
        break;
      }
      case 'distribute': {
        const h = op.axis === 'horizontal';
        const list = op.ids
          .map((id) => ({ id, b: boundsOf(id) }))
          .sort((p, q) => (h ? p.b.x - q.b.x : p.b.y - q.b.y));
        const start = h ? list[0]!.b.x : list[0]!.b.y;
        const last = list[list.length - 1]!.b;
        const end = h ? last.x + last.cx : last.y + last.cy;
        const sum = list.reduce((s, x) => s + (h ? x.b.cx : x.b.cy), 0);
        const gap = (end - start - sum) / (list.length - 1);
        if (gap < 0) refuse('the shapes are too big to spread without overlapping');
        let at = start;
        for (const x of list) {
          const pos = Math.round(at);
          if (pos !== (h ? x.b.x : x.b.y)) move(x.id, h ? { x: pos } : { y: pos });
          at += (h ? x.b.cx : x.b.cy) + gap;
        }
        break;
      }
      case 'setFontSize': {
        const paras = parasOf(desc, op.id, op.para);
        formatParas(paras);
        for (const r of textRuns(deck, paras)) {
          const cur = deck.resolveRun(r).size.value;
          if (cur !== undefined && (op.size > cur * 2.5 || op.size < cur * 0.4))
            refuse(`${op.size} pt is too far from its ${cur} pt`);
          if (cur === op.size) continue;
          ops.push({ op: 'setFontSize', target: { kind: 'run', id: r }, size: op.size });
          ex.sizes.set(r, op.size);
        }
        break;
      }
      case 'setFont': {
        const paras = parasOf(desc, op.id, op.para);
        formatParas(paras);
        for (const r of textRuns(deck, paras)) {
          const rr = deck.resolveRun(r);
          if (rr.script !== 'Latn' || rr.fonts.latin.value === op.font) continue;
          ops.push({
            op: 'setFontRef',
            target: { kind: 'run', id: r },
            slot: 'latin',
            typeface: op.font,
          });
          ex.fonts.set(r, op.font);
        }
        break;
      }
      case 'setAlignment':
      case 'setParagraphSpacing':
      case 'setIndent': {
        for (const p of parasOf(desc, op.id, op.para)) {
          const props: ParaProps = {};
          if (op.op === 'setAlignment') props.alignment = ALIGN[op.align];
          if (op.op === 'setParagraphSpacing') {
            if (op.before !== undefined) props.spaceBefore = Math.round(op.before * 100) / 100;
            if (op.after !== undefined) props.spaceAfter = Math.round(op.after * 100) / 100;
            if (op.line !== undefined) props.lineSpacing = Math.round(op.line * 100);
          }
          if (op.op === 'setIndent') {
            props.marginLeft = toEmu(op.left);
            props.indent = -toEmu(op.hanging);
          }
          ops.push({ op: 'setParagraphFormat', paragraphId: p, ...props } as Operation);
          ex.paraProps.set(p, props);
        }
        break;
      }
      case 'setTextFit': {
        const id = model(op.id);
        if (op.fit === 'none') {
          ops.push({ op: 'setTextFit', id, fit: null });
          ex.fit.set(id, null);
          break;
        }
        const now = estimateFit(deck, id);
        if (!now || now.fits) refuse('the text already fits');
        const runs = textRuns(deck, desc.paragraphs.get(op.id) ?? []);
        let found: number | null = null;
        for (let s = 95; s >= 60; s -= 5) {
          const over = new Map(
            runs.map((r) => [r, { size: (deck.resolveRun(r).size.value ?? 18) * (s / 100) }]),
          );
          if (estimateFit(deck, id, { runs: over })?.fits) {
            found = s;
            break;
          }
        }
        if (found === null) refuse('even at 60 % the text would not fit');
        const fit: TextFit = { fontScale: found!, ...(found! < 90 ? { lnSpcReduction: 10 } : {}) };
        ops.push({ op: 'setTextFit', id, fit });
        ex.fit.set(id, fit);
        break;
      }
      case 'fixTypo': {
        const p = parasOf(desc, op.id, op.para)[0]!;
        if (this.formatted().has(p)) refuse('its paragraph was also reformatted; run again');
        const text = paraText(deck, p);
        const esc = op.old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'gu');
        const hits = [...text.matchAll(re)].map((m) => m.index);
        if (!hits.length) refuse(`"${op.old}" is not in that paragraph`);
        const next = text.replace(re, op.new);
        if (checkTokens(text, next)) refuse('it would change a number, date or link');
        for (const at of hits.reverse())
          ops.push({
            op: 'replaceInParagraph',
            paragraphId: p,
            start: at,
            end: at + op.old.length,
            text: op.new,
          });
        ex.text.set(p, next);
        break;
      }
      case 'setPictureFit': {
        const id = model(op.id);
        const analysis = analyseStretchedImages(deck, {}, new Set([id]));
        analysis.pictures = analysis.pictures.filter((p) => p.shapeId === id);
        const info = analysis.pictures[0];
        if (!info || info.status !== 'fix')
          refuse('the picture is not stretched (or cannot be measured)');
        const plan = planStretchedImages(analysis);
        ops.push(...plan.ops);
        for (const [k, v] of plan.expectedBounds) ex.bounds.set(k, v as Bounds);
        break;
      }
      case 'deleteEmptyShape': {
        const id = model(op.id);
        const shape = deck.getShape(id);
        const slide = deck.slides[shape.slideIndex - 1]!;
        if (animatedShapeIds(deck, slide.partName).has(shape.nvId)) refuse('it has an animation');
        ops.push({ op: 'deleteShape', id });
        ex.deleted.add(id);
        break;
      }
    }
    return { ops, expect: ex };
  }

  private expectations(): EditExpectations {
    const sizes = new Map<string, number>();
    const fonts = new Map<string, { latin: string }>();
    const bounds = new Map<string, Bounds>();
    const text = new Map<string, string>();
    const fit = new Map<string, TextFit | null>();
    const deleted = new Set<string>();
    for (const { expect: e } of this.accepted) {
      for (const [k, v] of e.sizes) sizes.set(k, v);
      for (const [k, v] of e.fonts) fonts.set(k, { latin: v });
      for (const [k, v] of e.bounds) bounds.set(k, v);
      for (const [k, v] of e.text) text.set(k, v);
      for (const [k, v] of e.fit) fit.set(k, v);
      for (const k of e.deleted) deleted.add(k);
    }
    const out: EditExpectations = {
      allowedParts: partSet(this.deck.slides.flatMap((s) => [s.partName])),
    };
    if (sizes.size) out.expectedSizes = sizes;
    if (fonts.size) out.expectedFonts = fonts;
    if (bounds.size) out.expectedBounds = bounds;
    if (text.size) out.expectedText = text;
    if (fit.size) out.expectedFit = fit;
    if (deleted.size) {
      out.deletedShapes = deleted;
      out.partMayGo = () => false;
    }
    return out;
  }

  private paraProps(): Map<string, ParaProps> {
    const m = new Map<string, ParaProps>();
    for (const { expect: e } of this.accepted)
      for (const [k, v] of e.paraProps) m.set(k, { ...m.get(k), ...v });
    return m;
  }

  /** Verifies, with paragraph format changes checked here (the verifier does not know them). */
  private check(bytes: Uint8Array): EditReport {
    const v = verifyEdit(this.input, bytes, this.expectations());
    const props = this.paraProps();
    const out = loadDeck(openPackage(bytes));
    const diffs = v.differences.filter((d) => {
      const want = props.get(d.where);
      if (d.kind !== 'property' || !want) return true;
      const key = Object.keys(want).find((k) => d.detail.startsWith(`${k} `));
      return !key;
    });
    for (const [pid, want] of props) {
      let rp;
      try {
        rp = out.resolveParagraph(pid);
      } catch {
        continue;
      }
      for (const [k, w] of Object.entries(want)) {
        const got = rp[k as keyof typeof rp] as { value?: unknown };
        const v2 = got.value as { unit?: string; value?: number } | number | string | undefined;
        const ok =
          k === 'lineSpacing'
            ? typeof v2 === 'object' &&
              v2?.unit === 'pct' &&
              Math.abs((v2.value ?? 0) * 100 - (w as number)) < 0.5
            : k === 'spaceBefore' || k === 'spaceAfter'
              ? typeof v2 === 'object' &&
                v2?.unit === 'pt' &&
                Math.abs((v2.value ?? 0) - (w as number)) < 0.01
              : v2 === w;
        if (!ok) diffs.push({ kind: 'property', where: pid, detail: `${k} is not ${String(w)}` });
      }
    }
    return { ...v, ok: diffs.length === 0, differences: diffs };
  }

  /**
   * Writes the output and verifies it against the original. Edits the verifier objects to are
   * undone (at most three passes); if it still objects, the output is the original unchanged and
   * every edit is reported as failed.
   */
  finish(): EditorResult {
    let bytes = this.session.write();
    let verify = this.check(bytes);
    for (let pass = 0; pass < 3 && !verify.ok; pass++) {
      const where = new Set(verify.differences.map((d) => d.where.split('/')[0]!));
      const bad = this.accepted.filter((a) => {
        const e = a.expect;
        const touched = [
          ...e.bounds.keys(),
          ...e.fit.keys(),
          ...e.deleted,
          ...[...e.sizes.keys(), ...e.fonts.keys(), ...e.text.keys(), ...e.paraProps.keys()],
        ].map((k) => k.split('/')[0]!);
        return touched.some((k) => where.has(k));
      });
      if (!bad.length) break;
      const undone = new Set(this.undo(bad.flatMap((a) => a.records)));
      for (const a of [...this.accepted]) {
        if (!bad.includes(a) && !a.records.some((r) => undone.has(r))) continue;
        this.accepted.splice(this.accepted.indexOf(a), 1);
        a.outcome.status = 'dropped';
        a.outcome.why = 'the final check found an unexpected change';
      }
      bytes = this.session.write();
      verify = this.check(bytes);
    }
    if (!verify.ok) {
      for (const a of this.accepted) {
        a.outcome.status = 'dropped';
        a.outcome.why = 'the final check failed, so the deck was left unchanged';
      }
      this.accepted.length = 0;
      this.session.undoAll();
      bytes = this.input.slice();
      verify = verifyEdit(this.input, bytes, { allowedParts: () => false });
    }
    const report: FixReport = { fixed: [], kept: [], unsure: [], notes: [] };
    for (const o of this.outcomes) {
      const item = {
        id: `slide:${o.slide}`,
        slide: o.slide,
        text: o.sentence,
        reason: o.op && typeof o.op === 'object' ? String(o.op.op) : 'edit',
      };
      if (o.status === 'applied')
        report.fixed.push({ ...item, detail: clip(o.op.reason ?? '', 160) });
      else report.unsure.push({ ...item, detail: `Not changed: ${o.why ?? 'refused'}` });
    }
    return {
      bytes,
      changes: [...this.session.changes()],
      verify,
      expectations: this.expectations(),
      report,
      outcomes: [...this.outcomes],
    };
  }
}

/** A plain sentence for one edit. */
export function sentenceOf(slide: number, op: EditOp, label: (id: string) => string): string {
  const at = `Slide ${slide}:`;
  const name = 'id' in op && typeof op.id === 'string' ? label(op.id) : '';
  switch (op?.op) {
    case 'setBounds':
      return `${at} moved or resized ${name}`;
    case 'snapToMargin':
      return `${at} lined ${name} up with the ${op.edge} margin`;
    case 'alignShapes':
      return `${at} aligned ${op.ids.length} shapes (${op.edge})`;
    case 'distribute':
      return `${at} spaced ${op.ids.length} shapes evenly`;
    case 'setFontSize':
      return `${at} text size ${op.size} pt in ${name}`;
    case 'setFont':
      return `${at} font ${op.font} in ${name}`;
    case 'setAlignment':
      return `${at} text aligned ${op.align} in ${name}`;
    case 'setParagraphSpacing':
      return `${at} paragraph spacing evened out in ${name}`;
    case 'setIndent':
      return `${at} indents evened out in ${name}`;
    case 'setTextFit':
      return op.fit === 'shrink'
        ? `${at} text in ${name} shrinks to fit its box`
        : `${at} shrink-to-fit turned off in ${name}`;
    case 'fixTypo':
      return `${at} spelling "${op.old}" corrected to "${op.new}"`;
    case 'setPictureFit':
      return `${at} picture ${name} back in proportion`;
    case 'deleteEmptyShape':
      return `${at} removed the empty ${name}`;
    default:
      return `${at} edit`;
  }
}

/** Applies checked edits per slide in one go (see `SlideEditor`). Never changes `input`. */
export function applyEdits(
  input: Uint8Array,
  edits: ReadonlyArray<{ slide: number; ops: readonly unknown[] }>,
): EditorResult {
  const editor = new SlideEditor(input);
  for (const e of edits) {
    if (!Number.isInteger(e.slide) || e.slide < 1 || e.slide > editor.deck.slides.length) continue;
    editor.apply(e.slide, e.ops);
  }
  return editor.finish();
}
