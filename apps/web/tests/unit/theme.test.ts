import { describe, expect, it } from 'vitest';
import {
  parseThemePref,
  resolveTheme,
  THEME_COLOR,
  THEME_SCRIPT,
  THEME_STORAGE_KEY,
} from '@/lib/theme';

interface FakeEnv {
  stored: string | null;
  systemDark: boolean;
  storageThrows?: boolean;
  /** theme-color metas already in the head. */
  metas?: number;
}

/** Runs the inline head script against fake window/document objects. */
function runScript(env: FakeEnv) {
  const attrs: Record<string, string> = {};
  const mqListeners: (() => void)[] = [];
  const winListeners: Record<string, ((e: { key: string }) => void)[]> = {};
  const mq = {
    matches: env.systemDark,
    addEventListener: (_: string, fn: () => void) => mqListeners.push(fn),
  };
  const win: Record<string, unknown> = {
    localStorage: {
      getItem: (k: string) => {
        if (env.storageThrows) throw new Error('blocked');
        return k === THEME_STORAGE_KEY ? env.stored : null;
      },
    },
    matchMedia: () => mq,
    addEventListener: (type: string, fn: (e: { key: string }) => void) =>
      (winListeners[type] ??= []).push(fn),
  };
  const documentElement = {
    style: {} as Record<string, string>,
    setAttribute: (k: string, v: string) => (attrs[k] = v),
  };
  const metas = Array.from({ length: env.metas ?? 1 }, () => ({
    content: '',
    setAttribute(_: string, v: string) {
      this.content = v;
    },
  }));
  const doc = {
    documentElement,
    head: { appendChild: (m: (typeof metas)[number]) => metas.push(m) },
    createElement: () => ({
      content: '',
      setAttribute(k: string, v: string) {
        if (k === 'content') this.content = v;
      },
    }),
    querySelectorAll: (sel: string) => (sel === 'meta[name="theme-color"]' ? metas : []),
  };
  new Function('window', 'document', THEME_SCRIPT)(win, doc);
  return {
    attrs,
    style: documentElement.style,
    mq,
    mqListeners,
    winListeners,
    win,
    metas,
  };
}

describe('theme helpers', () => {
  it('parses stored preferences, defaulting to system', () => {
    expect(parseThemePref('light')).toBe('light');
    expect(parseThemePref('dark')).toBe('dark');
    expect(parseThemePref('system')).toBe('system');
    expect(parseThemePref(null)).toBe('system');
    expect(parseThemePref('purple')).toBe('system');
  });

  it('resolves a preference against the system setting', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});

describe('inline theme script', () => {
  it('defaults to the system theme', () => {
    expect(runScript({ stored: null, systemDark: true }).attrs).toEqual({
      'data-theme': 'dark',
      'data-theme-pref': 'system',
    });
    expect(runScript({ stored: null, systemDark: false }).attrs['data-theme']).toBe('light');
  });

  it('applies a stored choice over the system setting', () => {
    const r = runScript({ stored: 'light', systemDark: true });
    expect(r.attrs).toEqual({ 'data-theme': 'light', 'data-theme-pref': 'light' });
    expect(r.style.colorScheme).toBe('light');
  });

  it('follows system changes while on system', () => {
    const r = runScript({ stored: null, systemDark: false });
    r.mq.matches = true;
    r.mqListeners.forEach((fn) => fn());
    expect(r.attrs['data-theme']).toBe('dark');
  });

  it('follows changes made in other tabs', () => {
    const env = { stored: null as string | null, systemDark: false };
    const r = runScript(env);
    env.stored = 'dark';
    r.winListeners.storage?.forEach((fn) => fn({ key: THEME_STORAGE_KEY }));
    expect(r.attrs['data-theme']).toBe('dark');
  });

  it('creates the theme-color meta once and keeps it in step', () => {
    const r = runScript({ stored: 'dark', systemDark: false, metas: 0 });
    expect(r.metas.map((m) => m.content)).toEqual([THEME_COLOR.dark]);
    r.mq.matches = true;
    r.mqListeners.forEach((fn) => fn());
    expect(r.metas).toHaveLength(1);
    const light = runScript({ stored: 'light', systemDark: true, metas: 2 });
    expect(light.metas.map((m) => m.content)).toEqual([THEME_COLOR.light, THEME_COLOR.light]);
  });

  it('survives blocked storage', () => {
    expect(runScript({ stored: 'dark', systemDark: false, storageThrows: true }).attrs).toEqual({
      'data-theme': 'light',
      'data-theme-pref': 'system',
    });
  });
});
