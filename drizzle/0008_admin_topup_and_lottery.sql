CREATE TABLE wallet_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  admin_account_id INTEGER,
  admin_username TEXT,
  wallet TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount_k INTEGER NOT NULL,
  balance_after_k INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL,
  reverses_id INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX wallet_transactions_idempotency_idx ON wallet_transactions (idempotency_key);
--> statement-breakpoint
CREATE INDEX wallet_transactions_account_idx ON wallet_transactions (account_id, id);
--> statement-breakpoint
CREATE INDEX wallet_transactions_created_idx ON wallet_transactions (created_at);
--> statement-breakpoint
CREATE INDEX wallet_transactions_kind_idx ON wallet_transactions (kind, created_at);
--> statement-breakpoint
CREATE TABLE player_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  amount_k INTEGER,
  wallet TEXT,
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX player_notifications_account_idx ON player_notifications (account_id, id);
--> statement-breakpoint
CREATE TABLE lottery_draws (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  station_id TEXT NOT NULL,
  region TEXT NOT NULL,
  draw_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  is_test INTEGER NOT NULL DEFAULT 0,
  simulated_early INTEGER NOT NULL DEFAULT 0,
  seed_hash TEXT NOT NULL,
  seed TEXT,
  results_json TEXT,
  drawn_at INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX lottery_draws_station_date_test_idx ON lottery_draws (station_id, draw_date, is_test);
--> statement-breakpoint
CREATE INDEX lottery_draws_date_idx ON lottery_draws (draw_date, region);
--> statement-breakpoint
CREATE TABLE lottery_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  station_id TEXT NOT NULL,
  region TEXT NOT NULL,
  draw_date TEXT NOT NULL,
  number TEXT NOT NULL,
  symbol TEXT NOT NULL DEFAULT '',
  series TEXT NOT NULL,
  serial TEXT NOT NULL,
  design_id TEXT NOT NULL,
  price_k INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',
  prize_tier TEXT,
  prize_k INTEGER NOT NULL DEFAULT 0,
  gift_to_name TEXT,
  group_label TEXT,
  share_percent INTEGER NOT NULL DEFAULT 100,
  claimed_at INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX lottery_tickets_account_idx ON lottery_tickets (account_id, id);
--> statement-breakpoint
CREATE INDEX lottery_tickets_draw_idx ON lottery_tickets (station_id, draw_date, status);
--> statement-breakpoint
CREATE UNIQUE INDEX lottery_tickets_serial_idx ON lottery_tickets (serial);
--> statement-breakpoint
CREATE TABLE lottery_player_settings (
  account_id INTEGER PRIMARY KEY,
  self_daily_cap INTEGER,
  paused_until INTEGER,
  updated_at INTEGER NOT NULL
);
