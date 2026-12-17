-- The paid spend fuse (src/spend.ts): what the paid model (Haiku) cost for all requests, in
-- millionths of a US dollar, one row per UTC day. Over PAID_DAILY_CAP_USD (this day) or
-- PAID_MONTHLY_CAP_USD (this UTC month) the paid step is left out.
CREATE TABLE paid_spend (
  day TEXT PRIMARY KEY,
  micro_usd INTEGER NOT NULL DEFAULT 0
);
