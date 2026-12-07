import { describe, expect, it } from 'vitest';
import { extractContent, ToolError } from '../src/index.js';
import type { ExtractOptions } from '../src/index.js';
import { generateCorpus } from '../../pptx-core/test/helpers/corpus.js';
import { OpcPatch } from '../../pptx-core/test/helpers/opc-patch.js';
import {
  buildNumberedDeck,
  buildRichDeck,
  JPEG,
  PNG,
} from '../../pptx-core/test/helpers/structure-decks.js';

const text = (b: Uint8Array): string => new TextDecoder().decode(b);
const fileText = (r: ReturnType<typeof extractContent>, name: string): string =>
  text(r.files.find((f) => f.name === name)!.bytes);

describe('extractContent', () => {
  it('extracts de-duplicated images and Markdown text with notes by default', () => {
    const input = buildRichDeck();
    const copy = input.slice();
    const r = extractContent(input, { fileName: 'rich.pptx' });
    expect(input).toEqual(copy);
    expect(r.files.map((f) => [f.name, f.contentType])).toEqual([
      ['rich-text.md', 'text/markdown'],
      ['slide-02-image-1.png', 'image/png'],
      ['slide-04-image-1.jpeg', 'image/jpeg'],
    ]);
    expect(r.files[1]!.bytes).toEqual(PNG);
    expect(r.files[2]!.bytes).toEqual(JPEG);
    expect(r.report.images[0]).toMatchObject({ name: 'slide-02-image-1.png', slides: [2, 4] });
    expect(r.report.duplicateImages).toBe(1);
    expect(r.zipName).toBe('rich-extract.zip');
    expect([...new OpcPatch(r.zip!).files.keys()]).toEqual(r.files.map((f) => f.name));
    const md = fileText(r, 'rich-text.md');
    expect(md).toContain('# rich\n');
    expect(md).toContain('## Slide 1 - Welcome\n');
    expect(md).toContain(
      '\n- First point\n- Visit example.com\n  - Sub point\n- See numbers\n- Next\n',
    );
    expect(md).toContain('## Slide 2 - Hidden slide (hidden)');
    expect(md).toContain('| Region | Sales |\n| --- | --- |\n| North | ₹1,200 |');
    expect(md).toContain('- Revenue 12.5% in 2026');
    expect(md).toContain('### Notes\n\nIntro notes TODO\n\nSecond line\n');
    expect(md).toContain('## Slide 3 - Numbers\n');
    expect(md.indexOf('Welcome')).toBeLessThan(md.indexOf('First point'));
    expect(r.report.slidesWithoutNotes).toEqual([3, 4]);
  });

  it('writes CSV rows', () => {
    const r = extractContent(buildRichDeck(), { images: false, textFormat: 'csv' });
    expect(r.files.map((f) => f.name)).toEqual(['presentation-text.csv']);
    expect(r.zip).toBeUndefined();
    const csv = fileText(r, 'presentation-text.csv');
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
    expect(lines[0]).toBe('slide,shape,kind,level,text');
    expect(lines).toContain('1,s1-2,title,0,Welcome');
    expect(lines).toContain('1,s1-3,text,1,Sub point');
    expect(lines).toContain('3,s3-5,table,1,"North | ₹1,200"');
    expect(lines).toContain('1,,notes,0,Intro notes TODO');
  });

  it('writes JSON slides', () => {
    const r = extractContent(buildRichDeck(), { images: false, textFormat: 'json' });
    expect(r.files[0]!.contentType).toBe('application/json');
    const slides = JSON.parse(text(r.files[0]!.bytes)) as Array<Record<string, unknown>>;
    expect(slides.length).toBe(4);
    expect(slides[0]).toMatchObject({
      index: 1,
      title: 'Welcome',
      hidden: false,
      notes: 'Intro notes TODO\nSecond line',
    });
    expect(slides[2]).toMatchObject({
      title: 'Numbers',
      notes: null,
      shapes: expect.arrayContaining([
        {
          id: 's3-5',
          kind: 'table',
          paragraphs: [],
          rows: [
            ['Region', 'Sales'],
            ['North', '₹1,200'],
          ],
        },
      ]),
    });
    expect((slides[0]!.shapes as unknown[])[1]).toMatchObject({
      id: 's1-3',
      kind: 'text',
      paragraphs: expect.arrayContaining([{ level: 1, text: 'Sub point' }]),
    });
  });

  it('writes plain text', () => {
    const r = extractContent(buildRichDeck(), { images: false, notes: false, textFormat: 'text' });
    const t = fileText(r, 'presentation-text.txt');
    expect(t).toContain('Slide 1 - Welcome\n');
    expect(t).toContain('  Sub point\n');
    expect(t).toContain('Region\tSales\nNorth\t₹1,200');
    expect(t).not.toContain('Intro notes');
  });

  it('extracts only notes or only images', () => {
    const notes = extractContent(buildRichDeck(), { images: false, text: false });
    expect(notes.files.map((f) => f.name)).toEqual(['presentation-notes.md']);
    const md = text(notes.files[0]!.bytes);
    expect(md).toContain('## Slide 3 - Numbers\n\n_No notes._');
    expect(md).not.toContain('First point');
    const imgs = extractContent(buildNumberedDeck(2), { text: false, notes: false });
    expect(imgs.files).toEqual([]);
    expect(imgs.report.images).toEqual([]);
  });

  it('lists slides without text', () => {
    const r = extractContent(buildNumberedDeck(1), { images: false });
    expect(r.report.emptySlides).toEqual([]);
  });

  it('rejects bad options', () => {
    const deck = buildNumberedDeck(1);
    for (const o of [
      { images: false, text: false, notes: false },
      { textFormat: 'docx' },
      { images: 1 },
    ] as unknown as ExtractOptions[])
      expect(() => extractContent(deck, o)).toThrow(ToolError);
  });

  it('extracts from every corpus deck', async () => {
    for (const d of await generateCorpus()) {
      const r = extractContent(d.bytes, { textFormat: 'json' });
      expect(r.files.length, d.name).toBeGreaterThan(0);
      if (d.name === 'images') expect(r.report.images.length).toBe(2);
    }
  });
});
