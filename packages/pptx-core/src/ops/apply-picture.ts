import { ErrorCode } from '../errors.js';
import { addPart, addRelationship, dropPart, removeRelationship } from '../internal.js';
import { esc } from '../create/picture-deck.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import { relativeTarget } from '../structure/media.js';
import { fromBase64 } from '../util/base64.js';
import { parseXml } from '../xml/parse.js';
import type { XmlElement } from '../xml/tree.js';
import { freeName, maxShapeId, prefixed } from './apply-chart.js';
import { fail, qname, Rec, xmlOf } from './kit.js';
import type { Applied, UndoStep } from './kit.js';
import type { Operation } from './types.js';

type AddPicture = Extract<Operation, { op: 'addPicture' }>;

export const IMAGE_REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const R_NS = NS.R;
const EXT: Record<AddPicture['image']['contentType'], string> = {
  'image/jpeg': '.jpeg',
  'image/png': '.png',
};

/** `l`, `t`, `r`, `b` attributes of a crop, zeros left out. */
const cropAttrs = (c: NonNullable<AddPicture['srcRect']>): string =>
  (['l', 't', 'r', 'b'] as const)
    .filter((k) => c[k] !== 0)
    .map((k) => ` ${k}="${c[k]}"`)
    .join('');

/**
 * Adds a picture on top of a slide: the image as a new media part, an image relationship from
 * the slide and a `p:pic` (aspect locked, stretched into its box after the crop) with alt text.
 */
export function applyAddPicture(deck: Deck, op: AddPicture): Applied {
  const slide = deck.slides[op.slide - 1];
  if (!slide) return fail(ErrorCode.OP_INVALID, `No slide ${op.slide}`, { slide: op.slide });
  const part = slide.partName;
  const doc = xmlOf(deck, part);
  const v = nsView(doc);
  const cSld = v.child(doc.root, NS.P, 'cSld');
  const tree = cSld && v.child(cSld, NS.P, 'spTree');
  if (!tree) return fail(ErrorCode.OP_INVALID, `Slide ${op.slide} has no shape tree`, { part });
  const bytes = fromBase64(op.image.data);
  if (!bytes) return fail(ErrorCode.OP_INVALID, 'Picture data is not base64', { part });
  const pkg = deck.pkg;

  const id = maxShapeId(v, tree) + 1;
  const media = freeName(deck, '/ppt/media/image', EXT[op.image.contentType]);
  const p = prefixed(qname(v, tree, NS.P, 'x', 'p'));
  const a = prefixed(qname(v, tree, NS.A, 'x', 'a'));
  const name = op.name ?? `Picture ${id - 1}`;
  const b = op.bounds;
  const crop = op.srcRect ? cropAttrs(op.srcRect) : '';
  const decl = (pre: string, uri: string): string =>
    pre === '' ? `xmlns="${uri}"` : `xmlns:${pre.slice(0, -1)}="${uri}"`;
  const relId = 'rIdPicturePlaceholder';
  const picXml =
    `<w ${decl(p, NS.P)} ${decl(a, NS.A)} xmlns:r="${R_NS}">` +
    `<${p}pic><${p}nvPicPr><${p}cNvPr id="${id}" name="${esc(name)}" descr="${esc(op.altText)}"/>` +
    `<${p}cNvPicPr><${a}picLocks noChangeAspect="1"/></${p}cNvPicPr><${p}nvPr/></${p}nvPicPr>` +
    `<${p}blipFill><${a}blip r:embed="${relId}"/>${crop ? `<${a}srcRect${crop}/>` : ''}<${a}stretch><${a}fillRect/></${a}stretch></${p}blipFill>` +
    `<${p}spPr><${a}xfrm><${a}off x="${b.x}" y="${b.y}"/><${a}ext cx="${b.cx}" cy="${b.cy}"/></${a}xfrm>` +
    `<${a}prstGeom prst="rect"><${a}avLst/></${a}prstGeom></${p}spPr></${p}pic></w>`;
  const pic = parseXml(picXml).root.children.find((c): c is XmlElement => c.type === 'element')!;

  addPart(pkg, media, bytes, op.image.contentType);
  const rel = addRelationship(pkg, part, IMAGE_REL, relativeTarget(part, media));
  const fixRel = (el: XmlElement): void => {
    el.attrs = el.attrs.map(([k, val]) => [k, val === relId ? rel : val]);
    for (const c of el.children) if (c.type === 'element') fixRel(c);
  };
  fixRel(pic);

  const rec = new Rec();
  const ext = v.child(tree, NS.P, 'extLst');
  rec.insert(tree, pic, ext ? tree.children.indexOf(ext) : tree.children.length);
  const pkgStep: UndoStep = {
    kind: 'package',
    anchors: [pic],
    run: () => {
      removeRelationship(pkg, part, rel);
      dropPart(pkg, media);
    },
  };
  return {
    part,
    doc,
    el: pic,
    before: pic,
    beforeXml: '',
    summary: `Slide ${op.slide}: picture added (${name})`,
    undo: { kind: 'multi', steps: [...rec.steps, pkgStep] },
    targets: [],
    notes: [`Media part ${media}`],
  };
}
