import type { AiDeadline, AiProvider, AiReport, AiRequest, AiResponse } from '@slidecraft/tools';
import { GatewayError, GatewayProvider, passDetails } from '../ai-tools/gateway';
import type { GatewayConfig, GatewayErrorCode } from '../ai-tools/gateway';

/** How the AI check of one run went (on `ToolResult.aiCheck` when it was switched on). */
export interface AiCheckOutcome {
  /** `used`: the AI decided the unclear items; `fallback`: it was not available, rules only. */
  status: 'used' | 'fallback';
  /** Why the AI was not available (`fallback` only; null when no gateway answer explains it). */
  code: GatewayErrorCode | null;
  /** LIMIT_REACHED only: `failures` (failed AI runs a day) or `monthly` (the 30 day cap). */
  limit?: 'failures' | 'monthly';
}

/**
 * Gateway answers that will not change within one run: later calls fail at once. A busy answer
 * (429) is asked again once (the tools wait for its retry-after, at most 10 s for the AI check);
 * a second busy answer in a row ends the asking too.
 */
const STICKY: ReadonlySet<GatewayErrorCode> = new Set([
  'AI_NOT_SWITCHED_ON',
  'AI_NETWORK',
  'PASS_REQUIRED',
  'PLAN_TOO_LOW',
  'PASS_EXPIRED',
  'LIMIT_REACHED',
]);

export interface AiCheckProviderOptions {
  /**
   * The Quality scan's free AI check (task `scanJudge`): no pass is sent, the gateway counts as
   * ready whenever it is open for public tasks, and requests are not marked sensitive (the
   * gateway sends them to the free models, which may log; only short snippets are sent).
   */
  publicTask?: boolean;
}

/**
 * The gateway provider for the AI check: requests are not marked sensitive (no deck is marked
 * private yet, so the free models go first, then paid ones on failure); nothing is sent unless `/v1/health` says the
 * gateway is ready for this browser; once the gateway is closed (402) or unreachable, the
 * remaining calls of the run fail at once instead of asking again.
 */
export class AiCheckProvider implements AiProvider {
  private readonly inner: GatewayProvider;
  /** Busy answers in a row: the second one ends the asking for this run. */
  private busy = 0;
  private readonly sensitive: boolean;

  constructor(
    config: GatewayConfig,
    fetchFn?: (input: string, init: RequestInit) => Promise<Response>,
    deadline?: AiDeadline,
    options: AiCheckProviderOptions = {},
  ) {
    const publicTask = options.publicTask === true;
    // the public check never sends this browser's pass
    const { passToken: _pass, ...withoutPass } = config;
    void _pass;
    this.inner = new GatewayProvider(publicTask ? withoutPass : config, fetchFn, deadline, {
      publicTask,
    });
    this.sensitive = false;
  }

  /** The run's soft deadline: the tools ask nothing more after it. */
  get deadline(): AiDeadline | undefined {
    return this.inner.deadline;
  }

  get lastError(): GatewayError | null {
    return this.inner.lastError;
  }

  async complete(req: AiRequest): Promise<AiResponse> {
    const last = this.inner.lastError;
    if (last && (STICKY.has(last.code) || (last.code === 'AI_BUSY' && this.busy >= 2))) throw last;
    try {
      const res = await this.inner.complete({ ...req, sensitive: this.sensitive });
      this.busy = 0;
      return res;
    } catch (e) {
      if (e instanceof GatewayError && e.code === 'AI_BUSY') this.busy++;
      throw e;
    }
  }
}

/**
 * Runs a tool with the AI check: first with the provider; when the AI layer failed (or reported
 * nothing at all), runs it again rules-only, so the page shows exactly the rules-only result and a
 * calm note instead of an error.
 */
export async function withAiCheck<R>(
  provider: AiCheckProvider,
  run: (provider: AiProvider | undefined) => Promise<R>,
  aiOf: (result: R) => AiReport | undefined,
): Promise<{ result: R; aiCheck: AiCheckOutcome }> {
  const first = await run(provider);
  const ai = aiOf(first);
  if (ai && !ai.failed) return { result: first, aiCheck: { status: 'used', code: null } };
  const code = provider.lastError?.code ?? null;
  const limit =
    code === 'LIMIT_REACHED' ? passDetails(provider.lastError?.message ?? '').limit : undefined;
  return {
    result: await run(undefined),
    aiCheck: { status: 'fallback', code, ...(limit ? { limit } : {}) },
  };
}

/** "AI looked at N items, kept M" counts of a report (decisions the AI actually made). */
export function aiCounts(ai: AiReport | undefined): { looked: number; kept: number } {
  const made = (ai?.decisions ?? []).filter((d) => d.source === 'ai');
  return { looked: made.length, kept: made.filter((d) => d.outcome === 'kept').length };
}
