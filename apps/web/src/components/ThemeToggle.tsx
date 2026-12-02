'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { readThemePref, THEME_PREFS, writeThemePref } from '@/lib/theme';
import type { ThemePref } from '@/lib/theme';

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const onStorage = () => fn();
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
};

const LABELS: Record<ThemePref, string> = { light: 'Light', dark: 'Dark', system: 'System' };

function Icon({ pref }: { pref: ThemePref }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (pref === 'light')
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  if (pref === 'dark')
    return (
      <svg {...common}>
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    );
  return (
    <svg {...common}>
      <rect x="2" y="4" width="20" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

/** Light / Dark / System switch, stored in localStorage and applied site-wide. */
export function ThemeToggle() {
  const pref = useSyncExternalStore(subscribe, readThemePref, () => 'system' as ThemePref);
  const choose = useCallback((p: ThemePref) => {
    writeThemePref(p);
    for (const fn of listeners) fn();
  }, []);
  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className="inline-flex items-center gap-0.5 rounded-full border border-line bg-surface p-0.5"
    >
      {THEME_PREFS.map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={pref === p}
          aria-label={LABELS[p]}
          title={LABELS[p]}
          data-theme-option={p}
          onClick={() => choose(p)}
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
            pref === p ? 'bg-brand-soft text-brand-text' : 'text-muted hover:text-ink'
          }`}
        >
          <Icon pref={p} />
        </button>
      ))}
    </div>
  );
}
