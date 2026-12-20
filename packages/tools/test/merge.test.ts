import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { generateCorpus } from '../../pptx-core/test/helpers/corpus.js';
import { buildDeck } from '../../pptx-core/test/helpers/deck-builder.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { buildNumberedDeck, buildRichDeck } from '../../pptx-core/test/helpers/structure-decks.js';
import { MERGE_MAX_BYTES, mergeDecks, ToolError, ToolErrorCode } from '../src/index.js';

const texts = (bytes: Uint8Array): string[] =>
  loadDeck(openPackage(bytes)).slides.map((s) =>
    s.shapes
      .map((sh) => sh.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('/'))
      .join('|'),
  );

const TEMPLATE = 'application/vnd.openxmlformats-officedocument.presentationml.template.main+xml';

describe('mergeDecks', () => {
  it('merges three corpus decks (charts, images, text) in order, one section per file', async () => {
    const corpus = await generateCorpus();
    const pick = (n: string) => corpus.find((c) => c.name === n)!.bytes;
    const files = [
      { name: 'Charts.pptx', bytes: pick('charts') },
      { name: 'Photos.pptx', bytes: pick('images') },
      { name: 'Intro.pptx', bytes: pick('text-basic') },
    ];
    const res = mergeDecks(files);
    expect(res.fileName).toBe('merged.pptx');
    expect(res.verify.ok).toBe(true);
    expect(verifyPackage(res.bytes).ok).toBe(true);
    expect(texts(res.bytes)).toEqual(files.flatMap((f) => texts(f.bytes)));
    expect(res.report.slideCount).toBe(4);
    expect(res.report.files.map((f) => [f.section, f.range])).toEqual([
      ['Charts', [1, 2]],
      ['Photos', [3, 3]],
      ['Intro', [4, 4]],
    ]);
    expect(loadDeck(openPackage(res.bytes)).sections).toEqual([
      { name: 'Charts', slideIndexes: [1, 2] },
      { name: 'Photos', slideIndexes: [3] },
      { name: 'Intro', slideIndexes: [4] },
    ]);
    expect(res.report.sizeAfter).toBe(res.bytes.length);
    // inputs untouched
    expect(texts(files[0]!.bytes)).toHaveLength(2);
  });

  it('drops macros from a .pptm, turns a .potx first deck into a .pptx and reports both', () => {
    const potx = patch(buildNumberedDeck(2)).override('ppt/presentation.xml', TEMPLATE).bytes();
    const pptm = buildRichDeck({ macros: true });
    const res = mergeDecks([
      { name: 'Template.potx', bytes: potx },
      { name: 'Macros.pptm', bytes: pptm },
    ]);
    const pkg = openPackage(res.bytes);
    expect(pkg.kind).toBe('pptx');
    expect(pkg.listParts().some((p) => /vbaProject|activeX/i.test(p))).toBe(false);
    expect(res.report.files.map((f) => f.kind)).toEqual(['potx', 'pptm']);
    expect(res.report.notes.filter((n) => n.code === 'MACROS_REMOVED').map((n) => n.file)).toEqual([
      1,
    ]);
    expect(res.report.slideCount).toBe(6);
    expect(res.report.duplicatesRemoved).toBeGreaterThan(0); // image1/image2 share bytes
  });

  it('drops ActiveX controls from a deck without macros and reports it', () => {
    const res = mergeDecks([
      { name: 'a.pptx', bytes: buildNumberedDeck(1) },
      { name: 'b.pptx', bytes: buildRichDeck() },
    ]);
    const pkg = openPackage(res.bytes);
    expect(pkg.listParts().some((p) => /activeX/i.test(p))).toBe(false);
    expect(res.report.notes).toContainEqual({
      file: 1,
      code: 'ACTIVEX_REMOVED',
      detail: '1 ActiveX control(s) removed',
    });
    expect(res.verify.ok).toBe(true);
  });

  it('reports progress per deck and refuses more than 300 MB in total', () => {
    const calls: [number, number][] = [];
    mergeDecks(
      [
        { name: 'a.pptx', bytes: buildNumberedDeck(1) },
        { name: 'b.pptx', bytes: buildNumberedDeck(1) },
        { name: 'c.pptx', bytes: buildNumberedDeck(1) },
      ],
      { onProgress: (d, t) => calls.push([d, t]) },
    );
    expect(calls).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    // only the sizes are read before refusing
    const big = { name: 'big.pptx', bytes: { length: 160 * 1024 * 1024 } as Uint8Array };
    expect(() => mergeDecks([big, big])).toThrow(/300 MB/);
    expect(MERGE_MAX_BYTES).toBe(300 * 1024 * 1024);
  });

  it('removes macros from a macro-enabled first deck too', () => {
    const res = mergeDecks([
      { name: 'a.pptm', bytes: buildRichDeck({ macros: true }) },
      { name: 'b.pptx', bytes: buildNumberedDeck(1) },
    ]);
    expect(openPackage(res.bytes).kind).toBe('pptx');
    expect(res.report.notes[0]).toMatchObject({ file: 0, code: 'MACROS_REMOVED' });
  });

  it('notes a file without slides and skips its section', () => {
    const empty = buildDeck({ slides: [] });
    const res = mergeDecks([
      { name: 'one.pptx', bytes: buildNumberedDeck(1) },
      { name: 'empty.pptx', bytes: empty },
    ]);
    expect(res.report.notes).toEqual([{ file: 1, code: 'NO_SLIDES', detail: expect.any(String) }]);
    expect(res.report.files[1]!.range).toBeNull();
    expect(loadDeck(openPackage(res.bytes)).sections.map((s) => s.name)).toEqual(['one']);
    expect(() =>
      mergeDecks([
        { name: 'a.pptx', bytes: empty },
        { name: 'b.pptx', bytes: empty },
      ]),
    ).toThrow(ToolError);
  });

  it('asks for 2 to 20 files', () => {
    const one = { name: 'a.pptx', bytes: buildNumberedDeck(1) };
    const fail = (n: number) => {
      try {
        mergeDecks(Array.from({ length: n }, () => one));
      } catch (e) {
        return (e as ToolError).code;
      }
      return null;
    };
    expect(fail(1)).toBe(ToolErrorCode.INVALID_OPTION);
    expect(fail(21)).toBe(ToolErrorCode.INVALID_OPTION);
    expect(fail(20)).toBeNull();
    expect(() => mergeDecks(undefined as never)).toThrow(ToolError);
  });
});

describe('mergeDecks with a shared template', () => {
  it('stores a design shared by several decks once', () => {
    const a = buildNumberedDeck(3);
    const masters = (b: Uint8Array) =>
      openPackage(b)
        .listParts()
        .filter((p) => /slideMaster\d+\.xml$/.test(p)).length;
    const r = mergeDecks([
      { name: 'One.pptx', bytes: a },
      { name: 'Two.pptx', bytes: a },
      { name: 'Three.pptx', bytes: a },
    ]);
    expect(r.verify.ok).toBe(true);
    expect(r.report.sharedDesigns).toBe(2);
    expect(masters(r.bytes)).toBe(masters(a));
    expect(r.report.slideCount).toBe(9);
    expect(verifyPackage(r.bytes).ok).toBe(true);
  });
});
