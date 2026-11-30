import { relsPartFor } from './opc/names.js';
import type { PptxPackage } from './package.js';

/** Parts reachable from the package root over internal relationships, plus their rels parts. */
export function reachableParts(pkg: PptxPackage): Set<string> {
  const reached = new Set<string>();
  const seen = new Set<string>(['/']);
  const queue: string[] = ['/'];
  while (queue.length > 0) {
    const source = queue.shift() as string;
    const relsName = pkg.index.get(relsPartFor(source).toLowerCase());
    if (relsName) reached.add(relsName.partName);
    for (const rel of pkg.relationships(source)) {
      const target = pkg.resolve(source, rel);
      if (target === null) continue;
      const item = pkg.index.get(target.toLowerCase());
      if (!item || seen.has(item.partName)) continue;
      seen.add(item.partName);
      reached.add(item.partName);
      queue.push(item.partName);
    }
  }
  return reached;
}
