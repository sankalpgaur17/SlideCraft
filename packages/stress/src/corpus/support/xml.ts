// Raw DrawingML / PresentationML snippets for shapes pptxgenjs cannot express. Positions in EMU.
import { esc } from './pkg.js';

export interface Box {
  x: number;
  y: number;
  cx: number;
  cy: number;
}

export interface XfrmOpts {
  rot?: number;
  flipH?: boolean;
  flipV?: boolean;
}

const xfrmAttrs = (o: XfrmOpts = {}): string =>
  (o.rot ? ` rot="${o.rot}"` : '') + (o.flipH ? ' flipH="1"' : '') + (o.flipV ? ' flipV="1"' : '');

export const xfrm = (b: Box, o: XfrmOpts = {}): string =>
  `<a:xfrm${xfrmAttrs(o)}><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/></a:xfrm>`;

export const solid = (hex: string): string =>
  `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
export const scheme = (val: string): string =>
  `<a:solidFill><a:schemeClr val="${val}"/></a:solidFill>`;

/** A run; `rPr` holds attributes (e.g. ' sz="1200" b="1"'), `kids` holds rPr children. */
export const r = (text: string, rPr = '', kids = '', lang = 'en-US'): string =>
  `<a:r><a:rPr lang="${lang}"${rPr} dirty="0"${kids ? `>${kids}</a:rPr>` : '/>'}<a:t>${esc(text)}</a:t></a:r>`;

export const p = (runs: string, pPr = ''): string => `<a:p>${pPr}${runs}</a:p>`;

export const txBody = (paras: string, bodyPr = 'wrap="square" rtlCol="0"', bodyKids = ''): string =>
  `<p:txBody><a:bodyPr ${bodyPr}>${bodyKids}</a:bodyPr><a:lstStyle/>${paras || '<a:p><a:endParaRPr lang="en-US"/></a:p>'}</p:txBody>`;

export interface SpOpts extends XfrmOpts {
  name?: string;
  geom?: string;
  fill?: string;
  ln?: string;
  txBox?: boolean;
  /** `<p:ph .../>` markup inside nvPr. */
  ph?: string;
  /** Raw txBody (from txBody()); omitted = no text. */
  text?: string;
  /** Extra markup inside cNvPr (e.g. hlinkClick). */
  cNvPrKids?: string;
  descr?: string;
  /** Raw spPr children appended after geometry/fill/line. */
  spPrExtra?: string;
  /** No xfrm (inherit from the layout). */
  noXfrm?: boolean;
}

export function sp(id: number, b: Box, o: SpOpts = {}): string {
  const cNvPr = `<p:cNvPr id="${id}" name="${esc(o.name ?? `Shape ${id}`)}"${o.descr !== undefined ? ` descr="${esc(o.descr)}"` : ''}${o.cNvPrKids ? `>${o.cNvPrKids}</p:cNvPr>` : '/>'}`;
  return (
    `<p:sp><p:nvSpPr>${cNvPr}<p:cNvSpPr${o.txBox ? ' txBox="1"' : ''}/><p:nvPr>${o.ph ?? ''}</p:nvPr></p:nvSpPr>` +
    `<p:spPr>${o.noXfrm ? '' : xfrm(b, o)}<a:prstGeom prst="${o.geom ?? 'rect'}"><a:avLst/></a:prstGeom>${o.fill ?? (o.ph ? '' : '<a:noFill/>')}${o.ln ?? ''}${o.spPrExtra ?? ''}</p:spPr>` +
    (o.text ?? '') +
    '</p:sp>'
  );
}

/** A plain text box with one paragraph per line. */
export const textBox = (
  id: number,
  b: Box,
  lines: string[],
  rPr = ' sz="1800"',
  o: SpOpts & { bodyPr?: string; pPr?: string } = {},
): string =>
  sp(id, b, {
    txBox: true,
    ...o,
    text: txBody(lines.map((l) => p(r(l, rPr), o.pPr ?? '')).join(''), o.bodyPr),
  });

/** A picture referencing an image relationship. */
export const pic = (
  id: number,
  b: Box,
  rid: string,
  o: XfrmOpts & { name?: string; descr?: string; srcRect?: string; geom?: string } = {},
): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${esc(o.name ?? `Picture ${id}`)}"${o.descr !== undefined ? ` descr="${esc(o.descr)}"` : ''}/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rid}"/>${o.srcRect ?? ''}<a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr>${xfrm(b, o)}<a:prstGeom prst="${o.geom ?? 'rect'}"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

/** A group; `chOff`/`chExt` default to the group's own box (identity transform). */
export const grp = (
  id: number,
  b: Box,
  children: string,
  o: XfrmOpts & { name?: string; ch?: Box } = {},
): string => {
  const ch = o.ch ?? b;
  return (
    `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="${esc(o.name ?? `Group ${id}`)}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm${xfrmAttrs(o)}><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/><a:chOff x="${ch.x}" y="${ch.y}"/><a:chExt cx="${ch.cx}" cy="${ch.cy}"/></a:xfrm></p:grpSpPr>` +
    `${children}</p:grpSp>`
  );
};

/** A connector, optionally glued to shapes. */
export const cxn = (
  id: number,
  b: Box,
  o: XfrmOpts & { geom?: string; from?: number; to?: number; colour?: string } = {},
): string =>
  `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="Connector ${id}"/><p:cNvCxnSpPr>` +
  (o.from !== undefined ? `<a:stCxn id="${o.from}" idx="3"/>` : '') +
  (o.to !== undefined ? `<a:endCxn id="${o.to}" idx="1"/>` : '') +
  `</p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(b, o)}<a:prstGeom prst="${o.geom ?? 'straightConnector1'}"><a:avLst/></a:prstGeom>` +
  `<a:ln w="19050">${solid(o.colour ?? '404040')}<a:tailEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>`;

/** A graphicFrame with arbitrary graphicData. */
export const frame = (
  id: number,
  b: Box,
  uri: string,
  data: string,
  name = `Frame ${id}`,
): string =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="${esc(name)}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  `<p:xfrm><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/></p:xfrm><a:graphic><a:graphicData uri="${uri}">${data}</a:graphicData></a:graphic></p:graphicFrame>`;

/** A table graphicFrame from cell texts. */
export function table(
  id: number,
  b: Box,
  rows: string[][],
  rPr = ' sz="1000"',
  firstRow = true,
): string {
  const cols = rows[0]?.length ?? 1;
  const colW = Math.floor(b.cx / cols);
  const rowH = Math.floor(b.cy / Math.max(1, rows.length));
  const grid = Array.from({ length: cols }, () => `<a:gridCol w="${colW}"/>`).join('');
  const body = rows
    .map(
      (row) =>
        `<a:tr h="${rowH}">` +
        row
          .map(
            (c) =>
              `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${p(r(c, rPr))}</a:txBody><a:tcPr/></a:tc>`,
          )
          .join('') +
        '</a:tr>',
    )
    .join('');
  return frame(
    id,
    b,
    'http://schemas.openxmlformats.org/drawingml/2006/table',
    `<a:tbl><a:tblPr${firstRow ? ' firstRow="1" bandRow="1"' : ''}/><a:tblGrid>${grid}</a:tblGrid>${body}</a:tbl>`,
    `Table ${id}`,
  );
}
