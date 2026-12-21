import type { Script } from '@slidecraft/pptx-core';

/**
 * Font fallbacks: the deck's own face first (used when the viewer has it), then a free face with
 * the same metrics where one exists (Carlito for Calibri, Caladea for Cambria, Liberation for
 * Arial, Times New Roman and Courier New), then a generic family. Text in other scripts adds the
 * usual system faces for that script. The web app ships only Latin web fonts (Inter, Fraunces),
 * so Devanagari, Arabic, Hebrew and CJK always come from the system.
 */
const METRIC_TWINS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  calibri: ['Carlito', 'Liberation Sans', 'Arial'],
  'calibri light': ['Calibri', 'Carlito', 'Liberation Sans', 'Arial'],
  cambria: ['Caladea', 'Liberation Serif', 'Times New Roman'],
  arial: ['Liberation Sans', 'Helvetica', 'Arimo'],
  helvetica: ['Arial', 'Liberation Sans'],
  'times new roman': ['Liberation Serif', 'Tinos', 'Times'],
  'courier new': ['Liberation Mono', 'Cousine', 'Courier'],
  aptos: ['Segoe UI', 'Inter', 'Liberation Sans'],
  'aptos display': ['Aptos', 'Segoe UI', 'Inter', 'Liberation Sans'],
  'segoe ui': ['Inter', 'Liberation Sans'],
  georgia: ['Gelasio', 'Liberation Serif'],
});

const SERIF = /serif|times|garamond|georgia|cambria|book|roman|minion|palatino|caslon|baskerville/i;
const MONO = /mono|courier|consolas|code|menlo/i;

const SCRIPT_FACES: Partial<Record<Script, readonly string[]>> = {
  Deva: ['Nirmala UI', 'Mangal', 'Noto Sans Devanagari', 'Kohinoor Devanagari', 'Lohit Devanagari'],
  Arab: ['Segoe UI', 'Arial', 'Noto Naskh Arabic', 'Noto Sans Arabic', 'Geeza Pro', 'DejaVu Sans'],
  Hebr: ['Segoe UI', 'Arial', 'Noto Sans Hebrew', 'DejaVu Sans'],
  Hans: ['Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', 'WenQuanYi Zen Hei'],
  Hant: ['Microsoft JhengHei', 'PingFang TC', 'Noto Sans CJK TC', 'WenQuanYi Zen Hei'],
  Jpan: ['Yu Gothic', 'Meiryo', 'Hiragino Sans', 'Noto Sans CJK JP', 'IPAGothic'],
  Hang: ['Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans CJK KR', 'WenQuanYi Zen Hei'],
  Thai: ['Leelawadee UI', 'Tahoma', 'Noto Sans Thai', 'Loma'],
};

const quote = (f: string): string => (/^[a-z-]+$/i.test(f) ? f : `"${f.replace(/"/g, '')}"`);

/** CSS font-family list for a deck typeface and the script of its text. */
export function fontStack(face: string | undefined, script: Script = 'Latn'): string {
  const name = (face ?? '').trim();
  const key = name.toLowerCase();
  const list: string[] = [];
  const add = (f: string): void => {
    if (f && !list.some((x) => x.toLowerCase() === f.toLowerCase())) list.push(f);
  };
  if (name && !name.startsWith('+')) add(name);
  for (const f of METRIC_TWINS[key] ?? []) add(f);
  for (const f of SCRIPT_FACES[script] ?? []) add(f);
  const generic = MONO.test(key) ? 'monospace' : SERIF.test(key) ? 'serif' : 'sans-serif';
  return [...list.map(quote), generic].join(', ');
}
