import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { ToolError } from '../src/index.js';
import {
  escapeInline,
  escapeLineStart,
  linkTarget,
  pptToMarkdown,
} from '../src/file-tools/markdown.js';
import { buildConvertDeck, buildConvertDeckWithObjects, PNG } from './helpers/convert-deck.js';

const text = (b: Uint8Array): string => new TextDecoder().decode(b);
const md = (r: ReturnType<typeof pptToMarkdown>): string => text(r.files[0]!.bytes);

describe('Markdown escaping', () => {
  it('escapes inline specials and line starts', () => {
    expect(escapeInline('a*b_c`d[e]f<g>h~i|j\\k')).toBe(
      'a\\*b\\_c\\`d\\[e\\]f\\<g\\>h\\~i\\|j\\\\k',
    );
    expect(escapeInline('R&D &amp; more')).toBe('R&D \\&amp; more');
    expect(escapeLineStart('# Title')).toBe('\\# Title');
    expect(escapeLineStart('- item')).toBe('\\- item');
    expect(escapeLineStart('+ item')).toBe('\\+ item');
    expect(escapeLineStart('1. item')).toBe('1\\. item');
    expect(escapeLineStart('2) item')).toBe('2\\) item');
    expect(escapeLineStart('---')).toBe('\\---');
    expect(escapeLineStart('Plain 1. text')).toBe('Plain 1. text');
    expect(escapeLineStart('Price - low')).toBe('Price - low');
  });

  it('keeps only web and mail link targets and encodes brackets', () => {
    expect(linkTarget('https://x.com/a(b)')).toBe('https://x.com/a%28b%29');
    expect(linkTarget('mailto:a@b.co')).toBe('mailto:a@b.co');
    expect(linkTarget('/ppt/slides/slide3.xml')).toBeNull();
    expect(linkTarget('javascript:alert(1)')).toBeNull();
  });
});

describe('pptToMarkdown', () => {
  const input = buildConvertDeck();
  const copy = input.slice();
  const r = pptToMarkdown(input, { fileName: 'C:\\decks\\plan.pptx' });
  const out = md(r);

  it('never changes the input', () => {
    expect(input).toEqual(copy);
  });

  it('writes a heading per slide with the number and the title, skipping hidden slides', () => {
    expect(out).toMatch(/^# plan\n/);
    expect(out).toContain('## Slide 1: Q3 Review: Plan #1\n');
    expect(out).toContain('## Slide 2: Numbers\n');
    expect(out).not.toContain('Secret plan');
    expect(out).toContain('## Slide 4: Picture slide\n');
    expect(r.report).toMatchObject({ slideCount: 4, slidesWritten: 3, hiddenSkipped: [3] });
  });

  it('keeps bold, italic and links, escapes specials and nests bullets by level', () => {
    expect(out).toContain(
      '- **Grow** *revenue* by 12% - see [our site](https://example.com/a%28b%29)\n',
    );
    expect(out).toContain('    - North region\n');
    expect(out).toContain('    - Use \\*stars\\*, \\_under\\_ and \\[brackets\\] \\| pipes\n');
    expect(out).toContain('        - Deep point\n');
    expect(out).toContain(
      '- Hire two people\n\n1. Step one\n2. Step two\n    - Detail of step two\n3. Step three\n',
    );
  });

  it('keeps list-looking plain paragraphs as text and hard breaks inside a paragraph', () => {
    expect(out).toContain('\n1\\. looks like a list\n');
    expect(out).toContain('\n\\# not a heading\n');
    expect(out).toContain('\\- or a rule  \nsecond line\n');
  });

  it('writes tables with a header row, escaping pipes, and reports merged cells', () => {
    expect(out).toContain(
      '| Region | Sales | Growth | Code |\n| --- | --- | --- | --- |\n| North | ₹1,200 | 12.5% | 007 |',
    );
    expect(out).toContain('| Merged heading |  | Total |');
    expect(out).toContain('| Tall | a | 1 |\n|  | b | 2 |');
    expect(r.report.tables).toBe(2);
    expect(r.report.mergedTables).toEqual([{ slide: 2, table: 2 }]);
  });

  it('puts speaker notes in a quote under the slide', () => {
    expect(out).toContain('> **Speaker notes:** Open with the numbers\n>\n> Then the plan\n');
    const without = md(pptToMarkdown(input, { notes: false }));
    expect(without).not.toContain('Speaker notes');
    expect(r.report.notes).toBe(1);
  });

  it('saves pictures once with relative links and alt text, in a ZIP with the .md', () => {
    expect(out).toContain('![Company chart](images/slide-04-image-1.png)');
    expect(out).toContain('![Slide 4 picture](images/slide-04-image-1.png)');
    expect(r.report.images).toBe(1);
    expect(r.report.picturesWithoutAlt).toBe(1);
    expect(r.zipName).toBe('plan-markdown.zip');
    const files = unzipSync(r.zip!);
    expect(Object.keys(files).sort()).toEqual(['images/slide-04-image-1.png', 'plan.md']);
    expect(files['images/slide-04-image-1.png']).toEqual(PNG);
    expect(text(files['plan.md']!)).toBe(out);
  });

  it('options: no numbers in headings, hidden slides included, no pictures', () => {
    const o = md(pptToMarkdown(input, { slideNumbers: false, hiddenSlides: true, images: false }));
    expect(o).toContain('## Q3 Review: Plan #1\n');
    expect(o).toContain('## Hidden idea (hidden)\n');
    expect(o).toContain('Secret plan');
    expect(o).not.toContain('![');
    const plain = pptToMarkdown(input, { images: false });
    expect(plain.zip).toBeUndefined();
    expect(plain.files).toHaveLength(1);
  });

  it('rejects options of the wrong type', () => {
    expect(() => pptToMarkdown(input, { notes: 'yes' as never })).toThrow(ToolError);
  });
});

describe('pptToMarkdown: charts and SmartArt', () => {
  const r = pptToMarkdown(buildConvertDeckWithObjects(), { fileName: 'objects.pptx' });
  const out = md(r);

  it('writes a chart as a note and its data as a table', () => {
    expect(out).toContain(
      '[chart: Revenue by region]\n\n|  | Q1 | Q2 |\n| --- | --- | --- |\n| North | 10 | 12 |\n| South | 14.5 | 9 |',
    );
    expect(r.report.charts).toBe(1);
  });

  it('lists SmartArt text and says the layout is not kept', () => {
    expect(out).toContain('[SmartArt: Process diagram]\n\n- Plan\n- Build & test\n- Ship\n');
    expect(out).not.toContain('layout noise');
    expect(r.report.smartArt).toBe(1);
    expect(r.report.notRepresented.join(' ')).toMatch(/SmartArt "Process diagram"/);
  });
});
