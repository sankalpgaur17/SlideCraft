/** Languages of the content pages. English is the default (no URL prefix); the rest live under /<code>/. */
export const LANGS = ['en', 'hi', 'fr', 'de', 'es', 'zh', 'ja', 'it'] as const;
export type Lang = (typeof LANGS)[number];
export const OTHER_LANGS = LANGS.filter((l) => l !== 'en');

export const LANG_INFO: Record<Lang, { name: string; locale: string }> = {
  en: { name: 'English', locale: 'en_IN' },
  hi: { name: 'हिन्दी', locale: 'hi_IN' },
  fr: { name: 'Français', locale: 'fr_FR' },
  de: { name: 'Deutsch', locale: 'de_DE' },
  es: { name: 'Español', locale: 'es_ES' },
  zh: { name: '简体中文', locale: 'zh_CN' },
  ja: { name: '日本語', locale: 'ja_JP' },
  it: { name: 'Italiano', locale: 'it_IT' },
};

/** `/guides/x` for English, `/fr/guides/x` for the rest. */
export const langPath = (lang: Lang, path: string): string =>
  lang === 'en' ? path : `/${lang}${path}`;

export const isLang = (v: string): v is Lang => (LANGS as readonly string[]).includes(v);
