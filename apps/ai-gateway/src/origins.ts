/**
 * Origin allow-list. Entries are exact origins; `*` stands for one or more letters, digits or
 * hyphens inside a single host label (`https://*.slidedeck.workers.dev` matches
 * `https://pr-12-slidedeck.slidedeck.workers.dev`, never `https://a.b.slidedeck.workers.dev`
 * or `https://evil.com/.slidedeck.workers.dev`).
 */
export function originMatcher(list: string): (origin: string) => boolean {
  const patterns = list
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean)
    .map(
      (entry) =>
        new RegExp(
          `^${entry
            .split('*')
            .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('[a-z0-9-]+')}$`,
        ),
    );
  return (origin) => {
    const o = origin.toLowerCase();
    return patterns.some((p) => p.test(o));
  };
}
