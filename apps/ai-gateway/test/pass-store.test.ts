import { describe, expect, it } from 'vitest';
import { D1PassStore } from '../src/pass/d1-store.js';
import { MemoryPassStore } from '../src/pass/memory-store.js';
import type { Pass, PassStore } from '../src/pass/store.js';
import { sqliteD1 } from './helpers/sqlite-d1.js';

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
const device = (id: string, passId = 'pass_1', t = 1) => ({
  id,
  passId,
  tokenHash: `h_${id}`,
  label: id,
  createdAt: t,
  lastSeenAt: t,
});
const reserveArgs = (over = {}) => ({
  passId: 'pass_1',
  deviceId: 'd1',
  task: 'tightenText',
  day: '1970-01-01',
  now: 1000,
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
  it('passes: insert, find active by e-mail key, update, unique provider ref', async () => {
    const s = make();
    await s.insertPass(pass());
    await s.insertPass(pass({ id: 'pass_old', providerRef: 'pay_0', expiresAt: 10 }));
    expect((await s.activePassByEmail('ana@example.com', 100))?.id).toBe('pass_1');
    expect(await s.activePassByEmail('ana@example.com', 31 * DAY)).toBeNull();
    expect(await s.activePassByEmail('other@example.com', 100)).toBeNull();
    await s.updatePass('pass_1', { plan: 'max', expiresAt: 40 * DAY });
    expect(await s.passById('pass_1')).toMatchObject({
      plan: 'max',
      period: 'month',
      expiresAt: 40 * DAY,
    });
    await s.updatePass('pass_1', { status: 'refunded' });
    expect(await s.activePassByEmail('ana@example.com', 100)).toBeNull();
    expect(await s.passById('nope')).toBeNull();
    await expect(s.insertPass(pass({ id: 'pass_2' }))).rejects.toThrow();
  });

  it('payments: recorded once with the pass they create or extend', async () => {
    const s = make();
    const pay = {
      providerRef: 'pay_1',
      passId: 'pass_1',
      plan: 'premium' as const,
      period: 'month' as const,
      durationMs: 30 * DAY,
      status: 'paid' as const,
      createdAt: 5,
    };
    expect(await s.recordPayment(pay, { insert: pass() })).toBe(true);
    expect(
      await s.recordPayment(pay, { insert: pass({ id: 'pass_x', providerRef: 'pay_x' }) }),
    ).toBe(false);
    expect(await s.passById('pass_x')).toBeNull();
    const ext = { id: 'pass_1', plan: 'max' as const, period: 'day' as const, expiresAt: 31 * DAY };
    expect(
      await s.recordPayment({ ...pay, providerRef: 'pay_2', createdAt: 6 }, { update: ext }),
    ).toBe(true);
    expect(
      await s.recordPayment(
        { ...pay, providerRef: 'pay_2' },
        { update: { ...ext, expiresAt: 99 * DAY } },
      ),
    ).toBe(false);
    expect(await s.passById('pass_1')).toMatchObject({
      plan: 'max',
      period: 'day',
      expiresAt: 31 * DAY,
    });
    await s.setPaymentStatus('pay_1', 'refunded');
    expect((await s.paymentByRef('pay_1'))?.status).toBe('refunded');
    expect(await s.paymentByRef('nope')).toBeNull();
    expect((await s.paymentsOf('pass_1')).map((p) => p.providerRef)).toEqual(['pay_1', 'pay_2']);
  });

  it('devices: the limit holds, revoke is scoped to the pass, tokens rotate', async () => {
    const s = make();
    await s.insertPass(pass());
    await s.insertPass(pass({ id: 'pass_2', providerRef: 'pay_2', emailKey: 'b@x.com' }));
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

  it('link tokens: claim attaches once, use is one-time and checks kind and expiry', async () => {
    const s = make();
    await s.putLinkToken({
      tokenHash: 'c1',
      passId: null,
      kind: 'claim',
      expiresAt: 100,
      usedAt: null,
    });
    expect(await s.useLinkToken('c1', ['claim'], 10)).toBeNull(); // no pass yet
    expect(await s.attachClaim('c1', 'pass_1')).toBe(true);
    expect(await s.attachClaim('c1', 'pass_2')).toBe(false);
    expect(await s.useLinkToken('c1', ['connect'], 10)).toBeNull();
    expect(await s.useLinkToken('c1', ['claim'], 10)).toMatchObject({
      passId: 'pass_1',
      usedAt: 10,
    });
    expect(await s.useLinkToken('c1', ['claim'], 11)).toBeNull();
    await s.releaseLinkToken('c1');
    expect((await s.linkToken('c1'))?.usedAt).toBeNull();
    expect(await s.useLinkToken('c1', ['claim'], 100)).toBeNull(); // expired
    await s.putLinkToken({
      tokenHash: 'k1',
      passId: 'pass_1',
      kind: 'manage',
      expiresAt: 50,
      usedAt: null,
    });
    expect(await s.attachClaim('k1', 'pass_2')).toBe(false);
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

  it('usage: runs counted per window, limits refuse without counting, settle corrects', async () => {
    const s = make();
    expect(await s.usage('pass_1', '1970-01-01')).toEqual({ runs: 0, tokens: 0 });
    expect(await s.reserve(reserveArgs())).toEqual({ ok: true, newRun: true });
    // same task, same browser, inside the window: same run
    expect(await s.reserve(reserveArgs({ now: 2000 }))).toEqual({ ok: true, newRun: false });
    expect(await s.usage('pass_1', '1970-01-01')).toEqual({ runs: 1, tokens: 200 });
    expect(await s.reserve(reserveArgs({ task: 'changeTone', now: 3000 }))).toEqual({
      ok: true,
      newRun: true,
    });
    expect(await s.reserve(reserveArgs({ task: 'betterTitles', now: 4000 }))).toEqual({
      ok: false,
      limit: 'runs',
      runs: 2,
      tokens: 300,
    });
    expect(await s.reserve(reserveArgs({ now: 5000, tokens: 800 }))).toEqual({
      ok: false,
      limit: 'tokens',
      runs: 2,
      tokens: 300,
    });
    await s.settle('pass_1', '1970-01-01', -250, 0);
    expect(await s.usage('pass_1', '1970-01-01')).toEqual({ runs: 2, tokens: 50 });
    await s.settle('pass_1', '1970-01-01', -500, -1);
    expect(await s.usage('pass_1', '1970-01-01')).toEqual({ runs: 1, tokens: 0 });
    // a fresh day row that would not fit is refused too
    expect(await s.reserve(reserveArgs({ day: '1970-01-02', tokens: 5000 }))).toMatchObject({
      ok: false,
      limit: 'tokens',
    });
    expect(
      await s.reserve(reserveArgs({ day: '1970-01-03', task: 'altText', maxRuns: 0 })),
    ).toMatchObject({
      ok: false,
      limit: 'runs',
    });
    // after the window a new run starts
    expect(
      await s.reserve(reserveArgs({ day: '1970-01-04', now: 1000 + 70_000, maxRuns: 5 })),
    ).toEqual({ ok: true, newRun: true });
  });

  it('rate limits count per key and window; purge drops old rows', async () => {
    const s = make();
    expect(await s.hit('k', 0)).toBe(1);
    expect(await s.hit('k', 0)).toBe(2);
    expect(await s.hit('k', 60_000)).toBe(1);
    expect(await s.hit('j', 0)).toBe(1);
    await s.markWebhook('w', 0);
    await s.putLinkToken({
      tokenHash: 'old',
      passId: 'p',
      kind: 'connect',
      expiresAt: 0,
      usedAt: null,
    });
    await s.reserve(reserveArgs({ now: 0 }));
    const later = 30 * DAY;
    await s.purge(later);
    expect(await s.hit('k', 0)).toBe(1);
    expect(await s.markWebhook('w', later)).toBe(true);
    expect(await s.linkToken('old')).toBeNull();
    expect(await s.reserve(reserveArgs({ now: 1, maxRuns: 5 }))).toEqual({
      ok: true,
      newRun: true,
    });
  });
});
