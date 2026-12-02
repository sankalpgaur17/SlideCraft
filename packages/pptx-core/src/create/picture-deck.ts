import { ErrorCode, PptxError } from '../errors.js';
import { openPackage } from '../open.js';
import { structuralProblems } from '../structure/verify.js';
import { verifyPackage } from '../verify.js';
import { crc32 } from '../zip/crc32.js';
import { deflateEntry, writeZip, type WriteEntry } from '../zip/write.js';

export interface PictureDeckImage {
  bytes: Uint8Array;
  contentType: 'image/png' | 'image/jpeg';
  /** Pixel size of the image (used for the aspect ratio). */
  widthPx: number;
  heightPx: number;
}

export interface PictureDeckPage {
  image: PictureDeckImage;
  /** Alt text of the picture (default `Page N`). */
  altText?: string;
  /** Speaker notes text; a notes page is added when non-empty. Lines become paragraphs. */
  notes?: string;
}

export interface PictureDeckOptions {
  /** Slide size in EMU (914400 per inch). */
  slideSize: { cx: number; cy: number };
  pages: readonly PictureDeckPage[];
  /** Document title (docProps/core.xml); omitted when empty. */
  title?: string;
}

// PowerPoint's slide size limits: 1 in … 56 in
const MIN_SIZE = 914400;
const MAX_SIZE = 51206400;
const MAX_PAGES = 5000;

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NSDECL = `xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"`;
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'application/vnd.openxmlformats-officedocument';
const PML = `${CT}.presentationml`;

const invalid = (message: string, detail?: Record<string, unknown>): PptxError =>
  new PptxError(ErrorCode.OP_INVALID, message, detail);

/** Escapes text for XML content and attributes, dropping characters XML 1.0 cannot hold. */
function esc(s: string): string {
  return s
    .replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const rel = (id: string, type: string, target: string): string =>
  `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;
const rels = (items: string[]): string =>
  `${XML}<Relationships xmlns="${PR}">${items.join('')}</Relationships>`;

const CLR_MAP =
  '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
const GROUP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
  '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const srgb = (name: string, hex: string): string =>
  `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`;
const phFill = (inner = ''): string =>
  `<a:solidFill><a:schemeClr val="phClr">${inner}</a:schemeClr></a:solidFill>`;
const line = (w: number): string =>
  `<a:ln w="${w}" cap="flat" cmpd="sng" algn="ctr">${phFill()}<a:prstDash val="solid"/><a:miter lim="800000"/></a:ln>`;
const effect = '<a:effectStyle><a:effectLst/></a:effectStyle>';

const THEME =
  `${XML}<a:theme xmlns:a="${A}" name="Office Theme"><a:themeElements>` +
  '<a:clrScheme name="Office">' +
  '<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>' +
  '<a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>' +
  srgb('dk2', '44546A') +
  srgb('lt2', 'E7E6E6') +
  srgb('accent1', '4472C4') +
  srgb('accent2', 'ED7D31') +
  srgb('accent3', 'A5A5A5') +
  srgb('accent4', 'FFC000') +
  srgb('accent5', '5B9BD5') +
  srgb('accent6', '70AD47') +
  srgb('hlink', '0563C1') +
  srgb('folHlink', '954F72') +
  '</a:clrScheme><a:fontScheme name="Office">' +
  '<a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>' +
  '<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>' +
  '</a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>' +
  phFill() +
  phFill('<a:tint val="50000"/>') +
  phFill('<a:shade val="80000"/>') +
  `</a:fillStyleLst><a:lnStyleLst>${line(6350)}${line(12700)}${line(19050)}</a:lnStyleLst>` +
  `<a:effectStyleLst>${effect}${effect}${effect}</a:effectStyleLst><a:bgFillStyleLst>` +
  phFill() +
  phFill('<a:tint val="95000"/>') +
  phFill('<a:shade val="94000"/>') +
  '</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';

const defRPr = (sz: number, font: string): string =>
  `<a:defRPr sz="${sz}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="${font}"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr>`;
const lvl1 = (sz: number, font: string): string =>
  `<a:lvl1pPr marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">${defRPr(sz, font)}</a:lvl1pPr>`;

const MASTER =
  `${XML}<p:sldMaster ${NSDECL}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>` +
  `<p:spTree>${GROUP}</p:spTree></p:cSld>${CLR_MAP}` +
  '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' +
  `<p:txStyles><p:titleStyle>${lvl1(4400, '+mj-lt')}</p:titleStyle>` +
  `<p:bodyStyle>${lvl1(2800, '+mn-lt')}</p:bodyStyle>` +
  `<p:otherStyle>${lvl1(1800, '+mn-lt')}</p:otherStyle></p:txStyles></p:sldMaster>`;

const LAYOUT =
  `${XML}<p:sldLayout ${NSDECL} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GROUP}</p:spTree></p:cSld>` +
  '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';

const ph = (id: number, name: string, type: string, idx: number, xfrm: string, body = ''): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>` +
  `<p:nvPr><p:ph type="${type}" idx="${idx}"/></p:nvPr></p:nvSpPr><p:spPr>${xfrm}</p:spPr>${body}</p:sp>`;
const box = (x: number, y: number, cx: number, cy: number): string =>
  `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`;

const NOTES_W = 6858000;
const NOTES_H = 9144000;
const NOTES_MASTER =
  `${XML}<p:notesMaster ${NSDECL}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GROUP}` +
  ph(2, 'Slide Image Placeholder 1', 'sldImg', 2, box(685800, 1143000, 5486400, 3086100)) +
  ph(
    3,
    'Notes Placeholder 2',
    'body',
    3,
    box(685800, 4400550, 5486400, 3600450),
    '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody>',
  ) +
  `</p:spTree></p:cSld>${CLR_MAP}<p:notesStyle>${lvl1(1200, '+mn-lt')}</p:notesStyle></p:notesMaster>`;

function notesSlide(text: string): string {
  const paras = text
    .split(/\r\n|\r|\n/)
    .map((l) =>
      l === ''
        ? '<a:p><a:endParaRPr lang="en-US"/></a:p>'
        : `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${esc(l)}</a:t></a:r></a:p>`,
    )
    .join('');
  return (
    `${XML}<p:notes ${NSDECL}><p:cSld><p:spTree>${GROUP}` +
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>' +
    '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>' +
    `<p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp>` +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`
  );
}

function slide(n: number, alt: string, x: number, y: number, cx: number, cy: number): string {
  return (
    `${XML}<p:sld ${NSDECL}><p:cSld><p:spTree>${GROUP}` +
    `<p:pic><p:nvPicPr><p:cNvPr id="2" name="Page ${n}" descr="${esc(alt)}"/>` +
    '<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>' +
    '<p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
    `<p:spPr>${box(x, y, cx, cy)}</p:spPr></p:pic>` +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  );
}

/** Picture rectangle (EMU) of an image fitted inside the slide, centred (letterboxed). */
export function fitPicture(
  slideSize: { cx: number; cy: number },
  widthPx: number,
  heightPx: number,
): { x: number; y: number; cx: number; cy: number } {
  const scale = Math.min(slideSize.cx / widthPx, slideSize.cy / heightPx);
  const cx = Math.min(slideSize.cx, Math.round(widthPx * scale));
  const cy = Math.min(slideSize.cy, Math.round(heightPx * scale));
  return {
    x: Math.floor((slideSize.cx - cx) / 2),
    y: Math.floor((slideSize.cy - cy) / 2),
    cx,
    cy,
  };
}

function validate(o: PictureDeckOptions): void {
  const { cx, cy } = o.slideSize ?? {};
  for (const [k, v] of [
    ['cx', cx],
    ['cy', cy],
  ] as const)
    if (typeof v !== 'number' || !Number.isInteger(v) || v < MIN_SIZE || v > MAX_SIZE)
      throw invalid(`Slide size ${k} must be a whole number of EMU from 1 to 56 inches`, {
        [k]: v,
      });
  if (!Array.isArray(o.pages) || o.pages.length === 0)
    throw invalid('A picture deck needs at least one page');
  if (o.pages.length > MAX_PAGES)
    throw invalid(`A picture deck can have at most ${MAX_PAGES} pages`, {
      pages: o.pages.length,
    });
  o.pages.forEach((p, i) => {
    const img = p?.image;
    if (!img || !(img.bytes instanceof Uint8Array) || img.bytes.length === 0)
      throw invalid(`Page ${i + 1} has no image bytes`, { page: i + 1 });
    if (img.contentType !== 'image/png' && img.contentType !== 'image/jpeg')
      throw invalid(`Page ${i + 1}: only PNG and JPEG images are supported`, {
        page: i + 1,
        contentType: img.contentType,
      });
    for (const v of [img.widthPx, img.heightPx])
      if (!Number.isFinite(v) || v <= 0)
        throw invalid(`Page ${i + 1}: image size must be positive`, { page: i + 1 });
  });
}

/** Stored (uncompressed) ZIP entry: images are compressed already. */
function storeEntry(name: string, data: Uint8Array): WriteEntry {
  return {
    name,
    method: 0,
    crc32: crc32(data),
    compressedSize: data.length,
    uncompressedSize: data.length,
    data,
  };
}

/**
 * Builds a new, minimal deck with one full-bleed picture per page (letterboxed when the
 * aspect ratio differs), alt text on every picture and optional speaker notes. The result is
 * re-opened and integrity-checked before it is returned.
 */
export function createPictureDeck(options: PictureDeckOptions): Uint8Array {
  validate(options);
  const { slideSize, pages } = options;
  const enc = new TextEncoder();
  const text: Array<[string, string]> = [];
  const media: Array<[string, Uint8Array]> = [];
  const overrides: Array<[string, string]> = [];
  const put = (name: string, xml: string, type?: string): void => {
    text.push([name, xml]);
    if (type) overrides.push([name, type]);
  };
  const hasNotes = pages.some((p) => (p.notes ?? '').trim() !== '');
  const usesPng = pages.some((p) => p.image.contentType === 'image/png');
  const usesJpeg = pages.some((p) => p.image.contentType === 'image/jpeg');

  put(
    '_rels/.rels',
    rels([
      rel('rId1', `${R}/officeDocument`, 'ppt/presentation.xml'),
      rel('rId2', `${PR}/metadata/core-properties`, 'docProps/core.xml'),
      rel('rId3', `${R}/extended-properties`, 'docProps/app.xml'),
    ]),
  );
  const title = (options.title ?? '').trim();
  put(
    'docProps/core.xml',
    `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      (title ? `<dc:title>${esc(title)}</dc:title>` : '') +
      '</cp:coreProperties>',
    'application/vnd.openxmlformats-package.core-properties+xml',
  );
  put(
    'docProps/app.xml',
    `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
      `<Application>SlideDeck</Application><Slides>${pages.length}</Slides></Properties>`,
    `${CT}.extended-properties+xml`,
  );

  const presRels = [
    rel('rId1', `${R}/slideMaster`, 'slideMasters/slideMaster1.xml'),
    rel('rId2', `${R}/theme`, 'theme/theme1.xml'),
    rel('rId3', `${R}/presProps`, 'presProps.xml'),
    rel('rId4', `${R}/viewProps`, 'viewProps.xml'),
    rel('rId5', `${R}/tableStyles`, 'tableStyles.xml'),
  ];
  if (hasNotes) presRels.push(rel('rId6', `${R}/notesMaster`, 'notesMasters/notesMaster1.xml'));
  const sldIds = pages
    .map((_, i) => {
      presRels.push(rel(`rId${100 + i}`, `${R}/slide`, `slides/slide${i + 1}.xml`));
      return `<p:sldId id="${256 + i}" r:id="rId${100 + i}"/>`;
    })
    .join('');
  put(
    'ppt/presentation.xml',
    `${XML}<p:presentation ${NSDECL} saveSubsetFonts="1">` +
      '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
      (hasNotes ? '<p:notesMasterIdLst><p:notesMasterId r:id="rId6"/></p:notesMasterIdLst>' : '') +
      `<p:sldIdLst>${sldIds}</p:sldIdLst>` +
      `<p:sldSz cx="${slideSize.cx}" cy="${slideSize.cy}"/><p:notesSz cx="${NOTES_W}" cy="${NOTES_H}"/>` +
      `<p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr>${lvl1(1800, '+mn-lt')}</p:defaultTextStyle>` +
      '</p:presentation>',
    `${PML}.presentation.main+xml`,
  );
  put('ppt/_rels/presentation.xml.rels', rels(presRels));
  put('ppt/presProps.xml', `${XML}<p:presentationPr ${NSDECL}/>`, `${PML}.presProps+xml`);
  put(
    'ppt/viewProps.xml',
    `${XML}<p:viewPr ${NSDECL}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`,
    `${PML}.viewProps+xml`,
  );
  put(
    'ppt/tableStyles.xml',
    `${XML}<a:tblStyleLst xmlns:a="${A}" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
    `${PML}.tableStyles+xml`,
  );
  put('ppt/theme/theme1.xml', THEME, `${CT}.theme+xml`);
  put('ppt/slideMasters/slideMaster1.xml', MASTER, `${PML}.slideMaster+xml`);
  put(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    rels([
      rel('rId1', `${R}/slideLayout`, '../slideLayouts/slideLayout1.xml'),
      rel('rId2', `${R}/theme`, '../theme/theme1.xml'),
    ]),
  );
  put('ppt/slideLayouts/slideLayout1.xml', LAYOUT, `${PML}.slideLayout+xml`);
  put(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    rels([rel('rId1', `${R}/slideMaster`, '../slideMasters/slideMaster1.xml')]),
  );
  if (hasNotes) {
    put('ppt/notesMasters/notesMaster1.xml', NOTES_MASTER, `${PML}.notesMaster+xml`);
    put(
      'ppt/notesMasters/_rels/notesMaster1.xml.rels',
      rels([rel('rId1', `${R}/theme`, '../theme/theme2.xml')]),
    );
    put('ppt/theme/theme2.xml', THEME, `${CT}.theme+xml`);
  }

  pages.forEach((p, i) => {
    const n = i + 1;
    const ext = p.image.contentType === 'image/png' ? 'png' : 'jpeg';
    const image = `ppt/media/image${n}.${ext}`;
    media.push([image, p.image.bytes]);
    const r = fitPicture(slideSize, p.image.widthPx, p.image.heightPx);
    const alt = p.altText ?? `Page ${n}`;
    put(`ppt/slides/slide${n}.xml`, slide(n, alt, r.x, r.y, r.cx, r.cy), `${PML}.slide+xml`);
    const slideRels = [
      rel('rId1', `${R}/slideLayout`, '../slideLayouts/slideLayout1.xml'),
      rel('rId2', `${R}/image`, `../media/image${n}.${ext}`),
    ];
    const notes = p.notes ?? '';
    if (notes.trim() !== '') {
      slideRels.push(rel('rId3', `${R}/notesSlide`, `../notesSlides/notesSlide${n}.xml`));
      put(`ppt/notesSlides/notesSlide${n}.xml`, notesSlide(notes), `${PML}.notesSlide+xml`);
      put(
        `ppt/notesSlides/_rels/notesSlide${n}.xml.rels`,
        rels([
          rel('rId1', `${R}/notesMaster`, '../notesMasters/notesMaster1.xml'),
          rel('rId2', `${R}/slide`, `../slides/slide${n}.xml`),
        ]),
      );
    }
    put(`ppt/slides/_rels/slide${n}.xml.rels`, rels(slideRels));
  });

  const ct =
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    (usesPng ? '<Default Extension="png" ContentType="image/png"/>' : '') +
    (usesJpeg ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : '') +
    overrides.map(([n, t]) => `<Override PartName="/${n}" ContentType="${t}"/>`).join('') +
    '</Types>';
  const entries: WriteEntry[] = [
    deflateEntry('[Content_Types].xml', enc.encode(ct)),
    ...text.map(([n, x]) => deflateEntry(n, enc.encode(x))),
    ...media.map(([n, b]) => storeEntry(n, b)),
  ];
  const out = writeZip(entries);
  const report = verifyPackage(out);
  const structural = structuralProblems(openPackage(out));
  if (!report.ok || report.slideCount !== pages.length || structural.length > 0)
    throw new PptxError(ErrorCode.EDIT_VERIFY_FAILED, 'The new deck failed its integrity check', {
      problems: report.problems,
      structural,
    });
  return out;
}
