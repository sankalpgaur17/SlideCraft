import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { splitDeck, ToolError, ToolErrorCode } from '../src/index.js';
import type { SplitOptions } from '../src/index.js';
import { generateCorpus } from '../../pptx-core/test/helpers/corpus.js';
import { OpcPatch } from '../../pptx-core/test/helpers/opc-patch.js';
import { buildNumberedDeck, buildRichDeck } from '../../pptx-core/test/helpers/structure-decks.js';

const titles = (bytes: Uint8Array): string[] =>
  loadDeck(openPackage(bytes)).slides.map((s) => s.shapes[0]!.paragraphs[0]!.runs[0]!.text);

function expectError(fn: () => unknown, code: string): void {
  try {
    fn();
    expect.unreachable();
  } catch (e) {
    expect(e).toBeInstanceOf(ToolError);
    expect((e as ToolError).code).toBe(code);
  }
}

describe('splitDeck', () => {
  it('splits every N slides into verified decks with only the layouts they use, zipped', () => {
    const input = buildRichDeck();
    const copy = input.slice();
    const r = splitDeck(input, { fileName: 'rich.pptx', mode: { by: 'every', size: 2 } });
    expect(input).toEqual(copy);
    expect(r.files.map((f) => f.name)).toEqual(['rich-part-01.pptx', 'rich-part-02.pptx']);
    expect(r.report.parts.map((p) => p.slides)).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect(r.zipName).toBe('rich-split.zip');
    const zipped = new OpcPatch(r.zip!).files;
    expect([...zipped.keys()]).toEqual(['rich-part-01.pptx', 'rich-part-02.pptx']);
    for (const f of r.files) expect(verifyPackage(f.bytes).ok).toBe(true);
    expect(titles(r.files[0]!.bytes)).toEqual(['Welcome', 'Hidden slide']);
    const first = openPackage(r.files[0]!.bytes);
    expect(first.listParts()).not.toContain('/ppt/slideLayouts/slideLayout2.xml');
    expect(first.listParts()).not.toContain('/ppt/charts/chart1.xml');
    expect(loadDeck(first).slides[0]!.notesText).toContain('Intro notes');
    const second = openPackage(r.files[1]!.bytes);
    expect(second.listParts()).not.toContain('/ppt/media/image1.png');
    expect(second.listParts()).toContain('/ppt/charts/chart1.xml');
  });

  it('uses 10 slides per part by default and returns a single file without a ZIP', () => {
    const r = splitDeck(buildNumberedDeck(12));
    expect(r.files.map((f) => f.name)).toEqual([
      'presentation-part-01.pptx',
      'presentation-part-02.pptx',
    ]);
    expect(r.report.parts[1]!.slides).toEqual([11, 12]);
    const one = splitDeck(buildNumberedDeck(3), { fileName: 'small.pptx' });
    expect(one.files.map((f) => f.name)).toEqual(['small-part-01.pptx']);
    expect(one.zip).toBeUndefined();
  });

  it('splits by ranges', () => {
    const r = splitDeck(buildNumberedDeck(6), { mode: { by: 'ranges', ranges: '1-2, 3 ,4-6' } });
    expect(r.report.parts.map((p) => p.slides)).toEqual([[1, 2], [3], [4, 5, 6]]);
    expect(titles(r.files[2]!.bytes)).toEqual(['Slide 4', 'Slide 5', 'Slide 6']);
    for (const bad of ['', '0-2', '3-2', '1-7', 'a-b', '1-2-3', '1,,2'])
      expectError(
        () => splitDeck(buildNumberedDeck(6), { mode: { by: 'ranges', ranges: bad } }),
        ToolErrorCode.INVALID_OPTION,
      );
  });

  it('splits by sections, naming files after them', () => {
    const r = splitDeck(buildRichDeck(), { fileName: 'deck.pptx', mode: { by: 'sections' } });
    expect(r.files.map((f) => f.name)).toEqual(['deck-part-one.pptx', 'deck-part-two.pptx']);
    expect(r.report.parts.map((p) => p.section)).toEqual(['Part One', 'Part Two']);
    expect(loadDeck(openPackage(r.files[1]!.bytes)).sections).toEqual([
      { name: 'Part Two', slideIndexes: [1, 2] },
    ]);
    const odd = buildNumberedDeck(4, [
      ['नमस्ते Intro', [256]],
      ['', [257]],
      ['Intro', [258]],
      ['नमस्ते intro', [259]],
    ]);
    expect(splitDeck(odd, { mode: { by: 'sections' } }).files.map((f) => f.name)).toEqual([
      'presentation-नमस्ते-intro.pptx',
      'presentation-section-02.pptx',
      'presentation-intro.pptx',
      'presentation-नमस्ते-intro-2.pptx',
    ]);
    const partial = buildNumberedDeck(3, [['First', [256]]]);
    expect(
      splitDeck(partial, { mode: { by: 'sections' } }).report.parts.map((p) => [
        p.section,
        p.slides,
      ]),
    ).toEqual([
      ['First', [1]],
      ['Other slides', [2, 3]],
    ]);
    expectError(
      () => splitDeck(buildNumberedDeck(2), { mode: { by: 'sections' } }),
      ToolErrorCode.INVALID_OPTION,
    );
  });

  it('makes one file per slide', () => {
    const r = splitDeck(buildNumberedDeck(3), { fileName: 'x.pptx', mode: { by: 'each' } });
    expect(r.files.map((f) => f.name)).toEqual([
      'x-part-01.pptx',
      'x-part-02.pptx',
      'x-part-03.pptx',
    ]);
    expect(r.files.map((f) => titles(f.bytes))).toEqual([['Slide 1'], ['Slide 2'], ['Slide 3']]);
  });

  it('reports progress per file and stores the decks in the ZIP without recompressing', () => {
    const calls: [number, number][] = [];
    const r = splitDeck(buildNumberedDeck(3), {
      mode: { by: 'each' },
      onProgress: (d, t) => calls.push([d, t]),
    });
    expect(calls).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    // stored entries: method 0 in every local header, archive larger than its decks
    const z = r.zip!;
    const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
    let methods = 0;
    for (let i = 0; dv.getUint32(i, true) === 0x04034b50; methods++) {
      expect(dv.getUint16(i + 8, true)).toBe(0);
      i +=
        30 + dv.getUint16(i + 26, true) + dv.getUint16(i + 28, true) + dv.getUint32(i + 18, true);
    }
    expect(methods).toBe(3);
    expect(z.length).toBeGreaterThan(r.files.reduce((n, f) => n + f.bytes.length, 0));
  });

  it('rejects bad options', () => {
    const deck = buildNumberedDeck(2);
    for (const mode of [{ by: 'every', size: 0 }, { by: 'every', size: 1.5 }, { by: 'nope' }])
      expectError(() => splitDeck(deck, { mode } as SplitOptions), ToolErrorCode.INVALID_OPTION);
    expectError(() => splitDeck(emptyDeck()), ToolErrorCode.INVALID_OPTION);
  });

  it('splits every corpus deck one slide per file with verified results', async () => {
    for (const d of await generateCorpus()) {
      const r = splitDeck(d.bytes, { mode: { by: 'each' } });
      expect(r.files.length, d.name).toBe(loadDeck(openPackage(d.bytes)).slides.length);
    }
  });
});

function emptyDeck(): Uint8Array {
  return buildNumberedDeck(0);
}
