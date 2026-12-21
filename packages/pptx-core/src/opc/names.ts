import { ErrorCode, PptxError } from '../errors.js';

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Collapse empty and "." segments, resolve "..", never going above root. */
const collapsed = new Map<string, string>();

function collapse(path: string): string {
  // hot path (every relationship lookup): already-clean names and repeats skip the split
  const known = collapsed.get(path);
  if (known !== undefined) return known;
  const result = collapseUncached(path);
  if (collapsed.size >= 20000) collapsed.clear();
  collapsed.set(path, result);
  return result;
}

function collapseUncached(path: string): string {
  const out: string[] = [];
  for (const seg of path.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return '/' + out.join('/');
}

/**
 * THE decoding boundary: a percent-encoded name from the outside (ZIP entry name, `PartName`
 * attribute) -> part name (leading '/', decoded once). Everything past this point works with
 * decoded part names and must never decode again.
 */
export function decodePartName(encoded: string): string {
  return collapse(safeDecode(encoded));
}

/** Tidy an already-decoded part name (leading '/', no `//`, `.` or `..`). Does not decode. */
export function canonPart(partName: string): string {
  return collapse(partName);
}

/** Case-insensitive lookup key of a decoded part name. Does not decode. */
export function partKey(partName: string): string {
  return collapse(partName).toLowerCase();
}

/** Part name -> percent-encoded name (leading '/'), as used in `PartName` and ZIP entry names. */
export function encodePartName(partName: string): string {
  try {
    return collapse(partName).split('/').map(encodeURIComponent).join('/');
  } catch {
    throw new PptxError(ErrorCode.ZIP_UNSAFE_PATH, 'Part name is not valid Unicode', {
      part: partName,
    });
  }
}

/** Part name -> ZIP entry name (percent-encoded, no leading '/'). */
export function zipNameFor(partName: string): string {
  return encodePartName(partName).slice(1);
}

/** Part name of the relationships part belonging to `partName` ('/' is the package). */
export function relsPartFor(partName: string): string {
  const i = partName.lastIndexOf('/');
  const dir = partName.slice(0, i + 1);
  const file = partName.slice(i + 1);
  return `${dir}_rels/${file}.rels`;
}

/** Resolve an Internal relationship target against its source part. */
export function resolveTarget(sourcePart: string, target: string): string {
  const hash = target.indexOf('#');
  const t = safeDecode(hash >= 0 ? target.slice(0, hash) : target);
  if (t.startsWith('/')) return collapse(t);
  const dir = sourcePart.slice(0, sourcePart.lastIndexOf('/') + 1);
  return collapse(dir + t);
}
