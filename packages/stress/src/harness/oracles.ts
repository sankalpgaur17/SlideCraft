import { unzipSync } from 'fflate';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck } from '@slidecraft/pptx-core';
import { fitRegressions, fitSnapshotOf } from '@slidecraft/tools';
import { deckFacts, sha1, tokensOf } from './facts.js';
import type { DeckFacts, SlideFacts } from './facts.js';
import type { ReportItems, ToolSpec } from './tools.js';
import type { OracleId, Severity } from './types.js';

export interface Finding {
  oracle: OracleId;
  severity: Severity;
  cause: string;
  message: string;
}

const f = (oracle: OracleId, severity: Severity, cause: string, message: string): Finding => ({
  oracle,
  severity,
  cause: `${oracle}:${cause}`,
  message,
});

/** Multiset difference a - b. */
export function missing(a: readonly string[], b: readonly string[]): string[] {
  const m = new Map<string, number>();
  for (const x of b) m.set(x, (m.get(x) ?? 0) + 1);
  const out: string[] = [];
  for (const x of a) {
    const n = m.get(x) ?? 0;
    if (n > 0) m.set(x, n - 1);
    else out.push(x);
  }
  return out;
}

const short = (xs: readonly string[], n = 6): string =>
  xs.slice(0, n).join(', ') + (xs.length > n ? ` (+${xs.length - n})` : '');

/** O2: the output reopens and is structurally sound (relative to the input's own problems). */
export function integrity(
  input: DeckFacts,
  outBytes: Uint8Array,
  label: string,
  map?: (outSlide: number) => number | undefined,
): { facts: DeckFacts | null; findings: Finding[] } {
  let facts: DeckFacts;
  try {
    facts = deckFacts(outBytes);
  } catch (e) {
    return {
      facts: null,
      findings: [
        f('O2', 'P0', 'reopen', `${label}: output does not reopen: ${(e as Error).message}`),
      ],
    };
  }
  const out: Finding[] = [];
  const newProblems = missing(facts.integrity, input.integrity);
  if (newProblems.length)
    out.push(f('O2', 'P0', 'integrity', `${label}: ${short(newProblems, 3)}`));
  const newXml = missing(facts.malformedXml, input.malformedXml);
  if (newXml.length) out.push(f('O2', 'P0', 'xml', `${label}: malformed XML: ${short(newXml, 2)}`));
  // which input slide each output slide came from (0: none, so no baseline; undefined: skip)
  const from = map ?? ((i: number) => i);
  const dupOut = facts.slides.flatMap((s) => {
    const src = from(s.index);
    if (src === undefined) return [];
    const base = new Set(src ? (input.slides[src - 1]?.duplicateIds ?? []) : []);
    return s.duplicateIds.filter((id) => !base.has(id)).map((id) => `${s.index}:${id}`);
  });
  if (dupOut.length)
    out.push(f('O2', 'P0', 'dupIds', `${label}: duplicate shape ids (slide:id) ${short(dupOut)}`));
  return { facts, findings: out };
}

/** O4 per slide pair (same slide in input and output). */
function preserveSlide(spec: ToolSpec, a: SlideFacts, b: SlideFacts, at: string): Finding[] {
  const out: Finding[] = [];
  if (!spec.tokensChange) {
    const lost = missing(a.tokens, b.tokens);
    const added = missing(b.tokens, a.tokens);
    if (lost.length) out.push(f('O4', 'P1', 'tokensLost', `${at}: tokens lost ${short(lost)}`));
    if (added.length && spec.kind !== 'ai')
      out.push(f('O4', 'P1', 'tokensAdded', `${at}: tokens added ${short(added)}`));
    else if (added.length)
      out.push(f('O4', 'P1', 'aiTokensAdded', `${at}: AI output added tokens ${short(added)}`));
  }
  if (!spec.textChange && !spec.shapesChange) {
    const lost = missing(
      a.paragraphs.filter((p) => p.trim()),
      b.paragraphs.filter((p) => p.trim()),
    );
    if (lost.length)
      out.push(
        f('O4', 'P1', 'textChanged', `${at}: paragraph text changed: "${lost[0]!.slice(0, 60)}"`),
      );
  }
  if (!spec.textChange) {
    const lost = missing(a.tableCells, b.tableCells);
    if (lost.length && !spec.shapesChange)
      out.push(
        f('O4', 'P1', 'cellsChanged', `${at}: table cell text changed: "${lost[0]!.slice(0, 50)}"`),
      );
  }
  if (!spec.notesChange && a.notes !== b.notes)
    out.push(
      f('O4', 'P1', 'notes', `${at}: notes changed (${a.notes.length} -> ${b.notes.length} chars)`),
    );
  if (a.hidden !== b.hidden)
    out.push(f('O4', 'P1', 'hidden', `${at}: hidden flag ${a.hidden} -> ${b.hidden}`));
  if (!spec.animationsChange && b.animations < a.animations)
    out.push(f('O4', 'P1', 'animations', `${at}: animations ${a.animations} -> ${b.animations}`));
  if (a.transition && !b.transition)
    out.push(f('O4', 'P1', 'transition', `${at}: transition removed`));
  if (b.charts < a.charts)
    out.push(f('O4', 'P1', 'charts', `${at}: charts ${a.charts} -> ${b.charts}`));
  if (b.pictures < a.pictures && !spec.shapesChange)
    out.push(f('O4', 'P1', 'pictures', `${at}: pictures ${a.pictures} -> ${b.pictures}`));
  return out;
}

/** O4 for a tool that keeps every slide in order. */
export function preserveSame(spec: ToolSpec, a: DeckFacts, b: DeckFacts): Finding[] {
  const out: Finding[] = [];
  if (b.slideCount !== a.slideCount) {
    out.push(f('O2', 'P0', 'slideCount', `slides ${a.slideCount} -> ${b.slideCount}`));
    return out;
  }
  const order = a.slides.map((s) => s.part).join();
  if (order !== b.slides.map((s) => s.part).join())
    out.push(f('O4', 'P1', 'order', 'slide order changed'));
  a.slides.forEach((s, i) => out.push(...preserveSlide(spec, s, b.slides[i]!, `slide ${s.index}`)));
  if (!spec.mediaChange) {
    const lost = missing(a.media, b.media);
    if (lost.length)
      out.push(f('O4', 'P1', 'media', `${lost.length} media part(s) changed or lost`));
  }
  if (b.chartParts < a.chartParts)
    out.push(f('O4', 'P1', 'chartParts', `chart parts ${a.chartParts} -> ${b.chartParts}`));
  return dedupe(out);
}

/** O4 for split / merge / fewer: the outputs' slides against the matching input slides. */
export function preserveMapped(
  spec: ToolSpec,
  input: DeckFacts,
  outs: DeckFacts[],
  parts: number[][],
): Finding[] {
  const out: Finding[] = [];
  outs.forEach((o, k) => {
    const want = parts[k];
    if (!want) return;
    if (o.slideCount < want.length) {
      out.push(
        f(
          'O2',
          'P0',
          'slideCount',
          `part ${k + 1}: ${o.slideCount} slides, expected ${want.length}`,
        ),
      );
      return;
    }
    want.forEach((n, i) => {
      const a = input.slides[n - 1];
      const b = o.slides[i];
      if (a && b)
        out.push(...preserveSlide(spec, a, b, `part ${k + 1} slide ${i + 1} (orig ${n})`));
    });
  });
  return dedupe(out);
}

/** Keeps one finding per cause (with a count) so a deck-wide bug does not flood the report. */
export function dedupe(xs: Finding[]): Finding[] {
  const by = new Map<string, { f: Finding; n: number }>();
  for (const x of xs) {
    const e = by.get(x.cause);
    if (e) e.n++;
    else by.set(x.cause, { f: x, n: 1 });
  }
  return [...by.values()].map(({ f: x, n }) =>
    n > 1 ? { ...x, message: `${x.message} [x${n}]` } : x,
  );
}

const onSlide = (
  b: { x: number; y: number; cx: number; cy: number },
  s: { cx: number; cy: number },
): boolean => b.x < s.cx && b.y < s.cy && b.x + b.cx > 0 && b.y + b.cy > 0;

/** O5: estimated fit regressions and shape geometry sanity. */
export function visual(
  spec: ToolSpec,
  inBytes: Uint8Array,
  outBytes: Uint8Array,
  a: DeckFacts,
  b: DeckFacts,
): Finding[] {
  const out: Finding[] = [];
  try {
    const regs = fitRegressions(fitSnapshotOf(inBytes), fitSnapshotOf(outBytes));
    for (const r of regs)
      out.push(
        f(
          'O5',
          // a replacement the user typed may legitimately make text longer
          spec.tokensChange ? 'P2' : 'P1',
          `fit-${r.kind}`,
          `slide ${r.slide} ${r.shapeId} "${r.text.slice(0, 40)}" ${r.kind}${r.other ? ` with ${r.other}` : ''}`,
        ),
      );
  } catch (e) {
    out.push(f('O5', 'P1', 'fitThrew', `fit estimate threw: ${(e as Error).message}`));
  }
  if (a.slideCount === b.slideCount)
    a.slides.forEach((sa, i) => {
      const sb = b.slides[i]!;
      const after = new Map(sb.shapes.map((s) => [s.id, s]));
      for (const s of sa.shapes) {
        const t = after.get(s.id);
        if (!t || !s.bounds || !t.bounds) continue;
        if (onSlide(s.bounds, a.slideSize) && !onSlide(t.bounds, b.slideSize))
          out.push(
            f('O5', 'P0', 'offSlide', `slide ${sa.index} ${s.id} (${s.name}) moved off the slide`),
          );
        if (
          s.kind !== 'connector' &&
          s.bounds.cx > 0 &&
          s.bounds.cy > 0 &&
          (t.bounds.cx <= 0 || t.bounds.cy <= 0)
        )
          out.push(
            f(
              'O5',
              'P0',
              'zeroSize',
              `slide ${sa.index} ${s.id} (${s.name}) resized to ${t.bounds.cx}x${t.bounds.cy}`,
            ),
          );
        if (!spec.reshapesPictures && s.pictureShape && t.pictureShape) {
          const r = t.pictureShape / s.pictureShape;
          if (Math.abs(r - 1) > 0.02)
            out.push(
              f(
                'O5',
                'P1',
                'pictureAspect',
                `slide ${sa.index} ${s.id} (${s.name}) picture proportions changed by ${((r - 1) * 100).toFixed(1)}%`,
              ),
            );
        }
      }
    });
  return dedupe(out);
}

/** Normalised zip contents: name -> sha1. */
export function zipDigest(bytes: Uint8Array): Map<string, string> {
  const files = unzipSync(bytes);
  return new Map(Object.entries(files).map(([k, v]) => [k, sha1(v)]));
}

/** O8: two outputs from the same input. */
export function determinism(a: Uint8Array, b: Uint8Array): Finding[] {
  if (a.length === b.length && sha1(a) === sha1(b)) return [];
  let da: Map<string, string>;
  let db: Map<string, string>;
  try {
    da = zipDigest(a);
    db = zipDigest(b);
  } catch {
    return [f('O8', 'P2', 'bytes', 'outputs differ and do not unzip')];
  }
  const diff = [...new Set([...da.keys(), ...db.keys()])].filter((k) => da.get(k) !== db.get(k));
  if (!diff.length) return [];
  const onlyMeta = diff.every((k) => /docProps\/(core|app)\.xml$/.test(k));
  return [
    f(
      'O8',
      onlyMeta ? 'P2' : 'P1',
      onlyMeta ? 'metadata' : 'parts',
      `parts differ between two runs: ${short(diff, 4)}`,
    ),
  ];
}

// ---- O10 report honesty ----

/** What a run looks like, ignoring where each value comes from (pinning a value keeps the look). */
const look = (x: unknown): string =>
  JSON.stringify(x, (k, v) =>
    k === 'source' || k === 'part' || k === 'reason' || k === 'fonts' ? undefined : v,
  );

function fingerprint(deck: Deck, id: string): string | null {
  try {
    // slide-level items (missing title, slide fitted) cannot be told apart from other edits
    if (/^slide:\d+$/.test(id)) return null;
    if (id.includes('#') || id.startsWith('/') || id.startsWith('ppt/')) return null;
    try {
      const r = deck.getRun(id);
      return look([r.text, deck.resolveRun(id)]);
    } catch {
      /* not a run */
    }
    try {
      const p = deck.getParagraph(id);
      return look([p.runs.map((r) => [r.text, deck.resolveRun(r.id)]), deck.resolveParagraph(id)]);
    } catch {
      /* not a paragraph */
    }
    try {
      const s = deck.getShape(id);
      const r = deck.resolveShape(id);
      return JSON.stringify([
        s.kind,
        s.altText,
        s.decorative,
        s.placeholder?.type ?? null,
        s.hidden,
        r.bounds,
        r.fill,
        r.outline,
        r.rotation,
        s.paragraphs.map((p) => p.runs.map((x) => x.text).join('')),
        // text colours (Accessibility fixes contrast on a shape's runs)
        s.paragraphs.map((p) => p.runs.map((x) => deck.resolveRun(x.id).colour.value?.rgb ?? null)),
        s.kind === 'picture' ? deck.pictureInfo(id) : null,
        s.kind === 'table' ? deck.tableHeaderRow(id) : null,
      ]);
    } catch {
      return 'gone';
    }
  } catch {
    return null;
  }
}

/** O10: fixed items differ in the output; kept / left-for-review items are unchanged. */
export function honesty(
  inBytes: Uint8Array,
  outBytes: Uint8Array,
  it: ReportItems,
  strictKept: boolean,
): Finding[] {
  const a = loadDeck(openPackage(inBytes));
  const b = loadDeck(openPackage(outBytes));
  const out: Finding[] = [];
  const unchangedFixed: string[] = [];
  const fixedIds = new Set(it.fixed.map((x) => x.id));
  for (const x of it.fixed) {
    const fa = fingerprint(a, x.id);
    if (fa === null || fa === 'gone') continue;
    if (fa === fingerprint(b, x.id)) unchangedFixed.push(`${x.id} (${x.reason})`);
  }
  if (unchangedFixed.length)
    out.push(
      f(
        'O10',
        'P1',
        'fixedUnchanged',
        `${unchangedFixed.length}/${it.fixed.length} "fixed" items unchanged: ${short(unchangedFixed, 4)}`,
      ),
    );
  if (strictKept) {
    const changed: string[] = [];
    for (const x of [...it.kept, ...it.unsure]) {
      if (fixedIds.has(x.id)) continue;
      // a shape's fingerprint holds its runs' colours: a fixed run of the shape is not a change
      // to the kept shape fill or line
      if ([...fixedIds].some((id) => id.startsWith(`${x.id}/`))) continue;
      const fa = fingerprint(a, x.id);
      if (fa === null || fa === 'gone') continue;
      const fb = fingerprint(b, x.id);
      if (fb !== fa) changed.push(`${x.id} (${x.reason})`);
    }
    if (changed.length)
      out.push(
        f(
          'O10',
          'P1',
          'keptChanged',
          `${changed.length} kept/left-for-review items changed: ${short(changed, 4)}`,
        ),
      );
  }
  return out;
}

/** O4 for extract: every token of the slides appears in the extracted text. */
export function extractCovers(input: DeckFacts, text: string): Finding[] {
  const want = input.slides.flatMap((s) => s.tokens);
  const lost = missing(want, tokensOf(text));
  return lost.length
    ? [f('O4', 'P1', 'extractLost', `extracted text misses tokens ${short(lost)}`)]
    : [];
}

export { f as finding };
