'use client';

import { useCallback, useEffect, useState } from 'react';
import { gatewayConfig } from '../ai-tools/config';
import { gatewayReady } from '../ai-tools/gateway';
import type { GatewayConfig, GatewayErrorCode } from '../ai-tools/gateway';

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

/** `checking`: asking the gateway; `ready`: it is open for this browser; `off`: it is not. */
export type AiCheckStatus = 'checking' | 'ready' | 'off';

export interface AiCheckState {
  /** A gateway is configured: the AI check section is shown (a switch, or the calm off line). */
  available: boolean;
  /** What `GET /v1/health` said (`off`: closed, no or a wrong dev token, or unreachable). */
  status: AiCheckStatus;
  /** Why it is `off` (null otherwise). */
  offCode: GatewayErrorCode | null;
  on: boolean;
  setOn: (on: boolean) => void;
  /** Where the AI calls go for this run, or null (switched off, not available or not open). */
  gateway: GatewayConfig | null;
}

/**
 * The AI check switch of one page. Without a configured gateway it is unavailable: no switch,
 * no network, the page runs rules-only exactly as before. With one, the page asks
 * `GET /v1/health` once (no deck content) and offers the switch only when the gateway is open
 * for this browser; otherwise it shows a calm line and runs rules-only. (The worker asks health
 * again before its first request, so no deck text is ever sent to a gateway that would refuse
 * it.) Read after mount (the static pages are rendered without storage).
 */
export function useAiCheck(): AiCheckState {
  const [config, setConfig] = useState<GatewayConfig | null>(null);
  const [status, setStatus] = useState<AiCheckStatus>('checking');
  const [offCode, setOffCode] = useState<GatewayErrorCode | null>(null);
  const [on, setOnState] = useState(true);
  useEffect(() => {
    const c = gatewayConfig();
    setConfig(c);
    setOnState(readAiCheck());
    if (!c) return;
    let live = true;
    void gatewayReady(c).then(
      (err) => {
        if (!live) return;
        setStatus(err ? 'off' : 'ready');
        setOffCode(err?.code ?? null);
      },
      () => live && setStatus('off'),
    );
    return () => {
      live = false;
    };
  }, []);
  const setOn = useCallback((v: boolean) => {
    setOnState(v);
    writeAiCheck(v);
  }, []);
  return {
    available: config !== null,
    status,
    offCode,
    on,
    setOn,
    gateway: config && on && status !== 'off' ? config : null,
  };
}

/** The calm line shown instead of the switch when the gateway is not open for this browser. */
export const aiCheckOffLine = (code: GatewayErrorCode | null): string =>
  code === 'AI_NOT_SWITCHED_ON'
    ? 'AI check: our AI is not switched on yet, so this page uses our rules only.'
    : code === 'PASS_REQUIRED' || code === 'PLAN_TOO_LOW'
      ? 'AI check comes with Premium and Max, so this page uses our rules only.'
      : code === 'PASS_EXPIRED'
        ? 'AI check: your pass has ended, so this page uses our rules only.'
        : code === 'LIMIT_REACHED'
          ? 'AI check: your AI usage is used up for now (it renews every 6 hours), so this page uses our rules only.'
          : 'AI check is not available right now, so this page uses our rules only.';

/** The Quality scan's free AI check on its page (no switch: it runs on every scan). */
export interface ScanAiState {
  /** A gateway is configured: snippets may be sent, so the page says so. */
  available: boolean;
  status: AiCheckStatus;
  offCode: GatewayErrorCode | null;
  /** Where the scan's AI calls go (no pass token), or null (none configured, or not open). */
  gateway: GatewayConfig | null;
}

/**
 * Readiness of the scan's AI check: like `useAiCheck`, but the scan needs no pass, so a gateway
 * that is open for public tasks counts as ready (only a closed or unreachable gateway is off).
 * While the answer is pending the gateway is passed on: the worker asks health again before it
 * sends anything.
 */
export function useScanAi(): ScanAiState {
  const [config, setConfig] = useState<GatewayConfig | null>(null);
  const [status, setStatus] = useState<AiCheckStatus>('checking');
  const [offCode, setOffCode] = useState<GatewayErrorCode | null>(null);
  useEffect(() => {
    const c = gatewayConfig();
    if (!c) return;
    const { passToken: _pass, ...withoutPass } = c;
    void _pass;
    setConfig(withoutPass);
    let live = true;
    void gatewayReady(withoutPass, undefined, { publicTask: true }).then(
      (err) => {
        if (!live) return;
        setStatus(err ? 'off' : 'ready');
        setOffCode(err?.code ?? null);
      },
      () => live && setStatus('off'),
    );
    return () => {
      live = false;
    };
  }, []);
  return {
    available: config !== null,
    status,
    offCode,
    gateway: config && status !== 'off' ? config : null,
  };
}
