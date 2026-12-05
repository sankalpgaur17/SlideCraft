import { serializeElement } from '../xml/serialize.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';
import { isColourElement, resolveColour } from './colour.js';
import { NS, nsView } from './ns.js';
import type { NsView } from './ns.js';
import { detectScript } from './script.js';
import type {
  Bullet,
  ColourMap,
  DeckWarning,
  Resolved,
  ResolvedColour,
  ResolvedParagraph,
  ResolvedRun,
  Script,
  Source,
  Spacing,
  Theme,
  ThemeFonts,
} from './types.js';

/** One step of a text inheritance chain. */
export interface TextLevel {
  source: Source;
  part: string;
  ns: NsView;
  /** Paragraph-properties element: `a:pPr`, `a:lvlNpPr` or `a:defPPr`. */
  pPr?: XmlElement | undefined;
  /** Run-properties element: `a:rPr` or a list level's `a:defRPr`. */
  rPr?: XmlElement | undefined;
  /** Element holding `a:latin`/`a:ea`/`a:cs` when it is not `rPr` itself (`a:tcTxStyle/a:font`). */
  fontHolder?: XmlElement;
  /**
   * Barrier: the style layer that should sit here is unavailable (e.g. an undefined table
   * style). Colour, bold, italic and fonts resolve to `unknown` with this reason.
   */
  unknownReason?: string;
  /** `p:style/a:fontRef`: theme font collection (null for `idx="none"`); the element holds its colour. */
  fontRef?: { collection: 'major' | 'minor' | null; el: XmlElement };
}

export interface TextEnv {
  theme: Theme | null;
  map: ColourMap;
  warn: (w: DeckWarning) => void;
}

/**
 * The two levels a list style (`a:lstStyle`, a `p:txStyles` entry, `p:defaultTextStyle`)
 * contributes for paragraph level `level`: `a:lvl{level+1}pPr` first, then `a:defPPr`.
 */
export function listStyleLevels(
  ns: NsView,
  list: XmlElement | undefined,
  level: number,
  source: Source,
  part: string,
): TextLevel[] {
  if (!list) return [];
  const out: TextLevel[] = [];
  for (const local of [`lvl${Math.min(level, 8) + 1}pPr`, 'defPPr']) {
    const pPr = ns.child(list, NS.A, local);
    if (pPr) out.push({ source, part, ns, pPr, rPr: ns.child(pPr, NS.A, 'defRPr') });
  }
  return out;
}

export const ok = <T>(value: T, source: Source, part?: string): Resolved<T> =>
  part === undefined ? { value, source } : { value, source, part };
export const unknown = <T>(reason: string, part?: string): Resolved<T> =>
  part === undefined
    ? { value: undefined, source: 'unknown', reason }
    : { value: undefined, source: 'unknown', part, reason };

/** First level whose element defines the value wins; otherwise `fallback`. */
function first<T>(
  levels: readonly TextLevel[],
  el: (lv: TextLevel) => XmlElement | undefined,
  pick: (ns: NsView, e: XmlElement) => T | undefined,
  fallback: Resolved<T>,
  blockable = false,
): Resolved<T> {
  for (const lv of levels) {
    if (blockable && lv.unknownReason) return unknown(lv.unknownReason);
    const e = el(lv);
    if (!e) continue;
    const v = pick(lv.ns, e);
    if (v !== undefined) return ok(v, lv.source, lv.part);
  }
  return fallback;
}

const rPrOf = (lv: TextLevel): XmlElement | undefined => lv.rPr;
const pPrOf = (lv: TextLevel): XmlElement | undefined => lv.pPr;

const num = (ns: NsView, e: XmlElement, name: string, div = 1): number | undefined => {
  const raw = ns.attr(e, name);
  if (raw === undefined || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n / div : undefined;
};
const bool = (ns: NsView, e: XmlElement, name: string): boolean | undefined => {
  const raw = ns.attr(e, name);
  if (raw === '1' || raw === 'true' || raw === 'on') return true;
  if (raw === '0' || raw === 'false' || raw === 'off') return false;
  return undefined;
};
const str = (name: string) => (ns: NsView, e: XmlElement) => ns.attr(e, name);

// ---- fonts ---------------------------------------------------------------------------------

type Slot = 'latin' | 'ea' | 'cs' | 'sym';
const SLOT_KEY: Record<Exclude<Slot, 'sym'>, keyof Omit<ThemeFonts, 'scripts'>> = {
  latin: 'latin',
  ea: 'eastAsian',
  cs: 'complexScript',
};
const THEME_REF = /^\+(mj|mn)-(lt|ea|cs)$/;
const REF_SLOT = { lt: 'latin', ea: 'ea', cs: 'cs' } as const;

interface FontResult {
  res: Resolved<string>;
  collection: 'major' | 'minor' | null;
}

function themeFont(
  theme: Theme | null,
  collection: 'major' | 'minor',
  slot: Exclude<Slot, 'sym'>,
  source: Source,
  part?: string,
): FontResult {
  if (!theme) return { res: unknown('theme not available for font reference'), collection: null };
  const face = theme[collection][SLOT_KEY[slot]];
  if (face === '')
    return {
      res: unknown(`theme ${collection} ${slot} typeface is empty`, part ?? theme.part),
      collection,
    };
  return { res: ok(face, source, part ?? theme.part), collection };
}

/** Resolves a typeface, mapping `+mj-lt`-style references to the theme (source `theme`). */
function typeface(raw: string, lv: TextLevel, theme: Theme | null): FontResult {
  const m = THEME_REF.exec(raw);
  if (!m) return { res: ok(raw, lv.source, lv.part), collection: null };
  return themeFont(theme, m[1] === 'mj' ? 'major' : 'minor', REF_SLOT[m[2] as 'lt'], 'theme');
}

function resolveFont(levels: readonly TextLevel[], slot: Slot, theme: Theme | null): FontResult {
  for (const lv of levels) {
    if (lv.unknownReason) return { res: unknown(lv.unknownReason), collection: null };
    if (lv.fontRef) {
      if (slot === 'sym' || lv.fontRef.collection === null) continue;
      return themeFont(theme, lv.fontRef.collection, slot, lv.source, lv.part);
    }
    const holder = lv.fontHolder ?? lv.rPr;
    const c = holder && lv.ns.child(holder, NS.A, slot);
    const raw = c && lv.ns.attr(c, 'typeface');
    if (raw) return typeface(raw, lv, theme);
  }
  if (slot === 'sym') return { res: unknown('no symbol font defined'), collection: null };
  return themeFont(theme, 'minor', slot, 'theme');
}

const SCRIPT_SLOT: Record<Script, Exclude<Slot, 'sym'>> = {
  Latn: 'latin',
  other: 'latin',
  Hans: 'ea',
  Hant: 'ea',
  Jpan: 'ea',
  Hang: 'ea',
  Deva: 'cs',
  Arab: 'cs',
  Hebr: 'cs',
  Thai: 'cs',
};

function effectiveFont(f: FontResult, script: Script, theme: Theme | null): Resolved<string> {
  // only an empty theme slot (collection kept, no value) falls back to the script font
  if (f.res.value !== undefined || !f.collection || !theme) return f.res;
  const scriptFont =
    theme && f.collection && script !== 'Latn' && script !== 'other'
      ? theme[f.collection].scripts.get(script)
      : undefined;
  if (scriptFont) return ok(scriptFont, 'theme', theme!.part);
  return unknown(`theme typeface for the ${script} script is empty`, theme?.part);
}

// ---- colour --------------------------------------------------------------------------------

const FILLS = new Set(['solidFill', 'noFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill']);

function colourIn(
  holder: XmlElement | undefined,
  lv: TextLevel,
  env: TextEnv,
): Resolved<ResolvedColour> {
  const el = holder && lv.ns.children(holder).find((c) => isColourElement(lv.ns, c));
  const c = el && resolveColour(el, { ns: lv.ns, theme: env.theme, map: env.map }, env.warn);
  return c ? ok(c, lv.source, lv.part) : unknown('colour could not be resolved', lv.part);
}

function resolveTextColour(levels: readonly TextLevel[], env: TextEnv): Resolved<ResolvedColour> {
  for (const lv of levels) {
    if (lv.unknownReason) return unknown(lv.unknownReason);
    if (lv.fontRef) {
      const { el } = lv.fontRef;
      if (lv.ns.children(el).some((c) => isColourElement(lv.ns, c))) return colourIn(el, lv, env);
      continue;
    }
    const fill = lv.rPr && lv.ns.children(lv.rPr, NS.A).find((c) => FILLS.has(lv.ns.local(c)));
    if (!fill) continue;
    const local = lv.ns.local(fill);
    if (local !== 'solidFill') return unknown(`text fill is ${local}, not a solid colour`, lv.part);
    return colourIn(fill, lv, env);
  }
  return unknown('no text colour defined');
}

// ---- runs ----------------------------------------------------------------------------------

export interface RunInput {
  id: string;
  text: string;
  /** Chain levels starting with the run level. */
  levels: readonly TextLevel[];
  fontScale: number;
  hyperlink: string | null;
  /** The run carries `a:hlinkClick` (even when its target does not resolve). */
  hasHlinkClick?: boolean;
}

const HLINK_DOC: XmlDocument = {
  prolog: '',
  bom: false,
  epilog: '',
  root: {
    type: 'element',
    name: 'a:schemeClr',
    attrs: [
      ['xmlns:a', NS.A],
      ['val', 'hlink'],
    ],
    children: [],
    selfClosing: true,
  },
};
const HLINK_VIEW = nsView(HLINK_DOC);

const CAPS = new Set(['none', 'small', 'all']);

export function resolveRunProps(input: RunInput, env: TextEnv): ResolvedRun {
  const { levels } = input;
  const theme = env.theme;
  const size = first(levels, rPrOf, (ns, e) => num(ns, e, 'sz', 100), ok(18, 'builtInDefault'));
  const lang = first(levels, rPrOf, str('lang'), unknown<string>('no language defined'));
  const { script, mixed } = detectScript(input.text, lang.value);
  const latin = resolveFont(levels, 'latin', theme);
  const ea = resolveFont(levels, 'ea', theme);
  const cs = resolveFont(levels, 'cs', theme);
  const slot = SCRIPT_SLOT[script];
  const chosen = slot === 'latin' ? latin : slot === 'ea' ? ea : cs;
  return deepFreeze({
    id: input.id,
    text: input.text,
    script,
    mixedScript: mixed,
    fonts: {
      latin: latin.res,
      eastAsian: ea.res,
      complexScript: cs.res,
      symbol: resolveFont(levels, 'sym', theme).res,
    },
    effectiveFont: effectiveFont(chosen, script, theme),
    size,
    renderedSize: size.value === undefined ? undefined : size.value * input.fontScale,
    bold: first(levels, rPrOf, (ns, e) => bool(ns, e, 'b'), ok(false, 'builtInDefault'), true),
    italic: first(levels, rPrOf, (ns, e) => bool(ns, e, 'i'), ok(false, 'builtInDefault'), true),
    underline: first(levels, rPrOf, str('u'), ok('none', 'builtInDefault')),
    strike: first(levels, rPrOf, str('strike'), ok('noStrike', 'builtInDefault')),
    caps: first(
      levels,
      rPrOf,
      (ns, e) => {
        const c = ns.attr(e, 'cap');
        return c !== undefined && CAPS.has(c) ? (c as 'none' | 'small' | 'all') : undefined;
      },
      ok<'none' | 'small' | 'all'>('none', 'builtInDefault'),
    ),
    baseline: first(
      levels,
      rPrOf,
      (ns, e) => num(ns, e, 'baseline', 100000),
      ok(0, 'builtInDefault'),
    ),
    colour: runColour(input, env),
    highlight: highlightOf(levels, env),
    lang,
    hyperlink: input.hyperlink,
    charSpacing: first(levels, rPrOf, (ns, e) => num(ns, e, 'spc', 100), ok(0, 'builtInDefault')),
    kern: first(levels, rPrOf, (ns, e) => num(ns, e, 'kern', 100), ok(0, 'builtInDefault')),
    textEffects: textEffectsOf(levels),
  });
}

const TEXT_EFFECTS = new Set(['ln', 'effectLst', 'effectDag']);

/** Outline and effects on the text (`a:ln`, `a:effectLst`, `a:effectDag`) of the first level with any. */
function textEffectsOf(levels: readonly TextLevel[]): Resolved<string | null> {
  for (const lv of levels) {
    const kids = lv.rPr
      ? lv.ns.children(lv.rPr, NS.A).filter((c) => TEXT_EFFECTS.has(lv.ns.local(c)))
      : [];
    if (kids.length) return ok(kids.map((c) => serializeElement(c)).join(''), lv.source, lv.part);
  }
  return ok(null, 'builtInDefault');
}

/** Size (pt) of a run level `rPr` (e.g. `a:endParaRPr`) on top of a paragraph's chain. */
export function chainSize(levels: readonly TextLevel[]): Resolved<number> {
  return first(levels, rPrOf, (ns, e) => num(ns, e, 'sz', 100), ok(18, 'builtInDefault'));
}

/** Hyperlinked runs without an explicit run colour take the theme hyperlink colour. */
function runColour(input: RunInput, env: TextEnv): Resolved<ResolvedColour> {
  const run = input.levels[0];
  const explicit =
    run?.rPr && run.ns.children(run.rPr, NS.A).some((c) => FILLS.has(run.ns.local(c)));
  if (input.hasHlinkClick && !explicit && env.theme) {
    const c = resolveColour(
      HLINK_DOC.root,
      { ns: HLINK_VIEW, theme: env.theme, map: env.map },
      env.warn,
    );
    if (c) return ok(c, 'theme', env.theme.part);
  }
  return resolveTextColour(input.levels, env);
}

function highlightOf(levels: readonly TextLevel[], env: TextEnv): Resolved<ResolvedColour | null> {
  for (const lv of levels) {
    const h = lv.rPr && lv.ns.child(lv.rPr, NS.A, 'highlight');
    if (h) return colourIn(h, lv, env);
  }
  return ok(null, 'builtInDefault');
}

// ---- paragraphs ----------------------------------------------------------------------------

function spacing(ns: NsView, holder: XmlElement): Spacing | undefined {
  const pct = ns.child(holder, NS.A, 'spcPct');
  const pctVal = pct && num(ns, pct, 'val', 100000);
  if (pctVal !== undefined) return { unit: 'pct', value: pctVal };
  const pts = ns.child(holder, NS.A, 'spcPts');
  const ptsVal = pts && num(ns, pts, 'val', 100);
  return ptsVal !== undefined ? { unit: 'pt', value: ptsVal } : undefined;
}

const spacingOf =
  (local: string) =>
  (ns: NsView, e: XmlElement): Spacing | undefined => {
    const c = ns.child(e, NS.A, local);
    return c && spacing(ns, c);
  };

/** First defined child among `locals` in the chain, with its level. */
function firstChild(
  levels: readonly TextLevel[],
  locals: readonly string[],
): { lv: TextLevel; el: XmlElement } | undefined {
  for (const lv of levels) {
    if (!lv.pPr) continue;
    const el = lv.ns.children(lv.pPr, NS.A).find((c) => locals.includes(lv.ns.local(c)));
    if (el) return { lv, el };
  }
  return undefined;
}

function resolveBullet(levels: readonly TextLevel[], env: TextEnv): Resolved<Bullet> {
  const kind = firstChild(levels, ['buNone', 'buAutoNum', 'buChar', 'buBlip']);
  if (!kind) return ok<Bullet>({ type: 'none' }, 'builtInDefault');
  const { lv, el } = kind;
  const local = lv.ns.local(el);
  let b: Bullet;
  if (local === 'buNone') b = { type: 'none' };
  else if (local === 'buBlip') b = { type: 'picture' };
  else if (local === 'buAutoNum')
    b = {
      type: 'autoNumber',
      scheme: lv.ns.attr(el, 'type') ?? 'arabicPeriod',
      startAt: num(lv.ns, el, 'startAt') ?? 1,
    };
  else {
    const font = firstChild(levels, ['buFontTx', 'buFont']);
    const clr = firstChild(levels, ['buClrTx', 'buClr']);
    const sz = firstChild(levels, ['buSzTx', 'buSzPct', 'buSzPts']);
    const face =
      font && font.lv.ns.local(font.el) === 'buFont' && font.lv.ns.attr(font.el, 'typeface');
    b = {
      type: 'char',
      char: lv.ns.attr(el, 'char') ?? '',
      font: face ? (typeface(face, font.lv, env.theme).res.value ?? null) : null,
      colour:
        clr && clr.lv.ns.local(clr.el) === 'buClr'
          ? (colourIn(clr.el, clr.lv, env).value ?? null)
          : null,
      sizePct:
        sz && sz.lv.ns.local(sz.el) === 'buSzPct'
          ? (num(sz.lv.ns, sz.el, 'val', 100000) ?? null)
          : null,
    };
  }
  return ok(b, lv.source, lv.part);
}

/** `levels` start with the paragraph level (`a:pPr`). */
export function resolveParagraphProps(
  id: string,
  level: number,
  levels: readonly TextLevel[],
  env: TextEnv,
): ResolvedParagraph {
  const emu = (name: string) => (ns: NsView, e: XmlElement) => num(ns, e, name);
  return deepFreeze({
    id,
    level,
    alignment: first(levels, pPrOf, str('algn'), ok('l', 'builtInDefault')),
    // OOXML defines indent and marL as 0 when no level sets them
    indent: first(levels, pPrOf, emu('indent'), ok(0, 'builtInDefault')),
    marginLeft: first(levels, pPrOf, emu('marL'), ok(0, 'builtInDefault')),
    lineSpacing: first(
      levels,
      pPrOf,
      spacingOf('lnSpc'),
      ok<Spacing>({ unit: 'pct', value: 1 }, 'builtInDefault'),
    ),
    spaceBefore: first(
      levels,
      pPrOf,
      spacingOf('spcBef'),
      ok<Spacing>({ unit: 'pt', value: 0 }, 'builtInDefault'),
    ),
    spaceAfter: first(
      levels,
      pPrOf,
      spacingOf('spcAft'),
      ok<Spacing>({ unit: 'pt', value: 0 }, 'builtInDefault'),
    ),
    bullet: resolveBullet(levels, env),
    rtl: first(levels, pPrOf, (ns, e) => bool(ns, e, 'rtl'), ok(false, 'builtInDefault')),
  });
}

export function deepFreeze<T>(o: T): T {
  if (o !== null && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
