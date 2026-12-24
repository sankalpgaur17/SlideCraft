import { attr, canon, canonAll, imageSink, kid, kids, local } from './canon.js';
import type { RelResolver, XmlElement } from './canon.js';
import { Builder, levels, shapes, textBody } from './model.js';
import type { Flat } from './model.js';

/** Where a change sits; the first part of every facet name. */
export type Location =
  | 'slide'
  | 'layout'
  | 'master'
  | 'notes'
  | 'notesMaster'
  | 'handoutMaster'
  | 'presentation'
  | 'theme';

const SHAPE_ROOTS: Record<string, Location> = {
  sld: 'slide',
  sldLayout: 'layout',
  sldMaster: 'master',
  notes: 'notes',
  notesMaster: 'notesMaster',
  handoutMaster: 'handoutMaster',
};

export const locationOf = (root: XmlElement): Location | undefined => {
  const n = local(root.name);
  if (SHAPE_ROOTS[n]) return SHAPE_ROOTS[n];
  if (n === 'presentation') return 'presentation';
  if (n === 'theme') return 'theme';
  return undefined;
};

const sortedAttr = (el: XmlElement): string =>
  el.attrs
    .filter(([k]) => k !== 'xmlns' && !k.startsWith('xmlns:'))
    .map(([k, v]) => `${local(k)}=${v}`)
    .sort()
    .join(';');

function shapePart(b: Builder, loc: Location, root: XmlElement): void {
  const g = 'root';
  b.put(g, 'hidden', attr(root, 'show') ?? '');
  b.put(
    g,
    'other',
    root.attrs
      .filter(([k]) => k !== 'show' && k !== 'xmlns' && !k.startsWith('xmlns:'))
      .map(([k, v]) => `${local(k)}=${v}`)
      .sort()
      .join(';'),
  );
  for (const c of kids(root)) {
    const n = local(c.name);
    if (n === 'cSld') {
      b.put(g, 'other', attr(c, 'name') ?? '');
      for (const x of kids(c)) {
        const xn = local(x.name);
        if (xn === 'bg') b.put(g, 'background', canon(x, b.rel));
        else if (xn === 'spTree') {
          for (const y of kids(x)) {
            const yn = local(y.name);
            if (yn === 'nvGrpSpPr') b.put(g, 'other', canon(y, b.rel));
            else if (yn === 'grpSpPr') b.put(g, 'other', canon(y, b.rel));
          }
          shapes(b, 'tree', x);
        } else b.put(g, 'other', canon(x, b.rel));
      }
    } else if (n === 'clrMap' || n === 'clrMapOvr') b.put(g, 'colourMap', canon(c, b.rel));
    else if (n === 'transition') b.put(g, 'transition', canon(c, b.rel));
    else if (n === 'timing') b.put(g, 'animation', canon(c, b.rel));
    else if (n === 'AlternateContent') {
      const s = canon(c, b.rel);
      b.put(
        g,
        /<transition[ >]/.test(s) ? 'transition' : /<timing[ >]/.test(s) ? 'animation' : 'other',
        s,
      );
    } else if (n === 'txStyles') {
      for (const st of kids(c)) levels(b, `tx:${local(st.name)}`, st);
    } else if (n === 'notesStyle') levels(b, 'tx:notes', c);
    else if (n === 'hf') b.put(g, 'headerFooter', canon(c, b.rel));
    else if (n === 'sldLayoutIdLst') b.put(g, 'layouts', canon(c, b.rel));
    else b.put(g, 'other', canon(c, b.rel));
  }
  void loc;
}

function presentationPart(b: Builder, root: XmlElement): void {
  const g = 'root';
  b.put(g, 'other', sortedAttr(root));
  for (const c of kids(root)) {
    const n = local(c.name);
    if (n === 'sldSz' || n === 'notesSz') b.put(g, 'slideSize', canon(c, b.rel));
    else if (n === 'defaultTextStyle') levels(b, 'tx:default', c);
    else if (n === 'sldIdLst') b.put(g, 'slides', canon(c, b.rel));
    else if (n === 'sldMasterIdLst' || n === 'notesMasterIdLst' || n === 'handoutMasterIdLst')
      b.put(g, 'masters', canon(c, b.rel));
    else if (n === 'extLst') {
      for (const e of kids(c)) {
        const s = canon(e, b.rel);
        b.put(g, /sectionLst/.test(s) ? 'sections' : 'other', s);
      }
    } else b.put(g, 'other', canon(c, b.rel));
  }
}

function themePart(b: Builder, root: XmlElement): void {
  const g = 'root';
  b.put(g, 'other', sortedAttr(root));
  for (const c of kids(root)) {
    if (local(c.name) !== 'themeElements') {
      b.put(g, 'other', canon(c, b.rel));
      continue;
    }
    b.put(g, 'other', sortedAttr(c));
    for (const e of kids(c)) {
      const n = local(e.name);
      b.put(
        g,
        n === 'clrScheme'
          ? 'colours'
          : n === 'fontScheme'
            ? 'fonts'
            : n === 'fmtScheme'
              ? 'format'
              : 'other',
        canon(e, b.rel),
      );
    }
  }
}

/** Relationship types that tie a part into the deck's structure (media targets show up as pictures). */
const STRUCTURAL_REL =
  /\/(slideLayout|slideMaster|theme|notesSlide|notesMaster|slide|handoutMaster)$/;

export function flattenPart(
  root: XmlElement,
  rel: RelResolver,
  structuralRels: string[],
): { loc: Location; flat: Flat } | undefined {
  const loc = locationOf(root);
  if (!loc) return undefined;
  imageSink.length = 0;
  const b = new Builder(rel);
  if (loc === 'presentation') presentationPart(b, root);
  else if (loc === 'theme') themePart(b, root);
  else shapePart(b, loc, root);
  b.put('root', 'relation', [...structuralRels].sort().join(';'));
  return { loc, flat: b.flat };
}

export const isStructuralRel = (type: string): boolean => STRUCTURAL_REL.test(type);

// re-exported for the diff
export { canonAll, kid, textBody };
