import { unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ErrorCode, openPackage, writePackage } from '../src/index.js';
import { addRelationship, removeRelationship } from '../src/internal.js';
import { loadDeck } from '../src/model/deck.js';
import { buildDeck, DEFAULT_LAYOUT, sp } from './helpers/deck-builder.js';
import { generateCorpus } from './helpers/corpus.js';

const NSDECL =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const slideXml = (body = '', attrs = ''): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}${attrs}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${body}</p:spTree></p:cSld></p:sld>`;
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const corpusDeck = async (name: string) =>
  (await generateCorpus()).find((d) => d.name === name)!.bytes;

describe('loadDeck', () => {
  it('loads notes-10 with notes text', async () => {
    const deck = loadDeck(openPackage(await corpusDeck('notes-10')));
    expect(deck.slides).toHaveLength(10);
    expect(deck.slides.map((s) => s.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const s of deck.slides) {
      expect(s.notesText).not.toBeNull();
      expect(s.layoutPart).not.toBeNull();
      expect(s.masterPart).not.toBeNull();
      expect(s.shapes.length).toBeGreaterThan(0);
    }
    expect(deck.slides[2]!.notesText).toContain('Speaker notes for slide');
    expect(deck.masterParts.length).toBeGreaterThan(0);
    expect(deck.layoutParts.length).toBeGreaterThan(0);
    expect(deck.themeParts.length).toBeGreaterThan(0);
    expect(deck.skipped).toEqual([]);
  });

  it('reads slide size', async () => {
    expect(loadDeck(openPackage(await corpusDeck('text-basic'))).slideSize).toEqual({
      cx: 9144000, // pptxgenjs LAYOUT_16x9 is 10in x 5.625in
      cy: 5143500,
    });
    expect(loadDeck(openPackage(await corpusDeck('layout-4x3'))).slideSize.cx).toBe(9144000);
  });

  it('defaults the slide size when sldSz is absent, and has no notes by default', () => {
    const bytes = buildDeck({
      slides: [{ xml: slideXml() }],
      presentation: (l) =>
        `<p:presentation ${NSDECL}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>${l}</p:presentation>`,
    });
    const deck = loadDeck(openPackage(bytes));
    expect(deck.slideSize).toEqual({ cx: 9144000, cy: 6858000 });
    expect(deck.warnings).toEqual([]);
    expect(deck.slides[0]!.notesText).toBeNull();
    expect(deck.slides[0]!.hidden).toBe(false);
  });

  it('flags hidden slides', () => {
    const deck = loadDeck(
      openPackage(buildDeck({ slides: [{ xml: slideXml('', ' show="0"') }, { xml: slideXml() }] })),
    );
    expect(deck.slides.map((s) => s.hidden)).toEqual([true, false]);
  });

  it('reads sections', () => {
    const bytes = buildDeck({
      slides: [{ xml: slideXml() }, { xml: slideXml() }, { xml: slideXml() }],
      presentation: (l) =>
        `<p:presentation ${NSDECL}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>${l}<p:sldSz cx="12192000" cy="6858000"/>` +
        '<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">' +
        '<p14:section name="Intro" id="{A}"><p14:sldIdLst><p14:sldId id="256"/></p14:sldIdLst></p14:section>' +
        '<p14:section name="Body" id="{B}"><p14:sldIdLst><p14:sldId id="257"/><p14:sldId id="258"/><p14:sldId id="999"/></p14:sldIdLst></p14:section>' +
        '</p14:sectionLst></p:ext></p:extLst></p:presentation>',
    });
    expect(loadDeck(openPackage(bytes)).sections).toEqual([
      { name: 'Intro', slideIndexes: [1] },
      { name: 'Body', slideIndexes: [2, 3] },
    ]);
  });

  it('warns MISSING_LAYOUT without throwing when a layout part is missing', () => {
    const deck = loadDeck(
      openPackage(buildDeck({ slides: [{ xml: slideXml() }], omitLayoutPart: [0] })),
    );
    expect(deck.slides[0]!.layoutPart).toBeNull();
    expect(deck.slides[0]!.masterPart).toBeNull();
    expect(deck.warnings.some((w) => w.code === 'MISSING_LAYOUT')).toBe(true);
  });

  it('warns MISSING_LAYOUT when a slide has no layout relationship', () => {
    const pkg = openPackage(buildDeck({ slides: [{ xml: slideXml() }] }));
    removeRelationship(pkg, '/ppt/slides/slide1.xml', 'rId1');
    const deck = loadDeck(pkg);
    expect(deck.slides[0]!.layoutPart).toBeNull();
    expect(deck.warnings.map((w) => w.code)).toContain('MISSING_LAYOUT');
  });

  it('warns MISSING_THEME when the theme part is missing', () => {
    const deck = loadDeck(
      openPackage(buildDeck({ slides: [{ xml: slideXml() }], omitTheme: true })),
    );
    expect(deck.warnings.some((w) => w.code === 'MISSING_THEME')).toBe(true);
    expect(deck.themeParts).toEqual([]);
  });

  it('warns MISSING_MASTER when the layout has no master', () => {
    const pkg = openPackage(buildDeck({ slides: [{ xml: slideXml() }] }));
    removeRelationship(pkg, '/ppt/slideLayouts/slideLayout1.xml', 'rId1');
    const deck = loadDeck(pkg);
    expect(deck.slides[0]!.layoutPart).toBe('/ppt/slideLayouts/slideLayout1.xml');
    expect(deck.slides[0]!.masterPart).toBeNull();
    expect(deck.warnings.map((w) => w.code)).toContain('MISSING_MASTER');
  });

  it('detects a layout/master reference loop without hanging', () => {
    const pkg = openPackage(buildDeck({ slides: [{ xml: slideXml() }] }));
    const layout = '/ppt/slideLayouts/slideLayout1.xml';
    removeRelationship(pkg, layout, 'rId1');
    addRelationship(pkg, layout, `${REL}/slideMaster`, 'slideLayout1.xml');
    const deck = loadDeck(pkg);
    expect(deck.warnings.some((w) => w.code === 'REFERENCE_LOOP')).toBe(true);
    expect(deck.slides[0]!.masterPart).toBeNull();
  });

  it('warns BAD_REFERENCE and omits a slide whose part is missing', () => {
    const files: Record<string, Uint8Array> = unzipSync(
      buildDeck({ slides: [{ xml: slideXml() }, { xml: slideXml() }] }),
    );
    delete files['ppt/slides/slide1.xml'];
    const ct = new TextDecoder().decode(files['[Content_Types].xml']!);
    files['[Content_Types].xml'] = new TextEncoder().encode(
      ct.replace(/<Override PartName="\/ppt\/slides\/slide1\.xml"[^>]*\/>/, ''),
    );
    const deck = loadDeck(openPackage(Uint8Array.from(zipSync(files))));
    expect(deck.slides).toHaveLength(1);
    expect(deck.slides[0]!.partName).toBe('/ppt/slides/slide2.xml');
    expect(deck.slides[0]!.index).toBe(1);
    expect(deck.warnings.some((w) => w.code === 'BAD_REFERENCE')).toBe(true);
  });

  it('warns BAD_REFERENCE for a sldId whose relationship is unknown', () => {
    const bytes = buildDeck({
      slides: [{ xml: slideXml() }],
      presentation: (l) =>
        `<p:presentation ${NSDECL}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>${l.replace('</p:sldIdLst>', '<p:sldId id="300" r:id="rIdNope"/></p:sldIdLst>')}</p:presentation>`,
    });
    const deck = loadDeck(openPackage(bytes));
    expect(deck.slides).toHaveLength(1);
    expect(deck.warnings.filter((w) => w.code === 'BAD_REFERENCE')).toHaveLength(1);
  });

  it('notesText is the body placeholder text joined by newlines', () => {
    const notes = `<?xml version="1.0"?><p:notes ${NSDECL}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${sp({ id: 2, name: 'Slide Image', ph: { type: 'sldImg' }, inner: '<p:txBody><a:bodyPr/><a:p><a:r><a:t>IMG</a:t></a:r></a:p></p:txBody>' })}${sp({ id: 3, name: 'Notes', ph: { type: 'body', idx: 1 }, inner: '<p:txBody><a:bodyPr/><a:p><a:r><a:t>One</a:t></a:r></a:p><a:p><a:r><a:t>Two</a:t></a:r><a:r><a:t>!</a:t></a:r></a:p></p:txBody>' })}</p:spTree></p:cSld></p:notes>`;
    const deck = loadDeck(openPackage(buildDeck({ slides: [{ xml: slideXml(), notes }] })));
    expect(deck.slides[0]!.notesText).toBe('One\nTwo!');
  });

  it('does not change package output', async () => {
    const bytes = await corpusDeck('notes-10');
    const pkg = openPackage(bytes);
    const deck = loadDeck(pkg);
    void deck.slides.map((s) => [s.hidden, s.notesText, s.shapes]);
    void deck.skipped;
    expect(writePackage(pkg)).toEqual(writePackage(openPackage(bytes)));
  });

  it('warn() de-duplicates identical warnings', () => {
    const deck = loadDeck(openPackage(buildDeck({ slides: [{ xml: slideXml() }] })));
    deck.warn({ code: 'MISSING_THEME', detail: 'x' });
    deck.warn({ code: 'MISSING_THEME', detail: 'x' });
    expect(deck.warnings.filter((w) => w.detail === 'x')).toHaveLength(1);
  });

  it('loads a template with zero slides', () => {
    const files: Record<string, Uint8Array> = unzipSync(
      buildDeck({ slides: [], layouts: [DEFAULT_LAYOUT] }),
    );
    const ct = new TextDecoder().decode(files['[Content_Types].xml']!);
    files['[Content_Types].xml'] = new TextEncoder().encode(
      ct.replace('presentation.main+xml', 'template.main+xml'),
    );
    const pkg = openPackage(Uint8Array.from(zipSync(files)));
    expect(pkg.kind).toBe('potx');
    const deck = loadDeck(pkg);
    expect(deck.slides).toHaveLength(0);
    expect(deck.sections).toEqual([]);
    expect(deck.masterParts).toHaveLength(1);
  });

  it('treats show="false" as hidden', () => {
    const deck = loadDeck(
      openPackage(buildDeck({ slides: [{ xml: slideXml('', ' show="false"') }] })),
    );
    expect(deck.slides[0]!.hidden).toBe(true);
  });

  it('warns BAD_REFERENCE when the notes slide part is missing', () => {
    const notes = `<?xml version="1.0"?><p:notes ${NSDECL}><p:cSld><p:spTree/></p:cSld></p:notes>`;
    const pkg = openPackage(buildDeck({ slides: [{ xml: slideXml(), notes }] }));
    removeRelationship(pkg, '/ppt/slides/slide1.xml', 'rId2');
    addRelationship(pkg, '/ppt/slides/slide1.xml', `${REL}/notesSlide`, '../notesSlides/gone.xml');
    const deck = loadDeck(pkg);
    expect(deck.slides[0]!.notesText).toBeNull();
    expect(deck.warnings.map((w) => w.code)).toContain('BAD_REFERENCE');
  });

  it('warns MISSING_MASTER when the layout master part is missing', () => {
    const pkg = openPackage(buildDeck({ slides: [{ xml: slideXml() }] }));
    const layout = '/ppt/slideLayouts/slideLayout1.xml';
    removeRelationship(pkg, layout, 'rId1');
    addRelationship(pkg, layout, `${REL}/slideMaster`, '../slideMasters/gone.xml');
    const deck = loadDeck(pkg);
    expect(deck.slides[0]!.masterPart).toBeNull();
    expect(deck.warnings.map((w) => w.code)).toContain('MISSING_MASTER');
  });

  it('exports MODEL_ID_NOT_FOUND', () => {
    expect(ErrorCode.MODEL_ID_NOT_FOUND).toBe('MODEL_ID_NOT_FOUND');
  });
});
