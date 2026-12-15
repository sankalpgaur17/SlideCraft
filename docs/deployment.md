# Deployment — SlideDeck on Cloudflare

Status (2026-12-07): everything in the repository is ready. Nothing is deployed yet because the
Cloudflare account does not exist yet. Until the two GitHub secrets below are added, every deploy
step is **skipped with a notice** and CI stays green.

## 1. How it works (and why it costs ~₹0)

```
GitHub push / PR ──► CI (checks + e2e on the real build) ──► Deploy (wrangler) ──► Cloudflare edge ──► visitor's browser
                                                                                              (all PowerPoint processing happens here)
```

- **The site is plain files.** `pnpm build:static` turns the Next.js app into HTML, JavaScript,
  CSS, dictionaries and pdf.js data files in `apps/web/out/` (~11 MB, ~430 files). There is no
  server, no database and no API: every tool runs inside the visitor's browser (Web Workers), and
  decks never leave their device.
- **Cloudflare serves those files** from its edge network as a _Workers static assets_ project
  (config: `apps/web/wrangler.jsonc`). This is Cloudflare's current recommended way to host static
  sites (it replaces Pages for new projects; Pages still works the same way if ever preferred).
  The project has **no Worker script**, so every request is a "static asset request", which
  Cloudflare does not charge for and does not count against the Workers request limit.
- **Serverless:** nothing runs while nobody visits; nothing to patch, scale or keep alive.
- **Less traffic, faster pages:** files whose names contain a content hash (`/_next/static/…`) and
  the versioned data folders (`/pdfjs/<version>/…`, `/dict/<versions>/…`) are cached by browsers
  for a year (`immutable`); pages are always revalidated, so a new deploy is live at once.

### Costs and limits

| Item                                  | Free allowance (as of late 2026 — re-check Cloudflare's pricing page) | What happens past it                                                                                   | Our usage                 |
| ------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------- |
| Static asset requests (Workers)       | Unlimited, free                                                       | Nothing — no limit                                                                                     | All of the site's traffic |
| Bandwidth / egress                    | Free, no egress fees                                                  | Nothing                                                                                                | All downloads             |
| Files per deploy                      | 20,000 files, 25 MiB per file (free plan)                             | Deploy is refused (CI shows the error)                                                                 | ~430 files, largest ~1 MB |
| Worker script requests                | 100,000 / day (free plan)                                             | Free plan: requests over the limit get an error page; paid plan (US$5/month) includes 10 million/month | **0** (no script)         |
| Preview URLs                          | Included                                                              | —                                                                                                      | One per pull request      |
| DNS, SSL certificate, DDoS protection | Free plan                                                             | —                                                                                                      | slidedeck.in + www        |
| Redirect Rules                        | 10 rules on the free plan                                             | —                                                                                                      | 1 (www → slidedeck.in)    |
| GitHub Actions                        | Free for public repositories                                          | Private repo: 2,000 min/month free, then billed                                                        | ~15 min per push          |
| Domain slidedeck.in (Hostinger)       | —                                                                     | ~₹899/year renewal — **keep auto-renew on in Hostinger**                                               | —                         |
| Hostinger email marketing             | Free for 12 months                                                    | ₹129/month after — review before it renews                                                             | —                         |

**Expected monthly hosting bill: ₹0.** The only fixed cost is the domain renewal.

## 2. Setup — step by step (one time, about 30 minutes)

You need: a computer browser, the Hostinger login, the GitHub login. No software to install.

### Step 1 — Create the Cloudflare account

1. Go to **dash.cloudflare.com/sign-up**, sign up with your email and a strong password, verify the
   email. Choose the **Free** plan whenever asked. Turn on two-factor login
   (My Profile → Authentication).
2. In the left menu open **Workers & Pages** (under "Compute"). The first time, Cloudflare asks you
   to pick a **workers.dev subdomain** — pick something like `slidedeck` and confirm. (Preview
   links look like `https://pr-12-slidedeck.<your-subdomain>.workers.dev`.)
3. Copy your **Account ID**: on the account home page (or Workers & Pages overview) there is an
   "Account ID" on the right — click to copy it. Keep it for step 3.

You do **not** create the project by hand: the first deploy from GitHub creates it (named
`slidedeck`). Do not connect the GitHub repository inside Cloudflare (that would build the site a
second, untested way); GitHub Actions does the deploys.

### Step 2 — Create an API token (lets GitHub deploy, and nothing else)

1. Top right → **My Profile → API Tokens → Create Token → Create Custom Token → Get started**.
2. Name: `github-deploy-slidedeck`.
3. Permissions (three rows):
   - **Account** · **Workers Scripts** · **Edit**
   - **Zone** · **Workers Routes** · **Edit** _(only needed once the domain is on Cloudflare; you
     can add it then by editing the token)_
   - **Zone** · **DNS** · **Edit** _(same — lets the deploy create the domain's records)_
4. Account Resources: **Include → your account**. Zone Resources: **Include → Specific zone →
   slidedeck.in** (once the domain is added; before that choose "All zones from an account").
5. Optional but recommended: **TTL** end date one year from today (put a reminder to renew it).
6. **Continue to summary → Create Token.** Copy the token now — it is shown only once.

If a deploy later fails with an "Authentication error [code: 10000]" or "permission" message,
recreate the token from the **"Edit Cloudflare Workers"** template instead (limited to your account
and the slidedeck.in zone) — it has a few more permissions that some wrangler versions ask for.

### Step 3 — Add the secrets to GitHub

1. GitHub → repository **SlideCraft → Settings → Secrets and variables → Actions**.
2. **New repository secret**: name `CLOUDFLARE_API_TOKEN`, value = the token from step 2.
3. **New repository secret**: name `CLOUDFLARE_ACCOUNT_ID`, value = the Account ID from step 1.
4. First deploy: **Actions → Deploy → Run workflow** (branch: `main`, leave "commit" empty) →
   **Run workflow**. It publishes the latest tested build of `main` and checks it. The job summary
   shows the address, e.g. `https://slidedeck.<your-subdomain>.workers.dev`. Open it — the site is
   live there. From now on every merge to `main` deploys automatically, and every pull request gets
   a preview link in a comment.

### Step 4 — Point slidedeck.in to Cloudflare (nameserver change)

Cloudflare can only serve the site on your domain if it runs the domain's DNS. (The alternative,
a "CNAME setup" that keeps DNS at Hostinger, needs Cloudflare's Business plan — not worth it.)
The domain stays **registered and paid at Hostinger**; only the DNS moves.

1. Cloudflare dashboard → **Add a domain** (or "Add site") → type `slidedeck.in` → **Free** plan.
2. Cloudflare scans the existing DNS records. **Check that every record Hostinger shows is in the
   list**, especially email ones (`MX`, and `TXT` records with `spf`, `dkim`, `dmarc`) used by the
   Hostinger email-marketing tool. Delete any old `A`/`CNAME` records for `slidedeck.in` and `www`
   that point to Hostinger parking pages (the deploy creates the right ones).
3. Cloudflare shows **two nameservers** (like `xxx.ns.cloudflare.com`). Copy both.
4. Hostinger **hPanel → Domains → slidedeck.in → DNS / Nameservers → Change nameservers → "Use
   custom nameservers"** → paste the two Cloudflare nameservers (remove the Hostinger ones) → Save.
   If Hostinger has **DNSSEC** turned on for the domain, turn it off first (it can be turned on
   again later from Cloudflare).
5. Wait. Cloudflare emails you when the domain is **Active** (minutes to 24 hours).
6. Keep **auto-renew ON** for the domain in Hostinger (Domains → slidedeck.in → Auto-renewal).

### Step 5 — Serve the site on slidedeck.in

1. Edit the API token (step 2) so it has the two **Zone** rows for slidedeck.in.
2. In `apps/web/wrangler.jsonc`, uncomment the `routes` block (slidedeck.in and www.slidedeck.in as
   custom domains) — or simply ask Claude: _"slidedeck.in is active on Cloudflare, enable the
   custom domain"_. Merge to `main`. The deploy creates the DNS records and the SSL certificates.
3. GitHub → Settings → Secrets and variables → Actions → **Variables** tab → **New repository
   variable**: `SITE_URL` = `https://slidedeck.in` (the post-deploy smoke check then tests the real
   domain).
4. **www → slidedeck.in redirect:** Cloudflare → slidedeck.in → **Rules → Redirect Rules → Create
   rule → template "Redirect from WWW to root"** → status **301**, keep query string → Deploy.
5. **SSL:** slidedeck.in → **SSL/TLS → Overview: "Full (strict)"**; **SSL/TLS → Edge
   Certificates: "Always Use HTTPS" ON, "Minimum TLS Version" 1.2**. (The site already sends HSTS
   for one year, including subdomains — so every subdomain you ever create must have HTTPS, which
   Cloudflare gives for free.)
6. Check: open `https://slidedeck.in`, `https://www.slidedeck.in` (should jump to slidedeck.in) and
   `https://slidedeck.in/tools/fix-fonts`.

### Step 6 — GitHub settings (recommended)

- **Settings → General → Default branch:** switch to `main` (it is currently the work branch).
  Dependabot and the weekly CodeQL scan use the default branch.
- **Settings → Branches → main protection:** keep `ci` as the required check; optionally also
  require "CodeQL (JavaScript/TypeScript)" and tick "Require review from Code Owners".
- **Settings → Environments → production:** optionally add yourself as a required reviewer, so
  each production deploy waits for one click.

## 3. What runs on every change

| Workflow                          | When                     | What                                                                                                                                                                                                                                                                                                         |
| --------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **CI** (`ci.yml`)                 | every push and PR        | `checks` (format, lint, typecheck, unit tests) ‖ `build + e2e (server)` ‖ `build + e2e (static)` — the static leg builds the exact files that are deployed, serves them with the real headers/CSP and runs the whole e2e suite + smoke check. Job **`ci`** (the required check) is green only when all pass. |
|                                   | PRs and main             | `lighthouse` (report only, never blocks): scores in the `lighthouse` artifact                                                                                                                                                                                                                                |
|                                   | after `ci`, same-repo PR | **deploy preview** → `https://pr-<n>-slidedeck.<sub>.workers.dev`, smoke check, link commented on the PR                                                                                                                                                                                                     |
|                                   | after `ci`, push to main | **deploy production** → smoke check                                                                                                                                                                                                                                                                          |
| **Deploy** (`deploy.yml`)         | called by CI, or by hand | publishes the `web-static` artifact of a CI run (never a rebuild); skips with a notice if the secrets are missing                                                                                                                                                                                            |
| **Security** (`security.yml`)     | PRs, main, Mondays       | CodeQL (security-extended), `pnpm audit --prod` (report only), dependency review on PRs (fails on new high-severity advisories)                                                                                                                                                                              |
| **Dependabot** (`dependabot.yml`) | Mondays                  | grouped weekly PRs for npm (dev / production, minor+patch) and GitHub Actions; majors one by one                                                                                                                                                                                                             |

Security headers (`apps/web/public/_headers`, served by Cloudflare): HSTS, `nosniff`,
`X-Frame-Options: DENY` + CSP `frame-ancestors 'none'`, strict Referrer-Policy, Permissions-Policy
(camera, microphone, location… off), COOP. Every page also has a strict CSP `<meta>` (scripts only
from the site plus the page's own inline scripts by hash; no `unsafe-eval`), and Web Workers get
`script-src 'self' 'wasm-unsafe-eval'`. The e2e suite fails on any CSP violation.

Local commands (from the repo root):

```
pnpm --filter @slidecraft/web build:static        # build apps/web/out (packages must be built: pnpm -r --filter '!@slidecraft/web' build)
pnpm --filter @slidecraft/web serve:static        # serve it like Cloudflare on http://localhost:3100
pnpm --filter @slidecraft/web test:e2e:static     # whole e2e suite against the static build
node apps/web/scripts/smoke-check.mjs <url>       # smoke check any deployment
```

## 4. Rollback

Fastest first:

1. **Cloudflare dashboard** (instant, any of the last versions): Workers & Pages → `slidedeck` →
   **Deployments** → pick an earlier version → **Rollback**.
2. **GitHub:** Actions → **Deploy** → Run workflow → `commit` = the full SHA of an earlier commit
   on `main` (its tested build is kept 30 days) → it redeploys exactly that build and smoke-checks it.
3. **Revert the bad commit** on `main` with a PR; the normal pipeline deploys the fix.

Note: a rollback in the dashboard is undone by the next merge to `main` (that deploys again).

## 5. When the AI / render service arrives

The static site stays exactly as it is. Server-side pieces are added next to it, all pay-per-use
and scale-to-zero, so idle cost stays ~₹0:

- **Small API endpoints** (checkout, magic links, AI calls via the `AiProvider` chain): a
  Cloudflare Worker script on a route like `slidedeck.in/api/*`. Free plan: 100,000 requests/day;
  paid US$5/month for 10 million/month. Only those requests count — the static files stay free.
- **Rendering** (PowerPoint → PDF/images with LibreOffice, needs a real container): **Google Cloud
  Run** with minimum instances = 0 (free tier ~2 million requests and 180,000 vCPU-seconds per
  month), or Cloudflare Containers. Pay only while a deck is being rendered.
- **Temporary files** (decks deleted within 1 hour): **Cloudflare R2** — 10 GB storage free, **no
  egress fees**, and a lifecycle rule deletes objects after 1 day as a safety net (the app deletes
  them after 1 hour).
- These get their own deploy jobs in the same pipeline (same pattern: tested artifact → deploy →
  smoke check), their own minimal API tokens, and a CSP `connect-src` entry for the API origin.

## IndexNow (Bing and other search engines)

After every **production** deploy (and its smoke check) the `indexnow` job in `deploy.yml` sends all
page URLs of `https://slidedeck.in/sitemap.xml` to IndexNow (`apps/web/scripts/indexnow.mjs`), so Bing
learns about new and changed pages at once. The key is public by design: the file
`apps/web/public/<32 hex digits>.txt` holds the key and the protocol checks it by fetching it from the
site. The job never fails or blocks a deploy (`continue-on-error`). To rotate the key, replace that
file with a new random 32 hex digit name and content.
