-- The 15-minute call calendar on the Contact page (src/booking/calls.js), Dec 24, 2026. Adds one table; safe to apply twice.
CREATE TABLE IF NOT EXISTS mm_calls (
  id TEXT PRIMARY KEY,
  start_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('REQUESTED','CONFIRMED','DECLINED')),
  name TEXT NOT NULL,
  business TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  answered_at TEXT
);
-- One open call per time: a declined one frees it.
CREATE UNIQUE INDEX IF NOT EXISTS mm_calls_open_time ON mm_calls (start_at) WHERE status IN ('REQUESTED','CONFIRMED');
CREATE INDEX IF NOT EXISTS mm_calls_created ON mm_calls (created_at);
