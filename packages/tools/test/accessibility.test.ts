import { describe, expect, it } from 'vitest';
import { A11Y_RULES, checkAccessibility, contrastRatio, SCRIPT_LANG } from '../src/index.js';
import type { A11yIssue } from '../src/index.js';
import { buildDeck, sp, txBody } from '../../pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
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
  // contrast fixes have their own tests below
  const res = checkAccessibility(input, { fixContrast: false });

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
    const again = checkAccessibility(res.bytes, { fixContrast: false });
    expect(again.report.fixed).toEqual([]);
    expect(again.issues.map((i) => i.rule)).toEqual(res.issues.map((i) => i.rule));
  });

  it('can leave languages and tables alone, or use a chosen Latin language', () => {
    const off = checkAccessibility(input, {
      fixLanguage: false,
      fixTableHeaders: false,
      fixContrast: false,
    });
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

  const styled = (firstRow: string, id = '{00000000-0000-0000-0000-000000000002}') =>
    buildDeck({
      tableStyles:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        `<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="${id}"><a:tblStyle styleId="${id}" styleName="S">` +
        `<a:firstRow>${firstRow}</a:firstRow></a:tblStyle></a:tblStyleLst>`,
      slides: [
        {
          xml: slideXml(
            a11yTitle(2, 'Styled') +
              a11yTable(
                3,
                ' b="1"',
                '<a:tblPr><a:tableStyleId>{00000000-0000-0000-0000-000000000002}</a:tableStyleId></a:tblPr>',
              ),
          ),
        },
      ],
    });
  const headerFixed = (bytes: Uint8Array) => {
    const r = checkAccessibility(bytes);
    expect(r.verify.ok).toBe(true);
    return r.report.fixed.some((f) => f.reason === 'tableHeader');
  };

  it('leaves the header flag off when the style draws header borders or fonts', () => {
    const line = (fill: string) =>
      `<a:tcStyle><a:tcBdr><a:bottom><a:ln w="38100">${fill}</a:ln></a:bottom></a:tcBdr></a:tcStyle>`;
    const bordered = styled(line('<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>'));
    expect(reopen(bordered).tableHeaderBorders('s1-3')).toBe('visible');
    expect(headerFixed(bordered)).toBe(false);
    expect(
      checkAccessibility(bordered).issues.find((i) => i.rule === 'table-header')!.detail,
    ).toContain('change the table');
    expect(
      headerFixed(
        styled('<a:tcStyle><a:tcBdr><a:top><a:lnRef idx="1"/></a:top></a:tcBdr></a:tcStyle>'),
      ),
    ).toBe(false);
    // a header font from the style changes the look too (and must not crash the run)
    expect(headerFixed(styled('<a:tcTxStyle><a:fontRef idx="major"/></a:tcTxStyle>'))).toBe(false);
    // borders with no line, or no header formatting at all: safe
    const none = styled(line('<a:noFill/>'));
    expect(reopen(none).tableHeaderBorders('s1-3')).toBe('none');
    expect(headerFixed(none)).toBe(true);
    // a style the deck does not define: its look cannot be checked
    const missing = styled('', '{00000000-0000-0000-0000-000000000009}');
    expect(reopen(missing).tableHeaderBorders('s1-3')).toBe('unknown');
    expect(headerFixed(missing)).toBe(false);
  });

  it('tags kanji-only text in a Japanese deck as Japanese, and leaves it when Chinese is used too', () => {
    const textSp = (id: number, rPr: string, t: string) =>
      sp({
        id,
        name: `Text ${id}`,
        xfrm: { x: 600000, y: id * 500000, cx: 6000000, cy: 400000 },
        inner: txBody(`<a:p><a:r>${rPr}<a:t>${t}</a:t></a:r></a:p>`),
      });
    const noLang = (bytes: Uint8Array) =>
      patch(bytes)
        .replace('ppt/presentation.xml', / lang="en-US"/g, '')
        .replace('ppt/slideMasters/slideMaster1.xml', / lang="en-US"/g, '')
        .bytes();
    const deckWith = (extra = '') =>
      noLang(
        buildDeck({
          slides: [
            {
              xml: slideXml(
                textSp(2, '<a:rPr lang="ja-JP"/>', 'こんにちは、会社概要です') +
                  textSp(3, '<a:rPr/>', '会社概要') +
                  extra,
              ),
            },
          ],
        }),
      );
    const ja = checkAccessibility(deckWith());
    expect(ja.verify.ok).toBe(true);
    // ja-JP is the language; here the theme's Japanese font differs, so it is listed instead
    expect(reopen(ja.bytes).resolveRun('s1-3/p0/r0').lang.value).toBeUndefined();
    expect(ja.issues.find((i) => i.rule === 'missing-language')!.detail).toBe(
      '1 piece of text without a language where setting it would change the font',
    );
    // without theme fonts per script the font stays, so the language is set
    const plain = checkAccessibility(
      patch(deckWith())
        .replace('ppt/theme/theme1.xml', /<a:font script="(Jpan|Hans)"[^>]*\/>/g, '')
        .bytes(),
    );
    expect(plain.verify.ok).toBe(true);
    expect(reopen(plain.bytes).resolveRun('s1-3/p0/r0').lang.value).toBe('ja-JP');
    const both = checkAccessibility(deckWith(textSp(4, '<a:rPr lang="zh-CN"/>', '公司概况')));
    expect(reopen(both.bytes).resolveRun('s1-3/p0/r0').lang.value).toBeUndefined();
    expect(both.issues.map((i) => i.rule)).toContain('missing-language');
    // a Chinese-only deck still gets zh-CN
    const zh = checkAccessibility(
      noLang(buildDeck({ slides: [{ xml: slideXml(textSp(3, '<a:rPr/>', '公司概况')) }] })),
    );
    expect(reopen(zh.bytes).resolveRun('s1-3/p0/r0').lang.value).toBe('zh-CN');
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

describe('checkAccessibility: low text contrast', () => {
  const textBox = (id: number, y: number, rPr: string, text: string, name = `Text ${id}`) =>
    sp({
      id,
      name,
      xfrm: { x: 500000, y, cx: 6000000, cy: 600000 },
      inner: txBody(
        `<a:p><a:r><a:rPr lang="en-GB"${rPr}</a:r></a:p>`.replace(
          '</a:r>',
          `<a:t>${text}</a:t></a:r>`,
        ),
      ),
    });
  const grey = (hex: string, attrs = '') =>
    `${attrs}><a:solidFill><a:srgbClr val="${hex}"/></a:solidFill></a:rPr>`;
  const deck = () =>
    buildDeck({
      slides: [
        {
          xml: slideXml(
            a11yTitle(2, 'Results') +
              textBox(3, 1500000, grey('CCCCCC', ' sz="1400"'), 'Faint body') +
              textBox(4, 2500000, grey('AAAAAA', ' sz="2800"'), 'Faint heading') +
              textBox(5, 3500000, grey('CCCCCC', ' sz="1400"'), 'Acme', 'Company logo') +
              textBox(6, 4500000, grey('333333', ' sz="1400"'), 'Dark enough'),
          ),
        },
      ],
    });
  const ratioOf = (bytes: Uint8Array, id: string) =>
    contrastRatio(reopen(bytes).resolveRun(id).colour.value!.rgb, 'FFFFFF');

  it('moves only the text colour to the nearest neutral or theme colour that reads well', () => {
    const input = deck();
    const r = checkAccessibility(input);
    expect(r.verify.ok).toBe(true);
    const out = reopen(r.bytes);
    // small text reaches 4.5:1, large text 3:1, each as close to its old colour as it can be
    expect(ratioOf(r.bytes, 's1-3/p0/r0')).toBeGreaterThanOrEqual(4.5);
    expect(ratioOf(r.bytes, 's1-3/p0/r0')).toBeLessThan(4.8);
    expect(ratioOf(r.bytes, 's1-4/p0/r0')).toBeGreaterThanOrEqual(3);
    expect(ratioOf(r.bytes, 's1-4/p0/r0')).toBeLessThan(3.3);
    expect(out.resolveRun('s1-4/p0/r0').size.value).toBe(28);
    // a logo keeps its colours (listed), dark text is untouched
    expect(out.resolveRun('s1-5/p0/r0').colour.value!.rgb).toBe('CCCCCC');
    expect(out.resolveRun('s1-6/p0/r0').colour.value!.rgb).toBe('333333');
    expect(r.report.fixed.filter((f) => f.reason === 'contrast').map((f) => f.id)).toEqual([
      's1-3',
      's1-4',
    ]);
    expect(r.report.fixed.find((f) => f.id === 's1-3')!.detail).toMatch(
      /^Text colour #CCCCCC → #[0-9A-F]{6}: contrast 1\.6:1 → 4\.[5-9]:1$/,
    );
    expect(r.issues.filter((i) => i.rule === 'low-contrast').map((i) => i.id)).toEqual(['s1-5']);
    // a second run has nothing left to fix
    expect(checkAccessibility(r.bytes).report.fixed).toEqual([]);
  });

  it('can be switched off', () => {
    const input = deck();
    const r = checkAccessibility(input, { fixContrast: false, fixLanguage: false });
    expect(r.report.fixed).toEqual([]);
    expect(r.issues.filter((i) => i.rule === 'low-contrast').map((i) => i.id)).toEqual([
      's1-3',
      's1-4',
      's1-5',
    ]);
  });
});
