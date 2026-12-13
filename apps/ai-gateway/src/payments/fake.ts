import type { CheckoutArgs, PaymentEvent, PaymentProvider } from './provider.js';
import { verifyWebhook, webhookHeaders } from './standard-webhooks.js';

/**
 * A payment provider for tests: checkouts are recorded, webhooks are Standard Webhooks
 * signed with `secret` and carry a `PaymentEvent` (minus `id`) as their JSON body.
 */
export class FakePaymentProvider implements PaymentProvider {
  readonly name = 'fake';
  readonly checkouts: CheckoutArgs[] = [];
  fail = false;

  constructor(readonly secret = 'whsec_dGVzdC1zZWNyZXQtMTIzNDU2Nzg5MA==') {}

  createCheckout(args: CheckoutArgs): Promise<{ url: string; ref: string }> {
    if (this.fail) return Promise.reject(new Error('provider down'));
    this.checkouts.push(args);
    const ref = `cks_${this.checkouts.length}`;
    return Promise.resolve({ url: `https://pay.test/checkout/${ref}`, ref });
  }

  async parseWebhook(headers: Headers, body: string, nowMs: number): Promise<PaymentEvent | null> {
    const h = webhookHeaders(headers);
    if (!h || !(await verifyWebhook(this.secret, h, body, nowMs))) return null;
    return { ...(JSON.parse(body) as Omit<PaymentEvent, 'id'>), id: h.id } as PaymentEvent;
  }
}
