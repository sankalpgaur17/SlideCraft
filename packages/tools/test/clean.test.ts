import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { cleanFile, ToolError } from '../src/index.js';
import { generateCorpus } from '../../pptx-core/test/helpers/corpus.js';
import { buildFixtureDecks } from '../../pptx-core/test/helpers/fixture-decks.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { buildNumberedDeck, buildRichDeck } from '../../pptx-core/test/helpers/structure-decks.js';

const xml = (bytes: Uint8Array, name: string): string => patch(bytes).text(name);
const names = (bytes: Uint8Array): string[] => openPackage(bytes).listParts();

describe('cleanFile', () => {
  it('cleans comments, metadata, custom properties and the thumbnail by default', () => {
    const input = buildRichDeck();
    const copy = input.slice();
    const r = cleanFile(input, { fileName: 'Board deck.pptx' });
    expect(input).toEqual(copy);
    expect(r.fileName).toBe('Board deck-clean.pptx');
    expect(r.report).toMatchObject({
      changed: true,
      notes: 0,
      comments: 3,
      customProperties: true,
      thumbnail: true,
      hiddenSlides: [],
      hyperlinks: 0,
      macros: false,
      activeX: 1, // ActiveX controls go with macros, also in a .pptx
      convertedToPptx: false,
      animationsRemoved: [4],
      externalLinks: [{ slide: 3, target: 'file:///C:/data/book.xlsx' }],
    });
    expect(r.report.metadataFields).toContain('creator');
    expect(r.report.sizeBefore).toBe(input.length);
    expect(r.report.sizeAfter).toBe(r.bytes.length);
    expect(verifyPackage(r.bytes).ok).toBe(true);
    const deck = loadDeck(openPackage(r.bytes));
    expect(deck.slides.length).toBe(4);
    expect(deck.slides[0]!.notesText).toContain('Intro notes');
    expect(names(r.bytes)).not.toContain('/ppt/comments/comment1.xml');
    expect(names(r.bytes)).not.toContain('/ppt/activeX/activeX1.xml');
    expect(xml(r.bytes, 'docProps/core.xml')).toContain('Quarterly plan');
    expect(r.verify.ok).toBe(true);
  });

  it('removes revision info, change history and custom XML with the metadata', () => {
    const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const input = patch(buildNumberedDeck(2))
      .add(
        'ppt/revisionInfo.xml',
        `${XML}<p1510:revInfo xmlns:p1510="http://schemas.microsoft.com/office/powerpoint/2015/10/main"/>`,
        'application/vnd.ms-powerpoint.revisioninfo+xml',
      )
      .rel(
        'ppt/presentation.xml',
        'rIdRev',
        'http://schemas.microsoft.com/office/2015/10/relationships/revisionInfo',
        'revisionInfo.xml',
      )
      .add(
        'ppt/changesInfos/changesInfo1.xml',
        `${XML}<pc:chgInfo xmlns:pc="http://schemas.microsoft.com/office/powerpoint/2013/main/command"/>`,
        'application/vnd.ms-powerpoint.changesinfo+xml',
      )
      .rel(
        'ppt/presentation.xml',
        'rIdChg',
        'http://schemas.microsoft.com/office/2016/11/relationships/changesInfo',
        'changesInfos/changesInfo1.xml',
      )
      .add('customXml/item1.xml', `${XML}<label owner="Asha"/>`, 'application/xml')
      .add(
        'customXml/itemProps1.xml',
        `${XML}<ds:datastoreItem xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml" ds:itemID="{1}"/>`,
        'application/vnd.openxmlformats-officedocument.customXmlProperties+xml',
      )
      .rel(
        'customXml/item1.xml',
        'rId1',
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps',
        'itemProps1.xml',
      )
      .rel(
        'ppt/presentation.xml',
        'rIdCx',
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml',
        '../customXml/item1.xml',
      )
      .bytes();
    expect(verifyPackage(input).ok).toBe(true);
    const r = cleanFile(input);
    const parts = openPackage(r.bytes).listParts().join(' ');
    for (const gone of ['revisionInfo', 'changesInfo', 'customXml'])
      expect(parts).not.toMatch(new RegExp(gone, 'i'));
    expect([...r.report.trackingParts].sort()).toEqual([
      '/customXml/item1.xml',
      '/customXml/itemProps1.xml',
      '/ppt/changesInfos/changesInfo1.xml',
      '/ppt/revisionInfo.xml',
    ]);
    expect(r.verify.ok).toBe(true);
    expect(verifyPackage(r.bytes).ok).toBe(true);
    // kept when metadata is not cleaned
    const keep = cleanFile(input, { metadata: false });
    expect(keep.report.trackingParts).toEqual([]);
    expect(openPackage(keep.bytes).hasPart('/ppt/revisionInfo.xml')).toBe(true);
  });

  it('turns a macro deck into a .pptx without macros or ActiveX', () => {
    const r = cleanFile(buildRichDeck({ macros: true }), { fileName: 'tool.pptm' });
    expect(r.fileName).toBe('tool-clean.pptx');
    expect(r.report).toMatchObject({
      macros: true,
      activeX: 1,
      convertedToPptx: true,
      animationsRemoved: [4],
    });
    expect(openPackage(r.bytes).kind).toBe('pptx');
    expect(names(r.bytes)).not.toContain('/ppt/vbaProject.bin');
  });

  it('removes macro links together with the macros', () => {
    const input = patch(buildRichDeck({ macros: true }))
      .replace(
        'ppt/slides/slide1.xml',
        '<a:t>First point </a:t>',
        '<a:t>First point </a:t></a:r><a:r><a:rPr lang="en-US"><a:hlinkClick r:id="" action="ppaction://macro?name=Run1"/></a:rPr><a:t>Run it</a:t>',
      )
      .bytes();
    const r = cleanFile(input);
    expect(r.report.macroLinks).toBe(1);
    expect(xml(r.bytes, 'ppt/slides/slide1.xml')).not.toContain('ppaction://macro');
    expect(r.verify.ok).toBe(true);
  });

  it('removes notes, hidden slides and every link when asked', () => {
    const r = cleanFile(buildRichDeck(), {
      notes: true,
      hiddenSlides: true,
      hyperlinks: true,
      keepSlideJumps: false,
      title: true,
    });
    expect(r.fileName).toBe('presentation-clean.pptx');
    expect(r.report.hiddenSlides).toEqual([2]);
    expect(r.report.notes).toBe(2); // slides 1 and 4 still had notes pages
    expect(r.report.hyperlinks).toBe(3);
    expect(r.report.metadataFields).toContain('title');
    const deck = loadDeck(openPackage(r.bytes));
    expect(deck.slides.map((s) => s.notesText)).toEqual([null, null, null]);
    expect(xml(r.bytes, 'ppt/slides/slide1.xml')).not.toContain('hlinkClick');
    expect(names(r.bytes)).not.toContain('/ppt/media/image1.png');
  });

  it('drops links to removed hidden slides', () => {
    // slide 1 jumps to slide 3; hide slide 3 so removing hidden slides breaks that jump
    const input = patch(buildRichDeck())
      .replace('ppt/slides/slide3.xml', '<p:sld ', '<p:sld show="0" ')
      .bytes();
    const r = cleanFile(input, { hiddenSlides: true });
    expect(r.report.hiddenSlides).toEqual([2, 3]);
    expect(r.report.linksToRemovedSlides).toBe(1);
    expect(r.verify.ok).toBe(true);
  });

  it('reports when there is nothing to clean', () => {
    const r = cleanFile(buildNumberedDeck(2), {
      comments: false,
      metadata: false,
      customProperties: false,
      thumbnail: false,
      macros: false,
    });
    expect(r.report.changed).toBe(false);
    expect(loadDeck(openPackage(r.bytes)).slides.length).toBe(2);
  });

  it('rejects options of the wrong type', () => {
    expect(() => cleanFile(buildNumberedDeck(1), { notes: 'yes' as unknown as boolean })).toThrow(
      ToolError,
    );
  });

  it('cleans every corpus and fixture deck with a verified result', async () => {
    for (const d of [...(await generateCorpus()), ...buildFixtureDecks()]) {
      const r = cleanFile(d.bytes, { notes: true, hyperlinks: true, hiddenSlides: true });
      expect(r.verify.differences, d.name).toEqual([]);
    }
  });
});
