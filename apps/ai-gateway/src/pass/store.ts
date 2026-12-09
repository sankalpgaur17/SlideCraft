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
}

export type PassChange =
  { insert: Pass } | { update: Pick<Pass, 'id' | 'plan' | 'period' | 'expiresAt'> };

export type Reservation =
  | { ok: true; newRun: boolean }
  | { ok: false; limit: 'runs' | 'tokens'; runs: number; tokens: number };

export interface ReserveArgs {
  passId: string;
  deviceId: string;
  task: string;
  day: string;
  now: number;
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
  activePassByEmail(emailKey: string, now: number): Promise<Pass | null>;
  passById(id: string): Promise<Pass | null>;
  insertPass(pass: Pass): Promise<void>;
  updatePass(
    id: string,
    patch: Partial<Pick<Pass, 'plan' | 'period' | 'expiresAt' | 'status'>>,
  ): Promise<void>;

  /**
   * Records a payment together with the pass it creates or extends, in one transaction; false
   * (and nothing written) when a payment with this reference exists already.
   */
  recordPayment(payment: Payment, pass: PassChange): Promise<boolean>;
  paymentByRef(ref: string): Promise<Payment | null>;
  setPaymentStatus(ref: string, status: PaymentStatus): Promise<void>;
  paymentsOf(passId: string): Promise<Payment[]>;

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
  /** Gives a pending claim its pass (only while it has none); false otherwise. */
  attachClaim(hash: string, passId: string): Promise<boolean>;
  linkToken(hash: string): Promise<LinkToken | null>;
  /**
   * Marks an unused, unexpired link of one of `kinds` with a pass as used and returns it
   * (atomic: of two concurrent calls only one gets it); null otherwise.
   */
  useLinkToken(hash: string, kinds: readonly LinkKind[], now: number): Promise<LinkToken | null>;
  /** Undoes `useLinkToken` (the device could not be added). */
  releaseLinkToken(hash: string): Promise<void>;

  /** Records a webhook id; false when it was seen before. */
  markWebhook(id: string, now: number): Promise<boolean>;
  /** Forgets a webhook id (its handling failed, so the provider's retry is handled). */
  unmarkWebhook(id: string): Promise<void>;

  usage(passId: string, day: string): Promise<{ runs: number; tokens: number }>;
  /** Counts a run (when it is a new one) and sets tokens aside, within the limits (atomic). */
  reserve(args: ReserveArgs): Promise<Reservation>;
  /** Corrects a reservation: adds `tokens` (may be negative) and `runs` (0 or -1). */
  settle(passId: string, day: string, tokens: number, runs: number): Promise<void>;

  /** Adds one hit to `key` in `window` and returns the count so far. */
  hit(key: string, window: number): Promise<number>;
  /** Drops old rate-limit windows, run windows, webhook ids and expired links. */
  purge(now: number): Promise<void>;
}
