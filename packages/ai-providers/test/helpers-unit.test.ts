import { describe, expect, it } from 'vitest';
import {
  errorFromStatus,
  parseJsonText,
  retryAfterFromHeaders,
  retryAfterFromText,
  needsImages,
  TASK_TIERS,
  tierOf,
  vendorSchema,
} from '../src/index.js';
import { errorMessage } from '../src/json-provider.js';

describe('adapter helpers', () => {
  it('reads retry-after seconds, HTTP dates and retry-after-ms', () => {
    expect(retryAfterFromHeaders(new Headers({ 'retry-after': '3' }))).toBe(3000);
    expect(retryAfterFromHeaders(new Headers({ 'retry-after-ms': '250' }))).toBe(250);
    const now = Date.parse('2026-12-08T10:00:00Z');
    expect(
      retryAfterFromHeaders(new Headers({ 'retry-after': 'Tue, 08 Dec 2026 10:00:30 GMT' }), now),
    ).toBe(30000);
    expect(retryAfterFromHeaders(new Headers({ 'retry-after': 'soon' }))).toBeUndefined();
    expect(retryAfterFromHeaders(new Headers())).toBeUndefined();
  });

  it('reads waits written in messages', () => {
    expect(retryAfterFromText('Please try again in 450ms.')).toBe(450);
    expect(retryAfterFromText('try again in 1h2m3s')).toBe(3_723_000);
    expect(retryAfterFromText('nothing here')).toBeUndefined();
  });

  it('maps statuses', () => {
    expect(errorFromStatus('v', 408, 'timeout').kind).toBe('overloaded');
    expect(errorFromStatus('v', 422, 'x').kind).toBe('bad_request');
    expect(errorFromStatus('v', 403, 'x').kind).toBe('auth');
    expect(errorFromStatus('v', 429, 'daily limit').kind).toBe('quota');
    expect(errorFromStatus('v', 500, 'x'.repeat(1000)).message.length).toBeLessThan(320);
  });

  it('keeps only portable schema keywords', () => {
    expect(
      vendorSchema({
        type: 'object',
        description: 'd',
        properties: { a: { type: 'string', maxLength: 3, enum: ['x'] } },
        required: ['a'],
        additionalProperties: false,
        minProperties: 1,
      }),
    ).toEqual({
      type: 'object',
      description: 'd',
      properties: { a: { type: 'string', enum: ['x'] } },
      required: ['a'],
      additionalProperties: false,
    });
  });

  it('parses JSON answers', () => {
    expect(parseJsonText(' {"a":1} ')).toEqual({ value: { a: 1 } });
    expect(parseJsonText('```\n[1]\n```')).toEqual({ value: [1] });
    expect(parseJsonText('  ').error).toBe('empty answer');
    expect(parseJsonText('{').error).toMatch(/not valid JSON/);
  });

  it('reads vendor error messages', () => {
    expect(errorMessage({ error: 'plain' }, '')).toBe('plain');
    expect(errorMessage({ message: 'top' }, '')).toBe('top');
    expect(errorMessage(undefined, '')).toBe('no details');
    expect(errorMessage(undefined, 'raw')).toBe('raw');
  });

  it('assigns tiers', () => {
    expect(tierOf({ task: 'translate' })).toBe('strong');
    expect(tierOf({ task: 'altText' })).toBe('fast');
    expect(tierOf({ task: 'translate', tier: 'fast' })).toBe('fast');
    expect(tierOf({ task: 'slidey' })).toBe('fast');
    expect(tierOf({ task: 'infographic' })).toBe('fast');
    expect(tierOf({ task: 'infographicChoose' })).toBe('fast');
    expect(tierOf({ task: 'scanJudge' })).toBe('fast');
    // slide pictures: the strong tier, a picture task (only providers that see images)
    expect(tierOf({ task: 'slideEdit' })).toBe('strong');
    expect(needsImages({ task: 'slideEdit' })).toBe(true);
    expect(Object.keys(TASK_TIERS)).toHaveLength(16);
  });
});
