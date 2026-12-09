// Dodo Payments adapter. UNVERIFIED: written from Dodo's public docs (checkout sessions,
// webhooks) before an account or keys existed. Check every field marked "verify" against
// https://docs.dodopayments.com with test mode keys before going live (docs/payments.md).
import type { FetchLike } from '@slidecraft/ai-providers';
import {
  isCurrency,
  isPeriod,
  isPlan,
  type Currency,
  type Period,
  type Plan,
} from '../pass/plans.js';
import {
  type PaymentEvent,
  type PaymentProvider,
  PaymentsUnavailable,
  type CheckoutArgs,
} from './provider.js';
import { verifyWebhook, webhookHeaders } from './standard-webhooks.js';

/** verify: API hosts per mode. */
export const DODO_BASE = {
  test: 'https://test.dodopayments.com',
  live: 'https://live.dodopayments.com',
} as const;

/** plan -> period -> product id, either one id (multi-currency product) or one per currency. */
export type ProductIds = Record<Plan, Record<Period, string | Partial<Record<Currency, string>>>>;

const PRODUCT_RE = /^[A-Za-z0-9_-]{1,100}$/;

/** Reads `DODO_PRODUCT_IDS` (JSON); null when missing or not complete for every plan and period. */
export function parseProductIds(raw: string | undefined): ProductIds | null {
  if (!raw?.trim()) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null) return null;
  const out: Record<string, Record<string, unknown>> = {};
  for (const plan of ['premium', 'max'] as const) {
    const periods = (v as Record<string, unknown>)[plan];
    if (typeof periods !== 'object' || periods === null) return null;
    out[plan] = {};
    for (const period of ['day', 'month', 'year'] as const) {
      const p = (periods as Record<string, unknown>)[period];
      if (typeof p === 'string' && PRODUCT_RE.test(p)) out[plan][period] = p;
      else if (typeof p === 'object' && p !== null) {
        const byCur: Record<string, string> = {};
        for (const [cur, id] of Object.entries(p))
          if (isCurrency(cur) && typeof id === 'string' && PRODUCT_RE.test(id)) byCur[cur] = id;
        if (!byCur.INR || !byCur.USD) return null;
        out[plan][period] = byCur;
      } else return null;
    }
  }
  return out as ProductIds;
}

export interface DodoConfig {
  apiKey: string;
  webhookSecret: string;
  env: 'test' | 'live';
  products: ProductIds;
  fetch?: FetchLike;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const stringsOf = (v: unknown): Record<string, string> =>
  isRecord(v)
    ? Object.fromEntries(
        Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'),
      )
    : {};

export class DodoProvider implements PaymentProvider {
  readonly name = 'dodo';
  private readonly byProduct = new Map<string, { plan: Plan; period: Period }>();

  constructor(private readonly cfg: DodoConfig) {
    for (const plan of ['premium', 'max'] as const)
      for (const period of ['day', 'month', 'year'] as const) {
        const p = cfg.products[plan][period];
        for (const id of typeof p === 'string' ? [p] : Object.values(p))
          if (id) this.byProduct.set(id, { plan, period });
      }
  }

  async createCheckout(a: CheckoutArgs): Promise<{ url: string; ref: string }> {
    const p = this.cfg.products[a.plan][a.period];
    const productId = typeof p === 'string' ? p : p[a.currency];
    if (!productId) throw new PaymentsUnavailable('no product');
    const f = this.cfg.fetch ?? ((input, init) => fetch(input, init));
    // verify: POST /checkouts body and answer { session_id, checkout_url }
    const res = await f(`${DODO_BASE[this.cfg.env]}/checkouts`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.cfg.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        product_cart: [{ product_id: productId, quantity: 1 }],
        customer: { email: a.email },
        return_url: a.returnUrl,
        metadata: a.metadata,
        // verify: one product priced in both currencies needs the currency named
        ...(typeof p === 'string' ? { billing_currency: a.currency } : {}),
      }),
    });
    if (!res.ok) throw new PaymentsUnavailable(`checkout failed (${res.status})`);
    const body = (await res.json()) as Record<string, unknown>;
    const url = body.checkout_url;
    if (typeof url !== 'string' || !url.startsWith('https://'))
      throw new PaymentsUnavailable('checkout answer without a url');
    return { url, ref: typeof body.session_id === 'string' ? body.session_id : '' };
  }

  async parseWebhook(headers: Headers, body: string, nowMs: number): Promise<PaymentEvent | null> {
    const h = webhookHeaders(headers);
    if (!h || !(await verifyWebhook(this.cfg.webhookSecret, h, body, nowMs))) return null;
    let event: unknown;
    try {
      event = JSON.parse(body);
    } catch {
      return { id: h.id, type: 'ignored', name: 'not-json' };
    }
    // verify: envelope { business_id, type, timestamp, data }
    const type = isRecord(event) && typeof event.type === 'string' ? event.type : 'unknown';
    const data = isRecord(event) && isRecord(event.data) ? event.data : {};
    const paymentRef = typeof data.payment_id === 'string' ? data.payment_id : '';
    const name = type.slice(0, 60);
    if (type === 'payment.succeeded') {
      // verify: customer.email, metadata (from the checkout), product_cart[].product_id
      const email = isRecord(data.customer) ? data.customer.email : undefined;
      const metadata = stringsOf(data.metadata);
      const cart = Array.isArray(data.product_cart) ? data.product_cart : [];
      const productId = isRecord(cart[0]) ? cart[0].product_id : undefined;
      const fromProduct = typeof productId === 'string' ? this.byProduct.get(productId) : undefined;
      // our product decides the plan; metadata only when the payload has no product
      const plan = fromProduct?.plan ?? (productId === undefined ? metadata.plan : undefined);
      const period = fromProduct?.period ?? (productId === undefined ? metadata.period : undefined);
      if (!paymentRef || typeof email !== 'string' || !isPlan(plan) || !isPeriod(period))
        return { id: h.id, type: 'ignored', name: `${name}:unreadable` };
      return { id: h.id, type: 'paid', paymentRef, email, plan, period, metadata };
    }
    if ((type === 'refund.succeeded' || type === 'dispute.opened') && paymentRef)
      return { id: h.id, type: type === 'refund.succeeded' ? 'refunded' : 'disputed', paymentRef };
    return { id: h.id, type: 'ignored', name };
  }
}
