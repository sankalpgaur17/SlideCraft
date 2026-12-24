import { assertEditOk, verifyEdit } from '@slidecraft/pptx-core';
import type {
  ChangeRecord,
  Deck,
  EditExpectations,
  EditReport,
  EditSession,
  Paragraph,
  Shape,
} from '@slidecraft/pptx-core';
import { assertScope } from '../scope/guard.js';
import type { AiReport } from '../ai/judged.js';
import type { FitCheck } from '../fit/guard.js';
import { ToolError, ToolErrorCode } from '../errors.js';

/**
 * One reported item of a fixer, for the review groups Fixed / Kept on purpose / Left for review.
 * `id` is a model id (run, paragraph or shape), a notes/chart paragraph id (`part#path`), a
 * slide (`slide:3`) or the theme part; `slide` is 1-based (0 for deck-wide items).
 */
export interface FixItem {
  id: string;
  slide: number;
  /** What the user recognises: the run's text, the shape's name, the match … */
  text: string;
  /** Machine-readable reason code (per tool; listed in each tool's docs). */
  reason: string;
  /** One plain sentence for the user. */
  detail: string;
}

/**
 * A case the rules could not decide, left unchanged (the AI step will take these later, like
 * the font fixer's `UnsureItem`); optional facts help the reviewer.
 */
export interface UnsureFixItem extends FixItem {
  /** Rendered size in points, for text items. */
  size?: number;
  /** Facts the rules looked at (e.g. role signals, ΔE, offsets in EMU). */
  signals?: Record<string, number | boolean | string>;
}

export interface FixReport {
  fixed: FixItem[];
  kept: FixItem[];
  unsure: UnsureFixItem[];
  /** Deck-level notes (e.g. placeholders placed at master positions). */
  notes: string[];
  /** What the AI layer did; only present when the tool was given a provider. */
  ai?: AiReport;
}

export interface FixResult {
  bytes: Uint8Array;
  changes: ChangeRecord[];
  report: FixReport;
  verify: EditReport;
  /** What the verifier allowed (against the input), so a pipeline can verify the union. */
  expectations: EditExpectations;
  /** The fit check against the input (tools that change text size, fonts or boxes). */
  fit?: FitCheck;
}

export const emptyReport = (): FixReport => ({ fixed: [], kept: [], unsure: [], notes: [] });

/** Shapes of a slide in document (z) order, groups before their children. */
export function flatShapes(shapes: readonly Shape[], out: Shape[] = []): Shape[] {
  for (const s of shapes) {
    out.push(s);
    flatShapes(s.children, out);
  }
  return out;
}

/** Paragraphs of a shape and of its table cells, each with the cell id it sits in. */
export function shapeParagraphs(s: Shape): Array<{ para: Paragraph; cellId: string | null }> {
  return [
    ...s.paragraphs.map((para) => ({ para, cellId: null })),
    ...(s.table?.cells.flatMap((c) => c.paragraphs.map((para) => ({ para, cellId: c.id }))) ?? []),
  ];
}

/** Shape id of a run, paragraph or cell id (`s1-4/c0,1/p0/r2` → `s1-4`). */
export const shapeIdOf = (id: string): string => id.split('/')[0]!;
/** Paragraph id of a run id. */
export const paragraphIdOf = (runId: string): string => runId.slice(0, runId.lastIndexOf('/'));
/** 1-based slide of a model id. */
export const slideOf = (id: string): number => Number(/^s(\d+)-/.exec(id)?.[1] ?? 0);

/** Short label for text in reports. */
export function clip(text: string, max = 60): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export const shapeLabel = (s: Shape): string => s.name || s.kind;

export const EMU_PER_INCH = 914400;
export const EMU_PER_PT = 12700;
export const inches = (emu: number): string => `${(emu / EMU_PER_INCH).toFixed(2)} in`;

/** Parts by name, case-insensitive. */
export function partSet(parts: Iterable<string>): (part: string) => boolean {
  const set = new Set([...parts].map((p) => p.toLowerCase()));
  return (part) => set.has(part.toLowerCase());
}

/** Slide parts and their relationship parts. */
export function slideParts(deck: Deck): string[] {
  return deck.slides.map((s) => s.partName);
}

/** The relationship part of a part (`/ppt/slides/slide1.xml` → `/ppt/slides/_rels/slide1.xml.rels`). */
export function relsPartOf(part: string): string {
  const i = part.lastIndexOf('/');
  return `${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`;
}

/** `cNvPr` ids that a slide's animation timing targets (`spid`; a quick text scan). */
export function animatedShapeIds(deck: Deck, slidePart: string): Set<number> {
  const xml = new TextDecoder().decode(deck.partBytes(slidePart));
  const at = xml.search(/<(?:[\w-]+:)?timing[\s>]/);
  const ids = new Set<number>();
  if (at < 0) return ids;
  for (const m of xml.slice(at).matchAll(/\bspid\s*=\s*["'](\d+)["']/g)) ids.add(Number(m[1]));
  return ids;
}

/** Writes the session, verifies the output against the input and throws when it differs. */
export function finish(
  input: Uint8Array,
  edit: EditSession,
  expectations: EditExpectations,
  scope?: string,
): {
  bytes: Uint8Array;
  verify: EditReport;
  changes: ChangeRecord[];
  expectations: EditExpectations;
} {
  const bytes = edit.write();
  const verify = verifyEdit(input, bytes, expectations);
  assertEditOk(verify);
  if (scope) assertScope(scope, input, bytes);
  return { bytes, verify, changes: [...edit.changes()], expectations };
}

/** Throws INVALID_OPTION unless `v` is a finite number within [min, max]. */
export function checkNumber(name: string, v: unknown, min: number, max: number): void {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw new ToolError(
      ToolErrorCode.INVALID_OPTION,
      `${name} must be a number from ${min} to ${max}`,
      { [name]: v },
    );
}
