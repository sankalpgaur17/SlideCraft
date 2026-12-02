import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { describe, expect, it } from 'vitest';
import { FakeProvider, fixFonts } from '../src/index.js';
import type { AiRequest, AiResponse } from '../src/index.js';
import type { FixBrief } from '../src/ai/review.js';
import { bodyPh, box, bytesOf, latin, para, run, runIdOf, titlePh, words } from './helpers.js';

const SZ18 = ' sz="1800"';
const BODY_A = `${words(20, 'alpha')}.`;
const BODY_B = `${words(20, 'beta')}.`;
const LABEL = words(15, 'bold');
const CHOICE = { heading: 'Georgia', body: 'Verdana' };

// built once: shape ids (and so run ids) differ between builds
const DECK = bytesOf([
  titlePh(para(run('Annual review', '', latin('Arial')))) +
    bodyPh(
      para(run(BODY_A, SZ18, latin('Times New Roman'))) + para(run(BODY_B, SZ18, latin('Arial'))),
    ) +
    box(para(run(LABEL, ' sz="2200" b="1"')), 5000000),
]);
const PLAIN = bytesOf([titlePh(para(run('Annual review'))) + bodyPh(para(run(BODY_A, SZ18)))]);

const reply = (output: unknown): AiResponse => ({
  output,
  usage: { inputTokens: 10, outputTokens: 2 },
  model: 'fake',
});
const ids = () => {
  const deck = loadDeck(openPackage(DECK));
  return { label: runIdOf(deck, LABEL), bodyA: runIdOf(deck, BODY_A) };
};
const fontIn = (bytes: Uint8Array, text: string): string | undefined => {
  const deck = loadDeck(openPackage(bytes));
  return deck.resolveRun(runIdOf(deck, text)).effectiveFont.value;
};
/** Answers classify with `role` for every item and review with `findings(brief)`. */
const scripted = (
  role: string,
  findings: (b: FixBrief) => unknown[] = () => [],
): ((req: AiRequest) => AiResponse) => {
  return (req) => {
    if (req.task === 'classifyFontRoles') {
      const items = (req.input as { items: { id: string }[] }).items;
      return reply({ items: items.map((i) => ({ id: i.id, role, reason: 'r' })) });
    }
    return reply({ findings: findings(req.input as FixBrief) });
  };
};

describe('fixFonts with an AI provider', () => {
  it('classifies the unsure label as a heading: one classify and one review call', async () => {
    const ai = new FakeProvider(scripted('heading'));
    const result = await fixFonts(DECK, { choice: CHOICE, ai });
    expect(ai.requests.map((r) => r.task)).toEqual(['classifyFontRoles', 'reviewFontFix']);
    expect((ai.requests[0]!.input as { items: { id: string }[] }).items.map((i) => i.id)).toEqual([
      ids().label,
    ]);
    const deck = loadDeck(openPackage(result.bytes));
    const lbl = deck.resolveRun(runIdOf(deck, LABEL));
    expect(lbl.effectiveFont).toMatchObject({ value: 'Georgia', source: 'theme' });
    expect(result.report.unsure).toEqual([]);
    expect(result.report.usage).toEqual({ inputTokens: 20, outputTokens: 4, calls: 2 });
    expect(result.verify.ok).toBe(true);
    for (const r of ai.requests) {
      expect(JSON.stringify(r.input)).not.toContain('<a:');
      expect(r.system).toContain('data');
    }
  });

  it('makes no classify call when nothing is unsure', async () => {
    const ai = new FakeProvider(scripted('body'));
    const result = await fixFonts(PLAIN, { choice: CHOICE, ai });
    expect(ai.requests.map((r) => r.task)).toEqual(['reviewFontFix']);
    expect(result.verify.ok).toBe(true);
  });

  it('a review revert undoes that change and the result still verifies', async () => {
    const { bodyA } = ids();
    const ai = new FakeProvider(
      scripted('keep', (b) => {
        const c = b.changes.find((x) => x.runs.length === 1 && x.runs[0] === bodyA)!;
        return [{ changeId: c.changeId, issue: 'serif font was intended', action: 'revert' }];
      }),
    );
    const result = await fixFonts(DECK, { choice: CHOICE, ai });
    expect(result.verify.ok).toBe(true);
    expect(fontIn(result.bytes, BODY_A)).toBe('Times New Roman');
    expect(fontIn(result.bytes, BODY_B)).toBe('Verdana');
    expect(fontIn(result.bytes, LABEL)).toBe('Calibri'); // kept by the AI
    expect(result.report.findings).toHaveLength(1);
    expect(result.report.kept).toContainEqual({ runId: bodyA, reason: 'reviewReverted' });
    expect(result.changes.some((c) => c.targets.length === 1 && c.targets[0] === bodyA)).toBe(
      false,
    );
  });

  it('a revert that would leave fonts in a mixed state is not applied (noted)', async () => {
    const ai = new FakeProvider(
      scripted('keep', (b) => [
        { changeId: b.changes[0]!.changeId, issue: 'theme change', action: 'revert' },
      ]),
    );
    const result = await fixFonts(DECK, { choice: CHOICE, ai });
    expect(result.verify.ok).toBe(true);
    expect(fontIn(result.bytes, BODY_B)).toBe('Verdana');
    expect(result.report.aiNotes.join(' ')).toMatch(/not reverted/);
  });

  it('an already undone change id is noted, not fatal', async () => {
    const ai = new FakeProvider(
      scripted('keep', (b) => {
        const c = b.changes.find((x) => x.runs.length === 1)!;
        return [
          { changeId: c.changeId, issue: 'one', action: 'revert' },
          { changeId: c.changeId, issue: 'twice', action: 'revert' },
        ];
      }),
    );
    const result = await fixFonts(DECK, { choice: CHOICE, ai });
    expect(result.verify.ok).toBe(true);
    expect(result.report.aiNotes.join(' ')).toMatch(/already undone/);
  });

  it('a flag appears in the report and changes nothing', async () => {
    const { bodyA } = ids();
    const ai = new FakeProvider(
      scripted('body', () => [{ runId: bodyA, issue: 'check', action: 'flag' }]),
    );
    const flagged = await fixFonts(DECK, { choice: CHOICE, ai });
    const plain = await fixFonts(DECK, {
      choice: CHOICE,
      ai: new FakeProvider(scripted('body')),
    });
    expect(flagged.report.findings).toEqual([{ runId: bodyA, issue: 'check', action: 'flag' }]);
    expect(flagged.bytes).toEqual(plain.bytes);
  });

  it('a failing provider gives the rules-only result with notes', async () => {
    const ai = new FakeProvider(() => new Error('provider down'));
    const result = await fixFonts(DECK, { choice: CHOICE, ai });
    const rulesOnly = await fixFonts(DECK, { choice: CHOICE });
    expect(result.bytes).toEqual(rulesOnly.bytes);
    expect(result.report.unsure.map((u) => u.id)).toEqual([ids().label]);
    expect(result.report.aiNotes.join(' ')).toContain('provider down');
    expect(result.report.usage.calls).toBe(2);
    expect(rulesOnly.report.usage.calls).toBe(0);
  });
});
