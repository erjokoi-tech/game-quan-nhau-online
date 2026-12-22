ALTER TABLE accounts ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN locked INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN vip_granted INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN vip_until INTEGER;
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN vip_earned INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE recovery_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX recovery_codes_account_kind_idx ON recovery_codes (account_id, kind);
--> statement-breakpoint
CREATE TABLE password_reset_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER,
  identifier TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by INTEGER
);
--> statement-breakpoint
CREATE INDEX password_reset_requests_status_idx ON password_reset_requests (status, created_at);
--> statement-breakpoint
CREATE TABLE admin_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_account_id INTEGER,
  admin_username TEXT NOT NULL,
  action TEXT NOT NULL,
  target_account_id INTEGER,
  target_username TEXT,
  details TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX admin_audit_log_created_idx ON admin_audit_log (created_at);
--> statement-breakpoint
CREATE TABLE social_tables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  host_account_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  cheers_count INTEGER NOT NULL DEFAULT 0,
  spin_seat INTEGER,
  last_action TEXT,
  last_action_by TEXT,
  last_action_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX social_tables_code_idx ON social_tables (code);
--> statement-breakpoint
CREATE INDEX social_tables_status_idx ON social_tables (status, updated_at);
--> statement-breakpoint
CREATE TABLE social_table_seats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_id INTEGER NOT NULL,
  seat_index INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  display_name TEXT NOT NULL,
  avatar_style TEXT NOT NULL DEFAULT 'classic',
  shirt_color TEXT NOT NULL DEFAULT '#1e7fd9',
  back_name TEXT NOT NULL DEFAULT '',
  shirt_number INTEGER NOT NULL DEFAULT 0,
  drink TEXT NOT NULL DEFAULT 'tea',
  alcohol_count INTEGER NOT NULL DEFAULT 0,
  bill_k INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX social_table_seats_table_seat_idx ON social_table_seats (table_id, seat_index);
--> statement-breakpoint
CREATE UNIQUE INDEX social_table_seats_table_account_idx ON social_table_seats (table_id, account_id);
--> statement-breakpoint
CREATE INDEX social_table_seats_account_idx ON social_table_seats (account_id);
--> statement-breakpoint
CREATE TABLE social_table_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_id INTEGER NOT NULL,
  account_id INTEGER,
  display_name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'chat',
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX social_table_messages_table_idx ON social_table_messages (table_id, id);
--> statement-breakpoint
INSERT INTO accounts (username, email, password_hash, salt, dob, created_at, role, locked, vip_granted, vip_earned)
VALUES ('admin_quannhau', 'admin@quannhau.local', '15fa712862dd6e7adbff82739fea3def77cb588c6d1f648dd6a5b29eba6da653', 'gqn-admin-seed-salt-2026', '1990-01-01', 1797901033000, 'admin', 0, 1, 0)
ON CONFLICT(username) DO UPDATE SET role = 'admin', locked = 0;
