import type { Period, Plan } from './plans.js';

export type PassStatus = 'active' | 'refunded' | 'revoked';
export type LinkKind = 'claim' | 'connect' | 'manage';
export type PaymentStatus = 'paid' | 'refunded' | 'disputed';

export interface Pass {
  id: string;
  /** As given at checkout (receipts and links go to it). */
  email: string;
  /** Lowercased e-mail, for lookups. */
  emailKey: string;
  plan: Plan;
  period: Period;
  status: PassStatus;
  startsAt: number;
  expiresAt: number;
  provider: string;
  providerRef: string;
  createdAt: number;
}

export interface Payment {
  providerRef: string;
  passId: string;
  plan: Plan;
  period: Period;
  durationMs: number;
  status: PaymentStatus;
  createdAt: number;
  /** When the receipt mail went out (null: not yet, so a retried webhook sends it). */
  receiptSentAt: number | null;
}

export interface Device {
  id: string;
  passId: string;
  tokenHash: string;
  label: string;
  createdAt: number;
  lastSeenAt: number;
  revokedAt: number | null;
}

export interface LinkToken {
  tokenHash: string;
  passId: string | null;
  kind: LinkKind;
  expiresAt: number;
  usedAt: number | null;
  /** A claim of a purchase that extended a pass the buying browser holds: no new device. */
  extend: boolean;
}

/** A paid payment that made no pass (kept so the owner can refund it). */
export interface PaymentIssue {
  paymentRef: string;
  /** `unreadable` (unknown product, no e-mail) or `mismatch` (currency, amount, quantity). */
  reason: string;
  productId?: string;
  currency?: string;
  /** Minor units, as the provider sent it. */
  amount?: number;
  createdAt: number;
}

export type ExtendResult = 'extended' | 'duplicate' | 'inactive';

/** AI use of a pass in its usage window (`windowStart` null: no window running, nothing used). */
export interface WindowUsage {
  runs: number;
  tokens: number;
  windowStart: number | null;
}

/** `windowStart`: the window the reservation counts in (refused: the running one, if any). */
export type Reservation =
  | { ok: true; newRun: boolean; windowStart: number }
  | {
      ok: false;
      limit: 'runs' | 'tokens';
      runs: number;
      tokens: number;
      windowStart: number | null;
    };

export interface ReserveArgs {
  passId: string;
  deviceId: string;
  task: string;
  now: number;
  /** Length of a usage window: it starts at the first use after the last one ended. */
  windowMs: number;
  /** Tokens set aside before the call (settled with the real count after). */
  tokens: number;
  maxRuns: number;
  maxTokens: number;
  runWindowMs: number;
}

/**
 * Storage of passes, devices, usage and links. Two implementations with the same contract
 * (`test/pass-store.test.ts` runs against both): `MemoryPassStore` (tests) and `D1PassStore`
 * (Cloudflare D1). Every method that guards a limit or a one-time use is atomic.
 */
export interface PassStore {
  /** Active passes of an address, latest expiry first, at most `limit`. */
  activePassesByEmail(emailKey: string, now: number, limit: number): Promise<Pass[]>;
  passById(id: string): Promise<Pass | null>;
  /** Sets a pass's status (revoked after a dispute). */
  setPassStatus(id: string, status: PassStatus): Promise<void>;

  /**
   * One transaction: a new pass, its first payment and the checkout's claim (if any). False,
   * and nothing written, when this payment is known already. Every purchase gets its own pass
   * unless it extends one the buying browser holds (`extendPass`). Also false for a payment
   * with a recorded reversal.
   */
  createPass(pass: Pass, payment: Payment, claimHash: string | null): Promise<boolean>;
  /**
   * One transaction: adds a payment to a pass that is still active at `now`, recomputes the pass
   * from its payments (`expiresAt` = the last end of its time grants, `grants.ts`), and attaches the claim as an extension. `duplicate` when this payment is
   * known already, `inactive` (nothing written) when the pass ended or does not exist, or the
   * payment has a recorded reversal.
   */
  extendPass(
    passId: string,
    payment: Payment,
    claimHash: string | null,
    now: number,
  ): Promise<ExtendResult>;
  /**
   * Records the reversal of `ref` (first one stands), then marks a paid payment refunded or
   * disputed and recomputes its pass in SQL: expiry = the last end of the time grants of the
   * payments still standing (`grants.ts`), and status `refunded` when none stands. (`plan` and
   * `period` keep the highest plan and the longest period held, for information only: the plan in
   * force at a moment comes from the grants.) Returns the pass id, or null when nothing changed.
   */
  reversePayment(
    ref: string,
    status: Exclude<PaymentStatus, 'paid'>,
    now: number,
  ): Promise<string | null>;
  /**
   * The first refund or dispute recorded for a payment ref (kept by `reversePayment` whether or
   * not the payment is known yet; `createPass` and `extendPass` refuse such a payment).
   */
  reversalOf(ref: string): Promise<Exclude<PaymentStatus, 'paid'> | null>;
  paymentByRef(ref: string): Promise<Payment | null>;
  /** The paid payments of a pass (its time grants, `grants.ts`), oldest first. */
  standingPayments(passId: string): Promise<Payment[]>;
  /** Claims the receipt for sending (false when already sent or claimed); `unmark` undoes it. */
  markReceipt(ref: string, now: number): Promise<boolean>;
  unmarkReceipt(ref: string): Promise<void>;

  /** Adds a device unless the pass has `max` active ones already (atomic); false then. */
  addDevice(device: Omit<Device, 'revokedAt'>, max: number): Promise<boolean>;
  /** The active (not revoked) device with this token hash. */
  deviceByTokenHash(hash: string): Promise<Device | null>;
  /** Active devices of a pass, oldest first. */
  devicesOf(passId: string): Promise<Device[]>;
  /** Revokes one device of this pass (never another pass's); false when none matched. */
  revokeDevice(passId: string, deviceId: string, now: number): Promise<boolean>;
  /** Revokes every active device of a pass, except `exceptId`; returns how many. */
  revokeDevices(passId: string, now: number, exceptId?: string): Promise<number>;
  /** Swaps an active device's token hash if it still is `oldHash` (atomic). */
  rotateDeviceToken(deviceId: string, oldHash: string, newHash: string): Promise<boolean>;
  touchDevice(deviceId: string, now: number): Promise<void>;

  putLinkToken(token: LinkToken): Promise<void>;
  linkToken(hash: string): Promise<LinkToken | null>;
  /**
   * Marks an unused, unexpired link of one of `kinds` with a pass as used and returns it
   * (atomic: of two concurrent calls only one gets it); null otherwise.
   */
  useLinkToken(hash: string, kinds: readonly LinkKind[], now: number): Promise<LinkToken | null>;
  /** Undoes `useLinkToken` (the device could not be added). */
  releaseLinkToken(hash: string): Promise<void>;

  /** Records a payment issue once per payment ref; false when it was recorded before. */
  recordIssue(issue: PaymentIssue): Promise<boolean>;
  /** The latest payment issues, newest first. */
  paymentIssues(limit: number): Promise<PaymentIssue[]>;

  /** Records a webhook id; false when it was seen before. */
  markWebhook(id: string, now: number): Promise<boolean>;
  /** Forgets a webhook id (its handling failed, so the provider's retry is handled). */
  unmarkWebhook(id: string): Promise<void>;

  /** The pass's use in the usage window running at `now` (none running: zeros). */
  usage(passId: string, now: number, windowMs: number): Promise<WindowUsage>;
  /**
   * Counts a run when this browser's last run of the task started more than the run window ago,
   * and sets tokens aside, within the limits of the usage window running now; when none runs, a
   * new one starts at `now` from zero (the usage row changes in one conditional upsert).
   */
  reserve(args: ReserveArgs): Promise<Reservation>;
  /**
   * Corrects a reservation of the window that started at `windowStart`: adds `tokens` (may be
   * negative) and `runs` (0 or -1). Nothing changes when a newer window has started since.
   */
  settle(passId: string, windowStart: number, tokens: number, runs: number): Promise<void>;

  /** Adds `tokens` (may be negative; never below zero) to the pass's count of a UTC day. */
  addDayTokens(passId: string, day: string, tokens: number): Promise<void>;
  /** Tokens of the pass from UTC day `fromDay` on, and the first of those days with any. */
  tokensSince(
    passId: string,
    fromDay: string,
  ): Promise<{ tokens: number; firstDay: string | null }>;

  /** Adds one hit to `key` in `window` and returns the count so far. */
  hit(key: string, window: number): Promise<number>;
  /** The hits of `key` in `window` so far (without adding one). */
  hits(key: string, window: number): Promise<number>;
  /** Slidey's cached answer for `key` while it has not expired at `now`, else null. */
  cacheGet(key: string, now: number): Promise<string | null>;
  /** Stores (or replaces) a cached Slidey answer until `expiresAt`. */
  cachePut(key: string, value: string, expiresAt: number): Promise<void>;
  /** Drops old rate-limit windows, run windows, webhook ids, expired links and cached answers. */
  purge(now: number): Promise<void>;
}
