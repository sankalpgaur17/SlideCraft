import { buildDeck, DEFAULT_LAYOUT, sp, txBody } from './deck-builder.js';
import { JPEG_BASE64, PNG_BASE64 } from './fixtures.js';
import { patch } from './opc-patch.js';
import { NSDECL, GP } from './shape-deck.js';

const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const MS = 'http://schemas.microsoft.com/office/2006/relationships';
const MS18 = 'http://schemas.microsoft.com/office/2018/10/relationships';
const CT = 'application/vnd.openxmlformats-officedocument';
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export const REL = {
  hyperlink: `${R}/hyperlink`,
  slide: `${R}/slide`,
  image: `${R}/image`,
  chart: `${R}/chart`,
  package: `${R}/package`,
  oleObject: `${R}/oleObject`,
  comments: `${R}/comments`,
  commentAuthors: `${R}/commentAuthors`,
  modernComments: `${MS18}/comments`,
  authors: `${MS18}/authors`,
  control: `${R}/control`,
  activeXBinary: `${MS}/activeXControlBinary`,
  vmlDrawing: `${R}/vmlDrawing`,
  vbaProject: `${MS}/vbaProject`,
  core: `${PR}/metadata/core-properties`,
  app: `${R}/extended-properties`,
  custom: `${R}/custom-properties`,
  thumbnail: `${PR}/metadata/thumbnail`,
} as const;

export const b64 = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s, 'base64'));
export const PNG = b64(PNG_BASE64);
export const JPEG = b64(JPEG_BASE64);

const para = (t: string, pPr = '', rPr = ''): string =>
  `<a:p>${pPr}<a:r><a:rPr lang="en-US"${rPr ? `>${rPr}</a:rPr>` : '/>'}<a:t>${t}</a:t></a:r></a:p>`;
const title = (id: number, t: string): string =>
  sp({ id, name: `Title ${id}`, ph: { type: 'title' }, inner: txBody(para(t)) });
const body = (id: number, paras: string): string =>
  sp({
    id,
    name: `Body ${id}`,
    ph: { idx: 1 },
    xfrm: { x: 500000, y: 1500000, cx: 8000000, cy: 3000000 },
    inner: txBody(paras),
  });
const pic = (id: number, rId: string, y = 2000000): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}" descr="A picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr><a:xfrm><a:off x="600000" y="${y}"/><a:ext cx="914400" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
const cell = (t: string): string =>
  `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${para(t)}</a:txBody></a:tc>`;
const table = (id: number, rows: string[][]): string =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  '<p:xfrm><a:off x="500000" y="1500000"/><a:ext cx="4000000" cy="1500000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>' +
  `<a:tblPr firstRow="1"/><a:tblGrid>${rows[0]!.map(() => '<a:gridCol w="1000000"/>').join('')}</a:tblGrid>` +
  rows.map((r) => `<a:tr h="370840">${r.map(cell).join('')}</a:tr>`).join('') +
  '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>';
const chartFrame = (id: number, rId: string): string =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Chart ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  '<p:xfrm><a:off x="5000000" y="1500000"/><a:ext cx="3000000" cy="2000000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">' +
  `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rId}"/></a:graphicData></a:graphic></p:graphicFrame>`;
const oleFrame = (id: number, rId: string): string =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Object ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  '<p:xfrm><a:off x="5000000" y="4000000"/><a:ext cx="1000000" cy="500000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/presentationml/2006/ole">' +
  `<p:oleObj name="Worksheet" r:id="${rId}" progId="Excel.Sheet.12"><p:link updateAutomatic="1"/></p:oleObj></a:graphicData></a:graphic></p:graphicFrame>`;

const CONTROLS =
  '<p:controls><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
  '<mc:Choice xmlns:v="urn:schemas-microsoft-com:vml" Requires="v"><p:control spid="_x0000_s1025" name="CommandButton1" r:id="rIdCtl" imgW="914400" imgH="457200"/></mc:Choice>' +
  '<mc:Fallback><p:control name="CommandButton1" r:id="rIdCtl" imgW="914400" imgH="457200"><p:pic><p:nvPicPr><p:cNvPr id="7" name="CommandButton1"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>' +
  '<p:blipFill><a:blip r:embed="rIdCtlImg"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="457200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:control></mc:Fallback>' +
  '</mc:AlternateContent></p:controls>';

/** Main-sequence animation of the given shape ids. */
export const timing = (spids: number[]): string =>
  '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>' +
  spids
    .map(
      (s, i) =>
        `<p:par><p:cTn id="${10 + i}"><p:childTnLst><p:set><p:cBhvr><p:cTn id="${20 + i}"/><p:tgtEl><p:spTgt spid="${s}"/></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par>`,
    )
    .join('') +
  '</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>';

const MODERN_EXT =
  '<p:extLst><p:ext uri="{6950BFC3-D8DA-4A85-94F7-54DA5524770B}"><p188:commentRel xmlns:p188="http://schemas.microsoft.com/office/powerpoint/2018/8/main" r:id="rIdMc"/></p:ext></p:extLst>';

const sld = (tree: string, opts: { hidden?: boolean; afterTree?: string; tail?: string } = {}) =>
  `${XML_DECL}<p:sld ${NSDECL}${opts.hidden ? ' show="0"' : ''}><p:cSld><p:spTree>${GP}${tree}</p:spTree>${opts.afterTree ?? ''}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${opts.tail ?? ''}</p:sld>`;

export const notesXml = (text: string): string =>
  `${XML_DECL}<p:notes ${NSDECL}><p:cSld><p:spTree>${GP}` +
  sp({ id: 2, name: 'Slide Image', ph: { type: 'sldImg' } }) +
  sp({
    id: 3,
    name: 'Notes',
    ph: { type: 'body', idx: 1 },
    inner: txBody(
      text
        .split('\n')
        .map((t) => para(t))
        .join(''),
    ),
  }) +
  '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>';

const P14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main';
const sections = (defs: Array<[string, number[]]>): string =>
  `<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="${P14}">` +
  defs
    .map(
      ([name, ids], i) =>
        `<p14:section name="${name}" id="{00000000-0000-0000-0000-00000000000${i + 1}}"><p14:sldIdLst>${ids.map((id) => `<p14:sldId id="${id}"/>`).join('')}</p14:sldIdLst></p14:section>`,
    )
    .join('') +
  '</p14:sectionLst></p:ext></p:extLst>';

/** Presentation part with sections and a custom show; slide rIds are `rIdSlideN`. */
export const presentationWith =
  (sectionDefs: Array<[string, number[]]>, custShow?: number[]) =>
  (sldIdLst: string): string =>
    `${XML_DECL}<p:presentation ${NSDECL} saveSubsetFonts="1">` +
    '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>' +
    sldIdLst +
    '<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/>' +
    (custShow
      ? `<p:custShowLst><p:custShow name="Short" id="0"><p:sldLst>${custShow.map((n) => `<p:sld r:id="rIdSlide${n}"/>`).join('')}</p:sldLst></p:custShow></p:custShowLst>`
      : '') +
    '<p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr>' +
    '<a:lvl1pPr marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:defRPr sz="1800" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr>' +
    '</p:defaultTextStyle>' +
    (sectionDefs.length ? sections(sectionDefs) : '') +
    '</p:presentation>';

export const TITLE_ONLY_LAYOUT = DEFAULT_LAYOUT.replace('type="obj"', 'type="titleOnly"').replace(
  'name="Title and Content"',
  'name="Title Only"',
);

const CORE =
  `${XML_DECL}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
  '<dc:title>Quarterly plan</dc:title><dc:subject>Plans</dc:subject><dc:creator>Asha Rao</dc:creator><cp:keywords>secret, draft</cp:keywords><dc:description>Internal only</dc:description>' +
  '<cp:lastModifiedBy>Ravi K</cp:lastModifiedBy><cp:revision>42</cp:revision>' +
  '<dcterms:created xsi:type="dcterms:W3CDTF">2026-01-01T10:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-02-01T10:00:00Z</dcterms:modified>' +
  '</cp:coreProperties>';
const APP =
  `${XML_DECL}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
  '<Template>Corporate.potx</Template><TotalTime>12</TotalTime><Application>Microsoft Office PowerPoint</Application><Slides>4</Slides><Manager>Big Boss</Manager><Company>Acme Pvt Ltd</Company><AppVersion>16.0000</AppVersion></Properties>';
const CUSTOM =
  `${XML_DECL}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
  '<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2" name="Client"><vt:lpwstr>Contoso</vt:lpwstr></property></Properties>';
const LEGACY_COMMENTS = `${XML_DECL}<p:cmLst ${NSDECL}><p:cm authorId="0" dt="2026-01-01T10:00:00.000" idx="1"><p:pos x="10" y="10"/><p:text>Check this</p:text></p:cm><p:cm authorId="0" dt="2026-01-01T10:01:00.000" idx="2"><p:pos x="10" y="20"/><p:text>And this</p:text></p:cm></p:cmLst>`;
const COMMENT_AUTHORS = `${XML_DECL}<p:cmAuthorLst ${NSDECL}><p:cmAuthor id="0" name="Asha Rao" initials="AR" lastIdx="2" clrIdx="0"/></p:cmAuthorLst>`;
const MODERN_COMMENTS = `${XML_DECL}<p188:cmLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${R}" xmlns:p188="http://schemas.microsoft.com/office/powerpoint/2018/8/main"><p188:cm id="{11111111-1111-1111-1111-111111111111}" authorId="{22222222-2222-2222-2222-222222222222}" created="2026-01-01T10:00:00.000"><p188:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Modern note</a:t></a:r></a:p></p188:txBody></p188:cm></p188:cmLst>`;
const AUTHORS = `${XML_DECL}<p188:authorLst xmlns:p188="http://schemas.microsoft.com/office/powerpoint/2018/8/main"><p188:author id="{22222222-2222-2222-2222-222222222222}" name="Asha Rao" initials="AR" userId="Asha Rao" providerId="None"/></p188:authorLst>`;
const CHART = `${XML_DECL}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${R}"><c:chart><c:plotArea><c:layout/></c:plotArea></c:chart><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
const ACTIVEX = `${XML_DECL}<ax:ocx xmlns:ax="http://schemas.microsoft.com/office/2006/activeX" xmlns:r="${R}" ax:classid="{D7053240-CE69-11CD-A777-00DD01143C57}" ax:persistence="persistStreamInit" r:id="rId1"/>`;
const VML = `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><v:shape id="_x0000_s1025" type="#_x0000_t201"/></xml>`;

export interface RichOptions {
  /** Build a macro-enabled `.pptm` (vbaProject.bin + macroEnabled main content type). */
  macros?: boolean;
}

/**
 * Four slides covering the Clean / Split / Extract paths:
 * 1 "Welcome" (layout 1): bullets, an external link, a jump to slide 3, an action link; notes with TODO.
 * 2 "Hidden slide" (hidden, layout 1): a picture (image1.png) and two legacy comments; notes.
 * 3 "Numbers" (layout 2): a table, a chart with an embedded workbook, an external OLE link.
 * 4 "Controls" (layout 1): text, a picture (image2.png, same bytes as image1), an ActiveX control,
 *   animations of the control and the body, a modern comment.
 * Sections "Part One" (1-2) and "Part Two" (3-4); a custom show of slides 2-3; docProps
 * core/app/custom/thumbnail.
 */
export function buildRichDeck(opts: RichOptions = {}): Uint8Array {
  const s1 = sld(
    title(2, 'Welcome') +
      body(
        3,
        para('First point ', '', '') +
          `<a:p><a:r><a:rPr lang="en-US"><a:hlinkClick r:id="rIdLink1"/></a:rPr><a:t>Visit example.com</a:t></a:r></a:p>` +
          para('Sub point', '<a:pPr lvl="1"/>') +
          `<a:p><a:r><a:rPr lang="en-US"><a:hlinkClick r:id="rIdJump" action="ppaction://hlinksldjump"/></a:rPr><a:t>See numbers</a:t></a:r></a:p>` +
          `<a:p><a:r><a:rPr lang="en-US"><a:hlinkClick r:id="" action="ppaction://hlinkshowjump?jump=nextslide"/></a:rPr><a:t>Next</a:t></a:r></a:p>`,
      ),
  );
  const s2 = sld(title(2, 'Hidden slide') + pic(4, 'rIdImg'), { hidden: true });
  const s3 = sld(
    title(2, 'Numbers') +
      table(5, [
        ['Region', 'Sales'],
        ['North', '₹1,200'],
      ]) +
      chartFrame(6, 'rIdChart') +
      oleFrame(8, 'rIdOle'),
  );
  const s4 = sld(
    title(2, 'Controls') + body(3, para('Revenue 12.5% in 2026')) + pic(4, 'rIdImg2', 4000000),
    { afterTree: CONTROLS, tail: timing([7, 3]) + MODERN_EXT },
  );

  const base = buildDeck({
    layouts: [DEFAULT_LAYOUT, TITLE_ONLY_LAYOUT],
    presentation: presentationWith(
      [
        ['Part One', [256, 257]],
        ['Part Two', [258, 259]],
      ],
      [2, 3],
    ),
    slides: [
      { xml: s1, notes: notesXml('Intro notes TODO\nSecond line') },
      { xml: s2, notes: notesXml('Hidden notes') },
      { xml: s3, layout: 1 },
      { xml: s4, notes: notesXml('') },
    ],
  });

  const p = patch(base)
    .defaultType('png', 'image/png')
    .defaultType('jpeg', 'image/jpeg')
    .defaultType('xlsx', `${CT}.spreadsheetml.sheet`)
    .defaultType('vml', `${CT}.vmlDrawing`)
    // slide 1 links
    .rel('ppt/slides/slide1.xml', 'rIdLink1', REL.hyperlink, 'https://example.com/', true)
    .rel('ppt/slides/slide1.xml', 'rIdJump', REL.slide, 'slide3.xml')
    // slide 2 picture + legacy comments
    .add('ppt/media/image1.png', PNG)
    .rel('ppt/slides/slide2.xml', 'rIdImg', REL.image, '../media/image1.png')
    .add('ppt/comments/comment1.xml', LEGACY_COMMENTS, `${CT}.presentationml.comments+xml`)
    .rel('ppt/slides/slide2.xml', 'rIdCm', REL.comments, '../comments/comment1.xml')
    .add('ppt/commentAuthors.xml', COMMENT_AUTHORS, `${CT}.presentationml.commentAuthors+xml`)
    .rel('ppt/presentation.xml', 'rIdCmAuthors', REL.commentAuthors, 'commentAuthors.xml')
    // slide 3 chart + embedding + external OLE
    .add('ppt/charts/chart1.xml', CHART, `${CT}.drawingml.chart+xml`)
    .rel('ppt/slides/slide3.xml', 'rIdChart', REL.chart, '../charts/chart1.xml')
    .add('ppt/embeddings/Microsoft_Excel_Worksheet1.xlsx', new Uint8Array([80, 75, 5, 6]))
    .rel(
      'ppt/charts/chart1.xml',
      'rId1',
      REL.package,
      '../embeddings/Microsoft_Excel_Worksheet1.xlsx',
    )
    .rel('ppt/slides/slide3.xml', 'rIdOle', REL.oleObject, 'file:///C:/data/book.xlsx', true)
    // slide 4 picture, ActiveX, VML, modern comment
    .add('ppt/media/image2.png', PNG)
    .rel('ppt/slides/slide4.xml', 'rIdImg2', REL.image, '../media/image2.png')
    .add('ppt/activeX/activeX1.xml', ACTIVEX, 'application/vnd.ms-office.activeX+xml')
    .add(
      'ppt/activeX/activeX1.bin',
      new Uint8Array([1, 2, 3, 4]),
      'application/vnd.ms-office.activeX',
    )
    .rel('ppt/activeX/activeX1.xml', 'rId1', REL.activeXBinary, 'activeX1.bin')
    .rel('ppt/slides/slide4.xml', 'rIdCtl', REL.control, '../activeX/activeX1.xml')
    .add('ppt/media/ctl.jpeg', JPEG)
    .rel('ppt/slides/slide4.xml', 'rIdCtlImg', REL.image, '../media/ctl.jpeg')
    .add('ppt/drawings/vmlDrawing1.vml', VML)
    .rel('ppt/slides/slide4.xml', 'rIdVml', REL.vmlDrawing, '../drawings/vmlDrawing1.vml')
    .add(
      'ppt/comments/modernComment_103_ABC.xml',
      MODERN_COMMENTS,
      'application/vnd.ms-powerpoint.comments+xml',
    )
    .rel(
      'ppt/slides/slide4.xml',
      'rIdMc',
      REL.modernComments,
      '../comments/modernComment_103_ABC.xml',
    )
    .add('ppt/authors.xml', AUTHORS, 'application/vnd.ms-powerpoint.authors+xml')
    .rel('ppt/presentation.xml', 'rIdAuthors', REL.authors, 'authors.xml')
    // docProps
    .add('docProps/core.xml', CORE, 'application/vnd.openxmlformats-package.core-properties+xml')
    .rel('', 'rId2', REL.core, 'docProps/core.xml')
    .add('docProps/app.xml', APP, `${CT}.extended-properties+xml`)
    .rel('', 'rId3', REL.app, 'docProps/app.xml')
    .add('docProps/custom.xml', CUSTOM, `${CT}.custom-properties+xml`)
    .rel('', 'rId4', REL.custom, 'docProps/custom.xml')
    .add('docProps/thumbnail.jpeg', JPEG)
    .rel('', 'rId5', REL.thumbnail, 'docProps/thumbnail.jpeg');

  if (opts.macros) {
    p.add('ppt/vbaProject.bin', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 9, 9, 9, 9]))
      .defaultType('bin', 'application/vnd.ms-office.vbaProject')
      .override('ppt/activeX/activeX1.bin', 'application/vnd.ms-office.activeX')
      .rel('ppt/presentation.xml', 'rIdVba', REL.vbaProject, 'vbaProject.bin')
      .override(
        'ppt/presentation.xml',
        'application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml',
      );
  }
  return p.bytes();
}

/** A deck of `n` simple slides titled "Slide i", each with notes; optional sections. */
export function buildNumberedDeck(
  n: number,
  sectionDefs: Array<[string, number[]]> = [],
): Uint8Array {
  return buildDeck({
    presentation: presentationWith(sectionDefs),
    slides: Array.from({ length: n }, (_, i) => ({
      xml: sld(title(2, `Slide ${i + 1}`) + body(3, para(`Point ${i + 1}`))),
      notes: notesXml(`Notes ${i + 1}`),
    })),
  });
}
