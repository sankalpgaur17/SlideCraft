import { ErrorCode } from '../errors.js';
import { addPart, addRelationship, dropPart, removeRelationship, setPartXml } from '../internal.js';
import { esc, GROUP, NOTES_MASTER, NSDECL, THEME } from '../create/picture-deck.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { notesPartOf } from '../model/part-text.js';
import { REL_TYPE } from '../model/presentation.js';
import { relativeTarget } from '../structure/media.js';
import { parseXml } from '../xml/parse.js';
import { serializeElement } from '../xml/serialize.js';
import type { XmlDocument, XmlElement, XmlNode } from '../xml/tree.js';
import { cloneElement, fail, named, qname, Rec, xmlOf } from './kit.js';
import type { Applied, UndoStep } from './kit.js';
import type { Operation } from './types.js';

const PML = 'application/vnd.openxmlformats-officedocument.presentationml';
export const NOTES_SLIDE_CT = `${PML}.notesSlide+xml`;
export const NOTES_MASTER_CT = `${PML}.notesMaster+xml`;
const THEME_CT = 'application/vnd.openxmlformats-officedocument.theme+xml';
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Notes masters this module created (their roots), so notes using them undo together. */
const createdMasters = new WeakSet<XmlElement>();

type SetNotes = Extract<Operation, { op: 'setNotes' }>;

/** The body placeholders (`p:ph type="body"`) of a notes page, outside nested bodies. */
export function notesBodies(v: NsView, root: XmlElement): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (e: XmlElement): void => {
    for (const c of v.children(e)) {
      if (v.is(c, NS.P, 'sp')) {
        const nv = v.child(c, NS.P, 'nvSpPr');
        const nvPr = nv && v.child(nv, NS.P, 'nvPr');
        const ph = nvPr && v.child(nvPr, NS.P, 'ph');
        if (ph && v.attr(ph, 'type') === 'body') {
          out.push(c);
          continue;
        }
      }
      walk(c);
    }
  };
  walk(root);
  return out;
}

const lines = (text: string): string[] => text.split('\n');

function withLang(rPr: XmlElement, lang: string | undefined): XmlElement {
  const copy = cloneElement(rPr);
  copy.attrs = copy.attrs.filter(([k]) => k !== 'err' && k !== 'dirty');
  if (lang !== undefined) {
    const a = copy.attrs.find(([k]) => k === 'lang');
    if (a) a[1] = lang;
    else copy.attrs.unshift(['lang', lang]);
  }
  return copy;
}

/** New notes paragraphs formatted like the notes' first text (or plain, with `lang`). */
function notesParagraphs(
  v: NsView,
  txBody: XmlElement,
  text: string,
  lang: string | undefined,
): XmlElement[] {
  const ps = v.children(txBody, NS.A, 'p');
  const tpl = ps.find((p) => v.child(p, NS.A, 'r')) ?? ps[0];
  const pPr = tpl && v.child(tpl, NS.A, 'pPr');
  const r = tpl && v.child(tpl, NS.A, 'r');
  const rPr = r && v.child(r, NS.A, 'rPr');
  const end = tpl && v.child(tpl, NS.A, 'endParaRPr');
  const a = (local: string, attrs: Array<[string, string]> = [], kids: XmlNode[] = []) =>
    named(qname(v, txBody, NS.A, local, 'a'), attrs, kids);
  const runProps = (): XmlElement | undefined =>
    rPr ? withLang(rPr, lang) : lang !== undefined ? a('rPr', [['lang', lang]]) : undefined;
  return lines(text).map((line) => {
    const kids: XmlNode[] = [];
    if (pPr) kids.push(cloneElement(pPr));
    if (line !== '') {
      const props = runProps();
      const t = a('t', [], [{ type: 'text', value: line }]);
      kids.push(a('r', [], props ? [props, t] : [t]));
    }
    if (end) kids.push(withLang(end, lang));
    else if (line === '' && lang !== undefined) kids.push(a('endParaRPr', [['lang', lang]]));
    return a('p', [], kids);
  });
}

const describe = (slide: number, text: string, verb: string): string =>
  text === ''
    ? `Slide ${slide} notes: ${verb === 'created' ? 'created (empty)' : 'cleared'}`
    : `Slide ${slide} notes: ${verb} (${lines(text).length} paragraph${lines(text).length === 1 ? '' : 's'})`;

/** Replaces the text of an existing notes page, keeping its placeholders and formatting. */
function replaceNotes(deck: Deck, op: SetNotes, part: string): Applied {
  const doc = xmlOf(deck, part);
  const v = nsView(doc);
  const bodies = notesBodies(v, doc.root);
  if (bodies.length > 1)
    fail(ErrorCode.OP_INVALID, `Slide ${op.slide} notes have more than one notes body`, {
      part,
    });
  const rec = new Rec();
  let sp = bodies[0];
  const before = sp ? cloneElement(sp) : undefined;
  const p = (
    local: string,
    at: XmlElement,
    attrs: Array<[string, string]> = [],
    kids: XmlNode[] = [],
  ) => named(qname(v, at, NS.P, local, 'p'), attrs, kids);
  const a = (
    local: string,
    at: XmlElement,
    attrs: Array<[string, string]> = [],
    kids: XmlNode[] = [],
  ) => named(qname(v, at, NS.A, local, 'a'), attrs, kids);
  if (!sp) {
    const cSld = v.child(doc.root, NS.P, 'cSld');
    const tree = cSld && v.child(cSld, NS.P, 'spTree');
    if (!tree)
      return fail(ErrorCode.OP_INVALID, `Slide ${op.slide} notes have no shape tree`, { part });
    let max = 0;
    const scan = (e: XmlElement): void => {
      if (v.is(e, NS.P, 'cNvPr')) max = Math.max(max, Number(v.attr(e, 'id')) || 0);
      for (const c of v.children(e)) scan(c);
    };
    scan(tree);
    const body = a('bodyPr', tree);
    sp = p(
      'sp',
      tree,
      [],
      [
        p(
          'nvSpPr',
          tree,
          [],
          [
            p('cNvPr', tree, [
              ['id', String(max + 1)],
              ['name', 'Notes Placeholder'],
            ]),
            p('cNvSpPr', tree, [], [a('spLocks', tree, [['noGrp', '1']])]),
            p(
              'nvPr',
              tree,
              [],
              [
                p('ph', tree, [
                  ['type', 'body'],
                  ['idx', '1'],
                ]),
              ],
            ),
          ],
        ),
        p('spPr', tree),
        p('txBody', tree, [], [body, a('lstStyle', tree)]),
      ],
    );
    // before the tree's extLst, if any (schema order)
    const ext = v.child(tree, NS.P, 'extLst');
    rec.insert(tree, sp, ext ? tree.children.indexOf(ext) : tree.children.length);
    // the new shape is not in the namespace view yet: build its paragraphs from scratch
    const txBody = sp.children[2] as XmlElement;
    const fresh = notesParagraphsFromScratch(v, tree, op.text, op.lang);
    txBody.children.push(...fresh);
  } else {
    let txBody = v.child(sp, NS.P, 'txBody');
    if (!txBody) {
      txBody = p('txBody', sp, [], [a('bodyPr', sp), a('lstStyle', sp)]);
      const ext = v.child(sp, NS.P, 'extLst');
      rec.insert(sp, txBody, ext ? sp.children.indexOf(ext) : sp.children.length);
      txBody.children.push(...notesParagraphsFromScratch(v, sp, op.text, op.lang));
    } else {
      const fresh = notesParagraphs(v, txBody, op.text, op.lang);
      const isP = (c: XmlNode) => c.type === 'element' && v.is(c, NS.A, 'p');
      const hasText = (c: XmlNode): boolean =>
        c.type === 'element' &&
        (v.is(c, NS.A, 't') ? v.text(c).trim() !== '' : c.children.some(hasText));
      const last = txBody.children.reduce((n, c, i) => (isP(c) ? i : n), -1);
      if (op.append && txBody.children.some((c) => isP(c) && hasText(c))) {
        // after the last paragraph: the existing ones stay exactly as they are
        const all = [...txBody.children];
        all.splice(last + 1, 0, ...fresh);
        rec.setChildren(txBody, all);
      } else {
        const first = txBody.children.findIndex(isP);
        const kept = txBody.children.filter((c) => !isP(c));
        const at =
          first >= 0 ? txBody.children.slice(0, first).filter((c) => !isP(c)).length : kept.length;
        rec.setChildren(txBody, [...kept.slice(0, at), ...fresh, ...kept.slice(at)]);
      }
    }
  }
  return {
    part,
    doc,
    el: sp,
    before: before ?? sp,
    ...(before ? {} : { beforeXml: '' }),
    summary: describe(op.slide, op.text, op.append ? 'appended' : 'replaced'),
    undo: rec.done(),
    targets: [],
  };
}

/** Plain notes paragraphs for a new text body (named with the prefix bound at `at`). */
function notesParagraphsFromScratch(
  v: NsView,
  at: XmlElement,
  text: string,
  lang: string | undefined,
): XmlElement[] {
  const a = (local: string, attrs: Array<[string, string]> = [], kids: XmlNode[] = []) =>
    named(qname(v, at, NS.A, local, 'a'), attrs, kids);
  const props = (): Array<[string, string]> => (lang !== undefined ? [['lang', lang]] : []);
  return lines(text).map((line) =>
    line === ''
      ? a('p', [], [a('endParaRPr', props())])
      : a('p', [], [a('r', [], [a('rPr', props()), a('t', [], [{ type: 'text', value: line }])])]),
  );
}

/**
 * A part name `<prefix>N.xml` that is neither a part nor the target of any relationship (a
 * dangling one would otherwise start pointing at it), trying `first` first.
 */
function freeName(deck: Deck, prefix: string, first = 1): string {
  const pkg = deck.pkg;
  const taken = new Set<string>();
  for (const source of ['/', ...pkg.listParts()]) {
    if (source.toLowerCase().endsWith('.rels')) continue;
    for (const r of pkg.relationships(source)) {
      const t = pkg.resolve(source, r);
      if (t !== null) taken.add(t.toLowerCase());
    }
  }
  const free = (n: number): boolean => {
    const name = `${prefix}${n}.xml`;
    return !pkg.hasPart(name) && !taken.has(name.toLowerCase());
  };
  if (free(first)) return `${prefix}${first}.xml`;
  let n = 1;
  while (!free(n)) n++;
  return `${prefix}${n}.xml`;
}

function addXmlPart(deck: Deck, name: string, xml: string, contentType: string): XmlDocument {
  const doc = parseXml(xml);
  addPart(deck.pkg, name, new TextEncoder().encode(xml), contentType);
  setPartXml(deck.pkg, name, doc);
  return doc;
}

function notesSlideXml(text: string, lang: string | undefined): string {
  const l = lang !== undefined ? ` lang="${esc(lang)}"` : '';
  const paras = lines(text)
    .map((t) =>
      t === ''
        ? `<a:p><a:endParaRPr${l}/></a:p>`
        : `<a:p><a:r><a:rPr${l}/><a:t>${esc(t)}</a:t></a:r></a:p>`,
    )
    .join('');
  return (
    `${XML_DECL}<p:notes ${NSDECL}><p:cSld><p:spTree>${GROUP}` +
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>' +
    '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>' +
    `<p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp>` +
    '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>'
  );
}

/**
 * Creates a notes page for a slide that has none, and a notes master (with a copy of the deck's
 * theme) when the deck has none. Returns the presentation change (when a master was added) and
 * the notes page creation.
 */
function createNotes(deck: Deck, op: SetNotes, slidePart: string): Applied[] {
  const pkg = deck.pkg;
  const main = pkg.mainPart;
  const out: Applied[] = [];
  const masterRel = pkg.relationships(main).find((r) => r.type === REL_TYPE.notesMaster);
  let master: string;
  let masterRoot: XmlElement;
  let createdMaster: { theme: string; relId: string } | null = null;
  if (masterRel) {
    const t = pkg.resolve(main, masterRel);
    if (t === null || !pkg.hasPart(t))
      return fail(ErrorCode.OP_INVALID, "The deck's notes master is missing", { part: main });
    master = t;
    masterRoot = xmlOf(deck, t).root;
  } else {
    const slide = deck.slides[op.slide - 1]!;
    const themePart = slide.masterPart ? deck.themePartOf(slide.masterPart) : null;
    const theme = freeName(deck, '/ppt/theme/theme');
    // a theme with relationships (picture or texture fills) would dangle without its parts:
    // the built-in theme is used then
    const themeXml =
      themePart && pkg.hasPart(themePart) && pkg.relationships(themePart).length === 0
        ? new TextDecoder().decode(pkg.getBytes(themePart))
        : THEME;
    addXmlPart(deck, theme, themeXml, THEME_CT);
    master = freeName(deck, '/ppt/notesMasters/notesMaster');
    masterRoot = addXmlPart(deck, master, NOTES_MASTER, NOTES_MASTER_CT).root;
    createdMasters.add(masterRoot);
    addRelationship(pkg, master, REL_TYPE.theme, relativeTarget(master, theme));
    const relId = addRelationship(pkg, main, REL_TYPE.notesMaster, relativeTarget(main, master));
    createdMaster = { theme, relId };
    // presentation: <p:notesMasterIdLst> right after <p:sldMasterIdLst>
    const presDoc = xmlOf(deck, main);
    const v = nsView(presDoc);
    const root = presDoc.root;
    const lst = named(
      qname(v, root, NS.P, 'notesMasterIdLst', 'p'),
      [],
      [
        named(qname(v, root, NS.P, 'notesMasterId', 'p'), [
          [qname(v, root, NS.R, 'id', 'r'), relId],
        ]),
      ],
    );
    const rec = new Rec();
    const after = v.child(root, NS.P, 'sldMasterIdLst');
    rec.insert(root, lst, after ? root.children.indexOf(after) + 1 : 0);
    out.push({
      part: main,
      doc: presDoc,
      el: lst,
      before: lst,
      beforeXml: '',
      afterXml: serializeElement(lst),
      summary: 'Presentation: notes master added',
      undo: rec.done(),
      targets: [],
    });
  }

  const notes = freeName(deck, '/ppt/notesSlides/notesSlide', op.slide);
  const doc = addXmlPart(deck, notes, notesSlideXml(op.text, op.lang), NOTES_SLIDE_CT);
  addRelationship(pkg, notes, REL_TYPE.notesMaster, relativeTarget(notes, master));
  addRelationship(pkg, notes, REL_TYPE.slide, relativeTarget(notes, slidePart));
  const slideRel = addRelationship(
    pkg,
    slidePart,
    REL_TYPE.notesSlide,
    relativeTarget(slidePart, notes),
  );
  const anchors = [doc.root];
  if (createdMasters.has(masterRoot)) anchors.push(masterRoot);
  const undo: UndoStep = {
    kind: 'package',
    anchors,
    run: () => {
      removeRelationship(pkg, slidePart, slideRel);
      dropPart(pkg, notes);
      if (createdMaster) {
        removeRelationship(pkg, main, createdMaster.relId);
        dropPart(pkg, master);
        dropPart(pkg, createdMaster.theme);
      }
    },
  };
  out.push({
    part: notes,
    doc,
    el: doc.root,
    before: doc.root,
    beforeXml: '',
    summary: describe(op.slide, op.text, 'created'),
    undo,
    targets: [],
    ...(createdMaster ? { notes: [`Notes master ${master} added`] } : {}),
  });
  return out;
}

export function applyNotes(deck: Deck, op: SetNotes): Applied[] {
  const slide = deck.slides[op.slide - 1];
  if (!slide) return fail(ErrorCode.OP_INVALID, `No slide ${op.slide}`, { slide: op.slide });
  const part = notesPartOf(deck, op.slide);
  if (part) return [replaceNotes(deck, op, part)];
  if (deck.pkg.relationships(slide.partName).some((r) => r.type === REL_TYPE.notesSlide))
    return fail(ErrorCode.OP_INVALID, `Slide ${op.slide} links to a missing notes page`, {
      slide: op.slide,
    });
  return createNotes(deck, op, slide.partName);
}
