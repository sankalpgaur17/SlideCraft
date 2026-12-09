-- Passes (design: docs/superpowers/specs/2026-12-09-passes-and-pricing-design-plan.md).
-- Times are milliseconds since 1970 (UTC). No slide content is ever stored.
-- Applied by the deploy workflow: wrangler d1 migrations apply DB --remote --env <env>.

-- One pass per buyer e-mail while active; later purchases extend it.
CREATE TABLE passes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,              -- as given, to send receipts and links
  email_key TEXT NOT NULL,          -- lowercased, for lookups
  plan TEXT NOT NULL CHECK (plan IN ('premium', 'max')),
  period TEXT NOT NULL CHECK (period IN ('day', 'month', 'year')),
  status TEXT NOT NULL CHECK (status IN ('active', 'refunded', 'revoked')),
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  provider TEXT NOT NULL,
  provider_ref TEXT NOT NULL UNIQUE, -- the first payment
  created_at INTEGER NOT NULL
);
CREATE INDEX passes_email_key ON passes (email_key, status, expires_at);

-- Every payment, also the ones that extended a pass (refunds find their pass here).
CREATE TABLE payments (
  provider_ref TEXT PRIMARY KEY,
  pass_id TEXT NOT NULL REFERENCES passes (id),
  plan TEXT NOT NULL,
  period TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('paid', 'refunded', 'disputed')),
  created_at INTEGER NOT NULL
);
CREATE INDEX payments_pass ON payments (pass_id);

-- Browsers bound to a pass; only the SHA-256 of the token is kept.
CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  pass_id TEXT NOT NULL REFERENCES passes (id),
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX devices_pass ON devices (pass_id, revoked_at);

-- AI use per pass and UTC day.
CREATE TABLE usage (
  pass_id TEXT NOT NULL,
  day TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0,
  tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (pass_id, day)
);

-- Last request per pass, browser and task: requests close together are one AI run.
CREATE TABLE run_windows (
  pass_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  task TEXT NOT NULL,
  last_at INTEGER NOT NULL,
  PRIMARY KEY (pass_id, device_id, task)
);

-- One-time claim, connect and manage links; only an HMAC of the token is kept.
-- A claim row is made at checkout (pass_id NULL) and gets its pass when the payment arrives.
CREATE TABLE link_tokens (
  token_hash TEXT PRIMARY KEY,
  pass_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('claim', 'connect', 'manage')),
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);

-- Webhook ids already handled (idempotency, replay protection).
CREATE TABLE webhook_events (
  id TEXT PRIMARY KEY,
  received_at INTEGER NOT NULL
);

-- Durable fixed-window rate limits; keys are HMACs (no raw IPs or e-mails).
CREATE TABLE rate_limits (
  key TEXT NOT NULL,
  win INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (key, win)
);
