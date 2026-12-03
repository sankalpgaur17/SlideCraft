import { describe, expect, it, vi } from 'vitest';
import type { Deck, Operation } from '@slidecraft/pptx-core';

// Every `setColour` is applied with the wrong theme colour (accent2 instead of the plan's):
// the verifier must catch it, because its expectations come from the plan, not the output.
const tamper = vi.hoisted(() => ({ on: false }));
vi.mock('@slidecraft/pptx-core', async (load) => {
  const actual = await load<typeof import('@slidecraft/pptx-core')>();
  return {
    ...actual,
    beginEdit: (deck: Deck) => {
      const edit = actual.beginEdit(deck);
      return new Proxy(edit, {
        get(target, key, recv) {
          if (key !== 'apply' || !tamper.on) return Reflect.get(target, key, recv) as unknown;
          return (ops: Operation[]) =>
            target.apply(
              ops.map((o) =>
                o.op === 'setColour' ? { ...o, colour: { scheme: 'accent2' as const } } : o,
              ),
            );
        },
      });
    },
  };
});

const { fixColours } = await import('../src/index.js');
const { PptxError } = await import('@slidecraft/pptx-core');
const { bytesOf, para, run } = await import('./helpers.js');

const fill = (hex: string): string => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;

describe('fixColours re-check', () => {
  it('blocks an output whose colours differ from the plan', () => {
    const input = bytesOf([
      `<p:sp><p:nvSpPr><p:cNvPr id="5" name="T"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="500000"/></a:xfrm></p:spPr>` +
        `<p:txBody><a:bodyPr/><a:lstStyle/>${para(run('Results', '', fill('4573C2')))}</p:txBody></p:sp>`,
    ]);
    tamper.on = false;
    expect(fixColours(input).verify.ok).toBe(true);
    tamper.on = true;
    try {
      expect(() => fixColours(input)).toThrow(PptxError);
      expect(() => fixColours(input)).toThrow(/#ED7D31 \(expected #4472C4\)/);
    } finally {
      tamper.on = false;
    }
  });
});
