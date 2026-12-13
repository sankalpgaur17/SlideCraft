-- Paid payments that made no pass (unknown product, wrong currency or amount, quantity): kept for
-- good so the owner can find and refund them (docs/payments.md). No e-mails or content.
CREATE TABLE payment_issues (
  payment_ref TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  product_id TEXT,
  currency TEXT,
  amount INTEGER,
  created_at INTEGER NOT NULL
);

-- Time grants (src/pass/grants.ts): passes written before them kept starts_at + the sum of all
-- payments as their expiry. Work every expiry out again from the payments still standing, with
-- the same query as D1PassStore (LAST_END_SQL).
UPDATE passes SET expires_at = COALESCE((WITH RECURSIVE o AS (
    SELECT plan, duration_ms AS d, created_at AS c,
      ROW_NUMBER() OVER (ORDER BY created_at, provider_ref) AS n
    FROM payments WHERE pass_id = passes.id AND status = 'paid'),
  r(n, m, x) AS (SELECT 0, 0, 0 UNION ALL
    SELECT o.n,
      MAX(r.m, MAX(o.c, CASE WHEN o.plan = 'max' THEN r.x ELSE r.m END) + o.d),
      CASE WHEN o.plan = 'max' THEN MAX(o.c, r.x) + o.d ELSE r.x END
    FROM r JOIN o ON o.n = r.n + 1)
  SELECT m FROM r WHERE n > 0 ORDER BY n DESC LIMIT 1), starts_at);
