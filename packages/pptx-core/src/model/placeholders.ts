import type { DeckWarning, Placeholder, PlaceholderType, Shape, Slide } from './types.js';

export type MasterTextStyle = 'titleStyle' | 'bodyStyle' | 'otherStyle';

const OWN_TYPE = new Set<PlaceholderType>(['dt', 'ftr', 'sldNum', 'hdr', 'sldImg']);

/** Placeholder class used for master matching: title types, own types, everything else body. */
function masterClass(t: PlaceholderType): PlaceholderType {
  if (t === 'title' || t === 'ctrTitle') return 'title';
  if (OWN_TYPE.has(t)) return t;
  return 'body';
}

/**
 * Slide-to-layout type equivalence, tried after an exact type match: a missing type (reported as
 * `obj`) counts as body (ruling S1) and `ctrTitle` as title.
 */
const slideClass = (t: PlaceholderType): PlaceholderType =>
  t === 'obj' ? 'body' : t === 'ctrTitle' ? 'title' : t;

function placeholders(shapes: readonly Shape[], out: Shape[] = []): Shape[] {
  for (const s of shapes) {
    if (s.placeholder) out.push(s);
    if (s.children.length) placeholders(s.children, out);
  }
  return out;
}

/**
 * Spec §4.6: slide placeholder to layout placeholder — by `idx` when both have one, otherwise by
 * type (exact type first, then with `obj` counted as body). Null when nothing matches.
 */
export function matchLayoutPlaceholder(
  slidePh: Placeholder,
  layoutShapes: readonly Shape[],
): Shape | null {
  const cands = placeholders(layoutShapes);
  if (slidePh.idx !== null) {
    const byIdx = cands.find((s) => s.placeholder!.idx === slidePh.idx);
    if (byIdx) return byIdx;
  }
  const typed = cands.filter((s) => slidePh.idx === null || s.placeholder!.idx === null);
  return (
    typed.find((s) => s.placeholder!.type === slidePh.type) ??
    typed.find((s) => slideClass(s.placeholder!.type) === slideClass(slidePh.type)) ??
    null
  );
}

/**
 * Spec §4.6: layout placeholder to master placeholder — by type, with `ctrTitle` as `title` and
 * every content type (`subTitle`, `obj`, `body`, `pic`, `tbl`, …) as `body`; `dt`, `ftr`, `sldNum`
 * and `hdr` only match their own type.
 */
export function matchMasterPlaceholder(
  layoutPh: Placeholder,
  masterShapes: readonly Shape[],
): Shape | null {
  const want = masterClass(layoutPh.type);
  return placeholders(masterShapes).find((s) => masterClass(s.placeholder!.type) === want) ?? null;
}

/** Which master `p:txStyles` list applies to a placeholder type. */
export function masterStyleFor(t: PlaceholderType): MasterTextStyle {
  const c = masterClass(t);
  return c === 'title' ? 'titleStyle' : c === 'body' ? 'bodyStyle' : 'otherStyle';
}

export interface PlaceholderChain {
  layout: Shape | null;
  master: Shape | null;
}

const describe = (ph: Placeholder): string =>
  `${ph.type}${ph.idx === null ? '' : ` idx=${ph.idx}`}`;

/**
 * Layout and master placeholders a slide placeholder inherits from (spec §4.6). Raises
 * PLACEHOLDER_UNMATCHED when a step has no counterpart; an unmatched layout step skips the master
 * placeholder too (text then falls through to the master text styles).
 */
export function findPlaceholderChain(
  shape: Shape,
  slide: Slide,
  partShapes: (part: string) => readonly Shape[],
  warn: (w: DeckWarning) => void,
): PlaceholderChain {
  const ph = shape.placeholder!;
  let layout: Shape | null = null;
  let master: Shape | null = null;
  if (slide.layoutPart) {
    layout = matchLayoutPlaceholder(ph, partShapes(slide.layoutPart));
    if (!layout)
      warn({
        code: 'PLACEHOLDER_UNMATCHED',
        part: slide.partName,
        detail: `Placeholder ${describe(ph)} of shape ${shape.id} has no layout counterpart`,
      });
  }
  if (layout && slide.masterPart) {
    const lph = layout.placeholder!;
    master = matchMasterPlaceholder(lph, partShapes(slide.masterPart));
    if (!master)
      warn({
        code: 'PLACEHOLDER_UNMATCHED',
        part: slide.layoutPart!,
        detail: `Layout placeholder ${describe(lph)} has no master counterpart`,
      });
  }
  return { layout, master };
}
