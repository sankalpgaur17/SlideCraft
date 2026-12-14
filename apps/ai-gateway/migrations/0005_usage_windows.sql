-- AI use per pass in a usage window of 6 hours (LIMITS and USAGE_WINDOW_MS in src/pass/plans.ts)
-- instead of per UTC day. A window starts at the pass's first AI use after the last window ended
-- and its runs and tokens start from zero. One row per pass: the latest window.
CREATE TABLE usage_windows (
  pass_id TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0,
  tokens INTEGER NOT NULL DEFAULT 0
);
-- The table `usage` (pass, UTC day) now holds only the tokens per day, for the 30 day token cap
-- of month and year passes (MONTHLY_TOKEN_CAP); its runs column is no longer used.
