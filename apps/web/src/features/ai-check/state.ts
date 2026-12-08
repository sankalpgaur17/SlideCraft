'use client';

import { useCallback, useEffect, useState } from 'react';
import { gatewayConfig } from '../ai-tools/config';
import type { GatewayConfig } from '../ai-tools/gateway';

/** The visitor's choice for the AI check on the fix and check pages (absent: on). */
export const AI_CHECK_KEY = 'slidedeck.aiCheck';

/** Same wording as the AI tool pages, for the text the AI check sends. */
export const AI_CHECK_CONSENT =
  'Your slide text is sent to our AI to do this. It is not stored. Your file stays on your device.';

type Store = Pick<Storage, 'getItem' | 'setItem'> | null;

const store = (): Store => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** The remembered choice: on unless the visitor turned it off (storage that throws: on). */
export function readAiCheck(storage: Store = store()): boolean {
  try {
    return storage?.getItem(AI_CHECK_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Remembers the choice in this browser (ignored when storage is not allowed). */
export function writeAiCheck(on: boolean, storage: Store = store()): void {
  try {
    storage?.setItem(AI_CHECK_KEY, on ? 'on' : 'off');
  } catch {
    // not remembered: the page still works
  }
}

export interface AiCheckState {
  /** A gateway is configured: the switch is shown. */
  available: boolean;
  on: boolean;
  setOn: (on: boolean) => void;
  /** Where the AI calls go for this run, or null (switched off or not available). */
  gateway: GatewayConfig | null;
}

/**
 * The AI check switch of one page. Without a configured gateway it is unavailable: no switch,
 * no network, the page runs rules-only exactly as before. Read after mount (the static pages
 * are rendered without storage).
 */
export function useAiCheck(): AiCheckState {
  const [config, setConfig] = useState<GatewayConfig | null>(null);
  const [on, setOnState] = useState(true);
  useEffect(() => {
    setConfig(gatewayConfig());
    setOnState(readAiCheck());
  }, []);
  const setOn = useCallback((v: boolean) => {
    setOnState(v);
    writeAiCheck(v);
  }, []);
  return { available: config !== null, on, setOn, gateway: config && on ? config : null };
}
