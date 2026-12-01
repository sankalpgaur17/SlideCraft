import type { Script } from './types.js';

function charScript(cp: number, cjk: Script): Script | null {
  if (cp >= 0x0900 && cp <= 0x097f) return 'Deva';
  if (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff)
  )
    return 'Arab';
  if (cp >= 0x0590 && cp <= 0x05ff) return 'Hebr';
  if (cp >= 0x0e00 && cp <= 0x0e7f) return 'Thai';
  if (cp >= 0x3040 && cp <= 0x30ff) return 'Jpan';
  if ((cp >= 0xac00 && cp <= 0xd7af) || (cp >= 0x1100 && cp <= 0x11ff)) return 'Hang';
  if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf)) return cjk;
  if (
    (cp >= 0x41 && cp <= 0x5a) ||
    (cp >= 0x61 && cp <= 0x7a) ||
    (cp >= 0xc0 && cp <= 0x24f && cp !== 0xd7 && cp !== 0xf7) ||
    (cp >= 0x1e00 && cp <= 0x1eff)
  )
    return 'Latn';
  return /\p{L}/u.test(String.fromCodePoint(cp)) ? 'other' : null; // digits, spaces, punctuation
}

/**
 * Spec §4.5: per-character Unicode-block rules; the dominant script is the one with the most
 * characters (ties go to the first seen). Han characters follow the run language
 * (ja or any kana in the run → Jpan, zh-TW/HK/MO/Hant → Hant, otherwise Hans). Text without letters reports 'Latn'.
 */
export function detectScript(
  text: string,
  lang: string | undefined,
): { script: Script; mixed: boolean } {
  const l = (lang ?? '').toLowerCase();
  const hant = ['zh-tw', 'zh-hk', 'zh-hant', 'zh-mo'].some((p) => l.startsWith(p));
  const kana = /[\u3040-\u30ff]/.test(text);
  const cjk: Script = l.startsWith('ja') || kana ? 'Jpan' : hant ? 'Hant' : 'Hans';
  const counts = new Map<Script, number>();
  for (const ch of text) {
    const s = charScript(ch.codePointAt(0)!, cjk);
    if (s !== null) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  let best: Script = 'Latn';
  let n = 0;
  for (const [s, c] of counts)
    if (c > n) {
      best = s;
      n = c;
    }
  return { script: best, mixed: counts.size > 1 };
}
