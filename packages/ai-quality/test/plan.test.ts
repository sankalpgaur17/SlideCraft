import { describe, expect, it } from 'vitest';
import { buildQualityDecks } from '../src/decks.js';
import { orderPlan, PLAN, runId, selectOnly, TRANSLATE_TEST_SLIDES } from '../src/plan.js';
import { emptyState, selectFailed, updateState } from '../src/state.js';
import type { RunRecord } from '../src/runner.js';

describe('plan', () => {
  it('gives every run a stable unique id', () => {
    expect(runId({ tool: 'translate', deck: 'd', options: { to: 'hi', slides: [2] } })).toBe(
      'translate@d?to=hi&slides=2',
    );
    expect(runId({ tool: 'aiCheck', fixer: 'alignment', deck: 'm' })).toBe('aiCheck:alignment@m');
    expect(new Set(PLAN.map(runId)).size).toBe(PLAN.length);
  });

  it('keeps Translate batches small on free models', () => {
    for (const p of PLAN.filter((x) => x.tool === 'translate'))
      expect((p.options?.slides as number[]).length).toBeLessThanOrEqual(TRANSLATE_TEST_SLIDES);
  });

  it('orders one run per tool first, on its smallest deck', async () => {
    const decks = await buildQualityDecks();
    const ordered = orderPlan(PLAN, decks);
    expect(ordered).toHaveLength(PLAN.length);
    const keys = ordered
      .slice(0, 10)
      .map((s) => (s.tool === 'aiCheck' ? `aiCheck:${s.fixer}` : s.tool));
    expect(new Set(keys).size).toBe(10);
    const size = (name: string) => decks.find((d) => d.name === name)!.bytes.length;
    const firstTighten = ordered.find((s) => s.tool === 'tighten')!;
    for (const t of PLAN.filter((s) => s.tool === 'tighten'))
      expect(size(firstTighten.deck)).toBeLessThanOrEqual(size(t.deck));
  });

  it('selects by tool, AI check tool or run id', () => {
    expect(selectOnly(PLAN, 'notes').every((p) => p.tool === 'notes')).toBe(true);
    expect(selectOnly(PLAN, 'aiCheck:alignment')).toEqual([
      PLAN.find((p) => p.fixer === 'alignment'),
    ]);
    expect(selectOnly(PLAN, 'titles@quarterly-review')).toHaveLength(1);
    expect(selectOnly(PLAN, ' ')).toHaveLength(PLAN.length);
  });
});

describe('state', () => {
  it('records the last status per run id, keeps it for skipped runs, and selects the failures', () => {
    const plan = PLAN.slice(0, 3);
    const rec = (status: RunRecord['status']) => ({ status }) as RunRecord;
    let state = updateState(emptyState(), plan, [rec('ok'), rec('error'), rec('noop')], 't1');
    expect(selectFailed(plan, state)).toEqual([plan[1]]);
    state = updateState(state, plan, [rec('skipped'), rec('ok'), rec('refused')], 't2');
    expect(state.runs[runId(plan[0]!)]).toEqual({ status: 'ok', at: 't1' });
    expect(selectFailed(plan, state)).toEqual([plan[2]]);
    // a run never made counts as failed
    expect(selectFailed(PLAN.slice(3, 4), state)).toEqual(PLAN.slice(3, 4));
  });
});
