// Nested and scaled groups, rotation and flips, skewed-looking geometry, glued connectors,
// text in rotated shapes.
import { caseMaker, sentence, title } from '../support/content.js';
import { blank, emu, type Pkg } from '../support/pkg.js';
import { cxn, grp, p, r, solid, sp, txBody, type Box } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('groups-transforms');

const label = (t: string, pt = 1400, algn = 'ctr'): string =>
  txBody(
    p(r(t, ` sz="${pt}"`, solid('FFFFFF')), `<a:pPr algn="${algn}"/>`),
    'wrap="square" rtlCol="0" anchor="ctr"',
  );

const heading = (id: number, i: number): string =>
  sp(
    id,
    { x: emu(0.5), y: emu(0.25), cx: emu(9), cy: emu(0.7) },
    {
      name: 'Heading',
      txBox: true,
      text: txBody(p(r(title(i), ' sz="2800" b="1"'))),
    },
  );

async function deck(
  n: number,
  body: (pkg: Pkg, slide: string, i: number) => string,
): Promise<Uint8Array> {
  const pkg = await blank(n);
  pkg.slides().forEach((s, i) => pkg.appendShapes(s, heading(2, i) + body(pkg, s, i)));
  return pkg.bytes();
}

/** Three levels of groups; the inner ones scale their children (chExt != ext). */
function nested(scale: number): string {
  let id = 10;
  const leaf = (x: number, y: number, t: string): string =>
    sp(
      id++,
      { x, y, cx: 1000000, cy: 500000 },
      { geom: 'roundRect', fill: solid('2F5597'), text: label(t, 1200) },
    );
  const inner = (ox: number, oy: number, k: number): string => {
    const ch: Box = { x: 0, y: 0, cx: 2200000, cy: 1100000 };
    const b: Box = { x: ox, y: oy, cx: Math.round(ch.cx * scale), cy: Math.round(ch.cy * scale) };
    return grp(
      id++,
      b,
      leaf(0, 0, `A${k}`) +
        leaf(1200000, 0, `B${k}`) +
        leaf(0, 600000, `C${k}`) +
        leaf(1200000, 600000, `${k * 12}%`),
      { ch, name: `Inner ${k}` },
    );
  };
  const mid = (ox: number, oy: number, k: number): string => {
    const kids = inner(ox, oy, k) + inner(ox, oy + Math.round(1200000 * scale), k + 1);
    const b: Box = {
      x: ox,
      y: oy,
      cx: Math.round(2200000 * scale),
      cy: Math.round(2300000 * scale),
    };
    return grp(id++, b, kids, { name: `Middle ${k}` });
  };
  const all = mid(emu(0.6), emu(1.2), 1) + mid(emu(0.6) + Math.round(2500000 * scale), emu(1.2), 3);
  return grp(
    id++,
    { x: emu(0.6), y: emu(1.2), cx: Math.round(4700000 * scale), cy: Math.round(2300000 * scale) },
    all,
    { name: 'Outer' },
  );
}

function rotated(i: number): string {
  let id = 10;
  const shapes: string[] = [];
  const angles = [0, 30, 90, 180, 270, 315, 45];
  angles.forEach((deg, k) => {
    shapes.push(
      sp(
        id++,
        { x: emu(0.4 + k * 1.33), y: emu(1.8), cx: emu(1.2), cy: emu(0.8) },
        {
          rot: deg * 60000,
          flipH: k % 3 === 1,
          flipV: k % 4 === 2,
          fill: solid(['C00000', '2F5597', '548235', 'BF8F00', '7030A0', '00B0F0', '404040'][k]!),
          text: label(
            `${deg}° ${sentence(i + k)
              .split(' ')
              .slice(0, 2)
              .join(' ')}`,
            1100,
          ),
        },
      ),
    );
  });
  // Text rotated with the shape vs. vertical text in an upright box.
  shapes.push(
    sp(
      id++,
      { x: emu(1), y: emu(3.4), cx: emu(3.5), cy: emu(0.9) },
      { rot: 5400000, fill: solid('E7E6E6'), text: txBody(p(r('Sideways label', ' sz="1800"'))) },
    ),
    sp(
      id++,
      { x: emu(5.5), y: emu(3.2), cx: emu(3.5), cy: emu(1.4) },
      {
        rot: -1800000 + 21600000,
        fill: solid('DEEBF7'),
        text: txBody(p(r(sentence(i), ' sz="1200"')), 'wrap="square" rot="-1800000" anchor="ctr"'),
      },
    ),
  );
  return shapes.join('');
}

function skewed(i: number): string {
  let id = 10;
  const geoms: Array<[string, string]> = [
    ['parallelogram', '<a:gd name="adj" fmla="val 60000"/>'],
    ['trapezoid', '<a:gd name="adj" fmla="val 40000"/>'],
    ['chevron', '<a:gd name="adj" fmla="val 30000"/>'],
    ['homePlate', '<a:gd name="adj" fmla="val 50000"/>'],
  ];
  const shapes = geoms.map(
    ([g, av], k) =>
      `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="${g}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(0.5 + k * 2.3)}" y="${emu(1.4)}"/><a:ext cx="${emu(2.1)}" cy="${emu(1.2)}"/></a:xfrm><a:prstGeom prst="${g}"><a:avLst>${av}</a:avLst></a:prstGeom>${solid('2E75B6')}</p:spPr>${label(`Step ${k + 1}`)}</p:sp>`,
  );
  // 3D-rotated card: looks skewed on screen though its xfrm is a plain rectangle.
  shapes.push(
    `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="Perspective card"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(1)}" y="${emu(3)}"/><a:ext cx="${emu(3.5)}" cy="${emu(1.6)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${solid('ED7D31')}` +
      '<a:scene3d><a:camera prst="perspectiveContrastingRightFacing"><a:rot lat="1200000" lon="19800000" rev="0"/></a:camera><a:lightRig rig="threePt" dir="t"/></a:scene3d><a:sp3d/></p:spPr>' +
      `${label(sentence(i + 2), 1200)}</p:sp>`,
    // Custom geometry (freeform) parallelogram.
    `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="Freeform"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(5.2)}" y="${emu(3)}"/><a:ext cx="${emu(3.6)}" cy="${emu(1.5)}"/></a:xfrm>` +
      '<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="3600" h="1500"><a:moveTo><a:pt x="800" y="0"/></a:moveTo><a:lnTo><a:pt x="3600" y="0"/></a:lnTo><a:lnTo><a:pt x="2800" y="1500"/></a:lnTo><a:lnTo><a:pt x="0" y="1500"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>' +
      `${solid('70AD47')}</p:spPr>${label('Freeform text', 1600)}</p:sp>`,
  );
  return shapes.join('');
}

function connectors(): string {
  const boxes: Array<[number, number, number]> = [
    [10, 0.6, 1.4],
    [11, 4.0, 1.4],
    [12, 7.4, 1.4],
    [13, 2.3, 3.4],
    [14, 5.7, 3.4],
  ];
  const shapes = boxes.map(([id, x, y]) =>
    sp(
      id,
      { x: emu(x), y: emu(y), cx: emu(1.9), cy: emu(0.9) },
      { geom: 'roundRect', fill: solid('305496'), text: label(`Node ${id - 9}`) },
    ),
  );
  let id = 20;
  const ln = (a: number, b: number, geom: string, flipV = false): string => {
    const [, ax, ay] = boxes.find((bb) => bb[0] === a)!;
    const [, bx, by] = boxes.find((bb) => bb[0] === b)!;
    const x1 = emu(ax + 1.9);
    const y1 = emu(ay + 0.45);
    const x2 = emu(bx);
    const y2 = emu(by + 0.45);
    return cxn(
      id++,
      {
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        cx: Math.abs(x2 - x1) || 1,
        cy: Math.abs(y2 - y1),
      },
      { geom, from: a, to: b, flipV: flipV || y2 < y1 },
    );
  };
  shapes.push(
    ln(10, 11, 'straightConnector1'),
    ln(11, 12, 'straightConnector1'),
    ln(10, 13, 'bentConnector3'),
    ln(13, 14, 'curvedConnector3'),
    ln(14, 12, 'bentConnector3', true),
  );
  return shapes.join('');
}

function rotatedGroup(i: number): string {
  let id = 10;
  const kids =
    sp(
      id++,
      { x: 0, y: 0, cx: 1800000, cy: 900000 },
      { fill: solid('C55A11'), rot: 900000, text: label('Child A') },
    ) +
    sp(
      id++,
      { x: 2000000, y: 0, cx: 1800000, cy: 900000 },
      { fill: solid('2F5597'), flipH: true, text: label('Child B') },
    ) +
    sp(
      id++,
      { x: 0, y: 1100000, cx: 3800000, cy: 900000 },
      { fill: solid('548235'), text: label(sentence(i), 1100) },
    );
  return (
    grp(id++, { x: emu(1), y: emu(1.3), cx: 3800000, cy: 2000000 }, kids, {
      rot: 1200000,
      ch: { x: 0, y: 0, cx: 3800000, cy: 2000000 },
      name: 'Rotated group',
    }) +
    grp(
      id,
      { x: emu(5.4), y: emu(1.3), cx: 3800000, cy: 2000000 },
      kids.replace(/id="1([0-2])"/g, 'id="3$1"'),
      {
        flipH: true,
        flipV: true,
        ch: { x: 0, y: 0, cx: 3800000, cy: 2000000 },
        name: 'Flipped group',
      },
    )
  );
}

/** Children use a child coordinate space with a negative offset; part of the group is off-slide. */
function offsetChildren(): string {
  let id = 10;
  const ch: Box = { x: -5000000, y: -2000000, cx: 6000000, cy: 3000000 };
  const kids =
    sp(
      id++,
      { x: -5000000, y: -2000000, cx: 2500000, cy: 1200000 },
      { fill: solid('7030A0'), text: label('Top-left child') },
    ) +
    sp(
      id++,
      { x: -1500000, y: -500000, cx: 2500000, cy: 1200000 },
      { fill: solid('00B0F0'), text: label('Bottom-right child') },
    );
  return (
    grp(id++, { x: emu(1), y: emu(1.4), cx: emu(5), cy: emu(2.5) }, kids, {
      ch,
      name: 'Offset group',
    }) +
    grp(
      id,
      { x: emu(8.2), y: emu(3.8), cx: emu(3), cy: emu(1.5) },
      kids.replace(/id="1([01])"/g, 'id="4$1"'),
      { ch, name: 'Partly off-slide group' },
    )
  );
}

function orgChart(): string {
  let id = 10;
  const node = (x: number, y: number, name: string, role: string): [number, string] => {
    const box = id++;
    const g = grp(
      id++,
      { x: emu(x), y: emu(y), cx: emu(1.8), cy: emu(0.8) },
      sp(
        box,
        { x: emu(x), y: emu(y), cx: emu(1.8), cy: emu(0.8) },
        { geom: 'roundRect', fill: solid('1F4E79') },
      ) +
        sp(
          id++,
          { x: emu(x), y: emu(y + 0.05), cx: emu(1.8), cy: emu(0.35) },
          { txBox: true, text: label(name, 1200) },
        ) +
        sp(
          id++,
          { x: emu(x), y: emu(y + 0.4), cx: emu(1.8), cy: emu(0.35) },
          { txBox: true, text: label(role, 900) },
        ),
      { name: `Org ${name}` },
    );
    return [box, g];
  };
  const [ceo, g1] = node(4.1, 1.1, 'Priya Sharma', 'CEO');
  const kids = [
    node(0.8, 2.8, 'John Okafor', 'CTO'),
    node(3.0, 2.8, 'Mei Lin', 'CFO'),
    node(5.2, 2.8, 'Ana Souza', 'COO'),
    node(7.4, 2.8, 'Omar Haddad', 'CMO'),
  ];
  const lines = kids.map(([kid], k) =>
    cxn(
      id++,
      {
        x: emu(Math.min(5.0, 1.7 + k * 2.2)),
        y: emu(1.9),
        cx: emu(Math.abs(5.0 - (1.7 + k * 2.2))) || 1,
        cy: emu(0.9),
      },
      { geom: 'bentConnector3', from: ceo, to: kid, flipH: 1.7 + k * 2.2 < 5.0 },
    ),
  );
  return g1 + kids.map(([, g]) => g).join('') + lines.join('');
}

export const family: Family = {
  name: 'groups-transforms',
  cases: [
    make(
      'nested-scaled',
      'Three-level nested groups, inner groups scale children to 80%',
      ['groups', 'nested', 'child-offsets'],
      () => deck(2, () => nested(0.8)),
    ),
    make(
      'nested-identity',
      'Three-level nested groups with identity child transforms',
      ['groups', 'nested'],
      () => deck(1, () => nested(1)),
    ),
    make(
      'rotated-flipped',
      'Shapes rotated 0..315 degrees, flipH/flipV, text in rotated shapes, rotated bodyPr',
      ['rotation', 'flip', 'text-in-rotated'],
      () => deck(2, (_pk, _s, i) => rotated(i)),
    ),
    make(
      'skewed',
      'Parallelogram/trapezoid/chevron with adjust values, 3D perspective card, custGeom freeform',
      ['geometry', 'skew', '3d'],
      () => deck(2, (_pk, _s, i) => skewed(i)),
    ),
    make(
      'connectors',
      'Straight, bent and curved connectors glued (stCxn/endCxn) between five nodes',
      ['connectors'],
      () => deck(1, () => connectors()),
    ),
    make(
      'rotated-group',
      'Rotated group with rotated/flipped children, and a flipH+flipV group',
      ['groups', 'rotation', 'flip'],
      () => deck(2, (_pk, _s, i) => rotatedGroup(i)),
    ),
    make(
      'offset-children',
      'Group with negative child offset; a second copy partly off-slide',
      ['groups', 'child-offsets', 'off-slide'],
      () => deck(1, () => offsetChildren()),
    ),
    make(
      'org-chart',
      'Org chart of grouped cards joined by bent connectors, names and roles',
      ['groups', 'connectors', 'names'],
      () => deck(1, () => orgChart()),
    ),
  ],
};
