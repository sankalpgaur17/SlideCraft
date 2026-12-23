import { ErrorCode } from '../errors.js';
import {
  addPart,
  addRelationship,
  dropPart,
  removeRelationship,
  setPartBytes,
} from '../internal.js';
import { esc } from '../create/picture-deck.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import { relativeTarget } from '../structure/media.js';
import { parseXml } from '../xml/parse.js';
import type { XmlElement } from '../xml/tree.js';
import { freeName, maxShapeId, prefixed } from './apply-chart.js';
import { fail, qname, Rec, xmlOf } from './kit.js';
import type { Applied, UndoStep } from './kit.js';
import type { Operation } from './types.js';

type AddPicture = Extract<Operation, { op: 'addPicture' }>;

const IMAGE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
/** Media parts this module added, by picture (so one picture added many times is stored once). */
const created = new WeakMap<object, Map<string, string>>();

function sample(b: Uint8Array): string {
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(b.length / 4096));
  for (let i = 0; i < b.length; i += step) h = Math.imul(h ^ b[i]!, 0x01000193);
  return (h >>> 0).toString(16);
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);

const EXT = { 'image/png': '.png', 'image/jpeg': '.jpeg' } as const;

/** Adds a picture shape (`p:pic`) with its media part and relationship to a slide or a master. */
export function applyAddPicture(deck: Deck, op: AddPicture): Applied {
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
  const pkg = deck.pkg;
  const id = maxShapeId(v, tree) + 1;
  const p = prefixed(qname(v, tree, NS.P, 'x', 'p'));
  const a = prefixed(qname(v, tree, NS.A, 'x', 'a'));
  const decl = (pre: string, uri: string): string =>
    pre === '' ? `xmlns="${uri}"` : `xmlns:${pre.slice(0, -1)}="${uri}"`;
  const b = op.bounds;
  const alpha =
    op.opacity !== undefined && op.opacity < 100
      ? `<${a}alphaModFix amt="${Math.round(op.opacity * 1000)}"/>`
      : '';
  const xml =
    `<w ${decl(p, NS.P)} ${decl(a, NS.A)} xmlns:r="${NS.R}">` +
    `<${p}pic><${p}nvPicPr><${p}cNvPr id="${id}" name="${esc(op.name)}" descr="${esc(op.altText)}"/>` +
    `<${p}cNvPicPr><${a}picLocks noChangeAspect="1"/></${p}cNvPicPr><${p}nvPr/></${p}nvPicPr>` +
    `<${p}blipFill><${a}blip r:embed="rIdPicturePlaceholder">${alpha}</${a}blip><${a}stretch><${a}fillRect/></${a}stretch></${p}blipFill>` +
    `<${p}spPr><${a}xfrm><${a}off x="${b.x}" y="${b.y}"/><${a}ext cx="${b.cx}" cy="${b.cy}"/></${a}xfrm>` +
    `<${a}prstGeom prst="rect"><${a}avLst/></${a}prstGeom></${p}spPr></${p}pic></w>`;
  const pic = parseXml(xml).root.children.find((c): c is XmlElement => c.type === 'element')!;

  // the same picture added again (a logo on every slide) shares one media part
  const key = `${op.image.contentType}:${op.image.bytes.length}:${sample(op.image.bytes)}`;
  const known = created.get(pkg)?.get(key);
  const reuse =
    known !== undefined && pkg.hasPart(known) && sameBytes(pkg.getBytes(known), op.image.bytes);
  const media = reuse ? known : freeName(deck, '/ppt/media/image', EXT[op.image.contentType]);
  if (!reuse) {
    addPart(pkg, media, new Uint8Array(0), op.image.contentType);
    setPartBytes(pkg, media, op.image.bytes);
    let map = created.get(pkg);
    if (!map) created.set(pkg, (map = new Map()));
    map.set(key, media);
  }
  const rel = addRelationship(pkg, part, IMAGE_REL, relativeTarget(part, media));
  const blip = findBlip(pic);
  if (blip) blip.attrs = blip.attrs.map(([k, val]) => [k, k === 'r:embed' ? rel : val]);

  const rec = new Rec();
  const ext = v.child(tree, NS.P, 'extLst');
  rec.insert(tree, pic, ext ? tree.children.indexOf(ext) : tree.children.length);
  const pkgStep: UndoStep = {
    kind: 'package',
    anchors: [pic],
    run: () => {
      removeRelationship(pkg, part, rel);
      if (!reuse) {
        dropPart(pkg, media);
        created.get(pkg)?.delete(key);
      }
    },
  };
  const undo: UndoStep = { kind: 'multi', steps: [...rec.steps, pkgStep] };
  return {
    part,
    doc,
    el: pic,
    before: pic,
    beforeXml: '',
    summary: `${op.master !== undefined ? `Slide master ${op.master}` : `Slide ${op.slide}`}: picture "${op.name}" added`,
    undo,
    targets: [],
    notes: [`Image part ${media}${reuse ? ' (shared)' : ''}`],
  };
}

function findBlip(el: XmlElement): XmlElement | undefined {
  for (const c of el.children) {
    if (c.type !== 'element') continue;
    if (c.name.endsWith('blip') && c.name.split(':').pop() === 'blip') return c;
    const hit = findBlip(c);
    if (hit) return hit;
  }
  return undefined;
}
