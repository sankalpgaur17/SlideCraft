import type { Currency, Period, Plan } from '../pass/plans.js';
import type { PaymentIssue } from '../pass/store.js';

/** What the gateway needs from a payment provider (Dodo Payments today, see `dodo.ts`). */
export interface PaymentProvider {
  readonly name: string;
  /** Creates a hosted checkout for one product and returns where to send the buyer. */
  createCheckout(args: CheckoutArgs): Promise<{ url: string; ref: string }>;
  /**
   * Checks a webhook delivery's signature and freshness and reads it; null when it is not
   * genuine (the caller answers 401). `id` is the delivery id used for idempotency.
   */
  parseWebhook(headers: Headers, body: string, nowMs: number): Promise<PaymentEvent | null>;
}

export interface CheckoutArgs {
  plan: Plan;
  period: Period;
  currency: Currency;
  email: string;
  returnUrl: string;
  /** Our own fields, echoed on the payment webhook. Never secrets. */
  metadata: Record<string, string>;
}

export type PaymentEvent =
  | {
      id: string;
      type: 'paid';
      paymentRef: string;
      email: string;
      plan: Plan;
      period: Period;
      metadata: Record<string, string>;
    }
  | { id: string; type: 'refunded' | 'disputed'; paymentRef: string }
  | {
      id: string;
      type: 'ignored';
      name: string;
      /** A payment that was taken but makes no pass: recorded so the owner can refund it. */
      issue?: Omit<PaymentIssue, 'createdAt'>;
    };

export class PaymentsUnavailable extends Error {}
