import { beginEdit, fontView } from '@slidecraft/pptx-core';
import type { Deck, FontCollection, FontSlot, FontTarget, Operation } from '@slidecraft/pptx-core';
import type { FontAnalysis, RunFontInfo } from './analyse.js';
import type { FontChoice } from './suggest.js';

export interface UnsureItem {
  id: string;
  text: string;
  currentFont: string | undefined;
  size: number | undefined;
  slide: number;
  /**
   * `notAtTarget`: planned, but the run did not resolve to its target, so it was left
   * unchanged; `wouldNotFit`: the new font would make its text no longer fit (fit guard).
   */
  reason: 'role' | 'rareShortFont' | 'notAtTarget' | 'wouldNotFit';
  signals: RunFontInfo['signals'];
}

export interface FontFixPlan {
  ops: Operation[];
  /** Run id → every slot's font after the fix, for planned runs (verifier expectations). */
  expectedFonts: Map<string, Partial<Record<FontSlot, string>>>;
  fixedRuns: string[];
  kept: { runId: string; reason: string }[];
  unsure: UnsureItem[];
  /**
   * Runs not planned (kept, unsure, unplanned) whose font was undefined (no theme script entry)
   * and becomes defined by a new theme script entry that planned runs need. Their new font is
   * in `expectedFonts`; they are listed so the change is reported, not silently accepted.
   */
  fontNowDefined: string[];
}

type Role = 'heading' | 'body';
type FontView = Record<FontSlot, string | undefined>;

const SLOTS: FontSlot[] = ['latin', 'eastAsian', 'complexScript'];
const REF_SUFFIX: Record<FontSlot, string> = { latin: 'lt', eastAsian: 'ea', complexScript: 'cs' };
const NON_EDITABLE = new Set(['shapeStyle', 'tableStyle']);

const themeRef = (role: Role, slot: FontSlot): string =>
  `+${role === 'heading' ? 'mj' : 'mn'}-${REF_SUFFIX[slot]}`;
const collectionOf = (role: Role): FontCollection => (role === 'heading' ? 'major' : 'minor');
const paraOf = (runId: string): string => runId.slice(0, runId.lastIndexOf('/'));
const runOp = (id: string, slot: FontSlot, typeface: string): Operation => ({
  op: 'setFontRef',
  target: { kind: 'run', id },
  slot,
  typeface,
});

/**
 * Theme operations: heading/body latin fonts and script entries for every master's theme.
 * A missing script entry is added only for scripts of planned runs (`needed`): adding it would
 * give every other run of that script a font it did not have.
 */
function themeOps(deck: Deck, choice: FontChoice, needed: ReadonlySet<string>): Operation[] {
  const ops: Operation[] = [];
  const seen = new Set<string>();
  for (const master of deck.masterParts) {
    const tf = deck.themeFonts(master);
    if (!tf || seen.has(tf.part)) continue;
    seen.add(tf.part);
    const latin: Record<FontCollection, string> = { major: choice.heading, minor: choice.body };
    for (const c of ['major', 'minor'] as const) {
      if (tf[c].latin !== latin[c])
        ops.push({
          op: 'setThemeFont',
          theme: tf.part,
          collection: c,
          slot: 'latin',
          typeface: latin[c],
        });
      for (const [script, face] of Object.entries(choice.scripts)) {
        const current = tf[c].scripts.get(script);
        if (face && current !== face && (current !== undefined || needed.has(script)))
          ops.push({
            op: 'setThemeScriptFont',
            theme: tf.part,
            collection: c,
            script,
            typeface: face,
          });
      }
    }
  }
  return ops;
}

/** The concrete font a theme reference resolves to for a run, after the theme operations. */
function targetFont(deck: Deck, info: RunFontInfo, role: Role): string | undefined {
  const master = deck.slides[info.slide - 1]?.masterPart;
  const tf = master ? deck.themeFonts(master) : null;
  if (!tf) return undefined;
  const coll = tf[collectionOf(role)];
  const face = coll[info.slot] || (info.slot === 'latin' ? '' : coll.scripts.get(info.script));
  return face || undefined;
}

const viewOf = (deck: Deck, id: string): FontView => fontView(deck.resolveRun(id));

/**
 * Plans the font fix (spec §5.4, §6.4-3): theme operations first, then `setFontRef` to theme
 * references at the place each font is defined (a shared level only when every run inheriting
 * from it is planned with the same role), then pins for every other run whose font would change.
 * Works out the effect by applying the operations to the deck in a trial edit that is undone
 * before returning, so all returned operations are meant for one `apply` call.
 *
 * Temporarily mutates `deck` (and restores it before returning): not safe to call while
 * anything else uses the same `Deck` concurrently.
 */
export function planFontFix(
  deck: Deck,
  analysis: FontAnalysis,
  choice: FontChoice,
  overrides?: ReadonlyMap<string, 'heading' | 'body' | 'keep'>,
): FontFixPlan {
  return planWith(deck, analysis, choice, overrides, new Set());
}

/**
 * @internal `planFontFix` with runs to leave unchanged: `demoted` (`notAtTarget`), `fitKept`
 * (`wouldNotFit`, left for review) and `excluded` (kept as `excluded`, reported by the caller).
 */
export function planWith(
  deck: Deck,
  analysis: FontAnalysis,
  choice: FontChoice,
  overrides: ReadonlyMap<string, 'heading' | 'body' | 'keep'> | undefined,
  demoted: ReadonlySet<string>,
  fitKept: ReadonlySet<string> = new Set(),
  excluded: ReadonlySet<string> = new Set(),
): FontFixPlan {
  const infos = new Map(analysis.runs.map((r) => [r.runId, r]));
  const roles = new Map<string, Role>();
  const kept: FontFixPlan['kept'] = [];
  const unsure: UnsureItem[] = [];
  const item = (r: RunFontInfo, reason: UnsureItem['reason']): UnsureItem => {
    const res = deck.resolveRun(r.runId);
    return {
      id: r.runId,
      text: r.text,
      currentFont: r.font,
      size: res.renderedSize ?? res.size.value,
      slide: r.slide,
      reason,
      signals: r.signals,
    };
  };
  const fields: RunFontInfo[] = [];
  for (const r of analysis.runs) {
    const o = overrides?.get(r.runId);
    if (excluded.has(r.runId)) kept.push({ runId: r.runId, reason: 'excluded' });
    else if (fitKept.has(r.runId)) unsure.push(item(r, 'wouldNotFit'));
    else if (demoted.has(r.runId)) unsure.push(item(r, 'notAtTarget'));
    else if (o === 'keep') kept.push({ runId: r.runId, reason: 'chosen' });
    else if (o) roles.set(r.runId, o);
    else if (r.keep === 'field') fields.push(r);
    else if (r.keep) kept.push({ runId: r.runId, reason: r.keep });
    else if (r.unsureReason) unsure.push(item(r, r.unsureReason));
    else roles.set(r.runId, r.role as Role);
  }
  // a field follows planned text in its paragraph, otherwise it is kept
  const paraRole = new Map<string, Role>();
  for (const [id, role] of roles) if (!paraRole.has(paraOf(id))) paraRole.set(paraOf(id), role);
  for (const f of fields) {
    const role = paraRole.get(paraOf(f.runId));
    if (role) roles.set(f.runId, role);
    else kept.push({ runId: f.runId, reason: 'field' });
  }

  const before = new Map([...infos.keys()].map((id) => [id, viewOf(deck, id)]));
  // kept fields drawn in a theme font (slide numbers, dates) follow the theme's new fonts, as
  // they do in PowerPoint, rather than being pinned to the old font
  const themeFields = new Set(
    kept
      .filter((k) => k.reason === 'field')
      .map((k) => k.runId)
      .filter((id) => deck.resolveRun(id).effectiveFont.source === 'theme'),
  );
  const followed = new Set<string>();
  const needed = new Set([...roles.keys()].map((id) => infos.get(id)!.script));
  const theme = themeOps(deck, choice, needed);
  const edit = beginEdit(deck);
  try {
    if (theme.length) edit.apply(theme);
    // runs whose script slot is not yet at its theme reference
    const needs: { id: string; slot: FontSlot; ref: string }[] = [];
    const targets = new Map<string, string>();
    for (const [id, role] of [...roles]) {
      const info = infos.get(id)!;
      const want = targetFont(deck, info, role);
      if (want === undefined) {
        roles.delete(id);
        kept.push({ runId: id, reason: 'noThemeFont' });
        continue;
      }
      targets.set(id, want);
      const eff = deck.resolveRun(id).effectiveFont;
      if (eff.value !== want || eff.source !== 'theme')
        needs.push({ id, slot: info.slot, ref: themeRef(role, info.slot) });
    }

    const fontOps: Operation[] = [];
    const levelDone = new Map<string, boolean>();
    for (const n of needs) {
      const origin = deck.fontOrigin(n.id, n.slot);
      if (origin?.kind === 'level' && !NON_EDITABLE.has(origin.owner)) {
        const key = `${n.slot}|${JSON.stringify(origin)}`;
        let shared = levelDone.get(key);
        if (shared === undefined) {
          shared = deck
            .fontInheritors(origin, n.slot)
            .filter((id) => infos.has(id))
            .every((id) => {
              const role = roles.get(id);
              return role !== undefined && themeRef(role, n.slot) === n.ref;
            });
          levelDone.set(key, shared);
          if (shared) fontOps.push(levelOp(origin, n.slot, n.ref));
        }
        if (shared) continue;
      }
      fontOps.push(runOp(n.id, n.slot, n.ref));
    }
    if (fontOps.length) edit.apply(fontOps);

    const expectedFonts = new Map<string, Partial<Record<FontSlot, string>>>();
    const pins: Operation[] = [];
    const missed: string[] = [];
    const fixedRuns: string[] = [];
    const fontNowDefined = new Set<string>();
    for (const [id, old] of before) {
      const now = viewOf(deck, id);
      if (roles.has(id)) {
        const eff = deck.resolveRun(id).effectiveFont;
        if (eff.value !== targets.get(id) || eff.source !== 'theme') missed.push(id);
        expectedFonts.set(id, definedSlots(now));
        if (SLOTS.some((s) => now[s] !== old[s])) fixedRuns.push(id);
        continue;
      }
      if (themeFields.has(id) && deck.resolveRun(id).effectiveFont.source === 'theme') {
        if (SLOTS.some((s) => now[s] !== old[s])) {
          expectedFonts.set(id, definedSlots(now));
          fixedRuns.push(id);
          followed.add(id);
        }
        continue;
      }
      for (const s of SLOTS) {
        if (now[s] === old[s]) continue;
        if (old[s] !== undefined) pins.push(runOp(id, s, old[s]!));
        else {
          expectedFonts.set(id, { ...expectedFonts.get(id), [s]: now[s] });
          fontNowDefined.add(id);
        }
      }
    }
    if (missed.length) {
      edit.undoAll();
      return planWith(
        deck,
        analysis,
        choice,
        overrides,
        new Set([...demoted, ...missed]),
        fitKept,
        excluded,
      );
    }
    return {
      ops: [...theme, ...fontOps, ...pins],
      expectedFonts,
      fixedRuns,
      kept: kept.filter((k) => !followed.has(k.runId)),
      unsure,
      fontNowDefined: [...fontNowDefined],
    };
  } finally {
    edit.undoAll();
  }
}

function levelOp(target: FontTarget, slot: FontSlot, typeface: string): Operation {
  return { op: 'setFontRef', target, slot, typeface };
}

function definedSlots(v: FontView): Partial<Record<FontSlot, string>> {
  const out: Partial<Record<FontSlot, string>> = {};
  for (const s of SLOTS) if (v[s] !== undefined) out[s] = v[s];
  return out;
}
