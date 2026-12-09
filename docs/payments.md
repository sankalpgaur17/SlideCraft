# Payments and passes: setting them up

This page is for the founder: what to click, what to copy where. Nothing here needs a computer
with tools installed; everything happens in websites and in GitHub. How the code works:
`docs/ai-gateway.md` ("Passes"). The design: `docs/superpowers/specs/2026-12-09-passes-and-pricing-design-plan.md`.

**Status: the Dodo Payments adapter is UNVERIFIED.** It was written from Dodo's public
documentation before the account existed. Run every test in step 6 in Dodo's test mode before
taking real money, and tell Claude anything that does not match (field names, what the webhook
contains, where the buyer lands after paying).

Until you finish these steps nothing can be bought: the website's `pricing.json` keeps
`paymentsEnabled: false` and `paywall: "off"`, and the gateway refuses checkouts (503).

## How it works, in short

1. The buyer picks a plan on `/pricing`, types an e-mail and presses Buy. The gateway asks Dodo
   for a checkout page and sends the buyer there.
2. The buyer pays on Dodo's page (Dodo is the merchant of record: it handles cards, UPI, taxes and
   invoices). Dodo sends the gateway a signed message ("webhook") that the payment succeeded.
3. Dodo sends the buyer back to `https://slidedeck.in/pass/welcome`; that page connects this
   browser to the pass. The buyer also gets an e-mail (from Resend) with a link to connect up to
   two more browsers.
4. Every AI request then carries the browser's pass token; the gateway checks the plan and the
   daily limits.

Passes are one-time purchases (a day, 30 days or 365 days), **no auto-renewal**.

## 1. Dodo Payments account

1. Go to dodopayments.com and sign up with the business e-mail.
2. Complete the business verification (KYC) Dodo asks for: business details, your ID, bank
   account for payouts. Live payments open only after Dodo approves it; test mode works at once.
3. Keep the dashboard in **Test mode** (the switch in the dashboard) for steps 2 to 6.

## 2. Products

Make one product per plan and period. Type: **one-time payment** (not a subscription). Tax:
prices include tax (Dodo shows the buyer the tax-inclusive price). Use the early-bird prices from
CLAUDE.md "Monetization" or the current `apps/web/pricing.json`.

Either 6 products with two prices each (if Dodo lets one product have an INR and a USD price), or
12 products (one per currency). Names, so receipts read well:

| Product name                | INR (early bird) | USD (default) |
| --------------------------- | ---------------- | ------------- |
| SlideDeck Premium, 1 day    | 49               | 0.99          |
| SlideDeck Premium, 30 days  | 99               | 1.99          |
| SlideDeck Premium, 365 days | 399              | 6.99          |
| SlideDeck Max, 1 day        | 89               | 1.49          |
| SlideDeck Max, 30 days      | 149              | 3.49          |
| SlideDeck Max, 365 days     | 649              | 11.99         |

Copy each product's id (it starts with `pdt_`) into a note and build this text (one line or
several, both work). With 6 products:

```json
{
  "premium": { "day": "pdt_AAA", "month": "pdt_BBB", "year": "pdt_CCC" },
  "max": { "day": "pdt_DDD", "month": "pdt_EEE", "year": "pdt_FFF" }
}
```

With 12 products, each period gets both currencies:

```json
{
  "premium": {
    "day": { "INR": "pdt_1", "USD": "pdt_2" },
    "month": { "INR": "pdt_3", "USD": "pdt_4" },
    "year": { "INR": "pdt_5", "USD": "pdt_6" }
  },
  "max": {
    "day": { "INR": "pdt_7", "USD": "pdt_8" },
    "month": { "INR": "pdt_9", "USD": "pdt_10" },
    "year": { "INR": "pdt_11", "USD": "pdt_12" }
  }
}
```

The gateway decides the plan from the product that was paid, never from what the browser says.

## 3. API key

Dodo dashboard, Developer (or Settings), API Keys: create a key. Copy it once; it is the secret
`DODO_API_KEY`. Never paste it in chat, e-mail or the repository.

## 4. Resend (e-mails)

1. Sign up at resend.com.
2. Domains, Add domain: `slidedeck.in`. Resend shows DNS records (SPF, DKIM, maybe a return path).
   Add each one in the **Cloudflare** dashboard, DNS, for slidedeck.in (proxy off, grey cloud),
   then press Verify in Resend.
3. API Keys, Create: permission "Sending access", domain slidedeck.in. Copy it once: the secret
   `RESEND_API_KEY`.
4. The sender, the secret `MAIL_FROM`: for example `SlideDeck <pass@slidedeck.in>`. No mailbox is
   needed for it; replies can go to the support address if you set a reply-to later.

## 5. GitHub secrets

GitHub, the repository, Settings, Secrets and variables, Actions, **New repository secret**, one
by one. Names exactly as written:

| Secret                | Value                                                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `PASS_SIGNING_SECRET` | a long random string, 32 characters or more (a password manager can generate one). Never change it later: links already sent stop working |
| `DODO_API_KEY`        | from step 3                                                                                                                               |
| `DODO_WEBHOOK_SECRET` | from step 6 (starts with `whsec_`)                                                                                                        |
| `DODO_ENV`            | `test` now, `live` at launch                                                                                                              |
| `DODO_PRODUCT_IDS`    | the JSON text from step 2                                                                                                                 |
| `RESEND_API_KEY`      | from step 4                                                                                                                               |
| `MAIL_FROM`           | from step 4                                                                                                                               |

`CLOUDFLARE_API_TOKEN` is already there. It now also needs the permission **D1 Edit**:
Cloudflare dashboard, My Profile, API Tokens, edit the token, add "Account, D1, Edit", save. (The
deploy creates the pass database `slidedeck-passes-staging` or `-production` itself.)

## 6. Webhook and a test purchase (test mode)

1. GitHub, Actions, **Deploy AI gateway**, Run workflow: environment `staging`, mode `closed`.
   The run creates the database and shows the gateway address and the line
   "Dodo webhook address: https://slidedeck-ai-staging.<...>.workers.dev/v1/webhooks/dodo".
2. Dodo dashboard (test mode), Developer, Webhooks, Add endpoint: paste that address. Events:
   `payment.succeeded`, `refund.succeeded`, `dispute.opened` (all events is fine too; others are
   ignored). Save, then copy the endpoint's **signing secret** into the GitHub secret
   `DODO_WEBHOOK_SECRET`.
3. Run **Deploy AI gateway** again: `staging`, mode `pass` (this pushes the new secret).
4. Run **Check AI gateway** with the staging address: it must print `401` for both pass lines
   (passes and payments on).
5. On a site preview that uses the staging gateway (`apps/web/ai-gateway.json`) with
   `paymentsEnabled: true` in `pricing.json`, buy a Premium day pass with Dodo's test card
   (Dodo's docs list the test card numbers). Check:
   - you come back to `/pass/welcome` and it says the browser is connected;
   - the receipt e-mail arrives, and its link connects a second browser (it works once);
   - an AI tool runs; Translate says it needs Max;
   - `/pass` shows the plan, the expiry, today's use and the browsers;
   - in Dodo's dashboard, the webhook delivery shows status 200.
6. Refund that test payment in Dodo (step 8): within a minute the pass ends and the browsers are
   signed out.

If a step fails, run Check AI gateway and look at the webhook delivery in Dodo (status code and
answer); share those with Claude (never the keys).

## 7. Going live

1. Dodo approved the business (live mode available).
2. In Dodo **live mode** create the same products again (test and live products have different
   ids), a live API key and a live webhook endpoint for the **production** gateway address.
3. Update the GitHub secrets: `DODO_API_KEY` (live key), `DODO_WEBHOOK_SECRET` (live endpoint's
   secret), `DODO_ENV` = `live`, `DODO_PRODUCT_IDS` (live ids).
4. Deploy AI gateway: `production`, mode `pass`. Run Check AI gateway on the production address.
5. In the website: `apps/web/ai-gateway.json` points at the production gateway, `pricing.json`
   gets `paymentsEnabled: true` and `paywall: "on"`; merge and deploy the site.
6. Make one real purchase of the cheapest pass yourself, then refund it.

To stop selling at any time: deploy the gateway with mode `closed` (AI off, passes kept) and set
`paymentsEnabled: false` on the site. Passes already bought stay in the database.

## 8. Refunds and disputes

- Refund in the Dodo dashboard: Payments (or Transactions), open the payment, Refund. Dodo sends
  `refund.succeeded`; the gateway takes that payment's time off the pass, and if it was the only
  payment, ends the pass and signs out its browsers.
- Make full refunds only: a partial refund is treated like a full one for that payment.
- A dispute (chargeback) opened by the bank revokes the pass at once. If you win the dispute, ask
  Claude to restore the pass by hand (not automated).
- The refund policy text on the pricing page is a placeholder: decide it (for example "full
  refund within 7 days if the AI tools did not work for you") and tell Claude.

## What is stored

Per pass: the buyer's e-mail (to send receipts and links), plan, period, expiry, Dodo payment
references, hashes of the browser tokens (never the tokens), browser labels and last-seen times,
and per day the number of AI runs and tokens. No slide content, ever. The gateway's logs hold no
e-mails, tokens or content.

## Still to verify with real Dodo keys (UNVERIFIED in code)

- The checkout call (`POST /checkouts` with `product_cart`, `customer.email`, `return_url`,
  `metadata`; answer `checkout_url`), and `billing_currency` for a product with two prices.
- That the `payment.succeeded` webhook carries `payment_id`, `customer.email`, the checkout's
  `metadata` and `product_cart[].product_id`; and that `refund.succeeded` / `dispute.opened`
  carry `payment_id`.
- That Dodo keeps our `?session=...` on the return address (it adds its own parameters).
- The signing secret format (`whsec_` + base64) and the headers `webhook-id`,
  `webhook-timestamp`, `webhook-signature` (Standard Webhooks).
