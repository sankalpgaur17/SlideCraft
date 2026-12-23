import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import { elementOf } from '../model/shapes.js';
import type { Shape } from '../model/types.js';
import type { XmlElement } from '../xml/tree.js';
import type { DrawColour, DrawShape } from './types.js';

/** Shapes an edit was expected to draw on one slide (`addShapes`), in order. */
export interface DrawExpect {
  group: { name: string; altText?: string } | null;
  shapes: readonly DrawShape[];
  /** A picture added with `addPicture` (then `group` is null and `shapes` empty). */
  picture?: PictureExpect;
}

/** A picture an edit was expected to add (`addPicture`). */
export interface PictureExpect {
  name: string;
  altText: string;
  bounds: { x: number; y: number; cx: number; cy: number };
  /** The image bytes; the output's media part must hold exactly these. */
  bytes: Uint8Array;
  /** Opacity percent (omitted or 100: opaque). */
  opacity?: number;
}

interface Diff {
  kind: 'shapes' | 'geometry' | 'text' | 'property';
  where: string;
  detail: string;
}

const localId = (id: string): string => id.replace(/^s\d+-/, '');

/** Top-level shapes of slide `ib` in `b` whose id slide `ia` of `a` does not have (at any depth). */
export function newTopShapes(
  a: Deck,
  b: Deck,
  ia: number,
  ib: number,
  existing?: ReadonlySet<string>,
): Shape[] {
  const ids = new Set<string>();
  const walk = (list: readonly Shape[]): void => {
    for (const s of list) {
      ids.add(localId(s.id));
      walk(s.children);
    }
  };
  if (existing) for (const id of existing) ids.add(localId(id));
  else walk(a.slides[ia - 1]?.shapes ?? []);
  return (b.slides[ib - 1]?.shapes ?? []).filter((s) => !ids.has(localId(s.id)));
}

const textOf = (s: Shape): string[] => s.paragraphs.map((p) => p.runs.map((r) => r.text).join(''));

function colourKey(v: ReturnType<typeof nsView>, el: XmlElement | undefined): string | null {
  if (!el) return null;
  const clr = v.child(el, NS.A, 'schemeClr');
  if (!clr) return null;
  const mod = (local: string): string => {
    const m = v.child(clr, NS.A, local);
    return m ? `${local}=${v.attr(m, 'val')}` : '';
  };
  return [v.attr(clr, 'val'), mod('lumMod'), mod('lumOff'), mod('alpha')].filter(Boolean).join(' ');
}

const pct = (n: number | undefined): string | undefined =>
  n === undefined ? undefined : String(Math.round(n * 1000));
const wantKey = (c: DrawColour | null | undefined): string | null =>
  c
    ? [
        c.scheme,
        c.lumMod !== undefined ? `lumMod=${pct(c.lumMod)}` : '',
        c.lumOff !== undefined ? `lumOff=${pct(c.lumOff)}` : '',
        c.alpha !== undefined ? `alpha=${pct(c.alpha)}` : '',
      ]
        .filter(Boolean)
        .join(' ')
    : null;

function checkShape(diffs: Diff[], b: Deck, s: Shape, want: DrawShape): void {
  const kind = want.geometry === 'line' ? 'connector' : 'shape';
  if (s.kind !== kind) {
    diffs.push({ kind: 'shapes', where: s.id, detail: `drawn as ${s.kind} (expected ${kind})` });
    return;
  }
  if (s.name !== want.name)
    diffs.push({
      kind: 'property',
      where: s.id,
      detail: `name "${s.name}" (expected "${want.name}")`,
    });
  const got = b.resolveShape(s.id).bounds.value;
  if (!got || (['x', 'y', 'cx', 'cy'] as const).some((k) => Math.abs(got[k] - want.bounds[k]) > 1))
    diffs.push({
      kind: 'geometry',
      where: s.id,
      detail: `bounds ${JSON.stringify(got)} (expected ${JSON.stringify(want.bounds)})`,
    });
  const el = elementOf.get(s);
  if (el) {
    const v = nsView(b.pkg.getXml(b.slides[s.slideIndex - 1]!.partName));
    const spPr = v.child(el, NS.P, 'spPr');
    const geom = spPr && v.child(spPr, NS.A, 'prstGeom');
    const prst = geom ? v.attr(geom, 'prst') : undefined;
    const wantPrst = want.geometry === 'textBox' ? 'rect' : want.geometry;
    if (prst !== wantPrst)
      diffs.push({ kind: 'geometry', where: s.id, detail: `shape ${prst} (expected ${wantPrst})` });
    if (want.geometry !== 'line') {
      const fill = colourKey(v, spPr && v.child(spPr, NS.A, 'solidFill'));
      if (fill !== wantKey(want.fill))
        diffs.push({
          kind: 'property',
          where: s.id,
          detail: `fill ${fill ?? 'none'} (expected ${wantKey(want.fill) ?? 'none'})`,
        });
    }
  }
  const wantText = (want.text?.paragraphs ?? []).map((p) => p.text);
  const gotText = textOf(s);
  const empty = (t: string[]) => t.every((x) => x === '');
  if (
    !(empty(wantText) && empty(gotText)) &&
    JSON.stringify(gotText) !== JSON.stringify(wantText)
  ) {
    diffs.push({
      kind: 'text',
      where: s.id,
      detail: `text ${JSON.stringify(gotText)} (expected ${JSON.stringify(wantText)})`,
    });
    return;
  }
  // sizes and weights, as the fit check measured them
  s.paragraphs.forEach((p, i) => {
    const w = want.text?.paragraphs[i];
    if (!w) return;
    for (const r of p.runs) {
      if (r.kind !== 'text' || r.text === '') continue;
      const x = b.resolveRun(r.id);
      if (x.size.value !== w.size || (x.bold.value ?? false) !== (w.bold ?? false))
        diffs.push({
          kind: 'property',
          where: r.id,
          detail: `size ${x.size.value} bold ${x.bold.value} (expected ${w.size} ${w.bold ?? false})`,
        });
    }
  });
}

function checkPicture(diffs: Diff[], b: Deck, s: Shape, want: PictureExpect): void {
  if (s.kind !== 'picture') {
    diffs.push({ kind: 'shapes', where: s.id, detail: `drawn as ${s.kind} (expected picture)` });
    return;
  }
  if (s.name !== want.name || (s.altText ?? '') !== want.altText)
    diffs.push({
      kind: 'property',
      where: s.id,
      detail: `name/alt text "${s.name}" / ${JSON.stringify(s.altText)} (expected "${want.name}" / ${JSON.stringify(want.altText)})`,
    });
  const got = b.resolveShape(s.id).bounds.value;
  if (!got || (['x', 'y', 'cx', 'cy'] as const).some((k) => Math.abs(got[k] - want.bounds[k]) > 1))
    diffs.push({
      kind: 'geometry',
      where: s.id,
      detail: `bounds ${JSON.stringify(got)} (expected ${JSON.stringify(want.bounds)})`,
    });
  const info = b.pictureInfo(s.id);
  const part = info?.imagePart;
  const bytes = part ? b.pkg.getBytes(part) : null;
  if (!bytes || bytes.length !== want.bytes.length || bytes.some((x, i) => x !== want.bytes[i]))
    diffs.push({ kind: 'property', where: s.id, detail: 'the picture holds different image data' });
  const el = elementOf.get(s);
  if (el) {
    const v = nsView(b.pkg.getXml(b.slides[s.slideIndex - 1]!.partName));
    const bf = v.child(el, NS.P, 'blipFill');
    const blip = bf && v.child(bf, NS.A, 'blip');
    const mod = blip && v.child(blip, NS.A, 'alphaModFix');
    const amt = mod ? Number(v.attr(mod, 'amt')) / 1000 : 100;
    if (Math.abs(amt - (want.opacity ?? 100)) > 0.5)
      diffs.push({
        kind: 'property',
        where: s.id,
        detail: `opacity ${amt}% (expected ${want.opacity ?? 100}%)`,
      });
  }
}

/**
 * Checks the shapes drawn on slide `ib` of `b` (new since slide `ia` of `a`) against what was
 * expected, in order: one group per grouped draw (name, alt text, children in order), each shape
 * its preset, place, fill and exact text at the expected size. Returns the ids of every new
 * shape (descendants included), which the slide comparison then leaves out.
 */
export function checkAddedShapes(
  diffs: { push(d: Diff): unknown },
  a: Deck,
  b: Deck,
  ia: number,
  ib: number,
  expected: readonly DrawExpect[],
  /** Ids of `a`'s slide `ia` that the output slide may still have (default: all of them). */
  existing?: ReadonlySet<string>,
): Set<string> {
  const out = new Set<string>();
  const list: Diff[] = [];
  const added = newTopShapes(a, b, ia, ib, existing);
  const walk = (ss: readonly Shape[]): void => {
    for (const s of ss) {
      out.add(s.id);
      walk(s.children);
    }
  };
  walk(added);
  type Want =
    | { kind: 'group'; group: { name: string; altText?: string }; shapes: readonly DrawShape[] }
    | { kind: 'shape'; shape: DrawShape }
    | { kind: 'picture'; picture: PictureExpect };
  const want: Want[] = expected.flatMap((e): Want[] =>
    e.picture
      ? [{ kind: 'picture', picture: e.picture }]
      : e.group
        ? [{ kind: 'group', group: e.group, shapes: e.shapes }]
        : e.shapes.map((shape) => ({ kind: 'shape', shape })),
  );
  if (added.length !== want.length) {
    diffs.push({
      kind: 'shapes',
      where: `slide ${ib}`,
      detail: `${added.length} shapes added (expected ${want.length})`,
    });
    return out;
  }
  want.forEach((w, i) => {
    const s = added[i]!;
    if (w.kind === 'shape') {
      checkShape(list, b, s, w.shape);
      return;
    }
    if (w.kind === 'picture') {
      checkPicture(list, b, s, w.picture);
      return;
    }
    if (s.kind !== 'group' || s.name !== w.group.name) {
      list.push({ kind: 'shapes', where: s.id, detail: `expected the group "${w.group.name}"` });
      return;
    }
    if ((s.altText ?? undefined) !== w.group.altText)
      list.push({ kind: 'text', where: s.id, detail: `alt text ${JSON.stringify(s.altText)}` });
    if (s.children.length !== w.shapes.length) {
      list.push({
        kind: 'shapes',
        where: s.id,
        detail: `${s.children.length} shapes in the group (expected ${w.shapes.length})`,
      });
      return;
    }
    s.children.forEach((c, j) => checkShape(list, b, c, w.shapes[j]!));
  });
  for (const d of list) diffs.push(d);
  return out;
}
