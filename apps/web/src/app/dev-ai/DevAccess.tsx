'use client';

import { useEffect, useState } from 'react';
import { DEV_TOKEN_KEY } from '@/features/ai-tools/config';

/** Saves the private test token in this browser only (never sent anywhere except the AI gateway). */
export function DevAccess() {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [value, setValue] = useState('');

  useEffect(() => {
    try {
      setSaved(!!localStorage.getItem(DEV_TOKEN_KEY));
    } catch {
      setSaved(false);
    }
  }, []);

  const save = () => {
    try {
      // pasted tokens often carry a trailing space or newline
      localStorage.setItem(DEV_TOKEN_KEY, value.replace(/\s+/g, ''));
      setValue('');
      setSaved(true);
    } catch {
      setSaved(false);
    }
  };
  const clear = () => {
    try {
      localStorage.removeItem(DEV_TOKEN_KEY);
    } catch {
      /* nothing to clear */
    }
    setSaved(false);
  };

  return (
    <div className="mt-6 max-w-md">
      <label htmlFor="dev-token" className="block text-sm font-medium text-ink">
        Test token
      </label>
      <input
        id="dev-token"
        type="password"
        autoComplete="off"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="mt-1 w-full rounded-md border border-line bg-surface-2 px-3 py-2 text-ink"
      />
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={save}
          disabled={!value.trim()}
          className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-on-brand disabled:opacity-50"
        >
          Save in this browser
        </button>
        <button
          type="button"
          onClick={clear}
          className="rounded-md border border-line px-4 py-2 text-sm text-ink"
        >
          Remove
        </button>
      </div>
      <p role="status" className="mt-3 text-sm text-muted">
        {saved === null ? '' : saved ? 'A token is saved in this browser.' : 'No token saved.'}
      </p>
    </div>
  );
}
