import type { AiRequest } from '@slidecraft/tools/ai';

export type EntitlementDecision = { allowed: true } | { allowed: false; reason: string };

/** Decides whether a caller may use AI (`pass` mode). Built with payments later. */
export interface Entitlements {
  check(ctx: { request: Request; aiRequest: AiRequest }): Promise<EntitlementDecision>;
  /** Whether this caller could use AI at all (for `GET /v1/health`); absent: no. */
  ready?(request: Request): Promise<boolean>;
}

/** The stub until payments exist: nobody has a pass. */
export const denyAll: Entitlements = {
  check: () => Promise.resolve({ allowed: false, reason: 'passes are not on sale yet' }),
  ready: () => Promise.resolve(false),
};
