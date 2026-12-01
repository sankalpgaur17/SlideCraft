import { describe, expect, it } from 'vitest';
import { openPackage, verifyPackage } from '../src/index.js';
import { serializeXml } from '../src/xml/serialize.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';

const title = sp({
  id: 2,
  name: 'Title 1',
  ph: { type: 'title' },
  inner: txBody('<a:p><a:r><a:t>Hello</a:t></a:r></a:p>'),
});
const slide = (inner: string): string =>
  `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:spTree></p:cSld></p:sld>`;

describe('buildDeck', () => {
  it('builds a package that opens and verifies', () => {
    const bytes = buildDeck({ slides: [{ xml: slide(title) }] });
    const pkg = openPackage(bytes);
    expect(pkg.hasPart('/ppt/slides/slide1.xml')).toBe(true);
    expect(pkg.hasPart('/ppt/slideLayouts/slideLayout1.xml')).toBe(true);
    const r = verifyPackage(bytes);
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.slideCount).toBe(1);
    for (const n of pkg.listParts().filter((x) => x.endsWith('.xml'))) {
      expect(() => pkg.getXml(n), n).not.toThrow();
    }
  });

  it('supports notes, extra parts, multiple layouts and table styles', () => {
    const bytes = buildDeck({
      layouts: [
        '<p:sldLayout xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>',
      ],
      slides: [
        {
          xml: slide(title),
          notes: '<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>',
        },
        { xml: slide(title), layout: 0 },
      ],
      tableStyles:
        '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{X}"/>',
      extraParts: [
        {
          name: '/ppt/custom/x.xml',
          contentType: 'application/xml',
          xml: '<x/>',
          relFrom: '/ppt/slides/slide1.xml',
          relType: 'urn:t',
        },
        { name: '/ppt/custom/y.xml', contentType: 'application/xml', xml: '<y/>' },
      ],
    });
    const pkg = openPackage(bytes);
    expect(pkg.hasPart('/ppt/notesSlides/notesSlide1.xml')).toBe(true);
    expect(pkg.hasPart('/ppt/notesMasters/notesMaster1.xml')).toBe(true);
    expect(pkg.hasPart('/ppt/tableStyles.xml')).toBe(true);
    const pres = serializeXml(pkg.getXml('/ppt/presentation.xml'));
    expect(pres).toMatch(
      /<\/p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rIdNotesMaster"\/><\/p:notesMasterIdLst><p:sldIdLst>/,
    );
    expect(pkg.hasPart('/ppt/custom/x.xml')).toBe(true);
    expect(verifyPackage(bytes).ok).toBe(true);
  });

  it('uses Times New Roman for the minor Arab script font', () => {
    const pkg = openPackage(buildDeck({ slides: [{ xml: slide(title) }] }));
    const theme = serializeXml(pkg.getXml('/ppt/theme/theme1.xml'));
    const minor = /<a:minorFont>[\s\S]*?<\/a:minorFont>/.exec(theme)![0];
    expect(minor).toContain('<a:font script="Arab" typeface="Times New Roman"/>');
  });

  it('opens with omitTheme', () => {
    const bytes = buildDeck({ slides: [{ xml: slide(title) }], omitTheme: true });
    const pkg = openPackage(bytes);
    expect(pkg.hasPart('/ppt/theme/theme1.xml')).toBe(false);
  });

  it('opens with a dangling layout part', () => {
    const bytes = buildDeck({ slides: [{ xml: slide(title) }], omitLayoutPart: [0] });
    const pkg = openPackage(bytes);
    expect(pkg.hasPart('/ppt/slideLayouts/slideLayout1.xml')).toBe(false);
  });

  it('sp and txBody helpers cover options', () => {
    expect(sp({ id: 3, name: 'X' })).toContain('<p:sp>');
    const s = sp({
      id: 4,
      name: 'Y',
      ph: { type: 'body', idx: 1 },
      xfrm: { x: 1, y: 2, cx: 3, cy: 4 },
    });
    expect(s).toContain('idx="1"');
    expect(s).toContain('<a:off x="1" y="2"/>');
    expect(txBody('<a:p/>', { bodyPr: 'wrap="none"', lstStyle: '<a:lvl1pPr/>' })).toContain(
      'wrap="none"',
    );
  });
});
