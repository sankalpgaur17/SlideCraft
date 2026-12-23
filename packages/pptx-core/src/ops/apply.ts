import { ErrorCode, PptxError } from '../errors.js';
import type { Deck } from '../model/deck.js';
import { elementAtPath } from '../model/font-origin.js';
import { parseId } from '../model/ids.js';
import { NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { elementOf } from '../model/shapes.js';
import type { XmlElement } from '../xml/tree.js';
import {
  attrsStep,
  cloneElement,
  commit,
  commitLocal,
  fail,
  insertOrdered,
  newChild,
  OWNER_LABEL,
  recordInsert,
  RPR_ORDER,
  setAttr,
  xmlOf,
} from './kit.js';
import type { Applied, UndoStep } from './kit.js';
import { applyFooterElements } from './apply-footer.js';
import { applyColour, applyDeleteShape, applyPictureFit, applyShapeBounds } from './apply-shape.js';
import { applyMergeTextBoxes, applySetPlaceholder, applySlideSize } from './apply-layout.js';
import {
  applyAltText,
  applyFontSize,
  applyLang,
  applyRunStyle,
  applyTableHeader,
  applyReplaceInParagraph,
  applyReplaceInPartParagraph,
  applyReplaceText,
} from './apply-text.js';
import { applyThemeColours } from './apply-theme.js';
import {
  applyParagraphRtl,
  applyParagraphProps,
  applyReplaceParagraphText,
  applyTextFit,
} from './apply-ai.js';
import { applyNotes } from './apply-notes.js';
import { applyCreateChart } from './apply-chart.js';
import { applyAddShapes } from './apply-draw.js';
import { applyAddPicture } from './apply-picture.js';
import { applyParagraphFormat } from './apply-paragraph.js';
import type { FontCollection, FontSlot, FontTarget, Operation } from './types.js';

const SLOT_LOCAL: Record<FontSlot, string> = {
  latin: 'latin',
  eastAsian: 'ea',
  complexScript: 'cs',
};
const THEME_REF = /^\+(mj|mn)-(lt|ea|cs)$/;

/** Child order inside a font collection (`a:majorFont`, `a:minorFont`, table style `a:font`). */
const COLLECTION_ORDER = new Map<string, number>([
  ['latin', 0],
  ['ea', 1],
  ['cs', 2],
  ['font', 3],
  ['extLst', 4],
]);

/** Sets `<slot typeface>` inside a holder, inserting the slot element in order when missing. */
function setSlot(
  ns: NsView,
  holder: XmlElement,
  local: string,
  face: string,
  order: Map<string, number>,
): { from: string | undefined; undo: UndoStep } {
  const existing = holder.children.find(
    (c): c is XmlElement => c.type === 'element' && ns.uri(c) === NS.A && ns.local(c) === local,
  );
  if (existing) {
    const undo = attrsStep(existing);
    const from = ns.attr(existing, 'typeface');
    setAttr(existing, 'typeface', face);
    return { from, undo };
  }
  const undo = insertOrdered(ns, holder, newChild(holder, local, [['typeface', face]]), order);
  return { from: undefined, undo };
}

const describeFace = (face: string): string => {
  const m = THEME_REF.exec(face);
  if (!m) return face;
  return `${face} (${m[1] === 'mj' ? 'heading' : 'body'} theme font)`;
};
const SLOT_LABEL: Record<FontSlot, string> = {
  latin: 'Latin',
  eastAsian: 'East Asian',
  complexScript: 'complex script',
};
const change = (from: string | undefined, to: string): string =>
  `${from ? `${describeFace(from)} → ` : ''}${describeFace(to)}`;

function applyRunFont(
  deck: Deck,
  op: Extract<Operation, { op: 'setFontRef' }>,
  id: string,
): Applied {
  const parsed = parseId(id);
  let run;
  try {
    run = deck.getRun(id);
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    return fail(ErrorCode.OP_TARGET_NOT_FOUND, `No run with id "${id}"`, { id });
  }
  if (run.kind === 'break') fail(ErrorCode.OP_INVALID, `Run ${id} is a line break`, { id });
  const part = deck.slides[parsed!.slideIndex - 1]!.partName;
  const doc = deck.pkg.getXml(part);
  const ns = nsView(doc);
  const r = elementOf.get(run)!;
  const rPr = ns.child(r, NS.A, 'rPr');
  const el = rPr ?? r;
  const before = cloneElement(el);
  let from: string | undefined;
  let undo: UndoStep;
  if (rPr) ({ from, undo } = setSlot(ns, rPr, SLOT_LOCAL[op.slot], op.typeface, RPR_ORDER));
  else {
    const created = newChild(r, 'rPr', []);
    created.children.push(newChild(r, SLOT_LOCAL[op.slot], [['typeface', op.typeface]]));
    created.selfClosing = false;
    undo = recordInsert(r, created);
    r.children.unshift(created);
    r.selfClosing = false;
  }
  const summary = `Slide ${parsed!.slideIndex} run ${id}: ${SLOT_LABEL[op.slot]} font ${change(from, op.typeface)}`;
  return { part, doc, el, before, summary, undo, local: r };
}

const HOLDERS = new Set(['rPr', 'defRPr', 'font', 'fontRef']);

function applyLevelFont(deck: Deck, op: Extract<Operation, { op: 'setFontRef' }>): Applied {
  const t = op.target as Extract<FontTarget, { kind: 'level' }>;
  const doc = xmlOf(deck, t.part);
  const ns = nsView(doc);
  const el = elementAtPath(doc, t.path);
  if (!el || ns.uri(el) !== NS.A || !HOLDERS.has(ns.local(el)))
    fail(ErrorCode.OP_TARGET_NOT_FOUND, `No font holder at ${t.part} [${t.path.join(',')}]`, {
      part: t.part,
      path: t.path,
    });
  const holder = el!;
  const before = cloneElement(holder);
  const where = `${OWNER_LABEL[t.owner]}${t.level === null ? '' : ` level ${t.level + 1}`} (${t.part})`;
  if (ns.local(holder) === 'fontRef') {
    const m = THEME_REF.exec(op.typeface);
    if (!m)
      fail(
        ErrorCode.OP_INVALID,
        'A shape style font reference takes only theme references (+mj-*, +mn-*); target the run instead',
        { typeface: op.typeface },
      );
    const idx = m![1] === 'mj' ? 'major' : 'minor';
    const undo = attrsStep(holder);
    const from = ns.attr(holder, 'idx');
    setAttr(holder, 'idx', idx);
    const summary = `${where}: font ${from ?? 'none'} → ${idx} (${idx === 'major' ? 'heading' : 'body'} theme font)`;
    return { part: t.part, doc, el: holder, before, summary, undo };
  }
  const order = ns.local(holder) === 'font' ? COLLECTION_ORDER : RPR_ORDER;
  const { from, undo } = setSlot(ns, holder, SLOT_LOCAL[op.slot], op.typeface, order);
  const summary = `${where}: ${SLOT_LABEL[op.slot]} font ${change(from, op.typeface)}`;
  return { part: t.part, doc, el: holder, before, summary, undo };
}

function themeCollection(deck: Deck, part: string, collection: FontCollection) {
  const doc = xmlOf(deck, part);
  const ns = nsView(doc);
  const path = ['themeElements', 'fontScheme', collection === 'major' ? 'majorFont' : 'minorFont'];
  let el: XmlElement | undefined = ns.is(doc.root, NS.A, 'theme') ? doc.root : undefined;
  for (const local of path) el = el && ns.child(el, NS.A, local);
  if (!el)
    fail(ErrorCode.OP_TARGET_NOT_FOUND, `Theme ${part} has no ${collection} font collection`, {
      part,
    });
  return { doc, ns, coll: el! };
}

const COLL_LABEL = { major: 'heading', minor: 'body' } as const;

function applyThemeFont(deck: Deck, op: Extract<Operation, { op: 'setThemeFont' }>): Applied {
  const { doc, ns, coll } = themeCollection(deck, op.theme, op.collection);
  const local = SLOT_LOCAL[op.slot];
  const slotEl = ns.child(coll, NS.A, local);
  const el = slotEl ?? coll;
  const before = cloneElement(el);
  const { from, undo } = setSlot(ns, coll, local, op.typeface, COLLECTION_ORDER);
  const summary = `Theme ${COLL_LABEL[op.collection]} ${SLOT_LABEL[op.slot]} font ${change(from || '(empty)', op.typeface)}`;
  return { part: op.theme, doc, el, before, summary, undo };
}

function applyThemeScriptFont(
  deck: Deck,
  op: Extract<Operation, { op: 'setThemeScriptFont' }>,
): Applied {
  const { doc, ns, coll } = themeCollection(deck, op.theme, op.collection);
  const entry = ns.children(coll, NS.A, 'font').find((f) => ns.attr(f, 'script') === op.script);
  const el = entry ?? coll;
  const before = cloneElement(el);
  let from: string | undefined;
  let undo: UndoStep;
  if (entry) {
    undo = attrsStep(entry);
    from = ns.attr(entry, 'typeface');
    setAttr(entry, 'typeface', op.typeface);
  } else {
    const font = newChild(coll, 'font', [
      ['script', op.script],
      ['typeface', op.typeface],
    ]);
    undo = insertOrdered(ns, coll, font, COLLECTION_ORDER);
  }
  const summary = `Theme ${COLL_LABEL[op.collection]} font for ${op.script} script ${change(from, op.typeface)}`;
  return { part: op.theme, doc, el, before, summary, undo };
}

/**
 * Applies one validated operation to the deck's XML in place, marks the part dirty and
 * invalidates the deck's caches for it.
 */
export function applyOperation(deck: Deck, op: Operation): Applied[] {
  const list = dispatch(deck, op);
  for (const a of list)
    if (a.local) commitLocal(deck, a.part, a.doc, a.local, a.runsOf);
    else commit(deck, a.part, a.doc);
  return list;
}

function dispatch(deck: Deck, op: Operation): Applied[] {
  switch (op.op) {
    case 'setFontRef':
      return [
        op.target.kind === 'run' ? applyRunFont(deck, op, op.target.id) : applyLevelFont(deck, op),
      ];
    case 'setThemeFont':
      return [applyThemeFont(deck, op)];
    case 'setThemeScriptFont':
      return [applyThemeScriptFont(deck, op)];
    case 'setFontSize':
      return [applyFontSize(deck, op)];
    case 'setColour':
      return [applyColour(deck, op)];
    case 'setThemeColours':
      return [applyThemeColours(deck, op)];
    case 'setShapeBounds':
      return [applyShapeBounds(deck, op)];
    case 'setPictureFit':
      return [applyPictureFit(deck, op)];
    case 'replaceText':
      return [applyReplaceText(deck, op)];
    case 'replaceInParagraph':
      return [applyReplaceInParagraph(deck, op)];
    case 'replaceInPartParagraph':
      return [applyReplaceInPartParagraph(deck, op)];
    case 'setAltText':
      return [applyAltText(deck, op)];
    case 'setParagraphFormat':
      return [applyParagraphFormat(deck, op)];
    case 'deleteShape':
      return [applyDeleteShape(deck, op)];
    case 'setFooterElements':
      return applyFooterElements(deck, op);
    case 'setSlideSize':
      return applySlideSize(deck, op);
    case 'setPlaceholder':
      return [applySetPlaceholder(deck, op)];
    case 'mergeTextBoxes':
      return [applyMergeTextBoxes(deck, op)];
    case 'setLang':
      return [applyLang(deck, op)];
    case 'setRunStyle':
      return [applyRunStyle(deck, op)];
    case 'setTableHeader':
      return [applyTableHeader(deck, op)];
    case 'setNotes':
      return applyNotes(deck, op);
    case 'replaceParagraphText':
      return [applyReplaceParagraphText(deck, op)];
    case 'setTextFit':
      return [applyTextFit(deck, op)];
    case 'setParagraphRtl':
      return [applyParagraphRtl(deck, op)];
    case 'setParagraphProps':
      return [applyParagraphProps(deck, op)];
    case 'createChart':
      return [applyCreateChart(deck, op)];
    case 'addShapes':
      return [applyAddShapes(deck, op)];
    case 'addPicture':
      return [applyAddPicture(deck, op)];
  }
}

export { anchorsOf, commit, commitLocal, undoStep } from './kit.js';
export type { Applied, UndoStep } from './kit.js';
