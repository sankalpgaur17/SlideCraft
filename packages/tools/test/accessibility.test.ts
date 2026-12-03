import { describe, expect, it } from 'vitest';
import { A11Y_RULES, checkAccessibility, SCRIPT_LANG } from '../src/index.js';
import type { A11yIssue } from '../src/index.js';
import { buildDeck, sp, txBody } from '../../pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { a11yTable, a11yTitle, buildA11yDeck } from './helpers/a11y-deck.js';
import { reopen } from './helpers.js';

const rulesOf = (issues: A11yIssue[], slide: number) =>
  issues
    .filter((i) => i.slide === slide)
    .map((i) => i.rule)
    .sort();

describe('checkAccessibility', () => {
  const input = buildA11yDeck();
  const copy = input.slice();
  const res = checkAccessibility(input);

  it('finds every problem, per slide, with the tool that fixes it', () => {
    expect(res.slides).toBe(4);
    expect(rulesOf(res.issues, 1)).toEqual(['alt-text', 'alt-text', 'link-text']);
    expect(rulesOf(res.issues, 2)).toEqual([
      'duplicate-title',
      'low-contrast',
      'small-text',
      'table-header',
    ]);
    expect(rulesOf(res.issues, 3)).toEqual(['missing-title']);
    expect(rulesOf(res.issues, 4)).toEqual(['reading-order']);
    const by = (rule: string) => res.issues.find((i) => i.rule === rule)!;
    expect(by('alt-text')).toMatchObject({ id: 's1-3', detail: 'This picture has no alt text' });
    expect(res.issues.filter((i) => i.rule === 'alt-text')[1]!.detail).toContain('file name');
    expect(by('link-text')).toMatchObject({ text: 'click here', fixTool: 'find-and-replace' });
    expect(by('duplicate-title').detail).toContain('Same title as slide 1');
    expect(by('low-contrast')).toMatchObject({ id: 's2-6', fixTool: 'colours-and-theme' });
    expect(by('small-text').detail).toContain('9 pt');
    expect(by('table-header')).toMatchObject({ id: 's2-4' });
    expect(by('missing-title').fixTool).toBe('fix-canva-google-exports');
    expect(by('reading-order').detail).toBe('The title is read after 1 other object');
    expect(by('reading-order').fixTool).toBeUndefined();
    expect(res.report.unsure).toHaveLength(res.issues.length);
    expect(res.report.unsure[0]).toMatchObject({ reason: 'alt-text', slide: 1 });
  });

  it('keeps decorative pictures without asking for alt text', () => {
    expect(res.report.kept).toEqual([
      expect.objectContaining({ id: 's1-4', reason: 'decorative' }),
    ]);
  });

  it('sets missing languages from the script and marks bold first rows as headers', () => {
    expect(res.report.fixed.map((f) => [f.slide, f.reason, f.detail])).toEqual([
      [1, 'language', 'Language set to en-GB on 2 pieces of text'],
      [1, 'language', 'Language set to hi-IN on 1 piece of text'],
      [2, 'language', 'Language set to en-GB on 1 piece of text'],
      [2, 'tableHeader', 'The bold first row is now marked as the header row'],
    ]);
    const out = reopen(res.bytes);
    expect(out.resolveRun('s1-6/p0/r0').lang.value).toBe('en-GB');
    expect(out.resolveRun('s1-6/p1/r0').lang.value).toBe('hi-IN');
    expect(out.tableHeaderRow('s2-3')).toBe(true);
    expect(out.tableHeaderRow('s2-4')).toBe(false);
    expect(res.verify.ok).toBe(true);
    expect(input).toEqual(copy);
  });

  it('a re-check of the output finds only what is left', () => {
    const again = checkAccessibility(res.bytes);
    expect(again.report.fixed).toEqual([]);
    expect(again.issues.map((i) => i.rule)).toEqual(res.issues.map((i) => i.rule));
  });

  it('can leave languages and tables alone, or use a chosen Latin language', () => {
    const off = checkAccessibility(input, { fixLanguage: false, fixTableHeaders: false });
    expect(off.report.fixed).toEqual([]);
    expect(off.issues.filter((i) => i.rule === 'missing-language').map((i) => i.slide)).toEqual([
      1, 2,
    ]);
    expect(off.issues.filter((i) => i.rule === 'table-header')).toHaveLength(2);
    const fr = checkAccessibility(input, { latinLang: 'fr-FR' });
    expect(reopen(fr.bytes).resolveRun('s1-6/p0/r0').lang.value).toBe('fr-FR');
  });

  it('leaves the header flag off when the table style would change the look', () => {
    const style =
      '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{00000000-0000-0000-0000-000000000001}"><a:tblStyle styleId="{00000000-0000-0000-0000-000000000001}" styleName="Dark header">' +
      '<a:firstRow><a:tcStyle><a:fill><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:fill></a:tcStyle></a:firstRow></a:tblStyle></a:tblStyleLst>';
    const bytes = buildDeck({
      tableStyles: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${style}`,
      slides: [
        {
          xml: slideXml(
            a11yTitle(2, 'Styled') +
              a11yTable(
                3,
                ' b="1"',
                '<a:tblPr><a:tableStyleId>{00000000-0000-0000-0000-000000000001}</a:tableStyleId></a:tblPr>',
              ),
          ),
        },
      ],
    });
    const r = checkAccessibility(bytes);
    expect(r.report.fixed.filter((f) => f.reason === 'tableHeader')).toEqual([]);
    expect(r.issues.find((i) => i.rule === 'table-header')!.detail).toContain('change the table');
    expect(reopen(r.bytes).tableHeaderRow('s1-3')).toBe(false);
  });

  it('flags an object read before one that sits above it, and mixed-script text', () => {
    const box = (id: number, y: number, t: string) =>
      sp({
        id,
        name: `Box ${id}`,
        xfrm: { x: 600000, y, cx: 4000000, cy: 500000 },
        inner: txBody(`<a:p><a:r><a:rPr lang="en-US"/><a:t>${t}</a:t></a:r></a:p>`),
      });
    const mixed = sp({
      id: 6,
      name: 'Mixed',
      xfrm: { x: 6000000, y: 100000, cx: 1000000, cy: 300000 },
      inner: txBody('<a:p><a:r><a:t>Revenue राजस्व आय</a:t></a:r></a:p>'),
    });
    const bytes = buildDeck({
      slides: [
        {
          xml: slideXml(
            a11yTitle(2, 'Plan').replace('<a:r>', '<a:r><a:rPr lang="en-US"/>') +
              box(4, 3000000, 'Lower') +
              box(5, 1500000, 'Upper') +
              mixed,
          ),
        },
      ],
    });
    const r = checkAccessibility(bytes);
    const order = r.issues.find((i) => i.rule === 'reading-order')!;
    expect(order).toMatchObject({ id: 's1-5' });
    expect(order.detail).toBe('Read after “Box 4”, which sits below it');
    // the deck's default language covers the mixed run, so nothing is missing
    expect(r.issues.some((i) => i.rule === 'missing-language')).toBe(false);
  });

  it('lists every rule with a title', () => {
    expect(Object.keys(A11Y_RULES)).toHaveLength(9);
    expect(SCRIPT_LANG.Deva).toBe('hi-IN');
  });
});
