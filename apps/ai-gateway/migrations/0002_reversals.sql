-- Refunds and disputes by payment, also of payments not recorded yet (a reversal can arrive
-- before its payment's delivery succeeds): a payment with a row here never makes or extends a
-- pass. Kept for good (one small row per reversal).
CREATE TABLE payment_reversals (
  provider_ref TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('refunded', 'disputed')),
  created_at INTEGER NOT NULL
);
