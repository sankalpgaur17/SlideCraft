-- Slidey (the public assistant): validated answers to first questions, keyed by the SHA-256 of
-- the prompt hash and the normalised question (src/slidey.ts). Expire after 14 days; the daily
-- cron purges them. Holds only Slidey's own short answers (reply and tool slugs).
CREATE TABLE slidey_cache (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX slidey_cache_expires ON slidey_cache (expires_at);
