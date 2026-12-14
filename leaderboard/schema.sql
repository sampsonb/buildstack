-- Leaderboard collector tables (buildstack-leaderboard Worker). Internal only: nothing here is
-- served on the public site. Apply with:
--   npx wrangler d1 execute buildstack --remote --file=leaderboard/schema.sql
CREATE TABLE IF NOT EXISTS lb_sources (
  group_id TEXT PRIMARY KEY,
  etag TEXT,
  last_modified TEXT,
  revision TEXT,
  last_checked_at TEXT,
  last_changed_at TEXT,
  next_check_at TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0,
  last_status INTEGER,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS lb_fetch_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id TEXT NOT NULL,
  url TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  status INTEGER,
  changed INTEGER NOT NULL DEFAULT 0,
  error TEXT
);
CREATE INDEX IF NOT EXISTS lb_fetch_log_time ON lb_fetch_log (fetched_at);

-- One row per board each time its content changes. rows_json holds the board's rows;
-- diff_json holds models new to the board and rank jumps against the previous snapshot.
CREATE TABLE IF NOT EXISTS lb_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  revision TEXT,
  fetched_at TEXT NOT NULL,
  published_date TEXT,
  content_hash TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  rows_json TEXT NOT NULL,
  diff_json TEXT,
  processed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS lb_snapshots_board ON lb_snapshots (board_id, id);
CREATE INDEX IF NOT EXISTS lb_snapshots_unprocessed ON lb_snapshots (processed);

CREATE TABLE IF NOT EXISTS lb_heatmaps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  computed_at TEXT NOT NULL,
  model_count INTEGER NOT NULL,
  top10_json TEXT NOT NULL,
  data_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lb_flags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  flag_key TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  model_key TEXT NOT NULL,
  model_name TEXT,
  board_id TEXT,
  tool_slug TEXT,
  detail_json TEXT,
  snapshot_id INTEGER,
  source_url TEXT,
  fetched_at TEXT,
  published_date TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open, resolved, dismissed (sticky), deferred (sticky until the model is listed)
  resolved_at TEXT,
  resolved_reason TEXT
);
CREATE INDEX IF NOT EXISTS lb_flags_status ON lb_flags (status, first_seen_at);

CREATE TABLE IF NOT EXISTS lb_meta (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT
);
