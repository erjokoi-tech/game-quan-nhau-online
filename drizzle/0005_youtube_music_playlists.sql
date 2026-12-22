CREATE TABLE music_playlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_account_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX music_playlists_owner_idx ON music_playlists (owner_account_id, updated_at);
--> statement-breakpoint
CREATE TABLE music_playlist_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  playlist_id INTEGER NOT NULL,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,
  youtube_id TEXT NOT NULL,
  title TEXT NOT NULL,
  channel_name TEXT NOT NULL DEFAULT '',
  thumbnail_blob_key TEXT,
  duration_seconds INTEGER,
  playback_status TEXT NOT NULL DEFAULT 'unknown',
  error_message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX music_playlist_items_playlist_position_idx ON music_playlist_items (playlist_id, position);
--> statement-breakpoint
CREATE INDEX music_playlist_items_youtube_idx ON music_playlist_items (kind, youtube_id);
--> statement-breakpoint
CREATE TABLE music_account_settings (
  account_id INTEGER PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'builtin',
  active_playlist_id INTEGER,
  current_item_id INTEGER,
  shuffle INTEGER NOT NULL DEFAULT 0,
  repeat_mode TEXT NOT NULL DEFAULT 'off',
  volume INTEGER NOT NULL DEFAULT 70,
  muted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE social_table_music (
  table_id INTEGER PRIMARY KEY,
  playlist_id INTEGER,
  current_item_id INTEGER,
  playing INTEGER NOT NULL DEFAULT 0,
  position_ms INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER,
  shuffle INTEGER NOT NULL DEFAULT 0,
  repeat_mode TEXT NOT NULL DEFAULT 'off',
  current_video_id TEXT,
  current_title TEXT,
  current_channel TEXT,
  current_thumbnail_blob_key TEXT,
  playlist_index INTEGER,
  duration_seconds INTEGER,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by_account_id INTEGER,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE social_table_music_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  display_name TEXT NOT NULL,
  kind TEXT NOT NULL,
  youtube_id TEXT NOT NULL,
  title TEXT NOT NULL,
  channel_name TEXT NOT NULL DEFAULT '',
  thumbnail_blob_key TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by_account_id INTEGER
);
--> statement-breakpoint
CREATE INDEX social_table_music_requests_table_status_idx ON social_table_music_requests (table_id, status, created_at);
--> statement-breakpoint
CREATE INDEX social_table_music_requests_account_idx ON social_table_music_requests (account_id, created_at);
