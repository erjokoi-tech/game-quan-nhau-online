ALTER TABLE accounts ADD COLUMN vip_tier TEXT NOT NULL DEFAULT 'free';
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN vip_tray_capacity INTEGER NOT NULL DEFAULT 3;
