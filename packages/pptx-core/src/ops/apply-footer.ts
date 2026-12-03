import type { Deck } from '../model/deck.js';
import { readXfrm, xfrmElementOf } from '../model/geometry.js';
import { NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { pathOf } from '../model/font-origin.js';
import { elementOf } from '../model/shapes.js';
import type { PlaceholderType, Shape, Slide } from '../model/types.js';
import { serializeElement } from '../xml/serialize.js';
import type { XmlElement, XmlNode } from '../xml/tree.js';
import { removeShapes } from './apply-shape.js';
import { cloneElement, named, qname, Rec } from './kit.js';
import type { Applied } from './kit.js';
import type { Operation } from './types.js';

type FooterType = Extract<PlaceholderType, 'sldNum' | 'ftr' | 'dt'>;
const TYPES: FooterType[] = ['sldNum', 'ftr', 'dt'];
const NAMES: Record<FooterType, string> = {
  sldNum: 'Slide Number Placeholder',
  ftr: 'Footer Placeholder',
  dt: 'Date Placeholder',
};
const LABEL: Record<FooterType, string> = {
  sldNum: 'slide number',
  ftr: 'footer',
  dt: 'date',
};
/** `p:hf` attribute for each type. */
const HF: Record<FooterType, string> = { sldNum: 'sldNum', ftr: 'ftr', dt: 'dt' };
/** Child order of `p:sldMaster` after `p:hf`. */
const AFTER_HF = new Set(['txStyles', 'extLst']);

/** Default positions (fractions of the slide) when neither layout nor master has the placeholder. */
const FALLBACK: Record<FooterType, [number, number, number, number]> = {
  dt: [0.06875, 0.92685, 0.225, 0.05324],
  ftr: [0.33125, 0.92685, 0.3375, 0.05324],
  sldNum: [0.70625, 0.92685, 0.225, 0.05324],
};

const footerOf = (shapes: readonly Shape[], t: FooterType): Shape[] =>
  shapes.filter((s) => s.placeholder?.type === t);

/** Deterministic GUID-shaped field id (`a:fld@id`). */
function guid(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  let out = '';
  for (let round = 0; out.length < 32; round++) {
    for (const ch of `${seed}|${round}`) {
      h1 = Math.imul(h1 ^ ch.charCodeAt(0), 16777619) >>> 0;
      h2 = Math.imul(h2 ^ ch.charCodeAt(0), 2246822519) >>> 0;
    }
    out += (h1 ^ h2).toString(16).padStart(8, '0');
  }
  const x = out.toUpperCase();
  return `{${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-A${x.slice(17, 20)}-${x.slice(20, 32)}}`;
}

function isTitleSlide(deck: Deck, slide: Slide): boolean {
  if (slide.shapes.some((s) => s.placeholder?.type === 'ctrTitle')) return true;
  if (!slide.layoutPart) return false;
  const doc = deck.softXml(slide.layoutPart);
  return !!doc && nsView(doc).attr(doc.root, 'type') === 'title';
}

/** The layout (else master) placeholder a new footer element copies `idx`, `sz` and field from. */
function source(
  deck: Deck,
  slide: Slide,
  t: FooterType,
): { shape: Shape; part: string; fromMaster: boolean } | null {
  for (const [part, fromMaster] of [
    [slide.layoutPart, false],
    [slide.masterPart, true],
  ] as const) {
    if (!part || !deck.softXml(part)) continue;
    const s = footerOf(deck.partShapes(part), t)[0];
    if (s) return { shape: s, part, fromMaster };
  }
  return null;
}

interface Builder {
  p: (local: string, attrs?: Array<[string, string]>, children?: XmlNode[]) => XmlElement;
  a: (local: string, attrs?: Array<[string, string]>, children?: XmlNode[]) => XmlElement;
}

function builder(ns: NsView, at: XmlElement): Builder {
  const pp = qname(ns, at, NS.P, 'x', 'p').slice(0, -1);
  const ap = qname(ns, at, NS.A, 'x', 'a').slice(0, -1);
  return {
    p: (local, attrs = [], children = []) => named(pp + local, attrs, children),
    a: (local, attrs = [], children = []) => named(ap + local, attrs, children),
  };
}

const textNode = (v: string): XmlNode[] => (v === '' ? [] : [{ type: 'text', value: v }]);

/** The first `a:fld` of a placeholder in another part: its type and cached text. */
function fieldOf(s: Shape): { type: string; text: string } | null {
  const run = s.paragraphs.flatMap((p) => p.runs).find((r) => r.kind === 'field');
  if (!run) return null;
  return { type: run.fieldType ?? 'datetime1', text: run.text };
}

/** A new footer placeholder shape for a slide. */
function newPlaceholder(
  deck: Deck,
  b: Builder,
  slide: Slide,
  t: FooterType,
  id: number,
  text: string,
  notes: string[],
): XmlElement {
  const src = source(deck, slide, t);
  const ph: Array<[string, string]> = [['type', t]];
  if (src?.shape.placeholder?.sz) ph.push(['sz', src.shape.placeholder.sz]);
  if (src?.shape.placeholder?.idx !== null && src?.shape.placeholder?.idx !== undefined)
    ph.push(['idx', String(src.shape.placeholder.idx)]);
  const spPr: XmlNode[] = [];
  if (!src || src.fromMaster) {
    let box: [number, number, number, number];
    if (src) {
      const v = nsView(deck.pkg.getXml(src.part));
      const x = xfrmElementOf(v, elementOf.get(src.shape)!);
      const l = x ? readXfrm(v, x).local : null;
      box = l ? [l.off[0], l.off[1], l.ext[0], l.ext[1]] : [0, 0, 0, 0];
      notes.push(
        `Slide ${slide.index}: the layout has no ${LABEL[t]} placeholder; placed at the master position`,
      );
    } else {
      const { cx, cy } = deck.slideSize;
      const f = FALLBACK[t];
      box = [f[0] * cx, f[1] * cy, f[2] * cx, f[3] * cy].map(Math.round) as typeof box;
      notes.push(
        `Slide ${slide.index}: neither layout nor master has a ${LABEL[t]} placeholder; placed at a default position`,
      );
    }
    spPr.push(
      b.a(
        'xfrm',
        [],
        [
          b.a('off', [
            ['x', String(box[0])],
            ['y', String(box[1])],
          ]),
          b.a('ext', [
            ['cx', String(box[2])],
            ['cy', String(box[3])],
          ]),
        ],
      ),
    );
  }
  let content: XmlElement;
  const seed = `${slide.partName}|${t}|${id}`;
  if (t === 'ftr') content = b.a('r', [], [b.a('t', [], textNode(text))]);
  else if (t === 'sldNum')
    content = b.a(
      'fld',
      [
        ['id', guid(seed)],
        ['type', 'slidenum'],
      ],
      [b.a('t', [], textNode(String(slide.index)))],
    );
  else {
    const f = src ? fieldOf(src.shape) : null;
    content = b.a(
      'fld',
      [
        ['id', guid(seed)],
        ['type', f?.type ?? 'datetime1'],
      ],
      [b.a('t', [], textNode(f?.text ?? ''))],
    );
  }
  return b.p(
    'sp',
    [],
    [
      b.p(
        'nvSpPr',
        [],
        [
          b.p('cNvPr', [
            ['id', String(id)],
            ['name', `${NAMES[t]} ${id - 1}`],
          ]),
          b.p('cNvSpPr', [], [b.a('spLocks', [['noGrp', '1']])]),
          b.p('nvPr', [], [b.p('ph', ph)]),
        ],
      ),
      b.p('spPr', [], spPr),
      b.p('txBody', [], [b.a('bodyPr'), b.a('lstStyle'), b.a('p', [], [content])]),
    ],
  );
}

/** Sets the text of an existing footer placeholder (first paragraph's formatting kept). */
function setFooterText(rec: Rec, ns: NsView, b: Builder, sEl: XmlElement, text: string): boolean {
  let tx = ns.child(sEl, NS.P, 'txBody');
  if (!tx) {
    tx = b.p('txBody', [], [b.a('bodyPr'), b.a('lstStyle')]);
    rec.insert(sEl, tx);
  }
  const paras = ns.children(tx, NS.A, 'p');
  const current = paras.map((p) => ns.text(p)).join('\n');
  if (current === text && paras.length === 1) return false;
  const first = paras[0];
  const pPr = first && ns.child(first, NS.A, 'pPr');
  const run = first && ns.children(first, NS.A).find((c) => ['r', 'fld'].includes(ns.local(c)));
  const rPr = run && ns.child(run, NS.A, 'rPr');
  const p = b.a(
    'p',
    [],
    [
      ...(pPr ? [cloneElement(pPr)] : []),
      b.a('r', [], [...(rPr ? [cloneElement(rPr)] : []), b.a('t', [], textNode(text))]),
    ],
  );
  const children: XmlNode[] = [];
  let placed = false;
  for (const c of tx.children) {
    if (c.type === 'element' && paras.includes(c)) {
      if (!placed) children.push(p);
      placed = true;
    } else children.push(c);
  }
  if (!placed) children.push(p);
  rec.setChildren(tx, children);
  return true;
}

/** Largest `cNvPr@id` in a part. */
function maxId(ns: NsView, root: XmlElement): number {
  let max = 0;
  const walk = (e: XmlElement): void => {
    for (const c of e.children) {
      if (c.type !== 'element') continue;
      if (ns.local(c) === 'cNvPr') {
        const n = Number(ns.attr(c, 'id'));
        if (Number.isFinite(n) && n > max) max = n;
      }
      walk(c);
    }
  };
  walk(root);
  return max;
}

/** Adds, removes or updates slide numbers, footer text and dates; one change per edited part. */
export function applyFooterElements(
  deck: Deck,
  op: Extract<Operation, { op: 'setFooterElements' }>,
): Applied[] {
  const want: Partial<Record<FooterType, boolean>> = {};
  if (op.slideNumber !== undefined) want.sldNum = op.slideNumber;
  if (op.footerText !== undefined) want.ftr = op.footerText !== null;
  if (op.date !== undefined) want.dt = op.date;
  const chosen = new Set(op.slides);
  /** Placeholder types present on each slide after the change (by slide index). */
  const after = new Map<number, Set<FooterType>>();
  const out: Applied[] = [];
  for (const slide of deck.slides) {
    const has = new Set(TYPES.filter((t) => footerOf(slide.shapes, t).length > 0));
    after.set(slide.index, has);
    if (!chosen.has(slide.index)) continue;
    const title = isTitleSlide(deck, slide);
    const doc = deck.pkg.getXml(slide.partName);
    const ns = nsView(doc);
    const cSld = ns.child(doc.root, NS.P, 'cSld');
    const spTree = cSld && ns.child(cSld, NS.P, 'spTree');
    if (!spTree) continue;
    const b = builder(ns, spTree);
    const rec = new Rec();
    const notes: string[] = [];
    const done: string[] = [];
    const removed: Shape[] = [];
    const added: XmlElement[] = [];
    const changed: XmlElement[] = [];
    let nextId = maxId(ns, doc.root);
    for (const t of TYPES) {
      const w = want[t];
      if (w === undefined) continue;
      const existing = footerOf(slide.shapes, t);
      if (!w) {
        if (existing.length) {
          removed.push(...existing);
          has.delete(t);
          done.push(`removed ${LABEL[t]}`);
        }
        continue;
      }
      if (existing.length) {
        if (t === 'ftr') {
          const sEl = elementOf.get(existing[0]!)!;
          if (setFooterText(rec, ns, b, sEl, op.footerText!)) {
            changed.push(sEl);
            done.push('footer text set');
          }
        }
        continue;
      }
      if (title && op.skipTitleSlides) continue;
      const sp = newPlaceholder(deck, b, slide, t, ++nextId, op.footerText ?? '', notes);
      const ext = ns.child(spTree, NS.P, 'extLst');
      rec.insert(spTree, sp, ext ? spTree.children.indexOf(ext) : undefined);
      added.push(sp);
      has.add(t);
      done.push(`added ${LABEL[t]}`);
    }
    const removal = removed.length ? removeShapes(rec, ns, doc, removed) : null;
    if (!rec.steps.length) continue;
    out.push({
      part: slide.partName,
      doc,
      el: spTree,
      path: pathOf(doc, spTree)!,
      before: spTree,
      beforeXml: (removal?.removedXml ?? '') + changed.map((e) => serializeElement(e)).join(''),
      afterXml: [...added, ...changed].map((e) => serializeElement(e)).join(''),
      summary: `Slide ${slide.index}: ${done.join(', ')}`,
      undo: rec.done(),
      targets: removed.map((s) => s.id),
      notes: [...notes, ...(removal?.notes ?? [])],
      droppedRels: removal?.rels ?? [],
    });
  }
  // header/footer flags of each master follow what its slides now show
  const masters = new Set(deck.slides.filter((s) => chosen.has(s.index)).map((s) => s.masterPart));
  for (const master of masters) {
    if (!master || !deck.softXml(master)) continue;
    const doc = deck.pkg.getXml(master);
    const ns = nsView(doc);
    const shown = (t: FooterType): boolean =>
      deck.slides.some((s) => s.masterPart === master && after.get(s.index)!.has(t));
    let hf = ns.child(doc.root, NS.P, 'hf');
    const before = hf ? cloneElement(hf) : null;
    const rec = new Rec();
    if (!hf) {
      if (!TYPES.some((t) => want[t] !== undefined && shown(t))) continue;
      const attrs: Array<[string, string]> = [['hdr', '0']];
      for (const t of TYPES) if (!shown(t)) attrs.push([HF[t], '0']);
      hf = builder(ns, doc.root).p('hf', attrs);
      const at = doc.root.children.findIndex(
        (c) => c.type === 'element' && ns.uri(c) === NS.P && AFTER_HF.has(ns.local(c)),
      );
      rec.insert(doc.root, hf, at < 0 ? undefined : at);
    } else
      for (const t of TYPES)
        if (want[t] !== undefined) rec.attr(hf, HF[t], shown(t) ? undefined : '0');
    if (!rec.steps.length) continue;
    out.push({
      part: master,
      doc,
      el: hf,
      before: before ?? hf,
      beforeXml: before ? serializeElement(before) : '',
      summary: `Slide master ${master}: header/footer settings updated`,
      undo: rec.done(),
      targets: [],
    });
  }
  return out;
}
