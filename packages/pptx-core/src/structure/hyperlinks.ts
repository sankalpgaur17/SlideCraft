import type { PptxPackage } from '../package.js';
import {
  isSlideLike,
  partsOfType,
  pruneUnreachable,
  relAttrs,
  removeElements,
  removeRels,
  STRUCT_REL,
} from './common.js';
import { NS } from '../model/ns.js';

export interface RemoveHyperlinksOptions {
  /** Keep links that jump to another slide or run a show action (next slide, end show …). Default true. */
  keepSlideJumps?: boolean;
}

export interface RemoveHyperlinksResult {
  removed: number;
  /** Links kept (slide jumps and show actions, media actions are never counted). */
  kept: number;
}

const LINK_LOCALS = new Set(['hlinkClick', 'hlinkHover', 'hlinkMouseOver']);
/** Actions that are not links: media playback and "no action" placeholders. */
const NOT_A_LINK = /^ppaction:\/\/(media|noaction)/i;

/**
 * Removes hyperlinks (text and shape links) from slides, layouts, masters and notes. Links to
 * web pages, files and e-mail always go; slide jumps and show actions stay unless asked.
 */
export function removeHyperlinks(
  pkg: PptxPackage,
  options: RemoveHyperlinksOptions = {},
): RemoveHyperlinksResult {
  const keepJumps = options.keepSlideJumps ?? true;
  let removed = 0;
  let kept = 0;
  for (const part of partsOfType(pkg, isSlideLike)) {
    const rels = pkg.relationships(part);
    const r = removeElements(pkg, part, (v, el) => {
      if (v.uri(el) !== NS.A || !LINK_LOCALS.has(v.local(el))) return false;
      const action = v.attr(el, 'action') ?? '';
      const id = relAttrs(v, el)[0] ?? '';
      const rel = id === '' ? undefined : rels.find((x) => x.id === id);
      if (NOT_A_LINK.test(action) && !rel) return false;
      const jump =
        rel !== undefined
          ? rel.targetMode !== 'External' && rel.type === STRUCT_REL.slide
          : action.toLowerCase().startsWith('ppaction://');
      if (jump && keepJumps) {
        kept++;
        return false;
      }
      if (!rel && !jump) return false; // a link without a target or action: nothing to remove
      return true;
    });
    removed += r.removed;
    removeRels(pkg, part, r.orphanIds);
  }
  if (removed > 0) pruneUnreachable(pkg);
  return { removed, kept };
}
