import { describe, expect, it } from 'vitest';
import {
  appendDeck,
  convertToPresentation,
  loadDeck,
  openPackage,
  PptxError,
  removeMacros,
  setSections,
  verifyMerge,
  verifyPackage,
  writePackage,
} from '../src/index.js';
import { NS, nsView } from '../src/internal.js';
import type { PptxPackage } from '../src/index.js';
import { generateCorpus } from './helpers/corpus.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';
import { patch } from './helpers/opc-patch.js';
import { buildNumberedDeck, buildRichDeck } from './helpers/structure-decks.js';

const SLIDE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide';

function merge(...decks: Uint8Array[]): Uint8Array {
  const target = openPackage(decks[0]!);
  for (const d of decks.slice(1)) appendDeck(target, openPackage(d));
  return writePackage(target);
}

/** Slide texts of a deck (shape texts joined), in order. */
const texts = (bytes: Uint8Array): string[] =>
  loadDeck(openPackage(bytes)).slides.map((s) =>
    s.shapes
      .map((sh) => sh.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('/'))
      .join('|'),
  );

function ids(pkg: PptxPackage) {
  const doc = pkg.getXml(pkg.mainPart);
  const v = nsView(doc);
  const list = (lst: string, item: string) => {
    const el = v.child(doc.root, NS.P, lst);
    return el ? v.children(el, NS.P, item).map((e) => Number(v.attr(e, 'id'))) : [];
  };
  const masters = list('sldMasterIdLst', 'sldMasterId');
  const layouts: number[] = [];
  for (const r of pkg.relationships(pkg.mainPart)) {
    if (!r.type.endsWith('/slideMaster')) continue;
    const m = pkg.resolve(pkg.mainPart, r)!;
    const md = pkg.getXml(m);
    const mv = nsView(md);
    const ll = mv.child(md.root, NS.P, 'sldLayoutIdLst')!;
    layouts.push(...mv.children(ll, NS.P, 'sldLayoutId').map((e) => Number(mv.attr(e, 'id'))));
  }
  return { slides: list('sldIdLst', 'sldId'), masters, layouts };
}

const mainRels = (pkg: PptxPackage, suffix: string) =>
  pkg.relationships(pkg.mainPart).filter((r) => r.type.endsWith(suffix));

describe('appendDeck', () => {
  it('merges corpus decks (charts, images, notes, masters) keeping every slide and design', async () => {
    const corpus = await generateCorpus();
    const pick = (n: string) => corpus.find((c) => c.name === n)!.bytes;
    const inputs = [pick('charts'), pick('images'), pick('notes-10'), pick('master')];
    const out = merge(...inputs);
    expect(verifyPackage(out).ok).toBe(true);
    const report = verifyMerge(inputs, out);
    expect(report.differences).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.counts.slides).toBe(2 + 1 + 10 + 1);
    expect(texts(out)).toEqual(inputs.flatMap(texts));

    const pkg = openPackage(out);
    const all = ids(pkg);
    expect(all.slides).toHaveLength(14);
    expect(new Set(all.slides).size).toBe(14);
    expect(Math.min(...all.slides)).toBeGreaterThanOrEqual(256);
    const shared = [...all.masters, ...all.layouts];
    expect(new Set(shared).size).toBe(shared.length);
    expect(Math.min(...shared)).toBeGreaterThanOrEqual(2147483648);
    expect(all.masters).toHaveLength(4);
    // charts and their embedded workbooks came along
    const charts = pkg.listParts().filter((p) => /\/charts\/chart\d+\.xml$/.test(p));
    expect(charts).toHaveLength(2);
    for (const c of charts) {
      const emb = pkg.relationships(c).find((r) => r.type.endsWith('/package'));
      expect(emb && pkg.hasPart(pkg.resolve(c, emb)!)).toBe(true);
    }
    // one notes master, used by every notes slide
    expect(mainRels(pkg, '/notesMaster')).toHaveLength(1);
    const deck = loadDeck(pkg);
    expect(deck.slides.slice(3, 13).map((s) => s.notesText)).toEqual(
      Array.from({ length: 10 }, (_, i) => `Speaker notes for slide ${i + 1}`),
    );
    // input bytes are untouched
    expect(verifyMerge(inputs, out).ok).toBe(true);
  });

  it('merges a rich deck into itself twice: comments, links, sections, table, chart', () => {
    const rich = buildRichDeck();
    const out = merge(rich, rich, rich);
    const report = verifyMerge([rich, rich, rich], out);
    expect(report.differences).toEqual([]);
    const pkg = openPackage(out);
    const deck = loadDeck(pkg);
    expect(deck.slides).toHaveLength(12);
    // the slide jump on each copy of slide 1 goes to that copy's slide 3
    for (const k of [0, 1, 2]) {
      const s1 = deck.slides[k * 4]!;
      const jump = pkg.relationships(s1.partName).find((r) => r.type === SLIDE_REL)!;
      expect(pkg.resolve(s1.partName, jump)).toBe(deck.slides[k * 4 + 2]!.partName);
    }
    // legacy comment authors: each appended deck gets its own author ids
    const authors = pkg.getXml('/ppt/commentAuthors.xml');
    const av = nsView(authors);
    expect(av.children(authors.root, NS.P, 'cmAuthor').map((a) => av.attr(a, 'id'))).toEqual([
      '0',
      '1',
      '2',
    ]);
    const comments = pkg
      .listParts()
      .filter((p) => /\/comments\/comment\d+\.xml$/.test(p))
      .map((p) => {
        const d = pkg.getXml(p);
        const v = nsView(d);
        return v.children(d.root, NS.P, 'cm').map((c) => v.attr(c, 'authorId'));
      });
    expect(comments).toEqual([
      ['0', '0'],
      ['1', '1'],
      ['2', '2'],
    ]);
    // modern authors are matched by id: still one
    const modern = pkg.getXml('/ppt/authors.xml');
    expect(modern.root.children.filter((c) => c.type === 'element')).toHaveLength(1);
    // activeX, VML and embeddings copied per deck
    expect(
      pkg.listParts().filter((p) => p.includes('/activeX/') && p.endsWith('.xml')),
    ).toHaveLength(3);
    expect(pkg.listParts().filter((p) => p.includes('/embeddings/'))).toHaveLength(3);
  });

  it('copies the notes master when the first deck has none', () => {
    const plain = buildDeck({
      slides: [{ xml: buildDeckSlide('No notes here') }],
    });
    const withNotes = buildNumberedDeck(2);
    const target = openPackage(plain);
    expect(mainRels(target, '/notesMaster')).toHaveLength(0);
    appendDeck(target, openPackage(withNotes));
    const out = writePackage(target);
    expect(verifyMerge([plain, withNotes], out).ok).toBe(true);
    const pkg = openPackage(out);
    expect(mainRels(pkg, '/notesMaster')).toHaveLength(1);
    const doc = pkg.getXml(pkg.mainPart);
    const v = nsView(doc);
    const names = v.children(doc.root).map((c) => v.local(c));
    expect(names.indexOf('notesMasterIdLst')).toBeGreaterThan(names.indexOf('sldMasterIdLst'));
    expect(names.indexOf('notesMasterIdLst')).toBeLessThan(names.indexOf('sldIdLst'));
    expect(loadDeck(pkg).slides.map((s) => s.notesText)).toEqual([null, 'Notes 1', 'Notes 2']);
  });

  it('merges table styles by GUID and copies them when the first deck has none', () => {
    const style = (id: string, name: string) =>
      `<a:tblStyle styleId="${id}" styleName="${name}"><a:wholeTbl><a:tcTxStyle><a:fontRef idx="minor"><a:prstClr val="black"/></a:fontRef></a:tcTxStyle></a:wholeTbl></a:tblStyle>`;
    const ts = (inner: string) =>
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{A}">${inner}</a:tblStyleLst>`;
    const a = buildDeck({
      slides: [{ xml: buildDeckSlide('A') }],
      tableStyles: ts(style('{A}', 'A')),
    });
    const b = buildDeck({
      slides: [{ xml: buildDeckSlide('B') }],
      tableStyles: ts(style('{A}', 'A') + style('{B}', 'B')),
    });
    const none = buildDeck({ slides: [{ xml: buildDeckSlide('C') }] });
    const t1 = openPackage(a);
    expect(appendDeck(t1, openPackage(b)).tableStyles).toBe(1);
    const pkg = openPackage(writePackage(t1));
    const doc = pkg.getXml('/ppt/tableStyles.xml');
    expect(doc.root.children.filter((c) => c.type === 'element')).toHaveLength(2);

    const t2 = openPackage(none);
    expect(appendDeck(t2, openPackage(b)).tableStyles).toBe(2);
    const out = writePackage(t2);
    expect(verifyPackage(out).ok).toBe(true);
    expect(mainRels(openPackage(out), '/tableStyles')).toHaveLength(1);
  });

  it('reports slide size, text defaults, custom shows and embedded fonts it cannot carry over', async () => {
    const corpus = await generateCorpus();
    const wide = corpus.find((c) => c.name === 'text-basic')!.bytes;
    const narrow = corpus.find((c) => c.name === 'layout-4x3')!.bytes;
    const res = appendDeck(openPackage(wide), openPackage(narrow));
    expect(res.notes.map((n) => n.code)).toContain('SLIDE_SIZE_DIFFERS');

    const rich = buildRichDeck(); // custom show, own default text style
    const fonts = patch(rich)
      .replace(
        'ppt/presentation.xml',
        '<p:custShowLst>',
        '<p:embeddedFontLst><p:embeddedFont><p:font typeface="X"/></p:embeddedFont></p:embeddedFontLst><p:custShowLst>',
      )
      .replace('ppt/presentation.xml', 'sz="1800"', 'sz="2000"')
      .bytes();
    const codes = appendDeck(openPackage(wide), openPackage(fonts)).notes.map((n) => n.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'CUSTOM_SHOWS_DROPPED',
        'EMBEDDED_FONTS_DROPPED',
        'TEXT_DEFAULTS_DIFFER',
      ]),
    );
  });

  it('accepts property drift only where the default text style differs', () => {
    const a = buildDeck({ slides: [{ xml: buildDeckSlide('A', true) }] });
    const b = patch(buildDeck({ slides: [{ xml: buildDeckSlide('B', true) }] }))
      .replace('ppt/presentation.xml', 'sz="1800"', 'sz="2400"')
      .bytes();
    const out = merge(a, b);
    const report = verifyMerge([a, b], out);
    expect(report.ok).toBe(true);
    expect(report.styleDrift[0]).toBe(0);
    expect(report.styleDrift[1]).toBeGreaterThan(0);
  });

  it('still catches explicit run properties that change when the defaults differ', () => {
    const slide = buildDeckSlide('B', true).replace(
      '<a:rPr lang="en-US"/>',
      '<a:rPr lang="en-US" sz="1400"/>',
    );
    const a = buildDeck({ slides: [{ xml: buildDeckSlide('A', true) }] });
    const b = patch(buildDeck({ slides: [{ xml: slide }] }))
      .replace('ppt/presentation.xml', 'sz="1800"', 'sz="2400"')
      .bytes();
    const out = merge(a, b);
    expect(verifyMerge([a, b], out).ok).toBe(true);
    const bad = patch(out).replace('ppt/slides/slide2.xml', 'sz="1400"', 'sz="1600"').bytes();
    const report = verifyMerge([a, b], bad);
    expect(report.differences.map((d) => d.detail)).toContain('size 14 → 16');
  });

  it('compares integrity problems by identity, not by count', () => {
    const a = buildNumberedDeck(1);
    const broken = patch(buildNumberedDeck(1))
      .rel('ppt/slides/slide1.xml', 'rIdGone', 'http://example.com/custom', '../media/missing.png')
      .bytes();
    const target = openPackage(a);
    const res = appendDeck(target, openPackage(broken));
    const out = writePackage(target);
    const maps = [undefined, res.partMap];
    expect(verifyMerge([a, broken], out, maps).ok).toBe(true);
    // without the part map the source's problem is not recognised under its new part name
    expect(verifyMerge([a, broken], out).ok).toBe(false);
    const other = patch(out)
      .replace('ppt/slides/_rels/slide2.xml.rels', '../media/missing.png', '../media/other.png')
      .bytes();
    const r = verifyMerge([a, broken], other, maps);
    expect(r.differences.map((d) => d.kind)).toEqual(['integrity']);
    expect(r.differences[0]!.detail).toMatch(/other\.png/);
  });

  it('notes dangling relationships in the source and keeps them as they were', () => {
    const broken = patch(buildNumberedDeck(1))
      .rel('ppt/slides/slide1.xml', 'rIdGone', 'http://example.com/custom', '../media/missing.png')
      .bytes();
    const res = appendDeck(openPackage(buildNumberedDeck(1)), openPackage(broken));
    expect(res.notes.map((n) => n.code)).toEqual(['DANGLING_RELATIONSHIP']);
  });

  it('refuses to append a deck to itself and ignores a deck without slides', () => {
    const pkg = openPackage(buildNumberedDeck(1));
    expect(() => appendDeck(pkg, pkg)).toThrow(PptxError);
    const empty = buildDeck({ slides: [] });
    const res = appendDeck(pkg, openPackage(empty));
    expect(res.slideIds).toEqual([]);
  });

  it('gives appended slides ids above the highest one in use', () => {
    const t = openPackage(buildNumberedDeck(3));
    const res = appendDeck(t, openPackage(buildNumberedDeck(2)));
    expect(res.slideIds).toEqual([259, 260]);
    expect(res.slideParts).toEqual(['/ppt/slides/slide4.xml', '/ppt/slides/slide5.xml']);
    expect(res.masters).toBe(1);
    expect(res.layouts).toBe(1);
  });
});

describe('appendDeck shareDesigns', () => {
  const masterCount = (bytes: Uint8Array): number =>
    openPackage(bytes)
      .listParts()
      .filter((p) => /slideMasters\/slideMaster\d+\.xml$/.test(p)).length;
  const layoutCount = (bytes: Uint8Array): number =>
    openPackage(bytes)
      .listParts()
      .filter((p) => /slideLayouts\/slideLayout\d+\.xml$/.test(p)).length;

  it('uses the first deck master and layouts when a deck shares the template', () => {
    const rich = buildRichDeck();
    const target = openPackage(rich);
    const r1 = appendDeck(target, openPackage(rich), { shareDesigns: true });
    const r2 = appendDeck(target, openPackage(rich), { shareDesigns: true });
    const out = writePackage(target);
    expect(r1.sharedMasters).toBe(1);
    expect(r2.sharedMasters).toBe(1);
    expect(r1.masters).toBe(0);
    expect(masterCount(out)).toBe(masterCount(rich));
    expect(layoutCount(out)).toBe(layoutCount(rich));
    expect(verifyMerge([rich, rich, rich], out).differences).toEqual([]);
    expect(verifyPackage(out).problems).toEqual(verifyPackage(rich).problems);
    expect(loadDeck(openPackage(out)).slides).toHaveLength(12);
  });

  it('copies a master that differs, even slightly', () => {
    const rich = buildRichDeck();
    const other = patch(rich)
      .replace('ppt/slideMasters/slideMaster1.xml', '</p:cSld>', '<!-- x --></p:cSld>')
      .bytes();
    const target = openPackage(rich);
    const r = appendDeck(target, openPackage(other), { shareDesigns: true });
    expect(r.sharedMasters).toBe(0);
    expect(r.masters).toBe(1);
    expect(verifyMerge([rich, other], writePackage(target)).differences).toEqual([]);
  });

  it('keeps every corpus deck verified when designs are shared', async () => {
    const corpus = await generateCorpus();
    for (const a of corpus.slice(0, 6)) {
      const target = openPackage(a.bytes);
      for (const b of corpus.slice(0, 6))
        appendDeck(target, openPackage(b.bytes), { shareDesigns: true });
      const out = writePackage(target);
      expect(
        verifyMerge([a.bytes, ...corpus.slice(0, 6).map((c) => c.bytes)], out).differences,
        a.name,
      ).toEqual([]);
    }
  }, 60000);
});

describe('setSections', () => {
  it('replaces the sections and can remove them', () => {
    const pkg = openPackage(buildNumberedDeck(4, [['Old', [256, 257, 258, 259]]]));
    setSections(pkg, [
      { name: 'First & <one>', slideIds: [256, 257] },
      { name: 'Second', slideIds: [258, 259] },
    ]);
    const out = writePackage(pkg);
    const secs = loadDeck(openPackage(out)).sections;
    expect(secs).toEqual([
      { name: 'First & <one>', slideIndexes: [1, 2] },
      { name: 'Second', slideIndexes: [3, 4] },
    ]);
    const again = openPackage(out);
    setSections(again, []);
    expect(loadDeck(openPackage(writePackage(again))).sections).toEqual([]);
    // a deck without an extLst gets one
    const plain = openPackage(buildNumberedDeck(1));
    setSections(plain, [{ name: 'All', slideIds: [256] }]);
    expect(loadDeck(openPackage(writePackage(plain))).sections).toHaveLength(1);
  });
});

describe('convertToPresentation', () => {
  it('turns a template into a presentation and refuses a macro deck', () => {
    const potx = patch(buildNumberedDeck(1))
      .override(
        'ppt/presentation.xml',
        'application/vnd.openxmlformats-officedocument.presentationml.template.main+xml',
      )
      .bytes();
    const pkg = openPackage(potx);
    expect(pkg.kind).toBe('potx');
    expect(convertToPresentation(pkg)).toBe(true);
    expect(convertToPresentation(pkg)).toBe(false);
    expect(openPackage(writePackage(pkg)).kind).toBe('pptx');

    const pptm = openPackage(buildRichDeck({ macros: true }));
    expect(() => convertToPresentation(pptm)).toThrow(PptxError);
    removeMacros(pptm);
    expect(convertToPresentation(pptm)).toBe(false);
  });
});

describe('verifyMerge', () => {
  it('catches a wrong slide count, changed text, kinds and unreadable output', () => {
    const a = buildNumberedDeck(2);
    const b = buildNumberedDeck(1);
    const good = merge(a, b);
    expect(verifyMerge([a, b], good).ok).toBe(true);
    expect(verifyMerge([a, b, b], good).differences[0]!.kind).toBe('slideCount');
    const edited = patch(good).replace('ppt/slides/slide3.xml', 'Point 1', 'Point X').bytes();
    expect(verifyMerge([a, b], edited).differences.map((d) => d.kind)).toContain('text');
    const potx = patch(good)
      .override(
        'ppt/presentation.xml',
        'application/vnd.openxmlformats-officedocument.presentationml.template.main+xml',
      )
      .bytes();
    expect(verifyMerge([a, b], potx).differences.map((d) => d.kind)).toContain('kind');
    expect(verifyMerge([a, b], new Uint8Array([1, 2, 3])).differences[0]!.kind).toBe('integrity');
    const hidden = patch(good)
      .replace('ppt/slides/slide3.xml', '<p:sld ', '<p:sld show="0" ')
      .bytes();
    expect(verifyMerge([a, b], hidden).differences.map((d) => d.kind)).toContain('hidden');
    const notes = patch(good)
      .replace('ppt/notesSlides/notesSlide3.xml', 'Notes 1', 'Notes Y')
      .bytes();
    expect(verifyMerge([a, b], notes).differences.map((d) => d.kind)).toContain('notes');
    const dangling = patch(good)
      .rel('ppt/slides/slide3.xml', 'rIdX', 'http://example.com/custom', '../media/none.png')
      .bytes();
    expect(verifyMerge([a, b], dangling).differences.map((d) => d.kind)).toContain('integrity');
  });

  it('catches a moved shape and a swapped picture image', () => {
    const rich = buildRichDeck();
    const out = merge(rich, rich);
    expect(verifyMerge([rich, rich], out).differences).toEqual([]);
    const moved = patch(out)
      .replace(
        'ppt/slides/slide6.xml',
        '<a:off x="600000" y="2000000"/>',
        '<a:off x="0" y="2000000"/>',
      )
      .bytes();
    expect(verifyMerge([rich, rich], moved).differences.map((d) => d.kind)).toContain('geometry');
    const swapped = patch(out)
      .replace('ppt/slides/_rels/slide6.xml.rels', '../media/image3.png', '../media/ctl.jpeg')
      .bytes();
    expect(
      verifyMerge([rich, rich], swapped)
        .differences.map((d) => d.detail)
        .join(),
    ).toMatch(/^fill .*picture/);
  });

  it('catches a slide jump pointing at the wrong copy', () => {
    const rich = buildRichDeck();
    const out = merge(rich, rich);
    const bad = patch(out)
      .replace('ppt/slides/_rels/slide5.xml.rels', /Target="slide\d+\.xml"/, 'Target="slide3.xml"')
      .bytes();
    expect(
      verifyMerge([rich, rich], bad)
        .differences.map((d) => d.detail)
        .join(),
    ).toMatch(/link/);
  });
});

function buildDeckSlide(text: string, textBox = false): string {
  const shape = textBox
    ? sp({
        id: 2,
        name: 'Text 2',
        xfrm: { x: 500000, y: 500000, cx: 4000000, cy: 1000000 },
        inner: txBody(`<a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p>`),
      })
    : sp({
        id: 2,
        name: 'Title 2',
        ph: { type: 'title' },
        inner: txBody(`<a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p>`),
      });
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
    '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
    shape +
    '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
  );
}
