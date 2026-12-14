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
   AI limits.

**AI limits: a 6 hour window that renews.** AI use is counted per pass in a window of 6 hours
(`USAGE_WINDOW_MS`). A window starts at the pass's first AI use after the previous window ended
and lasts 6 hours; then usage starts again from zero (nothing runs, and nothing is counted, until
the next use). Limits per window, by the plan in force (`LIMITS` in
`apps/ai-gateway/src/pass/plans.ts`; change them there; the window length is mirrored in
`apps/web/pricing.json` `aiWindowHours`, and a test keeps the two equal):

| Plan    | AI runs per window | Tokens per window (input + output) |
| ------- | ------------------ | ---------------------------------- |
| Premium | 8                  | 100,000                            |
| Max     | 20                 | 250,000                            |

Users see one number: the share used, as a percentage (the higher of runs used / runs allowed
and tokens used / tokens allowed, rounded up), and when it renews ("renews in 2 h 10 min"). No run
counts are shown anywhere. `GET /v1/pass/status` returns
`usage: { percent, windowEndsAt, windowHours }` (`windowEndsAt` null when no window runs), and a
`LIMIT_REACHED` answer carries `resetsAt` (the window's end).

**30 day token cap (month and year passes).** On top of the windows, a month or year pass (by the
grant in force) may use at most **1.5M tokens (Premium) or 4M tokens (Max) in any 30 UTC days in a
row** (`MONTHLY_TOKEN_CAP`). Over it, AI requests get `LIMIT_REACHED` with `limit: "MONTHLY_CAP"`
and `resetsAt` (when the oldest counted day drops out). It is checked before a request and counted
after, so requests at the same moment can go over by one request each. A day pass has no 30 day
cap (its 4 windows bound it).

The failed-call cap (20 a day, `LIMIT_REACHED` with `limit: "failures"` until midnight UTC), the
token reservation before each call and the prompt allow-list stay as they are.

**Cost note (worst case).** A day holds at most 4 full windows: Premium 32 runs and 400k tokens,
Max 80 runs and 1M tokens a day. At about Rs 0.15 per 1000 tokens (Haiku-class paid models) that
is about **Rs 60 a day on Premium and Rs 150 a day on Max** for someone using every window to the
full. A Premium day pass (Rs 49) or Max day pass (Rs 89) used that way costs more than it earns.
Month and year passes are held by the 30 day cap: at most about **Rs 225 per 30 days on Premium
(1.5M tokens) and Rs 600 per 30 days on Max (4M tokens)**, against Rs 99 / Rs 149 a month (or the
year price over 12). So a few very heavy users can cost more than they pay; most use far less.
Defences: the **monthly credit limit on the OpenRouter key** (set it in OpenRouter, Keys, before
launch), the 30 day cap, and watching the spend after launch (lower `LIMITS` or the caps if
needed). In the beta only free models are called, so none of this costs money yet.

Passes are one-time purchases (a day, 30 days or 365 days), **no auto-renewal**.

**One pass per purchase.** A purchase never joins a pass just because the e-mail matches (anyone
can type anyone's address). It extends an existing pass only when it is bought **from a browser
that is already connected to that pass** (the site sends that browser's pass token with the
checkout); then the payment adds its own time grant to that pass. Otherwise it is a new,
separate pass.

**Time grants.** Each payment gives its plan for its own time. The plan in force is the highest
plan with time running now, and the pass lasts until the last grant ends. Buying the same plan
again adds its time after that plan's current end. So Premium year + Max day gives Max for that
day only, then Premium until the year ends; Premium year + Max month gives Max for 30 days; a Max
year bought on a Premium pass gives Max for a year from that day. A grant starts when it is
bought, or when the latest grant of the same or a higher plan ends if that is later: so Premium
bought on a Max pass (running or scheduled) starts when the Max time ends and none of it is lost,
and its receipt says "starts <date>". Refunds work the pass out again by the same rule. Migration
`0003` (applied by the deploy) works out the expiry of passes bought before this rule again; its
SQL is a recursive query that is tested on SQLite: check one pass's expiry on D1 after the first
deploy. Migration `0005` (also applied by the deploy) adds
the `usage_windows` table for the 6 hour windows; the old `usage` table keeps only tokens per day. The pass page shows it ("Max until ..., then Premium until ..."). "E-mail me a link" sends links for each active pass of the address.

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

| Product name                | INR (launch / list) | USD (launch / list) |
| --------------------------- | ------------------- | ------------------- |
| SlideDeck Premium, 1 day    | 49 / 119            | 1.99 / 3.99         |
| SlideDeck Premium, 30 days  | 99 / 249            | 4.99 / 9.99         |
| SlideDeck Premium, 365 days | 399 / 999           | 29 / 59             |
| SlideDeck Max, 1 day        | 89 / 199            | 2.99 / 5.99         |
| SlideDeck Max, 30 days      | 149 / 349           | 7.99 / 14.99        |
| SlideDeck Max, 365 days     | 649 / 1,499         | 49 / 99             |

Set the **launch** price in Dodo (that is what is charged); the list price is only shown struck
through on the pricing page. The prices live in `apps/web/pricing.json`; the gateway's
`MIN_PRICE` must equal the launch prices (a test checks it).

**Which currency a buyer pays in.** The pricing page shows INR for visitors in India and USD
elsewhere, guessed from the browser's time zone and language, with a visible switch. That is only
a default for display: the charge is decided at checkout by the billing country in Dodo. The INR
prices are for India only, so they must apply **only to Indian billing addresses**; everyone else
pays the USD price. Check in Dodo (test mode) how per-country pricing works: whether a product
with an INR and a USD price picks the price by billing country, or whether the INR products must
be limited to India (or the checkout must name the country). Until that is confirmed, test a
checkout with a non-Indian billing address on the INR products: it must not be charged the INR
price.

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
by one. Names exactly as written. There are two sets: one for the **payments-test** gateway (Dodo
test mode, step 6) and one for **production** (real money, step 7). The **staging** gateway, which
the live beta site uses, never gets pass or payment secrets: the deploy refuses mode `pass` there,
so a test can never lock the beta.

Test set (payments-test gateway):

| Secret                     | Value                                                                   |
| -------------------------- | ----------------------------------------------------------------------- |
| `DEV_TOKEN_PAYMENTS_TEST`  | a long random string, only for this gateway (see below)                 |
| `PASS_TEST_SIGNING_SECRET` | a long random string, 32 characters or more (different from production) |
| `DODO_TEST_API_KEY`        | the **test mode** key from step 3                                       |
| `DODO_TEST_WEBHOOK_SECRET` | from step 6 (starts with `whsec_`)                                      |
| `DODO_TEST_PRODUCT_IDS`    | the JSON text from step 2 with the **test mode** product ids            |
| `RESEND_API_KEY`           | from step 4 (shared)                                                    |
| `MAIL_FROM`                | from step 4 (shared)                                                    |
| `OWNER_ALERT_EMAIL`        | optional: your address, mailed when a paid payment makes no pass        |

And the repository **variable** (Variables tab, not Secrets) `AI_GATEWAY_TEST_ORIGIN`: the address
of a website preview you will test on, for example `https://pr-42-slidedeck.<...>.workers.dev`
(one exact https address, no path). The payments-test gateway accepts only that origin and sends
its e-mail links and the checkout return there.

AI on the payments-test gateway needs a pass **and** `DEV_TOKEN_PAYMENTS_TEST` (in the preview:
open `/dev-ai` and save that token). Dodo's test cards are public, so a test pass alone must never
reach the paid models. The deploy refuses mode `dev` or `pass` there without that secret.

Production set (step 7):

| Secret                 | Value                                                                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PASS_SIGNING_SECRET`  | a long random string, 32 characters or more (a password manager can generate one). Never change it later: links already sent stop working                     |
| `DODO_API_KEY`         | from step 3                                                                                                                                                   |
| `DODO_WEBHOOK_SECRET`  | from step 6 (starts with `whsec_`)                                                                                                                            |
| `DODO_ENV`             | `live`. Production refuses Dodo test mode (the deploy stops, and the gateway turns payments off): test-card passes must never land in the production database |
| `DEV_TOKEN_PRODUCTION` | optional, only for mode `dev` on production; its own random string (never the staging token)                                                                  |
| `DODO_PRODUCT_IDS`     | the JSON text from step 2                                                                                                                                     |
| `RESEND_API_KEY`       | from step 4                                                                                                                                                   |
| `MAIL_FROM`            | from step 4                                                                                                                                                   |
| `OWNER_ALERT_EMAIL`    | optional but recommended: your address, mailed when a paid payment makes no pass (see "Payments the gateway refuses")                                         |

`CLOUDFLARE_API_TOKEN` is already there. It now also needs the permission **D1 Edit**:
Cloudflare dashboard, My Profile, API Tokens, edit the token, add "Account, D1, Edit", save. (The
deploy creates the pass database `slidedeck-passes-payments-test` or `-production` itself.)

The deploy uploads the secrets together with the new code (`wrangler deploy --secrets-file`), so a
new version never runs without them; secrets not in the file stay as they were.

## 6. Webhook and a test purchase (test mode, on the payments-test gateway)

Never switch the staging gateway (the one `slidedeck.in` uses now) to `pass` for a test: the live
beta would ask everyone for a pass. Test on the separate **payments-test** gateway with a website
preview instead.

1. Open a pull request that points `apps/web/ai-gateway.json` at
   `https://slidedeck-ai-payments-test.<...>.workers.dev` and sets `paymentsEnabled: true` in
   `pricing.json` (do not merge it). Its preview address goes into `AI_GATEWAY_TEST_ORIGIN`.
2. GitHub, Actions, **Deploy AI gateway**, Run workflow: environment `payments-test`, mode
   `closed`. The run creates the database and shows the gateway address and the line
   "Dodo webhook address: https://slidedeck-ai-payments-test.<...>.workers.dev/v1/webhooks/dodo".
3. Dodo dashboard (test mode), Developer, Webhooks, Add endpoint: paste that address. Events:
   `payment.succeeded`, `refund.succeeded`, `dispute.opened` (all events is fine too; others are
   ignored). Save, then copy the endpoint's **signing secret** into the GitHub secret
   `DODO_TEST_WEBHOOK_SECRET`.
4. Run **Deploy AI gateway** again: `payments-test`, mode `pass` (this uploads the new secret
   with the deploy).
5. Run **Check AI gateway** with the payments-test address: it must print `401` for both pass
   lines (passes and payments on).
6. On the preview, buy a Premium day pass with Dodo's test card (Dodo's docs list the test card
   numbers). Check:
   - you come back to `/pass/welcome` and it says the browser is connected (the address in that
     link works for 2 hours, once);
   - the receipt e-mail arrives, and its link connects a second browser (it works once);
   - an AI tool runs; Translate says it needs Max;
   - `/pass` shows the plan, the expiry, today's use and the browsers;
   - buying again **from the same browser** adds the time to this pass (no new pass); buying in
     a private window with the same e-mail makes a second, separate pass;
   - in Dodo's dashboard, the webhook delivery shows status 200.
7. Refund that test payment in Dodo (step 8): within a minute the pass ends and the browsers are
   signed out.

If a step fails, run Check AI gateway and look at the webhook delivery in Dodo (status code and
answer); share those with Claude (never the keys).

## 7. Going live

1. Dodo approved the business (live mode available).
2. In Dodo **live mode** create the same products again (test and live products have different
   ids), a live API key and a live webhook endpoint for the **production** gateway address.
3. Update the GitHub secrets: `DODO_API_KEY` (live key), `DODO_WEBHOOK_SECRET` (live endpoint's
   secret), `DODO_ENV` = `live`, `DODO_PRODUCT_IDS` (live ids).
4. Deploy AI gateway: `production`, mode `pass` (the deploy uploads the secrets with the code).
   Run Check AI gateway on the production address.
5. In the website: `apps/web/ai-gateway.json` points at the production gateway, `pricing.json`
   gets `paymentsEnabled: true` and `paywall: "on"`; merge and deploy the site.
6. Make one real purchase of the cheapest pass yourself, then refund it.
7. In Dodo turn **off** adaptive / local-currency pricing (prices must be charged in INR or USD
   only; other currencies are refused, see below), and set the `OWNER_ALERT_EMAIL` secret.
8. **When the launch offer ends** (`earlyBirdEndsAt` in `pricing.json`): raise the Dodo product
   prices to the list prices and raise `MIN_PRICE` in `apps/ai-gateway/src/pass/plans.ts` to match
   in the same release, then deploy the gateway and the site.

To stop selling at any time: deploy the gateway with mode `closed` (AI off, passes kept) and set
`paymentsEnabled: false` on the site. Passes already bought stay in the database.

## 8. Refunds and disputes

- Refund in the Dodo dashboard: Payments (or Transactions), open the payment, Refund. Dodo sends
  `refund.succeeded`; the gateway takes that payment out and works the pass out again from the
  payments still standing: only that payment's time grant goes, later grants of the same plan
  move up to fill its time, and the pass ends with the last grant left (refunding a Max upgrade
  leaves the Premium time as it was). If none is left, the pass ends and its browsers are signed
  out.
- Make full refunds only: a partial refund is treated like a full one for that payment.
- A refund or dispute that arrives **before** its payment was recorded (the payment's delivery
  failed and Dodo retries it later) is kept by payment id; the payment then makes or extends no
  pass when it arrives (the log says `pass: payment reversed before it arrived`).
- **Partial refunds:** the gateway treats any refund as a full reversal of that payment (its
  whole time grant goes). Do not use partial refunds to give part of the money back while keeping
  the pass; refund in full and let the buyer buy again if needed.
- A dispute (chargeback) of **any** payment of a pass revokes the whole pass at once and signs
  out its browsers, permanently. A dispute that is **won** or cancelled later does not restore the
  pass by itself: ask Claude to restore it by hand (not automated).
- The refund policy text on the pricing page is a placeholder: decide it (for example "full
  refund within 7 days if the AI tools did not work for you") and tell Claude.

## What is stored

Per pass: the buyer's e-mail (to send receipts and links), plan, period, expiry, Dodo payment
references, hashes of the browser tokens (never the tokens), browser labels and last-seen times,
the AI runs and tokens of the current 6 hour window and the tokens per UTC day (for the 30 day
cap, dropped after 31 days). No slide content, ever. The gateway's logs hold no
e-mails, tokens or content.

## Payments the gateway refuses

A `payment.succeeded` makes a pass only for one of our products (the plan and period come from
the product id, never from metadata), one item with quantity 1, in INR or USD (the product's own
currency when it has one id per currency), for at least the launch price of that product
(`MIN_PRICE` in `plans.ts`, equal to the prices in `apps/web/pricing.json`; taxes added on top are
fine). Anything else is logged as `pass: webhook payment.succeeded:mismatch ignored` (or
`:unreadable`) and makes no pass. Each such payment is also stored in the `payment_issues`
table (payment id, reason, product, currency, amount, time), and if the `OWNER_ALERT_EMAIL`
secret is set the gateway mails that address (best effort: a failed mail is only logged). To find
them:

```sh
pnpm --filter @slidecraft/ai-gateway exec wrangler d1 execute slidedeck-passes-production \
  --remote --env production --command "SELECT * FROM payment_issues ORDER BY created_at DESC"
```

Then refund each one in Dodo (search the payment id), or ask Claude to look. Keep adaptive /
local-currency pricing off in Dodo so buyers are never charged in a currency the gateway refuses. So never create
discount codes for these products. When the list prices take over from the launch prices, raise
`MIN_PRICE` with the website's prices.

If the receipt e-mail cannot be sent, the webhook answers 500 (the pass is kept) and Dodo retries
the delivery, which sends the receipt then.

## Still to verify with real Dodo keys (UNVERIFIED in code)

- The checkout call (`POST /checkouts` with `product_cart`, `customer.email`, `return_url`,
  `metadata`; answer `checkout_url`), and `billing_currency` for a product with two prices.
- That the `payment.succeeded` webhook carries `payment_id`, `customer.email`, the checkout's
  `metadata`, `product_cart[].product_id` and `quantity`, `total_amount` (minor units, taxes
  included) and `currency`; and that `refund.succeeded` / `dispute.opened` carry `payment_id`.
- That Dodo keeps our `?session=...` on the return address (it adds its own parameters).
- The signing secret format (`whsec_` + base64) and the headers `webhook-id`,
  `webhook-timestamp`, `webhook-signature` (Standard Webhooks).
