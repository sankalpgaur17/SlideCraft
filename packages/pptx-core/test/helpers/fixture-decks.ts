import type { DeckSpec } from './deck-builder.js';
import { buildDeck, DEFAULT_LAYOUT, sp, txBody } from './deck-builder.js';
import { NSDECL, GP, slideXml } from './shape-deck.js';

export interface FixtureDeck {
  name: string;
  bytes: Uint8Array;
}

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const GUID = '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}';

const para = (t: string, rPr = ''): string =>
  `<a:p><a:r><a:rPr lang="en-US"${rPr}/><a:t>${t}</a:t></a:r></a:p>`;
const grp = (id: number, inner: string): string =>
  `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="G${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:grpSp>`;
const textBox = (id: number, body: string, bodyPr?: string): string =>
  sp({
    id,
    name: `Box ${id}`,
    xfrm: { x: 100000, y: 100000 * id, cx: 3000000, cy: 600000 },
    inner: txBody(body, bodyPr ? { bodyPr } : {}),
  });

const TABLE_STYLES =
  `<?xml version="1.0"?><a:tblStyleLst xmlns:a="${A}" def="${GUID}"><a:tblStyle styleId="${GUID}" styleName="Medium 2">` +
  '<a:wholeTbl><a:tcTxStyle><a:fontRef idx="minor"><a:prstClr val="black"/></a:fontRef><a:schemeClr val="dk1"/></a:tcTxStyle>' +
  '<a:tcStyle><a:fill><a:solidFill><a:schemeClr val="lt1"/></a:solidFill></a:fill></a:tcStyle></a:wholeTbl>' +
  '<a:firstRow><a:tcTxStyle b="on"><a:schemeClr val="lt1"/></a:tcTxStyle><a:tcStyle><a:fill><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></a:fill></a:tcStyle></a:firstRow>' +
  '</a:tblStyle></a:tblStyleLst>';

const cell = (t: string): string =>
  `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${para(t)}</a:txBody></a:tc>`;
const table = (id: number): string =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  '<p:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="1500000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>' +
  `<a:tblPr firstRow="1" bandRow="1"><a:tableStyleId>${GUID}</a:tableStyleId></a:tblPr><a:tblGrid><a:gridCol w="1000000"/><a:gridCol w="1000000"/></a:tblGrid>` +
  `<a:tr h="370840">${cell('H1')}${cell('H2')}</a:tr><a:tr h="370840">${cell('a')}${cell('b')}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;

const titleBody = (id: number, text: string): string =>
  sp({ id, name: 'Title', ph: { type: 'title' }, inner: txBody(para(text)) });
const bodyPh = (id: number, text: string): string =>
  sp({ id, name: 'Body', ph: { idx: 1 }, inner: txBody(para(text) + para('Second bullet')) });

const slide = (body: string, bg = ''): { xml: string } => ({ xml: slideXml(body, bg) });

/** Hand-built decks covering the model's hostile and unusual paths. */
export function buildFixtureDecks(): FixtureDeck[] {
  const out: FixtureDeck[] = [];
  const add = (name: string, spec: DeckSpec): void => {
    out.push({ name, bytes: buildDeck(spec) });
  };

  add('default-title-body-box', {
    slides: [slide(titleBody(2, 'Title') + bodyPh(3, 'Body') + textBox(4, para('Free text')))],
  });
  add('nested-groups', {
    slides: [
      slide(
        grp(
          10,
          sp({ id: 11, name: 'a', inner: txBody(para('x')) }) + grp(12, textBox(13, para('deep'))),
        ),
      ),
    ],
  });
  add('table-style', { slides: [slide(table(2))], tableStyles: TABLE_STYLES });
  add('table-style-missing-part', { slides: [slide(table(2))] });
  add('hidden-notes-sections', {
    slides: [
      { xml: slideXml(titleBody(2, 'One')), notes: notesXml('Note one') },
      { xml: slideXml(titleBody(2, 'Two')).replace('<p:sld ', '<p:sld show="0" ') },
    ],
    presentation: (lst) =>
      `<?xml version="1.0"?><p:presentation ${NSDECL}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>${lst}<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/>` +
      '<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">' +
      '<p14:section name="S1" id="{00000000-0000-0000-0000-000000000001}"><p14:sldIdLst><p14:sldId id="256"/></p14:sldIdLst></p14:section>' +
      '<p14:section name="S2" id="{00000000-0000-0000-0000-000000000002}"><p14:sldIdLst><p14:sldId id="257"/></p14:sldIdLst></p14:section>' +
      '</p14:sectionLst></p:ext></p:extLst></p:presentation>',
  });
  add('missing-layout', {
    slides: [slide(titleBody(2, 'Orphan') + bodyPh(3, 'Body'))],
    omitLayoutPart: [0],
  });
  add('missing-theme', {
    slides: [slide(titleBody(2, 'No theme') + textBox(3, para('x', ' b="1"')))],
    omitTheme: true,
  });
  add('unmatched-placeholder', {
    slides: [
      slide(sp({ id: 2, name: 'Odd', ph: { type: 'pic', idx: 9 }, inner: txBody(para('p')) })),
    ],
    layouts: [DEFAULT_LAYOUT],
  });
  add('non-standard-prefixes', {
    slides: [
      {
        xml:
          `<?xml version="1.0"?><x:sld xmlns:x="${P}" xmlns:y="${A}" xmlns:z="${R}"><x:cSld><x:spTree>` +
          '<x:nvGrpSpPr><x:cNvPr id="1" name=""/><x:cNvGrpSpPr/><x:nvPr/></x:nvGrpSpPr><x:grpSpPr/>' +
          '<x:sp><x:nvSpPr><x:cNvPr id="2" name="T"/><x:cNvSpPr/><x:nvPr><x:ph type="title"/></x:nvPr></x:nvSpPr><x:spPr/>' +
          '<x:txBody><y:bodyPr/><y:lstStyle/><y:p><y:r><y:rPr sz="2400" b="1"/><y:t>Prefixed</y:t></y:r></y:p></x:txBody></x:sp>' +
          '</x:spTree></x:cSld></x:sld>',
      },
    ],
  });
  const ac = (choice: string): string =>
    `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="p14">${choice}</mc:Choice><mc:Fallback>${textBox(21, para('fallback'))}</mc:Fallback></mc:AlternateContent>`;
  add('alternate-content', {
    slides: [slide(ac(textBox(20, para('choice'))) + textBox(5, para('after')))],
  });
  add('scripts-hindi-arabic', {
    slides: [
      slide(
        textBox(2, para('नमस्ते दुनिया')) +
          textBox(
            3,
            '<a:p><a:pPr rtl="1" algn="r"/><a:r><a:rPr lang="ar-SA"/><a:t>مرحبا بالعالم</a:t></a:r></a:p>',
          ) +
          textBox(4, para('Mixed हिंदी and English 123')),
      ),
    ],
  });
  add('autofit', {
    slides: [
      slide(
        sp({
          id: 2,
          name: 'Shrink',
          inner: txBody(para('s'), { bodyPr: 'wrap="square"' }).replace(
            '<a:bodyPr wrap="square"/>',
            '<a:bodyPr><a:normAutofit fontScale="62500" lnSpcReduction="20000"/></a:bodyPr>',
          ),
        }) +
          sp({
            id: 3,
            name: 'Grow',
            inner: txBody(para('g')).replace('<a:bodyPr/>', '<a:bodyPr><a:spAutoFit/></a:bodyPr>'),
          }) +
          sp({
            id: 4,
            name: 'None',
            inner: txBody(para('n')).replace('<a:bodyPr/>', '<a:bodyPr><a:noAutofit/></a:bodyPr>'),
          }),
      ),
    ],
  });
  const gradSp = sp({ id: 2, name: 'Grad', inner: txBody(para('g')) }).replace(
    '<p:spPr></p:spPr>',
    '<p:spPr><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:schemeClr val="accent1"><a:lumMod val="50000"/></a:schemeClr></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill><a:ln w="12700"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:ln></p:spPr>',
  );
  add('gradient-fill', { slides: [slide(gradSp)] });
  add('bgref-background', {
    slides: [
      slide(
        titleBody(2, 'bg'),
        '<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg2"/></p:bgRef></p:bg>',
      ),
      slide(
        titleBody(2, 'bgPr'),
        '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="123456"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>',
      ),
      slide(
        titleBody(2, 'bad'),
        '<p:bg><p:bgRef idx="9999"><a:schemeClr val="nope"/></p:bgRef></p:bg>',
      ),
      slide(titleBody(2, 'inherits')),
    ],
  });
  add('empty-and-odd', {
    slides: [
      slide(
        sp({ id: 2, name: 'Empty', inner: txBody('<a:p/>') }) +
          sp({
            id: 2,
            name: 'DupId',
            inner: txBody(
              '<a:p><a:r><a:t/></a:r><a:br/><a:fld id="{1}" type="slidenum"><a:t>1</a:t></a:fld></a:p>',
            ),
          }) +
          `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="9" name="Line"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr/></p:cxnSp>`,
      ),
      {
        xml: `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}</p:spTree></p:cSld></p:sld>`,
      },
    ],
  });
  return out;
}

function notesXml(text: string): string {
  return (
    `<?xml version="1.0"?><p:notes ${NSDECL}><p:cSld><p:spTree>${GP}` +
    sp({ id: 2, name: 'Notes', ph: { type: 'body', idx: 1 }, inner: txBody(para(text)) }) +
    '</p:spTree></p:cSld></p:notes>'
  );
}
