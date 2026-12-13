import { describe, expect, it } from 'vitest';
import { grantsOf, planAt, scheduleFrom } from '../src/pass/grants.js';
import type { Payment } from '../src/pass/store.js';

const DAY = 86_400_000;
const LEN = { day: DAY, month: 30 * DAY, year: 365 * DAY } as const;
const pay = (
  ref: string,
  plan: 'premium' | 'max',
  period: 'day' | 'month' | 'year',
  createdAt: number,
  status: Payment['status'] = 'paid',
): Payment => ({
  providerRef: ref,
  passId: 'pass_1',
  plan,
  period,
  durationMs: LEN[period],
  status,
  createdAt,
  receiptSentAt: null,
});

describe('time grants of a pass', () => {
  it('Premium year + Max day: Max for that day only, then Premium until the year ends', () => {
    const g = grantsOf([pay('a', 'premium', 'year', 0), pay('b', 'max', 'day', 10 * DAY)]);
    expect(g).toEqual([
      { ref: 'a', plan: 'premium', period: 'year', startsAt: 0, endsAt: 365 * DAY },
      { ref: 'b', plan: 'max', period: 'day', startsAt: 10 * DAY, endsAt: 11 * DAY },
    ]);
    expect(planAt(g, 5 * DAY)).toEqual({ plan: 'premium', period: 'year' });
    expect(planAt(g, 10 * DAY)).toEqual({ plan: 'max', period: 'day' });
    expect(planAt(g, 11 * DAY)).toEqual({ plan: 'premium', period: 'year' });
    expect(planAt(g, 365 * DAY)).toBeNull();
    expect(scheduleFrom(g, 10 * DAY)).toEqual([
      { plan: 'max', until: 11 * DAY },
      { plan: 'premium', until: 365 * DAY },
    ]);
    expect(scheduleFrom(g, 12 * DAY)).toEqual([{ plan: 'premium', until: 365 * DAY }]);
    expect(scheduleFrom(g, 400 * DAY)).toEqual([]);
  });

  it('Premium year + Max month: Max for 30 days; a Max year upgrade covers a year from now', () => {
    const m = grantsOf([pay('a', 'premium', 'year', 0), pay('b', 'max', 'month', 10 * DAY)]);
    expect(scheduleFrom(m, 10 * DAY)).toEqual([
      { plan: 'max', until: 40 * DAY },
      { plan: 'premium', until: 365 * DAY },
    ]);
    const y = grantsOf([pay('a', 'premium', 'year', 0), pay('b', 'max', 'year', 10 * DAY)]);
    expect(scheduleFrom(y, 10 * DAY)).toEqual([{ plan: 'max', until: 375 * DAY }]);
  });

  it('the same plan stacks after its own end; a lower plan only adds its own time', () => {
    const same = grantsOf([
      pay('a', 'premium', 'month', 0),
      pay('b', 'premium', 'month', 10 * DAY),
    ]);
    expect(same.map((x) => [x.startsAt, x.endsAt])).toEqual([
      [0, 30 * DAY],
      [30 * DAY, 60 * DAY],
    ]);
    // I1: a lower plan starts after the higher plan's time ends (none of it is lost)
    const lower = grantsOf([pay('a', 'max', 'month', 0), pay('b', 'premium', 'month', 10 * DAY)]);
    expect(lower[1]).toMatchObject({ startsAt: 30 * DAY, endsAt: 60 * DAY });
    expect(scheduleFrom(lower, 10 * DAY)).toEqual([
      { plan: 'max', until: 30 * DAY },
      { plan: 'premium', until: 60 * DAY },
    ]);
    const inYear = grantsOf([pay('a', 'max', 'year', 0), pay('b', 'premium', 'month', 10 * DAY)]);
    expect(inYear[1]).toMatchObject({ startsAt: 365 * DAY, endsAt: 395 * DAY });
    // after a scheduled Premium too: after the latest grant of an equal or higher plan
    const chain = grantsOf([
      pay('a', 'max', 'month', 0),
      pay('b', 'premium', 'month', 1 * DAY),
      pay('c', 'premium', 'day', 2 * DAY),
    ]);
    expect(chain[2]).toMatchObject({ startsAt: 60 * DAY, endsAt: 61 * DAY });
    // a higher plan starts now, with the lower one running underneath
    const up = grantsOf([pay('a', 'premium', 'year', 0), pay('b', 'max', 'month', 10 * DAY)]);
    expect(up[1]).toMatchObject({ startsAt: 10 * DAY, endsAt: 40 * DAY });
    // a lapsed grant does not push a new one back
    const late = grantsOf([pay('a', 'premium', 'day', 0), pay('b', 'premium', 'day', 5 * DAY)]);
    expect(late[1]).toMatchObject({ startsAt: 5 * DAY, endsAt: 6 * DAY });
  });

  it('only paid payments count; a refund lets the later grants of that plan move up', () => {
    const g = grantsOf([
      pay('a', 'premium', 'month', 0, 'refunded'),
      pay('b', 'premium', 'month', 10 * DAY),
      pay('c', 'max', 'day', 0, 'disputed'),
    ]);
    expect(g).toEqual([
      { ref: 'b', plan: 'premium', period: 'month', startsAt: 10 * DAY, endsAt: 40 * DAY },
    ]);
    // ties in time are ordered by payment id
    const tie = grantsOf([pay('y', 'max', 'day', 0), pay('x', 'max', 'day', 0)]);
    expect(tie.map((x) => [x.ref, x.startsAt])).toEqual([
      ['x', 0],
      ['y', DAY],
    ]);
  });
});
