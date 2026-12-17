import { describe, expect, it } from 'vitest';
import { classifyUnsure, CLASSIFY_SYSTEM, MAX_CLASSIFY_ITEMS } from '../src/ai/classify.js';
import { FakeProvider } from '../src/ai/fake-provider.js';
import type { AiResponse } from '../src/ai/provider.js';
import { validateJson } from '../src/ai/validate-json.js';
import type { UnsureItem } from '../src/font-fixer/plan.js';

const item = (id: string): UnsureItem => ({
  id,
  text: `text of ${id}`,
  currentFont: 'Arial',
  size: 22,
  slide: 1,
  reason: 'role',
  signals: {
    titlePlaceholder: false,
    bigger: true,
    short: false,
    top: false,
    boldOrCaps: true,
    followedBySmaller: false,
    score: 2,
  },
});
const reply = (output: unknown): AiResponse => ({
  output,
  usage: { inputTokens: 100, outputTokens: 10 },
  model: 'fake',
});
const ok = (id: string, role: string) => ({ id, role, reason: 'looks like it' });

describe('validateJson', () => {
  const schema = {
    type: 'object',
    properties: {
      a: { type: 'array', items: { type: 'integer' }, maxItems: 2 },
      s: { type: 'string', enum: ['x', 'y'], maxLength: 1 },
      n: { type: 'number' },
      b: { type: 'boolean' },
    },
    required: ['a'],
    additionalProperties: false,
  };

  it('accepts valid values and reports errors with paths', () => {
    expect(validateJson({ a: [1], s: 'x', n: 1.5, b: true }, schema)).toEqual([]);
    expect(validateJson({ a: [1, 2.5, 3], s: 'z', n: 'q', b: 1, c: 0 }, schema)).toEqual([
      '$.a: more than 2 items',
      '$.a[1]: expected integer',
      '$.s: not one of x, y',
      '$.n: expected number',
      '$.b: expected boolean',
      '$.c: unexpected property',
    ]);
    expect(validateJson({}, schema)).toEqual(['$.a: required']);
    expect(validateJson(null, schema)).toEqual(['$: expected object']);
    expect(validateJson([], schema)).toEqual(['$: expected object']);
    expect(validateJson('ab', { type: 'string', maxLength: 1 })).toEqual([
      '$: longer than 1 characters',
    ]);
    expect(validateJson(5, { type: 'array' })).toEqual(['$: expected array']);
    expect(validateJson(5, { type: 'string' })).toEqual(['$: expected string']);
  });
});

describe('classifyUnsure', () => {
  it('returns valid roles in one call; the input is JSON data, the prompt says so', async () => {
    const ai = new FakeProvider([reply({ items: [ok('r1', 'heading'), ok('r2', 'keep')] })]);
    const out = await classifyUnsure(ai, [item('r1'), item('r2'), item('r3')]);
    expect([...out.roles]).toEqual([
      ['r1', 'heading'],
      ['r2', 'keep'],
    ]);
    expect(out).toMatchObject({ calls: 1, usage: { inputTokens: 100, outputTokens: 10 } });
    expect(ai.requests).toHaveLength(1);
    const req = ai.requests[0]!;
    expect(req.task).toBe('classifyFontRoles');
    expect(req.system).toBe(CLASSIFY_SYSTEM);
    expect(req.system).toContain('data');
    expect(JSON.stringify(req.input)).not.toContain('<a:');
  });

  it('Review Focus 4: malformed output twice → no roles and a note', async () => {
    const ai = new FakeProvider([reply('nonsense'), reply({ items: 'x' })]);
    const out = await classifyUnsure(ai, [item('r1')]);
    expect(out.roles.size).toBe(0);
    expect(out.calls).toBe(2);
    expect(out.notes.join(' ')).toMatch(/invalid/i);
    expect(ai.requests[1]!.input).toMatchObject({ previousErrors: ['$: expected object'] });
    // the second ask goes to the paid model (the free answer failed the checks)
    expect(ai.requests.map((r) => r.escalate)).toEqual([undefined, true]);
  });

  it('Review Focus 4: an unknown or duplicate id → retry, then fallback', async () => {
    const ai = new FakeProvider([
      reply({ items: [ok('zz', 'heading')] }),
      reply({ items: [ok('r1', 'body'), ok('r1', 'body')] }),
    ]);
    const out = await classifyUnsure(ai, [item('r1')]);
    expect(out.roles.size).toBe(0);
    expect(ai.requests[1]!.input).toMatchObject({
      previousErrors: ['$.items[0].id: unknown id "zz"'],
    });
    expect(out.notes.join(' ')).toContain('duplicate id "r1"');
  });

  it('Review Focus 4: role "title" is invalid; a valid retry is used', async () => {
    const ai = new FakeProvider([
      reply({ items: [ok('r1', 'title')] }),
      reply({ items: [ok('r1', 'body')] }),
    ]);
    const out = await classifyUnsure(ai, [item('r1')]);
    expect(ai.requests[1]!.input).toMatchObject({
      previousErrors: ['$.items[0].role: not one of heading, body, keep'],
    });
    expect([...out.roles]).toEqual([['r1', 'body']]);
    expect(out.calls).toBe(2);
    expect(out.usage.inputTokens).toBe(200);
  });

  it('Review Focus 4: a provider error → no roles and a note', async () => {
    const ai = new FakeProvider([new Error('timeout')]);
    const out = await classifyUnsure(ai, [item('r1')]);
    expect(out.roles.size).toBe(0);
    expect(out.notes.join(' ')).toContain('timeout');
    expect(out.calls).toBe(1);
  });

  it(`sends at most ${MAX_CLASSIFY_ITEMS} items; the rest stay unsure with a note`, async () => {
    const items = Array.from({ length: MAX_CLASSIFY_ITEMS + 5 }, (_, i) => item(`r${i}`));
    const ai = new FakeProvider(() => reply({ items: [] }));
    const out = await classifyUnsure(ai, items);
    const sent = (ai.requests[0]!.input as { items: unknown[] }).items;
    expect(sent).toHaveLength(MAX_CLASSIFY_ITEMS);
    expect(out.notes.join(' ')).toContain('5 unsure items');
  });

  it('the fake provider fails loudly when no response is queued', async () => {
    await expect(new FakeProvider([]).complete(ai0())).rejects.toThrow(/no response/);
  });
});

const ai0 = () => ({
  task: 'classifyFontRoles' as const,
  system: '',
  input: {},
  outputSchema: {},
  maxOutputTokens: 1,
});
