'use client';

import { useCallback, useEffect, useState } from 'react';
import { effectivePricing } from '@/lib/pricing';
import type { Plan, Pricing, Tier } from '@/lib/pricing';
import { tierCovers } from '@/lib/tools';
import { gatewayConfig } from '../ai-tools/config';
import { PassClient } from './client';
import type { PassStatus } from './client';

export type Access = 'checking' | 'open' | 'locked';

export interface AccessInput {
  paywall: Pricing['paywall'];
  /** A gateway is configured (no gateway: there is no pass to sell, nothing is locked). */
  gateway: boolean;
  /** The gateway's mode from `/v1/health` (`dev` keeps everything open for the owner). */
  mode: string | null;
  status: Pick<PassStatus, 'active' | 'plan'> | null;
}

/**
 * Whether a tool that needs `need` is open in this browser. Free tools are always open; with the
 * paywall `off` (the default of pricing.json) or the gateway in `dev` mode everything is open
 * (the beta); otherwise an active pass of the needed plan or higher opens it. Paid non-AI tools
 * run in the browser, so this gate is client-side only (accepted in the design); AI calls are
 * checked by the gateway itself.
 */
export function decideAccess(need: Tier, i: AccessInput): 'open' | 'locked' {
  if (need === 'free' || i.paywall === 'off' || !i.gateway || i.mode === 'dev') return 'open';
  return i.status?.active && tierCovers(i.status.plan, need) ? 'open' : 'locked';
}

/** The pass client for this page's gateway, or null when none is configured. */
export function passClient(): PassClient | null {
  const c = gatewayConfig();
  return c ? new PassClient(c.url) : null;
}

let modeCache: Promise<string | null> | null = null;

/**
 * The access of one page to a tool needing `need`, and this browser's pass. Asks the network
 * only when the paywall is on and the tool is not free (the gateway's mode once per page view,
 * the pass status cached for the session).
 */
export function useAccess(need: Tier): {
  access: Access;
  plan: Plan | null;
  refresh: () => void;
} {
  // the build's paywall is off (the default): open from the first render, no flash
  const [access, setAccess] = useState<Access>(() =>
    need === 'free' || effectivePricing().paywall === 'off' ? 'open' : 'checking',
  );
  const [plan, setPlan] = useState<Plan | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const pricing = effectivePricing();
    const config = gatewayConfig();
    const base = { paywall: pricing.paywall, gateway: !!config, mode: null, status: null };
    if (decideAccess(need, base) === 'open' || !config) {
      setAccess('open');
      return;
    }
    const client = new PassClient(config.url);
    modeCache ??= client.mode(config.devToken);
    void Promise.all([modeCache, client.status().catch(() => null)]).then(([mode, status]) => {
      if (!live) return;
      setPlan(status?.active ? status.plan : null);
      setAccess(decideAccess(need, { ...base, mode, status }));
    });
    return () => {
      live = false;
    };
  }, [need, tick]);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return { access, plan, refresh };
}
