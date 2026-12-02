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

/**
 * Inline script for `<head>`: sets `data-theme` / `data-theme-pref` on `<html>` before first
 * paint (no flash), follows system changes and other tabs, and exposes
 * `window.__slidedeckApplyTheme` for the toggle. Plain ES5 so it runs before any bundle.
 */
export const THEME_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var w=window;var m=w.matchMedia?w.matchMedia('(prefers-color-scheme: dark)'):null;function a(){var p=null;try{p=w.localStorage.getItem(k)}catch(e){}if(p!=='light'&&p!=='dark')p='system';var t=p==='system'?(m&&m.matches?'dark':'light'):p;var d=document.documentElement;d.setAttribute('data-theme',t);d.setAttribute('data-theme-pref',p);d.style.colorScheme=t;}a();if(m&&m.addEventListener)m.addEventListener('change',a);w.addEventListener('storage',function(e){if(e.key===k)a()});w.__slidedeckApplyTheme=a;}catch(e){}})();`;

declare global {
  interface Window {
    __slidedeckApplyTheme?: () => void;
  }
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
  if (window.__slidedeckApplyTheme && pref !== 'system') {
    window.__slidedeckApplyTheme();
    return;
  }
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  const theme = resolveTheme(pref, systemDark);
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-theme-pref', pref);
  root.style.colorScheme = theme;
}
