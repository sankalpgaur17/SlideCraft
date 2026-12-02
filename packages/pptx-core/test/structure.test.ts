import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  ErrorCode,
  imageRefs,
  keepSlides,
  loadDeck,
  openPackage,
  prepareOriginal,
  PptxError,
  pruneUnreachable,
  pruneUnusedLayouts,
  removeComments,
  removeCustomProperties,
  removeHyperlinks,
  removeMacros,
  removeMetadata,
  removeNotes,
  removeSlides,
  removeThumbnail,
  repairTiming,
  slideDependencies,
  verifyPackage,
  verifyStructure,
  writePackage,
  zipFiles,
} from '../src/index.js';
import type { PptxPackage, StructureExpectations } from '../src/index.js';
import { generateCorpus } from './helpers/corpus.js';
import { patch } from './helpers/opc-patch.js';
import { buildNumberedDeck, buildRichDeck, REL, timing } from './helpers/structure-decks.js';

const NOTES_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide';
const parts = (bytes: Uint8Array): string[] => openPackage(bytes).listParts();
const xmlOf = (bytes: Uint8Array, name: string): string => strFromU8(unzipSync(bytes)[name]!);
const transform = (bytes: Uint8Array, fn: (pkg: PptxPackage) => void): Uint8Array => {
  const pkg = openPackage(bytes);
  fn(pkg);
  return writePackage(pkg);
};
const all = (
  exp: Partial<StructureExpectations> & { keptSlides: number[] },
): StructureExpectations => ({
  mayChange: () => true,
  ...exp,
});

describe('rich fixture', () => {
  it('opens cleanly as pptx and as pptm', () => {
    for (const [bytes, kind] of [
      [buildRichDeck(), 'pptx'],
      [buildRichDeck({ macros: true }), 'pptm'],
    ] as const) {
      expect(openPackage(bytes).kind).toBe(kind);
      expect(verifyPackage(bytes).problems).toEqual([]);
      const deck = loadDeck(openPackage(bytes));
      expect(deck.slides.map((s) => s.hidden)).toEqual([false, true, false, false]);
      expect(deck.sections.map((s) => s.name)).toEqual(['Part One', 'Part Two']);
    }
  });
});

describe('removeSlides / keepSlides', () => {
  it('removes a slide, its notes, comments and media; updates sections and custom shows', () => {
    const input = buildRichDeck();
    const copy = input.slice();
    let result!: ReturnType<typeof removeSlides>;
    const out = transform(input, (pkg) => {
      result = removeSlides(pkg, [2]);
    });
    expect(input).toEqual(copy);
    expect(result.removed).toEqual([2]);
    expect(result.prunedParts).toEqual(
      expect.arrayContaining([
        '/ppt/slides/slide2.xml',
        '/ppt/notesSlides/notesSlide2.xml',
        '/ppt/media/image1.png',
        '/ppt/comments/comment1.xml',
      ]),
    );
    const names = parts(out);
    expect(names).not.toContain('/ppt/media/image1.png');
    expect(names).toContain('/ppt/media/image2.png');
    const deck = loadDeck(openPackage(out));
    expect(deck.slides.length).toBe(3);
    expect(deck.sections).toEqual([
      { name: 'Part One', slideIndexes: [1] },
      { name: 'Part Two', slideIndexes: [2, 3] },
    ]);
    expect(xmlOf(out, 'ppt/presentation.xml')).toContain(
      '<p:sldLst><p:sld r:id="rIdSlide3"/></p:sldLst>',
    );
    const report = verifyStructure(input, out, all({ keptSlides: [1, 3, 4] }));
    expect(report.differences).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.removedParts).toContain('/ppt/slides/slide2.xml');
  });

  it('drops links that jump to a removed slide and removes empty sections', () => {
    const input = buildRichDeck();
    let result!: ReturnType<typeof removeSlides>;
    const out = transform(input, (pkg) => {
      result = removeSlides(pkg, [3, 4]);
    });
    expect(result.linksRemoved).toBe(1);
    expect(result.sectionsRemoved).toEqual(['Part Two']);
    expect(parts(out)).not.toContain('/ppt/charts/chart1.xml');
    expect(parts(out)).not.toContain('/ppt/embeddings/Microsoft_Excel_Worksheet1.xlsx');
    expect(xmlOf(out, 'ppt/slides/slide1.xml')).not.toContain('rIdJump');
    expect(xmlOf(out, 'ppt/slides/_rels/slide1.xml.rels')).not.toContain('rIdJump');
    const strict = verifyStructure(input, out, all({ keptSlides: [1, 2] }));
    expect(strict.ok).toBe(false);
    expect(strict.differences.some((d) => d.detail.includes('hyperlink'))).toBe(true);
    expect(
      verifyStructure(input, out, all({ keptSlides: [1, 2], hyperlinksRemoved: true })).ok,
    ).toBe(true);
  });

  it('keeps only the given slides and prunes unused layouts', () => {
    const input = buildRichDeck();
    let pruned!: ReturnType<typeof pruneUnusedLayouts>;
    const out = transform(input, (pkg) => {
      keepSlides(pkg, [3]);
      pruned = pruneUnusedLayouts(pkg);
    });
    expect(pruned.layouts).toEqual(['/ppt/slideLayouts/slideLayout1.xml']);
    expect(parts(out)).not.toContain('/ppt/slideLayouts/slideLayout1.xml');
    expect(parts(out)).toContain('/ppt/slideLayouts/slideLayout2.xml');
    const deck = loadDeck(openPackage(out));
    expect(deck.slides.length).toBe(1);
    expect(deck.layoutParts).toEqual(['/ppt/slideLayouts/slideLayout2.xml']);
    expect(deck.sections).toEqual([{ name: 'Part Two', slideIndexes: [1] }]);
    expect(verifyStructure(input, out, all({ keptSlides: [3] })).differences).toEqual([]);
  });

  it('keeps one layout when no slide is left', () => {
    const out = transform(buildNumberedDeck(2), (pkg) => {
      removeSlides(pkg, [1, 2]);
      pruneUnusedLayouts(pkg);
    });
    expect(verifyPackage(out).ok).toBe(true);
    expect(loadDeck(openPackage(out)).layoutParts.length).toBe(1);
  });

  it('removes the section list when no section has slides left', () => {
    const input = buildNumberedDeck(3, [['Only', [256]]]);
    const out = transform(input, (pkg) => {
      expect(removeSlides(pkg, [1]).sectionsRemoved).toEqual(['Only']);
    });
    expect(xmlOf(out, 'ppt/presentation.xml')).not.toContain('sectionLst');
    expect(xmlOf(out, 'ppt/presentation.xml')).not.toContain('extLst');
    expect(loadDeck(openPackage(out)).sections).toEqual([]);
  });

  it('rejects bad slide indexes', () => {
    const pkg = openPackage(buildNumberedDeck(3));
    for (const bad of [[0], [4], [1.5]]) {
      try {
        removeSlides(pkg, bad);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(PptxError);
        expect((e as PptxError).code).toBe(ErrorCode.OP_INVALID);
      }
    }
  });

  it('keeps the first slide of every corpus deck with a verified result', async () => {
    for (const d of await generateCorpus()) {
      const out = transform(d.bytes, (pkg) => {
        keepSlides(pkg, [1]);
        pruneUnusedLayouts(pkg);
      });
      const r = verifyStructure(d.bytes, out, all({ keptSlides: [1] }));
      expect(r.differences, d.name).toEqual([]);
    }
  });
});

describe('cleaning operations', () => {
  it('removes speaker notes but keeps the notes master', () => {
    const input = buildRichDeck();
    let n = 0;
    const out = transform(input, (pkg) => {
      n = removeNotes(pkg).slides;
    });
    expect(n).toBe(3);
    expect(parts(out).filter((p) => p.includes('notesSlide'))).toEqual([]);
    expect(parts(out)).toContain('/ppt/notesMasters/notesMaster1.xml');
    expect(loadDeck(openPackage(out)).slides.map((s) => s.notesText)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(verifyStructure(input, out, all({ keptSlides: [1, 2, 3, 4] })).ok).toBe(false);
    expect(
      verifyStructure(
        input,
        out,
        all({ keptSlides: [1, 2, 3, 4], notesRemoved: true, ignoreRelTypes: [NOTES_REL] }),
      ).differences,
    ).toEqual([]);
  });

  it('removes legacy and modern comments with their authors', () => {
    const input = buildRichDeck();
    let r!: ReturnType<typeof removeComments>;
    const out = transform(input, (pkg) => {
      r = removeComments(pkg);
    });
    expect(r.comments).toBe(3);
    const names = parts(out);
    for (const gone of [
      '/ppt/comments/comment1.xml',
      '/ppt/comments/modernComment_103_ABC.xml',
      '/ppt/commentAuthors.xml',
      '/ppt/authors.xml',
    ])
      expect(names).not.toContain(gone);
    expect(xmlOf(out, 'ppt/slides/slide4.xml')).not.toContain('commentRel');
    expect(xmlOf(out, 'ppt/slides/slide4.xml')).not.toContain('extLst');
    expect(xmlOf(out, '[Content_Types].xml')).not.toContain('comments+xml');
    const types = [REL.comments, REL.modernComments, REL.commentAuthors, REL.authors];
    expect(verifyStructure(input, out, all({ keptSlides: [1, 2, 3, 4] })).ok).toBe(false);
    expect(
      verifyStructure(input, out, all({ keptSlides: [1, 2, 3, 4], ignoreRelTypes: types }))
        .differences,
    ).toEqual([]);
  });

  it('removes identifying metadata, keeping the title and dates unless asked', () => {
    const input = buildRichDeck();
    let fields: string[] = [];
    const out = transform(input, (pkg) => {
      fields = removeMetadata(pkg).fields;
    });
    expect(fields.sort()).toEqual(
      [
        'Company',
        'Manager',
        'Template',
        'creator',
        'description',
        'keywords',
        'lastModifiedBy',
        'revision',
      ].sort(),
    );
    const core = xmlOf(out, 'docProps/core.xml');
    expect(core).toContain('Quarterly plan');
    expect(core).toContain('2026-01-01T10:00:00Z');
    expect(core).not.toContain('Asha');
    expect(core).not.toContain('Ravi');
    expect(core).not.toContain('revision');
    const app = xmlOf(out, 'docProps/app.xml');
    expect(app).not.toContain('Acme');
    expect(app).not.toContain('Corporate.potx');
    expect(app).toContain('<Slides>4</Slides>');
    const t = transform(input, (pkg) => removeMetadata(pkg, { title: true }));
    expect(xmlOf(t, 'docProps/core.xml')).not.toContain('Quarterly plan');
    // a second pass finds nothing
    const again = openPackage(out);
    expect(removeMetadata(again).fields).toEqual([]);
  });

  it('removes custom properties and the thumbnail', () => {
    const input = buildRichDeck();
    const flags: boolean[] = [];
    const out = transform(input, (pkg) => {
      flags.push(removeCustomProperties(pkg), removeThumbnail(pkg));
      flags.push(removeCustomProperties(pkg), removeThumbnail(pkg));
    });
    expect(flags).toEqual([true, true, false, false]);
    expect(parts(out)).not.toContain('/docProps/custom.xml');
    expect(parts(out)).not.toContain('/docProps/thumbnail.jpeg');
    expect(xmlOf(out, '_rels/.rels')).not.toContain('thumbnail');
    expect(
      verifyStructure(
        input,
        out,
        all({ keptSlides: [1, 2, 3, 4], ignoreRelTypes: [REL.custom, REL.thumbnail] }),
      ).differences,
    ).toEqual([]);
  });

  it('removes macros and ActiveX controls and turns a .pptm into a .pptx', () => {
    const input = buildRichDeck({ macros: true });
    let r!: ReturnType<typeof removeMacros>;
    const out = transform(input, (pkg) => {
      r = removeMacros(pkg);
    });
    expect(r).toMatchObject({
      vbaProject: true,
      activeX: 1,
      convertedToPptx: true,
      timingRemoved: [4],
    });
    const pkg = openPackage(out);
    expect(pkg.kind).toBe('pptx');
    const names = pkg.listParts();
    for (const gone of [
      '/ppt/vbaProject.bin',
      '/ppt/activeX/activeX1.xml',
      '/ppt/activeX/activeX1.bin',
      '/ppt/media/ctl.jpeg',
      '/ppt/drawings/vmlDrawing1.vml',
    ])
      expect(names).not.toContain(gone);
    const s4 = xmlOf(out, 'ppt/slides/slide4.xml');
    expect(s4).not.toContain('p:controls');
    expect(s4).not.toContain('p:timing');
    expect(s4).toContain('commentRel');
    expect(xmlOf(out, '[Content_Types].xml')).not.toContain('vbaProject');
    expect(verifyStructure(input, out, all({ keptSlides: [1, 2, 3, 4] })).ok).toBe(false); // kind changed
    expect(
      verifyStructure(
        input,
        out,
        all({
          keptSlides: [1, 2, 3, 4],
          kind: 'pptx',
          ignoreRelTypes: [REL.vbaProject, REL.control, REL.vmlDrawing],
          mayRemove: (_p, ct) => !!ct?.startsWith('image/'),
        }),
      ).differences,
    ).toEqual([]);
  });

  it('removes links and actions that run macros (they would point at nothing)', () => {
    const input = patch(buildRichDeck({ macros: true }))
      .replace(
        'ppt/slides/slide1.xml',
        '<a:t>First point </a:t>',
        '<a:t>First point </a:t></a:r><a:r><a:rPr lang="en-US"><a:hlinkClick r:id="" action="ppaction://macro?name=Run1"/></a:rPr><a:t>Run it</a:t>',
      )
      .replace(
        'ppt/slides/slide4.xml',
        'name="Title 2"/>',
        'name="Title 2"><a:hlinkClick r:id="" action="PPAction://Macro?name=Go"/><a:hlinkHover r:id="" action="ppaction://macro?name=Hov"/></p:cNvPr>',
      )
      .bytes();
    let r!: ReturnType<typeof removeMacros>;
    const out = transform(input, (pkg) => {
      r = removeMacros(pkg);
    });
    expect(r.macroLinks).toBe(3);
    expect(xmlOf(out, 'ppt/slides/slide1.xml')).not.toMatch(/ppaction:\/\/macro/i);
    expect(xmlOf(out, 'ppt/slides/slide1.xml')).toContain('hlinksldjump');
    expect(xmlOf(out, 'ppt/slides/slide4.xml')).not.toMatch(/ppaction:\/\/macro/i);
    expect(
      verifyStructure(
        input,
        out,
        all({
          keptSlides: [1, 2, 3, 4],
          kind: 'pptx',
          ignoreRelTypes: [REL.vbaProject, REL.control, REL.vmlDrawing],
          mayRemove: (_p, ct) => !!ct?.startsWith('image/'),
          hyperlinksRemoved: true,
        }),
      ).differences,
    ).toEqual([]);
  });

  it('reports nothing to do on a deck without macros', () => {
    const pkg = openPackage(buildNumberedDeck(1));
    expect(removeMacros(pkg)).toEqual({
      vbaProject: false,
      activeX: 0,
      convertedToPptx: false,
      macroLinks: 0,
      timingRemoved: [],
      prunedParts: [],
    });
  });

  it('removes web links, keeping slide jumps unless asked', () => {
    const input = buildRichDeck();
    let r!: ReturnType<typeof removeHyperlinks>;
    const keep = transform(input, (pkg) => {
      r = removeHyperlinks(pkg, { keepSlideJumps: true });
    });
    expect(r).toEqual({ removed: 1, kept: 2 });
    expect(xmlOf(keep, 'ppt/slides/slide1.xml')).not.toContain('rIdLink1');
    expect(xmlOf(keep, 'ppt/slides/slide1.xml')).toContain('rIdJump');
    expect(xmlOf(keep, 'ppt/slides/_rels/slide1.xml.rels')).not.toContain('example.com');
    expect(xmlOf(keep, 'ppt/slides/_rels/slide3.xml.rels')).toContain('book.xlsx'); // OLE link kept
    expect(
      verifyStructure(input, keep, all({ keptSlides: [1, 2, 3, 4], hyperlinksRemoved: true }))
        .differences,
    ).toEqual([]);
    const none = transform(input, (pkg) => {
      r = removeHyperlinks(pkg, { keepSlideJumps: false });
    });
    expect(r).toEqual({ removed: 3, kept: 0 });
    expect(xmlOf(none, 'ppt/slides/slide1.xml')).not.toContain('hlinkClick');
    expect(xmlOf(none, 'ppt/slides/_rels/slide1.xml.rels')).not.toContain('rIdJump');
  });

  it('prunes parts that nothing references', () => {
    const input = patch(buildNumberedDeck(1))
      .add('ppt/junk/orphan.xml', '<x/>', 'application/xml')
      .bytes();
    let removed: string[] = [];
    const out = transform(input, (pkg) => {
      removed = pruneUnreachable(pkg);
    });
    expect(removed).toEqual(['/ppt/junk/orphan.xml']);
    expect(xmlOf(out, '[Content_Types].xml')).not.toContain('orphan');
    expect(verifyStructure(input, out, all({ keptSlides: [1] })).differences).toEqual([]);
  });

  it('repairs animation timing that targets missing shapes', () => {
    const base = buildNumberedDeck(1);
    const input = patch(base)
      .replace('ppt/slides/slide1.xml', '</p:sld>', `${timing([3, 99])}</p:sld>`)
      .bytes();
    const pkg = openPackage(input);
    expect(repairTiming(pkg, '/ppt/slides/slide1.xml')).toBe(true);
    expect(repairTiming(pkg, '/ppt/slides/slide1.xml')).toBe(false);
    expect(strFromU8(pkg.getBytes('/ppt/slides/slide1.xml'))).not.toContain('p:timing');
    const ok = openPackage(
      patch(base)
        .replace('ppt/slides/slide1.xml', '</p:sld>', `${timing([3])}</p:sld>`)
        .bytes(),
    );
    expect(repairTiming(ok, '/ppt/slides/slide1.xml')).toBe(false);
  });
});

/** `kind:first word of detail` of every difference. */
const kinds2 = (a: Uint8Array, b: Uint8Array, exp: StructureExpectations): string[] =>
  verifyStructure(a, b, exp).differences.map((d) => `${d.kind}:${d.detail.split(' ')[0]}`);

describe('verifyStructure', () => {
  const input = buildNumberedDeck(3);
  const kinds = (out: Uint8Array, exp: StructureExpectations): string[] =>
    verifyStructure(input, out, exp).differences.map((d) => `${d.kind}:${d.detail}`);

  it('flags text changes, wrong slide counts and unexpected part changes', () => {
    const edited = patch(input).replace('ppt/slides/slide2.xml', 'Point 2', 'Point X').bytes();
    expect(kinds(edited, all({ keptSlides: [1, 2, 3] }))).toEqual([
      expect.stringMatching(/^text:/),
    ]);
    expect(kinds(edited, all({ keptSlides: [1, 2] }))[0]).toMatch(/^slideCount:/);
    expect(
      kinds(edited, { keptSlides: [1, 2, 3], mayChange: (p) => p !== '/ppt/slides/slide2.xml' }),
    ).toContain('part:part changed but is not allowed to');
  });

  it('flags parts a kept slide still needs, and added parts', () => {
    const out = transform(input, (pkg) => removeNotes(pkg));
    expect(kinds(out, all({ keptSlides: [1, 2, 3], notesRemoved: true }))).toContain(
      'part:part removed but a kept slide needs it',
    );
    expect(
      verifyStructure(
        input,
        out,
        all({
          keptSlides: [1, 2, 3],
          notesRemoved: true,
          mayRemove: (_p, ct) => !!ct?.includes('notesSlide'),
        }),
      ).ok,
    ).toBe(true);
    const added = patch(input)
      .add('ppt/extra.xml', '<x/>', 'application/xml')
      .rel('ppt/presentation.xml', 'rIdX', REL.custom, 'extra.xml')
      .bytes();
    expect(kinds(added, all({ keptSlides: [1, 2, 3] }))).toContain('part:part added');
  });

  it('flags broken references, bad slide ids and dangling timing', () => {
    const broken = patch(input)
      .replace(
        'ppt/slides/slide1.xml',
        '</p:spTree>',
        '<p:pic><p:nvPicPr><p:cNvPr id="9" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdNope"/></p:blipFill><p:spPr/></p:pic></p:spTree>',
      )
      .bytes();
    expect(kinds(broken, all({ keptSlides: [1, 2, 3] })).join()).toContain('BROKEN_REFERENCE');
    const ids = patch(input).replace('ppt/presentation.xml', 'id="257"', 'id="256"').bytes();
    expect(kinds(ids, all({ keptSlides: [1, 2, 3] })).join()).toContain('SLIDE_ID');
    const low = patch(input).replace('ppt/presentation.xml', 'id="257"', 'id="12"').bytes();
    expect(kinds(low, all({ keptSlides: [1, 2, 3] })).join()).toContain('SLIDE_ID');
    const dupRel = patch(input)
      .replace(
        'ppt/slides/_rels/slide1.xml.rels',
        '</Relationships>',
        `<Relationship Id="rId1" Type="${REL.custom}" Target="../x.xml" TargetMode="External"/></Relationships>`,
      )
      .bytes();
    expect(kinds(dupRel, all({ keptSlides: [1, 2, 3] })).join()).toContain('DUPLICATE_REL_ID');
    const anim = patch(input)
      .replace('ppt/slides/slide1.xml', '</p:sld>', `${timing([42])}</p:sld>`)
      .bytes();
    expect(kinds(anim, all({ keptSlides: [1, 2, 3] })).join()).toContain('TIMING_TARGET_MISSING');
    const stale = patch(input).override('ppt/ghost.xml', 'application/xml').bytes();
    expect(kinds(stale, all({ keptSlides: [1, 2, 3] })).join()).toContain('STALE_OVERRIDE');
  });

  it('catches a moved shape, a swapped picture image and a changed background after a split', () => {
    const rich = buildRichDeck();
    const out = transform(rich, (pkg) => keepSlides(pkg, [2, 4]));
    const exp = all({ keptSlides: [2, 4] });
    expect(verifyStructure(rich, out, exp).differences).toEqual([]);
    const moved = patch(out)
      .replace(
        'ppt/slides/slide2.xml',
        '<a:off x="600000" y="2000000"/>',
        '<a:off x="600000" y="2100000"/>',
      )
      .bytes();
    expect(kinds2(rich, moved, exp)).toContain('geometry:bounds');
    const swapped = patch(out)
      .replace('ppt/slides/_rels/slide2.xml.rels', '../media/image1.png', '../media/ctl.jpeg')
      .bytes();
    expect(kinds2(rich, swapped, exp)).toContain('geometry:fill');
    const bg = patch(out)
      .replace(
        'ppt/slides/slide2.xml',
        '<p:cSld>',
        '<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>',
      )
      .bytes();
    expect(kinds2(rich, bg, exp)).toContain('background:background');
  });

  it('flags clashing or out-of-range master/layout ids and sections listing missing slides', () => {
    const dup = patch(input)
      .replace('ppt/slideMasters/slideMaster1.xml', 'id="2147483649"', 'id="2147483648"')
      .bytes();
    expect(kinds(dup, all({ keptSlides: [1, 2, 3] })).join()).toMatch(
      /MASTER_ID: Layout id 2147483648 is used twice/,
    );
    const low = patch(input).replace('ppt/presentation.xml', 'id="2147483648"', 'id="300"').bytes();
    expect(kinds(low, all({ keptSlides: [1, 2, 3] })).join()).toMatch(/MASTER_ID: Master id 300/);
    const rich = buildRichDeck();
    const out = transform(rich, (pkg) => keepSlides(pkg, [1, 2, 3, 4]));
    const ghost = patch(out)
      .replace(
        'ppt/presentation.xml',
        '<p14:sldId id="259"/>',
        '<p14:sldId id="259"/><p14:sldId id="999"/>',
      )
      .bytes();
    expect(kinds2(rich, ghost, all({ keptSlides: [1, 2, 3, 4] }))).toContain(
      'integrity:SECTION_SLIDE:',
    );
  });

  it('reports output that cannot be opened', () => {
    const r = verifyStructure(input, new Uint8Array([1, 2, 3]), all({ keptSlides: [1] }));
    expect(r.ok).toBe(false);
    expect(r.differences[0]!.kind).toBe('integrity');
  });

  it('lists the parts kept slides depend on', () => {
    const pkg = openPackage(buildRichDeck());
    const deps = slideDependencies(pkg, [3]);
    expect(deps.has('/ppt/charts/chart1.xml')).toBe(true);
    expect(deps.has('/ppt/slideLayouts/slideLayout2.xml')).toBe(true);
    expect(deps.has('/ppt/slideLayouts/slideLayout1.xml')).toBe(false);
    expect(deps.has('/ppt/slides/slide1.xml')).toBe(false);
    expect(deps.has('/ppt/presProps.xml') || deps.has('/ppt/presentation.xml')).toBe(true);
    const noComments = slideDependencies(pkg, [2], [REL.comments]);
    expect(noComments.has('/ppt/comments/comment1.xml')).toBe(false);
  });
});

describe('zipFiles', () => {
  it('zips files in order and rejects unsafe or duplicate names', () => {
    const z = zipFiles([
      { name: 'a.txt', bytes: new TextEncoder().encode('hello') },
      { name: 'dir/b.bin', bytes: new Uint8Array([1, 2]) },
      { name: 'empty.txt', bytes: new Uint8Array() },
    ]);
    const files = unzipSync(z);
    expect(Object.keys(files)).toEqual(['a.txt', 'dir/b.bin', 'empty.txt']);
    expect(strFromU8(files['a.txt']!)).toBe('hello');
    for (const bad of ['', '/abs.txt', '../up.txt', 'a\\b.txt', 'x/./y'])
      expect(() => zipFiles([{ name: bad, bytes: new Uint8Array() }])).toThrow(PptxError);
    expect(() =>
      zipFiles([
        { name: 'A.txt', bytes: new Uint8Array() },
        { name: 'a.txt', bytes: new Uint8Array() },
      ]),
    ).toThrow(PptxError);
  });

  it('stores entries uncompressed when asked', () => {
    const text = new TextEncoder().encode('a'.repeat(1000));
    const stored = zipFiles([{ name: 'a.txt', bytes: text }], { store: true });
    const packed = zipFiles([{ name: 'a.txt', bytes: text }]);
    expect(stored.length).toBeGreaterThan(1000);
    expect(packed.length).toBeLessThan(200);
    expect(strFromU8(unzipSync(stored)['a.txt']!)).toBe('a'.repeat(1000));
  });
});

describe('prepareOriginal', () => {
  it('checks the original once and compares it with several outputs', () => {
    const input = buildRichDeck();
    const prep = prepareOriginal(input);
    for (const keep of [[1, 2], [3], [4]]) {
      const out = transform(input, (pkg) => keepSlides(pkg, keep));
      const exp = all({ keptSlides: keep });
      expect(verifyStructure(prep, out, exp).differences).toEqual(
        verifyStructure(input, out, exp).differences,
      );
    }
    expect(prep.deck.slides).toHaveLength(4);
  });
});

describe('imageRefs', () => {
  it('lists image parts referenced by a slide in document order', () => {
    const pkg = openPackage(buildRichDeck());
    expect(imageRefs(pkg, '/ppt/slides/slide4.xml')).toEqual([
      '/ppt/media/image2.png',
      '/ppt/media/ctl.jpeg',
    ]);
    expect(imageRefs(pkg, '/ppt/slides/slide1.xml')).toEqual([]);
  });
});
