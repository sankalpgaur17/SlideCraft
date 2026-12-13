// Replaces a pptxgenjs deck's single bare master with hand-written masters, layouts and themes.
import { CT, esc, NSDECL, type Pkg, REL, XML_DECL } from './pkg.js';

export interface ThemeSpec {
  name: string;
  major: string;
  minor: string;
  /** dk1, lt1, dk2, lt2, accent1..6, hlink, folHlink (hex). */
  colours?: string[];
}

export interface PhSpec {
  type?: string;
  idx?: number;
  /** EMU box; omitted = inherit from the master. */
  box?: { x: number; y: number; cx: number; cy: number };
  /** Raw lstStyle children (e.g. lvl1pPr overrides). */
  lstStyle?: string;
  prompt?: string;
  bodyPr?: string;
}

export interface LayoutSpec {
  name: string;
  type?: string;
  placeholders: PhSpec[];
  showMasterSp?: boolean;
  /** Extra raw shapes (decor). */
  extra?: string;
}

export interface MasterSpec {
  theme: ThemeSpec;
  layouts: LayoutSpec[];
  titleSz?: number;
  bodySz?: number[];
  /** Raw p:bg markup. */
  bg?: string;
  /** Extra raw shapes on the master (logo bar, decor). */
  extra?: string;
  /** Override the title/body latin font refs (default +mj-lt / +mn-lt). */
  titleFont?: string;
  bodyFont?: string;
  slideW: number;
  slideH: number;
}

const DEFAULT_COLOURS = [
  '000000',
  'FFFFFF',
  '44546A',
  'E7E6E6',
  '4472C4',
  'ED7D31',
  'A5A5A5',
  'FFC000',
  '5B9BD5',
  '70AD47',
  '0563C1',
  '954F72',
];
const CLR_NAMES = [
  'dk1',
  'lt1',
  'dk2',
  'lt2',
  'accent1',
  'accent2',
  'accent3',
  'accent4',
  'accent5',
  'accent6',
  'hlink',
  'folHlink',
];

export function themeXml(t: ThemeSpec, base: string): string {
  const cols = t.colours ?? DEFAULT_COLOURS;
  const scheme = `<a:clrScheme name="${esc(t.name)}">${CLR_NAMES.map((n, k) => `<a:${n}><a:srgbClr val="${cols[k]}"/></a:${n}>`).join('')}</a:clrScheme>`;
  return base
    .replace(/<a:theme ([^>]*?)name="[^"]*"/, `<a:theme $1name="${esc(t.name)}"`)
    .replace(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/, scheme)
    .replace(/(<a:majorFont><a:latin typeface=")[^"]*"/, `$1${esc(t.major)}"`)
    .replace(/(<a:minorFont><a:latin typeface=")[^"]*"/, `$1${esc(t.minor)}"`);
}

const GROUP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

function ph(id: number, s: PhSpec, defaultText: string): string {
  const attrs =
    (s.type ? ` type="${s.type}"` : '') + (s.idx !== undefined ? ` idx="${s.idx}"` : '');
  const xfrm = s.box
    ? `<a:xfrm><a:off x="${s.box.x}" y="${s.box.y}"/><a:ext cx="${s.box.cx}" cy="${s.box.cy}"/></a:xfrm>`
    : '';
  const field =
    s.type === 'sldNum'
      ? `<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="en-US"/><a:t>‹#›</a:t></a:fld>`
      : s.type === 'dt'
        ? `<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2C}" type="datetimeFigureOut"><a:rPr lang="en-US"/><a:t>1/1/2026</a:t></a:fld>`
        : `<a:r><a:rPr lang="en-US"/><a:t>${esc(s.prompt ?? defaultText)}</a:t></a:r>`;
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(`${s.type ?? 'obj'} Placeholder ${id}`)}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph${attrs}/></p:nvPr></p:nvSpPr>` +
    `<p:spPr>${xfrm}${s.box ? '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' : ''}</p:spPr>` +
    `<p:txBody><a:bodyPr${s.bodyPr ? ` ${s.bodyPr}` : ''}/><a:lstStyle>${s.lstStyle ?? ''}</a:lstStyle><a:p>${field}</a:p></p:txBody></p:sp>`
  );
}

const lvl = (n: number, sz: number, font: string, bullet: boolean, marL: number): string =>
  `<a:lvl${n}pPr marL="${marL}" indent="${bullet ? -228600 : 0}" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">` +
  `<a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPts val="${n === 1 ? 1000 : 500}"/></a:spcBef>` +
  (bullet ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:buNone/>') +
  `<a:defRPr sz="${sz}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="${font}"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${n}pPr>`;

function masterXml(m: MasterSpec, layoutIds: Array<[number, string]>): string {
  const W = m.slideW;
  const H = m.slideH;
  const mx = Math.round(W * 0.06);
  const body = m.bodySz ?? [2800, 2400, 2000, 1800, 1800];
  const placeholders =
    ph(
      2,
      {
        type: 'title',
        box: { x: mx, y: Math.round(H * 0.05), cx: W - 2 * mx, cy: Math.round(H * 0.18) },
      },
      'Click to edit Master title style',
    ) +
    ph(
      3,
      {
        type: 'body',
        idx: 1,
        box: { x: mx, y: Math.round(H * 0.26), cx: W - 2 * mx, cy: Math.round(H * 0.6) },
      },
      'Click to edit Master text styles',
    ) +
    ph(
      4,
      {
        type: 'dt',
        idx: 10,
        box: { x: mx, y: Math.round(H * 0.92), cx: Math.round(W * 0.22), cy: Math.round(H * 0.05) },
      },
      '',
    ) +
    ph(
      5,
      {
        type: 'ftr',
        idx: 11,
        box: {
          x: Math.round(W * 0.33),
          y: Math.round(H * 0.92),
          cx: Math.round(W * 0.34),
          cy: Math.round(H * 0.05),
        },
      },
      '',
    ) +
    ph(
      6,
      {
        type: 'sldNum',
        idx: 12,
        box: {
          x: Math.round(W * 0.72),
          y: Math.round(H * 0.92),
          cx: Math.round(W * 0.22),
          cy: Math.round(H * 0.05),
        },
      },
      '',
    );
  return (
    `${XML_DECL}<p:sldMaster ${NSDECL}><p:cSld>${m.bg ?? '<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>'}<p:spTree>${GROUP}${placeholders}${m.extra ?? ''}</p:spTree></p:cSld>` +
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
    `<p:sldLayoutIdLst>${layoutIds.map(([id, rid]) => `<p:sldLayoutId id="${id}" r:id="${rid}"/>`).join('')}</p:sldLayoutIdLst>` +
    '<p:txStyles><p:titleStyle><a:lvl1pPr algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/>' +
    `<a:defRPr sz="${m.titleSz ?? 4000}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="${m.titleFont ?? '+mj-lt'}"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle>` +
    `<p:bodyStyle>${body.map((sz, k) => lvl(k + 1, sz, m.bodyFont ?? '+mn-lt', true, 228600 + k * 457200)).join('')}</p:bodyStyle>` +
    `<p:otherStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr>${lvl(1, 1800, '+mn-lt', false, 0)}</p:otherStyle></p:txStyles></p:sldMaster>`
  );
}

function layoutXml(l: LayoutSpec): string {
  let id = 2;
  const phs = l.placeholders
    .map((s) => ph(id++, s, s.type === 'title' ? 'Click to edit title' : 'Click to edit text'))
    .join('');
  return (
    `${XML_DECL}<p:sldLayout ${NSDECL}${l.type ? ` type="${l.type}"` : ''} preserve="1"${l.showMasterSp === false ? ' showMasterSp="0"' : ''}><p:cSld name="${esc(l.name)}"><p:spTree>${GROUP}${phs}${l.extra ?? ''}</p:spTree></p:cSld>` +
    '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'
  );
}

const relItem = (id: string, type: string, target: string): string =>
  `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;
const rels = (items: string[]): string =>
  `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`;

/**
 * Removes the deck's masters/layouts and installs the given ones. `assign(i)` returns the
 * [master, layout] (0-based) for slide i. Returns the layout part names per master.
 */
export function installMasters(
  pkg: Pkg,
  masters: MasterSpec[],
  assign: (slide: number) => [number, number],
): string[][] {
  const baseTheme = pkg.text('ppt/theme/theme1.xml');
  for (const name of [...pkg.files.keys()])
    if (/^ppt\/(slideMasters|slideLayouts)\//.test(name)) pkg.remove(name);
  pkg.set(
    '[Content_Types].xml',
    pkg
      .text('[Content_Types].xml')
      .replace(/<Override PartName="\/ppt\/(slideMasters|slideLayouts)\/[^"]*"[^>]*\/>/g, ''),
  );
  let layoutNo = 0;
  let nextLayoutId = 2147483649;
  const masterIds: string[] = [];
  const layoutNames: string[][] = [];
  masters.forEach((m, mi) => {
    const mName = `ppt/slideMasters/slideMaster${mi + 1}.xml`;
    const themeName = mi === 0 ? 'ppt/theme/theme1.xml' : `ppt/theme/theme${10 + mi}.xml`;
    pkg.add(themeName, themeXml(m.theme, baseTheme), `${CT}.theme+xml`);
    const masterRels: string[] = [];
    const ids: Array<[number, string]> = [];
    const names: string[] = [];
    m.layouts.forEach((l, li) => {
      const lName = `ppt/slideLayouts/slideLayout${++layoutNo}.xml`;
      names.push(lName);
      pkg.add(lName, layoutXml(l), `${CT}.presentationml.slideLayout+xml`);
      pkg.set(
        `ppt/slideLayouts/_rels/slideLayout${layoutNo}.xml.rels`,
        rels([relItem('rId1', `${REL}/slideMaster`, `../slideMasters/slideMaster${mi + 1}.xml`)]),
      );
      masterRels.push(
        relItem(`rId${li + 1}`, `${REL}/slideLayout`, `../slideLayouts/slideLayout${layoutNo}.xml`),
      );
      ids.push([nextLayoutId++, `rId${li + 1}`]);
    });
    masterRels.push(
      relItem(
        `rId${m.layouts.length + 1}`,
        `${REL}/theme`,
        `../theme/${themeName.slice('ppt/theme/'.length)}`,
      ),
    );
    pkg.add(mName, masterXml(m, ids), `${CT}.presentationml.slideMaster+xml`);
    pkg.set(`ppt/slideMasters/_rels/slideMaster${mi + 1}.xml.rels`, rels(masterRels));
    masterIds.push(`rIdM${mi + 1}`);
    layoutNames.push(names);
    // Master ids must be unique among all master and layout ids.
    nextLayoutId++;
  });
  // presentation.xml + its rels
  const presRels = pkg
    .text('ppt/_rels/presentation.xml.rels')
    .replace(/<Relationship [^>]*relationships\/slideMaster"[^>]*\/>/g, '');
  pkg.set(
    'ppt/_rels/presentation.xml.rels',
    presRels.replace(
      '</Relationships>',
      masters
        .map((_m, mi) =>
          relItem(`rIdM${mi + 1}`, `${REL}/slideMaster`, `slideMasters/slideMaster${mi + 1}.xml`),
        )
        .join('') + '</Relationships>',
    ),
  );
  let mid = nextLayoutId + 10;
  pkg.replace(
    'ppt/presentation.xml',
    /<p:sldMasterIdLst>[\s\S]*?<\/p:sldMasterIdLst>/,
    `<p:sldMasterIdLst>${masterIds.map((rid) => `<p:sldMasterId id="${mid++}" r:id="${rid}"/>`).join('')}</p:sldMasterIdLst>`,
  );
  pkg.slides().forEach((s, i) => {
    const [mi, li] = assign(i);
    const target = layoutNames[mi]![li]!;
    const relsName = `ppt/slides/_rels/${s.slice('ppt/slides/'.length)}.rels`;
    pkg.set(
      relsName,
      pkg
        .text(relsName)
        .replace(
          /(relationships\/slideLayout" Target=")[^"]*"/,
          `$1../slideLayouts/${target.slice('ppt/slideLayouts/'.length)}"`,
        ),
    );
  });
  return layoutNames;
}

/** A slide placeholder shape bound to a layout placeholder (no xfrm: inherits position). */
export function slidePh(
  id: number,
  ph: { type?: string; idx?: number },
  paras: string,
  o: {
    box?: { x: number; y: number; cx: number; cy: number };
    lstStyle?: string;
    bodyPr?: string;
  } = {},
): string {
  const attrs =
    (ph.type ? ` type="${ph.type}"` : '') + (ph.idx !== undefined ? ` idx="${ph.idx}"` : '');
  const xfrm = o.box
    ? `<a:xfrm><a:off x="${o.box.x}" y="${o.box.y}"/><a:ext cx="${o.box.cx}" cy="${o.box.cy}"/></a:xfrm>`
    : '';
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(`${ph.type ?? 'Content'} ${id}`)}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph${attrs}/></p:nvPr></p:nvSpPr>` +
    `<p:spPr>${xfrm}</p:spPr><p:txBody><a:bodyPr${o.bodyPr ? ` ${o.bodyPr}` : ''}/><a:lstStyle>${o.lstStyle ?? ''}</a:lstStyle>${paras}</p:txBody></p:sp>`
  );
}
