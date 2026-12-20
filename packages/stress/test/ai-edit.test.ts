import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { FakeProvider, proposeEdits } from '@slidecraft/tools';
import type { AiRequest, SlideStructure } from '@slidecraft/tools';
import { deckBytes } from '../src/harness/job.js';

/** Every paragraph's text, by id (the AI edit layer must never change a word here). */
function texts(bytes: Uint8Array): Map<string, string> {
  const deck = loadDeck(openPackage(bytes));
  const out = new Map<string, string>();
  const walk = (
    shapes: readonly {
      paragraphs: readonly { id: string; runs: readonly { text: string }[] }[];
      children: readonly unknown[];
    }[],
  ) => {
    for (const s of shapes) {
      for (const p of s.paragraphs) out.set(p.id, p.runs.map((r) => r.text).join(''));
      walk(s.children as typeof shapes);
    }
  };
  for (const s of deck.slides) walk(s.shapes);
  return out;
}

/**
 * A scripted "model": readable body sizes, left edges of near-aligned text boxes lined up, plus
 * edits that must be refused (an unknown id, a huge size, a text change disguised as a typo).
 */
function scripted(req: AiRequest) {
  const input = req.input as {
    slides: Array<{ slide: number; brief: SlideStructure; previous?: unknown }>;
  };
  return {
    output: {
      slides: input.slides.map(({ slide, brief, previous }) => {
        if (previous) return { slide, ops: [], done: true };
        const ops: unknown[] = [];
        const text = brief.shapes.filter((s) => s.kind === 'text' && !s.in && !s.locked);
        for (const s of text)
          if ((s.paras ?? []).some((p) => (p.size ?? 99) < brief.rules.minBodyPt))
            ops.push({
              op: 'setFontSize',
              id: s.id,
              size: brief.rules.minBodyPt,
              reason: 'readable',
            });
        const near = text.filter((s) =>
          text.some((o) => o !== s && Math.abs(o.box[0] - s.box[0]) <= 6),
        );
        if (near.length >= 2)
          ops.push({
            op: 'alignShapes',
            ids: near.map((s) => s.id),
            edge: 'left',
            reason: 'line up',
          });
        ops.push({ op: 'setFontSize', id: 'nope', size: 14, reason: 'bad id' });
        if (text[0]) ops.push({ op: 'setFontSize', id: text[0].id, size: 120, reason: 'huge' });
        if (text[0])
          ops.push({
            op: 'fixTypo',
            id: text[0].id,
            para: 0,
            old: 'Revenue',
            new: 'Profit',
            reason: 'not a typo',
          });
        return { slide, ops, done: false };
      }),
    },
    usage: { inputTokens: 100, outputTokens: 50 },
    model: 'scripted',
  };
}

describe('AI edit layer on look-alike decks', () => {
  it.each(['corporate-clean-1', 'dense-text-1', 'messy-mixed-fonts-1'])(
    '%s: verified output, no word changed, bad edits refused',
    async (id) => {
      const input = await deckBytes(id);
      const provider = new FakeProvider(scripted);
      const out = await proposeEdits({
        deck: input,
        provider,
        render: () => ({ mediaType: 'image/png', dataBase64: 'AA==' }),
      });
      expect(out.verify.ok).toBe(true);
      expect(out.summary.fixed.count).toBeGreaterThan(0);
      expect(texts(out.bytes)).toEqual(texts(input));
      expect(out.summary.failed.some((f) => /unknown shape id/.test(f.reason))).toBe(true);
      expect(out.summary.failed.length).toBeGreaterThan(0);
      expect(
        out.outcomes.every(
          (o) => !(o.op.op === 'setFontSize' && o.op.size === 120 && o.status === 'applied'),
        ),
      ).toBe(true);
      loadDeck(openPackage(out.bytes));
    },
  );
});
