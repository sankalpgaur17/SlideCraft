import type { Script } from '@slidecraft/pptx-core';

/** Fonts the fixer may suggest or the user may pick (spec §5.3; verify against Office lists before release). */
export const SELECTABLE_FONTS: readonly string[] = [
  'Aptos',
  'Aptos Display',
  'Calibri',
  'Calibri Light',
  'Cambria',
  'Arial',
  'Arial Black',
  'Georgia',
  'Verdana',
  'Tahoma',
  'Trebuchet MS',
  'Times New Roman',
  'Century Gothic',
  'Garamond',
  'Segoe UI',
  'Nirmala UI',
  'Leelawadee UI',
  'Yu Gothic',
  'Microsoft YaHei',
  'Microsoft JhengHei',
  'Malgun Gothic',
];

/** Monospace fonts: code and data, kept on purpose (spec §5.2). */
export const MONOSPACE_FONTS: readonly string[] = [
  'Consolas',
  'Courier New',
  'Courier',
  'Lucida Console',
  'Menlo',
  'Monaco',
  'Cascadia Code',
  'Cascadia Mono',
  'Source Code Pro',
  'Fira Code',
  'JetBrains Mono',
  'Roboto Mono',
];

/** Symbol and icon fonts, kept on purpose (spec §5.2). */
export const SYMBOL_FONTS: readonly string[] = [
  'Wingdings',
  'Wingdings 2',
  'Wingdings 3',
  'Webdings',
  'Symbol',
  'Marlett',
  'MT Extra',
  'Segoe UI Symbol',
  'Segoe UI Emoji',
  'Segoe MDL2 Assets',
  'Segoe Fluent Icons',
];

/** Default font per non-Latin script (spec §5.3). */
export const SCRIPT_DEFAULT_FONTS: Readonly<Partial<Record<Script, string>>> = {
  Deva: 'Nirmala UI',
  Arab: 'Arial',
  Hebr: 'Arial',
  Thai: 'Leelawadee UI',
  Jpan: 'Yu Gothic',
  Hans: 'Microsoft YaHei',
  Hant: 'Microsoft JhengHei',
  Hang: 'Malgun Gothic',
};

/** Case-insensitive font-name match against a list. */
export function inList(font: string | undefined, list: readonly string[]): boolean {
  if (font === undefined) return false;
  const f = font.trim().toLowerCase();
  return list.some((x) => x.toLowerCase() === f);
}

export const sameFont = (a: string | undefined, b: string | undefined): boolean =>
  a !== undefined && b !== undefined && a.trim().toLowerCase() === b.trim().toLowerCase();
