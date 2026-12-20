import type {
  Deck,
  FontSlot,
  Paragraph,
  ResolvedRun,
  Run,
  Script,
  Shape,
} from '@slidecraft/pptx-core';
import { inList, MONOSPACE_FONTS, SYMBOL_FONTS } from './fonts.js';

export type FontRole = 'heading' | 'body' | 'unsure';

export interface RunFontInfo {
  runId: string;
  slide: number;
  text: string;
  script: Script;
  slot: FontSlot;
  /** The run's effective font (the typeface used for its script). */
  font: string | undefined;
  role: FontRole;
  signals: {
    titlePlaceholder: boolean;
    bigger: boolean;
    short: boolean;
    top: boolean;
    boldOrCaps: boolean;
    followedBySmaller: boolean;
    score: number;
  };
  keep: null | 'monospace' | 'symbol' | 'wordart' | 'field';
  /** Body text of a list (an item, or a lead-in drawn no bigger than its items). */
  list?: true;
  unsureReason: null | 'role' | 'rareShortFont';
}

export interface FontAnalysis {
  runs: RunFontInfo[];
  /** Text-run characters per effective font, most used first. */
  usage: { font: string; chars: number; runs: number }[];
  /** Scripts of the deck's text, in order of first appearance. */
  scripts: Script[];
  themePart: string | null;
  themeFonts: { major: string | undefined; minor: string | undefined };
  /** Script entries (`<a:font script>`) of the theme's minor (body) collection. */
  themeScriptFonts: Partial<Record<Script, string>>;
}

export const SCRIPT_SLOT: Record<Script, FontSlot> = {
  Latn: 'latin',
  other: 'latin',
  Hans: 'eastAsian',
  Hant: 'eastAsian',
  Jpan: 'eastAsian',
  Hang: 'eastAsian',
  Deva: 'complexScript',
  Arab: 'complexScript',
  Hebr: 'complexScript',
  Thai: 'complexScript',
};

const BODY_PH = new Set(['body', 'obj', 'subTitle']);
const HEADING_SCORE = 3;
const BODY_SCORE = 1;
const BIGGER = 1.3;
const SHORT_WORDS = 12;
const TOP_FRACTION = 0.25;
const RARE_SHARE = 0.02;
const RARE_WORDS = 3;
const DEFAULT_BODY_SIZE = 18;

/** One text container: a shape's text body or a table cell. */
interface Container {
  shape: Shape;
  paragraphs: readonly Paragraph[];
}

function containers(shapes: readonly Shape[], out: Container[] = []): Container[] {
  for (const s of shapes) {
    if (s.paragraphs.length) out.push({ shape: s, paragraphs: s.paragraphs });
    for (const c of s.table?.cells ?? []) out.push({ shape: s, paragraphs: c.paragraphs });
    containers(s.children, out);
  }
  return out;
}

const sizeOf = (r: ResolvedRun): number | undefined => r.renderedSize ?? r.size.value;
const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;
const isText = (r: Run): boolean => r.kind === 'text' && r.text.trim() !== '';

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1]! + s[m]!) / 2;
}

interface ParaFacts {
  size: number | undefined;
  words: number;
  boldOrCaps: boolean;
}

function paraFacts(deck: Deck, p: Paragraph): ParaFacts {
  const texts = p.runs.filter(isText).map((r) => deck.resolveRun(r.id));
  const sizes = texts.map(sizeOf).filter((x): x is number => x !== undefined);
  return {
    size: sizes.length ? Math.max(...sizes) : undefined,
    words: wordCount(p.runs.map((r) => r.text).join('')),
    boldOrCaps: texts.length > 0 && texts.every((r) => r.bold.value || r.caps.value === 'all'),
  };
}

function keepOf(deck: Deck, run: Run, r: ResolvedRun): RunFontInfo['keep'] {
  const font = r.effectiveFont.value;
  if (inList(font, MONOSPACE_FONTS)) return 'monospace';
  if (inList(font, SYMBOL_FONTS)) return 'symbol';
  if (deck.styledText(run.id)) return 'wordart';
  if (run.kind === 'field') return 'field';
  return null;
}

/** Least paragraphs with text that make a list, and least items among them. */
const LIST_PARAGRAPHS = 3;
const LIST_ITEMS = 2;

/**
 * Paragraphs of a list (indexes into `facts`): a text body of at least three paragraphs with
 * text where short bold (or all caps) lead-ins are each followed by plain items. The items, and
 * the lead-ins drawn no bigger than the items, are body text of the list (a box near the top of
 * the slide would otherwise make every short line look like a heading). Empty set otherwise.
 */
function listParagraphs(facts: readonly ParaFacts[]): Set<number> {
  const text = facts.map((f, i) => ({ f, i })).filter(({ f }) => f.size !== undefined);
  if (text.length < LIST_PARAGRAPHS) return new Set();
  const items = text.filter(({ f }) => !f.boldOrCaps);
  if (items.length < LIST_ITEMS) return new Set();
  const itemSize = Math.max(...items.map(({ f }) => f.size!));
  const leads = text.filter(
    ({ f }, k) =>
      f.boldOrCaps &&
      f.words <= SHORT_WORDS &&
      text[k + 1] !== undefined &&
      !text[k + 1]!.f.boldOrCaps,
  );
  if (!leads.length) return new Set();
  return new Set([
    ...items.map(({ i }) => i),
    ...leads.filter(({ f }) => f.size! <= itemSize + 0.005).map(({ i }) => i),
  ]);
}

/** Role, script and keep/unsure analysis of every text and field run (spec §5.2). */
export function analyseFonts(deck: Deck): FontAnalysis {
  const runs: RunFontInfo[] = [];
  const shortOutside = new Map<RunFontInfo, boolean>();
  const slideHeight = deck.slideSize.cy;

  for (const slide of deck.slides) {
    const list = containers(slide.shapes);
    const bodySizes: number[] = [];
    for (const c of list)
      if (c.shape.placeholder && BODY_PH.has(c.shape.placeholder.type))
        for (const p of c.paragraphs)
          for (const r of p.runs) {
            const s = isText(r) ? sizeOf(deck.resolveRun(r.id)) : undefined;
            if (s !== undefined) bodySizes.push(s);
          }
    const bodySize =
      median(bodySizes) ??
      (slide.masterPart ? deck.masterBodySize(slide.masterPart) : undefined) ??
      DEFAULT_BODY_SIZE;

    for (const c of list) {
      const ph = c.shape.placeholder;
      const titlePlaceholder = ph?.type === 'title' || ph?.type === 'ctrTitle';
      const bounds = deck.resolveShape(c.shape.id).bounds.value;
      const shapeTop = bounds !== undefined && bounds.y <= TOP_FRACTION * slideHeight;
      const facts = c.paragraphs.map((p) => paraFacts(deck, p));
      const listBody = titlePlaceholder ? new Set<number>() : listParagraphs(facts);
      c.paragraphs.forEach((p, i) => {
        const f = facts[i]!;
        const next = facts.slice(i + 1).find((x) => x.size !== undefined);
        const signals = {
          titlePlaceholder,
          bigger: f.size !== undefined && f.size >= BIGGER * bodySize,
          short: f.words <= SHORT_WORDS,
          top: i === 0 || shapeTop,
          boldOrCaps: f.boldOrCaps,
          followedBySmaller: f.size !== undefined && next?.size !== undefined && next.size < f.size,
          score: 0,
        };
        signals.score = [
          signals.bigger,
          signals.short,
          signals.top,
          signals.boldOrCaps,
          signals.followedBySmaller,
        ].filter(Boolean).length;
        const role: FontRole = titlePlaceholder
          ? 'heading'
          : listBody.has(i)
            ? 'body'
            : signals.score >= HEADING_SCORE
              ? 'heading'
              : signals.score <= BODY_SCORE
                ? 'body'
                : 'unsure';
        for (const run of p.runs) {
          if (run.kind === 'break') continue;
          const r = deck.resolveRun(run.id);
          const keep = keepOf(deck, run, r);
          const info: RunFontInfo = {
            runId: run.id,
            slide: slide.index,
            text: run.text,
            script: r.script,
            slot: SCRIPT_SLOT[r.script],
            font: r.effectiveFont.value,
            role,
            signals: { ...signals },
            keep,
            unsureReason: keep === null && role === 'unsure' ? 'role' : null,
            ...(listBody.has(i) ? { list: true as const } : {}),
          };
          runs.push(info);
          if (run.kind === 'text') shortOutside.set(info, !ph && f.words <= RARE_WORDS);
        }
      });
    }
  }

  // usage: characters of text runs per effective font (kept runs included, fields excluded)
  const byFont = new Map<string, { font: string; chars: number; runs: number }>();
  let total = 0;
  for (const [info] of shortOutside) {
    total += info.text.length;
    if (info.font === undefined) continue;
    const key = info.font.toLowerCase();
    const u = byFont.get(key) ?? { font: info.font, chars: 0, runs: 0 };
    u.chars += info.text.length;
    u.runs++;
    byFont.set(key, u);
  }
  const usage = [...byFont.values()].sort((a, b) => b.chars - a.chars);

  // rare font only in short texts outside placeholders → unsure
  for (const u of usage) {
    if (u.chars >= RARE_SHARE * total) continue;
    const key = u.font.toLowerCase();
    const uses = [...shortOutside].filter(([i]) => i.font?.toLowerCase() === key);
    if (!uses.every(([, shortOut]) => shortOut)) continue;
    for (const [info] of uses) if (info.keep === null) info.unsureReason = 'rareShortFont';
  }

  const scripts: Script[] = [];
  for (const [info] of shortOutside)
    if (info.text.trim() && !scripts.includes(info.script)) scripts.push(info.script);

  const master = deck.slides[0]?.masterPart ?? deck.masterParts[0] ?? null;
  const theme = master ? deck.themeFonts(master) : null;
  const themeScriptFonts: Partial<Record<Script, string>> = {};
  for (const [s, f] of theme?.minor.scripts ?? []) if (f) themeScriptFonts[s as Script] = f;
  return {
    runs,
    usage,
    scripts,
    themePart: theme?.part ?? null,
    themeFonts: { major: theme?.major.latin || undefined, minor: theme?.minor.latin || undefined },
    themeScriptFonts,
  };
}
