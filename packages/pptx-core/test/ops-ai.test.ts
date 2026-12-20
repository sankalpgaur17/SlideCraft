import { describe, expect, it } from 'vitest';
import {
  beginEdit,
  ErrorCode,
  loadDeck,
  openPackage,
  PptxError,
  validateOperation,
  verifyEdit,
  verifyPackage,
} from '../src/index.js';
import type { Deck, EditExpectations, Operation } from '../src/index.js';
import { serializeXml } from '../src/xml/serialize.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';
import { patch } from './helpers/opc-patch.js';
import { GP, NSDECL } from './helpers/shape-deck.js';
import { PNG, REL } from './helpers/structure-decks.js';
import { notesOf } from './helpers/text-part-decks.js';

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const SLIDE1 = '/ppt/slides/slide1.xml';
const PRES = '/ppt/presentation.xml';
const ADEC = 'http://schemas.microsoft.com/office/drawing/2017/decorative';

const reopen = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));
const xmlOf = (deck: Deck, part: string): string => serializeXml(deck.pkg.getXml(part));

function snapshot(deck: Deck): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of deck.pkg.listParts())
    if (p.endsWith('.xml') || p.endsWith('.rels')) out.set(p, serializeXml(deck.pkg.getXml(p)));
  return out;
}

function expectCode(fn: () => unknown, code: string, message?: RegExp): void {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PptxError);
    expect((e as PptxError).code).toBe(code);
    if (message) expect((e as PptxError).message).toMatch(message);
    return;
  }
  throw new Error('expected a PptxError');
}

/** Applies ops, checks the output opens cleanly, undoes all and compares every part. */
function roundTrip(bytes: Uint8Array, ops: Operation[]) {
  const deck = reopen(bytes);
  const before = snapshot(deck);
  const edit = beginEdit(deck);
  const records = edit.apply(ops);
  const out = edit.write();
  expect(verifyPackage(out).problems).toEqual([]);
  edit.undoAll();
  expect(snapshot(deck)).toEqual(before);
  return { out, records, deck: reopen(out) };
}

const slidesOnly = (part: string): boolean => /\/ppt\/slides\/slide\d+\.xml$/.test(part);

const R = (t: string, rPr = '<a:rPr lang="en-US" sz="2000"><a:latin typeface="Arial"/></a:rPr>') =>
  `<a:r>${rPr}<a:t>${t}</a:t></a:r>`;
const LINK_RPR =
  '<a:rPr lang="en-US" sz="2000"><a:latin typeface="Arial"/><a:hlinkClick r:id="rIdLink"/></a:rPr>';
const BOLD_RPR = '<a:rPr lang="en-US" sz="2000" b="1"><a:latin typeface="Arial"/></a:rPr>';

const BOX_PARAS =
  `<a:p><a:pPr algn="l"/>${R('Revenue grew ')}${R('12%', BOLD_RPR)}<a:br><a:rPr lang="en-US" sz="2000"/></a:br>${R('in Q3')}<a:endParaRPr lang="en-US" sz="2000"/></a:p>` +
  `<a:p>${R('See ')}${R('acme.com', LINK_RPR)}${R(' for details')}</a:p>` +
  `<a:p>${R('Slide ')}<a:fld id="{11111111-1111-4111-A111-111111111111}" type="slidenum"><a:rPr lang="en-US" sz="2000"/><a:t>1</a:t></a:fld></a:p>` +
  `<a:p>${R('Docs', LINK_RPR)}</a:p>` +
  `<a:p><a:fld id="{22222222-2222-4222-A222-222222222222}" type="slidenum"><a:rPr lang="en-US"/><a:t></a:t></a:fld></a:p>`;

const CREATION_EXT =
  '<a:extLst><a:ext uri="{FF2B5EF4-FFF2-40B4-BE49-F238E27FC236}"><a16:creationId xmlns:a16="http://schemas.microsoft.com/office/drawing/2014/main" id="{AAAAAAAA-0000-4000-A000-000000000000}"/></a:ext></a:extLst>';

const pic = (id: number, cNvPrInner = '', attrs = ' descr="A picture"') =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}"${attrs}${cNvPrInner ? `>${cNvPrInner}</p:cNvPr>` : '/>'}<p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  '<p:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
  `<p:spPr><a:xfrm><a:off x="7000000" y="3000000"/><a:ext cx="2000000" cy="1000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

const box = (id: number, paras: string, bodyPr: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr><a:xfrm><a:off x="500000" y="${id * 400000}"/><a:ext cx="4000000" cy="400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
  `<p:txBody>${bodyPr}<a:lstStyle/>${paras}</p:txBody></p:sp>`;

const grp = (id: number, inner: string) =>
  `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="Group ${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
  '<p:grpSpPr><a:xfrm><a:off x="0" y="4000000"/><a:ext cx="2000000" cy="1000000"/><a:chOff x="0" y="0"/><a:chExt cx="2000000" cy="1000000"/></a:xfrm></p:grpSpPr>' +
  `${inner}</p:grpSp>`;

const table = (id: number) =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}" title="Sales table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  '<p:xfrm><a:off x="5000000" y="500000"/><a:ext cx="3000000" cy="800000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">' +
  '<a:tbl><a:tblPr firstRow="1"/><a:tblGrid><a:gridCol w="3000000"/></a:tblGrid>' +
  `<a:tr h="400000"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${R('Region')}</a:p></a:txBody><a:tcPr/></a:tc></a:tr>` +
  `<a:tr h="400000"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${R('North 40%')}</a:p></a:txBody><a:tcPr/></a:tc></a:tr>` +
  '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>';

const slide = (tree: string) =>
  `${XML_DECL}<p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

const SLIDE1_TREE =
  sp({
    id: 2,
    name: 'Title 1',
    ph: { type: 'title' },
    inner: txBody(`<a:p>${R('Quarterly results')}</a:p>`),
  }) +
  box(
    3,
    BOX_PARAS,
    '<a:bodyPr wrap="square" lIns="91440"><a:normAutofit fontScale="90000"/></a:bodyPr>',
  ) +
  box(4, `<a:p>${R('Shrink me')}</a:p>`, '<a:bodyPr wrap="square"><a:spAutoFit/></a:bodyPr>') +
  pic(5, CREATION_EXT) +
  grp(6, pic(7) + box(8, `<a:p>${R('In group')}</a:p>`, '<a:bodyPr/>')) +
  table(9) +
  box(10, `<a:p>${R('Plain')}</a:p>`, '<a:bodyPr/>') +
  pic(
    11,
    `<a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="${ADEC}" val="0"/></a:ext></a:extLst>`,
    ' descr="Old" title="Keep me"',
  );

const SLIDE2_TREE = sp({
  id: 2,
  name: 'Title 1',
  ph: { type: 'title' },
  inner: txBody(`<a:p>${R('Second slide')}</a:p>`),
});

const NOTES1 = notesOf(
  '<a:p><a:pPr marL="0"/><a:r><a:rPr lang="fr-FR" sz="1400" b="1"/><a:t>Old note</a:t></a:r><a:endParaRPr lang="fr-FR" sz="1400"/></a:p>' +
    '<a:p><a:r><a:rPr lang="fr-FR"/><a:t>Second line</a:t></a:r></a:p>',
);

function deckBytes(o: { notes1?: string; notes2?: string } = {}): Uint8Array {
  const bytes = buildDeck({
    slides: [
      { xml: slide(SLIDE1_TREE), ...(o.notes1 !== undefined ? { notes: o.notes1 } : {}) },
      { xml: slide(SLIDE2_TREE), ...(o.notes2 !== undefined ? { notes: o.notes2 } : {}) },
    ],
  });
  return patch(bytes)
    .add('ppt/media/image1.png', PNG)
    .defaultType('png', 'image/png')
    .rel('ppt/slides/slide1.xml', 'rIdImg', REL.image, '../media/image1.png')
    .rel('ppt/slides/slide1.xml', 'rIdLink', REL.hyperlink, 'https://acme.com/', true)
    .bytes();
}

const NO_NOTES = deckBytes();
const WITH_NOTES = deckBytes({ notes1: NOTES1 });

const verify = (orig: Uint8Array, out: Uint8Array, e: Partial<EditExpectations>) =>
  verifyEdit(orig, out, { allowedParts: slidesOnly, ...e });

describe('validation of the AI ops', () => {
  const bad = (op: unknown) => {
    const r = validateOperation(op);
    expect(r.ok).toBe(false);
    return r.ok ? [] : r.errors;
  };
  it('checks setAltText decorative', () => {
    expect(
      validateOperation({ op: 'setAltText', id: 's1-5', text: null, decorative: true }).ok,
    ).toBe(true);
    expect(bad({ op: 'setAltText', id: 's1-5', text: 'x', decorative: true })[0]!.path).toBe(
      'text',
    );
    expect(bad({ op: 'setAltText', id: 's1-5', text: 'x', decorative: 'yes' })[0]!.path).toBe(
      'decorative',
    );
  });
  it('checks setNotes', () => {
    expect(validateOperation({ op: 'setNotes', slide: 1, text: 'a\nb\tc' }).ok).toBe(true);
    expect(validateOperation({ op: 'setNotes', slide: 1, text: '', lang: 'hi-IN' }).ok).toBe(true);
    expect(bad({ op: 'setNotes', slide: 0, text: 'a' })[0]!.path).toBe('slide');
    expect(bad({ op: 'setNotes', slide: 1, text: 'a\rb' })[0]!.path).toBe('text');
    expect(bad({ op: 'setNotes', slide: 1, text: 'a', lang: 'x y' })[0]!.path).toBe('lang');
    const deck = reopen(NO_NOTES);
    const r = validateOperation({ op: 'setNotes', slide: 3, text: 'a' }, deck);
    expect(r.ok).toBe(false);
  });
  it('checks replaceParagraphText', () => {
    expect(
      validateOperation({ op: 'replaceParagraphText', paragraphId: 'p', text: 'a\nb' }).ok,
    ).toBe(true);
    expect(bad({ op: 'replaceParagraphText', paragraphId: 'p', text: '' })[0]!.path).toBe('text');
    expect(bad({ op: 'replaceParagraphText', paragraphId: 'p', text: 'a\u0007' })[0]!.path).toBe(
      'text',
    );
  });
  it('checks setTextFit', () => {
    expect(validateOperation({ op: 'setTextFit', id: 's', fit: null }).ok).toBe(true);
    expect(
      validateOperation({ op: 'setTextFit', id: 's', fit: { fontScale: 62.5, lnSpcReduction: 10 } })
        .ok,
    ).toBe(true);
    expect(bad({ op: 'setTextFit', id: 's', fit: { fontScale: 0 } })[0]!.path).toBe(
      'fit.fontScale',
    );
    expect(bad({ op: 'setTextFit', id: 's', fit: { fontScale: 101 } })[0]!.path).toBe(
      'fit.fontScale',
    );
    expect(
      bad({ op: 'setTextFit', id: 's', fit: { fontScale: 90, lnSpcReduction: 60 } })[0]!.path,
    ).toBe('fit.lnSpcReduction');
    expect(bad({ op: 'setTextFit', id: 's', fit: 'auto' })[0]!.path).toBe('fit');
  });
});

describe('setAltText with the decorative flag', () => {
  it('marks a picture decorative, keeping its other extensions and title', () => {
    const { out, records, deck } = roundTrip(NO_NOTES, [
      { op: 'setAltText', id: 's1-5', text: null, decorative: true },
    ]);
    expect(records[0]!.summary).toBe('Slide 1 shape s1-5: alt text removed, marked decorative');
    const s = deck.getShape('s1-5');
    expect(s.decorative).toBe(true);
    expect(s.altText).toBeNull();
    const x = xmlOf(deck, SLIDE1);
    expect(x).toContain('a16:creationId');
    expect(x).toContain(`<adec:decorative xmlns:adec="${ADEC}" val="1"/>`);
    expect(x).toContain('uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"');
    const ok = verify(NO_NOTES, out, {
      expectedAltText: new Map([['s1-5', null]]),
      expectedDecorative: new Map([['s1-5', true]]),
    });
    expect(ok.differences).toEqual([]);
    const strict = verify(NO_NOTES, out, { expectedAltText: new Map([['s1-5', null]]) });
    expect(strict.differences.map((d) => d.detail)).toEqual(['decorative false → true']);
  });

  it('works on group children, groups and graphic frames, and clears the flag', () => {
    const { out, deck } = roundTrip(NO_NOTES, [
      { op: 'setAltText', id: 's1-7', text: null, decorative: true },
      { op: 'setAltText', id: 's1-6', text: 'Two items', decorative: false },
      { op: 'setAltText', id: 's1-9', text: 'Sales by region' },
      { op: 'setAltText', id: 's1-11', text: null, decorative: true },
    ]);
    expect(deck.getShape('s1-7').decorative).toBe(true);
    expect(deck.getShape('s1-6').altText).toBe('Two items');
    expect(deck.getShape('s1-9').altText).toBe('Sales by region');
    expect(deck.getShape('s1-9').altTitle).toBe('Sales table');
    expect(deck.getShape('s1-11').decorative).toBe(true);
    expect(deck.getShape('s1-11').altTitle).toBe('Keep me');
    expect(xmlOf(deck, SLIDE1)).not.toContain('val="0"');
    expect(
      verify(NO_NOTES, out, {
        expectedAltText: new Map<string, string | null>([
          ['s1-7', null],
          ['s1-6', 'Two items'],
          ['s1-9', 'Sales by region'],
          ['s1-11', null],
        ]),
        expectedDecorative: new Map([
          ['s1-7', true],
          ['s1-11', true],
        ]),
      }).differences,
    ).toEqual([]);

    const back = roundTrip(out, [
      { op: 'setAltText', id: 's1-7', text: 'A chart', decorative: false },
      { op: 'setAltText', id: 's1-11', text: null, decorative: false },
    ]);
    expect(back.deck.getShape('s1-7').decorative).toBe(false);
    expect(back.deck.getShape('s1-7').altText).toBe('A chart');
    // the flag extension goes, and an extension list left empty goes with it
    const x = xmlOf(back.deck, SLIDE1);
    expect(x).not.toContain('adec:decorative');
    expect(x.match(/<a:extLst>/g)?.length).toBe(1); // only the creationId one
    expect(back.deck.getShape('s1-11').altText).toBeNull();
  });

  it('reports a changed title or decorative flag the expectations did not allow', () => {
    const titled = patch(NO_NOTES)
      .replace('ppt/slides/slide1.xml', 'title="Keep me"', 'title="Changed"')
      .bytes();
    expect(verify(NO_NOTES, titled, {}).differences.map((d) => d.detail)).toEqual([
      'alt title "Keep me" → "Changed"',
    ]);
    const { out } = roundTrip(NO_NOTES, [
      { op: 'setAltText', id: 's1-11', text: null, decorative: true },
    ]);
    const off = verify(NO_NOTES, out, {
      expectedAltText: new Map([['s1-11', null]]),
      expectedDecorative: new Map([['s1-11', false]]),
    });
    expect(off.differences.map((d) => d.detail)).toEqual([
      'decorative false → true (expected false)',
    ]);
  });
});

const notesTexts = (deck: Deck, slide: number): string[] =>
  deck.notesParagraphs(slide).map((p) => p.text);

describe('setNotes', () => {
  it('creates notes, a notes master and its theme in a deck without any', () => {
    const { out, records, deck } = roundTrip(NO_NOTES, [
      { op: 'setNotes', slide: 2, text: 'Say hello\nThen <thanks> & bye', lang: 'en-GB' },
    ]);
    expect(records.map((r) => r.summary)).toEqual([
      'Presentation: notes master added',
      'Slide 2 notes: created (2 paragraphs)',
    ]);
    expect(records[1]!.notes).toEqual(['Notes master /ppt/notesMasters/notesMaster1.xml added']);
    expect(notesTexts(deck, 2)).toEqual(['Say hello', 'Then <thanks> & bye']);
    expect(notesTexts(deck, 1)).toEqual([]);
    const parts = deck.pkg.listParts();
    expect(parts).toContain('/ppt/notesSlides/notesSlide2.xml');
    expect(parts).toContain('/ppt/notesMasters/notesMaster1.xml');
    expect(parts).toContain('/ppt/theme/theme2.xml');
    const pres = xmlOf(deck, PRES);
    expect(pres.indexOf('notesMasterIdLst')).toBeGreaterThan(pres.indexOf('sldMasterIdLst'));
    expect(pres.indexOf('notesMasterIdLst')).toBeLessThan(pres.indexOf('sldIdLst'));
    expect(xmlOf(deck, '/ppt/notesSlides/notesSlide2.xml')).toContain('lang="en-GB"');
    // the slide itself is untouched; the notes master copies the deck's theme
    expect(xmlOf(deck, '/ppt/slides/slide2.xml')).toBe(
      xmlOf(reopen(NO_NOTES), '/ppt/slides/slide2.xml'),
    );
    expect(xmlOf(deck, '/ppt/theme/theme2.xml')).toBe(xmlOf(deck, '/ppt/theme/theme1.xml'));
    const ok = verifyEdit(NO_NOTES, out, {
      allowedParts: () => false,
      expectedNotes: new Map([[2, 'Say hello\nThen <thanks> & bye']]),
    });
    expect(ok.differences).toEqual([]);
    const wrong = verifyEdit(NO_NOTES, out, {
      allowedParts: () => false,
      expectedNotes: new Map([[2, 'Say hello']]),
    });
    expect(wrong.differences.map((d) => d.kind)).toEqual(['notes']);
    const none = verifyEdit(NO_NOTES, out, { allowedParts: () => false });
    expect(none.ok).toBe(false);
  });

  it('replaces existing notes keeping their formatting and placeholders', () => {
    const { out, deck } = roundTrip(WITH_NOTES, [
      { op: 'setNotes', slide: 1, text: 'New first\n\nNew third' },
    ]);
    expect(notesTexts(deck, 1)).toEqual(['New first', '', 'New third']);
    const x = xmlOf(deck, '/ppt/notesSlides/notesSlide1.xml');
    expect(x).toContain('<a:rPr lang="fr-FR" sz="1400" b="1"/><a:t>New first</a:t>');
    expect(x).toContain('<a:pPr marL="0"/>');
    expect(x).toContain('Slide Image');
    expect(x).not.toContain('Old note');
    expect(
      verifyEdit(WITH_NOTES, out, {
        allowedParts: () => false,
        expectedNotes: new Map([[1, 'New first\n\nNew third']]),
      }).differences,
    ).toEqual([]);
    // no new parts
    expect(deck.pkg.listParts().length).toBe(reopen(WITH_NOTES).pkg.listParts().length);
  });

  it('clears notes with an empty text', () => {
    const { out, deck, records } = roundTrip(WITH_NOTES, [{ op: 'setNotes', slide: 1, text: '' }]);
    expect(records[0]!.summary).toBe('Slide 1 notes: cleared');
    expect(notesTexts(deck, 1)).toEqual(['']);
    expect(
      verifyEdit(WITH_NOTES, out, {
        allowedParts: () => false,
        expectedNotes: new Map([[1, '']]),
      }).ok,
    ).toBe(true);
  });

  it('reuses the existing notes master for a new notes page', () => {
    const { out, deck } = roundTrip(WITH_NOTES, [{ op: 'setNotes', slide: 2, text: 'Hi' }]);
    expect(notesTexts(deck, 2)).toEqual(['Hi']);
    expect(deck.pkg.listParts().filter((p) => p.includes('notesMaster'))).toEqual([
      '/ppt/notesMasters/notesMaster1.xml',
      '/ppt/notesMasters/_rels/notesMaster1.xml.rels',
    ]);
    expect(
      verifyEdit(WITH_NOTES, out, {
        allowedParts: () => false,
        expectedNotes: new Map([[2, 'Hi']]),
      }).differences,
    ).toEqual([]);
  });

  it('undoes a created notes master together with notes that use it', () => {
    const deck = reopen(NO_NOTES);
    const before = snapshot(deck);
    const edit = beginEdit(deck);
    const [a] = edit.apply([{ op: 'setNotes', slide: 1, text: 'One' }]);
    edit.apply([{ op: 'setNotes', slide: 2, text: 'Two' }]);
    const [c] = edit.apply([{ op: 'setNotes', slide: 1, text: 'One again' }]);
    expect(notesTexts(deck, 1)).toEqual(['One again']);
    expect(edit.undo(c!.id)).toEqual([c!.id]);
    expect(notesTexts(deck, 1)).toEqual(['One']);
    // the notes master and the presentation link to it go too, and slide 2's notes with them
    expect(edit.undo(a!.id).length).toBe(3);
    expect(snapshot(deck)).toEqual(before);
    expect(edit.changes()).toEqual([]);
    expect(verifyPackage(edit.write()).problems).toEqual([]);
  });

  it('handles hostile notes pages', () => {
    // notes page without a body placeholder: one is added
    const noBody = deckBytes({
      notes1:
        `${XML_DECL}<p:notes ${NSDECL}><p:cSld><p:spTree>${GP}` +
        sp({ id: 2, name: 'Slide Image', ph: { type: 'sldImg' } }) +
        '</p:spTree></p:cSld></p:notes>',
    });
    const a = roundTrip(noBody, [{ op: 'setNotes', slide: 1, text: 'Added' }]);
    expect(notesTexts(a.deck, 1)).toEqual(['Added']);
    expect(xmlOf(a.deck, '/ppt/notesSlides/notesSlide1.xml')).toContain('<p:cNvPr id="3"');
    expect(
      verifyEdit(noBody, a.out, {
        allowedParts: () => false,
        expectedNotes: new Map([[1, 'Added']]),
      }).differences,
    ).toEqual([]);

    // body placeholder without a text body
    const noTx = deckBytes({
      notes1:
        `${XML_DECL}<p:notes ${NSDECL}><p:cSld><p:spTree>${GP}` +
        sp({ id: 3, name: 'Notes', ph: { type: 'body', idx: 1 } }) +
        '</p:spTree></p:cSld></p:notes>',
    });
    const b = roundTrip(noTx, [{ op: 'setNotes', slide: 1, text: 'Body' }]);
    expect(notesTexts(b.deck, 1)).toEqual(['Body']);

    // two body placeholders: refused
    const two = deckBytes({
      notes1:
        `${XML_DECL}<p:notes ${NSDECL}><p:cSld><p:spTree>${GP}` +
        sp({ id: 3, name: 'Notes', ph: { type: 'body', idx: 1 }, inner: txBody('<a:p/>') }) +
        sp({ id: 4, name: 'Notes 2', ph: { type: 'body', idx: 2 }, inner: txBody('<a:p/>') }) +
        '</p:spTree></p:cSld></p:notes>',
    });
    expectCode(
      () => beginEdit(reopen(two)).apply([{ op: 'setNotes', slide: 1, text: 'x' }]),
      ErrorCode.OP_INVALID,
      /more than one/,
    );

    // notes master relationship pointing at a missing part: refused
    const dangling = patch(NO_NOTES)
      .rel(
        'ppt/presentation.xml',
        'rIdNm',
        `${REL.slide.replace('/slide', '/notesMaster')}`,
        'notesMasters/notesMaster9.xml',
      )
      .bytes();
    expectCode(
      () => beginEdit(reopen(dangling)).apply([{ op: 'setNotes', slide: 1, text: 'x' }]),
      ErrorCode.OP_INVALID,
      /notes master/,
    );

    // a missing slide
    expectCode(
      () => beginEdit(reopen(NO_NOTES)).apply([{ op: 'setNotes', slide: 9, text: 'x' }]),
      ErrorCode.OP_INVALID,
    );
  });

  it('sets the language of replaced notes, and refuses a dangling notes link', () => {
    const { out, deck } = roundTrip(WITH_NOTES, [
      { op: 'setNotes', slide: 1, text: 'Namaste\n', lang: 'hi-IN' },
    ]);
    const x = xmlOf(deck, '/ppt/notesSlides/notesSlide1.xml');
    expect(x).toContain('<a:rPr lang="hi-IN" sz="1400" b="1"/><a:t>Namaste</a:t>');
    expect(x).toContain('<a:endParaRPr lang="hi-IN" sz="1400"/>');
    expect(
      verifyEdit(WITH_NOTES, out, {
        allowedParts: () => false,
        expectedNotes: new Map([[1, 'Namaste\n']]),
      }).differences,
    ).toEqual([]);
    const dangling = patch(NO_NOTES)
      .rel(
        'ppt/slides/slide1.xml',
        'rIdN',
        REL.slide.replace('/slide', '/notesSlide'),
        '../notesSlides/notesSlide1.xml',
      )
      .bytes();
    expectCode(
      () => beginEdit(reopen(dangling)).apply([{ op: 'setNotes', slide: 1, text: 'x' }]),
      ErrorCode.OP_INVALID,
      /missing notes page/,
    );
    // a free name is chosen when notesSlide2.xml is taken by another slide's notes
    const taken = deckBytes({ notes1: NOTES1 });
    const renamed = patch(taken)
      .replace('ppt/slides/_rels/slide1.xml.rels', 'notesSlide1.xml', 'notesSlide2.xml')
      .replace(
        '[Content_Types].xml',
        '/ppt/notesSlides/notesSlide1.xml',
        '/ppt/notesSlides/notesSlide2.xml',
      );
    renamed.files.set(
      'ppt/notesSlides/notesSlide2.xml',
      renamed.files.get('ppt/notesSlides/notesSlide1.xml')!,
    );
    renamed.files.set(
      'ppt/notesSlides/_rels/notesSlide2.xml.rels',
      renamed.files.get('ppt/notesSlides/_rels/notesSlide1.xml.rels')!,
    );
    renamed
      .remove('ppt/notesSlides/notesSlide1.xml')
      .remove('ppt/notesSlides/_rels/notesSlide1.xml.rels');
    const r = roundTrip(renamed.bytes(), [{ op: 'setNotes', slide: 2, text: 'Two' }]);
    expect(r.deck.pkg.hasPart('/ppt/notesSlides/notesSlide1.xml')).toBe(true);
    expect(notesTexts(r.deck, 2)).toEqual(['Two']);
    expect(notesTexts(r.deck, 1)).toEqual(['Old note', 'Second line']);
  });

  it('a new notes body goes before the notes page extLst (schema order)', () => {
    const withExt = deckBytes({
      notes1:
        `${XML_DECL}<p:notes ${NSDECL}><p:cSld><p:spTree>${GP}` +
        sp({ id: 2, name: 'Slide Image', ph: { type: 'sldImg' } }) +
        '<p:extLst><p:ext uri="{X}"/></p:extLst></p:spTree></p:cSld></p:notes>',
    });
    const r = roundTrip(withExt, [{ op: 'setNotes', slide: 1, text: 'Added' }]);
    expect(notesTexts(r.deck, 1)).toEqual(['Added']);
    const xml = xmlOf(r.deck, '/ppt/notesSlides/notesSlide1.xml');
    expect(xml.indexOf('<p:extLst>')).toBeGreaterThan(xml.indexOf('Added'));
  });

  it('a master theme with relationships (picture fills) is not copied: the built-in one is used', () => {
    const bytes = patch(NO_NOTES)
      .add('ppt/media/texture.png', PNG)
      .rel('ppt/theme/theme1.xml', 'rIdTex', REL.image, '../media/texture.png')
      .bytes();
    const { out } = roundTrip(bytes, [{ op: 'setNotes', slide: 1, text: 'Hi' }]);
    const d = reopen(out);
    expect(notesTexts(d, 1)).toEqual(['Hi']);
    const themes = d.pkg.listParts().filter((n) => /^\/ppt\/theme\/theme\d+\.xml$/.test(n));
    const created = themes.find((n) => n !== '/ppt/theme/theme1.xml')!;
    expect(created).toBeDefined();
    expect(d.pkg.relationships(created)).toEqual([]);
    // not a copy of the master's theme (whose picture fills would point nowhere)
    expect(xmlOf(d, created)).not.toBe(xmlOf(d, '/ppt/theme/theme1.xml'));
    expect(xmlOf(d, created)).toContain('<a:clrScheme');
  });

  it('creates notes when the deck theme is missing (built-in theme)', () => {
    const noTheme = buildDeck({ slides: [{ xml: slide(SLIDE2_TREE) }], omitTheme: true });
    const deck = reopen(noTheme);
    const edit = beginEdit(deck);
    edit.apply([{ op: 'setNotes', slide: 1, text: 'Hi' }]);
    const out = reopen(edit.write());
    expect(notesTexts(out, 1)).toEqual(['Hi']);
    expect(xmlOf(out, '/ppt/theme/theme2.xml')).toContain('<a:clrScheme');
  });

  it('reports notes changed outside their text and new run formatting', () => {
    const { out } = roundTrip(WITH_NOTES, [{ op: 'setNotes', slide: 1, text: 'X' }]);
    const exp = { allowedParts: () => false, expectedNotes: new Map([[1, 'X']]) };
    const moved = patch(out)
      .replace('ppt/notesSlides/notesSlide1.xml', 'name="Slide Image"', 'name="Moved"')
      .bytes();
    expect(verifyEdit(WITH_NOTES, moved, exp).differences.map((d) => d.kind)).toContain('notes');
    const restyled = patch(out)
      .replace('ppt/notesSlides/notesSlide1.xml', 'sz="1400" b="1"', 'sz="4000" b="1"')
      .bytes();
    expect(verifyEdit(WITH_NOTES, restyled, exp).differences.map((d) => d.detail)).toContain(
      'formatting of a notes run is not one the notes had',
    );
    const slideRel = patch(out)
      .rel('ppt/slides/slide1.xml', 'rIdX', REL.image, '../media/image1.png')
      .bytes();
    expect(verifyEdit(WITH_NOTES, slideRel, exp).ok).toBe(false);
  });
});

describe('replaceParagraphText', () => {
  it('rewrites a paragraph with the first run formatting and line breaks', () => {
    const { out, records, deck } = roundTrip(NO_NOTES, [
      {
        op: 'replaceParagraphText',
        paragraphId: 's1-3/p0',
        text: 'Sales rose 12%\nin the third quarter',
      },
    ]);
    expect(records[0]!.summary).toBe(
      'Slide 1 paragraph s1-3/p0: "Revenue grew 12%\nin Q3" → "Sales rose 12%\nin the third quarter"',
    );
    expect(records[0]!.targets).toEqual(['s1-3/p0/r0', 's1-3/p0/r1', 's1-3/p0/r2', 's1-3/p0/r3']);
    const p = deck.getParagraph('s1-3/p0');
    expect(p.runs.map((r) => [r.kind, r.text])).toEqual([
      ['text', 'Sales rose 12%'],
      ['break', '\n'],
      ['text', 'in the third quarter'],
    ]);
    expect(deck.resolveRun('s1-3/p0/r0').bold.value).toBe(false);
    const x = xmlOf(deck, SLIDE1);
    expect(x).toContain('<a:endParaRPr lang="en-US" sz="2000"/></a:p>');
    expect(x).toContain('<a:pPr algn="l"/><a:r>');
    const ok = verify(NO_NOTES, out, {
      expectedParagraphTexts: new Map([['s1-3/p0', 'Sales rose 12%\nin the third quarter']]),
    });
    expect(ok.differences).toEqual([]);
    const wrong = verify(NO_NOTES, out, {
      expectedParagraphTexts: new Map([['s1-3/p0', 'Sales rose 12%']]),
    });
    expect(wrong.differences.map((d) => d.kind)).toEqual(['text']);
    expect(verify(NO_NOTES, out, {}).ok).toBe(false);
  });

  it('keeps link runs whose text is still there, else refuses', () => {
    const { out, deck } = roundTrip(NO_NOTES, [
      { op: 'replaceParagraphText', paragraphId: 's1-3/p1', text: 'Visit acme.com today' },
    ]);
    const p = deck.getParagraph('s1-3/p1');
    expect(p.runs.map((r) => r.text)).toEqual(['Visit ', 'acme.com', ' today']);
    expect(deck.resolveRun('s1-3/p1/r1').hyperlink).toBe('https://acme.com/');
    expect(deck.resolveRun('s1-3/p1/r2').hyperlink).toBeNull();
    expect(
      verify(NO_NOTES, out, {
        expectedParagraphTexts: new Map([['s1-3/p1', 'Visit acme.com today']]),
      }).differences,
    ).toEqual([]);
    expectCode(
      () =>
        beginEdit(reopen(NO_NOTES)).apply([
          { op: 'replaceParagraphText', paragraphId: 's1-3/p1', text: 'Visit our site' },
        ]),
      ErrorCode.OP_INVALID,
      /link "acme\.com"/,
    );
    // a paragraph made only of a link takes no extra text (it has no plain formatting)
    const docs = roundTrip(NO_NOTES, [
      { op: 'replaceParagraphText', paragraphId: 's1-3/p3', text: 'Docs' },
    ]);
    expect(docs.deck.getParagraph('s1-3/p3').runs.map((r) => r.text)).toEqual(['Docs']);
    expectCode(
      () =>
        beginEdit(reopen(NO_NOTES)).apply([
          { op: 'replaceParagraphText', paragraphId: 's1-3/p3', text: 'Read Docs' },
        ]),
      ErrorCode.OP_INVALID,
      /no plain text run/,
    );
  });

  it('keeps fields, and refuses when a field text is missing or empty', () => {
    const { out, deck } = roundTrip(NO_NOTES, [
      { op: 'replaceParagraphText', paragraphId: 's1-3/p2', text: 'Page 1 of the deck' },
    ]);
    const p = deck.getParagraph('s1-3/p2');
    expect(p.runs.map((r) => [r.kind, r.text])).toEqual([
      ['text', 'Page '],
      ['field', '1'],
      ['text', ' of the deck'],
    ]);
    expect(
      verify(NO_NOTES, out, {
        expectedParagraphTexts: new Map([['s1-3/p2', 'Page 1 of the deck']]),
      }).differences,
    ).toEqual([]);
    expectCode(
      () =>
        beginEdit(reopen(NO_NOTES)).apply([
          { op: 'replaceParagraphText', paragraphId: 's1-3/p2', text: 'Page' },
        ]),
      ErrorCode.OP_INVALID,
      /field "1"/,
    );
    expectCode(
      () =>
        beginEdit(reopen(NO_NOTES)).apply([
          { op: 'replaceParagraphText', paragraphId: 's1-3/p4', text: 'x' },
        ]),
      ErrorCode.OP_INVALID,
      /empty field/,
    );
  });

  it('rewrites table cell and grouped paragraphs; never touches others', () => {
    const { out, deck } = roundTrip(NO_NOTES, [
      { op: 'replaceParagraphText', paragraphId: 's1-9/c1,0/p0', text: 'North: 40%' },
      { op: 'replaceParagraphText', paragraphId: 's1-8/p0', text: 'Inside' },
    ]);
    expect(deck.getParagraph('s1-9/c1,0/p0').runs.map((r) => r.text)).toEqual(['North: 40%']);
    expect(deck.getParagraph('s1-8/p0').runs.map((r) => r.text)).toEqual(['Inside']);
    expect(
      verify(NO_NOTES, out, {
        expectedParagraphTexts: new Map([
          ['s1-9/c1,0/p0', 'North: 40%'],
          ['s1-8/p0', 'Inside'],
        ]),
      }).differences,
    ).toEqual([]);
    expectCode(
      () =>
        beginEdit(reopen(NO_NOTES)).apply([
          { op: 'replaceParagraphText', paragraphId: 's1-3/p9', text: 'x' },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
  });

  it('uses the first text run when there is no plain run before a link, and an rPr-less run', () => {
    const bare = buildDeck({
      slides: [
        {
          xml: slide(
            box(
              3,
              '<a:p><a:r><a:t>Bare</a:t></a:r><a:r><a:rPr lang="en-US" err="1"/><a:t> two</a:t></a:r></a:p>',
              '<a:bodyPr/>',
            ),
          ),
        },
      ],
    });
    const { out, deck } = roundTrip(bare, [
      { op: 'replaceParagraphText', paragraphId: 's1-3/p0', text: 'One\ntwo' },
    ]);
    const x = xmlOf(deck, SLIDE1);
    expect(x).toContain('<a:r><a:t>One</a:t></a:r><a:br/><a:r><a:t>two</a:t></a:r>');
    expect(
      verify(bare, out, { expectedParagraphTexts: new Map([['s1-3/p0', 'One\ntwo']]) }).ok,
    ).toBe(true);
    // a later run with a spelling flag: the flag is dropped from copied formatting
    const errFirst = buildDeck({
      slides: [
        {
          xml: slide(
            box(
              3,
              '<a:p><a:r><a:rPr lang="en-US" err="1" dirty="0"/><a:t>Teh</a:t></a:r></a:p>',
              '<a:bodyPr/>',
            ),
          ),
        },
      ],
    });
    const e = roundTrip(errFirst, [
      { op: 'replaceParagraphText', paragraphId: 's1-3/p0', text: 'The' },
    ]);
    expect(xmlOf(e.deck, SLIDE1)).toContain('<a:rPr lang="en-US"/><a:t>The</a:t>');
  });

  it('reports a rewritten paragraph that lost a link or got new formatting', () => {
    const { out } = roundTrip(NO_NOTES, [
      { op: 'replaceParagraphText', paragraphId: 's1-3/p1', text: 'See acme.com now' },
    ]);
    const exp = { expectedParagraphTexts: new Map([['s1-3/p1', 'See acme.com now']]) };
    const unlinked = patch(out)
      .replace('ppt/slides/slide1.xml', '<a:hlinkClick r:id="rIdLink"/>', '')
      .bytes();
    const d = verify(NO_NOTES, unlinked, exp).differences.map((x) => x.detail);
    expect(d).toContain('links ["acme.com"] → []');
    const bigger = patch(out)
      .replace(
        'ppt/slides/slide1.xml',
        /<a:r><a:rPr lang="en-US" sz="2000"><a:latin typeface="Arial"\/><\/a:rPr><a:t>See /,
        '<a:r><a:rPr lang="en-US" sz="5000"><a:latin typeface="Arial"/></a:rPr><a:t>See ',
      )
      .bytes();
    expect(verify(NO_NOTES, bigger, exp).differences.map((x) => x.detail)).toContain(
      'formatting of the text run is not one the paragraph had',
    );
    const realigned = patch(out)
      .replace(
        'ppt/slides/slide1.xml',
        '<a:p><a:r><a:rPr lang="en-US" sz="2000"><a:latin typeface="Arial"/></a:rPr><a:t>See',
        '<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="2000"><a:latin typeface="Arial"/></a:rPr><a:t>See',
      )
      .bytes();
    expect(verify(NO_NOTES, realigned, exp).differences.map((x) => x.kind)).toContain('property');
    const fieldless = roundTrip(NO_NOTES, [
      { op: 'replaceParagraphText', paragraphId: 's1-3/p2', text: 'Slide 1' },
    ]).out;
    const noField = patch(fieldless)
      .replace(
        'ppt/slides/slide1.xml',
        /<a:fld id="\{1111[^"]*" type="slidenum"><a:rPr lang="en-US" sz="2000"\/><a:t>1<\/a:t><\/a:fld>/,
        `<a:r><a:rPr lang="en-US" sz="2000"><a:latin typeface="Arial"/></a:rPr><a:t>1</a:t></a:r>`,
      )
      .bytes();
    expect(
      verify(NO_NOTES, noField, {
        expectedParagraphTexts: new Map([['s1-3/p2', 'Slide 1']]),
      }).differences.map((x) => x.kind),
    ).toContain('runs');
  });
});

describe('setTextFit', () => {
  it('sets, replaces and removes the shrink-on-overflow fit', () => {
    const { out, records, deck } = roundTrip(NO_NOTES, [
      { op: 'setTextFit', id: 's1-3', fit: { fontScale: 70, lnSpcReduction: 10 } },
      { op: 'setTextFit', id: 's1-4', fit: { fontScale: 62.5 } },
      { op: 'setTextFit', id: 's1-10', fit: { fontScale: 85 } },
    ]);
    expect(records.map((r) => r.summary)).toEqual([
      'Slide 1 shape s1-3: text fit shrink 90% → shrink 70%, line spacing -10%',
      'Slide 1 shape s1-4: text fit resize shape → shrink 62.5%',
      'Slide 1 shape s1-10: text fit none → shrink 85%',
    ]);
    const x = xmlOf(deck, SLIDE1);
    expect(x).toContain(
      '<a:bodyPr wrap="square" lIns="91440"><a:normAutofit fontScale="70000" lnSpcReduction="10000"/></a:bodyPr>',
    );
    expect(x).toContain('<a:bodyPr wrap="square"><a:normAutofit fontScale="62500"/></a:bodyPr>');
    expect(deck.resolveShape('s1-10').autofit.value).toEqual({
      type: 'normal',
      fontScale: 0.85,
      lineSpacingReduction: 0,
    });
    const want = new Map([
      ['s1-3', { fontScale: 70, lnSpcReduction: 10 }],
      ['s1-4', { fontScale: 62.5 }],
      ['s1-10', { fontScale: 85 }],
    ]);
    expect(verify(NO_NOTES, out, { expectedFit: want }).differences).toEqual([]);
    const loose = verify(NO_NOTES, out, {});
    expect(loose.differences.some((d) => d.detail.startsWith('text fit'))).toBe(true);
    const off = verify(NO_NOTES, out, {
      expectedFit: new Map([...want, ['s1-3', { fontScale: 75, lnSpcReduction: 10 }]]),
    });
    expect(off.differences.map((d) => d.detail)).toEqual([
      'text fit shrink 70%, line spacing -10% (expected shrink 75%, line spacing -10%)',
    ]);

    const removed = roundTrip(out, [{ op: 'setTextFit', id: 's1-3', fit: null }]);
    expect(xmlOf(removed.deck, SLIDE1)).toContain('<a:bodyPr wrap="square" lIns="91440"/>');
    expect(
      verify(out, removed.out, { expectedFit: new Map([['s1-3', null]]) }).differences,
    ).toEqual([]);
  });

  it('leaves a shape without a shrink fit alone when removing, and refuses non-text shapes', () => {
    const { records } = roundTrip(NO_NOTES, [{ op: 'setTextFit', id: 's1-4', fit: null }]);
    expect(records[0]!.notes).toEqual(['The shape had no shrink-on-overflow fit; nothing changed']);
    expectCode(
      () => beginEdit(reopen(NO_NOTES)).apply([{ op: 'setTextFit', id: 's1-5', fit: null }]),
      ErrorCode.OP_INVALID,
      /no text body/,
    );
    expectCode(
      () =>
        beginEdit(reopen(NO_NOTES)).apply([
          { op: 'setTextFit', id: 's1-9', fit: { fontScale: 90 } },
        ]),
      ErrorCode.OP_INVALID,
    );
    expectCode(
      () => beginEdit(reopen(NO_NOTES)).apply([{ op: 'setTextFit', id: 's1-99', fit: null }]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
  });

  it('creates a missing bodyPr, and the verifier sees other body changes', () => {
    const noBodyPr = buildDeck({
      slides: [
        {
          xml: slide(
            `<p:sp><p:nvSpPr><p:cNvPr id="3" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:p>${R('x')}</a:p></p:txBody></p:sp>`,
          ),
        },
      ],
    });
    const { out, deck } = roundTrip(noBodyPr, [
      { op: 'setTextFit', id: 's1-3', fit: { fontScale: 80 } },
    ]);
    expect(xmlOf(deck, SLIDE1)).toContain(
      '<p:txBody><a:bodyPr><a:normAutofit fontScale="80000"/></a:bodyPr><a:p>',
    );
    expect(verify(noBodyPr, out, { expectedFit: new Map([['s1-3', { fontScale: 80 }]]) }).ok).toBe(
      true,
    );
    const moved = roundTrip(NO_NOTES, [
      { op: 'setTextFit', id: 's1-3', fit: { fontScale: 80 } },
    ]).out;
    const inset = patch(moved).replace('ppt/slides/slide1.xml', 'lIns="91440"', 'lIns="0"').bytes();
    expect(
      verify(NO_NOTES, inset, {
        expectedFit: new Map([['s1-3', { fontScale: 80 }]]),
      }).differences.map((d) => d.detail),
    ).toEqual(['text body settings changed besides the fit']);
  });
});

describe('all AI ops together', () => {
  it('verifies a mixed run against the original', () => {
    const { out } = roundTrip(WITH_NOTES, [
      { op: 'replaceParagraphText', paragraphId: 's1-2/p0', text: 'Results for the quarter' },
      { op: 'setTextFit', id: 's1-3', fit: { fontScale: 80 } },
      { op: 'setAltText', id: 's1-5', text: 'Company logo' },
      { op: 'setAltText', id: 's1-7', text: null, decorative: true },
      { op: 'setNotes', slide: 1, text: 'Talk about the quarter' },
      { op: 'setNotes', slide: 2, text: 'Close' },
    ]);
    const report = verifyEdit(WITH_NOTES, out, {
      allowedParts: slidesOnly,
      expectedParagraphTexts: new Map([['s1-2/p0', 'Results for the quarter']]),
      expectedFit: new Map([['s1-3', { fontScale: 80 }]]),
      expectedAltText: new Map<string, string | null>([
        ['s1-5', 'Company logo'],
        ['s1-7', null],
      ]),
      expectedDecorative: new Map([['s1-7', true]]),
      expectedNotes: new Map([
        [1, 'Talk about the quarter'],
        [2, 'Close'],
      ]),
    });
    expect(report.differences).toEqual([]);
  });
});

describe('setParagraphRtl', () => {
  it('validates its fields', () => {
    expect(validateOperation({ op: 'setParagraphRtl', paragraphId: 's1-3/p0', rtl: true }).ok).toBe(
      true,
    );
    const r = validateOperation({ op: 'setParagraphRtl', paragraphId: 's1-3/p0', rtl: 'yes' });
    expect(r.ok).toBe(false);
  });

  it('sets rtl on an existing pPr and on a paragraph without one, verified and undoable', () => {
    const { out, records, deck } = roundTrip(NO_NOTES, [
      { op: 'setParagraphRtl', paragraphId: 's1-3/p0', rtl: true },
      { op: 'setParagraphRtl', paragraphId: 's1-3/p1', rtl: true },
      { op: 'setParagraphRtl', paragraphId: 's1-9/c1,0/p0', rtl: true },
    ]);
    expect(records[0]!.summary).toBe('Slide 1 paragraph s1-3/p0: right-to-left on');
    expect(deck.resolveParagraph('s1-3/p0').rtl.value).toBe(true);
    expect(deck.resolveParagraph('s1-3/p0').alignment.value).toBe('l');
    expect(deck.resolveParagraph('s1-3/p1').rtl.value).toBe(true);
    expect(deck.resolveParagraph('s1-9/c1,0/p0').rtl.value).toBe(true);
    expect(xmlOf(deck, SLIDE1)).toContain('<a:pPr algn="l" rtl="1"/>');
    const want = new Map([
      ['s1-3/p0', true],
      ['s1-3/p1', true],
      ['s1-9/c1,0/p0', true],
    ]);
    expect(verify(NO_NOTES, out, { expectedRtl: want }).differences).toEqual([]);
    const missing = verify(NO_NOTES, out, {});
    expect(missing.differences.map((d) => d.kind)).toEqual(['property', 'property', 'property']);
    const wrong = verify(NO_NOTES, out, {
      expectedRtl: new Map([...want, ['s1-3/p1', false]]),
    });
    expect(wrong.differences.map((d) => d.where)).toEqual(['s1-3/p1']);
  });

  it('works together with replaceParagraphText', () => {
    const deck = reopen(NO_NOTES);
    const before = snapshot(deck);
    const edit = beginEdit(deck);
    edit.apply([{ op: 'replaceParagraphText', paragraphId: 's1-10/p0', text: 'مرحبا' }]);
    edit.apply([{ op: 'setParagraphRtl', paragraphId: 's1-10/p0', rtl: true }]);
    const out = edit.write();
    expect(
      verify(NO_NOTES, out, {
        expectedParagraphTexts: new Map([['s1-10/p0', 'مرحبا']]),
        expectedRtl: new Map([['s1-10/p0', true]]),
      }).differences,
    ).toEqual([]);
    expect(
      verify(NO_NOTES, out, {
        expectedParagraphTexts: new Map([['s1-10/p0', 'مرحبا']]),
      }).differences.map((d) => d.kind),
    ).toEqual(['property']);
    edit.undoAll();
    expect(snapshot(deck)).toEqual(before);
  });

  it('clears rtl and refuses unknown paragraphs', () => {
    const { deck } = roundTrip(NO_NOTES, [
      { op: 'setParagraphRtl', paragraphId: 's1-3/p0', rtl: false },
    ]);
    expect(xmlOf(deck, SLIDE1)).toContain('<a:pPr algn="l" rtl="0"/>');
    expectCode(
      () =>
        beginEdit(reopen(NO_NOTES)).apply([
          { op: 'setParagraphRtl', paragraphId: 's1-3/p99', rtl: true },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
  });
});

describe('setParagraphProps', () => {
  it('validates its fields', () => {
    expect(
      validateOperation({ op: 'setParagraphProps', paragraphId: 's1-3/p0', alignment: 'l' }).ok,
    ).toBe(true);
    expect(
      validateOperation({ op: 'setParagraphProps', paragraphId: 's1-3/p0', alignment: 'left' }).ok,
    ).toBe(false);
    expect(
      validateOperation({ op: 'setParagraphProps', paragraphId: 's1-3/p0', spaceAfterPt: -1 }).ok,
    ).toBe(false);
  });

  it('sets alignment, margin, indent and spacing, verified and undoable', () => {
    const { out, records, deck } = roundTrip(NO_NOTES, [
      {
        op: 'setParagraphProps',
        paragraphId: 's1-3/p0',
        alignment: 'just',
        marginLeft: 285750,
        indent: -285750,
        spaceBeforePt: 6,
        spaceAfterPt: 3,
      },
      { op: 'setParagraphProps', paragraphId: 's1-3/p1', spaceAfterPt: 4 },
      { op: 'setParagraphProps', paragraphId: 's1-3/p1', spaceAfterPt: 5 },
    ]);
    expect(records[0]!.summary).toMatch(/alignment just, margin 285750, indent -285750/);
    const p0 = deck.resolveParagraph('s1-3/p0');
    expect([p0.alignment.value, p0.marginLeft.value, p0.indent.value]).toEqual([
      'just',
      285750,
      -285750,
    ]);
    expect(p0.spaceBefore.value).toEqual({ unit: 'pt', value: 6 });
    expect(deck.resolveParagraph('s1-3/p1').spaceAfter.value).toEqual({ unit: 'pt', value: 5 });
    const want = new Map<string, Record<string, unknown>>([
      [
        's1-3/p0',
        {
          alignment: 'just',
          marginLeft: 285750,
          indent: -285750,
          spaceBefore: { unit: 'pt', value: 6 },
          spaceAfter: { unit: 'pt', value: 3 },
        },
      ],
      ['s1-3/p1', { spaceAfter: { unit: 'pt', value: 5 } }],
    ]);
    expect(verify(NO_NOTES, out, { expectedParagraphProps: want }).differences).toEqual([]);
    expect(verify(NO_NOTES, out, {}).differences.length).toBe(6);
    const wrong = new Map(want);
    wrong.set('s1-3/p1', { spaceAfter: { unit: 'pt', value: 9 } });
    expect(verify(NO_NOTES, out, { expectedParagraphProps: wrong }).differences.length).toBe(1);
  });
});
