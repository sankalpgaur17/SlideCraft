import { ErrorCode } from '../errors.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import type { XmlElement } from '../xml/tree.js';
import { cloneElement, el, fail, Rec, xmlOf } from './kit.js';
import type { Applied } from './kit.js';
import type { Operation } from './types.js';

export function applyThemeColours(
  deck: Deck,
  op: Extract<Operation, { op: 'setThemeColours' }>,
): Applied {
  const doc = xmlOf(deck, op.theme);
  const ns = nsView(doc);
  let scheme: XmlElement | undefined = ns.is(doc.root, NS.A, 'theme') ? doc.root : undefined;
  for (const local of ['themeElements', 'clrScheme'])
    scheme = scheme && ns.child(scheme, NS.A, local);
  if (!scheme)
    return fail(ErrorCode.OP_TARGET_NOT_FOUND, `Theme ${op.theme} has no colour scheme`, {
      part: op.theme,
    });
  const before = cloneElement(scheme);
  const rec = new Rec();
  const changes: string[] = [];
  for (const [name, hex] of Object.entries(op.colours)) {
    const slot = ns.child(scheme, NS.A, name);
    if (!slot)
      fail(ErrorCode.OP_TARGET_NOT_FOUND, `Theme ${op.theme} has no ${name} colour`, {
        part: op.theme,
        name,
      });
    const old = ns.children(slot!)[0];
    const oldHex = old && (ns.attr(old, 'lastClr') ?? ns.attr(old, 'val'));
    rec.setChildren(slot!, [el(slot!, 'srgbClr', [['val', hex!.toUpperCase()]])]);
    changes.push(`${name} ${oldHex ? `#${oldHex}` : '?'} → #${hex!.toUpperCase()}`);
  }
  return {
    part: op.theme,
    doc,
    el: scheme,
    before,
    summary: `Theme colours: ${changes.join(', ')}`,
    undo: rec.done(),
    targets: [],
  };
}
