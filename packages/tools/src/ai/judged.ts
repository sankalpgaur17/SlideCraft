import type { AiRunInfo } from '../ai-tools/run.js';
import type { FixItem, FixReport } from '../fixers/common.js';
import { judgeItems } from './judge.js';
import type { JudgeDecision, JudgeItem } from './judge.js';
import type { AiProvider } from './provider.js';

/** The optional AI layer every fix and check tool takes; without `provider` it is rules-only. */
export interface AiOptions {
  /** AI provider for the judgement calls the rules cannot make; rules-only without. */
  provider?: AiProvider | undefined;
  /** Passed on to the provider (absent: sensitive, so only no-log providers are used). */
  sensitive?: boolean;
  /** Longest wait for one AI call in ms (default `AI_CALL_TIMEOUT_MS`, 65 000); a timeout counts as a provider error. */
  aiTimeoutMs?: number;
}

/** Options with a provider: the tool returns a promise. */
export type WithProvider = AiOptions & { provider: AiProvider };
/** Options whose provider may or may not be set (the key must be present): either result. */
export type MaybeProvider = AiOptions & { provider: AiProvider | undefined };
/** Options without a provider: the tool stays synchronous. */
export type NoProvider = AiOptions & { provider?: undefined };

/** One AI judgement, as the user sees it in the review groups. */
export interface AiDecisionRecord {
  id: string;
  /** A judgement kind, or `fontRole` (Fix fonts' own classify step). */
  kind: JudgeItem['kind'] | 'fontRole';
  slide: number;
  text: string;
  decision: 'apply' | 'keep';
  choice?: string;
  reason: string;
  /** `ai`: the AI decided; `default`: no usable answer, so the rules' result stands. */
  source: 'ai' | 'default';
  /** Where the item ended up: Fixed, Kept on purpose or Need your call. */
  outcome: 'fixed' | 'kept' | 'unsure';
}

/** What the AI layer of a tool did (in `report.ai` when a provider was given). */
export interface AiReport {
  /** At least one AI call was made. */
  used: boolean;
  calls: number;
  usage: { inputTokens: number; outputTokens: number };
  providers: string[];
  models: string[];
  /** The provider failed: the result is the rules-only one. */
  failed: boolean;
  notes: string[];
  decisions: AiDecisionRecord[];
}

export const emptyAiReport = (): AiReport => ({
  used: false,
  calls: 0,
  usage: { inputTokens: 0, outputTokens: 0 },
  providers: [],
  models: [],
  failed: false,
  notes: [],
  decisions: [],
});

export function aiReportOf(info: AiRunInfo): AiReport {
  return {
    used: info.usage.calls > 0,
    calls: info.usage.calls,
    usage: { inputTokens: info.usage.inputTokens, outputTokens: info.usage.outputTokens },
    providers: [...info.providers],
    models: [...info.models],
    failed: info.failed,
    notes: [...info.notes],
    decisions: [],
  };
}

/** Adds `b` into `a` (calls, usage, providers, notes, decisions). */
export function addAiReport(a: AiReport, b: AiReport): void {
  a.used ||= b.used;
  a.calls += b.calls;
  a.usage.inputTokens += b.usage.inputTokens;
  a.usage.outputTokens += b.usage.outputTokens;
  for (const p of b.providers) if (!a.providers.includes(p)) a.providers.push(p);
  for (const m of b.models) if (!a.models.includes(m)) a.models.push(m);
  a.failed ||= b.failed;
  for (const x of b.notes) a.notes.push(x);
  for (const x of b.decisions) a.decisions.push(x);
}

/** A judgement item plus how it maps onto the tool's report. */
export interface JudgeCandidate extends JudgeItem {
  /** What the user recognises (shown with the decision). */
  text: string;
  /**
   * Whether a report item is this candidate's (`kept` is asked only for an applied action that
   * ends up kept on purpose, e.g. a slide treated as a title slide).
   */
  match: (item: FixItem, group: 'fixed' | 'unsure' | 'kept') => boolean;
  /**
   * The ids of every report item `match` can accept, when known: only those items are tried
   * (fast on slides with thousands of items).
   */
  ids?: readonly string[];
  /** `fix` (default): apply runs the rule-planned action; `note`: apply only explains. */
  onApply?: 'fix' | 'note';
  /** `kept` (default): keep moves the item to Kept on purpose; `note`: keep only explains. */
  onKeep?: 'kept' | 'note';
}

/**
 * Runs a tool with AI judgements: asks `judgeItems` about the candidates, runs the tool's
 * rules-only core with the AI-approved actions (`run(approved)`), then files every decision in
 * the report groups with the AI's reason. When the run with AI-approved actions fails (e.g. the
 * verifier refuses), the rules-only result is returned with a note. Never more AI calls than
 * `judgeItems` makes.
 */
export async function runJudged<R extends { report: FixReport }>(
  ai: WithProvider,
  candidates: readonly JudgeCandidate[],
  run: (approved: ReadonlyMap<string, JudgeDecision>) => R,
  /** Runs the tool again on its own result with the same answers (see `settleRuns`). */
  settle?: (first: R, approved: ReadonlyMap<string, JudgeDecision>, kept: ReadonlySet<string>) => R,
): Promise<R> {
  if (!candidates.length) {
    const r = run(new Map());
    r.report.ai = emptyAiReport();
    return r;
  }
  const { decisions, info } = await judgeItems(ai.provider, candidates, {
    ...(ai.sensitive !== undefined ? { sensitive: ai.sensitive } : {}),
    ...(ai.aiTimeoutMs !== undefined ? { timeoutMs: ai.aiTimeoutMs } : {}),
  });
  const report = aiReportOf(info);
  const approved = new Map<string, JudgeDecision>();
  for (const c of candidates) {
    const d = decisions.get(c.id)!;
    if (d.source === 'ai' && d.decision === 'apply' && c.onApply !== 'note') approved.set(c.id, d);
  }
  let r: R;
  let refused = false;
  try {
    r = run(approved);
    // (only after AI choices: without them the result is the rules-only one)
    if (settle && approved.size) {
      // what the AI chose to keep stays as it is in the extra runs too
      const kept = new Set<string>();
      for (const c of candidates)
        if (decisions.get(c.id)?.source === 'ai' && !approved.has(c.id))
          for (const id of c.ids ?? [c.id]) kept.add(id);
      r = settle(r, approved, kept);
    }
  } catch (e) {
    if (!approved.size) throw e;
    refused = true;
    report.notes.push(
      `The changes the AI approved could not be applied and verified (${e instanceof Error ? e.message : String(e)}); the rules-only result is shown`,
    );
    r = run(new Map());
  }
  const rep = r.report;
  // report items by slide and by id: a candidate's items are on its slide (else the whole list
  // is searched), or among its `ids`
  type Group = 'fixed' | 'unsure' | 'kept';
  const index = (items: FixItem[]) => {
    const slides = new Map<number, FixItem[]>();
    const ids = new Map<string, FixItem[]>();
    const add = (it: FixItem) => {
      for (const [m, k] of [
        [slides, it.slide],
        [ids, it.id],
      ] as const) {
        const list = (m as Map<unknown, FixItem[]>).get(k);
        if (list) list.push(it);
        else (m as Map<unknown, FixItem[]>).set(k, [it]);
      }
    };
    for (const it of items) add(it);
    return { slides, ids, add };
  };
  const at = { unsure: index(rep.unsure), fixed: index(rep.fixed), kept: index(rep.kept) };
  /** Unsure items the AI moved to kept. */
  const gone = new Set<FixItem>();
  const find = (c: JudgeCandidate, group: Group): FixItem[] => {
    const ix = at[group];
    const ok = (u: FixItem) => !gone.has(u) && c.match(u, group);
    if (c.ids) return [...new Set(c.ids.flatMap((id) => ix.ids.get(id) ?? []))].filter(ok);
    const here = (ix.slides.get(c.slide) ?? []).filter(ok);
    if (here.length) return here;
    const all = group === 'unsure' ? rep.unsure : group === 'fixed' ? rep.fixed : rep.kept;
    return all.filter((u) => u.slide !== c.slide && ok(u));
  };
  for (const c of candidates) {
    const d = decisions.get(c.id)!;
    const rec: AiDecisionRecord = {
      id: c.id,
      kind: c.kind,
      slide: c.slide,
      text: c.text,
      decision: d.decision,
      reason: d.reason,
      source: d.source,
      outcome: 'unsure',
    };
    if (d.choice !== undefined) rec.choice = d.choice;
    const inUnsure = find(c, 'unsure');
    const inFixed = find(c, 'fixed');
    let inKept: FixItem[] | undefined;
    const note = (items: FixItem[]) => {
      for (const u of items) u.detail = `${u.detail} (AI: ${d.reason})`;
    };
    if (d.source !== 'ai') {
      rec.outcome = inFixed.length && !inUnsure.length ? 'fixed' : 'unsure';
    } else if (d.decision === 'keep' && c.onKeep !== 'note') {
      if (inUnsure.length) {
        for (const u of inUnsure) {
          gone.add(u);
          const k: FixItem = {
            id: u.id,
            slide: u.slide,
            text: u.text,
            reason: 'aiKept',
            detail: `Kept: ${d.reason}`,
          };
          rep.kept.push(k);
          at.kept.add(k);
        }
        rec.outcome = 'kept';
      } else rec.outcome = inFixed.length ? 'fixed' : 'kept';
    } else if (d.decision === 'apply' && c.onApply !== 'note' && !refused && inFixed.length) {
      note(inFixed);
      rec.outcome = 'fixed';
    } else if (
      d.decision === 'apply' &&
      c.onApply !== 'note' &&
      !refused &&
      !inUnsure.length &&
      (inKept ??= find(c, 'kept')).length
    ) {
      note(inKept);
      rec.outcome = 'kept';
    } else {
      note(inUnsure);
      // an applied action the rules then refused (e.g. contrast) ends up kept
      rec.outcome = inUnsure.length ? 'unsure' : inFixed.length ? 'fixed' : 'kept';
    }
    report.decisions.push(rec);
  }
  if (gone.size) rep.unsure = rep.unsure.filter((u) => !gone.has(u));
  rep.ai = report;
  return r;
}
