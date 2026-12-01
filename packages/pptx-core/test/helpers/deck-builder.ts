import { deflateEntry, writeZip } from '../../src/zip/write.js';
import type { WriteEntry } from '../../src/zip/write.js';

const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NSDECL = `xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"`;
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CT = 'application/vnd.openxmlformats-officedocument';

const GROUP_PROPS =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
  '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

export interface SpOptions {
  id: number;
  name: string;
  ph?: { type?: string; idx?: number };
  xfrm?: { x: number; y: number; cx: number; cy: number };
  /** Raw XML placed after spPr (usually a txBody). */
  inner?: string;
}

/** Minimal `p:sp`. Placeholders carry `p:nvPr/p:ph`; a txBody goes in `inner`. */
export function sp(o: SpOptions): string {
  const ph = o.ph
    ? `<p:ph${o.ph.type ? ` type="${o.ph.type}"` : ''}${o.ph.idx !== undefined ? ` idx="${o.ph.idx}"` : ''}/>`
    : '';
  const xfrm = o.xfrm
    ? `<a:xfrm><a:off x="${o.xfrm.x}" y="${o.xfrm.y}"/><a:ext cx="${o.xfrm.cx}" cy="${o.xfrm.cy}"/></a:xfrm>`
    : '';
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${o.id}" name="${o.name}"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr>` +
    `<p:spPr>${xfrm}</p:spPr>${o.inner ?? ''}</p:sp>`
  );
}

/** `p:txBody` around raw paragraph XML. */
export function txBody(
  paragraphsXml: string,
  opts: { bodyPr?: string; lstStyle?: string } = {},
): string {
  return `<p:txBody><a:bodyPr${opts.bodyPr ? ` ${opts.bodyPr}` : ''}/><a:lstStyle>${opts.lstStyle ?? ''}</a:lstStyle>${paragraphsXml}</p:txBody>`;
}

const clr = (name: string, hex: string): string =>
  `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`;

export const DEFAULT_THEME =
  `${XML_DECL}<a:theme xmlns:a="${NS_A}" name="Office Theme"><a:themeElements>` +
  '<a:clrScheme name="Office">' +
  '<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>' +
  '<a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>' +
  clr('dk2', '44546A') +
  clr('lt2', 'E7E6E6') +
  clr('accent1', '4472C4') +
  clr('accent2', 'ED7D31') +
  clr('accent3', 'A5A5A5') +
  clr('accent4', 'FFC000') +
  clr('accent5', '5B9BD5') +
  clr('accent6', '70AD47') +
  clr('hlink', '0563C1') +
  clr('folHlink', '954F72') +
  '</a:clrScheme>' +
  '<a:fontScheme name="Office">' +
  '<a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/>' +
  '<a:font script="Deva" typeface="Mangal"/><a:font script="Arab" typeface="Times New Roman"/>' +
  '<a:font script="Jpan" typeface="Yu Gothic"/><a:font script="Hans" typeface="DengXian"/></a:majorFont>' +
  '<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>' +
  '<a:font script="Deva" typeface="Mangal"/><a:font script="Arab" typeface="Times New Roman"/>' +
  '<a:font script="Jpan" typeface="Yu Gothic"/><a:font script="Hans" typeface="DengXian"/></a:minorFont>' +
  '</a:fontScheme>' +
  '<a:fmtScheme name="Office"><a:fillStyleLst>' +
  '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>' +
  '<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"><a:lumMod val="110000"/></a:schemeClr></a:gs><a:gs pos="100000"><a:schemeClr val="phClr"><a:lumMod val="90000"/></a:schemeClr></a:gs></a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>' +
  '<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"><a:tint val="90000"/></a:schemeClr></a:gs><a:gs pos="100000"><a:schemeClr val="phClr"><a:shade val="80000"/></a:schemeClr></a:gs></a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>' +
  '</a:fillStyleLst><a:lnStyleLst>' +
  '<a:ln w="6350" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:miter lim="800000"/></a:ln>' +
  '<a:ln w="12700" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:miter lim="800000"/></a:ln>' +
  '<a:ln w="19050" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:miter lim="800000"/></a:ln>' +
  '</a:lnStyleLst><a:effectStyleLst>' +
  '<a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle>' +
  '</a:effectStyleLst><a:bgFillStyleLst>' +
  '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>' +
  '<a:solidFill><a:schemeClr val="phClr"><a:tint val="95000"/></a:schemeClr></a:solidFill>' +
  '<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"><a:tint val="93000"/></a:schemeClr></a:gs><a:gs pos="100000"><a:schemeClr val="phClr"><a:shade val="94000"/></a:schemeClr></a:gs></a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>' +
  '</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>';

const tx1 = '<a:solidFill><a:schemeClr val="tx1"/></a:solidFill>';
const lvl = (n: number, sz: number, latin: string, extra = '', marL = 0): string =>
  `<a:lvl${n}pPr marL="${marL}" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">${extra}<a:defRPr sz="${sz}" kern="1200">${tx1}<a:latin typeface="${latin}"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${n}pPr>`;
const BULLET =
  '<a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPts val="1000"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="&#8226;"/>';

function masterPh(
  id: number,
  name: string,
  type: string,
  idx: number | null,
  x: number,
  y: number,
  cx: number,
  cy: number,
  text: string,
): string {
  const idxAttr = idx === null ? '' : ` idx="${idx}"`;
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${idxAttr}/></p:nvPr></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`
  );
}

export const DEFAULT_MASTER =
  `${XML_DECL}<p:sldMaster ${NSDECL}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>` +
  GROUP_PROPS +
  masterPh(
    2,
    'Title Placeholder 1',
    'title',
    null,
    838200,
    365125,
    10515600,
    1325563,
    'Click to edit Master title style',
  ) +
  masterPh(
    3,
    'Text Placeholder 2',
    'body',
    1,
    838200,
    1825625,
    10515600,
    4351338,
    'Click to edit Master text styles',
  ) +
  masterPh(4, 'Date Placeholder 3', 'dt', 10, 838200, 6356350, 2743200, 365125, '') +
  masterPh(5, 'Footer Placeholder 4', 'ftr', 11, 4038600, 6356350, 4114800, 365125, '') +
  masterPh(6, 'Slide Number Placeholder 5', 'sldNum', 12, 8610600, 6356350, 2743200, 365125, '') +
  '</p:spTree></p:cSld>' +
  '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
  '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' +
  '<p:txStyles><p:titleStyle>' +
  '<a:lvl1pPr algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/>' +
  `<a:defRPr sz="4400" kern="1200">${tx1}<a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr>` +
  '</p:titleStyle><p:bodyStyle>' +
  lvl(1, 2800, '+mn-lt', BULLET, 228600).replace(
    'marL="228600"',
    'marL="228600" indent="-228600"',
  ) +
  lvl(2, 2400, '+mn-lt', BULLET, 685800).replace(
    'marL="685800"',
    'marL="685800" indent="-228600"',
  ) +
  lvl(3, 2000, '+mn-lt', BULLET, 1143000).replace(
    'marL="1143000"',
    'marL="1143000" indent="-228600"',
  ) +
  '</p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr>' +
  lvl(1, 1800, '+mn-lt', '', 0) +
  '</p:otherStyle></p:txStyles></p:sldMaster>';

export const DEFAULT_LAYOUT =
  `${XML_DECL}<p:sldLayout ${NSDECL} type="obj" preserve="1"><p:cSld name="Title and Content"><p:spTree>` +
  GROUP_PROPS +
  '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Click to edit Master title style</a:t></a:r></a:p></p:txBody></p:sp>' +
  '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Content Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr lvl="0"/><a:r><a:rPr lang="en-US"/><a:t>Click to edit Master text styles</a:t></a:r></a:p></p:txBody></p:sp>' +
  '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';

const NOTES_MASTER =
  `${XML_DECL}<p:notesMaster ${NSDECL}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GROUP_PROPS}</p:spTree></p:cSld>` +
  '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
  '<p:notesStyle><a:lvl1pPr marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:defRPr sz="1200" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>';

export interface DeckSpec {
  /** Full theme1.xml; default DEFAULT_THEME. */
  theme?: string;
  /** Full slideMaster1.xml; default DEFAULT_MASTER. */
  master?: string;
  /** Full slideLayoutN.xml documents; default [DEFAULT_LAYOUT]. */
  layouts?: string[];
  slides: Array<{ xml: string; layout?: number; notes?: string }>;
  /** Receives the `<p:sldIdLst>…</p:sldIdLst>` markup; default is a 16:9 presentation with 18 pt default text. */
  presentation?: (sldIdLst: string) => string;
  tableStyles?: string;
  /** Keep the master→theme relationship but leave the theme part out. */
  omitTheme?: boolean;
  /** Keep slide→layout relationships but leave these layout parts (0-based) out of the ZIP. */
  omitLayoutPart?: number[];
  extraParts?: Array<{
    name: string;
    contentType: string;
    xml: string;
    relFrom?: string;
    relType?: string;
  }>;
}

const defaultPresentation = (sldIdLst: string): string =>
  `${XML_DECL}<p:presentation ${NSDECL} saveSubsetFonts="1">` +
  '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>' +
  sldIdLst +
  '<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/>' +
  '<p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr>' +
  '<a:lvl1pPr marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:defRPr sz="1800" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr>' +
  '</p:defaultTextStyle></p:presentation>';

const rel = (id: string, type: string, target: string): string =>
  `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;
const relsXml = (items: string[]): string =>
  `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`;

/** Builds a minimal, valid PPTX package from hand-written parts. */
export function buildDeck(spec: DeckSpec): Uint8Array {
  const enc = new TextEncoder();
  const files = new Map<string, string>();
  const overrides: Array<[string, string]> = [];
  const rels = new Map<string, string[]>();
  const addRel = (from: string, item: string): void => {
    const list = rels.get(from) ?? [];
    list.push(item);
    rels.set(from, list);
  };
  const omitLayouts = new Set(spec.omitLayoutPart ?? []);
  const layouts = spec.layouts ?? [DEFAULT_LAYOUT];
  const hasNotes = spec.slides.some((s) => s.notes !== undefined);

  const put = (name: string, xml: string, contentType: string): void => {
    files.set(name, xml);
    overrides.push([name, contentType]);
  };

  // presentation
  const slideIds = spec.slides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rIdSlide${i + 1}"/>`)
    .join('');
  const notesIdLst = hasNotes
    ? '<p:notesMasterIdLst><p:notesMasterId r:id="rIdNotesMaster"/></p:notesMasterIdLst>'
    : '';
  // notesMasterIdLst precedes sldIdLst in presentation.xml, so it travels with it.
  const sldIdLst = `${notesIdLst}<p:sldIdLst>${slideIds}</p:sldIdLst>`;
  put(
    'ppt/presentation.xml',
    (spec.presentation ?? defaultPresentation)(sldIdLst),
    `${CT}.presentationml.presentation.main+xml`,
  );
  addRel(
    'ppt/presentation.xml',
    rel('rIdMaster', `${REL}/slideMaster`, 'slideMasters/slideMaster1.xml'),
  );
  addRel('ppt/presentation.xml', rel('rIdTheme', `${REL}/theme`, 'theme/theme1.xml'));
  spec.slides.forEach((_, i) =>
    addRel(
      'ppt/presentation.xml',
      rel(`rIdSlide${i + 1}`, `${REL}/slide`, `slides/slide${i + 1}.xml`),
    ),
  );
  if (hasNotes) {
    addRel(
      'ppt/presentation.xml',
      rel('rIdNotesMaster', `${REL}/notesMaster`, 'notesMasters/notesMaster1.xml'),
    );
  }
  if (spec.tableStyles !== undefined) {
    addRel('ppt/presentation.xml', rel('rIdTableStyles', `${REL}/tableStyles`, 'tableStyles.xml'));
    put('ppt/tableStyles.xml', spec.tableStyles, `${CT}.presentationml.tableStyles+xml`);
  }

  // master + theme
  const master = (spec.master ?? DEFAULT_MASTER).replace(
    /<p:sldLayoutIdLst>[\s\S]*?<\/p:sldLayoutIdLst>/,
    `<p:sldLayoutIdLst>${layouts.map((_, i) => `<p:sldLayoutId id="${2147483649 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldLayoutIdLst>`,
  );
  put('ppt/slideMasters/slideMaster1.xml', master, `${CT}.presentationml.slideMaster+xml`);
  layouts.forEach((_, i) =>
    addRel(
      'ppt/slideMasters/slideMaster1.xml',
      rel(`rId${i + 1}`, `${REL}/slideLayout`, `../slideLayouts/slideLayout${i + 1}.xml`),
    ),
  );
  addRel(
    'ppt/slideMasters/slideMaster1.xml',
    rel(`rId${layouts.length + 1}`, `${REL}/theme`, '../theme/theme1.xml'),
  );
  if (!spec.omitTheme) put('ppt/theme/theme1.xml', spec.theme ?? DEFAULT_THEME, `${CT}.theme+xml`);

  // layouts
  layouts.forEach((xml, i) => {
    if (omitLayouts.has(i)) return;
    const name = `ppt/slideLayouts/slideLayout${i + 1}.xml`;
    put(name, xml, `${CT}.presentationml.slideLayout+xml`);
    addRel(name, rel('rId1', `${REL}/slideMaster`, '../slideMasters/slideMaster1.xml'));
  });

  // notes master
  if (hasNotes) {
    put('ppt/notesMasters/notesMaster1.xml', NOTES_MASTER, `${CT}.presentationml.notesMaster+xml`);
    put('ppt/theme/theme2.xml', DEFAULT_THEME, `${CT}.theme+xml`);
    addRel('ppt/notesMasters/notesMaster1.xml', rel('rId1', `${REL}/theme`, '../theme/theme2.xml'));
  }

  // slides + notes
  spec.slides.forEach((s, i) => {
    const n = i + 1;
    const name = `ppt/slides/slide${n}.xml`;
    put(name, s.xml, `${CT}.presentationml.slide+xml`);
    addRel(
      name,
      rel('rId1', `${REL}/slideLayout`, `../slideLayouts/slideLayout${(s.layout ?? 0) + 1}.xml`),
    );
    if (s.notes !== undefined) {
      const nn = `ppt/notesSlides/notesSlide${n}.xml`;
      put(nn, s.notes, `${CT}.presentationml.notesSlide+xml`);
      addRel(name, rel('rId2', `${REL}/notesSlide`, `../notesSlides/notesSlide${n}.xml`));
      addRel(nn, rel('rId1', `${REL}/notesMaster`, '../notesMasters/notesMaster1.xml'));
      addRel(nn, rel('rId2', `${REL}/slide`, `../slides/slide${n}.xml`));
    }
  });

  // extras
  let extra = 0;
  for (const p of spec.extraParts ?? []) {
    const name = p.name.replace(/^\//, '');
    put(name, p.xml, p.contentType);
    if (p.relFrom !== undefined) {
      extra++;
      addRel(
        p.relFrom.replace(/^\//, ''),
        rel(`rIdExtra${extra}`, p.relType ?? `${REL}/custom`, `/${name}`),
      );
    }
  }

  for (const [from, items] of rels) {
    const slash = from.lastIndexOf('/');
    files.set(`${from.slice(0, slash + 1)}_rels/${from.slice(slash + 1)}.rels`, relsXml(items));
  }
  files.set('_rels/.rels', relsXml([rel('rId1', `${REL}/officeDocument`, 'ppt/presentation.xml')]));
  files.set(
    '[Content_Types].xml',
    `${XML_DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      overrides
        .map(([name, ct]) => `<Override PartName="/${name}" ContentType="${ct}"/>`)
        .join('') +
      '</Types>',
  );

  const order = ['[Content_Types].xml', '_rels/.rels'];
  const entries: WriteEntry[] = [
    ...order,
    ...[...files.keys()].filter((k) => !order.includes(k)),
  ].map((k) => deflateEntry(k, enc.encode(files.get(k)!)));
  return writeZip(entries);
}
