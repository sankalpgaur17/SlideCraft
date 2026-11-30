function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Collapse empty and "." segments, resolve "..", never going above root. */
function collapse(path: string): string {
  const out: string[] = [];
  for (const seg of path.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return '/' + out.join('/');
}

/** ZIP entry name or part name -> canonical part name (leading '/', percent-decoded). */
export function normalizePartName(zipName: string): string {
  return collapse(safeDecode(zipName));
}

/** Part name -> ZIP entry name (strip the leading '/'). */
export function zipNameFor(partName: string): string {
  return partName.startsWith('/') ? partName.slice(1) : partName;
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
