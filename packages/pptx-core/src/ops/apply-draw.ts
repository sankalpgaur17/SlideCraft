import { ErrorCode } from '../errors.js';
import { esc } from '../create/picture-deck.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import { parseXml } from '../xml/parse.js';
import type { XmlElement } from '../xml/tree.js';
import { maxShapeId, prefixed } from './apply-chart.js';
import { fail, qname, Rec, xmlOf } from './kit.js';
import type { Applied } from './kit.js';
import type { DrawColour, DrawLine, DrawParagraph, DrawShape, Operation } from './types.js';

type AddShapes = Extract<Operation, { op: 'addShapes' }>;

/** PowerPoint's default text box insets (EMU). */
export const DEFAULT_INSETS = { l: 91440, t: 45720, r: 91440, b: 45720 } as const;

const pct = (n: number): number => Math.round(n * 1000);

/** `a:schemeClr` XML of a draw colour (with the drawing prefix `a`). */
export function colourXml(a: string, c: DrawColour): string {
  const mods =
    (c.lumMod !== undefined ? `<${a}lumMod val="${pct(c.lumMod)}"/>` : '') +
    (c.lumOff !== undefined ? `<${a}lumOff val="${pct(c.lumOff)}"/>` : '') +
    (c.alpha !== undefined ? `<${a}alpha val="${pct(c.alpha)}"/>` : '');
  return mods
    ? `<${a}schemeClr val="${esc(c.scheme)}">${mods}</${a}schemeClr>`
    : `<${a}schemeClr val="${esc(c.scheme)}"/>`;
}

const fillXml = (a: string, c: DrawColour | null | undefined): string =>
  c ? `<${a}solidFill>${colourXml(a, c)}</${a}solidFill>` : `<${a}noFill/>`;

function lineXml(a: string, l: DrawLine | null | undefined): string {
  if (!l) return `<${a}ln><${a}noFill/></${a}ln>`;
  const dash = l.dash && l.dash !== 'solid' ? `<${a}prstDash val="${l.dash}"/>` : '';
  const tail =
    l.tailEnd && l.tailEnd !== 'none' ? `<${a}tailEnd type="${l.tailEnd}" w="med" len="med"/>` : '';
  return `<${a}ln w="${Math.round(l.width)}" cap="rnd"><${a}solidFill>${colourXml(a, l.colour)}</${a}solidFill>${dash}<${a}round/>${tail}</${a}ln>`;
}

function xfrmXml(a: string, s: DrawShape): string {
  const b = s.bounds;
  const rot = s.rotation ? ` rot="${Math.round(s.rotation * 60000)}"` : '';
  const fh = s.flipH ? ' flipH="1"' : '';
  const fv = s.flipV ? ' flipV="1"' : '';
  return `<${a}xfrm${rot}${fh}${fv}><${a}off x="${b.x}" y="${b.y}"/><${a}ext cx="${b.cx}" cy="${b.cy}"/></${a}xfrm>`;
}

function geomXml(a: string, s: DrawShape): string {
  const prst = s.geometry === 'textBox' ? 'rect' : s.geometry;
  const gds = Object.entries(s.adjust ?? {})
    .map(([k, v]) => `<${a}gd name="${esc(k)}" fmla="val ${Math.round(v)}"/>`)
    .join('');
  return `<${a}prstGeom prst="${prst}"><${a}avLst${gds ? `>${gds}</${a}avLst>` : '/>'}</${a}prstGeom>`;
}

const FONT_REF = { major: 'mj', minor: 'mn' } as const;

function paragraphXml(a: string, p: DrawParagraph, lang: string): string {
  const f = FONT_REF[p.font ?? 'minor'];
  const algn = p.align ?? 'l';
  const rtl = p.rtl ? ' rtl="1"' : '';
  const after = Math.round((p.spaceAfter ?? 0) * 100);
  const pPr =
    `<${a}pPr marL="0" indent="0" algn="${algn}"${rtl}>` +
    `<${a}lnSpc><${a}spcPct val="100000"/></${a}lnSpc><${a}spcBef><${a}spcPts val="0"/></${a}spcBef>` +
    `<${a}spcAft><${a}spcPts val="${after}"/></${a}spcAft><${a}buNone/></${a}pPr>`;
  const rPr = (tag: string): string =>
    `<${a}${tag} lang="${esc(lang)}" sz="${Math.round(p.size * 100)}" b="${p.bold ? 1 : 0}" i="0" u="none" strike="noStrike" cap="none" spc="0" baseline="0" dirty="0">` +
    `<${a}solidFill>${colourXml(a, p.colour)}</${a}solidFill>` +
    `<${a}latin typeface="+${f}-lt"/><${a}ea typeface="+${f}-ea"/><${a}cs typeface="+${f}-cs"/></${a}${tag}>`;
  const runs = p.text
    .split('\n')
    .map((line) => (line === '' ? '' : `<${a}r>${rPr('rPr')}<${a}t>${esc(line)}</${a}t></${a}r>`))
    .join(`<${a}br>${rPr('rPr')}</${a}br>`);
  return `<${a}p>${pPr}${runs}${rPr('endParaRPr')}</${a}p>`;
}

function textXml(p: string, a: string, s: DrawShape): string {
  const t = s.text;
  if (!t) return '';
  const ins = t.insets ?? DEFAULT_INSETS;
  const anchor = t.anchor ?? 't';
  const lang = t.lang ?? 'en-US';
  return (
    `<${p}txBody><${a}bodyPr vert="horz" wrap="square" lIns="${ins.l}" tIns="${ins.t}" rIns="${ins.r}" bIns="${ins.b}" anchor="${anchor}" anchorCtr="0" rtlCol="0"><${a}noAutofit/></${a}bodyPr><${a}lstStyle/>` +
    t.paragraphs.map((x) => paragraphXml(a, x, lang)).join('') +
    `</${p}txBody>`
  );
}

/** XML of one drawn shape (`p:sp`, or `p:cxnSp` for a line) with `cNvPr` id `id`. */
export function shapeXml(p: string, a: string, s: DrawShape, id: number): string {
  const nv = `<${p}cNvPr id="${id}" name="${esc(s.name)}"/>`;
  if (s.geometry === 'line')
    return (
      `<${p}cxnSp><${p}nvCxnSpPr>${nv}<${p}cNvCxnSpPr/><${p}nvPr/></${p}nvCxnSpPr>` +
      `<${p}spPr>${xfrmXml(a, s)}${geomXml(a, s)}${lineXml(a, s.line)}</${p}spPr></${p}cxnSp>`
    );
  const box = s.geometry === 'textBox' ? ' txBox="1"' : '';
  return (
    `<${p}sp><${p}nvSpPr>${nv}<${p}cNvSpPr${box}/><${p}nvPr/></${p}nvSpPr>` +
    `<${p}spPr>${xfrmXml(a, s)}${geomXml(a, s)}${fillXml(a, s.fill)}${lineXml(a, s.line)}</${p}spPr>` +
    `${textXml(p, a, s)}</${p}sp>`
  );
}

/** Union of the shapes' bounds. */
export function unionBounds(shapes: readonly Pick<DrawShape, 'bounds'>[]): {
  x: number;
  y: number;
  cx: number;
  cy: number;
} {
  const x = Math.min(...shapes.map((s) => s.bounds.x));
  const y = Math.min(...shapes.map((s) => s.bounds.y));
  const r = Math.max(...shapes.map((s) => s.bounds.x + s.bounds.cx));
  const b = Math.max(...shapes.map((s) => s.bounds.y + s.bounds.cy));
  return { x, y, cx: r - x, cy: b - y };
}

export function applyAddShapes(deck: Deck, op: AddShapes): Applied {
  const part =
    op.master !== undefined ? deck.masterParts[op.master - 1] : deck.slides[op.slide - 1]?.partName;
  if (!part)
    return op.master !== undefined
      ? fail(ErrorCode.OP_INVALID, `No slide master ${op.master}`, { master: op.master })
      : fail(ErrorCode.OP_INVALID, `No slide ${op.slide}`, { slide: op.slide });
  const doc = xmlOf(deck, part);
  const v = nsView(doc);
  const cSld = v.child(doc.root, NS.P, 'cSld');
  const tree = cSld && v.child(cSld, NS.P, 'spTree');
  if (!tree) return fail(ErrorCode.OP_INVALID, `${part} has no shape tree`, { part });
  const p = prefixed(qname(v, tree, NS.P, 'x', 'p'));
  const a = prefixed(qname(v, tree, NS.A, 'x', 'a'));
  let id = maxShapeId(v, tree) + 1;
  const parts: string[] = [];
  if (op.group) {
    const u = unionBounds(op.shapes);
    const descr = op.group.altText !== undefined ? ` descr="${esc(op.group.altText)}"` : '';
    parts.push(
      `<${p}grpSp><${p}nvGrpSpPr><${p}cNvPr id="${id++}" name="${esc(op.group.name)}"${descr}/><${p}cNvGrpSpPr/><${p}nvPr/></${p}nvGrpSpPr>` +
        `<${p}grpSpPr><${a}xfrm><${a}off x="${u.x}" y="${u.y}"/><${a}ext cx="${u.cx}" cy="${u.cy}"/><${a}chOff x="${u.x}" y="${u.y}"/><${a}chExt cx="${u.cx}" cy="${u.cy}"/></${a}xfrm></${p}grpSpPr>` +
        op.shapes.map((s) => shapeXml(p, a, s, id++)).join('') +
        `</${p}grpSp>`,
    );
  } else for (const s of op.shapes) parts.push(shapeXml(p, a, s, id++));
  const decl = (pre: string, uri: string): string =>
    pre === '' ? `xmlns="${uri}"` : `xmlns:${pre.slice(0, -1)}="${uri}"`;
  const wrapper = parseXml(`<w ${decl(p, NS.P)} ${decl(a, NS.A)}>${parts.join('')}</w>`).root;
  const els = wrapper.children.filter((c): c is XmlElement => c.type === 'element');
  const rec = new Rec();
  const ext = v.child(tree, NS.P, 'extLst');
  let at = ext ? tree.children.indexOf(ext) : tree.children.length;
  for (const el of els) rec.insert(tree, el, at++);
  const what = op.group
    ? `group "${op.group.name}" of ${op.shapes.length} shapes`
    : `${op.shapes.length} shapes`;
  return {
    part,
    doc,
    el: els[0]!,
    before: els[0]!,
    beforeXml: '',
    summary: `${op.master !== undefined ? `Slide master ${op.master}` : `Slide ${op.slide}`}: added ${what}`,
    undo: rec.done(),
    targets: [],
  };
}
