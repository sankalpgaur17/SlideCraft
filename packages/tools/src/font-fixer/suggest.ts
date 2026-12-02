import type { Script } from '@slidecraft/pptx-core';
import type { FontAnalysis, FontRole } from './analyse.js';
import { inList, sameFont, SCRIPT_DEFAULT_FONTS, SELECTABLE_FONTS } from './fonts.js';

export interface FontChoice {
  heading: string;
  body: string;
  /** Font per non-Latin script present in the deck. */
  scripts: Partial<Record<Script, string>>;
}

const THEME_SHARE = 0.5;
const FALLBACK = { heading: 'Calibri Light', body: 'Calibri' } as const;

/** Selectable list (case-insensitive) plus the deck's own theme fonts. */
export function isSelectable(font: string, analysis: FontAnalysis): boolean {
  return (
    inList(font, SELECTABLE_FONTS) ||
    sameFont(font, analysis.themeFonts.major) ||
    sameFont(font, analysis.themeFonts.minor)
  );
}

function mostUsed(analysis: FontAnalysis, role: FontRole): string | undefined {
  const chars = new Map<string, { font: string; n: number }>();
  for (const r of analysis.runs) {
    if (r.role !== role || r.keep || r.unsureReason || r.slot !== 'latin' || !r.font) continue;
    const key = r.font.toLowerCase();
    const e = chars.get(key) ?? { font: r.font, n: 0 };
    e.n += r.text.length;
    chars.set(key, e);
  }
  return [...chars.values()].sort((a, b) => b.n - a.n)[0]?.font;
}

/** Suggested heading, body and script fonts (spec §5.3, rules only). */
export function suggestFonts(analysis: FontAnalysis): FontChoice {
  const { major, minor } = analysis.themeFonts;
  const themeNames = [major, minor, ...Object.values(analysis.themeScriptFonts)];
  let total = 0;
  let themed = 0;
  for (const r of analysis.runs) {
    if (r.keep === 'field') continue;
    total += r.text.length;
    if (themeNames.some((t) => sameFont(r.font, t))) themed += r.text.length;
  }
  const pick = (role: 'heading' | 'body', theme: string | undefined): string => {
    if (total === 0 || themed >= THEME_SHARE * total) return theme ?? FALLBACK[role];
    const used = mostUsed(analysis, role);
    if (used && isSelectable(used, analysis)) return used;
    return theme ?? FALLBACK[role];
  };
  const scripts: Partial<Record<Script, string>> = {};
  for (const s of analysis.scripts) {
    const fallback = SCRIPT_DEFAULT_FONTS[s];
    if (!fallback) continue;
    const themeFont = analysis.themeScriptFonts[s];
    scripts[s] = themeFont && inList(themeFont, SELECTABLE_FONTS) ? themeFont : fallback;
  }
  return { heading: pick('heading', major), body: pick('body', minor), scripts };
}
