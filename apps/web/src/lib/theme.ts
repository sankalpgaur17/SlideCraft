export type ThemePref = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'slidedeck-theme';
export const THEME_PREFS: readonly ThemePref[] = ['light', 'dark', 'system'];

/** A stored value as a preference; anything unknown means "follow the system". */
export function parseThemePref(value: unknown): ThemePref {
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): Theme {
  if (pref === 'system') return systemDark ? 'dark' : 'light';
  return pref;
}

/** Browser UI colour (`<meta name="theme-color">`) per theme: the page background. */
export const THEME_COLOR: Record<Theme, string> = { light: '#F6F7FB', dark: '#0F1117' };

/**
 * Inline script for `<head>`: sets `data-theme` / `data-theme-pref` on `<html>` before first
 * paint (no flash) and follows system changes and other tabs. It creates and owns the
 * `theme-color` meta (React must not render one: it would add a second copy on hydration).
 * Plain ES5 so it runs before any bundle.
 */
export const THEME_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var c=${JSON.stringify(THEME_COLOR)};var w=window;var doc=document;var m=w.matchMedia?w.matchMedia('(prefers-color-scheme: dark)'):null;function a(){var p=null;try{p=w.localStorage.getItem(k)}catch(e){}if(p!=='light'&&p!=='dark')p='system';var t=p==='system'?(m&&m.matches?'dark':'light'):p;var d=doc.documentElement;d.setAttribute('data-theme',t);d.setAttribute('data-theme-pref',p);d.style.colorScheme=t;var ms=doc.querySelectorAll('meta[name="theme-color"]');if(!ms.length){var n=doc.createElement('meta');n.setAttribute('name','theme-color');doc.head.appendChild(n);ms=[n];}for(var i=0;i<ms.length;i++)ms[i].setAttribute('content',c[t]);}a();if(m&&m.addEventListener)m.addEventListener('change',a);w.addEventListener('storage',function(e){if(e.key===k)a()});}catch(e){}})();`;

/** Applies a theme to the page: `data-theme`, `color-scheme` and the browser UI colour. */
export function applyTheme(pref: ThemePref, theme: Theme, doc: Document = document): void {
  const root = doc.documentElement;
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-theme-pref', pref);
  root.style.colorScheme = theme;
  let metas = [...doc.querySelectorAll('meta[name="theme-color"]')];
  if (!metas.length) {
    const meta = doc.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    doc.head.appendChild(meta);
    metas = [meta];
  }
  for (const m of metas) m.setAttribute('content', THEME_COLOR[theme]);
}

/** Reads the stored preference (safe when storage is blocked). */
export function readThemePref(): ThemePref {
  try {
    return parseThemePref(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

/** Stores the preference and applies it to the page at once. */
export function writeThemePref(pref: ThemePref): void {
  try {
    if (pref === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // storage blocked: still apply for this page view
  }
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  applyTheme(pref, resolveTheme(pref, systemDark));
}
