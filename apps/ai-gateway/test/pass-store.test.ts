import { describe, expect, it } from 'vitest';
import { D1PassStore } from '../src/pass/d1-store.js';
import { MemoryPassStore } from '../src/pass/memory-store.js';
import { grantsOf, lastEnd } from '../src/pass/grants.js';
import type { Pass, PassStore, Payment } from '../src/pass/store.js';
import { applyMigration, sqliteD1 } from './helpers/sqlite-d1.js';

const DAY = 86_400_000;
const pass = (over: Partial<Pass> = {}): Pass => ({
  id: 'pass_1',
  email: 'Ana@Example.com',
  emailKey: 'ana@example.com',
  plan: 'premium',
  period: 'month',
  status: 'active',
  startsAt: 0,
  expiresAt: 30 * DAY,
  provider: 'fake',
  providerRef: 'pay_1',
  createdAt: 0,
  ...over,
});
const payment = (over: Partial<Payment> = {}): Payment => ({
  providerRef: 'pay_1',
  passId: 'pass_1',
  plan: 'premium',
  period: 'month',
  durationMs: 30 * DAY,
  status: 'paid',
  createdAt: 0,
  receiptSentAt: null,
  ...over,
});
const device = (id: string, passId = 'pass_1', t = 1) => ({
  id,
  passId,
  tokenHash: `h_${id}`,
  label: id,
  createdAt: t,
  lastSeenAt: t,
});
/** The usage window of these tests. */
const W = 1_000_000;
const reserveArgs = (over = {}) => ({
  passId: 'pass_1',
  deviceId: 'd1',
  task: 'tightenText',
  now: 1000,
  windowMs: W,
  tokens: 100,
  maxRuns: 2,
  maxTokens: 1000,
  runWindowMs: 60_000,
  ...over,
});

const impls: [string, () => PassStore][] = [
  ['memory', () => new MemoryPassStore()],
  ['d1', () => new D1PassStore(sqliteD1())],
];

describe.each(impls)('PassStore contract (%s)', (_, make) => {
  it('Slidey cache: get while unexpired, replace, purge', async () => {
    const s = make();
    expect(await s.cacheGet('k', 0)).toBeNull();
    await s.cachePut('k', '{"a":1}', 100);
    expect(await s.cacheGet('k', 99)).toBe('{"a":1}');
    expect(await s.cacheGet('k', 100)).toBeNull();
    await s.cachePut('k', '{"a":2}', 300);
    expect(await s.cacheGet('k', 150)).toBe('{"a":2}');
    await s.cachePut('old', 'x', 10);
    await s.purge(200);
    expect(await s.cacheGet('k', 150)).toBe('{"a":2}');
    await s.purge(400);
    expect(await s.cacheGet('k', 150)).toBeNull();
  });

  it('passes: one per payment (atomic, unique), active ones by e-mail key, status', async () => {
    const s = make();
    expect(await s.createPass(pass(), payment(), null)).toBe(true);
    // the same payment never makes a second pass, whatever the pass id
    expect(await s.createPass(pass({ id: 'pass_x' }), payment(), null)).toBe(false);
    expect(await s.passById('pass_x')).toBeNull();
    // a second pass for the same address is separate
    expect(
      await s.createPass(
        pass({ id: 'pass_2', providerRef: 'pay_2', expiresAt: 40 * DAY }),
        payment({ providerRef: 'pay_2', passId: 'pass_2' }),
        null,
      ),
    ).toBe(true);
    expect(
      await s.createPass(
        pass({ id: 'pass_old', providerRef: 'pay_0', expiresAt: 10 }),
        payment({ providerRef: 'pay_0', passId: 'pass_old' }),
        null,
      ),
    ).toBe(true);
    expect((await s.activePassesByEmail('ana@example.com', 100, 5)).map((p) => p.id)).toEqual([
      'pass_2',
      'pass_1',
    ]);
    expect((await s.activePassesByEmail('ana@example.com', 100, 1)).map((p) => p.id)).toEqual([
      'pass_2',
    ]);
    expect(await s.activePassesByEmail('ana@example.com', 41 * DAY, 5)).toEqual([]);
    expect(await s.activePassesByEmail('other@example.com', 100, 5)).toEqual([]);
    await s.setPassStatus('pass_2', 'revoked');
    expect((await s.activePassesByEmail('ana@example.com', 100, 5)).map((p) => p.id)).toEqual([
      'pass_1',
    ]);
    expect(await s.passById('nope')).toBeNull();
    expect(await s.paymentByRef('pay_1')).toEqual(payment());
    expect(await s.paymentByRef('nope')).toBeNull();
  });

  it('extensions add time in one transaction, only to an active pass, once per payment', async () => {
    const s = make();
    await s.createPass(pass(), payment(), null);
    const ext = (ref: string, over: Partial<Payment> = {}) =>
      payment({ providerRef: ref, plan: 'max', period: 'day', durationMs: DAY, ...over });
    // two at once: both count (no read-modify-write)
    expect(
      await Promise.all([
        s.extendPass('pass_1', ext('pay_2'), null, 5),
        s.extendPass('pass_1', ext('pay_3'), null, 5),
      ]),
    ).toEqual(['extended', 'extended']);
    // Max time stacks on Max time and runs beside the Premium month: the pass ends with it
    expect(await s.passById('pass_1')).toMatchObject({ expiresAt: 30 * DAY });
    expect((await s.standingPayments('pass_1')).map((p) => p.providerRef)).toEqual([
      'pay_1',
      'pay_2',
      'pay_3',
    ]);
    expect(await s.extendPass('pass_1', ext('pay_2'), null, 5)).toBe('duplicate');
    expect(await s.extendPass('pass_1', ext('pay_1'), null, 5)).toBe('duplicate');
    expect(await s.extendPass('nope', ext('pay_4'), null, 5)).toBe('inactive');
    expect(await s.extendPass('pass_1', ext('pay_4'), null, 33 * DAY)).toBe('inactive');
    expect(await s.paymentByRef('pay_4')).toBeNull();
    await s.setPassStatus('pass_1', 'revoked');
    expect(await s.extendPass('pass_1', ext('pay_5'), null, 5)).toBe('inactive');
  });

  it('the expiry is the end of the last time grant, as grantsOf works it out', async () => {
    const s = make();
    await s.createPass(
      pass({ expiresAt: 365 * DAY }),
      payment({ period: 'year', durationMs: 365 * DAY }),
      null,
    );
    const add = (
      ref: string,
      plan: 'premium' | 'max',
      period: 'day' | 'month' | 'year',
      at: number,
    ) =>
      s.extendPass(
        'pass_1',
        payment({
          providerRef: ref,
          plan,
          period,
          durationMs: { day: DAY, month: 30 * DAY, year: 365 * DAY }[period],
          createdAt: at,
        }),
        null,
        at,
      );
    const check = async () => {
      const end = lastEnd(grantsOf(await s.standingPayments('pass_1')), 0);
      expect((await s.passById('pass_1'))!.expiresAt).toBe(end);
      return end;
    };
    await add('pay_2', 'max', 'day', 10 * DAY);
    expect(await check()).toBe(365 * DAY);
    await add('pay_3', 'max', 'year', 20 * DAY);
    expect(await check()).toBe(385 * DAY);
    // Premium bought while Max runs starts when Max ends (385 to 750 days)
    await add('pay_4', 'premium', 'year', 30 * DAY);
    expect(await check()).toBe(750 * DAY);
    // Max after Max (385 to 415 days), under the Premium year that waits for it
    await add('pay_5', 'max', 'month', 30 * DAY);
    expect(await check()).toBe(750 * DAY);
    // refunding the first Premium year: the rest is worked out again by the same rule
    await s.reversePayment('pay_1', 'refunded', 40 * DAY);
    expect(await check()).toBe(750 * DAY);
    await s.reversePayment('pay_3', 'refunded', 41 * DAY);
    // pay_4 now waits only for the Max day (ends day 11): 30 to 395; pay_5 runs 30 to 60
    expect(await check()).toBe(395 * DAY);
    expect((await s.standingPayments('pass_1')).map((p) => p.providerRef)).toEqual([
      'pay_2',
      'pay_4',
      'pay_5',
    ]);
  });

  it('reversals recompute plan, period and expiry from the payments still standing', async () => {
    const s = make();
    await s.createPass(pass(), payment(), null);
    await s.extendPass(
      'pass_1',
      payment({ providerRef: 'pay_2', plan: 'max', period: 'day', durationMs: DAY }),
      null,
      5,
    );
    expect(await s.passById('pass_1')).toMatchObject({ expiresAt: 30 * DAY });
    expect(await s.reversePayment('pay_2', 'refunded', 9)).toBe('pass_1');
    expect(await s.passById('pass_1')).toMatchObject({
      plan: 'premium',
      period: 'month',
      expiresAt: 30 * DAY,
      status: 'active',
    });
    expect((await s.paymentByRef('pay_2'))?.status).toBe('refunded');
    // twice, or unknown: nothing
    expect(await s.reversePayment('pay_2', 'disputed', 9)).toBeNull();
    expect(await s.reversePayment('nope', 'refunded', 9)).toBeNull();
    // the last one: no time left, refunded
    expect(await s.reversePayment('pay_1', 'disputed', 9)).toBe('pass_1');
    expect(await s.passById('pass_1')).toMatchObject({ status: 'refunded', expiresAt: 0 });
  });

  it('I4: a reversal before its payment is kept, and the payment is then refused', async () => {
    const s = make();
    expect(await s.reversalOf('pay_1')).toBeNull();
    expect(await s.reversePayment('pay_1', 'refunded', 5)).toBeNull();
    expect(await s.reversalOf('pay_1')).toBe('refunded');
    // the first word stands
    await s.reversePayment('pay_1', 'disputed', 6);
    expect(await s.reversalOf('pay_1')).toBe('refunded');
    expect(await s.createPass(pass(), payment(), null)).toBe(false);
    expect(await s.passById('pass_1')).toBeNull();
    expect(await s.paymentByRef('pay_1')).toBeNull();
    // an extension with a reversed payment adds nothing
    await s.createPass(
      pass({ id: 'pass_2', providerRef: 'pay_2' }),
      payment({ providerRef: 'pay_2', passId: 'pass_2' }),
      null,
    );
    await s.reversePayment('pay_3', 'disputed', 7);
    expect(
      await s.extendPass('pass_2', payment({ providerRef: 'pay_3', passId: 'pass_2' }), null, 8),
    ).toBe('inactive');
    expect(await s.passById('pass_2')).toMatchObject({ expiresAt: 30 * DAY });
    expect(await s.paymentByRef('pay_3')).toBeNull();
    // a reversal of a known payment is kept too
    await s.reversePayment('pay_2', 'refunded', 9);
    expect(await s.reversalOf('pay_2')).toBe('refunded');
    // reversals outlive the purge
    await s.purge(1000 * DAY);
    expect(await s.reversalOf('pay_1')).toBe('refunded');
  });

  it('I2: payment issues are recorded once per payment', async () => {
    const s = make();
    const issue = {
      paymentRef: 'pay_9',
      reason: 'mismatch',
      productId: 'pdt_1',
      currency: 'EUR',
      amount: 500,
      createdAt: 7,
    };
    expect(await s.recordIssue(issue)).toBe(true);
    expect(await s.recordIssue({ ...issue, createdAt: 8 })).toBe(false);
    expect(await s.recordIssue({ paymentRef: 'pay_10', reason: 'unreadable', createdAt: 9 })).toBe(
      true,
    );
    expect(await s.paymentIssues(10)).toEqual([
      { paymentRef: 'pay_10', reason: 'unreadable', createdAt: 9 },
      issue,
    ]);
    // kept through the purge
    await s.purge(1000 * DAY);
    expect(await s.paymentIssues(10)).toHaveLength(2);
  });

  it('receipts are claimed once; unmark lets a retry send it', async () => {
    const s = make();
    await s.createPass(pass(), payment(), null);
    expect(await s.markReceipt('pay_1', 7)).toBe(true);
    expect(await s.markReceipt('pay_1', 8)).toBe(false);
    expect((await s.paymentByRef('pay_1'))?.receiptSentAt).toBe(7);
    await s.unmarkReceipt('pay_1');
    expect(await s.markReceipt('pay_1', 9)).toBe(true);
    expect(await s.markReceipt('nope', 9)).toBe(false);
  });

  it('devices: the limit holds, revoke is scoped to the pass, tokens rotate', async () => {
    const s = make();
    await s.createPass(pass(), payment(), null);
    await s.createPass(
      pass({ id: 'pass_2', providerRef: 'pay_2', emailKey: 'b@x.com' }),
      payment({ providerRef: 'pay_2', passId: 'pass_2' }),
      null,
    );
    expect(await s.addDevice(device('d1', 'pass_1', 1), 2)).toBe(true);
    expect(await s.addDevice(device('d2', 'pass_1', 2), 2)).toBe(true);
    expect(await s.addDevice(device('d3', 'pass_1', 3), 2)).toBe(false);
    expect(await s.addDevice(device('e1', 'pass_2'), 2)).toBe(true);
    expect((await s.devicesOf('pass_1')).map((d) => d.id)).toEqual(['d1', 'd2']);
    // another pass cannot revoke d1 (no IDOR)
    expect(await s.revokeDevice('pass_2', 'd1', 9)).toBe(false);
    expect(await s.revokeDevice('pass_1', 'd1', 9)).toBe(true);
    expect(await s.revokeDevice('pass_1', 'd1', 9)).toBe(false);
    expect(await s.deviceByTokenHash('h_d1')).toBeNull();
    expect(await s.addDevice(device('d3', 'pass_1', 3), 2)).toBe(true);
    expect(await s.rotateDeviceToken('d2', 'wrong', 'new')).toBe(false);
    expect(await s.rotateDeviceToken('d2', 'h_d2', 'h_new')).toBe(true);
    expect((await s.deviceByTokenHash('h_new'))?.id).toBe('d2');
    expect(await s.deviceByTokenHash('h_d2')).toBeNull();
    await s.touchDevice('d2', 77);
    expect((await s.deviceByTokenHash('h_new'))?.lastSeenAt).toBe(77);
    expect(await s.revokeDevices('pass_1', 10, 'd2')).toBe(1);
    expect((await s.devicesOf('pass_1')).map((d) => d.id)).toEqual(['d2']);
    expect(await s.revokeDevices('pass_1', 10)).toBe(1);
    expect(await s.devicesOf('pass_1')).toEqual([]);
    expect(await s.rotateDeviceToken('d2', 'h_new', 'x')).toBe(false);
  });

  it('link tokens: a claim gets its pass with the payment, use is one-time, kind and expiry', async () => {
    const s = make();
    const claim = (h: string) => ({
      tokenHash: h,
      passId: null,
      kind: 'claim' as const,
      expiresAt: 100,
      usedAt: null,
      extend: false,
    });
    await s.putLinkToken(claim('c1'));
    await s.putLinkToken(claim('c2'));
    expect(await s.useLinkToken('c1', ['claim'], 10)).toBeNull(); // no pass yet
    expect(await s.createPass(pass(), payment(), 'c1')).toBe(true);
    // a duplicate payment does not move the claim
    expect(await s.createPass(pass({ id: 'pass_9' }), payment(), 'c2')).toBe(false);
    expect((await s.linkToken('c2'))?.passId).toBeNull();
    expect(await s.useLinkToken('c1', ['connect'], 10)).toBeNull();
    expect(await s.useLinkToken('c1', ['claim'], 10)).toMatchObject({
      passId: 'pass_1',
      usedAt: 10,
      extend: false,
    });
    expect(await s.useLinkToken('c1', ['claim'], 11)).toBeNull();
    await s.releaseLinkToken('c1');
    expect((await s.linkToken('c1'))?.usedAt).toBeNull();
    expect(await s.useLinkToken('c1', ['claim'], 100)).toBeNull(); // expired
    // an extension marks its claim; an extension that does not happen leaves it alone
    expect(await s.extendPass('pass_1', payment({ providerRef: 'pay_2' }), 'c2', 5)).toBe(
      'extended',
    );
    expect(await s.linkToken('c2')).toMatchObject({ passId: 'pass_1', extend: true });
    await s.putLinkToken(claim('c3'));
    expect(await s.extendPass('pass_1', payment({ providerRef: 'pay_3' }), 'c3', 99 * DAY)).toBe(
      'inactive',
    );
    expect((await s.linkToken('c3'))?.passId).toBeNull();
    // only claims are attached
    await s.putLinkToken({
      tokenHash: 'k1',
      passId: 'pass_1',
      kind: 'manage',
      expiresAt: 50,
      usedAt: null,
      extend: false,
    });
    expect(
      await s.createPass(
        pass({ id: 'pass_3', providerRef: 'pay_4' }),
        payment({ providerRef: 'pay_4', passId: 'pass_3' }),
        'k1',
      ),
    ).toBe(true);
    expect((await s.linkToken('k1'))?.passId).toBe('pass_1');
    expect((await s.useLinkToken('k1', ['connect', 'manage'], 1))?.kind).toBe('manage');
    expect(await s.linkToken('none')).toBeNull();
  });

  it('webhooks: seen once; unmark lets a retry through', async () => {
    const s = make();
    expect(await s.markWebhook('w1', 1)).toBe(true);
    expect(await s.markWebhook('w1', 2)).toBe(false);
    await s.unmarkWebhook('w1');
    expect(await s.markWebhook('w1', 3)).toBe(true);
  });

  it('usage: runs counted per run window, limits refuse without counting, settle corrects', async () => {
    const s = make();
    expect(await s.usage('pass_1', 1000, W)).toEqual({ runs: 0, tokens: 0, windowStart: null });
    expect(await s.reserve(reserveArgs())).toEqual({ ok: true, newRun: true, windowStart: 1000 });
    // same task, same browser, inside the run window: same run
    expect(await s.reserve(reserveArgs({ now: 2000 }))).toEqual({
      ok: true,
      newRun: false,
      windowStart: 1000,
    });
    expect(await s.usage('pass_1', 2000, W)).toEqual({ runs: 1, tokens: 200, windowStart: 1000 });
    expect(await s.reserve(reserveArgs({ task: 'changeTone', now: 3000 }))).toEqual({
      ok: true,
      newRun: true,
      windowStart: 1000,
    });
    expect(await s.reserve(reserveArgs({ task: 'betterTitles', now: 4000 }))).toEqual({
      ok: false,
      limit: 'runs',
      runs: 2,
      tokens: 300,
      windowStart: 1000,
    });
    expect(await s.reserve(reserveArgs({ now: 5000, tokens: 800 }))).toEqual({
      ok: false,
      limit: 'tokens',
      runs: 2,
      tokens: 300,
      windowStart: 1000,
    });
    await s.settle('pass_1', 1000, -250, 0);
    expect(await s.usage('pass_1', 5000, W)).toEqual({ runs: 2, tokens: 50, windowStart: 1000 });
    await s.settle('pass_1', 1000, -500, -1);
    expect(await s.usage('pass_1', 5000, W)).toEqual({ runs: 1, tokens: 0, windowStart: 1000 });
    // a request that would not fit even an empty window is refused
    expect(await s.reserve(reserveArgs({ passId: 'pass_2', tokens: 5000 }))).toMatchObject({
      ok: false,
      limit: 'tokens',
      runs: 0,
      tokens: 0,
    });
    expect(
      await s.reserve(reserveArgs({ passId: 'pass_3', task: 'altText', maxRuns: 0 })),
    ).toMatchObject({ ok: false, limit: 'runs' });
    // the run window counts from the run's first request (1000), it does not slide with the
    // later ones (2000, 5000): at 61 500 a new run starts
    const p4 = (now: number) => reserveArgs({ passId: 'pass_4', now, maxRuns: 5 });
    expect(await s.reserve(p4(1000))).toMatchObject({ ok: true, newRun: true });
    expect(await s.reserve(p4(61_500))).toMatchObject({ ok: true, newRun: true });
    expect(await s.reserve(p4(100_000))).toMatchObject({ ok: true, newRun: false });
    expect(await s.reserve(p4(121_600))).toMatchObject({ ok: true, newRun: true });
  });

  it('usage window: starts at the first use after the last one ended, then starts again at 0', async () => {
    const s = make();
    const full = reserveArgs({ maxRuns: 1 });
    expect(await s.reserve(full)).toMatchObject({ ok: true, windowStart: 1000 });
    expect(await s.reserve({ ...full, task: 'changeTone', now: 500_000 })).toMatchObject({
      ok: false,
      limit: 'runs',
      windowStart: 1000,
    });
    // the window ends at 1000 + W: usage reads as nothing, and nothing runs until the next use
    expect(await s.usage('pass_1', 1000 + W, W)).toEqual({ runs: 0, tokens: 0, windowStart: null });
    // first use later: a new window from that moment, counting from 0
    const t = 3 * W;
    expect(await s.reserve({ ...full, task: 'changeTone', now: t })).toEqual({
      ok: true,
      newRun: true,
      windowStart: t,
    });
    expect(await s.usage('pass_1', t + 1, W)).toEqual({ runs: 1, tokens: 100, windowStart: t });
    // a late settle of the old window does not touch the new one
    await s.settle('pass_1', 1000, 5000, 0);
    expect(await s.usage('pass_1', t + 1, W)).toEqual({ runs: 1, tokens: 100, windowStart: t });
    // a request still too big for a new window leaves the old (ended) row as it is
    expect(await s.reserve({ ...full, task: 'altText', now: t + W, tokens: 5000 })).toMatchObject({
      ok: false,
      limit: 'tokens',
      runs: 0,
      tokens: 0,
    });
    expect(await s.reserve({ ...full, task: 'altText', now: t + W })).toMatchObject({
      ok: true,
      windowStart: t + W,
    });
  });

  it('day tokens: added per UTC day, summed from a day on with the first day used', async () => {
    const s = make();
    expect(await s.tokensSince('pass_1', '2027-01-01')).toEqual({ tokens: 0, firstDay: null });
    await s.addDayTokens('pass_1', '2026-12-31', 500);
    await s.addDayTokens('pass_1', '2027-01-02', 300);
    await s.addDayTokens('pass_1', '2027-01-02', -100);
    await s.addDayTokens('pass_1', '2027-01-05', 50);
    await s.addDayTokens('pass_2', '2027-01-05', 7);
    expect(await s.tokensSince('pass_1', '2027-01-01')).toEqual({
      tokens: 250,
      firstDay: '2027-01-02',
    });
    // never below zero
    await s.addDayTokens('pass_1', '2027-01-05', -500);
    expect(await s.tokensSince('pass_1', '2027-01-03')).toEqual({ tokens: 0, firstDay: null });
  });

  it('rate limits count per key and window; purge drops old rows', async () => {
    const s = make();
    expect(await s.hit('k', 0)).toBe(1);
    expect(await s.hit('k', 0)).toBe(2);
    expect(await s.hit('k', 60_000)).toBe(1);
    expect(await s.hit('j', 0)).toBe(1);
    expect(await s.hits('k', 0)).toBe(2);
    expect(await s.hits('x', 0)).toBe(0);
    await s.markWebhook('w', 0);
    await s.putLinkToken({
      tokenHash: 'old',
      passId: 'p',
      kind: 'connect',
      expiresAt: 0,
      usedAt: null,
      extend: false,
    });
    await s.reserve(reserveArgs({ now: 0 }));
    const later = 30 * DAY;
    await s.purge(later);
    expect(await s.hit('k', 0)).toBe(1);
    expect(await s.markWebhook('w', later)).toBe(true);
    expect(await s.linkToken('old')).toBeNull();
    expect(await s.reserve(reserveArgs({ now: 1, maxRuns: 5 }))).toMatchObject({
      ok: true,
      newRun: true,
    });
  });
});

describe('migration 0003', () => {
  it('recomputes the expiry of passes written before time grants', async () => {
    const db = sqliteD1({ before: '0003' });
    const s = new D1PassStore(db);
    // Premium year, then Max month: the old rule gave starts + the sum of both
    await s.createPass(
      pass({ expiresAt: 365 * DAY }),
      payment({ period: 'year', durationMs: 365 * DAY }),
      null,
    );
    db.raw.exec(`INSERT INTO payments (provider_ref, pass_id, plan, period, duration_ms, status,
      created_at) VALUES ('pay_2', 'pass_1', 'max', 'month', ${30 * DAY}, 'paid', ${10 * DAY})`);
    db.raw.exec(`UPDATE passes SET expires_at = ${395 * DAY}`);
    applyMigration(db, '0003');
    expect((await s.passById('pass_1'))!.expiresAt).toBe(365 * DAY);
    expect(await s.paymentIssues(5)).toEqual([]);
  });
});
