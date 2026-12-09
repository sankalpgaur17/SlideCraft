// Several masters, many (and unused) layouts, layouts sized for another slide size, placeholder
// inheritance chains, custom theme fonts and colours referenced through +mj-lt/+mn-lt and schemeClr.
import { caseMaker, H169, sentence, sentences, title, W169 } from '../support/content.js';
import { png } from '../support/images.js';
import { installMasters, slidePh, type LayoutSpec, type MasterSpec } from '../support/masters.js';
import { blank, emu, esc } from '../support/pkg.js';
import { p, pic, r, scheme, solid, sp, txBody } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('masters-layouts');

const W = W169;
const H = H169;
const box = (x: number, y: number, w: number, h: number) => ({
  x: Math.round(W * x),
  y: Math.round(H * y),
  cx: Math.round(W * w),
  cy: Math.round(H * h),
});

const STD_LAYOUTS: LayoutSpec[] = [
  {
    name: 'Title Slide',
    type: 'title',
    placeholders: [
      { type: 'ctrTitle', box: box(0.1, 0.3, 0.8, 0.25) },
      { type: 'subTitle', idx: 1, box: box(0.15, 0.58, 0.7, 0.15) },
    ],
  },
  {
    name: 'Title and Content',
    type: 'obj',
    placeholders: [
      { type: 'title' },
      { idx: 1 },
      { type: 'dt', idx: 10 },
      { type: 'ftr', idx: 11 },
      { type: 'sldNum', idx: 12 },
    ],
  },
  {
    name: 'Section Header',
    type: 'secHead',
    placeholders: [
      { type: 'title', box: box(0.08, 0.35, 0.84, 0.3) },
      { type: 'body', idx: 1, box: box(0.08, 0.68, 0.84, 0.12) },
    ],
  },
  {
    name: 'Two Content',
    type: 'twoObj',
    placeholders: [
      { type: 'title' },
      { idx: 1, box: box(0.06, 0.26, 0.42, 0.6) },
      { idx: 2, box: box(0.52, 0.26, 0.42, 0.6) },
    ],
  },
  {
    name: 'Comparison',
    type: 'twoTxTwoObj',
    placeholders: [
      { type: 'title' },
      { type: 'body', idx: 1, box: box(0.06, 0.26, 0.42, 0.08) },
      { idx: 2, box: box(0.06, 0.35, 0.42, 0.5) },
      { type: 'body', idx: 3, box: box(0.52, 0.26, 0.42, 0.08) },
      { idx: 4, box: box(0.52, 0.35, 0.42, 0.5) },
    ],
  },
  { name: 'Title Only', type: 'titleOnly', placeholders: [{ type: 'title' }] },
  { name: 'Blank', type: 'blank', placeholders: [] },
  {
    name: 'Content with Caption',
    type: 'objTx',
    placeholders: [
      { type: 'title', box: box(0.06, 0.08, 0.32, 0.2) },
      { idx: 1, box: box(0.42, 0.08, 0.52, 0.8) },
      { type: 'body', idx: 2, box: box(0.06, 0.3, 0.32, 0.55) },
    ],
  },
  {
    name: 'Picture with Caption',
    type: 'picTx',
    placeholders: [
      { type: 'title', box: box(0.06, 0.08, 0.32, 0.2) },
      { type: 'pic', idx: 1, box: box(0.42, 0.08, 0.52, 0.8) },
      { type: 'body', idx: 2, box: box(0.06, 0.3, 0.32, 0.55) },
    ],
  },
  {
    name: 'Vertical Text',
    type: 'vertTx',
    placeholders: [{ type: 'title' }, { type: 'body', idx: 1, bodyPr: 'vert="eaVert"' }],
  },
  {
    name: 'Custom: quote',
    placeholders: [
      {
        type: 'body',
        idx: 13,
        box: box(0.15, 0.3, 0.7, 0.4),
        lstStyle:
          '<a:lvl1pPr marL="0" indent="0" algn="ctr"><a:buNone/><a:defRPr sz="3200" i="1"><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></a:defRPr></a:lvl1pPr>',
      },
    ],
  },
  {
    name: 'Custom: unused grid',
    placeholders: [
      { type: 'title' },
      { idx: 21, box: box(0.06, 0.26, 0.28, 0.3) },
      { idx: 22, box: box(0.36, 0.26, 0.28, 0.3) },
      { idx: 23, box: box(0.66, 0.26, 0.28, 0.3) },
    ],
  },
];

const master = (o: Partial<MasterSpec> = {}): MasterSpec => ({
  theme: { name: 'Corpus', major: 'Calibri Light', minor: 'Calibri' },
  layouts: STD_LAYOUTS,
  slideW: W,
  slideH: H,
  ...o,
});

const bullets = (i: number, n: number, lvl2 = false): string =>
  sentences(i, n)
    .map((t, k) => p(r(t), lvl2 && k % 2 ? '<a:pPr lvl="1"/>' : ''))
    .join('');

/** Content for a layout index of STD_LAYOUTS. */
function slideFor(layout: number, i: number): string {
  switch (layout) {
    case 0:
      return (
        slidePh(2, { type: 'ctrTitle' }, p(r(title(i)))) +
        slidePh(3, { type: 'subTitle', idx: 1 }, p(r('Prepared by Priya Sharma, 12 March 2026')))
      );
    case 2:
      return (
        slidePh(2, { type: 'title' }, p(r(`Part ${i}: ${title(i)}`))) +
        slidePh(3, { type: 'body', idx: 1 }, p(r(sentence(i))))
      );
    case 3:
      return (
        slidePh(2, { type: 'title' }, p(r(title(i)))) +
        slidePh(3, { idx: 1 }, bullets(i, 3)) +
        slidePh(4, { idx: 2 }, bullets(i + 3, 3))
      );
    case 4:
      return (
        slidePh(2, { type: 'title' }, p(r(title(i)))) +
        slidePh(3, { type: 'body', idx: 1 }, p(r('Before'))) +
        slidePh(4, { idx: 2 }, bullets(i, 2)) +
        slidePh(5, { type: 'body', idx: 3 }, p(r('After'))) +
        slidePh(6, { idx: 4 }, bullets(i + 2, 2))
      );
    case 5:
      return slidePh(2, { type: 'title' }, p(r(title(i))));
    case 10:
      return slidePh(2, { type: 'body', idx: 13 }, p(r(`"${sentence(i)}"`)));
    default:
      return (
        slidePh(2, { type: 'title' }, p(r(title(i)))) + slidePh(3, { idx: 1 }, bullets(i, 4, true))
      );
  }
}

async function manyLayouts(): Promise<Uint8Array> {
  const used = [0, 1, 2, 3, 4, 5, 1, 10];
  const pkg = await blank(used.length);
  installMasters(pkg, [master()], (i) => [0, used[i]!]);
  pkg.slides().forEach((s, i) => pkg.appendShapes(s, slideFor(used[i]!, i)));
  return pkg.bytes();
}

async function unusedLayouts(): Promise<Uint8Array> {
  // 12 layouts, only "Title and Content" used.
  const pkg = await blank(3);
  installMasters(pkg, [master()], () => [0, 1]);
  pkg.slides().forEach((s, i) => pkg.appendShapes(s, slideFor(1, i)));
  return pkg.bytes();
}

async function twoMasters(n: number): Promise<Uint8Array> {
  const pkg = await blank(6);
  const masters: MasterSpec[] = [
    master(),
    master({
      theme: {
        name: 'Dark',
        major: 'Georgia',
        minor: 'Verdana',
        colours: [
          'FFFFFF',
          '1B1B2F',
          'E0E0E0',
          '2C2C54',
          'F7B32B',
          '2BC4A9',
          'E94F37',
          '7C77B9',
          '44BBA4',
          'F1D302',
          '8FB8DE',
          'C2A83E',
        ],
      },
      bg: `<p:bg><p:bgPr>${solid('1B1B2F')}<a:effectLst/></p:bgPr></p:bg>`,
      titleSz: 3600,
      bodySz: [2400, 2000, 1800, 1600, 1600],
      layouts: STD_LAYOUTS.slice(0, 6),
    }),
  ];
  if (n > 2)
    masters.push(
      master({
        theme: {
          name: 'Serif',
          major: 'Times New Roman',
          minor: 'Garamond',
          colours: [
            '222222',
            'FAF7F0',
            '5A3E36',
            'EFE6D8',
            '8C2F39',
            'B5838D',
            '6D6875',
            'E5989B',
            'FFB4A2',
            'FFCDB2',
            '8C2F39',
            '6D6875',
          ],
        },
        layouts: STD_LAYOUTS.slice(1, 3),
      }),
    );
  installMasters(pkg, masters, (i) =>
    i % n === 0 ? [0, 1] : i % n === 1 ? [1, i % 2 ? 1 : 3] : [2, 0],
  );
  pkg.slides().forEach((s, i) => {
    const layout = i % n === 0 ? 1 : i % n === 1 ? (i % 2 ? 1 : 3) : 2;
    pkg.appendShapes(s, slideFor(layout, i));
  });
  return pkg.bytes();
}

/** Every run uses theme fonts and scheme colours; the theme has unusual fonts and colours. */
async function themeRefs(): Promise<Uint8Array> {
  const pkg = await blank(4);
  installMasters(
    pkg,
    [
      master({
        theme: {
          name: 'Brand',
          major: 'Trebuchet MS',
          minor: 'Segoe UI',
          colours: [
            '101820',
            'FFFFFF',
            '0B3954',
            'E0FF4F',
            'FF6663',
            '087E8B',
            'BFD7EA',
            'C81D25',
            '0B3954',
            '5BC0EB',
            'FF6663',
            '087E8B',
          ],
        },
      }),
    ],
    () => [0, 1],
  );
  const run = (t: string, font: string, clr: string, extra = ''): string =>
    `<a:r><a:rPr lang="en-US"${extra} dirty="0">${scheme(clr)}<a:latin typeface="${font}"/><a:ea typeface="${font.replace('lt', 'ea')}"/><a:cs typeface="${font.replace('lt', 'cs')}"/></a:rPr><a:t>${esc(t)}</a:t></a:r>`;
  pkg.slides().forEach((s, i) => {
    pkg.appendShapes(
      s,
      slidePh(2, { type: 'title' }, p(run(title(i), '+mj-lt', 'accent1'))) +
        slidePh(
          3,
          { idx: 1 },
          sentences(i, 3)
            .map((t, k) =>
              p(run(t, '+mn-lt', ['tx1', 'accent2', 'tx2'][k]!, k === 1 ? ' b="1"' : '')),
            )
            .join(''),
        ) +
        sp(
          10,
          { x: emu(6.5), y: emu(4.2), cx: emu(3), cy: emu(0.8) },
          {
            fill: scheme('accent3'),
            text: txBody(p(run('Theme-coloured callout', '+mn-lt', 'bg1', ' sz="1400"'))),
            ln: `<a:ln w="12700">${scheme('accent4')}</a:ln>`,
          },
        ),
    );
  });
  return pkg.bytes();
}

/** Size/colour/bullet defined at master, overridden at layout, partly overridden at slide; idx-only binding; orphan idx. */
async function inheritanceChains(): Promise<Uint8Array> {
  const layouts: LayoutSpec[] = [
    {
      name: 'Override chain',
      placeholders: [
        {
          type: 'title',
          lstStyle:
            '<a:lvl1pPr algn="ctr"><a:defRPr sz="3000" b="1"><a:solidFill><a:schemeClr val="accent2"/></a:solidFill></a:defRPr></a:lvl1pPr>',
        },
        {
          idx: 1,
          lstStyle:
            '<a:lvl1pPr><a:defRPr sz="2200"/></a:lvl1pPr><a:lvl2pPr><a:buChar char="–"/><a:defRPr sz="1800" i="1"/></a:lvl2pPr>',
        },
        {
          type: 'body',
          idx: 14,
          box: box(0.6, 0.75, 0.34, 0.1),
          lstStyle: '<a:lvl1pPr marL="0" indent="0"><a:buNone/><a:defRPr sz="1200"/></a:lvl1pPr>',
        },
      ],
    },
  ];
  const pkg = await blank(4);
  installMasters(pkg, [master({ layouts, bodySz: [3200, 2800, 2400, 2000, 2000] })], () => [0, 0]);
  pkg.slides().forEach((s, i) => {
    const slideLst =
      i % 2
        ? '<a:lvl2pPr><a:defRPr sz="1400"><a:solidFill><a:srgbClr val="7F7F7F"/></a:solidFill></a:defRPr></a:lvl2pPr>'
        : '';
    pkg.appendShapes(
      s,
      slidePh(2, { type: 'title' }, p(r(title(i)))) +
        // Bound by idx only (no type) and partly overridden at slide level.
        slidePh(3, { idx: 1 }, bullets(i, 4, true), { lstStyle: slideLst }) +
        slidePh(4, { type: 'body', idx: 14 }, p(r(`Source: annual report ${2020 + i}`))) +
        // idx 99 exists on no layout: an orphan placeholder with its own position.
        (i === 3
          ? slidePh(5, { idx: 99 }, p(r('Orphan placeholder text')), {
              box: { x: emu(0.5), y: emu(4.6), cx: emu(4), cy: emu(0.5) },
            })
          : ''),
    );
  });
  return pkg.bytes();
}

/** Layout placeholders laid out for 4:3 (beyond a 16:9 slide's bottom) and a layout bigger than the slide. */
async function layoutSizes(): Promise<Uint8Array> {
  const H43 = 6858000;
  const big = (x: number, y: number, w: number, h: number) => ({
    x: Math.round(W * x),
    y: Math.round(H43 * y),
    cx: Math.round(W * w),
    cy: Math.round(H43 * h),
  });
  const layouts: LayoutSpec[] = [
    {
      name: '4:3 leftover',
      placeholders: [
        { type: 'title', box: big(0.06, 0.05, 0.88, 0.15) },
        { idx: 1, box: big(0.06, 0.22, 0.88, 0.7) },
      ],
    },
    {
      name: 'Oversized',
      placeholders: [
        { type: 'title', box: { x: -emu(0.5), y: -emu(0.2), cx: W + emu(1), cy: emu(1.2) } },
        { idx: 1, box: { x: emu(0.5), y: emu(1.2), cx: W, cy: H } },
      ],
    },
    STD_LAYOUTS[1]!,
  ];
  const pkg = await blank(3);
  installMasters(pkg, [master({ layouts })], (i) => [0, i]);
  pkg
    .slides()
    .forEach((s, i) =>
      pkg.appendShapes(
        s,
        slidePh(2, { type: 'title' }, p(r(title(i)))) + slidePh(3, { idx: 1 }, bullets(i, 5)),
      ),
    );
  return pkg.bytes();
}

/** Master logo picture + decor bar; one layout hides master shapes, one slide hides them too. */
async function masterDecor(): Promise<Uint8Array> {
  const pkg = await blank(4);
  // Logo media must exist before the master is written: stage it on slide 1 then move the rel.
  const logo = png(120, 40, { seed: 77, noise: 0, base: [200, 30, 40] });
  pkg.set('ppt/media/corpus-logo.png', logo);
  pkg.defaultType('png', 'image/png');
  const decor =
    sp(20, box(0, 0, 1, 0.03), { fill: scheme('accent1'), name: 'Top bar' }) +
    pic(21, box(0.85, 0.9, 0.12, 0.07), 'rIdLogo', {
      name: 'Company logo',
      descr: 'Example Co logo',
    }) +
    sp(22, box(0.03, 0.95, 0.4, 0.04), {
      txBox: true,
      name: 'Confidential',
      text: txBody(p(r('CONFIDENTIAL - internal use only', ' sz="800"', solid('A6A6A6')))),
    });
  const layouts: LayoutSpec[] = [
    STD_LAYOUTS[1]!,
    {
      ...STD_LAYOUTS[0]!,
      showMasterSp: false,
      extra: sp(30, box(0, 0.8, 1, 0.2), { fill: scheme('accent1'), name: 'Layout band' }),
    },
  ];
  installMasters(pkg, [master({ layouts, extra: decor })], (i) => [0, i === 0 ? 1 : 0]);
  pkg.rel(
    'ppt/slideMasters/slideMaster1.xml',
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
    '../media/corpus-logo.png',
    false,
    'rIdLogo',
  );
  pkg.slides().forEach((s, i) => {
    pkg.appendShapes(s, i === 0 ? slideFor(0, i) : slideFor(1, i));
    if (i === 3) pkg.replace(s, '<p:sld ', '<p:sld showMasterSp="0" ');
  });
  return pkg.bytes();
}

/** A slide whose layout belongs to master 2 while master 1 has a layout with the same name. */
async function sameNames(): Promise<Uint8Array> {
  const pkg = await blank(4);
  const twin = (font: string): MasterSpec =>
    master({
      theme: { name: `Twin ${font}`, major: font, minor: font },
      layouts: STD_LAYOUTS.slice(1, 2),
    });
  installMasters(pkg, [twin('Arial'), twin('Georgia')], (i) => [i % 2, 0]);
  pkg.slides().forEach((s, i) => pkg.appendShapes(s, slideFor(1, i)));
  return pkg.bytes();
}

export const family: Family = {
  name: 'masters-layouts',
  cases: [
    make(
      'many-layouts',
      '12 layouts (title, content, section, two content, comparison, quote...), 8 slides using 7 of them',
      ['layouts', 'placeholders'],
      manyLayouts,
    ),
    make(
      'unused-layouts',
      '12 layouts, only one used by 3 slides',
      ['layouts', 'unused-layouts'],
      unusedLayouts,
    ),
    make(
      'two-masters',
      'Two masters (light Calibri, dark Georgia/Verdana with own theme) alternating slides',
      ['masters', 'themes'],
      () => twoMasters(2),
    ),
    make(
      'three-masters',
      'Three masters with three themes, slides on all of them',
      ['masters', 'themes'],
      () => twoMasters(3),
    ),
    make(
      'theme-refs',
      'Custom theme fonts/colours; every run uses +mj-lt/+mn-lt and schemeClr, callout with scheme fill/line',
      ['theme', 'scheme-colours', 'theme-fonts'],
      themeRefs,
    ),
    make(
      'inheritance-chain',
      'Master to layout to slide overrides of size/colour/bullets, idx-only binding, an orphan placeholder idx',
      ['placeholders', 'inheritance', 'orphan-placeholder'],
      inheritanceChains,
    ),
    make(
      'layout-sizes',
      'Layouts laid out for 4:3 inside a 16:9 deck and an oversized layout past the slide edges',
      ['layouts', 'off-slide'],
      layoutSizes,
    ),
    make(
      'master-decor',
      'Master logo picture, top bar and confidential note; layout and slide with showMasterSp="0"',
      ['masters', 'logo', 'show-master-sp'],
      masterDecor,
    ),
    make(
      'same-layout-names',
      'Two masters whose layouts share a name, alternating slides',
      ['masters', 'duplicate-names'],
      sameNames,
    ),
  ],
};
