import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type {
  ColourTarget,
  Deck,
  Operation,
  ResolvedColour,
  Shape,
  Slide,
  ThemeColourName,
} from '@slidecraft/pptx-core';
import { deltaE00, hexToLab } from '../colour/delta-e.js';
import { ToolError, ToolErrorCode } from '../errors.js';
import { backdropOf } from '../scan/backdrop.js';
import { blend, contrastRatio } from '../scan/contrast.js';
import {
  checkNumber,
  clip,
  emptyReport,
  finish,
  flatShapes,
  partSet,
  shapeLabel,
} from './common.js';
import type { FixReport, FixResult } from './common.js';
import { COLOUR_PALETTES } from './palettes.js';
import type { ColourPalette } from './palettes.js';

export interface ColourOptions {
  /** Map off-theme colours to the nearest theme colour (default true). */
  map?: boolean;
  /** Largest CIEDE2000 distance that is mapped (default 12). */
  threshold?: number;
  /** Swap the theme accents: a preset palette id, or six custom `RRGGBB` accents. */
  palette?: string | { accents: readonly string[] };
}

export const DEFAULT_DELTA_E = 12;
/** Colours with chroma C* below this are neutral (greys, black, white) and kept. */
export const NEUTRAL_CHROMA = 8;

const SLOTS = [
  'dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6',
] as const; // prettier-ignore
const MAPPED: Record<string, string> = { dk1: 'tx1', lt1: 'bg1', dk2: 'tx2', lt2: 'bg2' };

/** One literal (off-theme) colour on a run, shape fill or shape outline. */
export interface ColourCandidate {
  target: ColourTarget;
  slide: number;
  /** Run text or shape name. */
  text: string;
  /** Current colour `RRGGBB`. */
  rgb: string;
  /** Nearest theme colour (by ΔE00) and its distance; null without a theme. */
  nearest: { slot: ThemeColourName; scheme: string; rgb: string; deltaE: number } | null;
  /**
   * `map`: planned; `kept`: `neutral`, `transformed`, `noTheme`, `contrast` (set by the plan);
   * `unsure`: `offPalette` (farther than the threshold), `inGroup` (may be part of a logo).
   */
  status: 'map' | 'kept' | 'unsure';
  reason: string | null;
  /** Shape whose text (run) or fill/outline this is; cell id for table text. */
  shapeId: string;
  cellId: string | null;
}

export interface ColourAnalysis {
  candidates: ColourCandidate[];
  threshold: number;
}

const chroma = (hex: string): number => {
  const [, a, b] = hexToLab(hex);
  return Math.hypot(a, b);
};

function nearestTheme(deck: Deck, slide: Slide, rgb: string): ColourCandidate['nearest'] {
  const colours = deck.themeColours({ slide: slide.index });
  if (!colours) return null;
  const map = deck.colourMap(slide.index);
  const lab = hexToLab(rgb);
  let best: ColourCandidate['nearest'] = null;
  for (const slot of SLOTS) {
    const hex = colours.get(slot);
    if (!hex) continue;
    const d = deltaE00(lab, hexToLab(hex));
    if (best && d >= best.deltaE) continue;
    const alias = MAPPED[slot];
    const scheme = alias && map.get(alias) === slot ? alias : slot;
    best = { slot, scheme, rgb: hex, deltaE: d };
  }
  return best;
}

/** Literal colours that only carry `alpha` can be mapped keeping it; others are left. */
const plainLiteral = (c: ResolvedColour): boolean =>
  c.ref.kind !== 'scheme' && c.transforms.every((t) => t.name === 'alpha');

/**
 * Finds every literal (non-theme) colour of text runs, shape fills and outlines (pictures are
 * never touched) and classifies it against the nearest theme colour (dk1/lt1/dk2/lt2, accents).
 */
export function analyseColours(deck: Deck, options: ColourOptions = {}): ColourAnalysis {
  const threshold = options.threshold ?? DEFAULT_DELTA_E;
  checkNumber('threshold', threshold, 0, 100);
  const candidates: ColourCandidate[] = [];
  const add = (
    slide: Slide,
    shape: Shape,
    target: ColourTarget,
    text: string,
    c: ResolvedColour,
    cellId: string | null = null,
  ): void => {
    if (c.ref.kind === 'scheme') return;
    const nearest = nearestTheme(deck, slide, c.rgb);
    const base = {
      target,
      slide: slide.index,
      text,
      rgb: c.rgb,
      nearest,
      shapeId: shape.id,
      cellId,
    };
    const push = (status: ColourCandidate['status'], reason: string | null): void => {
      candidates.push({ ...base, status, reason });
    };
    if (!plainLiteral(c)) push('kept', 'transformed');
    else if (chroma(c.rgb) < NEUTRAL_CHROMA) push('kept', 'neutral');
    else if (!nearest) push('kept', 'noTheme');
    else if (nearest.deltaE > threshold) push('unsure', 'offPalette');
    else if (target.kind !== 'runText' && shape.parentId !== null) push('unsure', 'inGroup');
    else push('map', null);
  };

  for (const slide of deck.slides) {
    for (const shape of flatShapes(slide.shapes)) {
      const paras = [
        ...shape.paragraphs.map((p) => ({ p, cell: null as string | null })),
        ...(shape.table?.cells.flatMap((c) => c.paragraphs.map((p) => ({ p, cell: c.id }))) ?? []),
      ];
      for (const { p, cell } of paras)
        for (const r of p.runs) {
          if (r.kind === 'break' || r.text.trim() === '') continue;
          const rr = deck.resolveRun(r.id);
          const c = rr.colour.value;
          if (!c || rr.hyperlink !== null || deck.styledText(r.id)) continue;
          add(slide, shape, { kind: 'runText', id: r.id }, clip(r.text), c, cell);
        }
      if (shape.kind !== 'shape' && shape.kind !== 'connector') continue;
      const rs = deck.resolveShape(shape.id);
      const fill = rs.fill.value;
      if (shape.kind === 'shape' && fill?.type === 'solid')
        add(slide, shape, { kind: 'shapeFill', id: shape.id }, shapeLabel(shape), fill.colour);
      const line = rs.outline.value;
      if (line?.fill.type === 'solid' && line.width !== 0)
        add(slide, shape, { kind: 'shapeLine', id: shape.id }, shapeLabel(shape), line.fill.colour);
    }
  }
  return { candidates, threshold };
}

export interface ColourPlan {
  ops: Operation[];
  /** Planned mappings (contrast-checked). */
  mapped: ColourCandidate[];
  /** Mappings skipped because text contrast would get worse (status set to `kept`/`contrast`). */
  skipped: ColourCandidate[];
  /** The palette swapped in, or null when none was asked for or the theme already has it. */
  palette: ColourPalette | null;
}

const minRatio = (fg: { rgb: string; alpha: number }, bgs: readonly string[]): number =>
  Math.min(...bgs.map((bg) => contrastRatio(blend(fg.rgb, fg.alpha, bg), bg)));

/**
 * Contrast is "worse" when it drops and ends below the WCAG minimum (4.5:1, 3:1 for large
 * text); a drop that stays above it is accepted.
 */
const worse = (before: number, after: number, large: boolean): boolean =>
  after < before - 0.005 && after < (large ? 3 : 4.5);

function resolvePalette(p: ColourOptions['palette']): ColourPalette | null {
  if (p === undefined) return null;
  if (typeof p === 'string') {
    const found = COLOUR_PALETTES.find((x) => x.id === p);
    if (!found)
      throw new ToolError(ToolErrorCode.INVALID_OPTION, `Unknown palette "${p}"`, { palette: p });
    return found;
  }
  const accents = p?.accents;
  if (
    !Array.isArray(accents) ||
    accents.length !== 6 ||
    !accents.every((h) => /^[0-9A-Fa-f]{6}$/.test(h))
  )
    throw new ToolError(
      ToolErrorCode.INVALID_OPTION,
      'A custom palette needs exactly six RRGGBB accent colours',
      { palette: p },
    );
  return {
    id: 'custom',
    name: 'Custom',
    accents: accents.map((h) => h.toUpperCase()) as unknown as ColourPalette['accents'],
  };
}

/**
 * Plans the mapping (`setColour` to the nearest theme colour, keeping alpha) after a contrast
 * check of every affected text run against what it is drawn on, then the palette swap
 * (`setThemeColours` on each theme whose accents differ).
 */
export function planColours(
  deck: Deck,
  analysis: ColourAnalysis,
  options: ColourOptions = {},
): ColourPlan {
  const palette = resolvePalette(options.palette);
  const doMap = options.map ?? true;
  const planned = doMap ? analysis.candidates.filter((c) => c.status === 'map') : [];
  const runNew = new Map<string, string>();
  const fillNew = new Map<string, string>();
  const skipped: ColourCandidate[] = [];
  const shapesOf = new Map<number, Shape[]>();
  const all = (slide: number): Shape[] => {
    let s = shapesOf.get(slide);
    if (!s) shapesOf.set(slide, (s = flatShapes(deck.slides[slide - 1]!.shapes)));
    return s;
  };
  const large = (id: string): boolean => {
    const r = deck.resolveRun(id);
    const size = r.renderedSize ?? r.size.value ?? 18;
    return size >= 18 || (r.bold.value === true && size >= 14);
  };

  // runs first, against their backdrop as it is
  for (const c of planned.filter((x) => x.target.kind === 'runText')) {
    const r = deck.resolveRun(c.target.id).colour.value!;
    const slide = deck.slides[c.slide - 1]!;
    const bgs = backdropOf(deck, slide, all(c.slide), deck.getShape(c.shapeId), c.cellId);
    if (bgs && bgs.length) {
      const after = { rgb: c.nearest!.rgb, alpha: r.alpha };
      if (worse(minRatio(r, bgs), minRatio(after, bgs), large(c.target.id))) {
        skipped.push(c);
        continue;
      }
    }
    runNew.set(c.target.id, c.nearest!.rgb);
  }
  // fills: the shape's own text (with its planned colour) on the old fill vs the new one
  for (const c of planned.filter((x) => x.target.kind === 'shapeFill')) {
    const shape = deck.getShape(c.shapeId);
    const fill = deck.resolveShape(shape.id).fill.value;
    const alpha = fill?.type === 'solid' ? fill.colour.alpha : 1;
    const bad = shape.paragraphs
      .flatMap((p) => p.runs)
      .filter((r) => r.kind !== 'break' && r.text.trim() !== '')
      .some((r) => {
        const rc = deck.resolveRun(r.id).colour.value;
        if (!rc || alpha < 1) return false;
        const now = { rgb: runNew.get(r.id) ?? rc.rgb, alpha: rc.alpha };
        return worse(minRatio(rc, [c.rgb]), minRatio(now, [c.nearest!.rgb]), large(r.id));
      });
    if (bad) skipped.push(c);
    else fillNew.set(c.shapeId, c.nearest!.rgb);
  }

  const skippedSet = new Set(skipped);
  for (const c of skipped) {
    c.status = 'kept';
    c.reason = 'contrast';
  }
  const mapped = planned.filter((c) => !skippedSet.has(c));
  const ops: Operation[] = mapped.map((c) => ({
    op: 'setColour',
    target: c.target,
    colour: { scheme: c.nearest!.scheme },
    keepTransforms: true,
  }));
  let swapped = false;
  if (palette)
    for (const theme of deck.themeParts) {
      const master = deck.masterParts.find((m) => deck.themePartOf(m) === theme);
      const current = master ? deck.themeColours({ master }) : null;
      const colours: Partial<Record<ThemeColourName, string>> = {};
      palette.accents.forEach((hex, i) => {
        const slot = `accent${i + 1}` as ThemeColourName;
        if (current?.get(slot) !== hex) colours[slot] = hex;
      });
      if (!Object.keys(colours).length) continue;
      ops.push({ op: 'setThemeColours', theme, colours });
      swapped = true;
    }
  return { ops, mapped, skipped, palette: swapped ? palette : null };
}

const DETAIL: Record<string, string> = {
  neutral: 'Neutral colour (grey, black or white) is kept',
  transformed: 'Colour with tints or shades is left as it is',
  noTheme: 'The slide has no theme colours to map to',
  contrast: 'Mapping it would make the text harder to read',
  offPalette: 'Far from every theme colour; it may be a deliberate accent',
  inGroup: 'Part of a group; it may belong to a logo or illustration',
};
const WHAT: Record<ColourTarget['kind'], string> = {
  runText: 'Text colour',
  shapeFill: 'Fill',
  shapeLine: 'Outline',
};

function reportOf(analysis: ColourAnalysis, plan: ColourPlan, mapping: boolean): FixReport {
  const report = emptyReport();
  const mapped = new Set(plan.mapped);
  for (const c of analysis.candidates) {
    const base = { id: c.target.id, slide: c.slide, text: c.text };
    if (mapped.has(c))
      report.fixed.push({
        ...base,
        reason: c.target.kind,
        detail: `${WHAT[c.target.kind]} #${c.rgb} → theme colour ${c.nearest!.slot} (#${c.nearest!.rgb})`,
      });
    else if (!mapping) continue;
    else if (c.status === 'kept')
      report.kept.push({ ...base, reason: c.reason!, detail: DETAIL[c.reason!]! });
    else if (c.status === 'unsure')
      report.unsure.push({
        ...base,
        reason: c.reason!,
        detail: DETAIL[c.reason!]!,
        signals: {
          rgb: c.rgb,
          nearest: c.nearest?.slot ?? '',
          deltaE: Math.round((c.nearest?.deltaE ?? 0) * 10) / 10,
        },
      });
  }
  if (plan.palette)
    report.fixed.push({
      id: 'theme',
      slide: 0,
      text: plan.palette.name,
      reason: 'palette',
      detail: `Theme accents changed to the ${plan.palette.name} palette`,
    });
  return report;
}

/**
 * Colours & theme: maps off-theme text, fill and outline colours to the nearest theme colour
 * (ΔE00 ≤ threshold, neutrals kept, pictures never touched, no change that makes text contrast
 * worse), then optionally swaps the theme accents for a palette. Never mutates `input`; the
 * output is verified (only the planned colours and, with a palette, theme colours change).
 */
export function fixColours(input: Uint8Array, options: ColourOptions = {}): FixResult {
  const pkg = openPackage(input);
  const deck = loadDeck(pkg);
  const analysis = analyseColours(deck, options);
  const plan = planColours(deck, analysis, options);
  const edit = beginEdit(deck);
  if (plan.ops.length) edit.apply(plan.ops);
  const runs = new Map<string, string>();
  const fills = new Map<string, string>();
  const lines = new Map<string, string>();
  for (const c of plan.mapped) {
    const id = c.target.id;
    if (c.target.kind === 'runText') runs.set(id, deck.resolveRun(id).colour.value!.rgb);
    else {
      const r = deck.resolveShape(id);
      const fill = c.target.kind === 'shapeFill' ? r.fill.value : r.outline.value?.fill;
      (c.target.kind === 'shapeFill' ? fills : lines).set(
        id,
        fill?.type === 'solid' ? fill.colour.rgb : c.nearest!.rgb,
      );
    }
  }
  const themeChanged = plan.ops.some((o) => o.op === 'setThemeColours');
  const done = finish(input, edit, {
    allowedParts: partSet([
      ...deck.slides.map((s) => s.partName),
      ...(themeChanged ? deck.themeParts : []),
    ]),
    expectedRunColours: runs,
    expectedFillColours: fills,
    expectedLineColours: lines,
    themeColoursChanged: themeChanged,
  });
  return { ...done, report: reportOf(analysis, plan, options.map ?? true) };
}

export { COLOUR_PALETTES };
export type { ColourPalette };
