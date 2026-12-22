ALTER TABLE sessions ADD COLUMN expires_at INTEGER;
--> statement-breakpoint
ALTER TABLE sessions ADD COLUMN last_seen_at INTEGER;
--> statement-breakpoint
ALTER TABLE saves ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE INDEX accounts_email_idx ON accounts (email);
--> statement-breakpoint
CREATE INDEX sessions_account_idx ON sessions (account_id);
--> statement-breakpoint
CREATE INDEX sessions_last_seen_idx ON sessions (last_seen_at);
--> statement-breakpoint
CREATE INDEX saves_updated_idx ON saves (updated_at);
--> statement-breakpoint
CREATE TABLE vip_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  slot INTEGER NOT NULL,
  blob_key TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX vip_photos_account_slot_idx ON vip_photos (account_id, slot);
--> statement-breakpoint
CREATE TABLE waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX waitlist_email_idx ON waitlist (email);
--> statement-breakpoint
CREATE TABLE auth_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
