import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Mô hình dữ liệu portable sang PostgreSQL: chỉ dùng kiểu chuẩn
 * (integer/text/timestamp), khóa chính đơn giản, index rõ ràng.
 * Khi lên hosting: accounts/sessions/saves/vip_photos -> Postgres,
 * sessions + rate limit -> Redis, ảnh VIP -> object storage/CDN.
 */
export const accounts = sqliteTable("accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull().unique(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  salt: text("salt").notNull(),
  dob: text("dob").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  /** Phân quyền phía server: 'user' | 'admin'. Client không tự khai được. */
  role: text("role", { enum: ["user", "admin"] }).notNull().default("user"),
  locked: integer("locked").notNull().default(0),
  /** VIP server-authoritative: admin cấp (vipGranted/vipUntil) hoặc đạt mốc trong game (vipEarned). */
  vipGranted: integer("vip_granted").notNull().default(0),
  vipUntil: integer("vip_until", { mode: "timestamp_ms" }),
  vipEarned: integer("vip_earned").notNull().default(0),
  /** Hạng VIP do Admin cấp: free|dong|bac|vang|kimcuong. VIP cũ (granted/earned) map sang bac. */
  vipTier: text("vip_tier", { enum: ["free", "dong", "bac", "vang", "kimcuong"] }).notNull().default("free"),
  /** Sức chứa khay chủ quán chọn trong hạng VIP; server kiểm tra theo hạng. */
  vipTrayCapacity: integer("vip_tray_capacity").notNull().default(3),
}, (t) => [index("accounts_email_idx").on(t.email)]);

export const sessions = sqliteTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  accountId: integer("account_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }),
  /** 1 = nhớ đăng nhập 30 ngày trên thiết bị; 0 = phiên ngắn 12 giờ. */
  remember: integer("remember").notNull().default(1),
}, (t) => [
  index("sessions_account_idx").on(t.accountId),
  index("sessions_last_seen_idx").on(t.lastSeenAt),
]);

export const saves = sqliteTable("saves", {
  accountId: integer("account_id").primaryKey(),
  stateJson: text("state_json").notNull(),
  version: integer("version").notNull().default(1),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [index("saves_updated_idx").on(t.updatedAt)]);

/** Ảnh cảnh VIP: tối đa 3 tấm/tài khoản, bytes nằm trong blob storage. */
export const vipPhotos = sqliteTable("vip_photos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  slot: integer("slot").notNull(),
  blobKey: text("blob_key").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("vip_photos_account_slot_idx").on(t.accountId, t.slot)]);

/** Danh sách chờ khi đăng ký đầy (giới hạn tài khoản cấu hình được). */
export const waitlist = sqliteTable("waitlist", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull(),
  email: text("email").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("waitlist_email_idx").on(t.email)]);

/** Rate limit auth theo khóa (username/email) trong cửa sổ thời gian. */
export const authAttempts = sqliteTable("auth_attempts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: integer("window_start", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

/** Cấu hình vận hành ghi đè được (max_accounts, max_concurrent...). */
export const appConfig = sqliteTable("app_config", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** Mã khôi phục mật khẩu: chỉ lưu hash + salt, dùng một lần, có hạn và giới hạn lần thử. */
export const recoveryCodes = sqliteTable("recovery_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  kind: text("kind", { enum: ["recovery", "admin_reset"] }).notNull(),
  codeHash: text("code_hash").notNull(),
  salt: text("salt").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("recovery_codes_account_kind_idx").on(t.accountId, t.kind)]);

/** Yêu cầu đặt lại mật khẩu gửi tới admin (phản hồi công khai luôn chung chung). */
export const passwordResetRequests = sqliteTable("password_reset_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id"),
  identifier: text("identifier").notNull(),
  status: text("status", { enum: ["pending", "fulfilled", "dismissed"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
  resolvedBy: integer("resolved_by"),
}, (t) => [index("password_reset_requests_status_idx").on(t.status, t.createdAt)]);

/** Nhật ký thao tác admin (và đặt lại mật khẩu tự phục vụ). Không chứa mật khẩu/mã. */
export const adminAuditLog = sqliteTable("admin_audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  adminAccountId: integer("admin_account_id"),
  adminUsername: text("admin_username").notNull(),
  action: text("action").notNull(),
  targetAccountId: integer("target_account_id"),
  targetUsername: text("target_username"),
  details: text("details"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [index("admin_audit_log_created_idx").on(t.createdAt)]);

/** Bàn nhậu xã hội 8 ghế: đồng bộ nhiều client qua polling server actions. */
export const socialTables = sqliteTable("social_tables", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  hostAccountId: integer("host_account_id").notNull(),
  status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
  cheersCount: integer("cheers_count").notNull().default(0),
  spinSeat: integer("spin_seat"),
  lastAction: text("last_action"),
  lastActionBy: text("last_action_by"),
  lastActionAt: integer("last_action_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [index("social_tables_status_idx").on(t.status, t.updatedAt)]);

export const socialTableSeats = sqliteTable("social_table_seats", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tableId: integer("table_id").notNull(),
  seatIndex: integer("seat_index").notNull(),
  accountId: integer("account_id").notNull(),
  displayName: text("display_name").notNull(),
  avatarStyle: text("avatar_style").notNull().default("classic"),
  shirtColor: text("shirt_color").notNull().default("#1e7fd9"),
  backName: text("back_name").notNull().default(""),
  shirtNumber: integer("shirt_number").notNull().default(0),
  drink: text("drink").notNull().default("tea"),
  alcoholCount: integer("alcohol_count").notNull().default(0),
  billK: integer("bill_k").notNull().default(0),
  joinedAt: integer("joined_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("social_table_seats_table_seat_idx").on(t.tableId, t.seatIndex),
  uniqueIndex("social_table_seats_table_account_idx").on(t.tableId, t.accountId),
  index("social_table_seats_account_idx").on(t.accountId),
]);

export const socialTableMessages = sqliteTable("social_table_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tableId: integer("table_id").notNull(),
  accountId: integer("account_id"),
  displayName: text("display_name").notNull(),
  kind: text("kind", { enum: ["chat", "quick", "action", "system"] }).notNull().default("chat"),
  text: text("text").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [index("social_table_messages_table_idx").on(t.tableId, t.id)]);

/** Playlist nhạc YouTube của chủ quán: chỉ lưu ID/metadata, phát bằng player chính thức. */
export const musicPlaylists = sqliteTable("music_playlists", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerAccountId: integer("owner_account_id").notNull(),
  /** 1 = playlist toàn game do admin quản lý chung; 0 = playlist cá nhân của chủ quán/chủ bàn. */
  isGlobal: integer("is_global").notNull().default(0),
  name: text("name").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [index("music_playlists_owner_idx").on(t.ownerAccountId, t.updatedAt)]);

export const musicPlaylistItems = sqliteTable("music_playlist_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  playlistId: integer("playlist_id").notNull(),
  position: integer("position").notNull(),
  kind: text("kind", { enum: ["video", "playlist"] }).notNull(),
  youtubeId: text("youtube_id").notNull(),
  title: text("title").notNull(),
  channelName: text("channel_name").notNull().default(""),
  thumbnailBlobKey: text("thumbnail_blob_key"),
  durationSeconds: integer("duration_seconds"),
  playbackStatus: text("playback_status", { enum: ["unknown", "playable", "error"] }).notNull().default("unknown"),
  errorMessage: text("error_message"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("music_playlist_items_playlist_position_idx").on(t.playlistId, t.position),
  index("music_playlist_items_youtube_idx").on(t.kind, t.youtubeId),
]);

/** Lựa chọn nhạc nền quán của từng tài khoản chủ quán. */
export const musicAccountSettings = sqliteTable("music_account_settings", {
  accountId: integer("account_id").primaryKey(),
  source: text("source", { enum: ["builtin", "youtube"] }).notNull().default("builtin"),
  activePlaylistId: integer("active_playlist_id"),
  currentItemId: integer("current_item_id"),
  shuffle: integer("shuffle").notNull().default(0),
  repeatMode: text("repeat_mode", { enum: ["off", "one", "all"] }).notNull().default("off"),
  volume: integer("volume").notNull().default(70),
  muted: integer("muted").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

/** Trạng thái phát chung của bàn 8 ghế; chỉ chủ bàn ghi được qua action. */
export const socialTableMusic = sqliteTable("social_table_music", {
  tableId: integer("table_id").primaryKey(),
  playlistId: integer("playlist_id"),
  currentItemId: integer("current_item_id"),
  playing: integer("playing").notNull().default(0),
  positionMs: integer("position_ms").notNull().default(0),
  startedAt: integer("started_at", { mode: "timestamp_ms" }),
  shuffle: integer("shuffle").notNull().default(0),
  repeatMode: text("repeat_mode", { enum: ["off", "one", "all"] }).notNull().default("off"),
  currentVideoId: text("current_video_id"),
  currentTitle: text("current_title"),
  currentChannel: text("current_channel"),
  currentThumbnailBlobKey: text("current_thumbnail_blob_key"),
  playlistIndex: integer("playlist_index"),
  durationSeconds: integer("duration_seconds"),
  version: integer("version").notNull().default(1),
  updatedByAccountId: integer("updated_by_account_id"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

/** Khách ở bàn yêu cầu bài; chủ bàn duyệt mới vào playlist. */
export const socialTableMusicRequests = sqliteTable("social_table_music_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tableId: integer("table_id").notNull(),
  accountId: integer("account_id").notNull(),
  displayName: text("display_name").notNull(),
  kind: text("kind", { enum: ["video", "playlist"] }).notNull(),
  youtubeId: text("youtube_id").notNull(),
  title: text("title").notNull(),
  channelName: text("channel_name").notNull().default(""),
  thumbnailBlobKey: text("thumbnail_blob_key"),
  status: text("status", { enum: ["pending", "accepted", "rejected"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
  resolvedByAccountId: integer("resolved_by_account_id"),
}, (t) => [
  index("social_table_music_requests_table_status_idx").on(t.tableId, t.status, t.createdAt),
  index("social_table_music_requests_account_idx").on(t.accountId, t.createdAt),
]);

/** Nhạc toàn game do Admin điều khiển (bản ghi duy nhất id=1); đè nhạc bàn/chủ quán khi bật. */
export const globalMusicState = sqliteTable("global_music_state", {
  id: integer("id").primaryKey(),
  source: text("source", { enum: ["off", "builtin", "youtube"] }).notNull().default("off"),
  playlistId: integer("playlist_id"),
  currentItemId: integer("current_item_id"),
  playing: integer("playing").notNull().default(0),
  positionMs: integer("position_ms").notNull().default(0),
  startedAt: integer("started_at", { mode: "timestamp_ms" }),
  shuffle: integer("shuffle").notNull().default(0),
  repeatMode: text("repeat_mode", { enum: ["off", "one", "all"] }).notNull().default("off"),
  announcement: text("announcement").notNull().default(""),
  currentVideoId: text("current_video_id"),
  currentTitle: text("current_title"),
  currentChannel: text("current_channel"),
  currentThumbnailBlobKey: text("current_thumbnail_blob_key"),
  playlistIndex: integer("playlist_index"),
  durationSeconds: integer("duration_seconds"),
  revision: integer("revision").notNull().default(1),
  updatedByAccountId: integer("updated_by_account_id"),
  updatedByUsername: text("updated_by_username"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

/**
 * Thông báo cho Admin khi có người đăng ký mới hoặc vào danh sách chờ.
 * Chỉ chứa username/email/thời gian/trạng thái — không mật khẩu, mã khôi
 * phục, ngày sinh hay token phiên. dedupe_key chống trùng khi gửi lại form.
 */
export const adminNotifications = sqliteTable("admin_notifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["registration", "waitlist"] }).notNull(),
  accountId: integer("account_id"),
  username: text("username").notNull(),
  email: text("email").notNull(),
  status: text("status", { enum: ["active", "queued", "waitlisted"] }).notNull(),
  /** Nguồn đăng ký nếu xác định được; hiện tại luôn 'unknown' (không theo dõi xâm phạm). */
  source: text("source").notNull().default("unknown"),
  dedupeKey: text("dedupe_key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("admin_notifications_dedupe_idx").on(t.dedupeKey),
  index("admin_notifications_created_idx").on(t.createdAt),
]);

/** Trạng thái đã đọc riêng cho từng Admin (mỗi Admin đọc độc lập). */
export const adminNotificationReads = sqliteTable("admin_notification_reads", {
  notificationId: integer("notification_id").notNull(),
  adminAccountId: integer("admin_account_id").notNull(),
  readAt: integer("read_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("admin_notification_reads_pk_idx").on(t.notificationId, t.adminAccountId),
  index("admin_notification_reads_admin_idx").on(t.adminAccountId),
]);

/**
 * Sổ giao dịch tiền TRONG GAME (nghìn đồng ảo, không phải tiền thật):
 * Admin nạp/trừ/hoàn tác, mua vé số mô phỏng, lĩnh thưởng vé số.
 * Không xóa lịch sử — sửa sai bằng giao dịch hoàn tác (reverses_id).
 * idempotency_key chống gửi trùng (double-submit).
 */
export const walletTransactions = sqliteTable("wallet_transactions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  /** Admin thực hiện (null = hệ thống/vé số). */
  adminAccountId: integer("admin_account_id"),
  adminUsername: text("admin_username"),
  wallet: text("wallet", { enum: ["guest", "owner"] }).notNull(),
  kind: text("kind", {
    enum: ["topup", "debit", "reversal", "lottery_buy", "lottery_prize"],
  }).notNull(),
  /** Số tiền có dấu, nghìn đồng trong game. */
  amountK: integer("amount_k").notNull(),
  balanceAfterK: integer("balance_after_k").notNull(),
  reason: text("reason").notNull().default(""),
  idempotencyKey: text("idempotency_key").notNull(),
  reversesId: integer("reverses_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("wallet_transactions_idempotency_idx").on(t.idempotencyKey),
  index("wallet_transactions_account_idx").on(t.accountId, t.id),
  index("wallet_transactions_created_idx").on(t.createdAt),
  index("wallet_transactions_kind_idx").on(t.kind, t.createdAt),
]);

/** Thông báo trong game cho người chơi (Admin nạp tiền, vé số trúng/hết hạn...). */
export const playerNotifications = sqliteTable("player_notifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  kind: text("kind", {
    enum: ["topup", "debit", "reversal", "lottery_win", "lottery_draw", "system"],
  }).notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  amountK: integer("amount_k"),
  wallet: text("wallet", { enum: ["guest", "owner"] }),
  readAt: integer("read_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [index("player_notifications_account_idx").on(t.accountId, t.id)]);

/**
 * Kỳ quay vé số MÔ PHỎNG trong game (không phải kết quả chính thức).
 * seed_hash là cam kết công khai trước giờ quay; seed chỉ lộ sau khi quay
 * để kiểm chứng lại được. Kỳ quay thử (is_test=1) tách hẳn, không chạm vé thật trong game.
 */
export const lotteryDraws = sqliteTable("lottery_draws", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  stationId: text("station_id").notNull(),
  region: text("region", { enum: ["bac", "trung", "nam"] }).notNull(),
  /** Ngày quay theo lịch Asia/Saigon, YYYY-MM-DD. */
  drawDate: text("draw_date").notNull(),
  status: text("status", { enum: ["scheduled", "drawn", "void"] }).notNull().default("scheduled"),
  isTest: integer("is_test").notNull().default(0),
  /** true nếu Admin quay mô phỏng sớm trong game thay vì chờ giờ đài. */
  simulatedEarly: integer("simulated_early").notNull().default(0),
  seedHash: text("seed_hash").notNull(),
  seed: text("seed"),
  resultsJson: text("results_json"),
  drawnAt: integer("drawn_at", { mode: "timestamp_ms" }),
  /** Phiên quay trực tiếp trong game do Admin điều khiển: none|open|live|paused|done|void. */
  liveStatus: text("live_status", { enum: ["none", "open", "live", "paused", "done", "void"] }).notNull().default("none"),
  revealStep: integer("reveal_step").notNull().default(0),
  revealTotal: integer("reveal_total").notNull().default(0),
  speed: text("speed", { enum: ["fast", "medium", "suspense", "manual"] }).notNull().default("fast"),
  hostUsername: text("host_username"),
  salesClosed: integer("sales_closed").notNull().default(0),
  scheduledAt: integer("scheduled_at", { mode: "timestamp_ms" }),
  openedAt: integer("opened_at", { mode: "timestamp_ms" }),
  startedAt: integer("started_at", { mode: "timestamp_ms" }),
  lastRevealAt: integer("last_reveal_at", { mode: "timestamp_ms" }),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  voidReason: text("void_reason"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("lottery_draws_station_date_test_idx").on(t.stationId, t.drawDate, t.isTest),
  index("lottery_draws_date_idx").on(t.drawDate, t.region),
]);

/** Vé số mô phỏng của người chơi, mua bằng ví khách (tiền trong game). */
export const lotteryTickets = sqliteTable("lottery_tickets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  stationId: text("station_id").notNull(),
  region: text("region", { enum: ["bac", "trung", "nam"] }).notNull(),
  drawDate: text("draw_date").notNull(),
  /** Số dự thưởng: 6 chữ số (Trung/Nam) hoặc 5 chữ số (Bắc). */
  number: text("number").notNull(),
  /** Ký hiệu vé miền Bắc (vd 1ĐB), rỗng với Trung/Nam. */
  symbol: text("symbol").notNull().default(""),
  series: text("series").notNull(),
  serial: text("serial").notNull(),
  /** Mẫu vé sưu tầm theo tỉnh/thành trong catalog 64 mẫu. */
  designId: text("design_id").notNull(),
  priceK: integer("price_k").notNull(),
  status: text("status", {
    enum: ["waiting", "won", "lost", "claimed", "expired", "voided"],
  }).notNull().default("waiting"),
  prizeTier: text("prize_tier"),
  prizeK: integer("prize_k").notNull().default(0),
  /** Tặng bạn nhậu NPC / mua chung chia thưởng. */
  giftToName: text("gift_to_name"),
  groupLabel: text("group_label"),
  sharePercent: integer("share_percent").notNull().default(100),
  claimedAt: integer("claimed_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("lottery_tickets_account_idx").on(t.accountId, t.id),
  index("lottery_tickets_draw_idx").on(t.stationId, t.drawDate, t.status),
  uniqueIndex("lottery_tickets_serial_idx").on(t.serial),
]);

/** Giới hạn tự đặt của người chơi: trần vé/ngày thấp hơn trần hệ thống, tạm dừng mua vé. */
export const lotteryPlayerSettings = sqliteTable("lottery_player_settings", {
  accountId: integer("account_id").primaryKey(),
  selfDailyCap: integer("self_daily_cap"),
  pausedUntil: integer("paused_until", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
