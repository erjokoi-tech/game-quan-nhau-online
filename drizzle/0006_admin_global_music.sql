ALTER TABLE `music_playlists` ADD `is_global` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE `global_music_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`source` text DEFAULT 'off' NOT NULL,
	`playlist_id` integer,
	`current_item_id` integer,
	`playing` integer DEFAULT 0 NOT NULL,
	`position_ms` integer DEFAULT 0 NOT NULL,
	`started_at` integer,
	`shuffle` integer DEFAULT 0 NOT NULL,
	`repeat_mode` text DEFAULT 'off' NOT NULL,
	`announcement` text DEFAULT '' NOT NULL,
	`current_video_id` text,
	`current_title` text,
	`current_channel` text,
	`current_thumbnail_blob_key` text,
	`playlist_index` integer,
	`duration_seconds` integer,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_by_account_id` integer,
	`updated_by_username` text,
	`updated_at` integer NOT NULL
);
