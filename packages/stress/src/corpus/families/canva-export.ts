// Decks shaped like Canva PPTX exports: one box per line (or word), absolutely positioned tiles,
// background pictures, picture fills, odd font names, no placeholders.
import { caseMaker, H169, sentence, title, W169 } from '../support/content.js';
import { png } from '../support/images.js';
import { blank, emu, rng, type Pkg } from '../support/pkg.js';
import { grp, p, pic, r, solid, sp, txBody } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('canva-export');

const FONTS = [
  'Canva Sans',
  'Montserrat ExtraBold',
  'Open Sans Bold',
  'Poppins Medium',
  'League Spartan',
];

/** One text box per line, with Canva's zero insets and wrap none. */
function lineBoxes(
  pkg: Pkg,
  slide: string,
  startId: number,
  lines: string[],
  o: { x: number; y: number; w: number; pt: number; font: string; pitch?: number; colour?: string },
): number {
  let id = startId;
  const lineH = emu((o.pt * (o.pitch ?? 1.4)) / 72);
  const shapes = lines.map((line, i) =>
    sp(
      id++,
      { x: o.x, y: o.y + i * lineH, cx: o.w, cy: lineH },
      {
        name: `TextBox ${id}`,
        txBox: true,
        text: txBody(
          p(
            r(
              line,
              ` sz="${o.pt * 100}"`,
              `${solid(o.colour ?? '1F1F1F')}<a:latin typeface="${o.font}"/><a:ea typeface="${o.font}"/><a:cs typeface="${o.font}"/>`,
            ),
          ),
          'wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="t"',
          '<a:spAutoFit/>',
        ),
      },
    ),
  );
  pkg.appendShapes(slide, shapes.join(''));
  return id;
}

async function perLine(
  seed: number,
  slides: number,
  font: string,
  pt: number,
): Promise<Uint8Array> {
  const pkg = await blank(slides);
  const rand = rng(seed);
  pkg.slides().forEach((s, i) => {
    let id = 2;
    id = lineBoxes(pkg, s, id, [title(i + seed).toUpperCase()], {
      x: emu(0.6),
      y: emu(0.4),
      w: emu(8),
      pt: pt + 14,
      font,
      pitch: 1.2,
      colour: '0B3D91',
    });
    const words = sentence(i + seed).split(' ');
    const lines: string[] = [];
    for (let k = 0; k < words.length; k += 4 + Math.floor(rand() * 3))
      lines.push(words.slice(k, k + 5).join(' '));
    lineBoxes(pkg, s, id, lines, { x: emu(0.6), y: emu(1.5), w: emu(6.5), pt, font });
  });
  return pkg.bytes();
}

async function wordBoxes(seed: number): Promise<Uint8Array> {
  const pkg = await blank(2);
  pkg.slides().forEach((s, i) => {
    let id = 2;
    let x = emu(0.6);
    let y = emu(1.2);
    const shapes: string[] = [];
    for (const word of `${sentence(seed + i)} ${sentence(seed + i + 3)}`.split(' ')) {
      const w = emu(0.11 * word.length + 0.1);
      if (x + w > emu(9.2)) {
        x = emu(0.6);
        y += emu(0.38);
      }
      shapes.push(
        sp(
          id++,
          { x, y, cx: w, cy: emu(0.34) },
          {
            txBox: true,
            text: txBody(
              p(r(word, ' sz="1600"', '<a:latin typeface="Canva Sans"/>')),
              'wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"',
            ),
          },
        ),
      );
      x += w + emu(0.06);
    }
    pkg.appendShapes(s, shapes.join(''));
  });
  return pkg.bytes();
}

async function tiles(
  seed: number,
  cols: number,
  rows: number,
  tight: boolean,
): Promise<Uint8Array> {
  const pkg = await blank(3);
  const rand = rng(seed);
  pkg.slides().forEach((s, si) => {
    let id = 2;
    const shapes: string[] = [];
    shapes.push(
      sp(
        id++,
        { x: emu(0.5), y: emu(0.3), cx: emu(9), cy: emu(0.7) },
        {
          txBox: true,
          text: txBody(
            p(
              r(title(si + seed), ' sz="2800" b="1"', '<a:latin typeface="Montserrat ExtraBold"/>'),
            ),
            'wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"',
          ),
        },
      ),
    );
    const gap = emu(tight ? 0.08 : 0.25);
    const tw = Math.floor((emu(9) - gap * (cols - 1)) / cols);
    const th = Math.floor((emu(4.2) - gap * (rows - 1)) / rows);
    for (let rr = 0; rr < rows; rr++)
      for (let c = 0; c < cols; c++) {
        const x = emu(0.5) + c * (tw + gap);
        const y = emu(1.1) + rr * (th + gap);
        const colour = ['F4F6FB', 'E8F1EC', 'FFF4E5', 'FDEDEE'][(rr * cols + c) % 4]!;
        const n = Math.floor(rand() * 900 + 100);
        const kids = [
          sp(
            id++,
            { x, y, cx: tw, cy: th },
            { geom: 'roundRect', fill: solid(colour), name: 'Card' },
          ),
          sp(
            id++,
            { x: x + emu(0.12), y: y + emu(0.1), cx: tw - emu(0.24), cy: emu(0.35) },
            {
              txBox: true,
              text: txBody(
                p(r(`${n}+ users`, ' sz="1800" b="1"', '<a:latin typeface="Poppins Medium"/>')),
                'wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"',
              ),
            },
          ),
          sp(
            id++,
            { x: x + emu(0.12), y: y + emu(0.5), cx: tw - emu(0.24), cy: th - emu(0.6) },
            {
              txBox: true,
              text: txBody(
                p(
                  r(
                    sentence(rr * cols + c + seed),
                    ` sz="${tight ? 1100 : 1200}"`,
                    '<a:latin typeface="Canva Sans"/>',
                  ),
                ),
                'wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"',
              ),
            },
          ),
        ];
        shapes.push(
          si === 1
            ? grp(id++, { x, y, cx: tw, cy: th }, kids.join(''), { name: 'Tile group' })
            : kids.join(''),
        );
      }
    pkg.appendShapes(s, shapes.join(''));
  });
  return pkg.bytes();
}

async function backgroundPictures(seed: number, asBg: boolean): Promise<Uint8Array> {
  const pkg = await blank(3);
  pkg.slides().forEach((s, i) => {
    const img = png(320, 180, { seed: seed + i, noise: 30, base: [20 + i * 40, 60, 110] });
    const rid = pkg.addImage(s, img);
    if (asBg) {
      pkg.replace(
        s,
        '<p:spTree>',
        `<p:bg><p:bgPr><a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${rid}"/><a:srcRect/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg><p:spTree>`,
      );
    } else {
      pkg.appendShapes(
        s,
        pic(2, { x: 0, y: 0, cx: W169, cy: H169 }, rid, { name: 'Background image' }),
      );
    }
    pkg.appendShapes(
      s,
      sp(
        3,
        { x: emu(0.8), y: emu(1.8), cx: emu(8.4), cy: emu(1) },
        {
          txBox: true,
          text: txBody(
            p(
              r(
                title(i + seed),
                ' sz="4000" b="1"',
                `${solid('FFFFFF')}<a:latin typeface="Montserrat ExtraBold"/>`,
              ),
              '<a:pPr algn="ctr"/>',
            ),
            'wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"',
          ),
        },
      ) +
        sp(
          4,
          { x: emu(0.8), y: emu(3), cx: emu(8.4), cy: emu(0.5) },
          {
            txBox: true,
            text: txBody(
              p(
                r(
                  sentence(i + seed),
                  ' sz="1400"',
                  `${solid('FFFFFF')}<a:alpha val="90000"/><a:latin typeface="Canva Sans"/>`,
                ),
                '<a:pPr algn="ctr"/>',
              ),
              'wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"',
            ),
          },
        ),
    );
  });
  return pkg.bytes();
}

async function pictureFills(seed: number): Promise<Uint8Array> {
  const pkg = await blank(2);
  pkg.slides().forEach((s, i) => {
    let id = 2;
    const shapes: string[] = [];
    for (let k = 0; k < 4; k++) {
      const rid = pkg.addImage(s, png(160, 120, { seed: seed * 10 + i * 4 + k, noise: 50 }));
      const geom = ['ellipse', 'roundRect', 'hexagon', 'rect'][k]!;
      shapes.push(
        sp(
          id++,
          { x: emu(0.5 + k * 2.3), y: emu(1.3), cx: emu(2), cy: emu(2) },
          {
            geom,
            name: `Photo frame ${k}`,
            fill: `<a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${rid}"/><a:srcRect l="10000" r="10000"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>`,
          },
        ),
        sp(
          id++,
          { x: emu(0.5 + k * 2.3), y: emu(3.45), cx: emu(2), cy: emu(0.4) },
          {
            txBox: true,
            text: txBody(
              p(
                r(
                  ['Asha', 'Ben', 'Chen', 'Dara'][k]!,
                  ' sz="1400" b="1"',
                  '<a:latin typeface="Open Sans Bold"/>',
                ),
                '<a:pPr algn="ctr"/>',
              ),
              'wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"',
            ),
          },
        ),
      );
    }
    pkg.appendShapes(s, shapes.join(''));
  });
  return pkg.bytes();
}

async function spacingCaps(seed: number): Promise<Uint8Array> {
  const pkg = await blank(2);
  pkg.slides().forEach((s, i) => {
    pkg.appendShapes(
      s,
      sp(
        2,
        { x: emu(0.6), y: emu(0.5), cx: emu(8.8), cy: emu(0.9) },
        {
          txBox: true,
          text: txBody(
            p(
              r(
                title(i + seed),
                ' sz="3600" cap="all" spc="600"',
                '<a:latin typeface="League Spartan"/>',
              ),
            ),
            'wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"',
          ),
        },
      ) +
        sp(
          3,
          { x: emu(0.6), y: emu(1.6), cx: emu(5), cy: emu(2.5) },
          {
            txBox: true,
            text: txBody(
              [0, 1, 2]
                .map((k) =>
                  p(
                    r(
                      sentence(seed + k),
                      ' sz="1300" spc="-50"',
                      '<a:latin typeface="Canva Sans"/>',
                    ),
                    '<a:pPr><a:lnSpc><a:spcPct val="140000"/></a:lnSpc></a:pPr>',
                  ),
                )
                .join(''),
              'wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"',
            ),
          },
        ) +
        sp(
          4,
          { x: emu(6), y: emu(1.6), cx: emu(3.4), cy: emu(2.5) },
          { geom: 'rect', fill: `${solid('0B3D91')}`, spPrExtra: '' },
        ),
    );
  });
  return pkg.bytes();
}

export const family: Family = {
  name: 'canva-export',
  cases: [
    make(
      'per-line-canva-sans',
      'One text box per line, Canva Sans 16 pt, wrap none, zero insets, 4 slides',
      ['canva', 'per-line', 'odd-font'],
      () => perLine(1, 4, 'Canva Sans', 16),
    ),
    make(
      'per-line-montserrat',
      'One text box per line, "Montserrat ExtraBold" 20 pt, 3 slides',
      ['canva', 'per-line', 'odd-font'],
      () => perLine(2, 3, 'Montserrat ExtraBold', 20),
    ),
    make(
      'per-line-small',
      'One text box per line at 10 pt, tight pitch, 3 slides',
      ['canva', 'per-line', 'small-text'],
      () => perLine(3, 3, 'Open Sans Bold', 10),
    ),
    make(
      'word-boxes',
      'Every word in its own text box (per-word export)',
      ['canva', 'per-word'],
      () => wordBoxes(4),
    ),
    make(
      'tiles-3x2',
      'Card tiles 3 x 2: rounded rect + heading box + body box, one slide grouped',
      ['canva', 'tiles', 'groups'],
      () => tiles(5, 3, 2, false),
    ),
    make(
      'tiles-4x2-tight',
      'Tight 4 x 2 tiles with small gaps, small body text',
      ['canva', 'tiles', 'tight'],
      () => tiles(6, 4, 2, true),
    ),
    make(
      'bg-picture-shape',
      'Full-bleed picture shape behind white text',
      ['canva', 'background-picture'],
      () => backgroundPictures(7, false),
    ),
    make(
      'bg-picture-fill',
      'Slide background as a picture fill (p:bg blipFill) with white text',
      ['canva', 'background-picture'],
      () => backgroundPictures(8, true),
    ),
    make(
      'picture-fills',
      'Photos as blipFill inside ellipse/roundRect/hexagon shapes with srcRect crops',
      ['canva', 'picture-fill'],
      () => pictureFills(9),
    ),
    make(
      'caps-spacing',
      'cap="all", letter spacing, 140% line pitch, ' + FONTS.slice(-1)[0],
      ['canva', 'odd-font', 'spacing'],
      () => spacingCaps(10),
    ),
  ],
};
