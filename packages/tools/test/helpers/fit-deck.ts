import { buildDeck, DEFAULT_THEME } from '../../../pptx-core/test/helpers/deck-builder.js';
import { FOOTER_LAYOUT } from '../../../pptx-core/test/helpers/edit-decks.js';
import { GP, NSDECL } from '../../../pptx-core/test/helpers/shape-deck.js';

const PT = 12700;
const sld = (tree: string): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
const r = (t: string, pt: number, bold = false, face = 'Calibri'): string =>
  `<a:r><a:rPr lang="en-US" sz="${pt * 100}"${bold ? ' b="1"' : ''}><a:latin typeface="${face}"/></a:rPr><a:t>${t}</a:t></a:r>`;
const xfrm = (x: number, y: number, w: number, h: number): string =>
  `<a:xfrm><a:off x="${Math.round(x * PT)}" y="${Math.round(y * PT)}"/><a:ext cx="${Math.round(w * PT)}" cy="${Math.round(h * PT)}"/></a:xfrm>`;
const TIGHT = 'wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0"';

/** Text box at (x, y, w, h) pt, tight insets, anchored `anchor`. */
const text = (
  id: number,
  x: number,
  y: number,
  w: number,
  h: number,
  paras: string,
  anchor = 't',
) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr>${xfrm(x, y, w, h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
  `<p:txBody><a:bodyPr ${TIGHT} anchor="${anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
/** Filled rounded card without text. */
const card = (id: number, x: number, y: number, w: number, h: number) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Card ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr>${xfrm(x, y, w, h)}<a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="1E7A72"/></a:solidFill></p:spPr></p:sp>`;
const title = (id: number, t: string, pt: number, box = { x: 36, y: 18, w: 648, h: 54 }) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Title ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>` +
  `<p:spPr>${xfrm(box.x, box.y, box.w, box.h)}</p:spPr>` +
  `<p:txBody><a:bodyPr wrap="square" anchor="ctr"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p>${r(t, pt, true, 'Cambria')}</a:p></p:txBody></p:sp>`;
const slideNumber = (id: number, n: number) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Slide Number ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldNum" sz="quarter" idx="12"/></p:nvPr></p:nvSpPr>` +
  `<p:spPr>${xfrm(648, 376, 36, 22)}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="r"/><a:fld id="{44444444-4444-4444-A444-444444444444}" type="slidenum"><a:rPr lang="en-US" sz="900"/><a:t>${n}</a:t></a:fld></a:p></p:txBody></p:sp>`;

/** 16:9 at 10 × 5.625 in (720 × 405 pt), heading font Cambria, body font Calibri. */
const presentation = (sldIdLst: string): string =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${NSDECL}>` +
  '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>' +
  sldIdLst +
  '<p:sldSz cx="9144000" cy="5143500"/><p:notesSz cx="6858000" cy="9144000"/>' +
  '<p:defaultTextStyle><a:lvl1pPr marL="0" algn="l"><a:defRPr sz="1800"><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:defaultTextStyle></p:presentation>';
const theme = DEFAULT_THEME.replace(
  '<a:majorFont><a:latin typeface="Calibri Light"/>',
  '<a:majorFont><a:latin typeface="Cambria"/>',
);

/** Card heading and sub text of the user's deck, ids `base` (card), +1 (heading), +2 (sub). */
const cardGrid = (headings: string[], subs: string[], top: number, headPt: number, subPt: number) =>
  headings
    .map((h, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = 40 + col * 166;
      const y = top + row * 126;
      const id = 10 + i * 3;
      return (
        card(id, x, y, 146, 104) +
        text(id + 1, x + 10, y + 8, 126, 29, `<a:p>${r(h, headPt, true)}</a:p>`, 'ctr') +
        text(id + 2, x + 10, y + 40, 126, 54, `<a:p>${r(subs[i]!, subPt)}</a:p>`)
      );
    })
    .join('');

export const TIGHT_HEADINGS = [
  '1  Overview',
  '2  Data Extract',
  '3  Master Upload',
  '4  SOP Run Center',
  '5  Ask MA',
  '6  Admin and Cost',
  '7  OEM Mapping',
  '8  Forecast',
];
const TIGHT_SUBS = [
  'MTD vs LM / LY / FY YoY with drafted commentary',
  'Single, bulk and segment + date lookups',
  'SOP Phases A-D as guided steps',
  'Run queries with built-in checks',
  'Questions on numbers and SOPs',
  'Run log, usage, cost alerts',
  'Review LLM asset tags',
  'ATS forecast and festival inputs',
];

/**
 * Mimics the real deck that made Make it professional look worse: 16:9 (720 × 405 pt),
 * Calibri text, Cambria titles at 18 pt, a grid of 8 cards with 12 pt bold headings in tight
 * 29 pt boxes over 11 pt sub text, and a slide number. Slide 2: four cards with 16 pt
 * headings and 13 pt body text; slide 3: three numbered points beside a picture area.
 */
export function buildTightDeck(): Uint8Array {
  const s1 =
    title(2, 'One app, eight tabs, each built on work we already run', 18) +
    cardGrid(TIGHT_HEADINGS, TIGHT_SUBS, 100, 12, 11) +
    slideNumber(60, 1);
  const s2 =
    title(2, 'Today the work depends on notebooks and Word SOPs', 18) +
    cardGrid(
      ['Master upload', 'Lookups and extracts', 'SOP checks', 'Cost'],
      [
        'Excel to notebook to SOP Phases A-D. Month-end freeze dates typed into code.',
        'Requests come to the team. Excel breaks above 10 lakh rows.',
        'Pass/fail checks sit in Word. Counts logged by hand.',
        'Spend once jumped 7x in a month and was found only after the bill.',
      ],
      150,
      16,
      13,
    ) +
    slideNumber(60, 2);
  const s3 =
    title(2, 'How the app will look: Overview', 18) +
    [0, 1, 2]
      .map((i) => {
        const y = 92 + i * 83;
        const id = 10 + i * 3;
        return (
          text(
            id,
            540,
            y,
            144,
            29,
            `<a:p>${r(['Freshness first', 'Four key numbers', 'Commentary drafted'][i]!, 14, true)}</a:p>`,
          ) +
          text(
            id + 1,
            540,
            y + 29,
            144,
            43,
            `<a:p>${r(['Data-as-of time on every tab', 'MTD, vs LM, vs LY, FY YoY', 'Agent writes it, we edit and copy'][i]!, 12)}</a:p>`,
          )
        );
      })
      .join('') +
    slideNumber(60, 3);
  return buildDeck({
    theme,
    layouts: [FOOTER_LAYOUT],
    presentation,
    slides: [{ xml: sld(s1) }, { xml: sld(s2) }, { xml: sld(s3) }],
  });
}

/** Plenty of room (13.33 × 7.5 in, big boxes): sizes should still be normalised. */
export function buildRoomyDeck(): Uint8Array {
  const body = (id: number, paras: string[], pt: number) =>
    text(id, 60, 120, 840, 380, paras.map((p) => `<a:p>${r(p, pt)}</a:p>`).join(''));
  const s1 =
    title(2, 'Quarterly review', 20, { x: 60, y: 30, w: 840, h: 70 }) +
    body(
      3,
      [
        'Revenue grew in every region this quarter, led by strong demand from new customers',
        'Margins held steady while we kept investing in the products our customers ask for',
      ],
      14,
    );
  const s2 =
    title(2, 'Next steps', 20, { x: 60, y: 30, w: 840, h: 70 }) +
    body(
      3,
      ['Open two new offices next year and hire the teams to run them from the first day'],
      14,
    );
  return buildDeck({ slides: [{ xml: sld(s1) }, { xml: sld(s2) }] });
}

/** A title that already fills its one-line box, in a deck whose type scale wants it bigger. */
export function buildLongTitleDeck(): Uint8Array {
  const s1 =
    title(2, 'Built inside Databricks, around limits we know', 20, {
      x: 36,
      y: 18,
      w: 648,
      h: 40,
    }) + text(3, 36, 70, 648, 200, `<a:p>${r('Short body text that has room.', 14)}</a:p>`);
  return buildDeck({ theme, presentation, slides: [{ xml: sld(s1) }] });
}
