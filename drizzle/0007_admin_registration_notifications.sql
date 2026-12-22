CREATE TABLE `admin_notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`account_id` integer,
	`username` text NOT NULL,
	`email` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL DEFAULT 'unknown',
	`dedupe_key` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `admin_notifications_dedupe_idx` ON `admin_notifications` (`dedupe_key`);
--> statement-breakpoint
CREATE INDEX `admin_notifications_created_idx` ON `admin_notifications` (`created_at`);
--> statement-breakpoint
CREATE TABLE `admin_notification_reads` (
	`notification_id` integer NOT NULL,
	`admin_account_id` integer NOT NULL,
	`read_at` integer NOT NULL,
	PRIMARY KEY(`notification_id`, `admin_account_id`)
);
--> statement-breakpoint
CREATE INDEX `admin_notification_reads_admin_idx` ON `admin_notification_reads` (`admin_account_id`);
