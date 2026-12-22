import { readFileSync } from 'node:fs';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  MAX_COUNTED,
  SCAN_RULES,
  scanDeck,
  scanReportMarkdown,
  scoreOf,
  contrastRatio,
} from '../src/index.js';
import type { ScanIssue, ScanResult, ScanRule } from '../src/index.js';
import { buildDeck, sp, txBody } from '../../pptx-core/test/helpers/deck-builder.js';
import { generateCorpus } from '../../pptx-core/test/helpers/corpus.js';
import { buildFixtureDecks } from '../../pptx-core/test/helpers/fixture-decks.js';
import { makeJpeg } from '../../pptx-core/test/helpers/images.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { buildRichDeck, notesXml, REL } from '../../pptx-core/test/helpers/structure-decks.js';
import { pic } from './helpers/image-deck.js';
import { para, run, words } from './helpers.js';

let id = 100;
const title = (t: string): string =>
  sp({ id: id++, name: 'Title', ph: { type: 'title' }, inner: txBody(para(run(t))) });
const body = (paras: string): string =>
  sp({ id: id++, name: 'Body', ph: { idx: 1 }, inner: txBody(paras) });
const bullets = (n: number, w = 3): string =>
  Array.from({ length: n }, (_, i) => para(run(`${words(w)} ${i}`))).join('');
/** Text box (18 pt, no bullets) at a position in inches. */
const box = (text: string, x = 1, y = 6.8, w = 4, h = 0.4, rPr = '', spPr = ''): string =>
  sp({
    id: id++,
    name: `Box ${id}`,
    xfrm: { x: Math.round(x * 914400), y: Math.round(y * 914400), cx: w * 914400, cy: h * 914400 },
    inner: txBody(para(run(text, rPr.startsWith(' ') ? rPr : '', rPr.startsWith('<') ? rPr : ''))),
  }).replace('</a:xfrm></p:spPr>', `</a:xfrm>${spPr}</p:spPr>`);

type SlideSpec = { xml: string; notes?: string };
const okSlide = (t: string, extra = ''): string => title(t) + body(bullets(3)) + extra;
/** A clean deck of three slides plus whatever the test adds. */
function deck(extra: Partial<Record<1 | 2 | 3, string>> = {}, more: SlideSpec[] = []): Uint8Array {
  const slides: SlideSpec[] = [
    { xml: slideXml(okSlide('Introduction', extra[1])) },
    { xml: slideXml(okSlide('Results', extra[2])) },
    { xml: slideXml(okSlide('Next steps', extra[3])) },
    ...more,
  ];
  return buildDeck({ slides });
}
const rules = (r: ScanResult): ScanRule[] => [...new Set(r.issues.map((i) => i.rule))].sort();
const issuesOf = (r: ScanResult, rule: ScanRule): ScanIssue[] =>
  r.issues.filter((i) => i.rule === rule);

describe('scanDeck baseline', () => {
  it('finds nothing in a clean deck and scores 100', () => {
    const r = scanDeck(deck());
    expect(r.issues).toEqual([]);
    expect(r.score).toBe(100);
    expect(r.summary).toBe('Score 100/100 - no issues found.');
    expect(r.slides).toBe(3);
    expect(r.counts.total).toBe(0);
  });
});

/** [rule, deck with exactly that problem, similar deck without it] */
const CASES: Array<[ScanRule, () => Uint8Array, () => Uint8Array]> = [
  [
    'too-many-fonts',
    () =>
      deck({
        1: box('One', 1, 6.8, 2, 0.4, '<a:latin typeface="Arial"/>'),
        2: box('Two', 1, 6.8, 2, 0.4, '<a:latin typeface="Georgia"/>'),
        3: box('Three', 1, 6.8, 2, 0.4, '<a:latin typeface="Verdana"/>'),
      }),
    () => deck({ 1: box('One', 1, 6.8, 2, 0.4, '<a:latin typeface="Arial"/>') }),
  ],
  [
    'inconsistent-body-sizes',
    () => deck({}, [{ xml: slideXml(title('Odd one') + body(para(run('Big', ' sz="2000"')))) }]),
    () => deck({}, [{ xml: slideXml(title('Same') + body(para(run('Same size', ' sz="2800"')))) }]),
  ],
  [
    'small-text',
    () => deck({ 2: box('Tiny', 1, 6.8, 4, 0.4, ' sz="1000"') }),
    () => deck({ 2: box('Twelve', 1, 6.8, 4, 0.4, ' sz="1200"') }),
  ],
  [
    'non-theme-font',
    () => deck({ 2: box('Comic', 1, 6.8, 4, 0.4, '<a:latin typeface="Comic Sans MS"/>') }),
    () => deck({ 2: box('Theme', 1, 6.8, 4, 0.4, '<a:latin typeface="+mn-lt"/>') }),
  ],
  [
    'off-slide',
    () => deck({ 1: box('Wide', 12, 6.8, 2) }),
    () => deck({ 1: box('Fits', 11, 6.8, 2.3) }),
  ],
  [
    'overlapping-text',
    () => deck({ 1: box('A', 1, 6.8, 4) + box('B', 2, 6.9, 4) }),
    () => deck({ 1: box('A', 1, 6.8, 4, 0.2) + box('B', 6, 6.8, 4) }),
  ],
  [
    'misaligned-edges',
    () => deck({ 1: box('Close', 0.94, 6.8) }), // 0.94 in vs the placeholders' 0.917 in
    () => deck({ 1: box('Far', 1.5, 6.8) }),
  ],
  [
    'empty-placeholder',
    () => buildDeck({ slides: [{ xml: slideXml(title('Only title') + body(para(''))) }] }),
    () => buildDeck({ slides: [{ xml: slideXml(title('Only title') + body(bullets(1))) }] }),
  ],
  [
    'too-many-bullets',
    () => deck({}, [{ xml: slideXml(title('Long list') + body(bullets(7))) }]),
    () => deck({}, [{ xml: slideXml(title('List') + body(bullets(6))) }]),
  ],
  [
    'long-bullets',
    () => deck({}, [{ xml: slideXml(title('Wordy') + body(bullets(2, 14))) }]),
    () => deck({}, [{ xml: slideXml(title('Short') + body(bullets(2, 11))) }]),
  ],
  [
    'too-many-words',
    () => deck({ 3: box(words(85), 1, 6.8, 8, 0.6) }),
    () => deck({ 3: box(words(70), 1, 6.8, 8, 0.6) }),
  ],
  [
    'low-contrast',
    () =>
      deck({
        2: box('Faint', 1, 6.8, 4, 0.4, '<a:solidFill><a:srgbClr val="BBBBBB"/></a:solidFill>'),
      }),
    () =>
      deck({
        2: box('Dark', 1, 6.8, 4, 0.4, '<a:solidFill><a:srgbClr val="555555"/></a:solidFill>'),
      }),
  ],
  [
    'too-many-colours',
    () =>
      deck({
        1: ['100000', '200000', '300000', '000010', '000020', '000030', '001000']
          .map((c, i) =>
            box(
              `C${i}`,
              6,
              0.1 + i * 0.2,
              1,
              0.1,
              `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>`,
            ),
          )
          .join(''),
      }),
    () =>
      deck({
        1: ['100000', '200000', '300000', '000010', '000020', '000030']
          .map((c, i) =>
            box(
              `C${i}`,
              6,
              0.1 + i * 0.2,
              1,
              0.1,
              `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>`,
            ),
          )
          .join(''),
      }),
  ],
  [
    'missing-title',
    () => deck({}, [{ xml: slideXml(body(bullets(2))) }]),
    () => deck({}, [{ xml: slideXml(title('Has one') + body(bullets(2))) }]),
  ],
  [
    'duplicate-title',
    () => deck({}, [{ xml: slideXml(okSlide('results ')) }]),
    () => deck({}, [{ xml: slideXml(okSlide('Results 2')) }]),
  ],
  [
    'missing-alt-text',
    () =>
      deck({
        1: pic(50, 'rIdX', 1, 1, { descr: ' ' }).replace(
          /<a:off x="0" y="0"\/>/,
          '<a:off x="8000000" y="5000000"/>',
        ),
      }),
    () =>
      deck({
        1: pic(50, 'rIdX', 1, 1, { descr: 'Company logo' }).replace(
          /<a:off x="0" y="0"\/>/,
          '<a:off x="8000000" y="5000000"/>',
        ),
      }),
  ],
  [
    'missing-language',
    () =>
      patch(deck())
        .replace('ppt/presentation.xml', / lang="en-US"/g, '')
        .replace('ppt/slideMasters/slideMaster1.xml', / lang="en-US"/g, '')
        .replace('ppt/slides/slide1.xml', / lang="en-US"/g, '')
        .bytes(),
    () => deck({ 3: box('Lang', 1, 6.8) }),
  ],
  ['oversized-image', () => withImage(2, 1.5), () => withImage(10, 7.5)],
  [
    'hidden-slide',
    () => patch(deck()).replace('ppt/slides/slide2.xml', '<p:sld ', '<p:sld show="0" ').bytes(),
    () => patch(deck()).replace('ppt/slides/slide2.xml', '<p:sld ', '<p:sld show="1" ').bytes(),
  ],
  [
    'notes-todo',
    () =>
      buildDeck({
        slides: [
          { xml: slideXml(okSlide('Notes')), notes: notesXml('Check figures. TODO: update') },
        ],
      }),
    () =>
      buildDeck({
        slides: [{ xml: slideXml(okSlide('Notes')), notes: notesXml('Todos are done; mastodon') }],
      }),
  ],
  [
    'macros',
    () =>
      patch(deck())
        .override(
          'ppt/presentation.xml',
          'application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml',
        )
        .bytes(),
    () => deck(),
  ],
];

const BIG = makeJpeg(1600, 1200, 95, { seed: 11 });
function withImage(w: number, h: number): Uint8Array {
  return patch(
    deck({
      1: pic(50, 'rIdImg', w, h, { descr: 'Photo' }).replace('x="0" y="0"', 'x="10" y="10"'),
    }),
  )
    .defaultType('jpeg', 'image/jpeg')
    .add('ppt/media/photo.jpeg', BIG)
    .rel('ppt/slides/slide1.xml', 'rIdImg', REL.image, '../media/photo.jpeg')
    .bytes();
}

describe('scan rules', () => {
  it('covers every rule', () => {
    expect(CASES.map((c) => c[0]).sort()).toEqual(
      // spelling needs a dictionary: tested in scan-ai.test.ts
      (Object.keys(SCAN_RULES) as ScanRule[])
        .filter((r) => r !== 'large-file' && r !== 'spelling')
        .sort(),
    );
  });

  for (const [rule, positive, negative] of CASES) {
    it(`${rule}: flags the problem`, () => {
      const r = scanDeck(positive());
      expect(issuesOf(r, rule).length).toBeGreaterThan(0);
      const info = SCAN_RULES[rule];
      for (const i of issuesOf(r, rule)) {
        expect(i).toMatchObject({ category: info.category, severity: info.severity });
        expect(i.message).not.toBe('');
        if (info.fixTool) expect(i.fixTool).toBe(info.fixTool);
      }
    });
    it(`${rule}: stays quiet without it`, () => {
      expect(issuesOf(scanDeck(negative()), rule)).toEqual([]);
    });
  }

  it('large-file: flags files over 25 MB only', () => {
    const files = unzipSync(deck());
    const padded = (mb: number): Uint8Array =>
      zipSync({
        ...files,
        'ppt/media/pad.bin': [new Uint8Array(mb * 1024 * 1024), { level: 0 }],
      });
    expect(issuesOf(scanDeck(padded(26)), 'large-file')).toHaveLength(1);
    expect(issuesOf(scanDeck(padded(24)), 'large-file')).toEqual([]);
  });

  it('low-contrast uses 3:1 for large text and checks shape fills and backgrounds', () => {
    const grey = '<a:solidFill><a:srgbClr val="949494"/></a:solidFill>'; // 3.03:1 on white
    expect(
      issuesOf(
        scanDeck(
          deck({
            2: box('Small', 1, 6.8, 4, 0.4, grey).replace(
              '<a:rPr lang="en-US">',
              '<a:rPr lang="en-US" sz="1400">',
            ),
          }),
        ),
        'low-contrast',
      ),
    ).toHaveLength(1);
    const large = box('Large', 1, 6.8, 4, 0.4, grey).replace(
      '<a:rPr lang="en-US">',
      '<a:rPr lang="en-US" sz="2400">',
    );
    expect(issuesOf(scanDeck(deck({ 2: large })), 'low-contrast')).toEqual([]);
    const boldLarge = box('Bold', 1, 6.8, 4, 0.4, grey).replace(
      '<a:rPr lang="en-US">',
      '<a:rPr lang="en-US" sz="1400" b="1">',
    );
    expect(issuesOf(scanDeck(deck({ 2: boldLarge })), 'low-contrast')).toEqual([]);
    // black text on a black shape, white text on a black shape
    const black = '<a:solidFill><a:srgbClr val="000000"/></a:solidFill>';
    const white = '<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>';
    expect(
      issuesOf(scanDeck(deck({ 2: box('Hidden', 1, 6.8, 4, 0.4, '', black) })), 'low-contrast'),
    ).toHaveLength(1);
    expect(
      issuesOf(scanDeck(deck({ 2: box('Shown', 1, 6.8, 4, 0.4, white, black) })), 'low-contrast'),
    ).toEqual([]);
    // a dark slide background behind default (black) text
    const dark = buildDeck({
      slides: [
        {
          xml: slideXml(
            okSlide('Dark'),
            '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="111111"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>',
          ),
        },
      ],
    });
    expect(issuesOf(scanDeck(dark), 'low-contrast').length).toBeGreaterThan(0);
    // a gradient fill: the worst stop counts; a picture fill: unknown, not flagged
    const grad =
      '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FFFFFF"/></a:gs><a:gs pos="100000"><a:srgbClr val="000000"/></a:gs></a:gsLst></a:gradFill>';
    expect(
      issuesOf(scanDeck(deck({ 2: box('Grad', 1, 6.8, 4, 0.4, '', grad) })), 'low-contrast'),
    ).toHaveLength(1);
    const picFill =
      '<a:blipFill><a:blip r:embed="rIdNone"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>';
    expect(
      issuesOf(scanDeck(deck({ 2: box('Pic', 1, 6.8, 4, 0.4, '', picFill) })), 'low-contrast'),
    ).toEqual([]);
    // highlighted text is measured against its highlight
    const hl = '<a:highlight><a:srgbClr val="000000"/></a:highlight>';
    expect(
      issuesOf(scanDeck(deck({ 2: box('Marked', 1, 6.8, 4, 0.4, hl) })), 'low-contrast'),
    ).toHaveLength(1);
  });

  it('does not judge contrast over a picture or a partly covering shape underneath', () => {
    const white = '<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>';
    const black = '<a:solidFill><a:srgbClr val="000000"/></a:solidFill>';
    // white text over a full-bleed picture (lower in z-order)
    const photo = pic(50, 'rIdImg', 13.333, 7.5, { descr: 'Photo' });
    const over = patch(deck({ 2: photo + box('On photo', 1, 6.8, 4, 0.4, white) }))
      .defaultType('jpeg', 'image/jpeg')
      .add('ppt/media/photo.jpeg', BIG)
      .rel('ppt/slides/slide2.xml', 'rIdImg', REL.image, '../media/photo.jpeg')
      .bytes();
    expect(issuesOf(scanDeck(over), 'low-contrast')).toEqual([]);
    // the same picture above the text does not hide the text's backdrop (white on white)
    const above = patch(deck({ 2: box('Under photo', 1, 6.8, 4, 0.4, white) + photo }))
      .defaultType('jpeg', 'image/jpeg')
      .add('ppt/media/photo.jpeg', BIG)
      .rel('ppt/slides/slide2.xml', 'rIdImg', REL.image, '../media/photo.jpeg')
      .bytes();
    expect(issuesOf(scanDeck(above), 'low-contrast')).toHaveLength(1);
    // a black rectangle fully under white text: measured against black (fine)
    const rect = box('', 0.5, 6.5, 6, 1, '', black);
    expect(
      issuesOf(
        scanDeck(deck({ 2: rect + box('On black', 1, 6.8, 4, 0.4, white) })),
        'low-contrast',
      ),
    ).toEqual([]);
    // black text over that rectangle: flagged
    expect(
      issuesOf(scanDeck(deck({ 2: rect + box('Lost', 1, 6.8, 4, 0.4) })), 'low-contrast'),
    ).toHaveLength(1);
    // a black rectangle covering only part of the box: unknown, not flagged
    const part = box('', 0.5, 6.5, 2, 1, '', black);
    expect(
      issuesOf(scanDeck(deck({ 2: part + box('Half', 1, 6.8, 4, 0.4, white) })), 'low-contrast'),
    ).toEqual([]);
  });

  it('flags only upper-case TODO / FIXME in notes', () => {
    const notes = (t: string) =>
      scanDeck(buildDeck({ slides: [{ xml: slideXml(okSlide('Notes')), notes: notesXml(t) }] }));
    expect(issuesOf(notes('Hacer todo el trabajo; todo bem'), 'notes-todo')).toEqual([]);
    expect(issuesOf(notes('fixme later'), 'notes-todo')).toEqual([]);
    expect(issuesOf(notes('FIXME: numbers'), 'notes-todo')).toHaveLength(1);
  });

  it('does not ask for alt text on pictures marked decorative', () => {
    const decorative = pic(50, 'rIdX', 1, 1).replace(
      '<p:cNvPr id="50" name="Picture 50"/>',
      '<p:cNvPr id="50" name="Picture 50"><a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></a:ext></a:extLst></p:cNvPr>',
    );
    expect(issuesOf(scanDeck(deck({ 1: decorative })), 'missing-alt-text')).toEqual([]);
    const notDecorative = decorative.replace('val="1"', 'val="0"');
    expect(issuesOf(scanDeck(deck({ 1: notDecorative })), 'missing-alt-text')).toHaveLength(1);
  });

  it('checks contrast inside table cells against the cell fill', () => {
    const cell = (fill: string) =>
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="60" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
      '<p:xfrm><a:off x="838200" y="5000000"/><a:ext cx="2000000" cy="400000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblGrid><a:gridCol w="2000000"/></a:tblGrid>' +
      `<a:tr h="400000"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${para(run('Cell'))}</a:txBody><a:tcPr>${fill}</a:tcPr></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const black = '<a:solidFill><a:srgbClr val="000000"/></a:solidFill>';
    expect(issuesOf(scanDeck(deck({ 1: cell(black) })), 'low-contrast')).toHaveLength(1);
    expect(issuesOf(scanDeck(deck({ 1: cell('') })), 'low-contrast')).toEqual([]);
  });

  it('ignores footers for small text and empty placeholders', () => {
    const footer = sp({
      id: 90,
      name: 'Footer',
      ph: { type: 'ftr', idx: 11 },
      inner: txBody(para(run('Confidential', ' sz="800"'))),
    });
    const r = scanDeck(deck({ 1: footer }));
    expect(rules(r)).toEqual([]);
  });

  it('does not call a page number in a text box small text', () => {
    for (const t of ['3', 'Page 3', '3 / 12'])
      expect(rules(scanDeck(deck({ 2: box(t, 1, 6.8, 4, 0.4, ' sz="900"') })))).toEqual([]);
    // real small text is still reported
    expect(rules(scanDeck(deck({ 2: box('Tiny note', 1, 6.8, 4, 0.4, ' sz="900"') })))).toContain(
      'small-text',
    );
  });

  it('reports the slide, shape and fix tool of each issue', () => {
    const r = scanDeck(deck({ 2: box('Tiny', 1, 6.8, 4, 0.4, ' sz="900"') }));
    expect(r.issues).toEqual([
      expect.objectContaining({
        rule: 'small-text',
        slide: 2,
        shapeId: expect.stringMatching(/^s2-/),
        message: 'Text as small as 9 pt',
        fixTool: 'font-sizes',
      }),
    ]);
  });

  it('flags every slide with a second-most-common body size', () => {
    const r = scanDeck(
      deck({}, [
        { xml: slideXml(title('A') + body(para(run('x', ' sz="2000"')))) },
        { xml: slideXml(title('B') + body(para(run('y', ' sz="2000"')))) },
      ]),
    );
    expect(issuesOf(r, 'inconsistent-body-sizes').map((i) => i.slide)).toEqual([4, 5]);
  });
});

describe('scores and summary', () => {
  const issue = (rule: ScanRule): ScanIssue => ({
    rule,
    category: SCAN_RULES[rule].category,
    severity: SCAN_RULES[rule].severity,
    slide: 1,
    message: 'x',
  });

  it('weights high 6, medium 3, low 1, each rule counted at most 3 times', () => {
    expect(scoreOf([])).toBe(100);
    expect(scoreOf([issue('macros')])).toBe(94);
    expect(scoreOf([issue('small-text')])).toBe(97);
    expect(scoreOf(Array.from({ length: 5 }, () => issue('hidden-slide')))).toBe(100 - MAX_COUNTED);
    expect(scoreOf(Array.from({ length: 5 }, () => issue('low-contrast')))).toBe(82);
  });

  it('never goes below 0', () => {
    const many = (Object.keys(SCAN_RULES) as ScanRule[]).flatMap((r) => [
      issue(r),
      issue(r),
      issue(r),
    ]);
    expect(scoreOf(many)).toBe(0);
  });

  it('summarises counts and orders issues by slide then severity', () => {
    const r = scanDeck(buildRichDeck({ macros: true }));
    expect(r.score).toBe(scoreOf(r.issues));
    expect(r.counts.total).toBe(r.issues.length);
    expect(r.counts.high + r.counts.medium + r.counts.low).toBe(r.issues.length);
    expect(Object.values(r.counts.byCategory).reduce((a, b) => a + b, 0)).toBe(r.issues.length);
    expect(r.summary).toMatch(/^Score \d+\/100 - \d+ issues \(\d+ high, \d+ medium, \d+ low\)\.$/);
    const order = r.issues.map((i) => [
      i.slide ?? 0,
      ['high', 'medium', 'low'].indexOf(i.severity),
    ]);
    expect(order).toEqual([...order].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!));
    expect(rules(r)).toEqual(expect.arrayContaining(['hidden-slide', 'macros', 'notes-todo']));
  });

  it('summarises a single issue in the singular', () => {
    const r = scanDeck(deck({ 2: box('Tiny', 1, 6.8, 4, 0.4, ' sz="900"') }));
    expect(r.summary).toBe('Score 97/100 - 1 issue (0 high, 1 medium, 0 low).');
  });
});

describe('fix tools', () => {
  it('name tools of the web catalogue', () => {
    const src = readFileSync(
      new URL('../../../apps/web/src/lib/tools.ts', import.meta.url),
      'utf8',
    );
    const slugs = new Set([...src.matchAll(/t\(\s*'[a-z]+',\s*'([a-z0-9-]+)'/g)].map((m) => m[1]));
    expect(slugs.size).toBeGreaterThan(20);
    for (const info of Object.values(SCAN_RULES))
      if (info.fixTool) expect(slugs, info.fixTool).toContain(info.fixTool);
  });
});

describe('scanReportMarkdown', () => {
  it('groups issues by category with slide, severity and fix tool', () => {
    const r = scanDeck(buildRichDeck({ macros: true }));
    const md = scanReportMarkdown(r, 'Plan_v2.pptx');
    expect(md).toMatch(/^# Quality scan: Plan\\_v2.pptx\n/);
    expect(md).toContain(`**Score ${r.score}/100**`);
    expect(md).toContain('## File hygiene');
    expect(md).toContain(
      '- **Whole deck** · high · Macros in the file: The file contains macros - fix with *clean-file*',
    );
    expect(md).toContain('- **Slide 2** · low · Hidden slides');
  });

  it('says so when there is nothing to fix', () => {
    const md = scanReportMarkdown(scanDeck(deck()));
    expect(md).toContain('# Quality scan: presentation');
    expect(md).toContain('No issues found.');
    expect(md).toContain('3 slides · 0 issues');
  });
});

describe('contrastRatio', () => {
  it('matches WCAG reference values', () => {
    expect(contrastRatio('000000', 'FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('777777', 'FFFFFF')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('FFFFFF', 'FFFFFF')).toBe(1);
  });
});

describe('scanDeck on generated decks', () => {
  it('scans every corpus and fixture deck without failing', async () => {
    for (const d of [...(await generateCorpus()), ...buildFixtureDecks()]) {
      const r = scanDeck(d.bytes);
      expect(r.score, d.name).toBeGreaterThanOrEqual(0);
      expect(r.score, d.name).toBeLessThanOrEqual(100);
    }
  });

  it('never changes the input', () => {
    const input = buildRichDeck();
    const copy = input.slice();
    scanDeck(input);
    expect(input).toEqual(copy);
  });

  it('works on a deck saved without docProps', () => {
    const files = unzipSync(deck());
    files['ppt/extra.txt'] = strToU8('x');
    expect(scanDeck(zipSync(files)).score).toBe(100);
  });
});

describe('scanDeck on slides with thousands of shapes', () => {
  it('reports overlaps briefly and stays fast (4,000 stacked text boxes)', () => {
    const many = Array.from({ length: 4000 }, (_, k) => box(`Label ${k}`, 0.1, 4.5, 0.2, 0.2)).join(
      '',
    );
    const t = Date.now();
    const r = scanDeck(deck({ 2: many }));
    expect(Date.now() - t).toBeLessThan(8000);
    const overlaps = issuesOf(r, 'overlapping-text');
    expect(overlaps.length).toBeGreaterThan(0);
    expect(overlaps.length).toBeLessThanOrEqual(11);
    expect(overlaps.at(-1)!.message).toMatch(/more/);
  }, 30000);
});
