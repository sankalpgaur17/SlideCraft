import { attr, canon, canonAll, imageSink, kid, kids, local } from './canon.js';
import type { RelResolver, XmlElement } from './canon.js';

/** One comparable fact of a part. `facet` is the kind of change a difference means. */
export interface Ent {
  facet: string;
  v: string;
  /** Looser value compared instead when the paragraph text at `looseOf` changed. */
  loose?: string;
  looseOf?: string;
}

export interface Flat {
  ents: Map<string, Ent>;
  /** Groups that can exist on one side only (shape, paragraph, table cell) and the facet for that. */
  anchors: Map<string, string>;
  /** Shape ids per container, in drawing order. */
  order: Map<string, string[]>;
  /** Per shape: `ph:<type>` for placeholders, else the element kind (`sp`, `pic` …). */
  meta: Map<string, string>;
}

const SEP = '\u0000';

export class Builder {
  readonly flat: Flat = { ents: new Map(), anchors: new Map(), order: new Map(), meta: new Map() };
  private readonly seen = new Map<string, number>();
  constructor(readonly rel: RelResolver) {}

  put(group: string, facet: string, v: string, extra?: Partial<Ent>): void {
    if (imageSink.length && facet !== 'picture.image') {
      const images = imageSink.splice(0).join(',');
      this.put(group, 'picture.image', images);
    }
    if (facet === 'picture.image') v = `${v}${imageSink.splice(0).join(',')}`;
    if (v === '' && !extra?.loose) return;
    const key = `${group}${SEP}${facet}`;
    const old = this.flat.ents.get(key);
    if (old) old.v += v;
    else this.flat.ents.set(key, { facet, v, ...extra });
  }

  anchor(group: string, facet: string): void {
    this.flat.anchors.set(group, facet);
  }

  uniqueKey(id: string): string {
    const n = this.seen.get(id) ?? 0;
    this.seen.set(id, n + 1);
    return n === 0 ? `s:${id}` : `s:${id}#${n}`;
  }
}

export const KEY_SEP = SEP;
/** Separator of the distinct values of a paragraph (see `looseOf`). */
export const LOOSE = '\u0001';

const sortedAttrs = (el: XmlElement): Array<[string, string]> =>
  el.attrs
    .filter(([k]) => k !== 'xmlns' && !k.startsWith('xmlns:'))
    .map(([k, v]): [string, string] => [local(k), v])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

const FILLS = new Set(['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill']);

type Buckets = Record<string, string>;

/** Splits a run-properties element (rPr, defRPr, endParaRPr) into typeface, size, colour, … */
export function runBuckets(el: XmlElement | undefined, rel: RelResolver): Buckets {
  const b: Buckets = { font: '', size: '', colour: '', style: '', lang: '', link: '' };
  if (!el) return b;
  for (const [k, v] of sortedAttrs(el)) {
    if (k === 'dirty' || k === 'err' || k === 'smtClean') continue;
    if (k === 'sz') b.size = v;
    else if (k === 'lang' || k === 'altLang') b.lang += `${k}=${v};`;
    else b.style += `${k}=${v};`;
  }
  for (const c of kids(el)) {
    const n = local(c.name);
    const s = canon(c, rel);
    if (n === 'latin' || n === 'ea' || n === 'cs' || n === 'sym') b.font += s;
    else if (FILLS.has(n) || n === 'highlight') b.colour += s;
    else if (n === 'hlinkClick' || n === 'hlinkMouseOver') b.link += s;
    else b.style += s;
  }
  return b;
}

const SPACING = new Set(['lnSpc', 'spcBef', 'spcAft']);

/** Splits paragraph properties (pPr, lvlNpPr) into alignment, indent, spacing, bullet, … */
export function paraBuckets(
  el: XmlElement | undefined,
  rel: RelResolver,
): { buckets: Buckets; defRPr?: XmlElement | undefined } {
  const b: Buckets = { align: '', indent: '', spacing: '', bullet: '', rtl: '', other: '' };
  let defRPr: XmlElement | undefined;
  if (!el) return { buckets: b };
  for (const [k, v] of sortedAttrs(el)) {
    if (k === 'algn') b.align = v;
    else if (k === 'marL' || k === 'marR' || k === 'indent' || k === 'lvl')
      b.indent += `${k}=${v};`;
    else if (k === 'rtl') b.rtl = v;
    else b.other += `${k}=${v};`;
  }
  for (const c of kids(el)) {
    const n = local(c.name);
    if (n === 'defRPr') defRPr = c;
    else if (SPACING.has(n)) b.spacing += canon(c, rel);
    else if (n === 'tabLst') b.indent += canon(c, rel);
    else if (n.startsWith('bu')) b.bullet += canon(c, rel);
    else b.other += canon(c, rel);
  }
  return { buckets: b, defRPr };
}

function putPara(b: Builder, g: string, el: XmlElement | undefined): XmlElement | undefined {
  const { buckets, defRPr } = paraBuckets(el, b.rel);
  for (const [k, v] of Object.entries(buckets)) b.put(g, `para.${k}`, v);
  return defRPr;
}

function putRun(b: Builder, g: string, el: XmlElement | undefined): void {
  const r = runBuckets(el, b.rel);
  for (const [k, v] of Object.entries(r)) b.put(g, `run.${k}`, v);
}

/** Level definitions of a list style (`lvl1pPr` … `lvl9pPr`, `defPPr`). */
export function levels(b: Builder, g: string, list: XmlElement | undefined): void {
  if (!list) return;
  for (const l of kids(list)) {
    const n = local(l.name);
    if (!/^(lvl\dpPr|defPPr)$/.test(n)) {
      b.put(g, 'other', canon(l, b.rel));
      continue;
    }
    const lg = `${g}/ls:${n}`;
    putRun(b, lg, putPara(b, lg, l));
  }
}

const BODY_INSET = new Set(['lIns', 'tIns', 'rIns', 'bIns']);
const AUTOFIT = new Set(['normAutofit', 'spAutoFit', 'noAutofit']);

function paragraph(b: Builder, g: string, p: XmlElement): void {
  b.anchor(g, 'text.content');
  const items: Array<{ text: string; r: Buckets }> = [];
  let end: XmlElement | undefined;
  let pPr: XmlElement | undefined;
  let other = '';
  for (const c of kids(p)) {
    const n = local(c.name);
    if (n === 'pPr') pPr = c;
    else if (n === 'endParaRPr') end = c;
    else if (n === 'r' || n === 'br' || n === 'fld') {
      let text = '';
      if (n === 'br') text = '\n';
      else if (n === 'fld') text = `{fld:${attr(c, 'type') ?? ''}}`;
      else
        for (const t of kids(c))
          if (local(t.name) === 't')
            for (const x of t.children)
              if (x.type === 'text' || x.type === 'cdata') text += x.value;
      items.push({ text, r: runBuckets(kid(c, 'rPr'), b.rel) });
    } else other += canon(c, b.rel);
  }
  const full = items.map((i) => i.text).join('');
  b.put(g, 'text.content', full);
  // `put` skips empty values; an empty paragraph still needs its anchor, which is registered above.
  const defRPr = putPara(b, g, pPr);
  b.put(g, 'para.other', other);
  putRun(b, `${g}/pdef`, defRPr);
  putRun(b, `${g}/end`, end);
  const textKey = `${g}${SEP}text.content`;
  for (const name of ['font', 'size', 'colour', 'style', 'lang', 'link']) {
    const segs: string[] = [];
    let last: string | undefined;
    let run = 0;
    const set = new Set<string>();
    for (const it of items) {
      const len = [...it.text].length;
      if (len === 0) continue;
      const val = it.r[name]!;
      set.add(val === '' ? '\u00b7' : val);
      if (val === last) run += len;
      else {
        if (last !== undefined) segs.push(`${run}:${last}`);
        last = val;
        run = len;
      }
    }
    if (last !== undefined) segs.push(`${run}:${last}`);
    const v = set.size === 1 && set.has('\u00b7') ? '' : segs.join('|');
    b.put(g, `run.${name}`, v, { loose: [...set].sort().join(LOOSE), looseOf: textKey });
  }
}

/** A text body (`txBody`): body settings, list style levels, paragraphs. */
export function textBody(b: Builder, g: string, tx: XmlElement): void {
  for (const c of kids(tx)) {
    const n = local(c.name);
    if (n === 'bodyPr') {
      let insets = '';
      let props = '';
      for (const [k, v] of sortedAttrs(c)) {
        if (BODY_INSET.has(k)) insets += `${k}=${v};`;
        else props += `${k}=${v};`;
      }
      let autofit = '';
      for (const f of kids(c)) {
        if (AUTOFIT.has(local(f.name))) autofit += canon(f, b.rel);
        else props += canon(f, b.rel);
      }
      b.put(g, 'body.insets', insets);
      b.put(g, 'body.autofit', autofit);
      b.put(g, 'body.props', props);
    } else if (n === 'lstStyle') levels(b, g, c);
    else if (n === 'p') {
      // handled below to keep paragraph indexes stable
    } else b.put(g, 'other', canon(c, b.rel));
  }
  let i = 0;
  for (const p of kids(tx)) if (local(p.name) === 'p') paragraph(b, `${g}/p${i++}`, p);
}

function xfrm(b: Builder, g: string, x: XmlElement | undefined): void {
  if (!x) return;
  const off = kid(x, 'off');
  const ext = kid(x, 'ext');
  b.put(g, 'shape.move', off ? `${attr(off, 'x')},${attr(off, 'y')}` : '');
  const size = [
    ext ? `${attr(ext, 'cx')},${attr(ext, 'cy')}` : '',
    kid(x, 'chOff') ? canon(kid(x, 'chOff')!, b.rel) : '',
    kid(x, 'chExt') ? canon(kid(x, 'chExt')!, b.rel) : '',
  ].join('|');
  b.put(g, 'shape.resize', size === '||' ? '' : size);
  b.put(
    g,
    'shape.rotate',
    `${attr(x, 'rot') ?? ''},${attr(x, 'flipH') ?? ''},${attr(x, 'flipV') ?? ''}`.replace(
      /^,,$/,
      '',
    ),
  );
}

function shapeProps(b: Builder, g: string, sp: XmlElement | undefined): void {
  if (!sp) return;
  xfrm(b, g, kid(sp, 'xfrm'));
  let attrs = '';
  for (const [k, v] of sortedAttrs(sp)) attrs += `${k}=${v};`;
  b.put(g, 'shape.style', attrs);
  const acc: Record<string, string> = {};
  const add = (f: string, s: string): void => {
    acc[f] = (acc[f] ?? '') + s;
  };
  for (const c of kids(sp)) {
    const n = local(c.name);
    const s = canon(c, b.rel);
    if (n === 'xfrm') continue;
    if (n === 'prstGeom' || n === 'custGeom') add('shape.geometry', s);
    else if (n === 'blipFill') {
      // a picture used as a fill: its crop is a crop, the rest is the fill
      const crop = kids(c).filter((x) => local(x.name) === 'srcRect');
      add('picture.crop', canonAll(crop, b.rel));
      add(
        'shape.fill',
        canon({ ...c, children: c.children.filter((x) => !crop.includes(x as never)) }, b.rel),
      );
    } else if (FILLS.has(n)) add('shape.fill', s);
    else if (n === 'ln') add('shape.line', s);
    else if (n === 'effectLst' || n === 'effectDag' || n === 'scene3d' || n === 'sp3d')
      add('shape.effects', s);
    else add('shape.style', s);
  }
  for (const [f, v] of Object.entries(acc)) b.put(g, f, v);
}

function table(b: Builder, g: string, tbl: XmlElement): void {
  const tblPr = kid(tbl, 'tblPr');
  b.put(g, 'table.style', tblPr ? canon(tblPr, b.rel) : '');
  const grid = kid(tbl, 'tblGrid');
  b.put(g, 'table.size', grid ? canon(grid, b.rel) : '');
  let r = 0;
  for (const tr of kids(tbl)) {
    if (local(tr.name) !== 'tr') continue;
    b.put(`${g}/r${r}`, 'table.size', attr(tr, 'h') ?? '');
    let c = 0;
    for (const tc of kids(tr)) {
      if (local(tc.name) !== 'tc') continue;
      const cg = `${g}/r${r}c${c}`;
      b.anchor(cg, 'table.structure');
      b.put(
        cg,
        'table.structure',
        sortedAttrs(tc)
          .map(([k, v]) => `${k}=${v}`)
          .join(';'),
      );
      const pr = kid(tc, 'tcPr');
      b.put(cg, 'table.cell', pr ? canon(pr, b.rel) : '');
      const tx = kid(tc, 'txBody');
      if (tx) textBody(b, cg, tx);
      c++;
    }
    r++;
  }
}

function picture(b: Builder, g: string, bf: XmlElement): void {
  for (const c of kids(bf)) {
    const n = local(c.name);
    if (n === 'blip') {
      const a = { ...c, children: [] as XmlElement['children'] };
      b.put(g, 'picture.image', canon(a, b.rel));
      b.put(g, 'picture.effects', canonAll(kids(c), b.rel));
    } else if (n === 'srcRect') b.put(g, 'picture.crop', canon(c, b.rel));
    else if (n === 'stretch' || n === 'tile') b.put(g, 'picture.fit', canon(c, b.rel));
    else b.put(g, 'picture.other', canon(c, b.rel));
  }
  let at = '';
  for (const [k, v] of sortedAttrs(bf)) at += `${k}=${v};`;
  b.put(g, 'picture.other', at);
}

/** Draws the children of a shape tree or group, recording drawing order. */
export function shapes(b: Builder, container: string, parent: XmlElement): void {
  const ids: string[] = [];
  for (const el of kids(parent)) {
    const n = local(el.name);
    if (
      !['sp', 'pic', 'cxnSp', 'graphicFrame', 'grpSp', 'contentPart', 'AlternateContent'].includes(
        n,
      )
    )
      continue;
    if (n === 'AlternateContent') {
      // Choice and Fallback hold the same shapes twice: each branch is read like a shape tree
      let i = 0;
      for (const branch of kids(el)) {
        const bk = `${container}~${i++}${local(branch.name)}`;
        b.put(`alt:${bk}`, 'shape.other', canon({ ...branch, children: [] }, b.rel));
        shapes(b, bk, branch);
      }
      continue;
    }
    const nv = kids(el).find((c) => local(c.name).startsWith('nv'));
    const cNvPr = kid(nv, 'cNvPr');
    const key = b.uniqueKey(attr(cNvPr, 'id') ?? `n${ids.length}`);
    ids.push(key);
    b.anchor(key, 'shape.added');
    b.put(key, 'shape.exists', n);
    if (!b.flat.meta.has(key)) b.flat.meta.set(key, n);
    b.put(key, 'shape.name', attr(cNvPr, 'name') ?? '');
    b.put(
      key,
      'shape.alt',
      `${attr(cNvPr, 'descr') ?? ''}|${attr(cNvPr, 'title') ?? ''}`.replace(/^\|$/, ''),
    );
    b.put(key, 'shape.hidden', attr(cNvPr, 'hidden') ?? '');
    for (const c of cNvPr ? kids(cNvPr) : []) {
      const cn = local(c.name);
      if (cn === 'hlinkClick' || cn === 'hlinkHover') b.put(key, 'shape.link', canon(c, b.rel));
      else if (cn === 'extLst') b.put(key, 'shape.alt', canon(c, b.rel));
      else b.put(key, 'shape.other', canon(c, b.rel));
    }
    for (const c of nv ? kids(nv) : []) {
      const cn = local(c.name);
      if (cn === 'cNvPr') continue;
      if (cn === 'nvPr') {
        const ph = kid(c, 'ph');
        b.put(key, 'shape.placeholder', ph ? canon(ph, b.rel) : '');
        if (ph) b.flat.meta.set(key, `ph:${attr(ph, 'type') ?? 'body'}`);
        b.put(
          key,
          'shape.other',
          canonAll(
            kids(c).filter((x) => local(x.name) !== 'ph'),
            b.rel,
          ),
        );
      } else b.put(key, 'shape.other', canon(c, b.rel));
    }
    for (const c of kids(el)) {
      const cn = local(c.name);
      if (c === nv) continue;
      if (cn === 'spPr' || cn === 'grpSpPr') shapeProps(b, key, c);
      else if (cn === 'style') b.put(key, 'shape.style', canon(c, b.rel));
      else if (cn === 'txBody') textBody(b, key, c);
      else if (cn === 'blipFill' && n === 'pic') picture(b, key, c);
      else if (cn === 'xfrm') xfrm(b, key, c);
      else if (cn === 'graphic') {
        const data = kid(c, 'graphicData');
        const tbl = kid(data, 'tbl');
        if (tbl) table(b, key, tbl);
        else b.put(key, 'shape.content', canon(c, b.rel));
      } else if (
        cn === 'sp' ||
        cn === 'pic' ||
        cn === 'grpSp' ||
        cn === 'cxnSp' ||
        cn === 'graphicFrame'
      ) {
        // children of a group are handled below
      } else b.put(key, 'shape.other', canon(c, b.rel));
    }
    if (n === 'grpSp') shapes(b, key, el);
  }
  b.flat.order.set(container, ids);
}
