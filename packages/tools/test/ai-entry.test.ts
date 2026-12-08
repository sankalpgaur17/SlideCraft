import { describe, expect, it } from 'vitest';
import * as ai from '../src/ai/index.js';
import type { AiRequest } from '../src/ai/index.js';

describe('AI entry point (@slidecraft/tools/ai)', () => {
  it('lists every planned task, keeping the font fixer ones', () => {
    expect(ai.AI_TASKS).toEqual([
      'classifyFontRoles',
      'reviewFontFix',
      'tightenText',
      'changeTone',
      'betterTitles',
      'altText',
      'speakerNotes',
      'translate',
      'dataToChart',
      'reviewFix',
      'judgeItems',
    ]);
  });

  it('exports the fake provider and the JSON validator, nothing from the deck tools', async () => {
    expect(Object.keys(ai).sort()).toEqual([
      'AI_TASKS',
      'FakeProvider',
      'MAX_OUTPUT_TOKENS',
      'validateJson',
    ]);
    expect(ai.MAX_OUTPUT_TOKENS).toBe(8000);
    const req: AiRequest = {
      task: 'altText',
      system: 's',
      input: {},
      outputSchema: { type: 'object' },
      maxOutputTokens: 10,
      images: [{ mediaType: 'image/png', dataBase64: 'AA==' }],
      tier: 'fast',
      sensitive: false,
    };
    const fake = new ai.FakeProvider([
      { output: { a: 1 }, usage: { inputTokens: 1, outputTokens: 1 }, model: 'm', provider: 'p' },
    ]);
    expect((await fake.complete(req)).provider).toBe('p');
    expect(ai.validateJson({ a: 1 }, { type: 'object' })).toEqual([]);
  });
});
