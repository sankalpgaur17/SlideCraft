// Text boxes only (no placeholders): huge and tiny fonts, vertical text, wrap none, every autofit
// variant, line spacing and paragraph spacing in percent and points, tabs, columns, rich bullets.
import { caseMaker, sentence, sentences, title } from '../support/content.js';
import { png } from '../support/images.js';
import { blank, emu } from '../support/pkg.js';
import { p, r, solid, sp, txBody } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('text-boxes-only');

const tb = (
  id: number,
  x: number,
  y: number,
  w: number,
  h: number,
  paras: string,
  bodyPr = 'wrap="square" rtlCol="0"',
  kids = '',
): string =>
  sp(
    id,
    { x: emu(x), y: emu(y), cx: emu(w), cy: emu(h) },
    { txBox: true, name: `TextBox ${id}`, text: txBody(paras, bodyPr, kids) },
  );

async function deck(
  n: number,
  body: (i: number, slide: string, add: (bytes: Uint8Array) => string) => string,
): Promise<Uint8Array> {
  const pkg = await blank(n);
  pkg.slides().forEach((s, i) =>
    pkg.appendShapes(
      s,
      body(i, s, (bytes) => pkg.addImage(s, bytes)),
    ),
  );
  return pkg.bytes();
}

const hugeFonts = (): Promise<Uint8Array> =>
  deck(
    3,
    (i) =>
      tb(2, 0.3, 0.2, 9.4, 1.6, p(r(title(i), ` sz="${[9600, 7200, 12000][i]}" b="1"`))) +
      tb(3, 0.3, 2.2, 4.5, 1, p(r('42%', ' sz="16000"'))) +
      tb(
        4,
        5.2,
        2.4,
        4.5,
        2.5,
        p(r(sentence(i), ' sz="4400"')),
        'wrap="square" rtlCol="0"',
        '<a:noAutofit/>',
      ),
  );

const tinyFonts = (): Promise<Uint8Array> =>
  deck(
    2,
    (i) =>
      tb(2, 0.5, 0.3, 9, 0.8, p(r(title(i), ' sz="2800"'))) +
      tb(
        3,
        0.5,
        1.3,
        9,
        2.5,
        sentences(i, 6)
          .map((t) => p(r(t, ' sz="1000"')))
          .join(''),
      ) +
      tb(
        4,
        0.5,
        4.3,
        9,
        0.5,
        p(r(`Source: internal data, ${sentence(i + 2)}`, ' sz="700"')) +
          p(r('* Figures unaudited. ** Excludes one-off items.', ' sz="550"')),
      ) +
      tb(5, 8.4, 5.2, 1.4, 0.3, p(r('v1.2 draft', ' sz="600"'))),
  );

const vertical = (): Promise<Uint8Array> =>
  deck(2, (i) =>
    ['vert', 'vert270', 'eaVert', 'wordArtVert', 'mongolianVert', 'wordArtVertRtl']
      .map((v, k) =>
        tb(
          2 + k,
          0.4 + k * 1.55,
          0.6,
          1.2,
          4.2,
          p(r(k === 2 ? '縦書きのテキスト例' : `${v}: ${sentence(i + k)}`, ' sz="1400"')),
          `vert="${v}" wrap="square" rtlCol="0"`,
        ),
      )
      .join(''),
  );

const wrapNone = (): Promise<Uint8Array> =>
  deck(
    2,
    (i) =>
      tb(
        2,
        0.5,
        0.5,
        4,
        0.6,
        p(r(`${sentence(i)} ${sentence(i + 1)} ${sentence(i + 2)}`, ' sz="2000"')),
        'wrap="none" rtlCol="0"',
      ) +
      tb(
        3,
        6,
        1.6,
        2,
        0.5,
        p(r('Right edge label that runs well past the slide edge', ' sz="1800"')),
        'wrap="none" rtlCol="0"',
        '<a:spAutoFit/>',
      ) +
      tb(
        4,
        0.5,
        2.8,
        3,
        1.2,
        p(r('Centred no-wrap text spills both sides', ' sz="2400"'), '<a:pPr algn="ctr"/>'),
        'wrap="none" rtlCol="0" anchor="ctr"',
      ),
  );

const autofits = (): Promise<Uint8Array> =>
  deck(2, (i) => {
    const text = sentences(i, 7)
      .map((t) => p(r(t, ' sz="1800"')))
      .join('');
    return (
      tb(
        2,
        0.2,
        0.2,
        3,
        2.4,
        text,
        'wrap="square" rtlCol="0"',
        '<a:normAutofit fontScale="55000" lnSpcReduction="20000"/>',
      ) +
      tb(3, 3.4, 0.2, 3, 2.4, text, 'wrap="square" rtlCol="0"', '<a:normAutofit/>') +
      tb(4, 6.6, 0.2, 3, 2.4, text, 'wrap="square" rtlCol="0"', '<a:spAutoFit/>') +
      tb(5, 0.2, 2.9, 3, 2.4, text, 'wrap="square" rtlCol="0"', '<a:noAutofit/>') +
      tb(
        6,
        3.4,
        2.9,
        3,
        2.4,
        text,
        'wrap="square" rtlCol="0"',
        '<a:normAutofit fontScale="25000" lnSpcReduction="10000"/>',
      ) +
      tb(
        7,
        6.6,
        2.9,
        3,
        0.4,
        p(r(sentence(i), ' sz="1200"')),
        'wrap="square" rtlCol="0"',
        '<a:normAutofit fontScale="92500"/>',
      )
    );
  });

const SPACING = [
  '<a:lnSpc><a:spcPct val="150000"/></a:lnSpc><a:spcBef><a:spcPts val="1200"/></a:spcBef><a:spcAft><a:spcPts val="600"/></a:spcAft>',
  '<a:lnSpc><a:spcPct val="80000"/></a:lnSpc><a:spcBef><a:spcPct val="50000"/></a:spcBef>',
  '<a:lnSpc><a:spcPts val="2400"/></a:lnSpc><a:spcAft><a:spcPct val="100000"/></a:spcAft>',
  '<a:lnSpc><a:spcPts val="900"/></a:lnSpc>',
  '<a:lnSpc><a:spcPct val="250000"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="3600"/></a:spcAft>',
];

const spacing = (): Promise<Uint8Array> =>
  deck(2, (i) =>
    SPACING.map((pPr, k) =>
      tb(
        2 + k,
        0.2 + (k % 3) * 3.2,
        0.2 + Math.floor(k / 3) * 2.7,
        3,
        2.5,
        sentences(i + k, 3)
          .map((t) => p(r(t, ' sz="1200"'), `<a:pPr>${pPr}</a:pPr>`))
          .join(''),
      ),
    ).join(''),
  );

const tabsColumns = (): Promise<Uint8Array> =>
  deck(
    2,
    (i) =>
      tb(
        2,
        0.4,
        0.3,
        9.2,
        1.8,
        [
          'Item\tQty\tPrice\tTotal',
          'Licences\t120\t$45.00\t$5,400.00',
          'Support\t1\t$1,250.50\t$1,250.50',
          'Training\t3\t€300\t€900',
        ]
          .map((t, k) =>
            p(
              r(t, ` sz="1400"${k ? '' : ' b="1"'}`),
              '<a:pPr><a:tabLst><a:tab pos="3200400" algn="l"/><a:tab pos="5029200" algn="ctr"/><a:tab pos="6858000" algn="dec"/><a:tab pos="8229600" algn="r"/></a:tabLst></a:pPr>',
            ),
          )
          .join(''),
      ) +
      tb(
        3,
        0.4,
        2.3,
        9.2,
        3,
        sentences(i, 9)
          .map((t) => p(r(t, ' sz="1100"')))
          .join(''),
        `numCol="${2 + i}" spcCol="${i ? 182880 : 457200}" wrap="square" rtlCol="0"`,
      ),
  );

const bulletsRich = (): Promise<Uint8Array> =>
  deck(2, (i, _s, add) => {
    const blip = add(png(16, 16, { seed: 5, noise: 0, base: [230, 80, 20] }));
    const levels = Array.from({ length: 9 }, (_v, lvl) => {
      const bu = [
        '<a:buFont typeface="Wingdings" pitchFamily="2" charset="2"/><a:buChar char="§"/>',
        '<a:buClr><a:srgbClr val="C00000"/></a:buClr><a:buSzPct val="150000"/><a:buFont typeface="Arial"/><a:buChar char="–"/>',
        '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod" startAt="3"/>',
        `<a:buBlip><a:blip r:embed="${blip}"/></a:buBlip>`,
        '<a:buClrTx/><a:buSzTx/><a:buFontTx/><a:buChar char="»"/>',
        '<a:buFont typeface="Symbol" pitchFamily="18" charset="2"/><a:buChar char="\uF0B7"/>',
        '<a:buAutoNum type="alphaUcPeriod"/>',
        '<a:buSzPts val="800"/><a:buChar char="▪"/>',
        '<a:buNone/>',
      ][lvl]!;
      return p(
        r(`Level ${lvl + 1}: ${sentence(i + lvl).slice(0, 48)}`, ` sz="${1800 - lvl * 120}"`),
        `<a:pPr marL="${228600 + lvl * 342900}" indent="-228600" lvl="${lvl}">${bu}</a:pPr>`,
      );
    });
    return tb(2, 0.3, 0.2, 9.4, 5.2, levels.join(''));
  });

const insetsAnchors = (): Promise<Uint8Array> =>
  deck(1, (i) =>
    [
      'lIns="914400" tIns="0" rIns="0" bIns="0" anchor="b"',
      'lIns="0" tIns="457200" rIns="457200" bIns="0" anchor="ctr" anchorCtr="1"',
      'wrap="square" anchor="b" upright="1"',
      'wrap="square" rtlCol="1" anchor="t"',
      'wrap="square" lIns="-91440" tIns="-45720" anchor="ctr"',
      'wrap="square" rot="5400000" anchor="ctr"',
    ]
      .map((b, k) =>
        sp(
          2 + k,
          {
            x: emu(0.3 + (k % 3) * 3.2),
            y: emu(0.3 + Math.floor(k / 3) * 2.6),
            cx: emu(3),
            cy: emu(2.4),
          },
          {
            fill: solid('F2F2F2'),
            txBox: true,
            text: txBody(p(r(sentence(i + k), ' sz="1400"')), b),
          },
        ),
      )
      .join(''),
  );

const richRuns = (): Promise<Uint8Array> =>
  deck(1, () =>
    tb(
      2,
      0.4,
      0.4,
      9.2,
      4.6,
      p(
        r('H', ' sz="2400"') +
          r('2', ' sz="2400" baseline="-25000"') +
          r('O and E = mc', ' sz="2400"') +
          r('2', ' sz="2400" baseline="30000"'),
      ) +
        p(
          r('Struck price $99', ' sz="2000" strike="sngStrike"') +
            r(
              ' now $79',
              ' sz="2000" b="1"',
              '<a:highlight><a:srgbClr val="FFFF00"/></a:highlight>',
            ),
        ) +
        p(
          r('Wavy underline', ' sz="2000" u="wavy"') +
            r(' double', ' sz="2000" u="dbl"') +
            r(' kerned spaced', ' sz="2000" kern="1200" spc="300"'),
        ) +
        `<a:p><a:r><a:rPr lang="en-US" sz="1800"/><a:t>Line one</a:t></a:r><a:br><a:rPr lang="en-US" sz="1800"/></a:br><a:r><a:rPr lang="en-US" sz="1800"/><a:t>Line two after a soft break</a:t></a:r></a:p>` +
        `<a:p><a:r><a:rPr lang="en-US" sz="1600"/><a:t>Printed on </a:t></a:r><a:fld id="{5C3A1B2C-0000-4000-8000-000000000001}" type="datetime1"><a:rPr lang="en-US" sz="1600"/><a:t>12/9/2026</a:t></a:fld><a:r><a:rPr lang="en-US" sz="1600"/><a:t>, slide </a:t></a:r><a:fld id="{5C3A1B2C-0000-4000-8000-000000000002}" type="slidenum"><a:rPr lang="en-US" sz="1600"/><a:t>1</a:t></a:fld></a:p>` +
        p(r('Symbols & entities: < > " \' © ® ™ ½ ≠ ≥ → ✓', ' sz="1800"')) +
        p(
          r('ALL CAPS via cap', ' sz="1800" cap="all"') +
            r(' and small caps', ' sz="1800" cap="small"'),
        ),
    ),
  );

export const family: Family = {
  name: 'text-boxes-only',
  cases: [
    make(
      'huge-fonts',
      '96-160 pt text in boxes too small for it (noAutofit)',
      ['huge-font', 'overflow'],
      hugeFonts,
    ),
    make(
      'tiny-fonts',
      'Body 10 pt, footnotes 7 pt and 5.5 pt, a 6 pt version tag',
      ['small-text'],
      tinyFonts,
    ),
    make(
      'vertical-text',
      'vert, vert270, eaVert (Japanese), wordArtVert, mongolianVert, wordArtVertRtl',
      ['vertical-text', 'cjk'],
      vertical,
    ),
    make(
      'wrap-none',
      'wrap="none" lines running past the slide edge, centred no-wrap, spAutoFit no-wrap',
      ['wrap-none', 'off-slide'],
      wrapNone,
    ),
    make(
      'autofit-variants',
      'normAutofit with fontScale 55%/25%/92.5% and lnSpcReduction, bare normAutofit, spAutoFit, noAutofit',
      ['autofit', 'overflow'],
      autofits,
    ),
    make(
      'spacing-variants',
      'Line spacing 80/150/250% and exact 9/24 pt; spacing before/after in percent and points',
      ['spacing'],
      spacing,
    ),
    make(
      'tabs-columns',
      'Tab stops (left, centre, decimal, right) with currency rows; numCol 2 and 3 with column gaps',
      ['tabs', 'columns', 'numbers'],
      tabsColumns,
    ),
    make(
      'bullets-rich',
      'Nine bullet levels: Wingdings, coloured/scaled, autonumber startAt, picture bullet (buBlip), Symbol font, none',
      ['bullets', 'picture-bullet'],
      bulletsRich,
    ),
    make(
      'insets-anchors',
      'Huge and negative insets, bottom/centre anchors, anchorCtr, rtlCol, upright, rotated bodyPr',
      ['insets', 'anchors'],
      insetsAnchors,
    ),
    make(
      'rich-runs',
      'Sub/superscript, strike, highlight, underline styles, kerning, soft breaks, date/slide-number fields, entities, caps',
      ['runs', 'fields', 'entities'],
      richRuns,
    ),
  ],
};
