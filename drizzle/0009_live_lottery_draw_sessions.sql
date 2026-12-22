ALTER TABLE lottery_draws ADD COLUMN live_status text NOT NULL DEFAULT 'none';
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN reveal_step integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN reveal_total integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN speed text NOT NULL DEFAULT 'fast';
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN host_username text;
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN sales_closed integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN scheduled_at integer;
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN opened_at integer;
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN started_at integer;
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN last_reveal_at integer;
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN finished_at integer;
--> statement-breakpoint
ALTER TABLE lottery_draws ADD COLUMN void_reason text;
