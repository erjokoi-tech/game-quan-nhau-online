import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, count, desc, eq, gt, inArray } from "drizzle-orm";
import * as schema from "./schema";
import {
  LOTTERY_STATIONS, addDays, designById, drawAtIso, evaluateTicket,
  nextDraw, resultsFromSeed, saigonParts, stationById, stationsOn,
  type DrawResults, type LotteryRegion, type LotteryStation,
} from "./lotteryData";
import {
  INGREDIENTS, QUALITY_META, basketCapacity, bulkDiscountPct,
  defaultOwnerMarketState, ingredientById, marketOffer, stallById,
  stallsForIngredient, transportMeta,
  type MarketLot, type MarketQuality, type MarketTransport, type OwnerMarketState,
} from "./marketCatalog";
import {
  DEFAULT_SCENE_STYLE_ID, PERMITS, activeUpgradeLevel, materialById, materialsForTrack,
  normalizeOwnerOps, repairCostK, sceneFirstPurchaseK, sceneStyleById,
  upgradeBuildDays, upgradeCostK, upgradeReqLevel, upgradeTrackById,
} from "./ownerOpsCatalog";

/**
 * Nền tảng vận hành cộng đồng (test local trước, hosting sau):
 * - Giới hạn cấu hình được: mặc định 10.000 tài khoản đăng ký và
 *   10.000 phiên online đồng thời (heartbeat 90 giây). Ghi đè bằng
 *   bảng app_config: max_accounts / max_concurrent. Khi lên hosting,
 *   các giá trị này đọc từ biến môi trường MAX_ACCOUNTS / MAX_CONCURRENT.
 * - Gameplay chạy phía client; server chỉ lo auth, phiên, save, ảnh VIP.
 * - Save có phiên bản + kiểm tra chống nhảy level/tiền phía server.
 * - Rate limit auth theo cửa sổ 10 phút.
 */
const DEFAULT_MAX_ACCOUNTS = 10_000;
const DEFAULT_MAX_CONCURRENT = 10_000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // nhớ đăng nhập
const SHORT_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // không nhớ: phiên ngắn
const ACTIVE_WINDOW_MS = 90 * 1000;
const AUTH_WINDOW_MS = 10 * 60 * 1000;
const AUTH_MAX_ATTEMPTS = 20;

const authResponse = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  token: z.string().nullable(),
  username: z.string().nullable(),
  queued: z.boolean(),
  waitlisted: z.boolean(),
  /** Chỉ trả một lần khi đăng ký mới; server chỉ lưu hash. */
  recoveryCode: z.string().nullable(),
  role: z.enum(["user", "admin"]).nullable(),
  vip: z.boolean(),
  vipTier: z.enum(["free", "dong", "bac", "vang", "kimcuong"]),
  vipUntil: z.string().nullable(),
  vipTrayCapacity: z.number(),
  /** Phiên này có được nhớ trên thiết bị (30 ngày) hay phiên ngắn 12 giờ. */
  remember: z.boolean(),
  sessionExpiresAt: z.string().nullable(),
});

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password: string, salt: string): Promise<string> {
  let h = `${salt}:${password}`;
  for (let i = 0; i < 2000; i++) h = await sha256(h);
  return h;
}

function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/* ---------- CAPTCHA nội bộ (SVG + chữ ký HMAC-SHA256, không cần API key ngoài) ---------- */
const CAPTCHA_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const CAPTCHA_SECRET = (process.env.SESSION_SECRET ?? "").trim() || randomHex(32);
const usedCaptchaNonces = new Map<string, number>();

function pruneCaptchaNonces(now: number) {
  if (usedCaptchaNonces.size < 200) return;
  for (const [nonce, exp] of usedCaptchaNonces.entries()) {
    if (exp < now) usedCaptchaNonces.delete(nonce);
  }
}

function randomInt(max: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return (arr[0] ?? 0) % max;
}

async function createCaptchaChallenge(): Promise<{ token: string; imageDataUrl: string; expiresAt: string }> {
  const now = Date.now();
  pruneCaptchaNonces(now);
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += CAPTCHA_ALPHABET[randomInt(CAPTCHA_ALPHABET.length)] ?? "A";
  }
  const nonce = randomHex(12);
  const expiresAt = now + CAPTCHA_TTL_MS;
  const sig = await sha256(`${CAPTCHA_SECRET}:${nonce}:${expiresAt}:${code}`);

  const colors = ["#fbbf24", "#fde68a", "#7dd3fc", "#86efac", "#fdba74"];
  const lines = Array.from({ length: 5 }, (_, i) => {
    const x1 = randomInt(40);
    const y1 = 8 + randomInt(42);
    const x2 = 150 + randomInt(40);
    const y2 = 8 + randomInt(42);
    const stroke = i % 2 === 0 ? "rgba(251,191,36,0.28)" : "rgba(125,211,252,0.24)";
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${1 + randomInt(2)}" />`;
  }).join("");
  const dots = Array.from({ length: 16 }, () => {
    const cx = 6 + randomInt(178);
    const cy = 6 + randomInt(46);
    const r = 1 + randomInt(2);
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="rgba(253,230,138,0.26)" />`;
  }).join("");
  const chars = [...code].map((ch, idx) => {
    const x = 22 + idx * 34 + (randomInt(7) - 3);
    const y = 37 + (randomInt(9) - 4);
    const rot = randomInt(32) - 16;
    const fill = colors[idx % colors.length] ?? "#fde68a";
    return `<text x="${x}" y="${y}" fill="${fill}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="27" font-weight="900" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
  }).join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="190" height="58" viewBox="0 0 190 58" role="img" aria-label="CAPTCHA"><rect width="190" height="58" rx="10" fill="#140f0a" stroke="#57412b" stroke-width="1.5"/>${lines}${dots}${chars}</svg>`;
  return {
    token: `${nonce}.${expiresAt}.${sig}`,
    imageDataUrl: `data:image/svg+xml;base64,${btoa(svg)}`,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

async function verifyCaptchaChallenge(token: string, answer: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return "Mã CAPTCHA không hợp lệ. Bấm Đổi mã rồi thử lại nhé.";
  const [nonce, expStr, sig] = parts;
  const expiresAt = Number(expStr);
  if (!nonce || !sig || !Number.isFinite(expiresAt)) {
    return "Mã CAPTCHA không hợp lệ. Bấm Đổi mã rồi thử lại nhé.";
  }
  const now = Date.now();
  pruneCaptchaNonces(now);
  if (now > expiresAt) return "Mã CAPTCHA đã hết hạn. Bấm Đổi mã để lấy mã mới nhé.";
  if (usedCaptchaNonces.has(nonce)) return "Mã CAPTCHA này đã dùng rồi. Bấm Đổi mã nhé.";
  const normalized = answer.trim().toUpperCase().replace(/\s+/g, "");
  if (!normalized) return "Nhập mã CAPTCHA trong ảnh để xác nhận bạn không phải bot.";
  const expected = await sha256(`${CAPTCHA_SECRET}:${nonce}:${expiresAt}:${normalized}`);
  if (expected !== sig) return "Mã CAPTCHA chưa đúng. Bạn kiểm tra lại ký tự trong ảnh nhé.";
  usedCaptchaNonces.set(nonce, expiresAt);
  return null;
}

function sanitizeGoogleUsername(email: string): string {
  const local = (email.split("@")[0] ?? "khach").toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^_+|_+$/g, "");
  const base = local.length >= 3 ? local.slice(0, 22) : `${local || "khach"}_vn`;
  return base.slice(0, 24);
}

function isBootstrapAdmin(username: string): boolean {
  const envAdmin = (process.env.ADMIN_USERNAME ?? "").trim().toLowerCase();
  return !!envAdmin && username.trim().toLowerCase() === envAdmin;
}

/** Exact age on today's date in Asia/Saigon. Returns -1 for invalid/future dates. */
function exactAge(dob: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return -1;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const birth = new Date(Date.UTC(y, mo - 1, d));
  if (birth.getUTCFullYear() !== y || birth.getUTCMonth() !== mo - 1 || birth.getUTCDate() !== d) return -1;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Saigon", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
  const ty = get("year"), tm = get("month"), td = get("day");
  let age = ty - y;
  if (tm < mo || (tm === mo && td < d)) age -= 1;
  return age;
}

async function configInt(ctx: Ctx, key: string, fallback: number): Promise<number> {
  const [row] = await ctx.db<typeof schema>().select().from(schema.appConfig)
    .where(eq(schema.appConfig.key, key)).limit(1);
  const value = row ? Number.parseInt(row.value, 10) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

async function configText(ctx: Ctx, key: string, fallback = ""): Promise<string> {
  const [row] = await ctx.db<typeof schema>().select().from(schema.appConfig)
    .where(eq(schema.appConfig.key, key)).limit(1);
  return row?.value ?? fallback;
}

async function setConfig(ctx: Ctx, key: string, value: string): Promise<void> {
  const db = ctx.db<typeof schema>();
  const [row] = await db.select().from(schema.appConfig)
    .where(eq(schema.appConfig.key, key)).limit(1);
  if (row) await db.update(schema.appConfig).set({ value }).where(eq(schema.appConfig.key, key));
  else await db.insert(schema.appConfig).values({ key, value });
}

interface SystemSettings {
  registrationOpen: boolean;
  maintenanceMode: boolean;
  announcement: string;
  maxAccounts: number;
  maxConcurrent: number;
}

async function systemSettings(ctx: Ctx): Promise<SystemSettings> {
  return {
    registrationOpen: (await configText(ctx, "registration_open", "1")) !== "0",
    maintenanceMode: (await configText(ctx, "maintenance_mode", "0")) === "1",
    announcement: await configText(ctx, "announcement", ""),
    maxAccounts: await configInt(ctx, "max_accounts", DEFAULT_MAX_ACCOUNTS),
    maxConcurrent: await configInt(ctx, "max_concurrent", DEFAULT_MAX_CONCURRENT),
  };
}

/* ---------- Chợ nguyên liệu: Admin cấu hình hệ số giá/sự kiện ---------- */
interface MarketAdminSettings {
  priceMultiplier: number;
  event: string;
}
async function marketAdminSettings(ctx: Ctx): Promise<MarketAdminSettings> {
  const raw = await configText(ctx, "market_settings", "");
  if (!raw) return { priceMultiplier: 1, event: "" };
  try {
    const parsed = JSON.parse(raw) as Partial<MarketAdminSettings>;
    return {
      priceMultiplier: typeof parsed.priceMultiplier === "number"
        && Number.isFinite(parsed.priceMultiplier)
        ? Math.max(0.3, Math.min(3, parsed.priceMultiplier)) : 1,
      event: typeof parsed.event === "string" ? parsed.event.slice(0, 160) : "",
    };
  } catch {
    return { priceMultiplier: 1, event: "" };
  }
}

type AccountRow = typeof schema.accounts.$inferSelect;

/** VIP do server quyết định: chỉ admin cấp còn hạn, hoặc quyền đã ghi nhận từ trước (vipEarned). Không suy ra từ save phía client. */
type VipTierId = "free" | "dong" | "bac" | "vang" | "kimcuong";
const VIP_TRAY_CHOICES: Record<VipTierId, number[]> = {
  free: [3], dong: [4, 5], bac: [5, 6], vang: [6, 8], kimcuong: [8, 10],
};
/** Hạng VIP hiệu lực: hết hạn/thu hồi -> free; VIP cũ chưa có hạng map sang Bạc (giữ ảnh cảnh). */
function effectiveVipTier(account: AccountRow): VipTierId {
  const grantedActive = account.vipGranted === 1
    && (!account.vipUntil || account.vipUntil.getTime() > Date.now());
  if (!grantedActive && account.vipEarned !== 1) return "free";
  if (account.vipTier && account.vipTier !== "free") return account.vipTier;
  return "bac";
}
function effectiveVip(account: AccountRow): boolean {
  return effectiveVipTier(account) !== "free";
}
/** Sức chứa khay hợp lệ theo hạng; giá trị lưu ngoài hạng bị kẹp về mức cho phép. */
function effectiveTrayCapacity(account: AccountRow): number {
  const choices = VIP_TRAY_CHOICES[effectiveVipTier(account)];
  if (choices.includes(account.vipTrayCapacity)) return account.vipTrayCapacity;
  const lower = choices.filter((c) => c <= account.vipTrayCapacity);
  return lower.length ? Math.max(...lower) : Math.min(...choices);
}
function vipFields(account: AccountRow) {
  return {
    vip: effectiveVip(account),
    vipTier: effectiveVipTier(account),
    vipUntil: account.vipUntil ? account.vipUntil.toISOString() : null,
    vipTrayCapacity: effectiveTrayCapacity(account),
  };
}

async function audit(
  ctx: Ctx,
  actor: { id: number | null; username: string },
  action: string,
  target: { id: number; username: string } | null,
  details?: string,
): Promise<void> {
  await ctx.db<typeof schema>().insert(schema.adminAuditLog).values({
    adminAccountId: actor.id,
    adminUsername: actor.username,
    action,
    targetAccountId: target?.id ?? null,
    targetUsername: target?.username ?? null,
    details: details ?? null,
  });
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function generateCode(groups = 4, groupLen = 4): string {
  const bytes = crypto.getRandomValues(new Uint8Array(groups * groupLen));
  const chars = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length] ?? "A");
  const parts: string[] = [];
  for (let i = 0; i < groups; i++) parts.push(chars.slice(i * groupLen, (i + 1) * groupLen).join(""));
  return parts.join("-");
}
const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Phát mã khôi phục mới (thay mã cũ cùng loại). Trả mã gốc đúng một lần; DB chỉ giữ hash. */
async function issueRecoveryCode(
  ctx: Ctx, accountId: number, kind: "recovery" | "admin_reset", ttlMs: number,
): Promise<{ code: string; expiresAt: Date }> {
  const code = generateCode();
  const salt = randomHex(16);
  const expiresAt = new Date(Date.now() + ttlMs);
  const db = ctx.db<typeof schema>();
  const values = {
    accountId, kind, salt, expiresAt, attempts: 0, usedAt: null,
    codeHash: await hashPassword(normalizeCode(code), salt),
    createdAt: new Date(),
  };
  const [existing] = await db.select().from(schema.recoveryCodes)
    .where(and(eq(schema.recoveryCodes.accountId, accountId), eq(schema.recoveryCodes.kind, kind)))
    .limit(1);
  if (existing) {
    await db.update(schema.recoveryCodes).set(values).where(eq(schema.recoveryCodes.id, existing.id));
  } else {
    await db.insert(schema.recoveryCodes).values(values);
  }
  return { code, expiresAt };
}

/** Level từ XP — cùng công thức client (gameData.XP_LEVELS) để admin xem phân bổ level. */
function levelFromXpServer(xp: number): number {
  const early = [0, 100, 220, 380, 580, 820, 1120, 1480, 1920, 2450];
  const levels = [...early];
  for (let lv = 11; lv <= 99; lv++) {
    const d = lv - 10;
    levels.push((levels[lv - 2] ?? 0) + Math.round(420 + d * 38 + d * d * 2.2));
  }
  let lv = 1;
  levels.forEach((need, i) => { if (xp >= need) lv = i + 1; });
  return Math.min(99, lv);
}

async function activeSessionCount(ctx: Ctx): Promise<number> {
  const since = new Date(Date.now() - ACTIVE_WINDOW_MS);
  const rows = await ctx.db<typeof schema>()
    .select({ accountId: schema.sessions.accountId })
    .from(schema.sessions)
    .where(gt(schema.sessions.lastSeenAt, since));
  return new Set(rows.map((r) => r.accountId)).size;
}

async function accountIsActive(ctx: Ctx, accountId: number): Promise<boolean> {
  const since = new Date(Date.now() - ACTIVE_WINDOW_MS);
  const [row] = await ctx.db<typeof schema>().select().from(schema.sessions)
    .where(and(eq(schema.sessions.accountId, accountId), gt(schema.sessions.lastSeenAt, since)))
    .limit(1);
  return !!row;
}

/** Rate limit cửa sổ cố định dùng chung cho auth và nhạc YouTube. */
async function rateLimitAllowed(
  ctx: Ctx, key: string, maxAttempts: number, windowMs: number,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  const [row] = await db.select().from(schema.authAttempts)
    .where(eq(schema.authAttempts.key, key)).limit(1);
  if (!row || now - row.windowStart.getTime() > windowMs) {
    if (row) {
      await db.update(schema.authAttempts)
        .set({ count: 1, windowStart: new Date(now) })
        .where(eq(schema.authAttempts.key, key));
    } else {
      await db.insert(schema.authAttempts).values({ key, count: 1, windowStart: new Date(now) });
    }
    return true;
  }
  if (row.count >= maxAttempts) return false;
  await db.update(schema.authAttempts)
    .set({ count: row.count + 1 })
    .where(eq(schema.authAttempts.key, key));
  return true;
}

/** Kiểm tra + ghi nhận một lần thử auth; trả false khi vượt rate limit. */
async function authAttemptAllowed(ctx: Ctx, key: string): Promise<boolean> {
  return rateLimitAllowed(ctx, key, AUTH_MAX_ATTEMPTS, AUTH_WINDOW_MS);
}

async function createSession(
  ctx: Ctx, accountId: number, remember = true, expiresAt?: Date,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomHex(32);
  const now = new Date();
  const expiry = expiresAt ?? new Date(now.getTime() + (remember ? SESSION_TTL_MS : SHORT_SESSION_TTL_MS));
  await ctx.db<typeof schema>().insert(schema.sessions).values({
    tokenHash: await sha256(token),
    accountId,
    expiresAt: expiry,
    lastSeenAt: now,
    remember: remember ? 1 : 0,
  });
  return { token, expiresAt: expiry };
}

async function accountForToken(ctx: Ctx, token: string) {
  const db = ctx.db<typeof schema>();
  const tokenHash = await sha256(token);
  const [session] = await db.select().from(schema.sessions)
    .where(eq(schema.sessions.tokenHash, tokenHash)).limit(1);
  if (!session) return null;
  if (session.expiresAt && session.expiresAt.getTime() < Date.now()) {
    await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, tokenHash));
    return null;
  }
  const [account] = await db.select().from(schema.accounts)
    .where(eq(schema.accounts.id, session.accountId)).limit(1);
  if (!account || account.locked === 1) return null;
  return account;
}

/** Mọi action admin đều qua đây: token hợp lệ + role admin phía server. */
async function requireAdmin(ctx: Ctx, token: string): Promise<AccountRow | null> {
  const account = await accountForToken(ctx, token);
  return account && account.role === "admin" ? account : null;
}

/* ---------- Thông báo đăng ký mới cho Admin ---------- */

interface AdminNotificationSettings {
  toast: boolean;
  sound: boolean;
  browser: boolean;
  waitlistAlerts: boolean;
}

const DEFAULT_NOTIFICATION_SETTINGS: AdminNotificationSettings = {
  toast: true, sound: false, browser: false, waitlistAlerts: true,
};

async function notificationSettings(ctx: Ctx, adminId: number): Promise<AdminNotificationSettings> {
  const raw = await configText(ctx, `admin_notif_settings:${adminId}`, "");
  if (!raw) return { ...DEFAULT_NOTIFICATION_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<AdminNotificationSettings>;
    return {
      toast: parsed.toast !== false,
      sound: parsed.sound === true,
      browser: parsed.browser === true,
      waitlistAlerts: parsed.waitlistAlerts !== false,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_SETTINGS };
  }
}

/**
 * Tạo thông báo bền vững cho mọi Admin khi đăng ký thành công / vào danh
 * sách chờ. dedupe_key duy nhất nên gửi lại form không tạo trùng. Chỉ lưu
 * username/email/trạng thái — không mật khẩu, mã khôi phục, ngày sinh, token.
 */
async function notifyAdminsOfRegistration(
  ctx: Ctx,
  entry: {
    kind: "registration" | "waitlist";
    accountId: number | null;
    username: string;
    email: string;
    status: "active" | "queued" | "waitlisted";
    dedupeKey: string;
  },
): Promise<void> {
  try {
    await ctx.db<typeof schema>().insert(schema.adminNotifications).values({
      kind: entry.kind,
      accountId: entry.accountId,
      username: entry.username,
      email: entry.email,
      status: entry.status,
      source: "unknown",
      dedupeKey: entry.dedupeKey,
    }).onConflictDoNothing();
  } catch {
    // Thông báo lỗi không được chặn đăng ký của người chơi.
  }
}

async function waitlistEntries(ctx: Ctx) {
  const rows = await ctx.db<typeof schema>().select().from(schema.waitlist)
    .orderBy(asc(schema.waitlist.id)).limit(200);
  return rows.map((row, i) => ({
    id: row.id,
    username: row.username,
    email: row.email,
    position: i + 1,
    status: "waitlisted",
    createdAt: row.createdAt.toISOString(),
  }));
}

/** Admission control: chặn phiên mới khi đủ số người online đồng thời. */
async function admissionError(ctx: Ctx, accountId: number): Promise<string | null> {
  const maxConcurrent = await configInt(ctx, "max_concurrent", DEFAULT_MAX_CONCURRENT);
  if (await accountIsActive(ctx, accountId)) return null;
  const active = await activeSessionCount(ctx);
  if (active >= maxConcurrent) {
    return `Quán đang đông: đã đủ ${maxConcurrent.toLocaleString("vi-VN")} người online cùng lúc. Bạn đang ở hàng chờ, thử lại sau ít phút nhé.`;
  }
  return null;
}

interface SaveShape {
  xp?: unknown; money?: unknown; day?: unknown;
  character?: { name?: unknown; gender?: unknown };
  owned?: unknown; equipped?: unknown; questsDone?: unknown;
  reputation?: unknown; civil?: unknown; ingredients?: unknown; energy?: unknown;
  mode?: unknown;
  customer?: {
    wallet?: unknown; loyalty?: unknown; bag?: unknown; friendship?: unknown;
    walletHistory?: unknown; birthdayDay?: unknown;
    work?: {
      energy?: unknown; skills?: unknown; jobsDone?: unknown; earnings?: unknown;
      debt?: { amount?: unknown; dueDay?: unknown } | null; history?: unknown;
    };
  };
  ownerKaraoke?: { speakerLevel?: unknown; rentalPrice?: unknown; volumeLimit?: unknown; curfewHour?: unknown };
  ownerSettings?: { uniformTheme?: unknown; vipFeeMul?: unknown; vipMinSpend?: unknown };
  guestRequests?: unknown;
  ownerOps?: unknown;
  market?: {
    planDay?: unknown; menuPlan?: unknown; lastMenuPlan?: unknown;
    inventory?: unknown; boughtToday?: unknown; spendTodayK?: unknown;
    supplierRep?: unknown; bargainDiscount?: unknown; prepDone?: unknown;
  };
}

/** Tách envelope save {v, savedAt, state} hoặc save cũ dạng state thuần. */
function unwrapSave(stateJson: string): SaveShape | null {
  try {
    const parsed = JSON.parse(stateJson) as Record<string, unknown>;
    const state = (parsed && typeof parsed === "object" && "state" in parsed
      ? parsed.state : parsed) as SaveShape;
    return state && typeof state === "object" ? state : null;
  } catch {
    return null;
  }
}

function validateSaveShape(state: SaveShape): string | null {
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!num(state.xp) || (state.xp as number) < 0 || (state.xp as number) > 2_000_000) return "XP không hợp lệ.";
  if (!num(state.money) || (state.money as number) < -1_000_000 || (state.money as number) > 1_000_000_000) return "Tiền không hợp lệ.";
  if (!num(state.day) || (state.day as number) < 1 || (state.day as number) > 100_000) return "Ngày chơi không hợp lệ.";
  if (!state.character || typeof state.character.name !== "string" || state.character.name.length > 40) return "Nhân vật không hợp lệ.";
  if (state.character.gender !== "nam" && state.character.gender !== "nu") return "Nhân vật không hợp lệ.";
  if (state.reputation !== undefined && (!num(state.reputation) || (state.reputation as number) < 0 || (state.reputation as number) > 100)) return "Uy tín không hợp lệ.";
  if (state.civil !== undefined && (!num(state.civil) || (state.civil as number) < 0 || (state.civil as number) > 1_000_000)) return "Điểm văn minh không hợp lệ.";
  if (state.energy !== undefined && (!num(state.energy) || (state.energy as number) < 0 || (state.energy as number) > 1000)) return "Năng lượng không hợp lệ.";
  if (state.ingredients !== undefined && (!num(state.ingredients) || (state.ingredients as number) < 0 || (state.ingredients as number) > 1_000_000)) return "Nguyên liệu không hợp lệ.";
  for (const key of ["owned", "equipped", "questsDone"] as const) {
    const arr = state[key];
    if (!Array.isArray(arr) || arr.length > 500 || arr.some((x) => typeof x !== "string")) {
      return "Dữ liệu vật phẩm/nhiệm vụ không hợp lệ.";
    }
  }
  // Tách vai: mode hợp lệ, ví/túi đồ khách riêng, cài đặt chủ quán riêng.
  if (state.mode !== undefined && state.mode !== "owner" && state.mode !== "customer" && state.mode !== "social") {
    return "Vai chơi không hợp lệ.";
  }
  const cust = state.customer;
  if (cust !== undefined) {
    if (!cust || typeof cust !== "object") return "Dữ liệu vai khách không hợp lệ.";
    if (cust.wallet !== undefined && (!num(cust.wallet) || (cust.wallet as number) < -100_000 || (cust.wallet as number) > 100_000_000)) {
      return "Ví khách không hợp lệ.";
    }
    if (cust.loyalty !== undefined && (!num(cust.loyalty) || (cust.loyalty as number) < 0 || (cust.loyalty as number) > 1_000_000)) {
      return "Điểm khách quen không hợp lệ.";
    }
    if (cust.bag !== undefined) {
      if (!cust.bag || typeof cust.bag !== "object" || Array.isArray(cust.bag)) return "Túi đồ khách không hợp lệ.";
      const entries = Object.entries(cust.bag as Record<string, unknown>);
      if (entries.length > 80 || entries.some(([k, v]) => k.length > 40 || !num(v) || (v as number) < 0 || (v as number) > 999)) {
        return "Túi đồ khách không hợp lệ.";
      }
      // túi đồ khách không chứa vật phẩm chủ quán (id chủ quán không có tiền tố g-)
      if (entries.some(([k]) => !k.startsWith("g-"))) return "Túi đồ khách chứa vật phẩm không thuộc vai khách.";
    }
    if (cust.friendship !== undefined) {
      if (!cust.friendship || typeof cust.friendship !== "object" || Array.isArray(cust.friendship)) return "Dữ liệu thân thiết không hợp lệ.";
      const entries = Object.entries(cust.friendship as Record<string, unknown>);
      if (entries.length > 60 || entries.some(([, v]) => !num(v) || (v as number) < 0 || (v as number) > 100)) {
        return "Dữ liệu thân thiết không hợp lệ.";
      }
    }
    if (cust.walletHistory !== undefined
      && (!Array.isArray(cust.walletHistory) || cust.walletHistory.length > 60
        || cust.walletHistory.some((x) => typeof x !== "string" || x.length > 200))) {
      return "Lịch sử ví khách không hợp lệ.";
    }
    // Việc làm/nợ của vai khách: năng lượng, kỹ năng, nợ ghi sổ có hạn rõ ràng.
    const work = cust.work;
    if (work !== undefined) {
      if (!work || typeof work !== "object") return "Dữ liệu việc làm của khách không hợp lệ.";
      if (work.energy !== undefined && (!num(work.energy) || (work.energy as number) < 0 || (work.energy as number) > 100)) {
        return "Năng lượng khách không hợp lệ.";
      }
      if (work.skills !== undefined) {
        if (!work.skills || typeof work.skills !== "object" || Array.isArray(work.skills)) return "Kỹ năng khách không hợp lệ.";
        const entries = Object.entries(work.skills as Record<string, unknown>);
        if (entries.length > 12 || entries.some(([, v]) => !num(v) || (v as number) < 0 || (v as number) > 100_000)) {
          return "Kỹ năng khách không hợp lệ.";
        }
      }
      if (work.jobsDone !== undefined && (!num(work.jobsDone) || (work.jobsDone as number) < 0 || (work.jobsDone as number) > 100_000)) {
        return "Số việc đã làm không hợp lệ.";
      }
      if (work.earnings !== undefined && (!num(work.earnings) || (work.earnings as number) < 0 || (work.earnings as number) > 100_000_000)) {
        return "Thu nhập khách không hợp lệ.";
      }
      if (work.debt !== undefined && work.debt !== null) {
        const debt = work.debt;
        if (typeof debt !== "object" || !num(debt.amount) || (debt.amount as number) < 0 || (debt.amount as number) > 10_000
          || !num(debt.dueDay) || (debt.dueDay as number) < 1 || (debt.dueDay as number) > 100_000) {
          return "Sổ nợ khách không hợp lệ.";
        }
      }
      if (work.history !== undefined
        && (!Array.isArray(work.history) || work.history.length > 60
          || work.history.some((x) => typeof x !== "string" || x.length > 200))) {
        return "Lịch sử việc làm không hợp lệ.";
      }
    }
  }
  const ok2 = state.ownerKaraoke;
  if (ok2 !== undefined) {
    if (!ok2 || typeof ok2 !== "object") return "Cài đặt loa karaoke không hợp lệ.";
    if (ok2.speakerLevel !== undefined && (!num(ok2.speakerLevel) || (ok2.speakerLevel as number) < 0 || (ok2.speakerLevel as number) > 3)) return "Cấp loa không hợp lệ.";
    if (ok2.volumeLimit !== undefined && (!num(ok2.volumeLimit) || (ok2.volumeLimit as number) < 0 || (ok2.volumeLimit as number) > 100)) return "Giới hạn âm lượng không hợp lệ.";
    if (ok2.curfewHour !== undefined && (!num(ok2.curfewHour) || (ok2.curfewHour as number) < 0 || (ok2.curfewHour as number) > 24)) return "Giờ ngừng karaoke không hợp lệ.";
  }
  const os = state.ownerSettings;
  if (os !== undefined) {
    if (!os || typeof os !== "object") return "Cài đặt chủ quán không hợp lệ.";
    if (os.uniformTheme !== undefined
      && !["classic", "aodai", "dress", "vest", "vip"].includes(os.uniformTheme as string)) {
      return "Đồng phục nhân viên không hợp lệ.";
    }
    if (os.vipFeeMul !== undefined && (!num(os.vipFeeMul) || (os.vipFeeMul as number) < 0.3 || (os.vipFeeMul as number) > 3)) return "Giá phòng VIP không hợp lệ.";
  }
  if (state.guestRequests !== undefined
    && (!Array.isArray(state.guestRequests) || state.guestRequests.length > 40)) {
    return "Yêu cầu của khách không hợp lệ.";
  }
  // Chợ nguyên liệu chủ quán: kế hoạch menu, kho lô, quan hệ sạp trong giới hạn.
  const mk = state.market;
  if (mk !== undefined) {
    if (!mk || typeof mk !== "object") return "Dữ liệu chợ nguyên liệu không hợp lệ.";
    const planOk = (plan: unknown) => plan === undefined || (
      !!plan && typeof plan === "object" && !Array.isArray(plan)
      && Object.entries(plan as Record<string, unknown>).length <= 40
      && Object.entries(plan as Record<string, unknown>).every(
        ([k, v]) => k.length <= 40 && num(v) && (v as number) >= 0 && (v as number) <= 500));
    if (!planOk(mk.menuPlan) || !planOk(mk.lastMenuPlan)) return "Kế hoạch menu trong ngày không hợp lệ.";
    if (mk.inventory !== undefined) {
      if (!Array.isArray(mk.inventory) || mk.inventory.length > 240) return "Kho nguyên liệu không hợp lệ.";
      const ingredientIds = new Set(INGREDIENTS.map((i) => i.id));
      for (const lot of mk.inventory as Array<Record<string, unknown>>) {
        if (!lot || typeof lot !== "object"
          || typeof lot.ingredientId !== "string" || !ingredientIds.has(lot.ingredientId)
          || !num(lot.qty) || (lot.qty as number) < 0 || (lot.qty as number) > 100_000
          || !num(lot.unitCostK) || (lot.unitCostK as number) < 0 || (lot.unitCostK as number) > 100_000
          || !num(lot.expiresDay) || (lot.expiresDay as number) < 1 || (lot.expiresDay as number) > 100_000) {
          return "Kho nguyên liệu không hợp lệ.";
        }
      }
    }
    const recordOk = (rec: unknown, max: number) => rec === undefined || (
      !!rec && typeof rec === "object" && !Array.isArray(rec)
      && Object.entries(rec as Record<string, unknown>).length <= 80
      && Object.entries(rec as Record<string, unknown>).every(
        ([k, v]) => k.length <= 80 && num(v) && (v as number) >= 0 && (v as number) <= max));
    if (!recordOk(mk.boughtToday, 100_000) || !recordOk(mk.supplierRep, 100)
      || !recordOk(mk.bargainDiscount, 30)) {
      return "Dữ liệu chợ nguyên liệu không hợp lệ.";
    }
    if (mk.spendTodayK !== undefined
      && (!num(mk.spendTodayK) || (mk.spendTodayK as number) < 0 || (mk.spendTodayK as number) > 100_000_000)) {
      return "Chi tiêu đi chợ không hợp lệ.";
    }
    if (mk.prepDone !== undefined
      && (!Array.isArray(mk.prepDone) || mk.prepDone.length > 12
        || mk.prepDone.some((x) => typeof x !== "string" || x.length > 40))) {
      return "Dữ liệu sơ chế không hợp lệ.";
    }
  }
  return null;
}


/* ---------- Bàn nhậu xã hội 8 ghế (đồng bộ qua polling) ---------- */
const SOCIAL_MENU: Record<string, { name: string; price: number; alcohol: boolean; drink: boolean }> = {
  peanut: { name: "Đậu phộng rang", price: 25, alcohol: false, drink: false },
  tea: { name: "Trà đá", price: 10, alcohol: false, drink: true },
  water: { name: "Nước lọc", price: 5, alcohol: false, drink: true },
  soda: { name: "Nước ngọt", price: 18, alcohol: false, drink: true },
  beer: { name: "Bia hơi", price: 35, alcohol: true, drink: true },
  spirits: { name: "Rượu gạo nhà nấu", price: 45, alcohol: true, drink: true },
  squid: { name: "Khô mực nướng", price: 85, alcohol: false, drink: false },
  tofu: { name: "Đậu hũ chiên sả", price: 55, alcohol: false, drink: false },
  snail: { name: "Ốc xào me", price: 95, alcohol: false, drink: false },
  chicken: { name: "Cánh gà nướng", price: 110, alcohol: false, drink: false },
  hotpot: { name: "Lẩu Thái mini", price: 220, alcohol: false, drink: false },
};
const QUICK_PHRASES = [
  "DÔ! Cụng ly nào!",
  "Cho mình thêm đá nhé",
  "Món này ngon quá!",
  "Uống chậm thôi, ăn kèm món nè",
  "Ai gọi thêm mồi không?",
  "Nhớ uống nước lọc nữa nhé",
  "Đã uống là gọi xe về nha",
  "Chúc cả bàn vui vẻ!",
];
const DRINK_LABELS: Record<string, string> = {
  beer: "Bia hơi", spirits: "Rượu gạo", soft: "Nước ngọt", tea: "Trà đá", water: "Nước lọc",
};

const seatSchema = z.object({
  seatIndex: z.number(),
  accountId: z.number(),
  displayName: z.string(),
  avatarStyle: z.string(),
  shirtColor: z.string(),
  backName: z.string(),
  shirtNumber: z.number(),
  drink: z.string(),
  isDriver: z.boolean(),
  alcoholCount: z.number(),
  billK: z.number(),
  online: z.boolean(),
  isHost: z.boolean(),
});
const tableMessageSchema = z.object({
  id: z.number(),
  displayName: z.string(),
  kind: z.string(),
  text: z.string(),
  createdAt: z.string(),
  mine: z.boolean(),
});
const tableStateSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  code: z.string().nullable(),
  name: z.string().nullable(),
  status: z.string().nullable(),
  hostAccountId: z.number().nullable(),
  mySeatIndex: z.number().nullable(),
  cheersCount: z.number(),
  spinSeat: z.number().nullable(),
  lastAction: z.string().nullable(),
  lastActionBy: z.string().nullable(),
  seats: z.array(seatSchema),
  messages: z.array(tableMessageSchema),
});
type TableStateOut = z.infer<typeof tableStateSchema>;
const emptyTableState = (error: string): TableStateOut => ({
  ok: false, error, code: null, name: null, status: null, hostAccountId: null,
  mySeatIndex: null, cheersCount: 0, spinSeat: null, lastAction: null,
  lastActionBy: null, seats: [], messages: [],
});

type SocialTableRow = typeof schema.socialTables.$inferSelect;

async function findTableByCode(ctx: Ctx, code: string): Promise<SocialTableRow | null> {
  const [table] = await ctx.db<typeof schema>().select().from(schema.socialTables)
    .where(eq(schema.socialTables.code, code.trim().toUpperCase())).limit(1);
  return table ?? null;
}

async function loadTableState(ctx: Ctx, table: SocialTableRow, myAccountId: number): Promise<TableStateOut> {
  const db = ctx.db<typeof schema>();
  const seatRows = await db.select().from(schema.socialTableSeats)
    .where(eq(schema.socialTableSeats.tableId, table.id));
  const messageRows = await db.select().from(schema.socialTableMessages)
    .where(eq(schema.socialTableMessages.tableId, table.id))
    .orderBy(desc(schema.socialTableMessages.id)).limit(60);
  const now = Date.now();
  const seats = seatRows
    .sort((a, b) => a.seatIndex - b.seatIndex)
    .map((s) => ({
      seatIndex: s.seatIndex,
      accountId: s.accountId,
      displayName: s.displayName,
      avatarStyle: s.avatarStyle,
      shirtColor: s.shirtColor,
      backName: s.backName,
      shirtNumber: s.shirtNumber,
      drink: s.drink,
      isDriver: s.drink === "soft" || s.drink === "tea" || s.drink === "water",
      alcoholCount: s.alcoholCount,
      billK: s.billK,
      online: now - s.lastSeenAt.getTime() < 60_000,
      isHost: s.accountId === table.hostAccountId,
    }));
  return {
    ok: true, error: null, code: table.code, name: table.name, status: table.status,
    hostAccountId: table.hostAccountId,
    mySeatIndex: seats.find((s) => s.accountId === myAccountId)?.seatIndex ?? null,
    cheersCount: table.cheersCount,
    spinSeat: table.spinSeat,
    lastAction: table.lastAction,
    lastActionBy: table.lastActionBy,
    seats,
    messages: messageRows.reverse().map((m) => ({
      id: m.id, displayName: m.displayName, kind: m.kind, text: m.text,
      createdAt: m.createdAt.toISOString(), mine: m.accountId === myAccountId,
    })),
  };
}

async function addTableMessage(
  ctx: Ctx, tableId: number, accountId: number | null,
  displayName: string, kind: "chat" | "quick" | "action" | "system", text: string,
): Promise<void> {
  await ctx.db<typeof schema>().insert(schema.socialTableMessages)
    .values({ tableId, accountId, displayName, kind, text });
}

async function touchTable(
  ctx: Ctx, tableId: number,
  patch: Partial<typeof schema.socialTables.$inferInsert> = {},
): Promise<void> {
  await ctx.db<typeof schema>().update(schema.socialTables)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(schema.socialTables.id, tableId));
}

async function mySeat(ctx: Ctx, tableId: number, accountId: number) {
  const [seat] = await ctx.db<typeof schema>().select().from(schema.socialTableSeats)
    .where(and(
      eq(schema.socialTableSeats.tableId, tableId),
      eq(schema.socialTableSeats.accountId, accountId),
    )).limit(1);
  return seat ?? null;
}

/** Rời mọi bàn khác khi vào bàn mới (một người một ghế). */
async function leaveOtherTables(ctx: Ctx, accountId: number, keepTableId: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  const seats = await db.select().from(schema.socialTableSeats)
    .where(eq(schema.socialTableSeats.accountId, accountId));
  for (const seat of seats) {
    if (seat.tableId === keepTableId) continue;
    await db.delete(schema.socialTableSeats).where(eq(schema.socialTableSeats.id, seat.id));
    await addTableMessage(ctx, seat.tableId, null, "Quán", "system",
      `${seat.displayName} đã rời bàn.`);
    await touchTable(ctx, seat.tableId);
  }
}


/* ---------- Nhạc YouTube cho chủ quán / chủ bàn ---------- */
const MUSIC_MAX_PLAYLISTS = 20;
const MUSIC_MAX_ITEMS_PER_PLAYLIST = 200;
const MUSIC_MAX_ADD_BATCH = 30;
const MUSIC_MAX_PENDING_REQUESTS = 20;
const MUSIC_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const MUSIC_PLAYLIST_ID_RE = /^(?:PL|UU|OL|RD|FL|OLAK|RDMM|RDCLAK)[A-Za-z0-9_-]{8,60}$|^[A-Za-z0-9_-]{18,64}$/;

const musicItemSchema = z.object({
  id: z.number(),
  playlistId: z.number(),
  position: z.number(),
  kind: z.enum(["video", "playlist"]),
  youtubeId: z.string(),
  title: z.string(),
  channelName: z.string(),
  thumbnailUrl: z.string().nullable(),
  durationSeconds: z.number().nullable(),
  playbackStatus: z.enum(["unknown", "playable", "error"]),
  errorMessage: z.string().nullable(),
});
const musicPlaylistSchema = z.object({
  id: z.number(),
  ownerAccountId: z.number(),
  name: z.string(),
  items: z.array(musicItemSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const musicSettingsSchema = z.object({
  source: z.enum(["builtin", "youtube"]),
  activePlaylistId: z.number().nullable(),
  currentItemId: z.number().nullable(),
  shuffle: z.boolean(),
  repeatMode: z.enum(["off", "one", "all"]),
  volume: z.number(),
  muted: z.boolean(),
});
const musicLibraryResponse = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  notice: z.string().nullable(),
  settings: musicSettingsSchema,
  playlists: z.array(musicPlaylistSchema),
  limits: z.object({
    maxPlaylists: z.number(),
    maxItemsPerPlaylist: z.number(),
    maxAddBatch: z.number(),
  }),
});
type MusicLibraryOut = z.infer<typeof musicLibraryResponse>;
const defaultMusicSettings = (): z.infer<typeof musicSettingsSchema> => ({
  source: "builtin", activePlaylistId: null, currentItemId: null,
  shuffle: false, repeatMode: "off", volume: 70, muted: false,
});
const emptyMusicLibrary = (error: string): MusicLibraryOut => ({
  ok: false, error, notice: null, settings: defaultMusicSettings(), playlists: [],
  limits: {
    maxPlaylists: MUSIC_MAX_PLAYLISTS,
    maxItemsPerPlaylist: MUSIC_MAX_ITEMS_PER_PLAYLIST,
    maxAddBatch: MUSIC_MAX_ADD_BATCH,
  },
});

type MusicPlaylistRow = typeof schema.musicPlaylists.$inferSelect;
type MusicItemRow = typeof schema.musicPlaylistItems.$inferSelect;
type MusicSettingsRow = typeof schema.musicAccountSettings.$inferSelect;
type SocialMusicRow = typeof schema.socialTableMusic.$inferSelect;

function sanitizeMusicText(value: string, maxLength: number): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

interface ParsedYouTubeItem { kind: "video" | "playlist"; youtubeId: string; }
interface ParsedYouTubeInput { items: ParsedYouTubeItem[]; errors: string[]; }

function parseYouTubeToken(rawToken: string): ParsedYouTubeItem | string {
  const token = rawToken.trim().replace(/^[<("']+|[>)"',.;]+$/g, "");
  if (!token) return "Link trống.";
  if (MUSIC_VIDEO_ID_RE.test(token)) return { kind: "video", youtubeId: token };
  if (MUSIC_PLAYLIST_ID_RE.test(token) && !MUSIC_VIDEO_ID_RE.test(token)) {
    return { kind: "playlist", youtubeId: token };
  }

  let candidate = token;
  if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com)\//i.test(candidate)
    || /^youtu\.be\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return `“${token.slice(0, 80)}” không phải link hoặc ID YouTube hợp lệ.`;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return `“${token.slice(0, 80)}” không phải link YouTube hợp lệ.`;
  }
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean).map((s) => {
    try { return decodeURIComponent(s); } catch { return s; }
  });
  const videoFrom = (value: string | null | undefined): ParsedYouTubeItem | string => (
    value && MUSIC_VIDEO_ID_RE.test(value)
      ? { kind: "video", youtubeId: value }
      : `Link “${token.slice(0, 80)}” thiếu ID video YouTube hợp lệ (11 ký tự).`
  );
  const playlistFrom = (value: string | null | undefined): ParsedYouTubeItem | string => (
    value && MUSIC_PLAYLIST_ID_RE.test(value)
      ? { kind: "playlist", youtubeId: value }
      : `Link “${token.slice(0, 80)}” thiếu ID playlist YouTube hợp lệ. Playlist riêng tư “Xem sau/Đã thích” không nhúng được.`
  );

  if (host === "youtu.be" || host === "www.youtu.be") {
    if (segments[0]) return videoFrom(segments[0]);
    return playlistFrom(url.searchParams.get("list"));
  }
  const youtubeHosts = new Set([
    "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com",
    "youtube-nocookie.com", "www.youtube-nocookie.com",
  ]);
  if (!youtubeHosts.has(host)) {
    return `“${token.slice(0, 80)}” không phải link YouTube. Chỉ nhận youtube.com, youtu.be hoặc music.youtube.com.`;
  }
  const first = (segments[0] ?? "").toLowerCase();
  if (first === "watch") {
    const videoId = url.searchParams.get("v");
    if (videoId) return videoFrom(videoId);
    return playlistFrom(url.searchParams.get("list"));
  }
  if (first === "playlist") return playlistFrom(url.searchParams.get("list"));
  if (first === "shorts" || first === "live" || first === "v") return videoFrom(segments[1]);
  if (first === "embed") {
    if ((segments[1] ?? "").toLowerCase() === "videoseries") {
      return playlistFrom(url.searchParams.get("list"));
    }
    return videoFrom(segments[1]);
  }
  return `Link YouTube “${token.slice(0, 80)}” chưa được hỗ trợ. Hãy dùng link watch, youtu.be, playlist, Shorts, live hoặc YouTube Music.`;
}

function parseYouTubeInput(input: string): ParsedYouTubeInput {
  const tokens = input.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const items: ParsedYouTubeItem[] = [];
  const errors: string[] = [];
  for (const token of tokens.slice(0, MUSIC_MAX_ADD_BATCH)) {
    const parsed = parseYouTubeToken(token);
    if (typeof parsed === "string") errors.push(parsed);
    else items.push(parsed);
  }
  if (tokens.length > MUSIC_MAX_ADD_BATCH) {
    errors.push(`Mỗi lần chỉ thêm tối đa ${MUSIC_MAX_ADD_BATCH} link/ID. ${tokens.length - MUSIC_MAX_ADD_BATCH} mục cuối chưa được xử lý.`);
  }
  if (tokens.length === 0) errors.push("Hãy dán ít nhất một link hoặc ID YouTube.");
  return { items, errors };
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json,image/jpeg,image/png,image/webp" },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function storeYouTubeThumbnail(
  ctx: Ctx, kind: "video" | "playlist", youtubeId: string, thumbnailUrl: string | null,
): Promise<string | null> {
  if (!thumbnailUrl) return null;
  let parsed: URL;
  try { parsed = new URL(thumbnailUrl); } catch { return null; }
  if (parsed.protocol !== "https:" || !/(^|\.)ytimg\.com$/i.test(parsed.hostname)) return null;
  try {
    const response = await fetchWithTimeout(parsed.toString(), 6_000);
    if (!response.ok) return null;
    const contentType = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
    if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 600_000) return null;
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45;
    if (!((contentType === "image/jpeg" && isJpeg)
      || (contentType === "image/png" && isPng)
      || (contentType === "image/webp" && isWebp))) return null;
    const ext = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
    const keyHash = (await sha256(`${kind}:${youtubeId}`)).slice(0, 24);
    const blobKey = `youtube-thumbnails/${keyHash}.${ext}`;
    await ctx.blobs.put(blobKey, bytes, { contentType });
    return blobKey;
  } catch {
    return null;
  }
}

interface YouTubeMetadata {
  title: string;
  channelName: string;
  thumbnailBlobKey: string | null;
  metadataFound: boolean;
}

async function fetchYouTubeMetadata(
  ctx: Ctx, kind: "video" | "playlist", youtubeId: string,
): Promise<YouTubeMetadata> {
  const fallbackTitle = kind === "video"
    ? `Video YouTube ${youtubeId}`
    : `Playlist YouTube ${youtubeId.slice(0, 18)}…`;
  const canonical = kind === "video"
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}`
    : `https://www.youtube.com/playlist?list=${encodeURIComponent(youtubeId)}`;
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`;
    const response = await fetchWithTimeout(oembedUrl, 7_000);
    if (!response.ok) {
      return { title: fallbackTitle, channelName: "", thumbnailBlobKey: null, metadataFound: false };
    }
    const data = await response.json() as {
      title?: unknown; author_name?: unknown; thumbnail_url?: unknown;
    };
    const title = typeof data.title === "string" && data.title.trim()
      ? sanitizeMusicText(data.title, 180) : fallbackTitle;
    const channelName = typeof data.author_name === "string"
      ? sanitizeMusicText(data.author_name, 120) : "";
    const thumbnailBlobKey = await storeYouTubeThumbnail(
      ctx, kind, youtubeId,
      typeof data.thumbnail_url === "string" ? data.thumbnail_url : null,
    );
    return { title, channelName, thumbnailBlobKey, metadataFound: true };
  } catch {
    return { title: fallbackTitle, channelName: "", thumbnailBlobKey: null, metadataFound: false };
  }
}

async function musicItemOut(ctx: Ctx, item: MusicItemRow): Promise<z.infer<typeof musicItemSchema>> {
  return {
    id: item.id,
    playlistId: item.playlistId,
    position: item.position,
    kind: item.kind,
    youtubeId: item.youtubeId,
    title: item.title,
    channelName: item.channelName,
    thumbnailUrl: item.thumbnailBlobKey ? await ctx.blobs.getUrl(item.thumbnailBlobKey) : null,
    durationSeconds: item.durationSeconds,
    playbackStatus: item.playbackStatus,
    errorMessage: item.errorMessage,
  };
}

async function musicPlaylistOut(
  ctx: Ctx, playlist: MusicPlaylistRow, items?: MusicItemRow[],
): Promise<z.infer<typeof musicPlaylistSchema>> {
  const rows = items ?? await ctx.db<typeof schema>().select().from(schema.musicPlaylistItems)
    .where(eq(schema.musicPlaylistItems.playlistId, playlist.id))
    .orderBy(asc(schema.musicPlaylistItems.position), asc(schema.musicPlaylistItems.id));
  return {
    id: playlist.id,
    ownerAccountId: playlist.ownerAccountId,
    name: playlist.name,
    items: await Promise.all(rows.map((item) => musicItemOut(ctx, item))),
    createdAt: playlist.createdAt.toISOString(),
    updatedAt: playlist.updatedAt.toISOString(),
  };
}

function musicSettingsOut(row: MusicSettingsRow | null): z.infer<typeof musicSettingsSchema> {
  if (!row) return defaultMusicSettings();
  return {
    source: row.source,
    activePlaylistId: row.activePlaylistId,
    currentItemId: row.currentItemId,
    shuffle: row.shuffle === 1,
    repeatMode: row.repeatMode,
    volume: row.volume,
    muted: row.muted === 1,
  };
}

async function ensureMusicSettings(ctx: Ctx, accountId: number): Promise<MusicSettingsRow> {
  const db = ctx.db<typeof schema>();
  const [existing] = await db.select().from(schema.musicAccountSettings)
    .where(eq(schema.musicAccountSettings.accountId, accountId)).limit(1);
  if (existing) return existing;
  await db.insert(schema.musicAccountSettings).values({ accountId });
  const [created] = await db.select().from(schema.musicAccountSettings)
    .where(eq(schema.musicAccountSettings.accountId, accountId)).limit(1);
  return created ?? {
    accountId, source: "builtin", activePlaylistId: null, currentItemId: null,
    shuffle: 0, repeatMode: "off", volume: 70, muted: 0, updatedAt: new Date(),
  };
}

async function loadMusicLibrary(
  ctx: Ctx, accountId: number, notice: string | null = null,
): Promise<MusicLibraryOut> {
  const db = ctx.db<typeof schema>();
  const [settings, playlists] = await Promise.all([
    ensureMusicSettings(ctx, accountId),
    db.select().from(schema.musicPlaylists)
      .where(and(
        eq(schema.musicPlaylists.ownerAccountId, accountId),
        eq(schema.musicPlaylists.isGlobal, 0),
      ))
      .orderBy(asc(schema.musicPlaylists.createdAt), asc(schema.musicPlaylists.id)),
  ]);
  const playlistIds = playlists.map((p) => p.id);
  const items = playlistIds.length
    ? await db.select().from(schema.musicPlaylistItems)
      .where(inArray(schema.musicPlaylistItems.playlistId, playlistIds))
      .orderBy(asc(schema.musicPlaylistItems.position), asc(schema.musicPlaylistItems.id))
    : [];
  const itemsByPlaylist = new Map<number, MusicItemRow[]>();
  for (const item of items) {
    const list = itemsByPlaylist.get(item.playlistId) ?? [];
    list.push(item);
    itemsByPlaylist.set(item.playlistId, list);
  }
  return {
    ok: true, error: null, notice,
    settings: musicSettingsOut(settings),
    playlists: await Promise.all(playlists.map((p) => musicPlaylistOut(ctx, p, itemsByPlaylist.get(p.id) ?? []))),
    limits: {
      maxPlaylists: MUSIC_MAX_PLAYLISTS,
      maxItemsPerPlaylist: MUSIC_MAX_ITEMS_PER_PLAYLIST,
      maxAddBatch: MUSIC_MAX_ADD_BATCH,
    },
  };
}

async function ownedMusicPlaylist(
  ctx: Ctx, accountId: number, playlistId: number,
): Promise<MusicPlaylistRow | null> {
  const [playlist] = await ctx.db<typeof schema>().select().from(schema.musicPlaylists)
    .where(and(
      eq(schema.musicPlaylists.id, playlistId),
      eq(schema.musicPlaylists.ownerAccountId, accountId),
      eq(schema.musicPlaylists.isGlobal, 0),
    )).limit(1);
  return playlist ?? null;
}

async function musicPlaylistById(ctx: Ctx, playlistId: number): Promise<MusicPlaylistRow | null> {
  const [playlist] = await ctx.db<typeof schema>().select().from(schema.musicPlaylists)
    .where(eq(schema.musicPlaylists.id, playlistId)).limit(1);
  return playlist ?? null;
}

async function musicItemsForPlaylist(ctx: Ctx, playlistId: number): Promise<MusicItemRow[]> {
  return ctx.db<typeof schema>().select().from(schema.musicPlaylistItems)
    .where(eq(schema.musicPlaylistItems.playlistId, playlistId))
    .orderBy(asc(schema.musicPlaylistItems.position), asc(schema.musicPlaylistItems.id));
}

async function ownedMusicItem(
  ctx: Ctx, accountId: number, itemId: number,
): Promise<{ item: MusicItemRow; playlist: MusicPlaylistRow } | null> {
  const db = ctx.db<typeof schema>();
  const [item] = await db.select().from(schema.musicPlaylistItems)
    .where(eq(schema.musicPlaylistItems.id, itemId)).limit(1);
  if (!item) return null;
  const playlist = await ownedMusicPlaylist(ctx, accountId, item.playlistId);
  return playlist ? { item, playlist } : null;
}

async function normalizeMusicPositions(ctx: Ctx, playlistId: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  const items = await musicItemsForPlaylist(ctx, playlistId);
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item && item.position !== i) {
      await db.update(schema.musicPlaylistItems)
        .set({ position: i, updatedAt: new Date() })
        .where(eq(schema.musicPlaylistItems.id, item.id));
    }
  }
  await db.update(schema.musicPlaylists)
    .set({ updatedAt: new Date() })
    .where(eq(schema.musicPlaylists.id, playlistId));
}

function youtubeErrorMessage(code: number): string {
  switch (code) {
    case 2: return "ID hoặc tham số YouTube không hợp lệ.";
    case 5: return "Trình phát HTML5 của YouTube không phát được nội dung này.";
    case 100: return "Video không tồn tại, đã bị xóa hoặc đang ở chế độ riêng tư.";
    case 101:
    case 150: return "Chủ video không cho phép phát trong trình phát nhúng.";
    case 153: return "YouTube không nhận được thông tin nhận diện trang nhúng (Referer). Hãy thử tải lại trang.";
    default: return `YouTube báo lỗi phát nhạc (mã ${code}). Video có thể bị chặn vùng, riêng tư hoặc không cho nhúng.`;
  }
}

function chooseNextMusicItem(
  items: MusicItemRow[],
  currentItemId: number | null,
  direction: 1 | -1,
  shuffle: boolean,
  repeatMode: "off" | "one" | "all",
  reason: "manual" | "ended" | "error",
): MusicItemRow | null {
  const playable = items.filter((item) => item.playbackStatus !== "error");
  if (playable.length === 0) return null;
  const current = playable.find((item) => item.id === currentItemId) ?? null;
  if (reason === "ended" && repeatMode === "one" && current) return current;
  if (!current) {
    const currentIndex = items.findIndex((item) => item.id === currentItemId);
    if (currentIndex >= 0) {
      const ordered = direction === 1
        ? [...items.slice(currentIndex + 1), ...(repeatMode === "all" ? items.slice(0, currentIndex) : [])]
        : [...items.slice(0, currentIndex).reverse(), ...(repeatMode === "all" ? items.slice(currentIndex + 1).reverse() : [])];
      return ordered.find((item) => item.playbackStatus !== "error") ?? null;
    }
    return direction === 1 ? (playable[0] ?? null) : (playable[playable.length - 1] ?? null);
  }
  if (shuffle && playable.length > 1) {
    const candidates = playable.filter((item) => item.id !== current.id);
    return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
  }
  const index = playable.findIndex((item) => item.id === current.id);
  const nextIndex = index + direction;
  if (nextIndex >= 0 && nextIndex < playable.length) return playable[nextIndex] ?? null;
  if (repeatMode === "all") {
    return direction === 1 ? (playable[0] ?? null) : (playable[playable.length - 1] ?? null);
  }
  return null;
}

const musicRequestSchema = z.object({
  id: z.number(),
  accountId: z.number(),
  displayName: z.string(),
  kind: z.enum(["video", "playlist"]),
  youtubeId: z.string(),
  title: z.string(),
  channelName: z.string(),
  thumbnailUrl: z.string().nullable(),
  status: z.enum(["pending", "accepted", "rejected"]),
  mine: z.boolean(),
  createdAt: z.string(),
});
const socialMusicResponse = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  notice: z.string().nullable(),
  code: z.string().nullable(),
  isHost: z.boolean(),
  canControl: z.boolean(),
  canEditPlaylist: z.boolean(),
  playlist: musicPlaylistSchema.nullable(),
  currentItemId: z.number().nullable(),
  playing: z.boolean(),
  positionSeconds: z.number(),
  startedAt: z.string().nullable(),
  shuffle: z.boolean(),
  repeatMode: z.enum(["off", "one", "all"]),
  currentVideoId: z.string().nullable(),
  currentTitle: z.string().nullable(),
  currentChannel: z.string().nullable(),
  currentThumbnailUrl: z.string().nullable(),
  playlistIndex: z.number().nullable(),
  durationSeconds: z.number().nullable(),
  version: z.number(),
  serverNow: z.string(),
  requests: z.array(musicRequestSchema),
});
type SocialMusicOut = z.infer<typeof socialMusicResponse>;
const emptySocialMusic = (error: string): SocialMusicOut => ({
  ok: false, error, notice: null, code: null, isHost: false, canControl: false,
  canEditPlaylist: false, playlist: null, currentItemId: null, playing: false,
  positionSeconds: 0, startedAt: null, shuffle: false, repeatMode: "off",
  currentVideoId: null, currentTitle: null, currentChannel: null,
  currentThumbnailUrl: null, playlistIndex: null, durationSeconds: null,
  version: 0, serverNow: new Date().toISOString(), requests: [],
});

async function socialMusicRow(ctx: Ctx, tableId: number): Promise<SocialMusicRow | null> {
  const [row] = await ctx.db<typeof schema>().select().from(schema.socialTableMusic)
    .where(eq(schema.socialTableMusic.tableId, tableId)).limit(1);
  return row ?? null;
}

function socialMusicPositionSeconds(row: SocialMusicRow | null, now = Date.now()): number {
  if (!row) return 0;
  let positionMs = row.positionMs;
  if (row.playing === 1 && row.startedAt) {
    positionMs += Math.max(0, now - row.startedAt.getTime());
  }
  if (row.durationSeconds && row.durationSeconds > 0) {
    positionMs = Math.min(positionMs, row.durationSeconds * 1000);
  }
  return Math.max(0, positionMs / 1000);
}

async function loadSocialMusic(
  ctx: Ctx, table: SocialTableRow, accountId: number, notice: string | null = null,
): Promise<SocialMusicOut> {
  const db = ctx.db<typeof schema>();
  const row = await socialMusicRow(ctx, table.id);
  const playlist = row?.playlistId ? await musicPlaylistById(ctx, row.playlistId) : null;
  const requestRows = await db.select().from(schema.socialTableMusicRequests)
    .where(and(
      eq(schema.socialTableMusicRequests.tableId, table.id),
      eq(schema.socialTableMusicRequests.status, "pending"),
    ))
    .orderBy(asc(schema.socialTableMusicRequests.createdAt), asc(schema.socialTableMusicRequests.id))
    .limit(MUSIC_MAX_PENDING_REQUESTS);
  const isHost = table.hostAccountId === accountId;
  return {
    ok: true, error: null, notice, code: table.code,
    isHost, canControl: isHost,
    canEditPlaylist: !!playlist && playlist.ownerAccountId === accountId,
    playlist: playlist ? await musicPlaylistOut(ctx, playlist) : null,
    currentItemId: row?.currentItemId ?? null,
    playing: row?.playing === 1,
    positionSeconds: socialMusicPositionSeconds(row),
    startedAt: row?.startedAt?.toISOString() ?? null,
    shuffle: row?.shuffle === 1,
    repeatMode: row?.repeatMode ?? "off",
    currentVideoId: row?.currentVideoId ?? null,
    currentTitle: row?.currentTitle ?? null,
    currentChannel: row?.currentChannel ?? null,
    currentThumbnailUrl: row?.currentThumbnailBlobKey
      ? await ctx.blobs.getUrl(row.currentThumbnailBlobKey) : null,
    playlistIndex: row?.playlistIndex ?? null,
    durationSeconds: row?.durationSeconds ?? null,
    version: row?.version ?? 0,
    serverNow: new Date().toISOString(),
    requests: await Promise.all(requestRows.map(async (request) => ({
      id: request.id,
      accountId: request.accountId,
      displayName: request.displayName,
      kind: request.kind,
      youtubeId: request.youtubeId,
      title: request.title,
      channelName: request.channelName,
      thumbnailUrl: request.thumbnailBlobKey
        ? await ctx.blobs.getUrl(request.thumbnailBlobKey) : null,
      status: request.status,
      mine: request.accountId === accountId,
      createdAt: request.createdAt.toISOString(),
    }))),
  };
}

async function upsertSocialMusic(
  ctx: Ctx, tableId: number, accountId: number,
  patch: Partial<typeof schema.socialTableMusic.$inferInsert>,
): Promise<SocialMusicRow> {
  const db = ctx.db<typeof schema>();
  const existing = await socialMusicRow(ctx, tableId);
  const values = {
    ...patch,
    updatedByAccountId: accountId,
    updatedAt: new Date(),
    version: (existing?.version ?? 0) + 1,
  };
  if (existing) {
    await db.update(schema.socialTableMusic).set(values)
      .where(eq(schema.socialTableMusic.tableId, tableId));
  } else {
    await db.insert(schema.socialTableMusic).values({ tableId, ...values });
  }
  return (await socialMusicRow(ctx, tableId)) ?? {
    tableId, playlistId: null, currentItemId: null, playing: 0, positionMs: 0,
    startedAt: null, shuffle: 0, repeatMode: "off", currentVideoId: null,
    currentTitle: null, currentChannel: null, currentThumbnailBlobKey: null,
    playlistIndex: null, durationSeconds: null, version: 1,
    updatedByAccountId: accountId, updatedAt: new Date(),
  };
}

async function stopSocialMusicForTable(ctx: Ctx, tableId: number, accountId: number): Promise<void> {
  const row = await socialMusicRow(ctx, tableId);
  if (!row || row.playing !== 1) return;
  await upsertSocialMusic(ctx, tableId, accountId, {
    playing: 0,
    positionMs: Math.round(socialMusicPositionSeconds(row) * 1000),
    startedAt: null,
  });
}



/* ---------- Nhạc toàn game do Admin điều khiển ---------- */
const globalMusicResponse = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  notice: z.string().nullable(),
  isAdmin: z.boolean(),
  source: z.enum(["off", "builtin", "youtube"]),
  playing: z.boolean(),
  positionSeconds: z.number(),
  startedAt: z.string().nullable(),
  shuffle: z.boolean(),
  repeatMode: z.enum(["off", "one", "all"]),
  announcement: z.string(),
  playlistId: z.number().nullable(),
  playlistName: z.string().nullable(),
  currentItem: musicItemSchema.nullable(),
  currentVideoId: z.string().nullable(),
  currentTitle: z.string().nullable(),
  currentChannel: z.string().nullable(),
  currentThumbnailUrl: z.string().nullable(),
  playlistIndex: z.number().nullable(),
  durationSeconds: z.number().nullable(),
  revision: z.number(),
  updatedByUsername: z.string().nullable(),
  updatedAt: z.string().nullable(),
  serverNow: z.string(),
  /** Chỉ admin nhận danh sách playlist toàn game đầy đủ; người chơi thường nhận mảng rỗng. */
  playlists: z.array(musicPlaylistSchema),
  limits: z.object({
    maxPlaylists: z.number(),
    maxItemsPerPlaylist: z.number(),
    maxAddBatch: z.number(),
  }),
});
type GlobalMusicOut = z.infer<typeof globalMusicResponse>;
type GlobalMusicRow = typeof schema.globalMusicState.$inferSelect;

const globalMusicLimits = () => ({
  maxPlaylists: MUSIC_MAX_PLAYLISTS,
  maxItemsPerPlaylist: MUSIC_MAX_ITEMS_PER_PLAYLIST,
  maxAddBatch: MUSIC_MAX_ADD_BATCH,
});
const emptyGlobalMusic = (error: string): GlobalMusicOut => ({
  ok: false, error, notice: null, isAdmin: false, source: "off", playing: false,
  positionSeconds: 0, startedAt: null, shuffle: false, repeatMode: "off",
  announcement: "", playlistId: null, playlistName: null, currentItem: null,
  currentVideoId: null, currentTitle: null, currentChannel: null,
  currentThumbnailUrl: null, playlistIndex: null, durationSeconds: null,
  revision: 0, updatedByUsername: null, updatedAt: null,
  serverNow: new Date().toISOString(), playlists: [], limits: globalMusicLimits(),
});

async function globalMusicRow(ctx: Ctx): Promise<GlobalMusicRow | null> {
  const [row] = await ctx.db<typeof schema>().select().from(schema.globalMusicState)
    .where(eq(schema.globalMusicState.id, 1)).limit(1);
  return row ?? null;
}

function globalMusicPositionSeconds(row: GlobalMusicRow | null, now = Date.now()): number {
  if (!row) return 0;
  let positionMs = row.positionMs;
  if (row.playing === 1 && row.startedAt) {
    positionMs += Math.max(0, now - row.startedAt.getTime());
  }
  if (row.durationSeconds && row.durationSeconds > 0) {
    positionMs = Math.min(positionMs, row.durationSeconds * 1000);
  }
  return Math.max(0, positionMs / 1000);
}

async function upsertGlobalMusic(
  ctx: Ctx,
  actor: { id: number; username: string },
  patch: Partial<typeof schema.globalMusicState.$inferInsert>,
): Promise<GlobalMusicRow> {
  const db = ctx.db<typeof schema>();
  const existing = await globalMusicRow(ctx);
  const values = {
    ...patch,
    revision: (existing?.revision ?? 0) + 1,
    updatedByAccountId: actor.id,
    updatedByUsername: actor.username,
    updatedAt: new Date(),
  };
  if (existing) {
    await db.update(schema.globalMusicState).set(values)
      .where(eq(schema.globalMusicState.id, 1));
  } else {
    await db.insert(schema.globalMusicState).values({ id: 1, ...values });
  }
  return (await globalMusicRow(ctx)) ?? {
    id: 1, source: "off", playlistId: null, currentItemId: null, playing: 0,
    positionMs: 0, startedAt: null, shuffle: 0, repeatMode: "off", announcement: "",
    currentVideoId: null, currentTitle: null, currentChannel: null,
    currentThumbnailBlobKey: null, playlistIndex: null, durationSeconds: null,
    revision: 1, updatedByAccountId: actor.id, updatedByUsername: actor.username,
    updatedAt: new Date(),
  };
}

async function globalPlaylists(ctx: Ctx): Promise<MusicPlaylistRow[]> {
  return ctx.db<typeof schema>().select().from(schema.musicPlaylists)
    .where(eq(schema.musicPlaylists.isGlobal, 1))
    .orderBy(asc(schema.musicPlaylists.createdAt), asc(schema.musicPlaylists.id));
}

async function globalPlaylistById(ctx: Ctx, playlistId: number): Promise<MusicPlaylistRow | null> {
  const [playlist] = await ctx.db<typeof schema>().select().from(schema.musicPlaylists)
    .where(and(
      eq(schema.musicPlaylists.id, playlistId),
      eq(schema.musicPlaylists.isGlobal, 1),
    )).limit(1);
  return playlist ?? null;
}

async function loadGlobalMusic(
  ctx: Ctx, account: AccountRow, notice: string | null = null,
): Promise<GlobalMusicOut> {
  const row = await globalMusicRow(ctx);
  const isAdmin = account.role === "admin";
  const playlist = row?.playlistId ? await musicPlaylistById(ctx, row.playlistId) : null;
  let currentItem: MusicItemRow | null = null;
  if (row?.currentItemId) {
    const [item] = await ctx.db<typeof schema>().select().from(schema.musicPlaylistItems)
      .where(eq(schema.musicPlaylistItems.id, row.currentItemId)).limit(1);
    currentItem = item ?? null;
  }
  const playlists = isAdmin
    ? await Promise.all((await globalPlaylists(ctx)).map((p) => musicPlaylistOut(ctx, p)))
    : [];
  return {
    ok: true, error: null, notice, isAdmin,
    source: row?.source ?? "off",
    playing: row?.playing === 1,
    positionSeconds: globalMusicPositionSeconds(row),
    startedAt: row?.startedAt?.toISOString() ?? null,
    shuffle: row?.shuffle === 1,
    repeatMode: row?.repeatMode ?? "off",
    announcement: row?.announcement ?? "",
    playlistId: row?.playlistId ?? null,
    playlistName: playlist?.name ?? null,
    currentItem: currentItem ? await musicItemOut(ctx, currentItem) : null,
    currentVideoId: row?.currentVideoId ?? null,
    currentTitle: row?.currentTitle ?? currentItem?.title ?? null,
    currentChannel: row?.currentChannel ?? currentItem?.channelName ?? null,
    currentThumbnailUrl: row?.source !== "youtube"
      ? null
      : row?.currentThumbnailBlobKey
        ? await ctx.blobs.getUrl(row.currentThumbnailBlobKey)
        : currentItem?.thumbnailBlobKey
          ? await ctx.blobs.getUrl(currentItem.thumbnailBlobKey) : null,
    playlistIndex: row?.playlistIndex ?? null,
    durationSeconds: row?.durationSeconds
      ?? (row?.source === "youtube" ? currentItem?.durationSeconds ?? null : null),
    revision: row?.revision ?? 0,
    updatedByUsername: row?.updatedByUsername ?? null,
    updatedAt: row?.updatedAt?.toISOString() ?? null,
    serverNow: new Date().toISOString(),
    playlists,
    limits: globalMusicLimits(),
  };
}

/** Chọn một mục làm bài toàn game hiện tại (đồng bộ mọi người chơi theo revision mới). */
async function selectGlobalItem(
  ctx: Ctx,
  actor: { id: number; username: string },
  playlist: MusicPlaylistRow,
  item: MusicItemRow | null,
  playing: boolean,
  positionSeconds = 0,
  extra: Partial<typeof schema.globalMusicState.$inferInsert> = {},
): Promise<void> {
  const now = new Date();
  await upsertGlobalMusic(ctx, actor, {
    ...extra,
    source: "youtube",
    playlistId: playlist.id,
    currentItemId: item?.id ?? null,
    playing: playing && item ? 1 : 0,
    positionMs: Math.round(Math.max(0, positionSeconds) * 1000),
    startedAt: playing && item ? now : null,
    currentVideoId: item?.kind === "video" ? item.youtubeId : null,
    currentTitle: item?.title ?? null,
    currentChannel: item?.channelName ?? null,
    currentThumbnailBlobKey: item?.thumbnailBlobKey ?? null,
    playlistIndex: item?.kind === "playlist" ? 0 : null,
    durationSeconds: item?.durationSeconds ?? null,
  });
}

/**
 * Bài toàn game kết thúc/lỗi: máy chủ chuyển bài đúng một lần cho mọi người.
 * Người báo phải khớp bài + revision hiện tại nên nhiều máy báo cùng lúc không nhảy bài đôi.
 */
async function advanceGlobalMusic(
  ctx: Ctx,
  actor: { id: number; username: string },
  reason: "ended" | "error",
  errorCode = 0,
): Promise<string> {
  const row = await globalMusicRow(ctx);
  if (!row || row.source !== "youtube" || !row.playlistId) return "Nhạc toàn game không ở nguồn YouTube.";
  const playlist = await musicPlaylistById(ctx, row.playlistId);
  if (!playlist) return "Playlist toàn game không còn tồn tại.";
  let items = await musicItemsForPlaylist(ctx, playlist.id);
  const currentItem = items.find((item) => item.id === row.currentItemId) ?? null;
  let notice = "";
  if (reason === "error" && currentItem) {
    const message = youtubeErrorMessage(errorCode);
    await ctx.db<typeof schema>().update(schema.musicPlaylistItems).set({
      playbackStatus: "error", errorMessage: message, updatedAt: new Date(),
    }).where(eq(schema.musicPlaylistItems.id, currentItem.id));
    items = await musicItemsForPlaylist(ctx, playlist.id);
    notice = `Đã bỏ qua “${currentItem.title}” cho toàn game: ${message}`;
  }
  const next = chooseNextMusicItem(
    items, row.currentItemId, 1, row.shuffle === 1, row.repeatMode, reason,
  );
  if (!next) {
    await selectGlobalItem(ctx, actor, playlist, currentItem, false, 0);
    return notice
      ? `${notice} Không còn bài phát được trong playlist toàn game.`
      : "Đã hết hàng đợi nhạc toàn game.";
  }
  await selectGlobalItem(ctx, actor, playlist, next, true, 0);
  return notice ? `${notice} Chuyển sang “${next.title}”.` : `Đang phát “${next.title}” cho toàn game.`;
}

/** Thêm link/ID YouTube vào một playlist (dùng chung cho playlist cá nhân và toàn game). */
async function addItemsToPlaylist(
  ctx: Ctx, playlist: MusicPlaylistRow, input: string,
): Promise<{ ok: boolean; error: string | null; notice: string | null }> {
  const parsed = parseYouTubeInput(input);
  if (parsed.items.length === 0) {
    return {
      ok: false, notice: null,
      error: parsed.errors.join(" ") || "Không nhận diện được link YouTube nào.",
    };
  }
  const db = ctx.db<typeof schema>();
  const existingItems = await musicItemsForPlaylist(ctx, playlist.id);
  const room = Math.max(0, MUSIC_MAX_ITEMS_PER_PLAYLIST - existingItems.length);
  if (room === 0) {
    return {
      ok: false, notice: null,
      error: `Playlist đã đầy ${MUSIC_MAX_ITEMS_PER_PLAYLIST} mục. Hãy xóa bớt bài trước khi thêm.`,
    };
  }
  const toAdd = parsed.items.slice(0, room);
  const metadata = await Promise.all(toAdd.map((item) => fetchYouTubeMetadata(ctx, item.kind, item.youtubeId)));
  const startPosition = existingItems.length;
  for (let i = 0; i < toAdd.length; i++) {
    const item = toAdd[i];
    const meta = metadata[i];
    if (!item || !meta) continue;
    await db.insert(schema.musicPlaylistItems).values({
      playlistId: playlist.id,
      position: startPosition + i,
      kind: item.kind,
      youtubeId: item.youtubeId,
      title: meta.title,
      channelName: meta.channelName,
      thumbnailBlobKey: meta.thumbnailBlobKey,
    });
  }
  await db.update(schema.musicPlaylists).set({ updatedAt: new Date() })
    .where(eq(schema.musicPlaylists.id, playlist.id));
  const warnings = [...parsed.errors];
  const missingMetadata = metadata.filter((meta) => !meta.metadataFound).length;
  if (missingMetadata > 0) {
    warnings.push(`${missingMetadata} mục chưa lấy được tên/ảnh bìa từ YouTube (có thể riêng tư, bị chặn vùng hoặc không cho nhúng); game sẽ thử phát và tự bỏ qua nếu lỗi.`);
  }
  if (parsed.items.length > room) {
    warnings.push(`Playlist chỉ còn chỗ cho ${room} mục nên ${parsed.items.length - room} mục chưa được thêm.`);
  }
  return {
    ok: true, error: null,
    notice: `Đã thêm ${toAdd.length} mục vào “${playlist.name}”.${warnings.length ? ` ${warnings.join(" ")}` : ""}`,
  };
}

/** Khi playlist đang phát toàn game bị xóa/xóa sạch: tắt nhạc toàn game để trả nhạc bàn/chủ quán. */
async function turnOffGlobalForPlaylist(
  ctx: Ctx, actor: { id: number; username: string }, playlistId: number,
): Promise<boolean> {
  const row = await globalMusicRow(ctx);
  if (!row || row.playlistId !== playlistId) return false;
  await upsertGlobalMusic(ctx, actor, {
    source: "off", playlistId: null, currentItemId: null, playing: 0,
    positionMs: 0, startedAt: null, currentVideoId: null, currentTitle: null,
    currentChannel: null, currentThumbnailBlobKey: null, playlistIndex: null,
    durationSeconds: null,
  });
  return true;
}


/* ---------- Admin: tóm tắt người dùng ---------- */
const adminUserSchema = z.object({
  id: z.number(),
  username: z.string(),
  email: z.string(),
  role: z.string(),
  locked: z.boolean(),
  vip: z.boolean(),
  vipSource: z.string(),
  vipTier: z.enum(["free", "dong", "bac", "vang", "kimcuong"]),
  vipUntil: z.string().nullable(),
  vipTrayCapacity: z.number(),
  online: z.boolean(),
  createdAt: z.string(),
  lastSeenAt: z.string().nullable(),
  hasSave: z.boolean(),
  level: z.number().nullable(),
  day: z.number().nullable(),
  money: z.number().nullable(),
  guestWallet: z.number().nullable(),
  characterName: z.string().nullable(),
  photoCount: z.number(),
});
type AdminUserOut = z.infer<typeof adminUserSchema>;

async function buildUserSummaries(ctx: Ctx): Promise<AdminUserOut[]> {
  const db = ctx.db<typeof schema>();
  const [accounts, saves, sessions, photos] = await Promise.all([
    db.select().from(schema.accounts),
    db.select().from(schema.saves),
    db.select().from(schema.sessions),
    db.select().from(schema.vipPhotos),
  ]);
  const saveByAccount = new Map(saves.map((s) => [s.accountId, s]));
  const photoCount = new Map<number, number>();
  for (const p of photos) photoCount.set(p.accountId, (photoCount.get(p.accountId) ?? 0) + 1);
  const lastSeen = new Map<number, number>();
  for (const s of sessions) {
    if (!s.lastSeenAt) continue;
    const t = s.lastSeenAt.getTime();
    if (t > (lastSeen.get(s.accountId) ?? 0)) lastSeen.set(s.accountId, t);
  }
  const now = Date.now();
  return accounts.map((a) => {
    const save = saveByAccount.get(a.id);
    const st = save ? unwrapSave(save.stateJson) : null;
    const seen = lastSeen.get(a.id);
    return {
      id: a.id,
      username: a.username,
      email: a.email,
      role: a.role,
      locked: a.locked === 1,
      vip: effectiveVip(a),
      vipSource: a.vipEarned === 1 ? "Đạt mốc trong game"
        : a.vipGranted === 1 ? (a.vipUntil ? `Admin cấp đến ${a.vipUntil.toLocaleDateString("vi-VN")}` : "Admin cấp")
        : "—",
      vipTier: effectiveVipTier(a),
      vipUntil: a.vipUntil ? a.vipUntil.toISOString() : null,
      vipTrayCapacity: effectiveTrayCapacity(a),
      online: !!seen && now - seen < ACTIVE_WINDOW_MS,
      createdAt: a.createdAt.toISOString(),
      lastSeenAt: seen ? new Date(seen).toISOString() : null,
      hasSave: !!save,
      level: st && typeof st.xp === "number" ? levelFromXpServer(st.xp) : null,
      day: st && typeof st.day === "number" ? st.day : null,
      money: st && typeof st.money === "number" ? st.money : null,
      guestWallet: st ? balancesOf(st as Record<string, unknown>).guest : null,
      characterName: st?.character && typeof st.character.name === "string" ? st.character.name : null,
      photoCount: photoCount.get(a.id) ?? 0,
    };
  }).sort((a, b) => b.id - a.id);
}

const ADMIN_DENIED = "Bạn không có quyền quản trị.";

const adminNotificationSchema = z.object({
  id: z.number(),
  kind: z.enum(["registration", "waitlist"]),
  accountId: z.number().nullable(),
  username: z.string(),
  email: z.string(),
  status: z.enum(["active", "queued", "waitlisted"]),
  source: z.string(),
  createdAt: z.string(),
  read: z.boolean(),
});
const notificationSettingsSchema = z.object({
  toast: z.boolean(), sound: z.boolean(),
  browser: z.boolean(), waitlistAlerts: z.boolean(),
});
const waitlistEntrySchema = z.object({
  id: z.number(), username: z.string(), email: z.string(),
  position: z.number(), status: z.string(), createdAt: z.string(),
});

async function loadAdminNotifications(ctx: Ctx, adminId: number) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.adminNotifications)
    .orderBy(desc(schema.adminNotifications.id)).limit(100);
  const reads = await db.select().from(schema.adminNotificationReads)
    .where(eq(schema.adminNotificationReads.adminAccountId, adminId));
  const readIds = new Set(reads.map((r) => r.notificationId));
  const notifications = rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    accountId: row.accountId,
    username: row.username,
    email: row.email,
    status: row.status,
    source: row.source,
    createdAt: row.createdAt.toISOString(),
    read: readIds.has(row.id),
  }));
  // Đếm chưa đọc trên toàn bộ bảng, không chỉ 100 dòng mới nhất.
  const [totalRow] = await db.select({ value: count() }).from(schema.adminNotifications);
  const unreadCount = Math.max(0, (totalRow?.value ?? 0) - reads.length);
  return { notifications, unreadCount };
}


/* ---------- Nạp tiền Admin + vé số mô phỏng (tiền trong game) ---------- */

interface MoneySettings {
  /** Trần một giao dịch nạp/trừ của Admin (nghìn đồng trong game). */
  topupPerTxLimitK: number;
  /** Trần tổng nạp cho một người chơi trong một ngày. */
  topupDailyLimitK: number;
  lotteryEnabled: boolean;
  ticketPriceK: number;
  /** Trần vé một người chơi mua trong một ngày. */
  dailyTicketCap: number;
  prizeMultiplier: number;
}
const DEFAULT_MONEY_SETTINGS: MoneySettings = {
  topupPerTxLimitK: 200_000,
  topupDailyLimitK: 500_000,
  lotteryEnabled: true,
  ticketPriceK: 10,
  dailyTicketCap: 20,
  prizeMultiplier: 1,
};

async function moneySettings(ctx: Ctx): Promise<MoneySettings> {
  const raw = await configText(ctx, "money_settings", "");
  if (!raw) return { ...DEFAULT_MONEY_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<MoneySettings>;
    const num = (v: unknown, fallback: number, min: number, max: number) =>
      typeof v === "number" && Number.isFinite(v)
        ? Math.max(min, Math.min(max, v)) : fallback;
    return {
      topupPerTxLimitK: Math.round(num(parsed.topupPerTxLimitK, DEFAULT_MONEY_SETTINGS.topupPerTxLimitK, 1_000, 2_000_000)),
      topupDailyLimitK: Math.round(num(parsed.topupDailyLimitK, DEFAULT_MONEY_SETTINGS.topupDailyLimitK, 1_000, 5_000_000)),
      lotteryEnabled: parsed.lotteryEnabled !== false,
      ticketPriceK: Math.round(num(parsed.ticketPriceK, DEFAULT_MONEY_SETTINGS.ticketPriceK, 1, 1_000)),
      dailyTicketCap: Math.round(num(parsed.dailyTicketCap, DEFAULT_MONEY_SETTINGS.dailyTicketCap, 1, 200)),
      prizeMultiplier: num(parsed.prizeMultiplier, 1, 0.1, 10),
    };
  } catch {
    return { ...DEFAULT_MONEY_SETTINGS };
  }
}

type WalletId = "guest" | "owner";
const WALLET_LABEL: Record<WalletId, string> = { guest: "Ví khách", owner: "Tiền quán" };

interface LoadedSave {
  version: number;
  envelope: Record<string, unknown>;
  state: Record<string, unknown>;
}

async function loadSave(ctx: Ctx, accountId: number): Promise<LoadedSave | null> {
  const [row] = await ctx.db<typeof schema>().select().from(schema.saves)
    .where(eq(schema.saves.accountId, accountId)).limit(1);
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.stateJson) as Record<string, unknown>;
    const state = ("state" in parsed && parsed.state && typeof parsed.state === "object"
      ? parsed.state : parsed) as Record<string, unknown>;
    return { version: row.version, envelope: parsed, state };
  } catch {
    return null;
  }
}

function balancesOf(state: Record<string, unknown>): { owner: number; guest: number } {
  const customer = state.customer as { wallet?: unknown } | undefined;
  return {
    owner: typeof state.money === "number" ? state.money : 0,
    // Save cũ chưa có ví khách: client cấp ví khởi đầu 600k khi chuẩn hóa.
    guest: customer && typeof customer.wallet === "number" ? customer.wallet : 600,
  };
}

/**
 * Cộng/trừ tiền phía máy chủ vào bản lưu của người chơi và tăng phiên bản.
 * Client đồng bộ theo delta (syncWallet) nên không ghi đè thay đổi này.
 */
async function applyWalletDelta(
  ctx: Ctx, accountId: number, wallet: WalletId, deltaK: number, historyLine?: string,
): Promise<{ balanceAfterK: number; saveVersion: number; owner: number; guest: number } | null> {
  const loaded = await loadSave(ctx, accountId);
  if (!loaded) return null;
  const { state } = loaded;
  const before = balancesOf(state);
  if (wallet === "owner") {
    state.money = before.owner + deltaK;
  } else {
    const customer = (state.customer && typeof state.customer === "object"
      ? state.customer : {}) as Record<string, unknown>;
    customer.wallet = before.guest + deltaK;
    if (historyLine) {
      const history = Array.isArray(customer.walletHistory)
        ? customer.walletHistory.filter((x): x is string => typeof x === "string") : [];
      const day = typeof state.day === "number" ? state.day : 1;
      customer.walletHistory = [`Ngày ${day}: ${historyLine}`, ...history].slice(0, 30);
    }
    state.customer = customer;
  }
  const after = balancesOf(state);
  const nextVersion = loaded.version + 1;
  const envelope = "state" in loaded.envelope
    ? { ...loaded.envelope, savedAt: new Date().toISOString(), state }
    : state;
  await ctx.db<typeof schema>().update(schema.saves)
    .set({ stateJson: JSON.stringify(envelope), version: nextVersion, updatedAt: new Date() })
    .where(eq(schema.saves.accountId, accountId));
  return {
    balanceAfterK: wallet === "owner" ? after.owner : after.guest,
    saveVersion: nextVersion, owner: after.owner, guest: after.guest,
  };
}

async function notifyPlayer(
  ctx: Ctx, accountId: number,
  kind: "topup" | "debit" | "reversal" | "lottery_win" | "lottery_draw" | "system",
  title: string, body: string, amountK: number | null, wallet: WalletId | null,
): Promise<void> {
  await ctx.db<typeof schema>().insert(schema.playerNotifications)
    .values({ accountId, kind, title, body, amountK, wallet });
}

const moneySettingsSchema = z.object({
  topupPerTxLimitK: z.number(),
  topupDailyLimitK: z.number(),
  lotteryEnabled: z.boolean(),
  ticketPriceK: z.number(),
  dailyTicketCap: z.number(),
  prizeMultiplier: z.number(),
});

const walletTxnSchema = z.object({
  id: z.number(),
  accountId: z.number(),
  username: z.string().nullable(),
  adminUsername: z.string().nullable(),
  wallet: z.string(),
  kind: z.string(),
  amountK: z.number(),
  balanceAfterK: z.number(),
  reason: z.string(),
  reversesId: z.number().nullable(),
  reversed: z.boolean(),
  createdAt: z.string(),
});
type WalletTxnOut = z.infer<typeof walletTxnSchema>;

async function txnOuts(
  ctx: Ctx, rows: Array<typeof schema.walletTransactions.$inferSelect>,
): Promise<WalletTxnOut[]> {
  const db = ctx.db<typeof schema>();
  const accounts = await db.select().from(schema.accounts);
  const nameById = new Map(accounts.map((a) => [a.id, a.username]));
  const allTxns = await db.select({ reversesId: schema.walletTransactions.reversesId })
    .from(schema.walletTransactions);
  const reversedIds = new Set(allTxns.map((t) => t.reversesId).filter((x): x is number => x !== null));
  return rows.map((r) => ({
    id: r.id, accountId: r.accountId, username: nameById.get(r.accountId) ?? null,
    adminUsername: r.adminUsername, wallet: r.wallet, kind: r.kind,
    amountK: r.amountK, balanceAfterK: r.balanceAfterK, reason: r.reason,
    reversesId: r.reversesId, reversed: reversedIds.has(r.id),
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Đầu ngày Asia/Saigon (UTC) chứa thời điểm `at`, lùi `daysAgo` ngày. */
function saigonDayStart(at: Date, daysAgo = 0): Date {
  const parts = saigonParts(at);
  const date = addDays(parts.date, -daysAgo);
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, -7));
}

/* ---------- Vé số mô phỏng: kỳ quay, chấm vé, hết hạn ---------- */

type LotteryDrawRow = typeof schema.lotteryDraws.$inferSelect;
type LotteryTicketRow = typeof schema.lotteryTickets.$inferSelect;

async function ensureDraw(
  ctx: Ctx, station: LotteryStation, date: string, isTest: boolean,
): Promise<LotteryDrawRow> {
  const db = ctx.db<typeof schema>();
  const [existing] = await db.select().from(schema.lotteryDraws)
    .where(and(
      eq(schema.lotteryDraws.stationId, station.id),
      eq(schema.lotteryDraws.drawDate, date),
      eq(schema.lotteryDraws.isTest, isTest ? 1 : 0),
    )).limit(1);
  if (existing) return existing;
  const seed = randomHex(16);
  await db.insert(schema.lotteryDraws).values({
    stationId: station.id, region: station.region, drawDate: date,
    status: "scheduled", isTest: isTest ? 1 : 0,
    seedHash: await sha256(seed), seed,
  }).onConflictDoNothing();
  const [row] = await db.select().from(schema.lotteryDraws)
    .where(and(
      eq(schema.lotteryDraws.stationId, station.id),
      eq(schema.lotteryDraws.drawDate, date),
      eq(schema.lotteryDraws.isTest, isTest ? 1 : 0),
    )).limit(1);
  return row!;
}

/**
 * Quay một kỳ mô phỏng: kết quả suy ra deterministic từ seed đã cam kết
 * (seedHash công khai trước giờ quay), lộ seed sau khi quay để kiểm chứng.
 * Vé đã bán không bao giờ bị sửa số; kỳ quay thử không chạm tới vé.
 */
async function executeDraw(
  ctx: Ctx, draw: LotteryDrawRow, simulatedEarly: boolean,
): Promise<LotteryDrawRow> {
  if (draw.status === "drawn") return draw;
  const db = ctx.db<typeof schema>();
  const station = stationById(draw.stationId);
  const region = (station?.region ?? draw.region) as LotteryRegion;
  const seed = draw.seed ?? randomHex(16);
  const results = resultsFromSeed(region, seed);
  const settings = await moneySettings(ctx);
  const claimed = await db.update(schema.lotteryDraws).set({
    status: "drawn", seed, seedHash: await sha256(seed),
    resultsJson: JSON.stringify(results), drawnAt: new Date(),
    simulatedEarly: simulatedEarly ? 1 : draw.simulatedEarly,
  }).where(and(
    eq(schema.lotteryDraws.id, draw.id),
    eq(schema.lotteryDraws.status, "scheduled"),
  )).returning();
  if (!claimed.length) {
    // Một tiến trình khác đã quay kỳ này rồi: không chấm vé/thông báo lần hai.
    const [row] = await db.select().from(schema.lotteryDraws)
      .where(eq(schema.lotteryDraws.id, draw.id)).limit(1);
    return row!;
  }
  if (draw.isTest === 1) {
    const [row] = await db.select().from(schema.lotteryDraws)
      .where(eq(schema.lotteryDraws.id, draw.id)).limit(1);
    return row!;
  }
  const waiting = await db.select().from(schema.lotteryTickets)
    .where(and(
      eq(schema.lotteryTickets.stationId, draw.stationId),
      eq(schema.lotteryTickets.drawDate, draw.drawDate),
      eq(schema.lotteryTickets.status, "waiting"),
    ));
  for (const ticket of waiting) {
    const win = evaluateTicket(region, ticket.number, ticket.symbol, results, settings.prizeMultiplier);
    const prizeK = win ? Math.floor((win.prizeK * ticket.sharePercent) / 100) : 0;
    await db.update(schema.lotteryTickets).set({
      status: win && prizeK > 0 ? "won" : "lost",
      prizeTier: win?.tierName ?? null,
      prizeK,
    }).where(eq(schema.lotteryTickets.id, ticket.id));
    if (win && prizeK > 0) {
      await notifyPlayer(ctx, ticket.accountId, "lottery_win",
        `🎟️ Vé ${station?.name ?? draw.stationId} trúng ${win.tierName}!`,
        `Số ${ticket.number} trúng ${prizeK.toLocaleString("vi-VN")}k tiền trong game. ` +
        "Vào mục Vé số để lĩnh thưởng vào ví khách (vé mô phỏng, không đổi ra tiền thật).",
        prizeK, "guest");
    }
  }
  const [row] = await db.select().from(schema.lotteryDraws)
    .where(eq(schema.lotteryDraws.id, draw.id)).limit(1);
  return row!;
}

/** Chốt bán vé trước giờ quay (phút) để khóa kỳ quay công khai. */
const LOTTERY_SALES_CUTOFF_MIN = 5;

/**
 * Quay tự động theo lịch ngày (Nam 16:15 · Trung 17:15 · Bắc 18:15
 * Asia/Saigon): mọi đài quay hôm nay + 2 ngày trước đã tới giờ đều được
 * quay và lưu kết quả kể cả khi không ai mua vé / Admin offline; kỳ sắp
 * tới hôm nay được tạo sẵn để công khai mã cam kết seed trước giờ chốt.
 * Chạy lười khi mở game/vé số và theo lịch nền mỗi phút
 * (runScheduledLotteryDraws). Idempotent: kỳ đã quay không quay/chấm lại.
 */
async function runDueDraws(ctx: Ctx): Promise<{ drawn: number; settledTickets: number }> {
  const db = ctx.db<typeof schema>();
  const now = new Date();
  const dueKeys = new Map<string, { station: LotteryStation; date: string }>();
  const waiting = await db.select().from(schema.lotteryTickets)
    .where(eq(schema.lotteryTickets.status, "waiting"));
  for (const ticket of waiting) {
    const station = stationById(ticket.stationId);
    if (!station) continue;
    if (new Date(drawAtIso(station, ticket.drawDate)).getTime() <= now.getTime()) {
      dueKeys.set(`${ticket.stationId}:${ticket.drawDate}`, { station, date: ticket.drawDate });
    }
  }
  // Đài theo lịch 3 ngày gần nhất: tới giờ thì quay lưu trữ, chưa tới giờ
  // (hôm nay) thì tạo sẵn kỳ + mã cam kết trước giờ chốt bán.
  const today = saigonParts(now).date;
  for (const offset of [-2, -1, 0]) {
    const date = addDays(today, offset);
    for (const station of stationsOn(date)) {
      if (new Date(drawAtIso(station, date)).getTime() <= now.getTime()) {
        dueKeys.set(`${station.id}:${date}`, { station, date });
      } else if (offset === 0) {
        await ensureDraw(ctx, station, date, false);
      }
    }
  }
  let drawn = 0;
  for (const { station, date } of dueKeys.values()) {
    const draw = await ensureDraw(ctx, station, date, false);
    if (draw.status === "drawn") continue;
    if (draw.liveStatus === "open" || draw.liveStatus === "live" || draw.liveStatus === "paused") {
      // Admin đang dẫn phiên trực tiếp: để advanceLiveDraw tiến nhịp;
      // phiên treo quá lâu (Admin offline) thì tự chốt để vé không kẹt.
      const advanced = await advanceLiveDraw(ctx, draw);
      const staleSince = (advanced.startedAt ?? advanced.openedAt ?? advanced.createdAt).getTime();
      if (advanced.liveStatus !== "done" && now.getTime() - staleSince > 30 * 60 * 1000) {
        await finishLiveDraw(ctx, advanced);
        drawn += 1;
      }
      continue;
    }
    if (draw.liveStatus === "void" || draw.status === "void") continue;
    await executeDraw(ctx, draw, false);
    drawn += 1;
  }
  const settledTickets = waiting.filter((t) => {
    const station = stationById(t.stationId);
    return station && new Date(drawAtIso(station, t.drawDate)).getTime() <= now.getTime();
  }).length;
  const won = await db.select().from(schema.lotteryTickets)
    .where(eq(schema.lotteryTickets.status, "won"));
  for (const ticket of won) {
    if (addDays(ticket.drawDate, 30) < today) {
      await db.update(schema.lotteryTickets).set({ status: "expired" })
        .where(eq(schema.lotteryTickets.id, ticket.id));
    }
  }
  return { drawn, settledTickets };
}

/** Kỳ quay còn mua được của một đài (bỏ qua kỳ Admin đã quay mô phỏng sớm). */
async function buyableDraw(
  ctx: Ctx, station: LotteryStation,
): Promise<{ date: string; drawAt: string; draw: LotteryDrawRow }> {
  let cursor = new Date();
  for (let i = 0; i < 4; i++) {
    const next = nextDraw(station, cursor);
    const draw = await ensureDraw(ctx, station, next.date, false);
    const cutoffMs = new Date(next.drawAt).getTime() - LOTTERY_SALES_CUTOFF_MIN * 60_000;
    const pastCutoff = Date.now() >= cutoffMs && draw.liveStatus !== "open";
    if (draw.status !== "drawn" && !pastCutoff) return { ...next, draw };
    cursor = new Date(new Date(next.drawAt).getTime() + 60_000);
  }
  const next = nextDraw(station, cursor);
  return { ...next, draw: await ensureDraw(ctx, station, next.date, false) };
}

const lotteryTicketSchema = z.object({
  id: z.number(),
  stationId: z.string(),
  stationName: z.string(),
  region: z.string(),
  drawDate: z.string(),
  drawAt: z.string(),
  number: z.string(),
  symbol: z.string(),
  series: z.string(),
  serial: z.string(),
  designId: z.string(),
  priceK: z.number(),
  status: z.string(),
  prizeTier: z.string().nullable(),
  prizeK: z.number(),
  giftToName: z.string().nullable(),
  groupLabel: z.string().nullable(),
  sharePercent: z.number(),
  createdAt: z.string(),
});

function ticketOut(ticket: LotteryTicketRow): z.infer<typeof lotteryTicketSchema> {
  const station = stationById(ticket.stationId);
  return {
    id: ticket.id, stationId: ticket.stationId,
    stationName: station?.name ?? ticket.stationId,
    region: ticket.region, drawDate: ticket.drawDate,
    drawAt: station ? drawAtIso(station, ticket.drawDate) : ticket.createdAt.toISOString(),
    number: ticket.number, symbol: ticket.symbol, series: ticket.series,
    serial: ticket.serial, designId: ticket.designId, priceK: ticket.priceK,
    status: ticket.status, prizeTier: ticket.prizeTier, prizeK: ticket.prizeK,
    giftToName: ticket.giftToName, groupLabel: ticket.groupLabel,
    sharePercent: ticket.sharePercent, createdAt: ticket.createdAt.toISOString(),
  };
}

const lotteryDrawSchema = z.object({
  id: z.number(),
  stationId: z.string(),
  stationName: z.string(),
  region: z.string(),
  drawDate: z.string(),
  drawAt: z.string(),
  status: z.string(),
  isTest: z.boolean(),
  simulatedEarly: z.boolean(),
  seedHash: z.string(),
  seed: z.string().nullable(),
  results: z.object({
    dacBiet: z.string(),
    kyHieu: z.string().nullable(),
    nhat: z.array(z.string()), nhi: z.array(z.string()), ba: z.array(z.string()),
    tu: z.array(z.string()), nam: z.array(z.string()), sau: z.array(z.string()),
    bay: z.array(z.string()), tam: z.array(z.string()),
  }).nullable(),
  drawnAt: z.string().nullable(),
  liveStatus: z.string(),
  revealStep: z.number(),
  revealTotal: z.number(),
  revealedTiers: z.array(z.string()),
  speed: z.string(),
  hostUsername: z.string().nullable(),
  salesClosed: z.boolean(),
  scheduledAt: z.string().nullable(),
  openedAt: z.string().nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  voidReason: z.string().nullable(),
});

/** Thứ tự công bố giải khi quay trực tiếp: giải nhỏ trước, Đặc biệt cuối. */
function revealTiersFor(region: string): string[] {
  return region === "bac"
    ? ["bay", "sau", "nam", "tu", "ba", "nhi", "nhat", "dacBiet"]
    : ["tam", "bay", "sau", "nam", "tu", "ba", "nhi", "nhat", "dacBiet"];
}
const LIVE_SPEED_MS: Record<string, number> = {
  fast: 2500, medium: 4500, suspense: 8000, manual: Number.POSITIVE_INFINITY,
};

function drawOut(draw: LotteryDrawRow): z.infer<typeof lotteryDrawSchema> {
  const station = stationById(draw.stationId);
  const tiers = revealTiersFor(draw.region);
  const liveInProgress = draw.liveStatus === "live" || draw.liveStatus === "paused" || draw.liveStatus === "open";
  const revealedTiers = draw.liveStatus === "done" || draw.status === "drawn"
    ? tiers
    : tiers.slice(0, Math.max(0, Math.min(tiers.length, draw.revealStep)));
  let results: z.infer<typeof lotteryDrawSchema>["results"] = null;
  if (draw.resultsJson) {
    try {
      const parsed = JSON.parse(draw.resultsJson) as DrawResults;
      const show = (tier: string) => !liveInProgress || revealedTiers.includes(tier);
      results = {
        dacBiet: show("dacBiet") ? parsed.dacBiet : "",
        kyHieu: show("dacBiet") ? (parsed.kyHieu ?? null) : null,
        nhat: show("nhat") ? (parsed.nhat ?? []) : [],
        nhi: show("nhi") ? (parsed.nhi ?? []) : [],
        ba: show("ba") ? (parsed.ba ?? []) : [],
        tu: show("tu") ? (parsed.tu ?? []) : [],
        nam: show("nam") ? (parsed.nam ?? []) : [],
        sau: show("sau") ? (parsed.sau ?? []) : [],
        bay: show("bay") ? (parsed.bay ?? []) : [],
        tam: show("tam") ? (parsed.tam ?? []) : [],
      };
    } catch { results = null; }
  }
  const cleanDate = draw.drawDate.split("#")[0] ?? draw.drawDate;
  return {
    id: draw.id, stationId: draw.stationId,
    stationName: station?.name ?? draw.stationId,
    region: draw.region, drawDate: cleanDate,
    drawAt: station ? drawAtIso(station, cleanDate) : draw.createdAt.toISOString(),
    status: draw.status, isTest: draw.isTest === 1,
    simulatedEarly: draw.simulatedEarly === 1,
    seedHash: draw.seedHash,
    seed: draw.status === "drawn" ? draw.seed : null,
    results,
    drawnAt: draw.drawnAt?.toISOString() ?? null,
    liveStatus: draw.liveStatus,
    revealStep: draw.revealStep,
    revealTotal: draw.revealTotal || tiers.length,
    revealedTiers,
    speed: draw.speed,
    hostUsername: draw.hostUsername,
    salesClosed: draw.salesClosed === 1,
    scheduledAt: draw.scheduledAt?.toISOString() ?? null,
    openedAt: draw.openedAt?.toISOString() ?? null,
    startedAt: draw.startedAt?.toISOString() ?? null,
    finishedAt: draw.finishedAt?.toISOString() ?? null,
    voidReason: draw.voidReason,
  };
}

/** Phiên quay trực tiếp hiện tại (đang mở/quay) hoặc phiên vừa xong gần nhất. */
async function currentLiveDraw(ctx: Ctx): Promise<LotteryDrawRow | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.lotteryDraws)
    .where(inArray(schema.lotteryDraws.liveStatus, ["open", "live", "paused"]))
    .orderBy(desc(schema.lotteryDraws.id)).limit(1);
  if (rows[0]) return rows[0];
  const recent = await db.select().from(schema.lotteryDraws)
    .where(inArray(schema.lotteryDraws.liveStatus, ["done", "void"]))
    .orderBy(desc(schema.lotteryDraws.id)).limit(1);
  const row = recent[0];
  if (!row) return null;
  const finishedMs = (row.finishedAt ?? row.drawnAt ?? row.createdAt).getTime();
  return Date.now() - finishedMs < 6 * 60 * 60 * 1000 ? row : null;
}

async function reloadDraw(ctx: Ctx, id: number): Promise<LotteryDrawRow> {
  const db = ctx.db<typeof schema>();
  const [row] = await db.select().from(schema.lotteryDraws)
    .where(eq(schema.lotteryDraws.id, id)).limit(1);
  return row!;
}

/** Chốt phiên trực tiếp: công bố hết + chấm vé (kỳ thử không chấm vé). */
async function finishLiveDraw(ctx: Ctx, draw: LotteryDrawRow): Promise<LotteryDrawRow> {
  const db = ctx.db<typeof schema>();
  const tiers = revealTiersFor(draw.region);
  await db.update(schema.lotteryDraws).set({
    revealStep: tiers.length, revealTotal: tiers.length,
    lastRevealAt: new Date(),
  }).where(eq(schema.lotteryDraws.id, draw.id));
  const drawn = await executeDraw(ctx, await reloadDraw(ctx, draw.id), true);
  await db.update(schema.lotteryDraws).set({
    liveStatus: "done", finishedAt: new Date(), salesClosed: 1,
  }).where(eq(schema.lotteryDraws.id, draw.id));
  return reloadDraw(ctx, drawn.id);
}

/**
 * Tự tiến phiên trực tiếp khi có người xem (poll): tới giờ hẹn thì bắt đầu,
 * hết nhịp tốc độ thì công bố giải tiếp theo. Admin offline vẫn quay xong.
 */
async function advanceLiveDraw(ctx: Ctx, draw: LotteryDrawRow): Promise<LotteryDrawRow> {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  if (draw.liveStatus === "open" && draw.scheduledAt && draw.scheduledAt.getTime() <= now) {
    return startLiveDraw(ctx, draw);
  }
  if (draw.liveStatus !== "live") return draw;
  const interval = LIVE_SPEED_MS[draw.speed] ?? 2500;
  if (!Number.isFinite(interval)) return draw;
  const last = (draw.lastRevealAt ?? draw.startedAt ?? draw.createdAt).getTime();
  const stepsDue = Math.floor((now - last) / interval);
  if (stepsDue < 1) return draw;
  const tiers = revealTiersFor(draw.region);
  const nextStep = Math.min(tiers.length, draw.revealStep + stepsDue);
  if (nextStep >= tiers.length) return finishLiveDraw(ctx, draw);
  await db.update(schema.lotteryDraws).set({
    revealStep: nextStep, lastRevealAt: new Date(last + stepsDue * interval),
  }).where(eq(schema.lotteryDraws.id, draw.id));
  return reloadDraw(ctx, draw.id);
}

/** Bắt đầu quay: khóa bán vé, kết quả suy từ seed đã cam kết từ trước, không sửa/ quay lại được. */
async function startLiveDraw(ctx: Ctx, draw: LotteryDrawRow): Promise<LotteryDrawRow> {
  const db = ctx.db<typeof schema>();
  if (draw.liveStatus !== "open" || draw.status !== "scheduled") return draw;
  const station = stationById(draw.stationId);
  const region = (station?.region ?? draw.region) as LotteryRegion;
  const seed = draw.seed ?? randomHex(16);
  const tiers = revealTiersFor(draw.region);
  await db.update(schema.lotteryDraws).set({
    liveStatus: "live", salesClosed: 1, startedAt: new Date(),
    lastRevealAt: new Date(), revealStep: 0, revealTotal: tiers.length,
    seed, seedHash: await sha256(seed),
    resultsJson: JSON.stringify(resultsFromSeed(region, seed)),
    simulatedEarly: 1,
  }).where(eq(schema.lotteryDraws.id, draw.id));
  return reloadDraw(ctx, draw.id);
}


/* ---------- Chợ nguyên liệu chủ quán (thanh toán phía máy chủ) ---------- */
const TIER_PRICE_MUL_SERVER = [1, 1.2, 1.45, 1.75, 2.1, 2.5, 2.95, 3.45, 4, 4.6];
function tierPriceMulServer(level: number): number {
  const idx = Math.min(9, Math.floor((Math.max(1, level) - 1) / 10));
  return TIER_PRICE_MUL_SERVER[idx] ?? 1;
}
function marketStateOf(state: Record<string, unknown>, day: number): OwnerMarketState {
  const base = defaultOwnerMarketState(day);
  const raw = state.market;
  if (!raw || typeof raw !== "object") return base;
  const mk = raw as Partial<OwnerMarketState>;
  return {
    ...base,
    ...mk,
    menuPlan: mk.menuPlan && typeof mk.menuPlan === "object" ? mk.menuPlan : {},
    lastMenuPlan: mk.lastMenuPlan && typeof mk.lastMenuPlan === "object" ? mk.lastMenuPlan : {},
    inventory: Array.isArray(mk.inventory) ? mk.inventory : [],
    boughtToday: mk.boughtToday && typeof mk.boughtToday === "object" ? mk.boughtToday : {},
    supplierRep: mk.supplierRep && typeof mk.supplierRep === "object" ? mk.supplierRep : {},
    bargainAttempts: mk.bargainAttempts && typeof mk.bargainAttempts === "object" ? mk.bargainAttempts : {},
    bargainDiscount: mk.bargainDiscount && typeof mk.bargainDiscount === "object" ? mk.bargainDiscount : {},
    prepDone: Array.isArray(mk.prepDone) ? mk.prepDone : [],
  };
}
const marketSettingsSchema = z.object({
  priceMultiplier: z.number(),
  event: z.string(),
});

export const Actions = {
  health: defineAction({
    description: "Kiểm tra sức khỏe dịch vụ game (health endpoint cho hosting sau này).",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      service: z.string(),
      version: z.string(),
      time: z.string(),
    }),
    async handler() {
      return { ok: true, service: "game-quan-nhau", version: "local-test-1", time: new Date().toISOString() };
    },
  }),

  getCommunityStatus: defineAction({
    description: "Số liệu cộng đồng: tài khoản, online, giới hạn, hàng chờ, bảo trì và thông báo hệ thống.",
    request: z.object({}),
    response: z.object({
      registered: z.number(),
      maxAccounts: z.number(),
      activeSessions: z.number(),
      maxConcurrent: z.number(),
      waitlist: z.number(),
      registrationOpen: z.boolean(),
      maintenanceMode: z.boolean(),
      announcement: z.string(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [accountsRow] = await db.select({ value: count() }).from(schema.accounts);
      const [waitlistRow] = await db.select({ value: count() }).from(schema.waitlist);
      const settings = await systemSettings(ctx);
      const registered = accountsRow?.value ?? 0;
      return {
        registered,
        maxAccounts: settings.maxAccounts,
        activeSessions: await activeSessionCount(ctx),
        maxConcurrent: settings.maxConcurrent,
        waitlist: waitlistRow?.value ?? 0,
        registrationOpen: settings.registrationOpen && registered < settings.maxAccounts,
        maintenanceMode: settings.maintenanceMode,
        announcement: settings.announcement,
      };
    },
  }),

  getAuthConfig: defineAction({
    description: "Trả về cấu hình xác thực công khai (như GOOGLE_CLIENT_ID nếu bật đăng nhập Gmail/Google).",
    request: z.object({}),
    response: z.object({
      googleClientId: z.string().nullable(),
    }),
    async handler() {
      const id = (process.env.GOOGLE_CLIENT_ID ?? "").trim();
      return { googleClientId: id || null };
    },
  }),

  getRegisterCaptcha: defineAction({
    description: "Sinh mã CAPTCHA SVG có chữ ký máy chủ (hạn 5 phút, dùng một lần) cho form đăng ký.",
    request: z.object({}),
    response: z.object({
      token: z.string(),
      imageDataUrl: z.string(),
      expiresAt: z.string(),
    }),
    async handler() {
      return createCaptchaChallenge();
    },
  }),

  register: defineAction({
    description: "Đăng ký tài khoản game; bắt buộc xác nhận 21+, CAPTCHA, miễn trừ trách nhiệm, chặn trùng tên/email và khi đầy suất.",
    request: z.object({
      username: z.string().trim().min(3).max(30),
      email: z.string().trim().email().max(120),
      password: z.string().min(6).max(100),
      dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      remember: z.boolean().optional(),
      disclaimerAccepted: z.boolean(),
      captchaToken: z.string().min(10).max(400),
      captchaAnswer: z.string().trim().min(1).max(20),
    }),
    response: authResponse,
    async handler(ctx, args): Promise<z.infer<typeof authResponse>> {
      const fail = (error: string, extra?: Partial<z.infer<typeof authResponse>>) => ({
        ok: false, error, token: null, username: null, queued: false, waitlisted: false,
        recoveryCode: null, role: null, vip: false, vipTier: "free" as const, vipUntil: null, vipTrayCapacity: 3,
        remember: false, sessionExpiresAt: null, ...extra,
      });
      if (!args.disclaimerAccepted) {
        return fail("Bạn cần đọc và đồng ý với Tuyên bố miễn trừ trách nhiệm trước khi đăng ký.");
      }
      const captchaErr = await verifyCaptchaChallenge(args.captchaToken, args.captchaAnswer);
      if (captchaErr) return fail(captchaErr);
      const settings = await systemSettings(ctx);
      if (settings.maintenanceMode) {
        return fail("Quán đang bảo trì. Bạn quay lại sau ít phút nhé.");
      }
      if (!settings.registrationOpen) {
        return fail("Đăng ký tài khoản mới đang tạm đóng. Nếu đã có tài khoản, bạn đăng nhập nhé.");
      }
      const age = exactAge(args.dob);
      if (age < 0) return fail("Ngày sinh không hợp lệ.");
      if (age < 21) {
        return fail(`Bạn mới ${age} tuổi. Game Quán Nhậu chỉ dành cho người từ 21 tuổi trở lên.`);
      }
      const username = args.username.toLowerCase();
      const email = args.email.toLowerCase();
      if (!(await authAttemptAllowed(ctx, `register:${email}`))) {
        return fail("Bạn thử đăng ký quá nhiều lần. Chờ ít phút rồi thử lại nhé.");
      }
      const db = ctx.db<typeof schema>();
      const [existingName] = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.username, username)).limit(1);
      if (existingName) return fail("Tên đăng nhập đã tồn tại. Hãy chọn tên khác hoặc đăng nhập.");
      const [existingEmail] = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.email, email)).limit(1);
      if (existingEmail) return fail("Email này đã đăng ký tài khoản. Hãy đăng nhập.");
      const maxAccounts = settings.maxAccounts;
      const [accountsRow] = await db.select({ value: count() }).from(schema.accounts);
      if ((accountsRow?.value ?? 0) >= maxAccounts) {
        const [already] = await db.select().from(schema.waitlist)
          .where(eq(schema.waitlist.email, email)).limit(1);
        if (!already) {
          const [queued] = await db.insert(schema.waitlist)
            .values({ username, email }).returning();
          if (queued) {
            await notifyAdminsOfRegistration(ctx, {
              kind: "waitlist", accountId: null, username, email,
              status: "waitlisted", dedupeKey: `waitlist:${queued.id}`,
            });
          }
        }
        return fail(
          `Đăng ký đã đầy ${maxAccounts.toLocaleString("vi-VN")} suất. Bạn đã được đưa vào danh sách chờ, quán sẽ mở thêm suất khi có chỗ trống.`,
          { waitlisted: true },
        );
      }
      const salt = randomHex(16);
      const [account] = await db.insert(schema.accounts).values({
        username,
        email,
        passwordHash: await hashPassword(args.password, salt),
        salt,
        dob: args.dob,
        role: isBootstrapAdmin(username) ? "admin" : "user",
      }).returning();
      if (!account) return fail("Không tạo được tài khoản, thử lại nhé.");
      await notifyAdminsOfRegistration(ctx, {
        kind: "registration", accountId: account.id,
        username: account.username, email: account.email,
        status: "active", dedupeKey: `registration:${account.id}`,
      });
      // Mã khôi phục dùng một lần, hiện đúng một lần cho người dùng lưu lại.
      const { code: recoveryCode } = await issueRecoveryCode(ctx, account.id, "recovery", 180 * 24 * 60 * 60 * 1000);
      const queueError = await admissionError(ctx, account.id);
      if (queueError) {
        await db.update(schema.adminNotifications).set({ status: "queued" })
          .where(eq(schema.adminNotifications.dedupeKey, `registration:${account.id}`));
        return fail(queueError, { queued: true, recoveryCode });
      }
      const remember = args.remember ?? true;
      const { token, expiresAt } = await createSession(ctx, account.id, remember);
      return {
        ok: true, error: null, token, username: account.username, queued: false,
        waitlisted: false, recoveryCode, role: account.role, ...vipFields(account),
        remember, sessionExpiresAt: expiresAt.toISOString(),
      };
    },
  }),

  login: defineAction({
    description: "Đăng nhập bằng tên đăng nhập hoặc Gmail/email và mật khẩu; remember=true giữ phiên 30 ngày trên thiết bị, false là phiên ngắn 12 giờ.",
    request: z.object({
      username: z.string().trim().min(1).max(120),
      password: z.string().min(1).max(100),
      remember: z.boolean().optional(),
    }),
    response: authResponse,
    async handler(ctx, args): Promise<z.infer<typeof authResponse>> {
      const fail = (error: string, extra?: Partial<z.infer<typeof authResponse>>) => ({
        ok: false, error, token: null, username: null, queued: false, waitlisted: false,
        recoveryCode: null, role: null, vip: false, vipTier: "free" as const, vipUntil: null, vipTrayCapacity: 3,
        remember: false, sessionExpiresAt: null, ...extra,
      });
      const identifier = args.username.toLowerCase();
      if (!(await authAttemptAllowed(ctx, `login:${identifier}`))) {
        return fail("Đăng nhập sai quá nhiều lần. Chờ ít phút rồi thử lại nhé.");
      }
      const db = ctx.db<typeof schema>();
      const [account] = await db.select().from(schema.accounts)
        .where(identifier.includes("@")
          ? eq(schema.accounts.email, identifier)
          : eq(schema.accounts.username, identifier))
        .limit(1);
      if (!account || (await hashPassword(args.password, account.salt)) !== account.passwordHash) {
        return fail("Sai tên đăng nhập/Gmail hoặc mật khẩu.");
      }
      if (account.locked === 1) {
        return fail("Tài khoản đang bị khóa. Liên hệ quản trị viên của quán để mở khóa nhé.");
      }
      if (isBootstrapAdmin(account.username) && account.role !== "admin") {
        await db.update(schema.accounts).set({ role: "admin" }).where(eq(schema.accounts.id, account.id));
        account.role = "admin";
      }
      const settings = await systemSettings(ctx);
      if (settings.maintenanceMode && account.role !== "admin") {
        return fail("Quán đang bảo trì. Bạn quay lại sau ít phút nhé.");
      }
      const queueError = await admissionError(ctx, account.id);
      if (queueError) return fail(queueError, { queued: true });
      const remember = args.remember ?? true;
      const { token, expiresAt } = await createSession(ctx, account.id, remember);
      return {
        ok: true, error: null, token, username: account.username, queued: false,
        waitlisted: false, recoveryCode: null, role: account.role, ...vipFields(account),
        remember, sessionExpiresAt: expiresAt.toISOString(),
      };
    },
  }),

  authWithGoogle: defineAction({
    description: "Đăng nhập hoặc đăng ký bằng tài khoản Google (Gmail) qua ID token đã xác minh phía server.",
    request: z.object({
      credential: z.string().min(20).max(4096),
      dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      username: z.string().trim().min(3).max(30).optional(),
      disclaimerAccepted: z.boolean().optional(),
      captchaToken: z.string().max(400).optional(),
      captchaAnswer: z.string().trim().max(20).optional(),
      remember: z.boolean().optional(),
    }),
    response: authResponse.extend({
      needsProfile: z.boolean(),
      googleEmail: z.string().nullable(),
      suggestedUsername: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const fail = (error: string, extra?: {
        queued?: boolean; waitlisted?: boolean; recoveryCode?: string | null;
        needsProfile?: boolean; googleEmail?: string | null; suggestedUsername?: string | null;
      }) => ({
        ok: false, error, token: null, username: null,
        queued: extra?.queued ?? false, waitlisted: extra?.waitlisted ?? false,
        recoveryCode: extra?.recoveryCode ?? null, role: null,
        vip: false, vipTier: "free" as const, vipUntil: null, vipTrayCapacity: 3,
        remember: false, sessionExpiresAt: null,
        needsProfile: extra?.needsProfile ?? false,
        googleEmail: extra?.googleEmail ?? null,
        suggestedUsername: extra?.suggestedUsername ?? null,
      });
      const googleClientId = (process.env.GOOGLE_CLIENT_ID ?? "").trim();
      if (!googleClientId) {
        return fail("Đăng nhập nhanh bằng Google (Gmail) chưa được bật trên máy chủ (thiếu GOOGLE_CLIENT_ID). Bạn vẫn có thể nhập Gmail trực tiếp ở form đăng ký.");
      }
      let email = "";
      try {
        const res = await fetchWithTimeout(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(args.credential)}`,
          8_000,
        );
        if (!res.ok) return fail("Không xác minh được mã đăng nhập Google. Thử lại nhé.");
        const info = await res.json() as {
          aud?: unknown; email?: unknown; email_verified?: unknown;
        };
        const verified = info.email_verified === true || info.email_verified === "true";
        if (info.aud !== googleClientId || !verified || typeof info.email !== "string" || !info.email.includes("@")) {
          return fail("Tài khoản Google chưa được xác minh hoặc không khớp ứng dụng.");
        }
        email = info.email.trim().toLowerCase();
      } catch {
        return fail("Không kết nối được tới Google để xác minh Gmail. Thử lại nhé.");
      }

      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.email, email)).limit(1);
      const settings = await systemSettings(ctx);
      if (existing) {
        if (existing.locked === 1) {
          return fail("Tài khoản đang bị khóa. Liên hệ quản trị viên của quán để mở khóa nhé.");
        }
        if (settings.maintenanceMode && existing.role !== "admin") {
          return fail("Quán đang bảo trì. Bạn quay lại sau ít phút nhé.");
        }
        const queueError = await admissionError(ctx, existing.id);
        if (queueError) return fail(queueError, { queued: true });
        const remember = args.remember ?? true;
        const { token, expiresAt } = await createSession(ctx, existing.id, remember);
        return {
          ok: true, error: null, token, username: existing.username, queued: false,
          waitlisted: false, recoveryCode: null, role: existing.role, ...vipFields(existing),
          remember, sessionExpiresAt: expiresAt.toISOString(),
          needsProfile: false, googleEmail: email, suggestedUsername: null,
        };
      }

      if (settings.maintenanceMode) {
        return fail("Quán đang bảo trì. Bạn quay lại sau ít phút nhé.");
      }
      if (!settings.registrationOpen) {
        return fail("Đăng ký tài khoản mới đang tạm đóng. Nếu đã có tài khoản, bạn đăng nhập nhé.");
      }

      let candidateName = sanitizeGoogleUsername(email);
      for (let i = 0; i < 10; i++) {
        const [taken] = await db.select({ id: schema.accounts.id }).from(schema.accounts)
          .where(eq(schema.accounts.username, candidateName)).limit(1);
        if (!taken) break;
        candidateName = `${sanitizeGoogleUsername(email).slice(0, 18)}_${randomHex(2)}`;
      }

      if (!args.dob || !args.disclaimerAccepted || !args.captchaToken || !args.captchaAnswer) {
        return fail(
          "Hoàn tất ngày sinh (21+), mã CAPTCHA và đồng ý miễn trừ trách nhiệm để tạo tài khoản bằng Gmail.",
          { needsProfile: true, googleEmail: email, suggestedUsername: candidateName },
        );
      }

      const captchaErr = await verifyCaptchaChallenge(args.captchaToken, args.captchaAnswer);
      if (captchaErr) {
        return fail(captchaErr, { needsProfile: true, googleEmail: email, suggestedUsername: candidateName });
      }
      const age = exactAge(args.dob);
      if (age < 0) return fail("Ngày sinh không hợp lệ.", { needsProfile: true, googleEmail: email, suggestedUsername: candidateName });
      if (age < 21) {
        return fail(`Bạn mới ${age} tuổi. Game Quán Nhậu chỉ dành cho người từ 21 tuổi trở lên.`, {
          needsProfile: true, googleEmail: email, suggestedUsername: candidateName,
        });
      }

      const chosenUsername = (args.username ?? candidateName).trim().toLowerCase();
      const [takenName] = await db.select({ id: schema.accounts.id }).from(schema.accounts)
        .where(eq(schema.accounts.username, chosenUsername)).limit(1);
      if (takenName) {
        return fail("Tên đăng nhập đã tồn tại. Hãy chọn tên khác nhé.", {
          needsProfile: true, googleEmail: email, suggestedUsername: candidateName,
        });
      }

      const maxAccounts = settings.maxAccounts;
      const [accountsRow] = await db.select({ value: count() }).from(schema.accounts);
      if ((accountsRow?.value ?? 0) >= maxAccounts) {
        const [already] = await db.select().from(schema.waitlist)
          .where(eq(schema.waitlist.email, email)).limit(1);
        if (!already) {
          const [queued] = await db.insert(schema.waitlist)
            .values({ username: chosenUsername, email }).returning();
          if (queued) {
            await notifyAdminsOfRegistration(ctx, {
              kind: "waitlist", accountId: null, username: chosenUsername, email,
              status: "waitlisted", dedupeKey: `waitlist:${queued.id}`,
            });
          }
        }
        return fail(
          `Đăng ký đã đầy ${maxAccounts.toLocaleString("vi-VN")} suất. Bạn đã được đưa vào danh sách chờ.`,
          { waitlisted: true },
        );
      }

      const salt = randomHex(16);
      const randomPassword = randomHex(24);
      const [account] = await db.insert(schema.accounts).values({
        username: chosenUsername,
        email,
        passwordHash: await hashPassword(randomPassword, salt),
        salt,
        dob: args.dob,
        role: isBootstrapAdmin(chosenUsername) ? "admin" : "user",
      }).returning();
      if (!account) return fail("Không tạo được tài khoản Gmail, thử lại nhé.");
      await notifyAdminsOfRegistration(ctx, {
        kind: "registration", accountId: account.id,
        username: account.username, email: account.email,
        status: "active", dedupeKey: `registration:${account.id}`,
      });
      const { code: recoveryCode } = await issueRecoveryCode(ctx, account.id, "recovery", 180 * 24 * 60 * 60 * 1000);
      const queueError = await admissionError(ctx, account.id);
      if (queueError) {
        await db.update(schema.adminNotifications).set({ status: "queued" })
          .where(eq(schema.adminNotifications.dedupeKey, `registration:${account.id}`));
        return fail(queueError, { queued: true, recoveryCode });
      }
      const remember = args.remember ?? true;
      const { token, expiresAt } = await createSession(ctx, account.id, remember);
      return {
        ok: true, error: null, token, username: account.username, queued: false,
        waitlisted: false, recoveryCode, role: account.role, ...vipFields(account),
        remember, sessionExpiresAt: expiresAt.toISOString(),
        needsProfile: false, googleEmail: email, suggestedUsername: null,
      };
    },
  }),

  resumeSession: defineAction({
    description: "Mở lại game bằng phiên đã nhớ: kiểm tra hạn/khóa tài khoản và xoay token mới, token cũ bị hủy ngay.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: authResponse,
    async handler(ctx, args): Promise<z.infer<typeof authResponse>> {
      const fail = (error: string) => ({
        ok: false, error, token: null, username: null, queued: false, waitlisted: false,
        recoveryCode: null, role: null, vip: false, vipTier: "free" as const, vipUntil: null,
        vipTrayCapacity: 3, remember: false, sessionExpiresAt: null,
      });
      const db = ctx.db<typeof schema>();
      const tokenHash = await sha256(args.token);
      const [session] = await db.select().from(schema.sessions)
        .where(eq(schema.sessions.tokenHash, tokenHash)).limit(1);
      if (!session) return fail("Phiên đăng nhập không còn hiệu lực. Đăng nhập lại nhé.");
      if (session.expiresAt && session.expiresAt.getTime() < Date.now()) {
        await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, tokenHash));
        return fail("Phiên đăng nhập đã hết hạn. Đăng nhập lại nhé.");
      }
      const [account] = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.id, session.accountId)).limit(1);
      if (!account) return fail("Tài khoản không còn tồn tại.");
      if (account.locked === 1) {
        await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, tokenHash));
        return fail("Tài khoản đang bị khóa. Liên hệ quản trị viên của quán để mở khóa nhé.");
      }
      // Xoay token mỗi lần mở lại: hủy token cũ, cấp token mới.
      // Phiên nhớ: gia hạn trượt 30 ngày. Phiên ngắn: giữ nguyên hạn cũ.
      const remember = session.remember === 1;
      await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, tokenHash));
      const { token, expiresAt } = await createSession(
        ctx, account.id, remember, remember ? undefined : (session.expiresAt ?? undefined));
      return {
        ok: true, error: null, token, username: account.username, queued: false,
        waitlisted: false, recoveryCode: null, role: account.role, ...vipFields(account),
        remember, sessionExpiresAt: expiresAt.toISOString(),
      };
    },
  }),

  heartbeat: defineAction({
    description: "Giữ phiên online (client gửi mỗi phút) và báo số người đang chơi.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(),
      activeSessions: z.number(),
      maxConcurrent: z.number(),
      announcement: z.string(),
      maintenanceMode: z.boolean(),
      role: z.enum(["user", "admin"]).nullable(),
      vip: z.boolean(),
      vipTier: z.enum(["free", "dong", "bac", "vang", "kimcuong"]),
      vipUntil: z.string().nullable(),
      vipTrayCapacity: z.number(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      const settings = await systemSettings(ctx);
      if (!account) {
        return {
          ok: false, activeSessions: 0, maxConcurrent: settings.maxConcurrent,
          announcement: settings.announcement, maintenanceMode: settings.maintenanceMode,
          role: null, vip: false, vipTier: "free" as const, vipUntil: null, vipTrayCapacity: 3,
        };
      }
      await ctx.db<typeof schema>().update(schema.sessions)
        .set({ lastSeenAt: new Date() })
        .where(eq(schema.sessions.tokenHash, await sha256(args.token)));
      return {
        ok: true, activeSessions: await activeSessionCount(ctx),
        maxConcurrent: settings.maxConcurrent, announcement: settings.announcement,
        maintenanceMode: settings.maintenanceMode, role: account.role, ...vipFields(account),
      };
    },
  }),

  getSave: defineAction({
    description: "Lấy tiến trình game đã lưu của tài khoản đang đăng nhập.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      username: z.string().nullable(),
      stateJson: z.string().nullable(),
      saveVersion: z.number(),
      role: z.enum(["user", "admin"]).nullable(),
      vip: z.boolean(),
      vipTier: z.enum(["free", "dong", "bac", "vang", "kimcuong"]),
      vipUntil: z.string().nullable(),
      vipTrayCapacity: z.number(),
      announcement: z.string(),
      maintenanceMode: z.boolean(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      const settings = await systemSettings(ctx);
      if (!account) {
        return {
          ok: false, error: "Phiên đăng nhập đã hết hạn.", username: null, stateJson: null,
          saveVersion: 0, role: null, vip: false, vipTier: "free" as const, vipUntil: null, vipTrayCapacity: 3,
          announcement: settings.announcement, maintenanceMode: settings.maintenanceMode,
        };
      }
      const [save] = await ctx.db<typeof schema>().select().from(schema.saves)
        .where(eq(schema.saves.accountId, account.id)).limit(1);
      return {
        ok: true, error: null, username: account.username,
        stateJson: save?.stateJson ?? null, saveVersion: save?.version ?? 0,
        role: account.role, ...vipFields(account),
        announcement: settings.announcement, maintenanceMode: settings.maintenanceMode,
      };
    },
  }),

  saveGame: defineAction({
    description: "Lưu tiến trình game có phiên bản; server kiểm tra chống nhảy level/tiền bất thường.",
    request: z.object({
      token: z.string().min(1).max(200),
      stateJson: z.string().min(2).max(200000),
      baseVersion: z.number().int().min(0).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      saveVersion: z.number(),
      conflict: z.boolean(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn.", saveVersion: 0, conflict: false };
      const state = unwrapSave(args.stateJson);
      if (!state) return { ok: false, error: "Dữ liệu lưu không hợp lệ.", saveVersion: 0, conflict: false };
      const shapeError = validateSaveShape(state);
      if (shapeError) return { ok: false, error: shapeError, saveVersion: 0, conflict: false };
      // VIP không còn tin cờ vipTest từ client: gỡ khỏi bản lưu, server tự ghi nhận mốc đạt được.
      let stateJsonToStore = args.stateJson;
      try {
        const parsed = JSON.parse(args.stateJson) as Record<string, unknown>;
        const inner = ("state" in parsed && parsed.state && typeof parsed.state === "object"
          ? parsed.state : parsed) as Record<string, unknown>;
        let stripped = false;
        for (const key of ["vipTest", "vipTier", "vipPlan", "ownerVipTier", "vipTrayCapacity", "trayCapacity"]) {
          if (key in inner) { delete inner[key]; stripped = true; }
        }
        if (stripped) stateJsonToStore = JSON.stringify(parsed);
      } catch { /* unwrapSave đã kiểm tra JSON ở trên */ }
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.saves)
        .where(eq(schema.saves.accountId, account.id)).limit(1);
      if (existing && args.baseVersion !== undefined && args.baseVersion !== existing.version) {
        return {
          ok: false, conflict: true, saveVersion: existing.version,
          error: "Tiến trình đã được lưu từ nơi khác. Tải lại để đồng bộ bản mới nhất.",
        };
      }
      // Quyền sở hữu cảnh quán do SERVER giữ: client không tự thêm cảnh đã
      // sở hữu, không tự chuyển sang cảnh chưa mua, và không xóa được danh
      // sách đã mua. Save đầu tiên chỉ sở hữu cảnh ban đầu. Di trú save cũ
      // (cảnh đang ở + sổ chi phí) nằm trong normalizeOwnerOps.
      try {
        const parsed = JSON.parse(stateJsonToStore) as Record<string, unknown>;
        const inner = ("state" in parsed && parsed.state && typeof parsed.state === "object"
          ? parsed.state : parsed) as Record<string, unknown>;
        const prevState = existing ? unwrapSave(existing.stateJson) : null;
        const prevDay = prevState && typeof prevState.day === "number" ? prevState.day : 1;
        const authoritative = prevState ? normalizeOwnerOps(prevState.ownerOps, prevDay) : null;
        const ownedIds: string[] = authoritative
          ? authoritative.ownedSceneIds : [DEFAULT_SCENE_STYLE_ID];
        const fallbackScene = authoritative ? authoritative.sceneStyleId : DEFAULT_SCENE_STYLE_ID;
        const opsRaw = inner.ownerOps;
        if (!opsRaw || typeof opsRaw !== "object" || Array.isArray(opsRaw)) {
          if (authoritative) inner.ownerOps = authoritative;
        } else {
          const ops = opsRaw as Record<string, unknown>;
          ops.ownedSceneIds = ownedIds;
          if (typeof ops.sceneStyleId !== "string" || !ownedIds.includes(ops.sceneStyleId)) {
            ops.sceneStyleId = fallbackScene;
          }
        }
        stateJsonToStore = JSON.stringify(parsed);
      } catch { /* unwrapSave đã kiểm tra JSON ở trên */ }
      if (existing) {
        const prev = unwrapSave(existing.stateJson);
        if (prev && typeof prev.xp === "number" && typeof state.xp === "number"
          && state.xp - prev.xp > 60_000) {
          return { ok: false, error: "XP tăng bất thường, server từ chối lưu.", saveVersion: existing.version, conflict: false };
        }
        if (prev && typeof prev.money === "number" && typeof state.money === "number"
          && state.money - prev.money > 2_000_000) {
          return { ok: false, error: "Tiền tăng bất thường, server từ chối lưu.", saveVersion: existing.version, conflict: false };
        }
        const prevCustomer = prev && typeof prev.customer === "object" && prev.customer !== null
          ? prev.customer as Record<string, unknown> : null;
        const nextCustomer = typeof state.customer === "object" && state.customer !== null
          ? state.customer as Record<string, unknown> : null;
        if (prevCustomer && nextCustomer
          && typeof prevCustomer.wallet === "number" && typeof nextCustomer.wallet === "number") {
          const ownerOutflow = prev && typeof prev.money === "number" && typeof state.money === "number"
            ? Math.max(0, prev.money - state.money) : 0;
          const maxGuestGain = Math.max(200_000, ownerOutflow + 200_000);
          if (nextCustomer.wallet - prevCustomer.wallet > maxGuestGain) {
            return { ok: false, error: "Ví khách tăng bất thường, server từ chối lưu.", saveVersion: existing.version, conflict: false };
          }
        }
        if (prev && typeof prev.day === "number" && typeof state.day === "number"
          && state.day - prev.day > 30) {
          return { ok: false, error: "Ngày chơi tăng bất thường, server từ chối lưu.", saveVersion: existing.version, conflict: false };
        }
        const nextVersion = existing.version + 1;
        await db.update(schema.saves)
          .set({ stateJson: stateJsonToStore, version: nextVersion, updatedAt: new Date() })
          .where(eq(schema.saves.accountId, account.id));
        return { ok: true, error: null, saveVersion: nextVersion, conflict: false };
      }
      await db.insert(schema.saves).values({
        accountId: account.id, stateJson: stateJsonToStore, version: 1,
      });
      return { ok: true, error: null, saveVersion: 1, conflict: false };
    },
  }),

  setVipTrayCapacity: defineAction({
    description: "Chủ quán chọn sức chứa khay trong hạng VIP của mình; máy chủ kiểm tra theo hạng, miễn phí cố định 3 phần.",
    request: z.object({
      token: z.string().min(1).max(200),
      capacity: z.number().int().min(3).max(10),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(),
      vipTier: z.enum(["free", "dong", "bac", "vang", "kimcuong"]),
      vipTrayCapacity: z.number(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) {
        return { ok: false, error: "Phiên đăng nhập đã hết hạn.", vipTier: "free" as const, vipTrayCapacity: 3 };
      }
      const tier = effectiveVipTier(account);
      const choices = VIP_TRAY_CHOICES[tier];
      if (!choices.includes(args.capacity)) {
        return {
          ok: false,
          error: tier === "free"
            ? "Tài khoản miễn phí khay cố định 3 phần. VIP Đồng chọn 4–5, Bạc 5–6, Vàng 6–8, Kim Cương 8–10 phần."
            : `Hạng VIP hiện tại chỉ chọn được khay ${choices.join(" hoặc ")} phần.`,
          vipTier: tier, vipTrayCapacity: effectiveTrayCapacity(account),
        };
      }
      await ctx.db<typeof schema>().update(schema.accounts)
        .set({ vipTrayCapacity: args.capacity })
        .where(eq(schema.accounts.id, account.id));
      return { ok: true, error: null, vipTier: tier, vipTrayCapacity: args.capacity };
    },
  }),

  getMarketSettings: defineAction({
    description: "Lấy hệ số giá và sự kiện chợ do Admin cấu hình để báo giá nguyên liệu hôm nay.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), settings: marketSettingsSchema,
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      const settings = await marketAdminSettings(ctx);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn.", settings };
      return { ok: true, error: null, settings };
    },
  }),

  buyMarketIngredients: defineAction({
    description: "Chủ quán thanh toán giỏ nguyên liệu đi chợ: máy chủ tính lại giá, trừ Tiền quán/năng lượng và ghi kho theo lô/hạn dùng.",
    request: z.object({
      token: z.string().min(1).max(200),
      baseVersion: z.number().int().min(0),
      transport: z.enum(["tucho", "xemay", "giaotan"]),
      lines: z.array(z.object({
        ingredientId: z.string().min(1).max(40),
        stallId: z.string().min(1).max(40),
        quality: z.enum(["thuong", "tuoi", "dacbiet"]),
        qty: z.number().int().min(1).max(500),
      })).min(1).max(60),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      totalK: z.number(),
      subtotalK: z.number(),
      discountK: z.number(),
      feeK: z.number(),
      saveVersion: z.number(),
      stateJson: z.string().nullable(),
      receipt: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const fail = (error: string, saveVersion = 0) => ({
        ok: false, error, totalK: 0, subtotalK: 0, discountK: 0, feeK: 0,
        saveVersion, stateJson: null, receipt: [] as string[],
      });
      const account = await accountForToken(ctx, args.token);
      if (!account) return fail("Phiên đăng nhập đã hết hạn.");
      const loaded = await loadSave(ctx, account.id);
      if (!loaded) return fail("Chưa có tiến trình chủ quán để đi chợ.");
      if (args.baseVersion !== loaded.version) {
        return fail("Tiến trình vừa thay đổi ở nơi khác. Đóng/mở lại chợ để đồng bộ rồi thanh toán.", loaded.version);
      }
      const state = loaded.state;
      if (state.mode === "customer" || state.mode === "social") {
        return fail("Chợ nguyên liệu chỉ dành cho vai chủ quán. Khách mua đồ cá nhân ở tạp hoá Cô Sáu.", loaded.version);
      }
      const day = typeof state.day === "number" ? Math.max(1, Math.floor(state.day)) : 1;
      const xp = typeof state.xp === "number" ? state.xp : 0;
      const level = levelFromXpServer(xp);
      const money = typeof state.money === "number" ? state.money : 0;
      const energy = typeof state.energy === "number" ? state.energy : 0;
      const owned = Array.isArray(state.owned)
        ? state.owned.filter((x): x is string => typeof x === "string") : [];
      const character = (state.character && typeof state.character === "object"
        ? state.character : {}) as Record<string, unknown>;
      const hometown = typeof character.hometown === "string" ? character.hometown : "";
      const regionId = typeof state.regionId === "string" ? state.regionId : "nam";
      const market = marketStateOf(state, day);
      if (market.boughtDay !== day) {
        market.boughtDay = day;
        market.boughtToday = {};
        market.spendTodayK = 0;
      }
      if (market.bargainDay !== day) {
        market.bargainDay = day;
        market.bargainAttempts = {};
        market.bargainDiscount = {};
      }
      const adminSettings = await marketAdminSettings(ctx);
      const quoteCtx = {
        day, regionId, level,
        tierPriceMul: tierPriceMulServer(level),
        adminMultiplier: adminSettings.priceMultiplier,
        adminEvent: adminSettings.event,
        supplierRep: market.supplierRep,
        bargainDiscount: market.bargainDiscount,
        hometown,
        hasBargainBook: owned.includes("bargain-book"),
      };
      const transport = args.transport as MarketTransport;
      const tMeta = transportMeta(transport);
      const totalQty = args.lines.reduce((sum, line) => sum + line.qty, 0);
      const capacity = basketCapacity(level, owned, transport);
      if (totalQty > capacity) {
        return fail(`Giỏ/xe chở tối đa ${capacity} đơn vị, giỏ hiện có ${totalQty}. Bớt hàng, đi xe máy hoặc chọn giao tận quán.`, loaded.version);
      }
      if (energy < tMeta.energy) {
        return fail(`Đi chợ kiểu “${tMeta.label}” cần ${tMeta.energy} năng lượng, bạn còn ${energy}. Chuẩn bị quán để hồi sức hoặc chọn giao tận quán.`, loaded.version);
      }
      const opsForMarket = normalizeOwnerOps(state.ownerOps, day);
      const coldLevel = activeUpgradeLevel(opsForMarket, "cold", day);
      const fridgeCap = 220 + level * 4 + coldLevel * 90
        + (owned.includes("mini-fridge") ? 80 : 0)
        + (owned.includes("beer-fridge") ? 60 : 0)
        + (owned.includes("cold-truck") ? 300 : 0);
      const currentStockQty = market.inventory
        .filter((lot) => lot.qty > 0 && lot.expiresDay >= day)
        .reduce((sum, lot) => sum + lot.qty, 0);
      if (currentStockQty + totalQty > fridgeCap) {
        return fail(`Kho/tủ lạnh chứa tối đa ${fridgeCap} đơn vị, hiện còn ${currentStockQty}. Bớt giỏ hàng hoặc nâng cấp tủ lạnh/xe lạnh.`, loaded.version);
      }
      // Gộp theo sạp+nguyên liệu+chất lượng và kiểm tra tồn sạp hôm nay.
      const aggregated = new Map<string, { ingredientId: string; stallId: string; quality: MarketQuality; qty: number }>();
      for (const line of args.lines) {
        const key = `${line.stallId}:${line.ingredientId}:${line.quality}`;
        const prev = aggregated.get(key);
        if (prev) prev.qty += line.qty;
        else aggregated.set(key, { ...line, quality: line.quality as MarketQuality });
      }
      let subtotalK = 0;
      const receipt: string[] = [];
      const lotsToAdd: MarketLot[] = [];
      const stallsUsed = new Set<string>();
      for (const line of aggregated.values()) {
        const ing = ingredientById(line.ingredientId);
        const stall = stallById(line.stallId);
        if (!ing || !stall) return fail("Giỏ hàng có nguyên liệu hoặc sạp không hợp lệ.", loaded.version);
        if (!stallsForIngredient(line.ingredientId, level).some((s) => s.id === line.stallId)) {
          return fail(`${stall.name} không bán ${ing.name}${stall.reqLevel ? ` hoặc mở ở Lv${stall.reqLevel}` : ""}.`, loaded.version);
        }
        if (stall.wholesale && line.qty < 10) {
          return fail(`Chợ đầu mối chỉ bán sỉ từ 10 ${ing.unit} ${ing.name} trở lên.`, loaded.version);
        }
        const offerKey = `${line.stallId}:${line.ingredientId}`;
        const boughtBefore = market.boughtToday[offerKey] ?? 0;
        const offer = marketOffer(line.ingredientId, line.stallId, quoteCtx, line.quality, boughtBefore);
        if (!offer || line.qty > offer.stock) {
          return fail(`${stall.name} hôm nay chỉ còn ${offer?.stock ?? 0} ${ing.unit} ${ing.name}. Giảm số lượng hoặc đổi sạp/nguyên liệu thay thế.`, loaded.version);
        }
        const lineTotal = offer.unitPriceK * line.qty;
        subtotalK += lineTotal;
        stallsUsed.add(line.stallId);
        receipt.push(`${ing.icon} ${ing.name} ×${line.qty} ${ing.unit} (${QUALITY_META[line.quality].label}) @ ${offer.unitPriceK}k = ${lineTotal}k · ${stall.seller}`);
        // Kho lạnh nâng cấp giữ hàng lạnh/đông lâu hơn: +1 ngày hạn mỗi 2 cấp.
        const coldBonus = (ing.storage === "lanh" || ing.storage === "dong")
          ? Math.floor(coldLevel / 2) : 0;
        const shelf = Math.max(1, ing.shelfDays + QUALITY_META[line.quality].shelfBonus + coldBonus);
        lotsToAdd.push({
          id: `lot-${day}-${line.stallId}-${line.ingredientId}-${line.quality}-${randomHex(3)}`,
          ingredientId: line.ingredientId,
          qty: line.qty,
          unitCostK: offer.unitPriceK,
          quality: line.quality,
          qualityScore: Math.max(35, Math.min(99,
            Math.round((QUALITY_META[line.quality].score + offer.freshness) / 2))),
          boughtDay: day,
          expiresDay: day + shelf - 1,
          stallId: line.stallId,
        });
      }
      const allWholesale = [...stallsUsed].every((id) => stallById(id)?.wholesale);
      const bulkPct = bulkDiscountPct(totalQty, allWholesale);
      const discountK = Math.round(subtotalK * bulkPct / 100);
      let feeK = Math.round(tMeta.feeK + subtotalK * tMeta.feePct / 100);
      const vipTier = effectiveVipTier(account);
      if (transport === "giaotan") {
        if (vipTier === "kimcuong") feeK = 0;
        else if (vipTier === "vang") feeK = Math.round(feeK * 0.5);
        else if (vipTier === "dong" || vipTier === "bac") feeK = Math.round(feeK * 0.75);
      }
      const totalK = subtotalK - discountK + feeK;
      if (money < totalK) {
        return fail(`Tiền quán còn ${money.toLocaleString("vi-VN")}k, giỏ chợ cần ${totalK.toLocaleString("vi-VN")}k. Bớt món trong menu, chọn chất lượng thường hoặc mặc cả thêm.`, loaded.version);
      }
      // Ghi giao dịch vào bản lưu phía máy chủ.
      state.money = money - totalK;
      state.energy = Math.max(0, energy - tMeta.energy);
      state.ingredients = (typeof state.ingredients === "number" ? state.ingredients : 0) + totalQty;
      for (const lot of lotsToAdd) {
        const existing = market.inventory.find((x) =>
          x.ingredientId === lot.ingredientId && x.quality === lot.quality
          && x.stallId === lot.stallId && x.expiresDay === lot.expiresDay
          && x.unitCostK === lot.unitCostK);
        if (existing) existing.qty += lot.qty;
        else market.inventory.push(lot);
        const offerKey = `${lot.stallId}:${lot.ingredientId}`;
        market.boughtToday[offerKey] = (market.boughtToday[offerKey] ?? 0) + lot.qty;
      }
      market.spendTodayK += totalK;
      for (const stallId of stallsUsed) {
        market.supplierRep[stallId] = Math.min(100, (market.supplierRep[stallId] ?? 0) + 2);
      }
      const flags = (state.flags && typeof state.flags === "object"
        ? state.flags : {}) as Record<string, unknown>;
      flags.boughtIngredients = true;
      state.flags = flags;
      state.market = market;
      const log = Array.isArray(state.log)
        ? state.log.filter((x): x is string => typeof x === "string") : [];
      state.log = [
        `Ngày ${day}: đi chợ mua ${totalQty} đơn vị nguyên liệu hết ${totalK.toLocaleString("vi-VN")}k (${tMeta.label}).`,
        ...log,
      ].slice(0, 60);
      const nextVersion = loaded.version + 1;
      const envelope = "state" in loaded.envelope
        ? { ...loaded.envelope, savedAt: new Date().toISOString(), state }
        : state;
      const stateJson = JSON.stringify(envelope);
      await ctx.db<typeof schema>().update(schema.saves)
        .set({ stateJson, version: nextVersion, updatedAt: new Date() })
        .where(eq(schema.saves.accountId, account.id));
      if (discountK > 0) receipt.push(`Giảm mua sỉ ${bulkPct}%: -${discountK}k`);
      if (feeK > 0) receipt.push(`${tMeta.label}: phí ${feeK}k`);
      receipt.push(`Tổng thanh toán: ${totalK}k · Tiền quán còn ${(money - totalK).toLocaleString("vi-VN")}k`);
      return {
        ok: true, error: null, totalK, subtotalK, discountK, feeK,
        saveVersion: nextVersion, stateJson, receipt,
      };
    },
  }),

  ownerOpsPurchase: defineAction({
    description: "Chủ quán mua cảnh quán lần đầu (sở hữu vĩnh viễn, quay lại đổi miễn phí), nâng cấp/sửa chữa theo vật liệu hoặc làm hồ sơ tuân thủ; máy chủ kiểm tra tiền và cấp.",
    request: z.object({
      token: z.string().min(1).max(200),
      baseVersion: z.number().int().min(0),
      kind: z.enum(["scene", "upgrade", "repair", "permit"]),
      sceneStyleId: z.string().max(40).optional(),
      trackId: z.string().max(40).optional(),
      materialId: z.string().max(40).optional(),
      permitId: z.string().max(40).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      totalK: z.number(),
      saveVersion: z.number(),
      stateJson: z.string().nullable(),
      receipt: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const fail = (error: string, saveVersion = 0) => ({
        ok: false, error, totalK: 0, saveVersion, stateJson: null, receipt: [] as string[],
      });
      const account = await accountForToken(ctx, args.token);
      if (!account) return fail("Phiên đăng nhập đã hết hạn.");
      const loaded = await loadSave(ctx, account.id);
      if (!loaded) return fail("Chưa có tiến trình chủ quán.");
      if (args.baseVersion !== loaded.version) {
        return fail("Tiến trình vừa thay đổi ở nơi khác. Đóng/mở lại bảng vận hành để đồng bộ.", loaded.version);
      }
      const state = loaded.state;
      if (state.mode === "customer" || state.mode === "social") {
        return fail("Chỉ vai chủ quán mới đổi cảnh/nâng cấp quán được.", loaded.version);
      }
      const day = typeof state.day === "number" ? Math.max(1, Math.floor(state.day)) : 1;
      const level = levelFromXpServer(typeof state.xp === "number" ? state.xp : 0);
      const money = typeof state.money === "number" ? state.money : 0;
      const ops = normalizeOwnerOps(state.ownerOps, day);
      const receipt: string[] = [];
      let totalK = 0;
      let capexLabel = "";

      if (args.kind === "scene") {
        const target = sceneStyleById(args.sceneStyleId);
        if (!args.sceneStyleId || target.id !== args.sceneStyleId) {
          return fail("Cảnh quán không hợp lệ.", loaded.version);
        }
        if (target.id === ops.sceneStyleId) {
          return fail("Quán đang ở cảnh này rồi — không tính phí gì thêm.", loaded.version);
        }
        // Sở hữu vĩnh viễn: cảnh đã mua (kể cả cảnh ban đầu và cảnh di trú
        // từ save cũ) quay lại đổi ngay MIỄN PHÍ, không mua lại, không cọc,
        // không phí chuyển. Chỉ cảnh chưa sở hữu mới trả một lần.
        const alreadyOwned = ops.ownedSceneIds.includes(target.id);
        if (!alreadyOwned && level < target.reqLevel) {
          return fail(`${target.name} mở ở Level ${target.reqLevel}, quán đang Lv${level}.`, loaded.version);
        }
        const price = sceneFirstPurchaseK(target, ops.rent.depositK);
        totalK = alreadyOwned ? 0 : price.totalK;
        if (money < totalK) {
          return fail(`Mua lần đầu ${target.name} cần ${totalK.toLocaleString("vi-VN")}k (phí chuyển ${price.relocationK}k + cọc chênh ${price.depositDeltaK}k), tiền quán còn ${money.toLocaleString("vi-VN")}k.`, loaded.version);
        }
        ops.sceneStyleId = target.id;
        if (!alreadyOwned) ops.ownedSceneIds = [...ops.ownedSceneIds, target.id];
        ops.sceneChangedDay = day;
        // Cọc đã đóng một lần thì giữ mức cao nhất từng đóng, không đóng lại.
        ops.rent.depositK = Math.max(ops.rent.depositK, target.depositK);
        // Kỳ thuê KHÔNG reset khi đổi cảnh (tránh né tiền nhà bằng đổi qua
        // lại miễn phí): tới hạn, hóa đơn tính thuê của cảnh đang ở.
        // Hóa đơn chủ nhà đang chờ dựng lại theo cảnh mới.
        if (ops.pendingEvent?.kind === "landlord") ops.pendingEvent = null;
        capexLabel = alreadyOwned
          ? `Đổi về cảnh đã sở hữu: ${target.name}`
          : `Mua cảnh quán lần đầu: ${target.name}`;
        receipt.push(`${target.icon} Đã đổi nhà ngay sang ${target.name}: ${target.layoutLabel}, khách ${target.footfallPct}%, chi tiêu ×${target.spendMul}.`);
        if (alreadyOwned) {
          receipt.push(`✅ ${target.name} đã thuộc sở hữu của quán từ trước — đổi ngay miễn phí 0k, không mua lại, không cọc/phí chuyển.`);
        } else {
          receipt.push(`Mua lần đầu: phí chuyển ${price.relocationK}k + cọc chênh ${price.depositDeltaK}k = ${totalK}k. Từ nay ${target.name} thuộc sở hữu vĩnh viễn, quay lại không phải mua nữa.`);
        }
        receipt.push(`Thuê vận hành của cảnh đang ở: ${target.rentKPerDay}k/ngày (kỳ 7 ngày ${(target.rentKPerDay * 7).toLocaleString("vi-VN")}k), tới hạn ngày ${ops.rent.nextDueDay} — đây là tiền thuê theo kỳ, không phải tiền mua lại. Kho/nhân viên/nâng cấp giữ nguyên.`);
      } else if (args.kind === "upgrade" || args.kind === "repair") {
        const track = args.trackId ? upgradeTrackById(args.trackId) : undefined;
        if (!track) return fail("Hạng mục nâng cấp không hợp lệ.", loaded.version);
        const existing = ops.upgrades[track.id];
        if (args.kind === "repair") {
          if (!existing || existing.level <= 0) return fail(`${track.name} chưa được nâng cấp nên chưa cần sửa.`, loaded.version);
          totalK = repairCostK(existing, day);
          if (money < totalK) return fail(`Sửa ${track.name} cần ${totalK}k, tiền quán còn ${money.toLocaleString("vi-VN")}k.`, loaded.version);
          existing.conditionDay = day;
          capexLabel = `Sửa chữa ${track.name}`;
          receipt.push(`🔧 Đã sửa ${track.name} (${materialById(existing.materialId).name}) về tình trạng tốt: ${totalK}k.`);
        } else {
          const nextLevel = (existing?.level ?? 0) + 1;
          if (nextLevel > track.maxLevel) return fail(`${track.name} đã đạt cấp tối đa ${track.maxLevel}.`, loaded.version);
          const req = upgradeReqLevel(track, nextLevel);
          if (level < req) return fail(`${track.name} cấp ${nextLevel} cần Level ${req}, quán đang Lv${level}.`, loaded.version);
          const material = materialById(args.materialId);
          if (!args.materialId || material.id !== args.materialId
            || !materialsForTrack(track.id).some((m) => m.id === material.id)) {
            return fail(`Vật liệu không hợp lệ cho ${track.name}.`, loaded.version);
          }
          totalK = upgradeCostK(track, nextLevel, material);
          if (money < totalK) {
            return fail(`Nâng cấp ${track.name} cấp ${nextLevel} bằng ${material.name} cần ${totalK.toLocaleString("vi-VN")}k, tiền quán còn ${money.toLocaleString("vi-VN")}k.`, loaded.version);
          }
          const buildDays = upgradeBuildDays(nextLevel);
          ops.upgrades[track.id] = {
            level: nextLevel,
            materialId: material.id,
            installedDay: day,
            readyDay: day + buildDays,
            investedK: (existing?.investedK ?? 0) + totalK,
            conditionDay: day,
          };
          capexLabel = `Nâng cấp ${track.name} cấp ${nextLevel} (${material.name})`;
          receipt.push(`${track.icon} ${track.name} lên cấp ${nextLevel}/5 bằng ${material.name}: ${totalK}k${buildDays ? `, thi công ${buildDays} ngày (xong ngày ${day + buildDays})` : ", dùng ngay hôm nay"}.`);
          receipt.push(`Hiệu quả: ${track.effectPerLevel}. Bảo trì/khấu hao theo vật liệu đã vào sổ lãi lỗ.`);
        }
      } else {
        const permit = PERMITS.find((p) => p.id === args.permitId);
        if (!permit) return fail("Hồ sơ không hợp lệ.", loaded.version);
        if (ops.compliance.permits[permit.id]) return fail(`${permit.name} đã có rồi.`, loaded.version);
        totalK = permit.costK;
        if (money < totalK) return fail(`Làm ${permit.name} cần ${totalK}k, tiền quán còn ${money.toLocaleString("vi-VN")}k.`, loaded.version);
        ops.compliance.permits[permit.id] = true;
        capexLabel = permit.name;
        receipt.push(`📋 Đã hoàn tất ${permit.name}: ${totalK}k. Điểm tuân thủ tăng, rủi ro phạt giảm.`);
      }

      state.money = money - totalK;
      // Đổi về cảnh đã sở hữu (0k) không ghi capex để khỏi nhiễu sổ lãi lỗ;
      // quyền sở hữu nằm ở ownedSceneIds, không phụ thuộc dòng sổ này.
      if (totalK > 0) {
        ops.capexLog = [...ops.capexLog, { day, amountK: totalK, label: capexLabel }].slice(-60);
      }
      state.ownerOps = ops;
      const log = Array.isArray(state.log)
        ? state.log.filter((x): x is string => typeof x === "string") : [];
      state.log = [`Ngày ${day}: ${capexLabel} — ${totalK.toLocaleString("vi-VN")}k.`, ...log].slice(0, 60);
      const nextVersion = loaded.version + 1;
      const envelope = "state" in loaded.envelope
        ? { ...loaded.envelope, savedAt: new Date().toISOString(), state }
        : state;
      const stateJson = JSON.stringify(envelope);
      await ctx.db<typeof schema>().update(schema.saves)
        .set({ stateJson, version: nextVersion, updatedAt: new Date() })
        .where(eq(schema.saves.accountId, account.id));
      receipt.push(`Tiền quán còn ${(money - totalK).toLocaleString("vi-VN")}k.`);
      return { ok: true, error: null, totalK, saveVersion: nextVersion, stateJson, receipt };
    },
  }),

  adminUpdateMarketSettings: defineAction({
    description: "Admin cấu hình hệ số giá chợ nguyên liệu và sự kiện chợ toàn game.",
    request: z.object({
      token: z.string().min(1).max(200),
      priceMultiplier: z.number().min(0.3).max(3),
      event: z.string().max(160),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), settings: marketSettingsSchema,
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) {
        return { ok: false, error: "Chỉ Admin mới cấu hình được chợ.", settings: await marketAdminSettings(ctx) };
      }
      const settings: MarketAdminSettings = {
        priceMultiplier: Math.round(args.priceMultiplier * 100) / 100,
        event: args.event.trim(),
      };
      await setConfig(ctx, "market_settings", JSON.stringify(settings));
      await audit(ctx, { id: admin.id, username: admin.username }, "admin_market_settings", null,
        `hệ số giá chợ x${settings.priceMultiplier}${settings.event ? ` · sự kiện: ${settings.event}` : ""}`);
      return { ok: true, error: null, settings };
    },
  }),

  resetGame: defineAction({
    description: "Xóa tiến trình game của tài khoản để chơi lại từ đầu (giữ tài khoản).",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
      await ctx.db<typeof schema>().delete(schema.saves)
        .where(eq(schema.saves.accountId, account.id));
      return { ok: true, error: null };
    },
  }),

  logout: defineAction({
    description: "Đăng xuất, hủy phiên đăng nhập hiện tại.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ctx.db<typeof schema>().delete(schema.sessions)
        .where(eq(schema.sessions.tokenHash, await sha256(args.token)));
      return { ok: true };
    },
  }),

  saveVipPhoto: defineAction({
    description: "Lưu một trong tối đa 3 ảnh cảnh VIP của tài khoản (slot 0 trái, 1 giữa, 2 phải).",
    request: z.object({
      token: z.string().min(1).max(200),
      slot: z.number().int().min(0).max(2),
      dataBase64: z.string().min(100).max(2_800_000),
      contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      url: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn.", url: null };
      // VIP server-authoritative: chỉ admin cấp (hoặc quyền đã ghi nhận từ trước).
      // XP/uy tín/cờ vipTest trong save phía client không tạo quyền VIP.
      if (!effectiveVip(account)) {
        return {
          ok: false, url: null,
          error: "Tính năng ảnh cảnh dành cho VIP được quản trị viên cấp. Đạt Lv20 hoặc uy tín 60 rồi liên hệ admin để xét cấp VIP nhé.",
        };
      }
      let bytes: Uint8Array;
      try {
        const binary = atob(args.dataBase64);
        bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      } catch {
        return { ok: false, error: "Ảnh không đọc được, thử ảnh khác nhé.", url: null };
      }
      if (bytes.length > 2_000_000) {
        return { ok: false, error: "Ảnh quá lớn (tối đa khoảng 2MB sau nén).", url: null };
      }
      // kiểm tra magic bytes khớp loại ảnh khai báo
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45;
      const matches = (args.contentType === "image/jpeg" && isJpeg)
        || (args.contentType === "image/png" && isPng)
        || (args.contentType === "image/webp" && isWebp);
      if (!matches) return { ok: false, error: "File không phải ảnh JPG/PNG/WebP hợp lệ.", url: null };
      const ext = args.contentType === "image/png" ? "png" : args.contentType === "image/webp" ? "webp" : "jpg";
      const blobKey = `vip/${account.id}/slot-${args.slot}.${ext}`;
      await ctx.blobs.put(blobKey, bytes, { contentType: args.contentType });
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.vipPhotos)
        .where(and(eq(schema.vipPhotos.accountId, account.id), eq(schema.vipPhotos.slot, args.slot)))
        .limit(1);
      if (existing) {
        if (existing.blobKey !== blobKey) {
          try { await ctx.blobs.delete(existing.blobKey); } catch { /* blob cũ có thể đã mất */ }
        }
        await db.update(schema.vipPhotos)
          .set({ blobKey, updatedAt: new Date() })
          .where(eq(schema.vipPhotos.id, existing.id));
      } else {
        await db.insert(schema.vipPhotos).values({
          accountId: account.id, slot: args.slot, blobKey,
        });
      }
      return { ok: true, error: null, url: await ctx.blobs.getUrl(blobKey) };
    },
  }),

  getVipPhotos: defineAction({
    description: "Lấy 3 ảnh cảnh VIP đã lưu của tài khoản (slot trái/giữa/phải).",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      urls: z.array(z.string().nullable()),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn.", urls: [null, null, null] };
      const rows = await ctx.db<typeof schema>().select().from(schema.vipPhotos)
        .where(eq(schema.vipPhotos.accountId, account.id));
      const urls: Array<string | null> = [null, null, null];
      for (const row of rows) {
        if (row.slot >= 0 && row.slot <= 2) {
          urls[row.slot] = await ctx.blobs.getUrl(row.blobKey);
        }
      }
      return { ok: true, error: null, urls };
    },
  }),

  deleteVipPhoto: defineAction({
    description: "Xóa một ảnh cảnh VIP khỏi tài khoản.",
    request: z.object({
      token: z.string().min(1).max(200),
      slot: z.number().int().min(0).max(2),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.vipPhotos)
        .where(and(eq(schema.vipPhotos.accountId, account.id), eq(schema.vipPhotos.slot, args.slot)))
        .limit(1);
      if (existing) {
        try { await ctx.blobs.delete(existing.blobKey); } catch { /* vẫn xóa bản ghi */ }
        await db.delete(schema.vipPhotos).where(eq(schema.vipPhotos.id, existing.id));
      }
      return { ok: true, error: null };
    },
  }),
  /* ---------- Quên mật khẩu & bảo mật tài khoản ---------- */

  requestPasswordReset: defineAction({
    description: "Gửi yêu cầu đặt lại mật khẩu tới admin; phản hồi luôn chung chung, không lộ tài khoản có tồn tại hay không.",
    request: z.object({ identifier: z.string().trim().min(3).max(120) }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const message = "Nếu tài khoản tồn tại, yêu cầu đã được gửi tới quản trị viên. "
        + "Nếu bạn còn mã khôi phục, hãy dùng mã đó để đặt lại mật khẩu ngay.";
      const identifier = args.identifier.toLowerCase();
      if (!(await authAttemptAllowed(ctx, `reset-request:${identifier}`))) {
        return { ok: true, message };
      }
      const db = ctx.db<typeof schema>();
      const [byName] = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.username, identifier)).limit(1);
      const [byEmail] = byName ? [undefined] : await db.select().from(schema.accounts)
        .where(eq(schema.accounts.email, identifier)).limit(1);
      const account = byName ?? byEmail;
      if (account) {
        const [pending] = await db.select().from(schema.passwordResetRequests)
          .where(and(
            eq(schema.passwordResetRequests.accountId, account.id),
            eq(schema.passwordResetRequests.status, "pending"),
          )).limit(1);
        if (!pending) {
          await db.insert(schema.passwordResetRequests)
            .values({ accountId: account.id, identifier });
        }
      }
      return { ok: true, message };
    },
  }),

  resetPasswordWithCode: defineAction({
    description: "Đặt lại mật khẩu bằng mã khôi phục hoặc mã admin cấp; mã dùng một lần, sai nhiều lần sẽ bị hủy, mọi phiên cũ bị đăng xuất.",
    request: z.object({
      identifier: z.string().trim().min(3).max(120),
      code: z.string().trim().min(6).max(40),
      newPassword: z.string().min(6).max(100),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const generic = "Mã không đúng, đã hết hạn, đã dùng rồi, hoặc tài khoản không tồn tại. "
        + "Kiểm tra lại mã hoặc gửi yêu cầu tới quản trị viên.";
      const identifier = args.identifier.toLowerCase();
      if (!(await authAttemptAllowed(ctx, `reset-code:${identifier}`))) {
        return { ok: false, error: "Bạn thử quá nhiều lần. Chờ ít phút rồi thử lại nhé." };
      }
      const db = ctx.db<typeof schema>();
      const [byName] = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.username, identifier)).limit(1);
      const [byEmail] = byName ? [undefined] : await db.select().from(schema.accounts)
        .where(eq(schema.accounts.email, identifier)).limit(1);
      const account = byName ?? byEmail;
      if (!account) return { ok: false, error: generic };
      const codeRows = await db.select().from(schema.recoveryCodes)
        .where(eq(schema.recoveryCodes.accountId, account.id));
      const normalized = normalizeCode(args.code);
      let matched: typeof codeRows[number] | null = null;
      for (const row of codeRows) {
        if (row.usedAt || row.expiresAt.getTime() < Date.now() || row.attempts >= 5) continue;
        if ((await hashPassword(normalized, row.salt)) === row.codeHash) matched = row;
      }
      if (!matched) {
        for (const row of codeRows) {
          if (!row.usedAt && row.expiresAt.getTime() >= Date.now()) {
            await db.update(schema.recoveryCodes)
              .set({ attempts: row.attempts + 1 })
              .where(eq(schema.recoveryCodes.id, row.id));
          }
        }
        return { ok: false, error: generic };
      }
      const salt = randomHex(16);
      await db.update(schema.accounts)
        .set({ passwordHash: await hashPassword(args.newPassword, salt), salt })
        .where(eq(schema.accounts.id, account.id));
      // Mã đã dùng + mọi mã còn lại đều bị hủy; đăng xuất mọi phiên cũ.
      for (const row of codeRows) {
        await db.update(schema.recoveryCodes)
          .set({ usedAt: new Date() }).where(eq(schema.recoveryCodes.id, row.id));
      }
      await db.delete(schema.sessions).where(eq(schema.sessions.accountId, account.id));
      await db.update(schema.passwordResetRequests)
        .set({ status: "fulfilled", resolvedAt: new Date() })
        .where(and(
          eq(schema.passwordResetRequests.accountId, account.id),
          eq(schema.passwordResetRequests.status, "pending"),
        ));
      await audit(ctx, { id: null, username: "hệ thống" }, "password_reset_with_code",
        { id: account.id, username: account.username },
        matched.kind === "admin_reset" ? "Dùng mã admin cấp" : "Dùng mã khôi phục tự phục vụ");
      return { ok: true, error: null };
    },
  }),

  generateRecoveryCode: defineAction({
    description: "Tạo mã khôi phục mới cho tài khoản đang đăng nhập (xác nhận mật khẩu hiện tại); mã cũ bị hủy, mã mới hiện một lần.",
    request: z.object({
      token: z.string().min(1).max(200),
      currentPassword: z.string().min(1).max(100),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      recoveryCode: z.string().nullable(),
      expiresAt: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) {
        return { ok: false, error: "Phiên đăng nhập đã hết hạn.", recoveryCode: null, expiresAt: null };
      }
      if ((await hashPassword(args.currentPassword, account.salt)) !== account.passwordHash) {
        return { ok: false, error: "Mật khẩu hiện tại không đúng.", recoveryCode: null, expiresAt: null };
      }
      const { code, expiresAt } = await issueRecoveryCode(
        ctx, account.id, "recovery", 180 * 24 * 60 * 60 * 1000);
      await audit(ctx, { id: account.id, username: account.username }, "generate_recovery_code",
        { id: account.id, username: account.username });
      return { ok: true, error: null, recoveryCode: code, expiresAt: expiresAt.toISOString() };
    },
  }),

  changePassword: defineAction({
    description: "Đổi mật khẩu khi đang đăng nhập; các phiên đăng nhập khác bị đăng xuất.",
    request: z.object({
      token: z.string().min(1).max(200),
      currentPassword: z.string().min(1).max(100),
      newPassword: z.string().min(6).max(100),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
      if ((await hashPassword(args.currentPassword, account.salt)) !== account.passwordHash) {
        return { ok: false, error: "Mật khẩu hiện tại không đúng." };
      }
      if (args.newPassword === args.currentPassword) {
        return { ok: false, error: "Mật khẩu mới cần khác mật khẩu hiện tại." };
      }
      const db = ctx.db<typeof schema>();
      const salt = randomHex(16);
      await db.update(schema.accounts)
        .set({ passwordHash: await hashPassword(args.newPassword, salt), salt })
        .where(eq(schema.accounts.id, account.id));
      const keepHash = await sha256(args.token);
      const sessions = await db.select().from(schema.sessions)
        .where(eq(schema.sessions.accountId, account.id));
      for (const s of sessions) {
        if (s.tokenHash !== keepHash) {
          await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, s.tokenHash));
        }
      }
      await audit(ctx, { id: account.id, username: account.username }, "change_password",
        { id: account.id, username: account.username });
      return { ok: true, error: null };
    },
  }),

  /* ---------- Bàn nhậu xã hội 8 ghế ---------- */

  listSocialTables: defineAction({
    description: "Danh sách bàn 8 ghế đang mở để vào nhanh (chỉ người đã đăng nhập).",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      tables: z.array(z.object({
        code: z.string(), name: z.string(), occupancy: z.number(),
        hostName: z.string(), updatedAt: z.string(),
      })),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn.", tables: [] };
      const db = ctx.db<typeof schema>();
      const tables = await db.select().from(schema.socialTables)
        .where(eq(schema.socialTables.status, "open"))
        .orderBy(desc(schema.socialTables.updatedAt)).limit(20);
      const out = [];
      for (const table of tables) {
        const seats = await db.select().from(schema.socialTableSeats)
          .where(eq(schema.socialTableSeats.tableId, table.id));
        const hostSeat = seats.find((s) => s.accountId === table.hostAccountId);
        out.push({
          code: table.code, name: table.name, occupancy: seats.length,
          hostName: hostSeat?.displayName ?? "Chủ bàn",
          updatedAt: table.updatedAt.toISOString(),
        });
      }
      return { ok: true, error: null, tables: out };
    },
  }),

  createSocialTable: defineAction({
    description: "Mở bàn nhậu 8 ghế mới, nhận mã bàn để mời bạn bè vào cùng.",
    request: z.object({
      token: z.string().min(1).max(200),
      tableName: z.string().trim().min(1).max(48),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), code: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn.", code: null };
      const db = ctx.db<typeof schema>();
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = generateCode(1, 6);
        const existing = await findTableByCode(ctx, code);
        if (existing) continue;
        await db.insert(schema.socialTables).values({
          code, name: args.tableName, hostAccountId: account.id, status: "open",
        });
        return { ok: true, error: null, code };
      }
      return { ok: false, error: "Chưa mở được bàn, thử lại nhé.", code: null };
    },
  }),

  getSocialTable: defineAction({
    description: "Xem trạng thái bàn 8 ghế theo mã: ghế, chat, hóa đơn, hành động chung (client poll để đồng bộ).",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
    }),
    response: tableStateSchema,
    async handler(ctx, args): Promise<TableStateOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyTableState("Phiên đăng nhập đã hết hạn.");
      const table = await findTableByCode(ctx, args.code);
      if (!table) return emptyTableState("Không tìm thấy bàn với mã này. Kiểm tra lại mã mời nhé.");
      const seat = await mySeat(ctx, table.id, account.id);
      if (seat && table.status === "open") {
        await ctx.db<typeof schema>().update(schema.socialTableSeats)
          .set({ lastSeenAt: new Date() })
          .where(eq(schema.socialTableSeats.id, seat.id));
      }
      return loadTableState(ctx, table, account.id);
    },
  }),

  joinSocialTable: defineAction({
    description: "Ngồi vào một ghế trống của bàn 8 ghế với tên hiển thị, màu áo, số áo và đồ uống mở đầu.",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
      seatIndex: z.number().int().min(0).max(7),
      displayName: z.string().trim().min(1).max(24),
      avatarStyle: z.enum(["classic", "cap", "glasses", "star"]),
      shirtColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      backName: z.string().trim().max(16),
      shirtNumber: z.number().int().min(0).max(99),
      drink: z.enum(["beer", "spirits", "soft", "tea", "water"]),
    }),
    response: tableStateSchema,
    async handler(ctx, args): Promise<TableStateOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyTableState("Phiên đăng nhập đã hết hạn.");
      const table = await findTableByCode(ctx, args.code);
      if (!table) return emptyTableState("Không tìm thấy bàn với mã này. Kiểm tra lại mã mời nhé.");
      if (table.status !== "open") return emptyTableState("Bàn này đã đóng. Mở bàn mới hoặc nhập mã bàn khác nhé.");
      const db = ctx.db<typeof schema>();
      const identity = {
        displayName: args.displayName, avatarStyle: args.avatarStyle,
        shirtColor: args.shirtColor, backName: args.backName,
        shirtNumber: args.shirtNumber, drink: args.drink, lastSeenAt: new Date(),
      };
      const mine = await mySeat(ctx, table.id, account.id);
      const [occupant] = await db.select().from(schema.socialTableSeats)
        .where(and(
          eq(schema.socialTableSeats.tableId, table.id),
          eq(schema.socialTableSeats.seatIndex, args.seatIndex),
        )).limit(1);
      const occupantStale = !!occupant && occupant.accountId !== account.id
        && Date.now() - occupant.lastSeenAt.getTime() > 10 * 60 * 1000;
      if (occupant && occupant.accountId !== account.id && !occupantStale) {
        return { ...(await loadTableState(ctx, table, account.id)), ok: false, error: "Ghế này vừa có người ngồi. Chọn ghế trống đang sáng nhé." };
      }
      await leaveOtherTables(ctx, account.id, table.id);
      if (occupantStale && occupant) {
        await db.delete(schema.socialTableSeats).where(eq(schema.socialTableSeats.id, occupant.id));
        await addTableMessage(ctx, table.id, null, "Quán", "system",
          `${occupant.displayName} vắng lâu nên ghế được nhường cho khách mới.`);
      }
      if (mine) {
        await db.update(schema.socialTableSeats)
          .set({ ...identity, seatIndex: args.seatIndex })
          .where(eq(schema.socialTableSeats.id, mine.id));
        await addTableMessage(ctx, table.id, account.id, args.displayName, "system",
          `${args.displayName} chuyển sang ghế ${args.seatIndex + 1}, gọi ${DRINK_LABELS[args.drink] ?? args.drink} mở đầu.`);
      } else {
        await db.insert(schema.socialTableSeats).values({
          tableId: table.id, seatIndex: args.seatIndex, accountId: account.id,
          alcoholCount: args.drink === "beer" || args.drink === "spirits" ? 1 : 0,
          billK: args.drink === "beer" ? 35 : args.drink === "spirits" ? 45
            : args.drink === "soft" ? 18 : args.drink === "tea" ? 10 : 5,
          ...identity,
        });
        await addTableMessage(ctx, table.id, account.id, args.displayName, "system",
          `${args.displayName} ngồi ghế ${args.seatIndex + 1}, gọi ${DRINK_LABELS[args.drink] ?? args.drink} mở đầu.`);
      }
      await touchTable(ctx, table.id);
      const fresh = await findTableByCode(ctx, args.code);
      return loadTableState(ctx, fresh ?? table, account.id);
    },
  }),

  leaveSocialTable: defineAction({
    description: "Rời ghế ở bàn 8 ghế; chủ bàn rời thì quyền chủ chuyển cho người còn lại, bàn trống sẽ đóng.",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
      const table = await findTableByCode(ctx, args.code);
      if (!table) return { ok: false, error: "Không tìm thấy bàn." };
      const db = ctx.db<typeof schema>();
      const seat = await mySeat(ctx, table.id, account.id);
      if (seat) {
        await db.delete(schema.socialTableSeats).where(eq(schema.socialTableSeats.id, seat.id));
        await addTableMessage(ctx, table.id, null, "Quán", "system",
          `${seat.displayName} đã rời bàn. Hẹn gặp lại!`);
      }
      const remaining = await db.select().from(schema.socialTableSeats)
        .where(eq(schema.socialTableSeats.tableId, table.id));
      if (remaining.length === 0) {
        await stopSocialMusicForTable(ctx, table.id, account.id);
        await touchTable(ctx, table.id, { status: "closed" });
      } else if (table.hostAccountId === account.id) {
        const next = remaining[0];
        if (next) await touchTable(ctx, table.id, { hostAccountId: next.accountId });
      } else {
        await touchTable(ctx, table.id);
      }
      return { ok: true, error: null };
    },
  }),

  closeSocialTable: defineAction({
    description: "Chủ bàn (hoặc admin) đóng bàn 8 ghế cho cả nhóm.",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
      const table = await findTableByCode(ctx, args.code);
      if (!table) return { ok: false, error: "Không tìm thấy bàn." };
      if (table.hostAccountId !== account.id && account.role !== "admin") {
        return { ok: false, error: "Chỉ chủ bàn mới đóng được bàn này." };
      }
      const db = ctx.db<typeof schema>();
      await addTableMessage(ctx, table.id, null, "Quán", "system",
        "Chủ bàn đã đóng bàn. Cảm ơn cả nhóm, nhớ gọi xe về an toàn nhé!");
      await stopSocialMusicForTable(ctx, table.id, account.id);
      await db.delete(schema.socialTableSeats)
        .where(eq(schema.socialTableSeats.tableId, table.id));
      await touchTable(ctx, table.id, { status: "closed" });
      if (account.role === "admin" && table.hostAccountId !== account.id) {
        await audit(ctx, { id: account.id, username: account.username }, "admin_close_social_table",
          null, `Bàn ${table.code} (${table.name})`);
      }
      return { ok: true, error: null };
    },
  }),

  sendSocialMessage: defineAction({
    description: "Gửi chat hoặc câu nói nhanh vào bàn 8 ghế (chỉ người đang ngồi ở bàn).",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
      text: z.string().trim().min(1).max(240),
      kind: z.enum(["chat", "quick"]),
    }),
    response: tableStateSchema,
    async handler(ctx, args): Promise<TableStateOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyTableState("Phiên đăng nhập đã hết hạn.");
      const table = await findTableByCode(ctx, args.code);
      if (!table || table.status !== "open") return emptyTableState("Bàn không còn mở.");
      const seat = await mySeat(ctx, table.id, account.id);
      if (!seat) return emptyTableState("Bạn cần ngồi vào một ghế trước khi chat.");
      const text = args.kind === "quick"
        ? (QUICK_PHRASES.includes(args.text) ? args.text : null)
        : args.text;
      if (!text) return emptyTableState("Câu nói nhanh không hợp lệ.");
      await addTableMessage(ctx, table.id, account.id, seat.displayName, args.kind, text);
      await ctx.db<typeof schema>().update(schema.socialTableSeats)
        .set({ lastSeenAt: new Date() }).where(eq(schema.socialTableSeats.id, seat.id));
      await touchTable(ctx, table.id);
      return loadTableState(ctx, table, account.id);
    },
  }),

  socialTableAction: defineAction({
    description: "Hành động chung ở bàn 8 ghế: gọi món, rót, cụng ly DÔ, nhấp, cạn, quay chai, mini-game, uống nước/từ chối, tính tiền.",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
      action: z.enum(["order", "pour", "cheers", "sip", "finish", "spin", "game", "water", "refuse", "pay"]),
      itemId: z.string().max(32).optional(),
    }),
    response: tableStateSchema.extend({
      notice: z.string().nullable(),
      paidK: z.number(),
    }),
    async handler(ctx, args) {
      const fail = (error: string) => ({ ...emptyTableState(error), notice: null, paidK: 0 });
      const account = await accountForToken(ctx, args.token);
      if (!account) return fail("Phiên đăng nhập đã hết hạn.");
      const table = await findTableByCode(ctx, args.code);
      if (!table || table.status !== "open") return fail("Bàn không còn mở.");
      const db = ctx.db<typeof schema>();
      const seat = await mySeat(ctx, table.id, account.id);
      if (!seat) return fail("Bạn cần ngồi vào một ghế trước.");
      const name = seat.displayName;
      let notice: string | null = null;
      let paidK = 0;
      let actionText = "";
      const patchSeat = async (patch: Partial<typeof schema.socialTableSeats.$inferInsert>) => {
        await db.update(schema.socialTableSeats)
          .set({ ...patch, lastSeenAt: new Date() })
          .where(eq(schema.socialTableSeats.id, seat.id));
      };

      switch (args.action) {
        case "order": {
          const item = args.itemId ? SOCIAL_MENU[args.itemId] : undefined;
          if (!item) return fail("Món không có trong thực đơn bàn.");
          if (item.alcohol && seat.alcoholCount >= 3) {
            notice = "Quán nhắc khéo: 3 ly có cồn là đủ vui rồi. Thêm nước lọc/trà đá nhé — đã uống thì không lái xe.";
            actionText = `${name} được quán nhắc dừng đồ có cồn, gợi ý nước lọc.`;
            break;
          }
          await patchSeat({
            billK: seat.billK + item.price,
            alcoholCount: seat.alcoholCount + (item.alcohol ? 1 : 0),
          });
          actionText = `${name} gọi ${item.name} (${item.price}k). Linh: “À, có ngay!”`;
          notice = item.alcohol && seat.alcoholCount + 1 >= 2
            ? `Bạn đã có ${seat.alcoholCount + 1} ly có cồn ở bàn này. Uống chậm, ăn kèm món, và nhớ gọi xe về nhé.`
            : `Đã gọi ${item.name}. Hóa đơn của bạn: ${seat.billK + item.price}k.`;
          break;
        }
        case "pour": {
          if (seat.alcoholCount >= 3) {
            notice = "Ly đã đủ rồi — quán rót nước lọc thay nhé.";
            actionText = `${name} xin rót thêm, quán gợi ý nước lọc cho tỉnh táo.`;
          } else {
            actionText = `${name} rót thêm cho cả bàn, đá kêu leng keng.`;
            notice = "Đã rót thêm. Nhớ ăn kèm mồi và uống có chừng mực.";
          }
          await patchSeat({});
          break;
        }
        case "cheers": {
          await touchTable(ctx, table.id, { cheersCount: table.cheersCount + 1 });
          actionText = `${name} nâng ly: “DÔ! Một hai ba… DÔ!” Cả bàn cụng ly.`;
          notice = "DÔ! Cụng ly cùng cả bàn.";
          await patchSeat({});
          break;
        }
        case "sip":
          actionText = `${name} nhấp một ngụm nhỏ, gắp miếng mồi.`;
          await patchSeat({});
          break;
        case "finish":
          actionText = seat.alcoholCount >= 2
            ? `${name} cạn ly rồi xin nước lọc. Quán nhắc: đã uống thì gọi xe về nhé!`
            : `${name} cạn ly trong tiếng vỗ tay của cả bàn.`;
          notice = seat.alcoholCount >= 2
            ? "Bạn đã uống vài ly — dừng tại đây, uống nước và gọi xe về là đẹp nhất."
            : null;
          await patchSeat({});
          break;
        case "spin": {
          const seats = await db.select().from(schema.socialTableSeats)
            .where(eq(schema.socialTableSeats.tableId, table.id));
          const target = seats[Math.floor(Math.random() * seats.length)] ?? seat;
          await touchTable(ctx, table.id, { spinSeat: target.seatIndex });
          actionText = `${name} quay chai… chai dừng ở ghế ${target.seatIndex + 1} của ${target.displayName}! ${target.displayName} chọn: kể chuyện vui, hát một câu, hoặc uống nước lọc.`;
          notice = `Chai chỉ vào ${target.displayName} (ghế ${target.seatIndex + 1}).`;
          await patchSeat({});
          break;
        }
        case "game": {
          const roll = 1 + Math.floor(Math.random() * 6);
          const roll2 = 1 + Math.floor(Math.random() * 6);
          actionText = `${name} tung xúc xắc mini-game: ${roll} + ${roll2} = ${roll + roll2} điểm. ${roll + roll2 >= 9 ? "Điểm cao, cả bàn ồ lên!" : "Chưa may lắm, ván sau gỡ nhé!"}`;
          notice = `Xúc xắc: ${roll} + ${roll2} = ${roll + roll2} điểm.`;
          await patchSeat({});
          break;
        }
        case "water":
          await patchSeat({ billK: seat.billK + 5 });
          actionText = `${name} gọi nước lọc uống cho tỉnh táo. Cả bàn khen nhậu văn minh!`;
          notice = "Nước lọc đã lên bàn (+5k). Tỉnh táo là phong độ nhất.";
          break;
        case "refuse":
          actionText = `${name} mỉm cười: “Mình dừng tại đây, uống trà đá thôi.” Cả bàn tôn trọng lựa chọn.`;
          notice = "Từ chối khéo, giữ vui bền. Quán luôn có trà đá/nước lọc sẵn sàng.";
          await patchSeat({});
          break;
        case "pay": {
          paidK = seat.billK;
          await patchSeat({ billK: 0 });
          actionText = paidK > 0
            ? `${name} tính tiền phần của mình: ${paidK}k. Linh cảm ơn và nhắc gọi xe về an toàn.`
            : `${name} kiểm tra hóa đơn: chưa có khoản nào cần trả.`;
          notice = paidK > 0 ? `Đã tính ${paidK}k phần của bạn.` : "Hóa đơn của bạn đang trống.";
          break;
        }
      }
      await addTableMessage(ctx, table.id, account.id, name, "action", actionText);
      const fresh = await findTableByCode(ctx, args.code);
      if (fresh) {
        await touchTable(ctx, table.id, { lastAction: actionText, lastActionBy: name, lastActionAt: new Date() });
      }
      const finalTable = (await findTableByCode(ctx, args.code)) ?? table;
      return { ...(await loadTableState(ctx, finalTable, account.id)), notice, paidK };
    },
  }),

  /* ---------- Nhạc YouTube: playlist của chủ quán ---------- */

  getMusicLibrary: defineAction({
    description: "Lấy playlist nhạc YouTube và lựa chọn nhạc nền quán của tài khoản chủ quán.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      return loadMusicLibrary(ctx, account.id);
    },
  }),

  createMusicPlaylist: defineAction({
    description: "Chủ quán tạo một playlist nhạc YouTube mới có tên riêng.",
    request: z.object({
      token: z.string().min(1).max(200),
      playlistName: z.string().trim().min(1).max(64),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      if (!await rateLimitAllowed(ctx, `music:edit:${account.id}`, 120, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bạn thao tác playlist quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.musicPlaylists)
        .where(and(
          eq(schema.musicPlaylists.ownerAccountId, account.id),
          eq(schema.musicPlaylists.isGlobal, 0),
        ));
      if (existing.length >= MUSIC_MAX_PLAYLISTS) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: `Mỗi chủ quán lưu tối đa ${MUSIC_MAX_PLAYLISTS} playlist. Hãy xóa playlist không dùng trước.` };
      }
      const name = sanitizeMusicText(args.playlistName, 64);
      if (!name) return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Đặt tên playlist trước nhé." };
      await db.insert(schema.musicPlaylists).values({ ownerAccountId: account.id, name });
      const [created] = await db.select().from(schema.musicPlaylists)
        .where(eq(schema.musicPlaylists.ownerAccountId, account.id))
        .orderBy(desc(schema.musicPlaylists.id)).limit(1);
      const settings = await ensureMusicSettings(ctx, account.id);
      if (created && !settings.activePlaylistId) {
        await db.update(schema.musicAccountSettings)
          .set({ activePlaylistId: created.id, updatedAt: new Date() })
          .where(eq(schema.musicAccountSettings.accountId, account.id));
      }
      return loadMusicLibrary(ctx, account.id, `Đã tạo playlist “${name}”. Dán link YouTube để thêm bài.`);
    },
  }),

  renameMusicPlaylist: defineAction({
    description: "Chủ quán đổi tên một playlist nhạc YouTube của mình.",
    request: z.object({
      token: z.string().min(1).max(200),
      playlistId: z.number().int().min(1),
      playlistName: z.string().trim().min(1).max(64),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      const playlist = await ownedMusicPlaylist(ctx, account.id, args.playlistId);
      if (!playlist) return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Không tìm thấy playlist của bạn." };
      if (!await rateLimitAllowed(ctx, `music:edit:${account.id}`, 120, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bạn thao tác playlist quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const name = sanitizeMusicText(args.playlistName, 64);
      await ctx.db<typeof schema>().update(schema.musicPlaylists)
        .set({ name, updatedAt: new Date() })
        .where(eq(schema.musicPlaylists.id, playlist.id));
      return loadMusicLibrary(ctx, account.id, `Đã đổi tên playlist thành “${name}”.`);
    },
  }),

  deleteMusicPlaylist: defineAction({
    description: "Chủ quán xóa một playlist nhạc YouTube và gỡ khỏi quán/bàn đang dùng playlist đó.",
    request: z.object({
      token: z.string().min(1).max(200),
      playlistId: z.number().int().min(1),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      const playlist = await ownedMusicPlaylist(ctx, account.id, args.playlistId);
      if (!playlist) return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Không tìm thấy playlist của bạn." };
      if (!await rateLimitAllowed(ctx, `music:edit:${account.id}`, 120, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bạn thao tác playlist quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const db = ctx.db<typeof schema>();
      const items = await musicItemsForPlaylist(ctx, playlist.id);
      const itemIds = new Set(items.map((item) => item.id));
      const settings = await ensureMusicSettings(ctx, account.id);
      if (settings.activePlaylistId === playlist.id
        || (settings.currentItemId !== null && itemIds.has(settings.currentItemId))) {
        await db.update(schema.musicAccountSettings).set({
          activePlaylistId: settings.activePlaylistId === playlist.id ? null : settings.activePlaylistId,
          currentItemId: settings.currentItemId !== null && itemIds.has(settings.currentItemId)
            ? null : settings.currentItemId,
          source: settings.activePlaylistId === playlist.id ? "builtin" : settings.source,
          updatedAt: new Date(),
        }).where(eq(schema.musicAccountSettings.accountId, account.id));
      }
      const tableStates = await db.select().from(schema.socialTableMusic)
        .where(eq(schema.socialTableMusic.playlistId, playlist.id));
      for (const state of tableStates) {
        await upsertSocialMusic(ctx, state.tableId, account.id, {
          playlistId: null, currentItemId: null, playing: 0, positionMs: 0, startedAt: null,
          currentVideoId: null, currentTitle: null, currentChannel: null,
          currentThumbnailBlobKey: null, playlistIndex: null, durationSeconds: null,
        });
      }
      await db.delete(schema.musicPlaylistItems)
        .where(eq(schema.musicPlaylistItems.playlistId, playlist.id));
      await db.delete(schema.musicPlaylists)
        .where(eq(schema.musicPlaylists.id, playlist.id));
      return loadMusicLibrary(ctx, account.id, `Đã xóa playlist “${playlist.name}”.`);
    },
  }),

  addMusicItems: defineAction({
    description: "Chủ quán dán một hoặc nhiều link/ID YouTube để thêm video hoặc cả playlist vào hàng đợi.",
    request: z.object({
      token: z.string().min(1).max(200),
      playlistId: z.number().int().min(1),
      input: z.string().trim().min(1).max(12000),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      const playlist = await ownedMusicPlaylist(ctx, account.id, args.playlistId);
      if (!playlist) return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Không tìm thấy playlist của bạn." };
      if (!await rateLimitAllowed(ctx, `music:add:${account.id}`, 30, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bạn thêm nhạc quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const result = await addItemsToPlaylist(ctx, playlist, args.input);
      if (!result.ok) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: result.error };
      }
      return loadMusicLibrary(ctx, account.id, result.notice);
    },
  }),

  removeMusicItem: defineAction({
    description: "Chủ quán xóa một video/playlist khỏi hàng đợi nhạc của mình.",
    request: z.object({
      token: z.string().min(1).max(200),
      itemId: z.number().int().min(1),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      const owned = await ownedMusicItem(ctx, account.id, args.itemId);
      if (!owned) return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Không tìm thấy bài trong playlist của bạn." };
      if (!await rateLimitAllowed(ctx, `music:edit:${account.id}`, 120, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bạn thao tác playlist quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const db = ctx.db<typeof schema>();
      const settings = await ensureMusicSettings(ctx, account.id);
      if (settings.currentItemId === owned.item.id) {
        await db.update(schema.musicAccountSettings)
          .set({ currentItemId: null, updatedAt: new Date() })
          .where(eq(schema.musicAccountSettings.accountId, account.id));
      }
      const tableStates = await db.select().from(schema.socialTableMusic)
        .where(eq(schema.socialTableMusic.currentItemId, owned.item.id));
      for (const state of tableStates) {
        await upsertSocialMusic(ctx, state.tableId, account.id, {
          currentItemId: null, playing: 0, positionMs: 0, startedAt: null,
          currentVideoId: null, currentTitle: null, currentChannel: null,
          currentThumbnailBlobKey: null, playlistIndex: null, durationSeconds: null,
        });
      }
      await db.delete(schema.musicPlaylistItems)
        .where(eq(schema.musicPlaylistItems.id, owned.item.id));
      await normalizeMusicPositions(ctx, owned.playlist.id);
      return loadMusicLibrary(ctx, account.id, `Đã xóa “${owned.item.title}” khỏi hàng đợi.`);
    },
  }),

  moveMusicItem: defineAction({
    description: "Chủ quán đưa một bài trong playlist lên hoặc xuống một vị trí.",
    request: z.object({
      token: z.string().min(1).max(200),
      itemId: z.number().int().min(1),
      direction: z.enum(["up", "down"]),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      const owned = await ownedMusicItem(ctx, account.id, args.itemId);
      if (!owned) return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Không tìm thấy bài trong playlist của bạn." };
      if (!await rateLimitAllowed(ctx, `music:edit:${account.id}`, 180, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bạn sắp xếp nhạc quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const items = await musicItemsForPlaylist(ctx, owned.playlist.id);
      const index = items.findIndex((item) => item.id === owned.item.id);
      const targetIndex = index + (args.direction === "up" ? -1 : 1);
      if (index < 0 || targetIndex < 0 || targetIndex >= items.length) {
        return loadMusicLibrary(ctx, account.id, "Bài này đã ở đầu/cuối hàng đợi.");
      }
      const reordered = [...items];
      const [moved] = reordered.splice(index, 1);
      if (moved) reordered.splice(targetIndex, 0, moved);
      const db = ctx.db<typeof schema>();
      for (let i = 0; i < reordered.length; i++) {
        const item = reordered[i];
        if (item) {
          await db.update(schema.musicPlaylistItems)
            .set({ position: i, updatedAt: new Date() })
            .where(eq(schema.musicPlaylistItems.id, item.id));
        }
      }
      await db.update(schema.musicPlaylists).set({ updatedAt: new Date() })
        .where(eq(schema.musicPlaylists.id, owned.playlist.id));
      return loadMusicLibrary(ctx, account.id, `Đã đưa “${owned.item.title}” ${args.direction === "up" ? "lên" : "xuống"} một vị trí.`);
    },
  }),

  reorderMusicItems: defineAction({
    description: "Chủ quán kéo thả để sắp xếp lại toàn bộ thứ tự bài trong playlist.",
    request: z.object({
      token: z.string().min(1).max(200),
      playlistId: z.number().int().min(1),
      orderedItemIds: z.array(z.number().int().min(1)).max(MUSIC_MAX_ITEMS_PER_PLAYLIST),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      const playlist = await ownedMusicPlaylist(ctx, account.id, args.playlistId);
      if (!playlist) return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Không tìm thấy playlist của bạn." };
      if (!await rateLimitAllowed(ctx, `music:edit:${account.id}`, 180, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bạn sắp xếp nhạc quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const items = await musicItemsForPlaylist(ctx, playlist.id);
      const currentIds = new Set(items.map((item) => item.id));
      const uniqueOrdered = new Set(args.orderedItemIds);
      if (args.orderedItemIds.length !== items.length
        || uniqueOrdered.size !== items.length
        || args.orderedItemIds.some((id) => !currentIds.has(id))) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Thứ tự bài không khớp hàng đợi hiện tại. Hãy tải lại playlist rồi kéo lại nhé." };
      }
      const db = ctx.db<typeof schema>();
      for (let i = 0; i < args.orderedItemIds.length; i++) {
        const itemId = args.orderedItemIds[i];
        if (itemId) {
          await db.update(schema.musicPlaylistItems)
            .set({ position: i, updatedAt: new Date() })
            .where(eq(schema.musicPlaylistItems.id, itemId));
        }
      }
      await db.update(schema.musicPlaylists).set({ updatedAt: new Date() })
        .where(eq(schema.musicPlaylists.id, playlist.id));
      return loadMusicLibrary(ctx, account.id, "Đã lưu thứ tự hàng đợi mới.");
    },
  }),

  clearMusicPlaylist: defineAction({
    description: "Chủ quán xóa toàn bộ bài trong một playlist nhưng giữ lại tên playlist.",
    request: z.object({
      token: z.string().min(1).max(200),
      playlistId: z.number().int().min(1),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      const playlist = await ownedMusicPlaylist(ctx, account.id, args.playlistId);
      if (!playlist) return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Không tìm thấy playlist của bạn." };
      if (!await rateLimitAllowed(ctx, `music:edit:${account.id}`, 120, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bạn thao tác playlist quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const db = ctx.db<typeof schema>();
      const items = await musicItemsForPlaylist(ctx, playlist.id);
      const itemIds = new Set(items.map((item) => item.id));
      const settings = await ensureMusicSettings(ctx, account.id);
      if (settings.currentItemId !== null && itemIds.has(settings.currentItemId)) {
        await db.update(schema.musicAccountSettings)
          .set({ currentItemId: null, updatedAt: new Date() })
          .where(eq(schema.musicAccountSettings.accountId, account.id));
      }
      const tableStates = await db.select().from(schema.socialTableMusic)
        .where(eq(schema.socialTableMusic.playlistId, playlist.id));
      for (const state of tableStates) {
        await upsertSocialMusic(ctx, state.tableId, account.id, {
          currentItemId: null, playing: 0, positionMs: 0, startedAt: null,
          currentVideoId: null, currentTitle: null, currentChannel: null,
          currentThumbnailBlobKey: null, playlistIndex: null, durationSeconds: null,
        });
      }
      await db.delete(schema.musicPlaylistItems)
        .where(eq(schema.musicPlaylistItems.playlistId, playlist.id));
      await db.update(schema.musicPlaylists).set({ updatedAt: new Date() })
        .where(eq(schema.musicPlaylists.id, playlist.id));
      return loadMusicLibrary(ctx, account.id, `Đã xóa toàn bộ bài trong “${playlist.name}”.`);
    },
  }),

  setMusicSettings: defineAction({
    description: "Chủ quán chọn nhạc có sẵn hoặc YouTube, playlist đang dùng, bài hiện tại, trộn/lặp và âm lượng.",
    request: z.object({
      token: z.string().min(1).max(200),
      source: z.enum(["builtin", "youtube"]).optional(),
      activePlaylistId: z.number().int().min(1).nullable().optional(),
      currentItemId: z.number().int().min(1).nullable().optional(),
      shuffle: z.boolean().optional(),
      repeatMode: z.enum(["off", "one", "all"]).optional(),
      volume: z.number().int().min(0).max(100).optional(),
      muted: z.boolean().optional(),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      if (!await rateLimitAllowed(ctx, `music:settings:${account.id}`, 360, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bạn chỉnh nhạc quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const settings = await ensureMusicSettings(ctx, account.id);
      let activePlaylistId = args.activePlaylistId === undefined
        ? settings.activePlaylistId : args.activePlaylistId;
      let currentItemId = args.currentItemId === undefined
        ? settings.currentItemId : args.currentItemId;
      if (activePlaylistId !== null && !await ownedMusicPlaylist(ctx, account.id, activePlaylistId)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Playlist đang chọn không thuộc tài khoản của bạn." };
      }
      if (currentItemId !== null) {
        const owned = await ownedMusicItem(ctx, account.id, currentItemId);
        if (!owned) {
          return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Bài đang chọn không thuộc playlist của bạn." };
        }
        if (activePlaylistId === null) activePlaylistId = owned.playlist.id;
        if (owned.playlist.id !== activePlaylistId) currentItemId = null;
      }
      if (args.source === "youtube" && activePlaylistId === null) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Hãy tạo/chọn một playlist YouTube trước khi bật nhạc YouTube cho quán." };
      }
      await ctx.db<typeof schema>().update(schema.musicAccountSettings).set({
        source: args.source ?? settings.source,
        activePlaylistId,
        currentItemId,
        shuffle: args.shuffle === undefined ? settings.shuffle : args.shuffle ? 1 : 0,
        repeatMode: args.repeatMode ?? settings.repeatMode,
        volume: args.volume ?? settings.volume,
        muted: args.muted === undefined ? settings.muted : args.muted ? 1 : 0,
        updatedAt: new Date(),
      }).where(eq(schema.musicAccountSettings.accountId, account.id));
      return loadMusicLibrary(ctx, account.id);
    },
  }),

  reportMusicItemPlayback: defineAction({
    description: "Ghi nhận kết quả phát một bài của chủ quán: phát được, lỗi nhúng/riêng tư, tên kênh và thời lượng từ player.",
    request: z.object({
      token: z.string().min(1).max(200),
      itemId: z.number().int().min(1),
      status: z.enum(["playable", "error"]),
      errorCode: z.number().int().min(0).max(999).optional(),
      title: z.string().trim().max(180).optional(),
      channelName: z.string().trim().max(120).optional(),
      durationSeconds: z.number().min(0).max(86400).optional(),
    }),
    response: musicLibraryResponse,
    async handler(ctx, args): Promise<MusicLibraryOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyMusicLibrary("Phiên đăng nhập đã hết hạn.");
      const owned = await ownedMusicItem(ctx, account.id, args.itemId);
      if (!owned) return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Không tìm thấy bài trong playlist của bạn." };
      if (!await rateLimitAllowed(ctx, `music:report:${account.id}`, 240, 10 * 60 * 1000)) {
        return { ...(await loadMusicLibrary(ctx, account.id)), ok: false, error: "Báo cáo phát nhạc quá nhanh." };
      }
      const patch: Partial<typeof schema.musicPlaylistItems.$inferInsert> = {
        playbackStatus: args.status,
        errorMessage: args.status === "error" ? youtubeErrorMessage(args.errorCode ?? 0) : null,
        updatedAt: new Date(),
      };
      if (owned.item.kind === "video" && args.title) patch.title = sanitizeMusicText(args.title, 180);
      if (owned.item.kind === "video" && args.channelName) {
        patch.channelName = sanitizeMusicText(args.channelName, 120);
      }
      if (owned.item.kind === "video" && args.durationSeconds && args.durationSeconds > 0) {
        patch.durationSeconds = Math.round(args.durationSeconds);
      }
      await ctx.db<typeof schema>().update(schema.musicPlaylistItems).set(patch)
        .where(eq(schema.musicPlaylistItems.id, owned.item.id));
      return loadMusicLibrary(ctx, account.id,
        args.status === "error" ? `Đã đánh dấu lỗi: ${youtubeErrorMessage(args.errorCode ?? 0)}` : null);
    },
  }),

  /* ---------- Nhạc YouTube đồng bộ ở bàn 8 ghế ---------- */

  getSocialTableMusic: defineAction({
    description: "Xem playlist, bài đang phát, vị trí đồng bộ và yêu cầu bài của bàn 8 ghế (chỉ người đang ngồi).",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
    }),
    response: socialMusicResponse,
    async handler(ctx, args): Promise<SocialMusicOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptySocialMusic("Phiên đăng nhập đã hết hạn.");
      const table = await findTableByCode(ctx, args.code);
      if (!table || table.status !== "open") return emptySocialMusic("Bàn không còn mở.");
      const seat = await mySeat(ctx, table.id, account.id);
      if (!seat) return emptySocialMusic("Bạn cần ngồi vào một ghế để nghe nhạc cùng bàn.");
      return loadSocialMusic(ctx, table, account.id);
    },
  }),

  setSocialTableMusicPlaylist: defineAction({
    description: "Chủ bàn chọn playlist YouTube của mình làm nhạc chung cho bàn 8 ghế.",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
      playlistId: z.number().int().min(1).nullable(),
    }),
    response: socialMusicResponse,
    async handler(ctx, args): Promise<SocialMusicOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptySocialMusic("Phiên đăng nhập đã hết hạn.");
      const table = await findTableByCode(ctx, args.code);
      if (!table || table.status !== "open") return emptySocialMusic("Bàn không còn mở.");
      const seat = await mySeat(ctx, table.id, account.id);
      if (!seat) return emptySocialMusic("Bạn cần ngồi vào một ghế trước.");
      if (table.hostAccountId !== account.id) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Chỉ chủ bàn mới chọn được playlist nhạc chung." };
      }
      if (!await rateLimitAllowed(ctx, `music:control:${account.id}:${table.id}`, 360, 10 * 60 * 1000)) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Bạn điều khiển nhạc quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      let playlist: MusicPlaylistRow | null = null;
      if (args.playlistId !== null) {
        playlist = await ownedMusicPlaylist(ctx, account.id, args.playlistId);
        if (!playlist) {
          return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Playlist này không thuộc tài khoản chủ bàn." };
        }
      }
      const items = playlist ? await musicItemsForPlaylist(ctx, playlist.id) : [];
      const first = items.find((item) => item.playbackStatus !== "error") ?? null;
      await upsertSocialMusic(ctx, table.id, account.id, {
        playlistId: playlist?.id ?? null,
        currentItemId: first?.id ?? null,
        playing: 0,
        positionMs: 0,
        startedAt: null,
        currentVideoId: first?.kind === "video" ? first.youtubeId : null,
        currentTitle: first?.title ?? null,
        currentChannel: first?.channelName ?? null,
        currentThumbnailBlobKey: first?.thumbnailBlobKey ?? null,
        playlistIndex: first?.kind === "playlist" ? 0 : null,
        durationSeconds: first?.durationSeconds ?? null,
      });
      await addTableMessage(ctx, table.id, account.id, seat.displayName, "system",
        playlist ? `${seat.displayName} đã chọn playlist “${playlist.name}” cho bàn.` : `${seat.displayName} đã tắt playlist nhạc chung của bàn.`);
      await touchTable(ctx, table.id);
      return loadSocialMusic(ctx, table, account.id,
        playlist ? `Đã chọn playlist “${playlist.name}” cho cả bàn.` : "Đã gỡ playlist khỏi bàn.");
    },
  }),

  controlSocialTableMusic: defineAction({
    description: "Chủ bàn điều khiển nhạc chung: phát/dừng/tua/chuyển bài/trộn/lặp và báo vị trí để khách đồng bộ.",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
      action: z.enum(["play", "pause", "seek", "next", "previous", "select", "shuffle", "repeat", "report", "ended", "error"]),
      itemId: z.number().int().min(1).optional(),
      positionSeconds: z.number().min(0).max(86400).optional(),
      playing: z.boolean().optional(),
      shuffle: z.boolean().optional(),
      repeatMode: z.enum(["off", "one", "all"]).optional(),
      errorCode: z.number().int().min(0).max(999).optional(),
      currentVideoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/).nullable().optional(),
      currentTitle: z.string().trim().max(180).nullable().optional(),
      currentChannel: z.string().trim().max(120).nullable().optional(),
      playlistIndex: z.number().int().min(0).max(10000).nullable().optional(),
      durationSeconds: z.number().min(0).max(86400).nullable().optional(),
    }),
    response: socialMusicResponse,
    async handler(ctx, args): Promise<SocialMusicOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptySocialMusic("Phiên đăng nhập đã hết hạn.");
      const table = await findTableByCode(ctx, args.code);
      if (!table || table.status !== "open") return emptySocialMusic("Bàn không còn mở.");
      const seat = await mySeat(ctx, table.id, account.id);
      if (!seat) return emptySocialMusic("Bạn cần ngồi vào một ghế trước.");
      if (table.hostAccountId !== account.id) {
        return {
          ...(await loadSocialMusic(ctx, table, account.id)), ok: false,
          error: "Chỉ chủ bàn mới điều khiển nhạc chung. Bạn vẫn chỉnh được âm lượng/tắt tiếng trên máy của mình.",
        };
      }
      if (!await rateLimitAllowed(ctx, `music:control:${account.id}:${table.id}`, 420, 10 * 60 * 1000)) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Bạn điều khiển nhạc quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const row = await socialMusicRow(ctx, table.id);
      const playlist = row?.playlistId ? await musicPlaylistById(ctx, row.playlistId) : null;
      if (!playlist) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Chủ bàn chưa chọn playlist nhạc cho bàn." };
      }
      let items = await musicItemsForPlaylist(ctx, playlist.id);
      const currentItem = items.find((item) => item.id === row?.currentItemId) ?? null;
      const now = new Date();
      let notice: string | null = null;

      const selectItem = async (item: MusicItemRow | null, playing: boolean, positionSeconds = 0) => {
        await upsertSocialMusic(ctx, table.id, account.id, {
          playlistId: playlist.id,
          currentItemId: item?.id ?? null,
          playing: playing && item ? 1 : 0,
          positionMs: Math.round(Math.max(0, positionSeconds) * 1000),
          startedAt: playing && item ? now : null,
          currentVideoId: item?.kind === "video" ? item.youtubeId : null,
          currentTitle: item?.title ?? null,
          currentChannel: item?.channelName ?? null,
          currentThumbnailBlobKey: item?.thumbnailBlobKey ?? null,
          playlistIndex: item?.kind === "playlist" ? 0 : null,
          durationSeconds: item?.durationSeconds ?? null,
        });
      };

      if (args.action === "select") {
        const item = items.find((candidate) => candidate.id === args.itemId) ?? null;
        if (!item) {
          return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Bài này không nằm trong playlist của bàn." };
        }
        await selectItem(item, args.playing ?? true, args.positionSeconds ?? 0);
        notice = `Đang phát “${item.title}” cho cả bàn.`;
      } else if (args.action === "next" || args.action === "previous" || args.action === "ended" || args.action === "error") {
        if (args.action === "error" && currentItem) {
          const message = youtubeErrorMessage(args.errorCode ?? 0);
          await ctx.db<typeof schema>().update(schema.musicPlaylistItems).set({
            playbackStatus: "error", errorMessage: message, updatedAt: now,
          }).where(eq(schema.musicPlaylistItems.id, currentItem.id));
          items = await musicItemsForPlaylist(ctx, playlist.id);
          notice = `Đã bỏ qua “${currentItem.title}”: ${message}`;
        }
        const direction = args.action === "previous" ? -1 : 1;
        const reason = args.action === "ended" ? "ended" : args.action === "error" ? "error" : "manual";
        const next = chooseNextMusicItem(
          items, row?.currentItemId ?? null, direction,
          row?.shuffle === 1, row?.repeatMode ?? "off", reason,
        );
        if (!next) {
          await selectItem(currentItem, false, 0);
          notice = notice ?? (items.every((item) => item.playbackStatus === "error")
            ? "Tất cả bài trong playlist đều đang lỗi hoặc không cho nhúng. Chủ bàn hãy thêm bài khác."
            : "Đã hết hàng đợi nhạc của bàn.");
        } else {
          await selectItem(next, true, 0);
          notice = notice ? `${notice} Chuyển sang “${next.title}”.` : `Đang phát “${next.title}” cho cả bàn.`;
        }
      } else if (args.action === "shuffle") {
        await upsertSocialMusic(ctx, table.id, account.id, {
          shuffle: args.shuffle ? 1 : 0,
          positionMs: Math.round(socialMusicPositionSeconds(row) * 1000),
          startedAt: row?.playing === 1 ? now : null,
        });
        notice = args.shuffle ? "Đã bật trộn bài cho cả bàn." : "Đã tắt trộn bài.";
      } else if (args.action === "repeat") {
        await upsertSocialMusic(ctx, table.id, account.id, {
          repeatMode: args.repeatMode ?? "off",
          positionMs: Math.round(socialMusicPositionSeconds(row) * 1000),
          startedAt: row?.playing === 1 ? now : null,
        });
        notice = args.repeatMode === "one" ? "Đã bật lặp một bài."
          : args.repeatMode === "all" ? "Đã bật lặp toàn bộ playlist." : "Đã tắt lặp nhạc.";
      } else {
        // play / pause / seek / report
        let item = currentItem;
        if (!item && args.action === "play") {
          item = items.find((candidate) => candidate.playbackStatus !== "error") ?? null;
          if (!item) {
            return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Playlist của bàn chưa có bài phát được." };
          }
          await selectItem(item, true, args.positionSeconds ?? 0);
          return loadSocialMusic(ctx, table, account.id, `Đang phát “${item.title}” cho cả bàn.`);
        }
        const playing = args.action === "play" ? true
          : args.action === "pause" ? false
          : args.playing ?? row?.playing === 1;
        const positionSeconds = args.positionSeconds ?? socialMusicPositionSeconds(row);
        let thumbnailBlobKey = row?.currentThumbnailBlobKey ?? item?.thumbnailBlobKey ?? null;
        let currentTitle = args.currentTitle === undefined ? row?.currentTitle ?? item?.title ?? null
          : args.currentTitle ? sanitizeMusicText(args.currentTitle, 180) : null;
        let currentChannel = args.currentChannel === undefined ? row?.currentChannel ?? item?.channelName ?? null
          : args.currentChannel ? sanitizeMusicText(args.currentChannel, 120) : null;
        if (args.currentVideoId && args.currentVideoId !== row?.currentVideoId) {
          const meta = await fetchYouTubeMetadata(ctx, "video", args.currentVideoId);
          thumbnailBlobKey = meta.thumbnailBlobKey ?? thumbnailBlobKey;
          if (!currentTitle && meta.metadataFound) currentTitle = meta.title;
          if (!currentChannel && meta.metadataFound) currentChannel = meta.channelName;
        }
        await upsertSocialMusic(ctx, table.id, account.id, {
          playlistId: playlist.id,
          currentItemId: item?.id ?? null,
          playing: playing && item ? 1 : 0,
          positionMs: Math.round(Math.max(0, positionSeconds) * 1000),
          startedAt: playing && item ? now : null,
          currentVideoId: args.currentVideoId === undefined
            ? row?.currentVideoId ?? (item?.kind === "video" ? item.youtubeId : null)
            : args.currentVideoId,
          currentTitle,
          currentChannel,
          currentThumbnailBlobKey: thumbnailBlobKey,
          playlistIndex: args.playlistIndex === undefined ? row?.playlistIndex ?? null : args.playlistIndex,
          durationSeconds: args.durationSeconds === undefined
            ? row?.durationSeconds ?? item?.durationSeconds ?? null
            : args.durationSeconds && args.durationSeconds > 0 ? Math.round(args.durationSeconds) : null,
        });
        if (item && args.action === "report" && item.kind === "video"
          && args.durationSeconds && args.durationSeconds > 0
          && item.durationSeconds !== Math.round(args.durationSeconds)) {
          await ctx.db<typeof schema>().update(schema.musicPlaylistItems).set({
            durationSeconds: Math.round(args.durationSeconds),
            playbackStatus: "playable", errorMessage: null, updatedAt: now,
          }).where(eq(schema.musicPlaylistItems.id, item.id));
        }
        notice = args.action === "play" ? "Đã phát nhạc cho cả bàn."
          : args.action === "pause" ? "Đã tạm dừng nhạc cho cả bàn."
          : args.action === "seek" ? "Đã tua nhạc cho cả bàn." : null;
      }
      return loadSocialMusic(ctx, table, account.id, notice);
    },
  }),

  requestSocialTableMusic: defineAction({
    description: "Khách đang ngồi ở bàn gửi yêu cầu một video/playlist YouTube để chủ bàn duyệt.",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
      input: z.string().trim().min(1).max(2000),
    }),
    response: socialMusicResponse,
    async handler(ctx, args): Promise<SocialMusicOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptySocialMusic("Phiên đăng nhập đã hết hạn.");
      const table = await findTableByCode(ctx, args.code);
      if (!table || table.status !== "open") return emptySocialMusic("Bàn không còn mở.");
      const seat = await mySeat(ctx, table.id, account.id);
      if (!seat) return emptySocialMusic("Bạn cần ngồi vào một ghế trước khi yêu cầu bài.");
      if (!await rateLimitAllowed(ctx, `music:request:${account.id}:${table.id}`, 10, 10 * 60 * 1000)) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Bạn yêu cầu bài quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const parsed = parseYouTubeInput(args.input);
      const first = parsed.items[0];
      if (!first) {
        return {
          ...(await loadSocialMusic(ctx, table, account.id)), ok: false,
          error: parsed.errors.join(" ") || "Không nhận diện được link YouTube.",
        };
      }
      const db = ctx.db<typeof schema>();
      const pending = await db.select().from(schema.socialTableMusicRequests)
        .where(and(
          eq(schema.socialTableMusicRequests.tableId, table.id),
          eq(schema.socialTableMusicRequests.status, "pending"),
        ));
      if (pending.length >= MUSIC_MAX_PENDING_REQUESTS) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: `Bàn đã có ${MUSIC_MAX_PENDING_REQUESTS} yêu cầu chờ duyệt.` };
      }
      if (pending.some((request) => request.kind === first.kind && request.youtubeId === first.youtubeId)) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Bài này đã có trong danh sách chờ duyệt của bàn." };
      }
      const meta = await fetchYouTubeMetadata(ctx, first.kind, first.youtubeId);
      await db.insert(schema.socialTableMusicRequests).values({
        tableId: table.id,
        accountId: account.id,
        displayName: seat.displayName,
        kind: first.kind,
        youtubeId: first.youtubeId,
        title: meta.title,
        channelName: meta.channelName,
        thumbnailBlobKey: meta.thumbnailBlobKey,
      });
      await addTableMessage(ctx, table.id, account.id, seat.displayName, "system",
        `${seat.displayName} yêu cầu bài “${meta.title}”. Chủ bàn có thể duyệt trong mục Nhạc.`);
      await touchTable(ctx, table.id);
      return loadSocialMusic(ctx, table, account.id,
        `Đã gửi yêu cầu “${meta.title}” cho chủ bàn duyệt.${parsed.items.length > 1 ? " Mỗi lần chỉ gửi một bài đầu tiên." : ""}`);
    },
  }),

  resolveSocialTableMusicRequest: defineAction({
    description: "Chủ bàn duyệt yêu cầu bài vào playlist nhạc chung hoặc từ chối yêu cầu.",
    request: z.object({
      token: z.string().min(1).max(200),
      code: z.string().trim().min(4).max(12),
      requestId: z.number().int().min(1),
      decision: z.enum(["accept", "reject"]),
      playlistId: z.number().int().min(1).optional(),
    }),
    response: socialMusicResponse,
    async handler(ctx, args): Promise<SocialMusicOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptySocialMusic("Phiên đăng nhập đã hết hạn.");
      const table = await findTableByCode(ctx, args.code);
      if (!table || table.status !== "open") return emptySocialMusic("Bàn không còn mở.");
      const seat = await mySeat(ctx, table.id, account.id);
      if (!seat) return emptySocialMusic("Bạn cần ngồi vào một ghế trước.");
      if (table.hostAccountId !== account.id) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Chỉ chủ bàn mới duyệt được yêu cầu bài." };
      }
      if (!await rateLimitAllowed(ctx, `music:resolve:${account.id}:${table.id}`, 60, 10 * 60 * 1000)) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Bạn duyệt yêu cầu bài quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const db = ctx.db<typeof schema>();
      const [request] = await db.select().from(schema.socialTableMusicRequests)
        .where(and(
          eq(schema.socialTableMusicRequests.id, args.requestId),
          eq(schema.socialTableMusicRequests.tableId, table.id),
          eq(schema.socialTableMusicRequests.status, "pending"),
        )).limit(1);
      if (!request) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Yêu cầu bài này không còn chờ duyệt." };
      }
      if (args.decision === "reject") {
        await db.update(schema.socialTableMusicRequests).set({
          status: "rejected", resolvedAt: new Date(), resolvedByAccountId: account.id,
        }).where(eq(schema.socialTableMusicRequests.id, request.id));
        await addTableMessage(ctx, table.id, account.id, seat.displayName, "system",
          `Chủ bàn chưa thêm bài “${request.title}” vào playlist.`);
        await touchTable(ctx, table.id);
        return loadSocialMusic(ctx, table, account.id, `Đã từ chối yêu cầu “${request.title}”.`);
      }
      const row = await socialMusicRow(ctx, table.id);
      const targetPlaylistId = args.playlistId ?? row?.playlistId ?? null;
      if (!targetPlaylistId) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Hãy chọn playlist của chủ bàn cho bàn trước khi duyệt bài." };
      }
      const playlist = await ownedMusicPlaylist(ctx, account.id, targetPlaylistId);
      if (!playlist) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: "Chỉ thêm bài yêu cầu vào playlist thuộc tài khoản chủ bàn. Hãy chọn playlist của bạn cho bàn trước." };
      }
      const items = await musicItemsForPlaylist(ctx, playlist.id);
      if (items.length >= MUSIC_MAX_ITEMS_PER_PLAYLIST) {
        return { ...(await loadSocialMusic(ctx, table, account.id)), ok: false, error: `Playlist đã đầy ${MUSIC_MAX_ITEMS_PER_PLAYLIST} mục.` };
      }
      await db.insert(schema.musicPlaylistItems).values({
        playlistId: playlist.id,
        position: items.length,
        kind: request.kind,
        youtubeId: request.youtubeId,
        title: request.title,
        channelName: request.channelName,
        thumbnailBlobKey: request.thumbnailBlobKey,
      });
      await db.update(schema.musicPlaylists).set({ updatedAt: new Date() })
        .where(eq(schema.musicPlaylists.id, playlist.id));
      await db.update(schema.socialTableMusicRequests).set({
        status: "accepted", resolvedAt: new Date(), resolvedByAccountId: account.id,
      }).where(eq(schema.socialTableMusicRequests.id, request.id));
      if (row?.playlistId !== playlist.id) {
        const refreshedItems = await musicItemsForPlaylist(ctx, playlist.id);
        const first = refreshedItems.find((item) => item.playbackStatus !== "error") ?? null;
        await upsertSocialMusic(ctx, table.id, account.id, {
          playlistId: playlist.id,
          currentItemId: first?.id ?? null,
          playing: 0, positionMs: 0, startedAt: null,
          currentVideoId: first?.kind === "video" ? first.youtubeId : null,
          currentTitle: first?.title ?? null,
          currentChannel: first?.channelName ?? null,
          currentThumbnailBlobKey: first?.thumbnailBlobKey ?? null,
          playlistIndex: first?.kind === "playlist" ? 0 : null,
          durationSeconds: first?.durationSeconds ?? null,
        });
      }
      await addTableMessage(ctx, table.id, account.id, seat.displayName, "system",
        `Chủ bàn đã thêm bài yêu cầu “${request.title}” vào playlist “${playlist.name}”.`);
      await touchTable(ctx, table.id);
      return loadSocialMusic(ctx, table, account.id, `Đã thêm “${request.title}” vào cuối playlist “${playlist.name}”.`);
    },
  }),


  /* ---------- Nhạc toàn game (Admin điều khiển, mọi người chơi đồng bộ) ---------- */

  getGlobalMusic: defineAction({
    description: "Xem trạng thái nhạc toàn game của Admin để đồng bộ phát nhạc; admin nhận thêm playlist toàn game.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: globalMusicResponse,
    async handler(ctx, args): Promise<GlobalMusicOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyGlobalMusic("Phiên đăng nhập đã hết hạn.");
      return loadGlobalMusic(ctx, account);
    },
  }),

  adminGlobalMusicControl: defineAction({
    description: "Admin điều khiển nhạc toàn game: chọn nguồn tắt/lo-fi/YouTube, phát/dừng/tua/chuyển bài/trộn/lặp, chọn playlist và thông báo.",
    request: z.object({
      token: z.string().min(1).max(200),
      action: z.enum(["setSource", "play", "pause", "seek", "next", "previous", "select", "shuffle", "repeat", "setPlaylist", "announce", "report"]),
      source: z.enum(["off", "builtin", "youtube"]).optional(),
      playlistId: z.number().int().min(1).nullable().optional(),
      itemId: z.number().int().min(1).optional(),
      positionSeconds: z.number().min(0).max(86400).optional(),
      playing: z.boolean().optional(),
      shuffle: z.boolean().optional(),
      repeatMode: z.enum(["off", "one", "all"]).optional(),
      announcement: z.string().trim().max(240).optional(),
      currentVideoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/).nullable().optional(),
      currentTitle: z.string().trim().max(180).nullable().optional(),
      currentChannel: z.string().trim().max(120).nullable().optional(),
      playlistIndex: z.number().int().min(0).max(10000).nullable().optional(),
      durationSeconds: z.number().min(0).max(86400).nullable().optional(),
    }),
    response: globalMusicResponse,
    async handler(ctx, args): Promise<GlobalMusicOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyGlobalMusic("Phiên đăng nhập đã hết hạn.");
      if (account.role !== "admin") {
        return {
          ...(await loadGlobalMusic(ctx, account)), ok: false,
          error: "Chỉ admin mới điều khiển được nhạc toàn game. Chủ bàn vẫn điều khiển nhạc của bàn mình khi nhạc toàn game tắt.",
        };
      }
      const isReport = args.action === "report";
      if (!await rateLimitAllowed(ctx, `music:global:${account.id}`, isReport ? 240 : 420, 10 * 60 * 1000)) {
        return { ...(await loadGlobalMusic(ctx, account)), ok: false, error: "Bạn điều khiển nhạc toàn game quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const actor = { id: account.id, username: account.username };
      const row = await globalMusicRow(ctx);
      const now = new Date();
      const announcementPatch = args.announcement === undefined
        ? {} : { announcement: sanitizeMusicText(args.announcement, 240) };
      const fail = async (error: string): Promise<GlobalMusicOut> => ({
        ...(await loadGlobalMusic(ctx, account)), ok: false, error,
      });
      let notice: string | null = null;
      let auditDetails = "";

      if (args.action === "setSource") {
        const source = args.source ?? "off";
        if (source === "off") {
          await upsertGlobalMusic(ctx, actor, {
            ...announcementPatch,
            source: "off", playing: 0,
            positionMs: Math.round(globalMusicPositionSeconds(row) * 1000),
            startedAt: null,
          });
          notice = "Đã tắt nhạc toàn game. Mỗi người chơi tự trở lại nhạc bàn/chủ quán/lo-fi của họ.";
          auditDetails = "Tắt nhạc toàn game";
        } else if (source === "builtin") {
          const playing = args.playing ?? true;
          await upsertGlobalMusic(ctx, actor, {
            ...announcementPatch,
            source: "builtin", playing: playing ? 1 : 0,
            positionMs: 0, startedAt: playing ? now : null,
            currentVideoId: null, currentTitle: "Nhạc lo-fi đêm Sài Gòn",
            currentChannel: "Nhạc có sẵn của game", currentThumbnailBlobKey: null,
            playlistIndex: null, durationSeconds: null,
          });
          notice = "Đã bật nhạc lo-fi có sẵn cho toàn game. Người chơi đã bật nhạc trên máy sẽ nghe ngay.";
          auditDetails = "Bật nhạc lo-fi toàn game";
        } else {
          let playlist = row?.playlistId ? await globalPlaylistById(ctx, row.playlistId) : null;
          let items = playlist ? await musicItemsForPlaylist(ctx, playlist.id) : [];
          let item = items.find((candidate) => candidate.id === row?.currentItemId
            && candidate.playbackStatus !== "error")
            ?? items.find((candidate) => candidate.playbackStatus !== "error") ?? null;
          if (!playlist || !item) {
            for (const candidate of await globalPlaylists(ctx)) {
              const candidateItems = await musicItemsForPlaylist(ctx, candidate.id);
              const first = candidateItems.find((entry) => entry.playbackStatus !== "error") ?? null;
              if (first) { playlist = candidate; items = candidateItems; item = first; break; }
            }
          }
          if (!playlist || !item) {
            return fail("Chưa có playlist toàn game nào có bài phát được. Tạo playlist toàn game, dán link YouTube rồi bật nguồn YouTube.");
          }
          const sameItem = row?.currentItemId === item.id && row?.source === "youtube";
          await selectGlobalItem(ctx, actor, playlist, item, args.playing ?? true,
            sameItem ? globalMusicPositionSeconds(row) : 0, announcementPatch);
          notice = `Đã bật nhạc YouTube toàn game: “${item.title}” (playlist “${playlist.name}”).`;
          auditDetails = `Bật YouTube toàn game: ${item.title} (${playlist.name})`;
        }
      } else if (args.action === "announce") {
        await upsertGlobalMusic(ctx, actor, announcementPatch);
        notice = announcementPatch.announcement
          ? "Đã lưu thông báo kèm nhạc toàn game."
          : "Đã xóa thông báo kèm nhạc toàn game.";
        auditDetails = `Thông báo nhạc toàn game: ${announcementPatch.announcement || "(đã xóa)"}`;
      } else if (args.action === "setPlaylist") {
        if (args.playlistId === null || args.playlistId === undefined) {
          await upsertGlobalMusic(ctx, actor, {
            ...announcementPatch,
            source: "off", playlistId: null, currentItemId: null, playing: 0,
            positionMs: 0, startedAt: null, currentVideoId: null, currentTitle: null,
            currentChannel: null, currentThumbnailBlobKey: null, playlistIndex: null,
            durationSeconds: null,
          });
          notice = "Đã gỡ playlist toàn game và tắt nhạc toàn game.";
          auditDetails = "Gỡ playlist toàn game";
        } else {
          const playlist = await globalPlaylistById(ctx, args.playlistId);
          if (!playlist) return fail("Playlist toàn game này không tồn tại.");
          const items = await musicItemsForPlaylist(ctx, playlist.id);
          const first = items.find((item) => item.playbackStatus !== "error") ?? null;
          if (!first) return fail(`Playlist “${playlist.name}” chưa có bài phát được. Thêm link YouTube vào playlist trước nhé.`);
          await selectGlobalItem(ctx, actor, playlist, first, args.playing ?? false, 0, announcementPatch);
          notice = args.playing
            ? `Đang phát playlist toàn game “${playlist.name}”: “${first.title}”.`
            : `Đã chọn playlist toàn game “${playlist.name}”. Bấm phát để mọi người cùng nghe.`;
          auditDetails = `Chọn playlist toàn game: ${playlist.name}${args.playing ? " (phát ngay)" : ""}`;
        }
      } else if (args.action === "select") {
        const playlistId = args.playlistId ?? row?.playlistId ?? null;
        if (!playlistId) return fail("Hãy chọn playlist toàn game trước.");
        const playlist = await globalPlaylistById(ctx, playlistId);
        if (!playlist) return fail("Playlist toàn game này không tồn tại.");
        const items = await musicItemsForPlaylist(ctx, playlist.id);
        const item = items.find((candidate) => candidate.id === args.itemId) ?? null;
        if (!item) return fail("Bài này không nằm trong playlist toàn game đã chọn.");
        await selectGlobalItem(ctx, actor, playlist, item, args.playing ?? true,
          args.positionSeconds ?? 0, announcementPatch);
        notice = `Đang phát “${item.title}” cho toàn game.`;
        auditDetails = `Phát bài toàn game: ${item.title}`;
      } else if (args.action === "next" || args.action === "previous") {
        if (!row || row.source !== "youtube" || !row.playlistId) {
          return fail("Nhạc toàn game chưa ở nguồn YouTube nên chưa chuyển bài được.");
        }
        const playlist = await globalPlaylistById(ctx, row.playlistId);
        if (!playlist) return fail("Playlist toàn game không còn tồn tại.");
        const items = await musicItemsForPlaylist(ctx, playlist.id);
        const next = chooseNextMusicItem(
          items, row.currentItemId, args.action === "previous" ? -1 : 1,
          row.shuffle === 1, row.repeatMode, "manual",
        );
        if (!next) {
          return loadGlobalMusic(ctx, account,
            args.action === "previous" ? "Đã ở bài đầu hàng đợi toàn game." : "Đã ở bài cuối hàng đợi toàn game. Bật lặp playlist nếu muốn quay vòng.");
        }
        await selectGlobalItem(ctx, actor, playlist, next, true, 0, announcementPatch);
        notice = `Đang phát “${next.title}” cho toàn game.`;
        auditDetails = `${args.action === "previous" ? "Bài trước" : "Bài tiếp"} toàn game: ${next.title}`;
      } else if (args.action === "shuffle" || args.action === "repeat") {
        await upsertGlobalMusic(ctx, actor, {
          ...announcementPatch,
          ...(args.action === "shuffle" ? { shuffle: args.shuffle ? 1 : 0 } : {}),
          ...(args.action === "repeat" ? { repeatMode: args.repeatMode ?? "off" } : {}),
          positionMs: Math.round(globalMusicPositionSeconds(row) * 1000),
          startedAt: row?.playing === 1 ? now : null,
        });
        notice = args.action === "shuffle"
          ? (args.shuffle ? "Đã bật trộn bài cho toàn game." : "Đã tắt trộn bài toàn game.")
          : args.repeatMode === "one" ? "Đã bật lặp một bài cho toàn game."
            : args.repeatMode === "all" ? "Đã bật lặp toàn bộ playlist toàn game." : "Đã tắt lặp nhạc toàn game.";
        auditDetails = notice;
      } else if (args.action === "report") {
        // Máy của admin báo vị trí/metadata khi đang phát để người vào sau bám đúng;
        // không bao giờ tự tạm dừng toàn game từ báo cáo này.
        if (row && row.source === "youtube" && row.playing === 1
          && (args.itemId === undefined || args.itemId === row.currentItemId)) {
          let thumbnailBlobKey = row.currentThumbnailBlobKey;
          let currentTitle = args.currentTitle === undefined ? row.currentTitle
            : args.currentTitle ? sanitizeMusicText(args.currentTitle, 180) : row.currentTitle;
          let currentChannel = args.currentChannel === undefined ? row.currentChannel
            : args.currentChannel ? sanitizeMusicText(args.currentChannel, 120) : row.currentChannel;
          if (args.currentVideoId && args.currentVideoId !== row.currentVideoId) {
            const meta = await fetchYouTubeMetadata(ctx, "video", args.currentVideoId);
            thumbnailBlobKey = meta.thumbnailBlobKey ?? thumbnailBlobKey;
            if (meta.metadataFound) {
              if (!args.currentTitle) currentTitle = meta.title;
              if (!args.currentChannel) currentChannel = meta.channelName;
            }
          }
          await upsertGlobalMusic(ctx, actor, {
            positionMs: Math.round(Math.max(0, args.positionSeconds ?? globalMusicPositionSeconds(row)) * 1000),
            startedAt: now,
            currentVideoId: args.currentVideoId === undefined ? row.currentVideoId : args.currentVideoId,
            currentTitle,
            currentChannel,
            currentThumbnailBlobKey: thumbnailBlobKey,
            playlistIndex: args.playlistIndex === undefined ? row.playlistIndex : args.playlistIndex,
            durationSeconds: args.durationSeconds === undefined
              ? row.durationSeconds
              : args.durationSeconds && args.durationSeconds > 0 ? Math.round(args.durationSeconds) : row.durationSeconds,
          });
        }
        return loadGlobalMusic(ctx, account);
      } else {
        // play / pause / seek
        if (!row || row.source === "off") {
          return fail("Nhạc toàn game đang tắt. Chọn nguồn lo-fi hoặc YouTube trước nhé.");
        }
        if (row.source === "builtin") {
          if (args.action === "seek") return fail("Nhạc lo-fi có sẵn không tua được; mỗi máy tự sinh nhạc nền.");
          const playing = args.action === "play";
          await upsertGlobalMusic(ctx, actor, {
            ...announcementPatch,
            playing: playing ? 1 : 0, positionMs: 0, startedAt: playing ? now : null,
          });
          notice = playing ? "Đã phát nhạc lo-fi cho toàn game." : "Đã tạm dừng nhạc lo-fi toàn game.";
          auditDetails = notice;
        } else {
          if (!row.playlistId) return fail("Chưa chọn playlist toàn game.");
          const playlist = await globalPlaylistById(ctx, row.playlistId);
          if (!playlist) return fail("Playlist toàn game không còn tồn tại.");
          const items = await musicItemsForPlaylist(ctx, playlist.id);
          let item = items.find((candidate) => candidate.id === row.currentItemId) ?? null;
          if (!item) {
            item = items.find((candidate) => candidate.playbackStatus !== "error") ?? null;
            if (!item) return fail(`Playlist “${playlist.name}” chưa có bài phát được.`);
            await selectGlobalItem(ctx, actor, playlist, item, args.action !== "pause",
              args.positionSeconds ?? 0, announcementPatch);
            notice = `Đang phát “${item.title}” cho toàn game.`;
            auditDetails = notice;
          } else {
            const playing = args.action === "play" ? true
              : args.action === "pause" ? false
              : args.playing ?? row.playing === 1;
            const positionSeconds = args.positionSeconds ?? globalMusicPositionSeconds(row);
            await upsertGlobalMusic(ctx, actor, {
              ...announcementPatch,
              playing: playing ? 1 : 0,
              positionMs: Math.round(Math.max(0, positionSeconds) * 1000),
              startedAt: playing ? now : null,
            });
            notice = args.action === "play" ? "Đã phát nhạc cho toàn game."
              : args.action === "pause" ? "Đã tạm dừng nhạc toàn game."
              : "Đã tua nhạc toàn game cho mọi người.";
            auditDetails = `${notice} (${item.title})`;
          }
        }
      }
      await audit(ctx, actor, "global_music_control", null, auditDetails || args.action);
      return loadGlobalMusic(ctx, account, notice);
    },
  }),

  adminGlobalPlaylistAction: defineAction({
    description: "Admin quản lý playlist nhạc toàn game: tạo/đổi tên/xóa, thêm/xóa/sắp xếp bài và sao chép playlist của mình thành playlist toàn game.",
    request: z.object({
      token: z.string().min(1).max(200),
      op: z.enum(["create", "rename", "delete", "add", "remove", "move", "reorder", "clear", "copyOwn"]),
      playlistId: z.number().int().min(1).optional(),
      itemId: z.number().int().min(1).optional(),
      playlistName: z.string().trim().min(1).max(64).optional(),
      input: z.string().trim().min(1).max(12000).optional(),
      direction: z.enum(["up", "down"]).optional(),
      orderedItemIds: z.array(z.number().int().min(1)).max(MUSIC_MAX_ITEMS_PER_PLAYLIST).optional(),
    }),
    response: globalMusicResponse,
    async handler(ctx, args): Promise<GlobalMusicOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyGlobalMusic("Phiên đăng nhập đã hết hạn.");
      if (account.role !== "admin") {
        return {
          ...(await loadGlobalMusic(ctx, account)), ok: false,
          error: "Chỉ admin mới quản lý được playlist nhạc toàn game.",
        };
      }
      if (!await rateLimitAllowed(ctx, `music:global-edit:${account.id}`,
        args.op === "add" ? 30 : 180, 10 * 60 * 1000)) {
        return { ...(await loadGlobalMusic(ctx, account)), ok: false, error: "Bạn thao tác playlist toàn game quá nhanh. Chờ ít phút rồi thử lại nhé." };
      }
      const actor = { id: account.id, username: account.username };
      const db = ctx.db<typeof schema>();
      const fail = async (error: string): Promise<GlobalMusicOut> => ({
        ...(await loadGlobalMusic(ctx, account)), ok: false, error,
      });
      let notice: string | null = null;
      let auditDetails = "";

      if (args.op === "create") {
        const existing = await globalPlaylists(ctx);
        if (existing.length >= MUSIC_MAX_PLAYLISTS) {
          return fail(`Tối đa ${MUSIC_MAX_PLAYLISTS} playlist toàn game. Hãy xóa playlist không dùng trước.`);
        }
        const name = sanitizeMusicText(args.playlistName ?? "", 64);
        if (!name) return fail("Đặt tên playlist toàn game trước nhé.");
        await db.insert(schema.musicPlaylists).values({
          ownerAccountId: account.id, isGlobal: 1, name,
        });
        notice = `Đã tạo playlist toàn game “${name}”. Dán link YouTube để thêm bài.`;
        auditDetails = `Tạo playlist toàn game: ${name}`;
      } else if (args.op === "copyOwn") {
        if (!args.playlistId) return fail("Chọn playlist của bạn để sao chép.");
        const own = await ownedMusicPlaylist(ctx, account.id, args.playlistId);
        if (!own) return fail("Playlist này không thuộc tài khoản admin.");
        const existing = await globalPlaylists(ctx);
        if (existing.length >= MUSIC_MAX_PLAYLISTS) {
          return fail(`Tối đa ${MUSIC_MAX_PLAYLISTS} playlist toàn game. Hãy xóa playlist không dùng trước.`);
        }
        const name = sanitizeMusicText(`${own.name} (toàn game)`, 64);
        await db.insert(schema.musicPlaylists).values({
          ownerAccountId: account.id, isGlobal: 1, name,
        });
        const [created] = await db.select().from(schema.musicPlaylists)
          .where(eq(schema.musicPlaylists.isGlobal, 1))
          .orderBy(desc(schema.musicPlaylists.id)).limit(1);
        if (!created) return fail("Chưa sao chép được playlist.");
        const items = await musicItemsForPlaylist(ctx, own.id);
        for (const item of items) {
          await db.insert(schema.musicPlaylistItems).values({
            playlistId: created.id,
            position: item.position,
            kind: item.kind,
            youtubeId: item.youtubeId,
            title: item.title,
            channelName: item.channelName,
            thumbnailBlobKey: item.thumbnailBlobKey,
            durationSeconds: item.durationSeconds,
            playbackStatus: item.playbackStatus,
            errorMessage: item.errorMessage,
          });
        }
        notice = `Đã sao chép “${own.name}” thành playlist toàn game “${name}” (${items.length} mục). Playlist gốc của bạn vẫn giữ nguyên.`;
        auditDetails = `Sao chép playlist thành toàn game: ${name}`;
      } else if (args.op === "remove" || args.op === "move") {
        if (!args.itemId) return fail("Chọn bài cần thao tác.");
        const [item] = await db.select().from(schema.musicPlaylistItems)
          .where(eq(schema.musicPlaylistItems.id, args.itemId)).limit(1);
        if (!item) return fail("Không tìm thấy bài trong playlist toàn game.");
        const playlist = await globalPlaylistById(ctx, item.playlistId);
        if (!playlist) return fail("Bài này không thuộc playlist toàn game.");
        if (args.op === "move") {
          const items = await musicItemsForPlaylist(ctx, playlist.id);
          const index = items.findIndex((candidate) => candidate.id === item.id);
          const targetIndex = index + (args.direction === "up" ? -1 : 1);
          if (index < 0 || targetIndex < 0 || targetIndex >= items.length) {
            return loadGlobalMusic(ctx, account, "Bài này đã ở đầu/cuối hàng đợi toàn game.");
          }
          const reordered = [...items];
          const [moved] = reordered.splice(index, 1);
          if (moved) reordered.splice(targetIndex, 0, moved);
          for (let i = 0; i < reordered.length; i++) {
            const entry = reordered[i];
            if (entry) {
              await db.update(schema.musicPlaylistItems)
                .set({ position: i, updatedAt: new Date() })
                .where(eq(schema.musicPlaylistItems.id, entry.id));
            }
          }
          await db.update(schema.musicPlaylists).set({ updatedAt: new Date() })
            .where(eq(schema.musicPlaylists.id, playlist.id));
          notice = `Đã đưa “${item.title}” ${args.direction === "up" ? "lên" : "xuống"} một vị trí trong playlist toàn game.`;
          auditDetails = `Sắp xếp playlist toàn game ${playlist.name}: ${item.title}`;
        } else {
          const row = await globalMusicRow(ctx);
          const wasCurrent = row?.currentItemId === item.id && row?.playlistId === playlist.id;
          const wasPlaying = row?.playing === 1;
          let next: MusicItemRow | null = null;
          if (wasCurrent && row) {
            const items = await musicItemsForPlaylist(ctx, playlist.id);
            const withoutRemoved = items.map((candidate) => candidate.id === item.id
              ? { ...candidate, playbackStatus: "error" as const } : candidate);
            next = chooseNextMusicItem(
              withoutRemoved, item.id, 1, row.shuffle === 1, row.repeatMode, "manual",
            );
          }
          await db.delete(schema.musicPlaylistItems)
            .where(eq(schema.musicPlaylistItems.id, item.id));
          await normalizeMusicPositions(ctx, playlist.id);
          notice = `Đã xóa “${item.title}” khỏi playlist toàn game “${playlist.name}”.`;
          if (wasCurrent) {
            if (next) {
              await selectGlobalItem(ctx, actor, playlist, next, wasPlaying, 0);
              notice += ` Nhạc toàn game chuyển sang “${next.title}”.`;
            } else {
              await turnOffGlobalForPlaylist(ctx, actor, playlist.id);
              notice += " Không còn bài phát được nên nhạc toàn game đã tắt, người chơi trở lại nhạc của họ.";
            }
          }
          auditDetails = `Xóa bài khỏi playlist toàn game ${playlist.name}: ${item.title}`;
        }
      } else {
        if (!args.playlistId) return fail("Chọn playlist toàn game trước.");
        const playlist = await globalPlaylistById(ctx, args.playlistId);
        if (!playlist) return fail("Playlist toàn game này không tồn tại.");
        if (args.op === "rename") {
          const name = sanitizeMusicText(args.playlistName ?? "", 64);
          if (!name) return fail("Đặt tên playlist toàn game trước nhé.");
          await db.update(schema.musicPlaylists)
            .set({ name, updatedAt: new Date() })
            .where(eq(schema.musicPlaylists.id, playlist.id));
          notice = `Đã đổi tên playlist toàn game thành “${name}”.`;
          auditDetails = `Đổi tên playlist toàn game: ${playlist.name} → ${name}`;
        } else if (args.op === "delete") {
          const turnedOff = await turnOffGlobalForPlaylist(ctx, actor, playlist.id);
          await db.delete(schema.musicPlaylistItems)
            .where(eq(schema.musicPlaylistItems.playlistId, playlist.id));
          await db.delete(schema.musicPlaylists)
            .where(eq(schema.musicPlaylists.id, playlist.id));
          notice = `Đã xóa playlist toàn game “${playlist.name}”.${turnedOff ? " Playlist đang phát nên nhạc toàn game đã tắt." : ""}`;
          auditDetails = `Xóa playlist toàn game: ${playlist.name}`;
        } else if (args.op === "clear") {
          const turnedOff = await turnOffGlobalForPlaylist(ctx, actor, playlist.id);
          await db.delete(schema.musicPlaylistItems)
            .where(eq(schema.musicPlaylistItems.playlistId, playlist.id));
          await db.update(schema.musicPlaylists).set({ updatedAt: new Date() })
            .where(eq(schema.musicPlaylists.id, playlist.id));
          notice = `Đã xóa toàn bộ bài trong playlist toàn game “${playlist.name}”.${turnedOff ? " Nhạc toàn game đã tắt vì playlist đang phát bị xóa sạch." : ""}`;
          auditDetails = `Xóa sạch playlist toàn game: ${playlist.name}`;
        } else if (args.op === "add") {
          if (!args.input?.trim()) return fail("Dán ít nhất một link hoặc ID YouTube trước nhé.");
          const result = await addItemsToPlaylist(ctx, playlist, args.input);
          if (!result.ok) return fail(result.error ?? "Chưa thêm được bài vào playlist toàn game.");
          notice = result.notice;
          auditDetails = `Thêm bài vào playlist toàn game: ${playlist.name}`;
        } else if (args.op === "reorder") {
          const orderedItemIds = args.orderedItemIds ?? [];
          const items = await musicItemsForPlaylist(ctx, playlist.id);
          const currentIds = new Set(items.map((item) => item.id));
          const uniqueOrdered = new Set(orderedItemIds);
          if (orderedItemIds.length !== items.length
            || uniqueOrdered.size !== items.length
            || orderedItemIds.some((id) => !currentIds.has(id))) {
            return fail("Thứ tự bài không khớp hàng đợi toàn game hiện tại. Hãy tải lại rồi kéo lại nhé.");
          }
          for (let i = 0; i < orderedItemIds.length; i++) {
            const itemId = orderedItemIds[i];
            if (itemId) {
              await db.update(schema.musicPlaylistItems)
                .set({ position: i, updatedAt: new Date() })
                .where(eq(schema.musicPlaylistItems.id, itemId));
            }
          }
          await db.update(schema.musicPlaylists).set({ updatedAt: new Date() })
            .where(eq(schema.musicPlaylists.id, playlist.id));
          notice = "Đã lưu thứ tự hàng đợi nhạc toàn game mới.";
          auditDetails = `Sắp xếp lại playlist toàn game: ${playlist.name}`;
        }
      }
      await audit(ctx, actor, "global_music_playlist", null, auditDetails || args.op);
      return loadGlobalMusic(ctx, account, notice);
    },
  }),

  reportGlobalMusicPlayback: defineAction({
    description: "Người chơi báo bài nhạc toàn game đã kết thúc hoặc lỗi phát để máy chủ chuyển bài một lần cho mọi người.",
    request: z.object({
      token: z.string().min(1).max(200),
      itemId: z.number().int().min(1),
      revision: z.number().int().min(0),
      event: z.enum(["ended", "error"]),
      errorCode: z.number().int().min(0).max(999).optional(),
    }),
    response: globalMusicResponse,
    async handler(ctx, args): Promise<GlobalMusicOut> {
      const account = await accountForToken(ctx, args.token);
      if (!account) return emptyGlobalMusic("Phiên đăng nhập đã hết hạn.");
      if (!await rateLimitAllowed(ctx, `music:global-report:${account.id}`, 120, 10 * 60 * 1000)) {
        return loadGlobalMusic(ctx, account);
      }
      const row = await globalMusicRow(ctx);
      // Báo cáo cũ (bài/revision đã qua) bị bỏ qua: chỉ máy báo đầu tiên chuyển bài.
      if (!row || row.source !== "youtube"
        || row.currentItemId !== args.itemId || row.revision !== args.revision) {
        return loadGlobalMusic(ctx, account);
      }
      if (args.event === "error" && (args.errorCode === 5 || args.errorCode === 153)) {
        // Lỗi trình phát tạm thời trên một máy: không đánh dấu bài lỗi cho toàn game.
        return loadGlobalMusic(ctx, account,
          `Trình phát trên máy bạn gặp lỗi tạm thời: ${youtubeErrorMessage(args.errorCode)}`);
      }
      const actor = { id: account.id, username: account.username };
      const notice = await advanceGlobalMusic(ctx, actor, args.event, args.errorCode ?? 0);
      await audit(ctx, actor,
        args.event === "error" ? "global_music_auto_skip" : "global_music_ended",
        null, notice);
      return loadGlobalMusic(ctx, account, notice);
    },
  }),



  /* ---------- Bảng điều khiển admin (kiểm tra role phía server) ---------- */

  adminOverview: defineAction({
    description: "Admin: số liệu tổng quan, phân bổ level, đăng ký gần đây, bàn đang mở và cài đặt hệ thống.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      stats: z.object({
        registered: z.number(), online: z.number(), activeSessions: z.number(),
        waitlist: z.number(), saves: z.number(), vipPhotos: z.number(),
        vipAccounts: z.number(), locked: z.number(), admins: z.number(),
        pendingResets: z.number(), openTables: z.number(), seatedNow: z.number(),
      }).nullable(),
      levelBuckets: z.array(z.object({ label: z.string(), count: z.number() })),
      recentUsers: z.array(adminUserSchema),
      waitlistEntries: z.array(z.object({
        id: z.number(), username: z.string(), email: z.string(),
        position: z.number(), status: z.string(), createdAt: z.string(),
      })),
      openTables: z.array(z.object({
        code: z.string(), name: z.string(), occupancy: z.number(), updatedAt: z.string(),
      })),
      settings: z.object({
        registrationOpen: z.boolean(), maintenanceMode: z.boolean(),
        announcement: z.string(), maxAccounts: z.number(), maxConcurrent: z.number(),
      }).nullable(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) {
        return { ok: false, error: ADMIN_DENIED, stats: null, levelBuckets: [], recentUsers: [], waitlistEntries: [], openTables: [], settings: null };
      }
      const db = ctx.db<typeof schema>();
      const users = await buildUserSummaries(ctx);
      const [waitlistRow] = await db.select({ value: count() }).from(schema.waitlist);
      const [savesRow] = await db.select({ value: count() }).from(schema.saves);
      const [photosRow] = await db.select({ value: count() }).from(schema.vipPhotos);
      const [pendingRow] = await db.select({ value: count() }).from(schema.passwordResetRequests)
        .where(eq(schema.passwordResetRequests.status, "pending"));
      const tables = await db.select().from(schema.socialTables)
        .where(eq(schema.socialTables.status, "open"))
        .orderBy(desc(schema.socialTables.updatedAt)).limit(20);
      const openTables = [];
      let seatedNow = 0;
      for (const table of tables) {
        const seats = await db.select().from(schema.socialTableSeats)
          .where(eq(schema.socialTableSeats.tableId, table.id));
        seatedNow += seats.length;
        openTables.push({
          code: table.code, name: table.name, occupancy: seats.length,
          updatedAt: table.updatedAt.toISOString(),
        });
      }
      const buckets = [
        { label: "Chưa tạo nhân vật", min: -1, max: -1 },
        { label: "Lv1–9", min: 1, max: 9 },
        { label: "Lv10–19", min: 10, max: 19 },
        { label: "Lv20–39", min: 20, max: 39 },
        { label: "Lv40–59", min: 40, max: 59 },
        { label: "Lv60–79", min: 60, max: 79 },
        { label: "Lv80–98", min: 80, max: 98 },
        { label: "Lv99", min: 99, max: 99 },
      ].map((b) => ({
        label: b.label,
        count: users.filter((u) => b.min === -1 ? u.level === null
          : u.level !== null && u.level >= b.min && u.level <= b.max).length,
      }));
      const settings = await systemSettings(ctx);
      return {
        ok: true, error: null,
        stats: {
          registered: users.length,
          online: users.filter((u) => u.online).length,
          activeSessions: await activeSessionCount(ctx),
          waitlist: waitlistRow?.value ?? 0,
          saves: savesRow?.value ?? 0,
          vipPhotos: photosRow?.value ?? 0,
          vipAccounts: users.filter((u) => u.vip).length,
          locked: users.filter((u) => u.locked).length,
          admins: users.filter((u) => u.role === "admin").length,
          pendingResets: pendingRow?.value ?? 0,
          openTables: tables.length,
          seatedNow,
        },
        levelBuckets: buckets,
        recentUsers: users.slice(0, 10),
        waitlistEntries: await waitlistEntries(ctx),
        openTables,
        settings,
      };
    },
  }),

  adminListUsers: defineAction({
    description: "Admin: tìm kiếm, lọc và phân trang danh sách tài khoản kèm tóm tắt tiến trình.",
    request: z.object({
      token: z.string().min(1).max(200),
      query: z.string().max(80),
      filter: z.enum(["all", "admin", "vip", "locked", "online", "nosave"]),
      page: z.number().int().min(1).max(10000),
      pageSize: z.number().int().min(5).max(50),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      total: z.number(),
      page: z.number(),
      totalPages: z.number(),
      users: z.array(adminUserSchema),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED, total: 0, page: 1, totalPages: 1, users: [] };
      const q = args.query.trim().toLowerCase();
      let users = await buildUserSummaries(ctx);
      if (q) {
        users = users.filter((u) => u.username.toLowerCase().includes(q)
          || u.email.toLowerCase().includes(q)
          || (u.characterName ?? "").toLowerCase().includes(q));
      }
      users = users.filter((u) => {
        switch (args.filter) {
          case "admin": return u.role === "admin";
          case "vip": return u.vip;
          case "locked": return u.locked;
          case "online": return u.online;
          case "nosave": return !u.hasSave;
          default: return true;
        }
      });
      const total = users.length;
      const totalPages = Math.max(1, Math.ceil(total / args.pageSize));
      const page = Math.min(args.page, totalPages);
      return {
        ok: true, error: null, total, page, totalPages,
        users: users.slice((page - 1) * args.pageSize, page * args.pageSize),
      };
    },
  }),

  adminUserAction: defineAction({
    description: "Admin: khóa/mở khóa, xóa tiến trình, cấp/thu VIP, thăng/hạ admin, xóa tài khoản (có bảo vệ chính mình và admin cuối cùng).",
    request: z.object({
      token: z.string().min(1).max(200),
      targetId: z.number().int().min(1),
      action: z.enum(["lock", "unlock", "resetProgress", "grantVip", "revokeVip", "promote", "demote", "delete"]),
      confirmText: z.string().max(60).optional(),
      vipTier: z.enum(["dong", "bac", "vang", "kimcuong"]).optional(),
      vipDays: z.number().int().min(0).max(3650).optional(),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable(), message: z.string().nullable() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED, message: null };
      const db = ctx.db<typeof schema>();
      const [target] = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.id, args.targetId)).limit(1);
      if (!target) return { ok: false, error: "Không tìm thấy tài khoản.", message: null };
      const isSelf = target.id === admin.id;
      const admins = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.role, "admin"));
      const isLastAdmin = target.role === "admin" && admins.length <= 1;
      const deny = (error: string) => ({ ok: false, error, message: null });
      let message = "";
      switch (args.action) {
        case "lock": {
          if (isSelf) return deny("Bạn không thể tự khóa tài khoản admin của mình.");
          if (isLastAdmin) return deny("Không thể khóa admin duy nhất còn lại.");
          await db.update(schema.accounts).set({ locked: 1 }).where(eq(schema.accounts.id, target.id));
          await db.delete(schema.sessions).where(eq(schema.sessions.accountId, target.id));
          message = `Đã khóa ${target.username} và đăng xuất mọi phiên.`;
          break;
        }
        case "unlock":
          await db.update(schema.accounts).set({ locked: 0 }).where(eq(schema.accounts.id, target.id));
          message = `Đã mở khóa ${target.username}.`;
          break;
        case "resetProgress":
          await db.delete(schema.saves).where(eq(schema.saves.accountId, target.id));
          message = `Đã xóa tiến trình của ${target.username} (tài khoản và ảnh VIP vẫn giữ).`;
          break;
        case "grantVip": {
          const tier = args.vipTier ?? "bac";
          const choices = VIP_TRAY_CHOICES[tier];
          const capacity = choices.includes(target.vipTrayCapacity)
            ? target.vipTrayCapacity : Math.max(...choices);
          const until = args.vipDays && args.vipDays > 0
            ? new Date(Date.now() + args.vipDays * 24 * 60 * 60 * 1000) : null;
          await db.update(schema.accounts)
            .set({ vipGranted: 1, vipTier: tier, vipUntil: until, vipTrayCapacity: capacity })
            .where(eq(schema.accounts.id, target.id));
          message = `Đã cấp VIP ${tier} cho ${target.username}${until ? ` đến ${until.toLocaleDateString("vi-VN")}` : " (không hạn)"}, khay ${capacity} phần.`;
          break;
        }
        case "revokeVip":
          await db.update(schema.accounts)
            .set({ vipGranted: 0, vipUntil: null, vipTier: "free", vipTrayCapacity: 3 })
            .where(eq(schema.accounts.id, target.id));
          message = target.vipEarned === 1
            ? `Đã thu VIP admin cấp của ${target.username}; tài khoản vẫn còn quyền VIP đã ghi nhận từ trước.`
            : `Đã thu VIP của ${target.username}.`;
          break;
        case "promote":
          await db.update(schema.accounts).set({ role: "admin" }).where(eq(schema.accounts.id, target.id));
          message = `Đã thăng ${target.username} làm admin.`;
          break;
        case "demote": {
          if (isSelf) return deny("Bạn không thể tự hạ quyền admin của mình.");
          if (isLastAdmin) return deny("Không thể hạ quyền admin duy nhất còn lại.");
          await db.update(schema.accounts).set({ role: "user" }).where(eq(schema.accounts.id, target.id));
          message = `Đã hạ ${target.username} xuống người dùng thường.`;
          break;
        }
        case "delete": {
          if (isSelf) return deny("Bạn không thể tự xóa tài khoản admin của mình.");
          if (isLastAdmin) return deny("Không thể xóa admin duy nhất còn lại.");
          if ((args.confirmText ?? "") !== target.username) {
            return deny(`Để xóa hẳn, hãy gõ đúng tên đăng nhập “${target.username}” để xác nhận.`);
          }
          const photos = await db.select().from(schema.vipPhotos)
            .where(eq(schema.vipPhotos.accountId, target.id));
          for (const photo of photos) {
            try { await ctx.blobs.delete(photo.blobKey); } catch { /* blob có thể đã mất */ }
          }
          await db.delete(schema.vipPhotos).where(eq(schema.vipPhotos.accountId, target.id));
          await db.delete(schema.saves).where(eq(schema.saves.accountId, target.id));
          await db.delete(schema.sessions).where(eq(schema.sessions.accountId, target.id));
          await db.delete(schema.recoveryCodes).where(eq(schema.recoveryCodes.accountId, target.id));
          const ownedPlaylists = await db.select().from(schema.musicPlaylists)
            .where(eq(schema.musicPlaylists.ownerAccountId, target.id));
          for (const playlist of ownedPlaylists) {
            const tableStates = await db.select().from(schema.socialTableMusic)
              .where(eq(schema.socialTableMusic.playlistId, playlist.id));
            for (const state of tableStates) {
              await upsertSocialMusic(ctx, state.tableId, admin.id, {
                playlistId: null, currentItemId: null, playing: 0, positionMs: 0, startedAt: null,
                currentVideoId: null, currentTitle: null, currentChannel: null,
                currentThumbnailBlobKey: null, playlistIndex: null, durationSeconds: null,
              });
            }
            await db.delete(schema.musicPlaylistItems)
              .where(eq(schema.musicPlaylistItems.playlistId, playlist.id));
          }
          await db.delete(schema.musicPlaylists)
            .where(eq(schema.musicPlaylists.ownerAccountId, target.id));
          await db.delete(schema.musicAccountSettings)
            .where(eq(schema.musicAccountSettings.accountId, target.id));
          await db.delete(schema.socialTableMusicRequests)
            .where(eq(schema.socialTableMusicRequests.accountId, target.id));
          await db.delete(schema.socialTableSeats).where(eq(schema.socialTableSeats.accountId, target.id));
          await db.delete(schema.passwordResetRequests)
            .where(eq(schema.passwordResetRequests.accountId, target.id));
          const ownNotifications = await db.select().from(schema.adminNotifications)
            .where(eq(schema.adminNotifications.accountId, target.id));
          for (const n of ownNotifications) {
            await db.delete(schema.adminNotificationReads)
              .where(eq(schema.adminNotificationReads.notificationId, n.id));
          }
          await db.delete(schema.adminNotifications)
            .where(eq(schema.adminNotifications.accountId, target.id));
          await db.delete(schema.adminNotificationReads)
            .where(eq(schema.adminNotificationReads.adminAccountId, target.id));
          await db.delete(schema.playerNotifications)
            .where(eq(schema.playerNotifications.accountId, target.id));
          await db.delete(schema.lotteryTickets)
            .where(eq(schema.lotteryTickets.accountId, target.id));
          await db.delete(schema.lotteryPlayerSettings)
            .where(eq(schema.lotteryPlayerSettings.accountId, target.id));
          await db.delete(schema.accounts).where(eq(schema.accounts.id, target.id));
          message = `Đã xóa hẳn tài khoản ${target.username}.`;
          break;
        }
      }
      await audit(ctx, { id: admin.id, username: admin.username }, `admin_${args.action}`,
        { id: target.id, username: target.username }, message);
      return { ok: true, error: null, message };
    },
  }),

  adminListResetRequests: defineAction({
    description: "Admin: danh sách yêu cầu đặt lại mật khẩu đang chờ và gần đây.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      requests: z.array(z.object({
        id: z.number(), accountId: z.number().nullable(), username: z.string().nullable(),
        email: z.string().nullable(), identifier: z.string(), status: z.string(),
        createdAt: z.string(),
      })),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED, requests: [] };
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.passwordResetRequests)
        .orderBy(desc(schema.passwordResetRequests.id)).limit(50);
      const requests = [];
      for (const row of rows) {
        let username: string | null = null;
        let email: string | null = null;
        if (row.accountId) {
          const [account] = await db.select().from(schema.accounts)
            .where(eq(schema.accounts.id, row.accountId)).limit(1);
          username = account?.username ?? null;
          email = account?.email ?? null;
        }
        requests.push({
          id: row.id, accountId: row.accountId, username, email,
          identifier: row.identifier, status: row.status,
          createdAt: row.createdAt.toISOString(),
        });
      }
      return { ok: true, error: null, requests };
    },
  }),

  adminIssueResetCode: defineAction({
    description: "Admin: cấp mã đặt lại mật khẩu dùng một lần, hạn 24 giờ, cho một tài khoản (mã hiện một lần để admin chuyển cho người dùng).",
    request: z.object({
      token: z.string().min(1).max(200),
      targetId: z.number().int().min(1),
      requestId: z.number().int().min(1).optional(),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(),
      code: z.string().nullable(), expiresAt: z.string().nullable(),
      username: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED, code: null, expiresAt: null, username: null };
      const db = ctx.db<typeof schema>();
      const [target] = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.id, args.targetId)).limit(1);
      if (!target) return { ok: false, error: "Không tìm thấy tài khoản.", code: null, expiresAt: null, username: null };
      const { code, expiresAt } = await issueRecoveryCode(
        ctx, target.id, "admin_reset", 24 * 60 * 60 * 1000);
      await db.update(schema.passwordResetRequests)
        .set({ status: "fulfilled", resolvedAt: new Date(), resolvedBy: admin.id })
        .where(and(
          eq(schema.passwordResetRequests.accountId, target.id),
          eq(schema.passwordResetRequests.status, "pending"),
        ));
      await audit(ctx, { id: admin.id, username: admin.username }, "admin_issue_reset_code",
        { id: target.id, username: target.username },
        `Cấp mã đặt lại mật khẩu hạn 24 giờ${args.requestId ? ` (yêu cầu #${args.requestId})` : ""}`);
      return { ok: true, error: null, code, expiresAt: expiresAt.toISOString(), username: target.username };
    },
  }),

  adminDismissResetRequest: defineAction({
    description: "Admin: bỏ qua một yêu cầu đặt lại mật khẩu.",
    request: z.object({
      token: z.string().min(1).max(200),
      requestId: z.number().int().min(1),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED };
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.passwordResetRequests)
        .where(eq(schema.passwordResetRequests.id, args.requestId)).limit(1);
      if (!row) return { ok: false, error: "Không tìm thấy yêu cầu." };
      await db.update(schema.passwordResetRequests)
        .set({ status: "dismissed", resolvedAt: new Date(), resolvedBy: admin.id })
        .where(eq(schema.passwordResetRequests.id, args.requestId));
      await audit(ctx, { id: admin.id, username: admin.username }, "admin_dismiss_reset_request",
        row.accountId ? { id: row.accountId, username: row.identifier } : null,
        `Bỏ qua yêu cầu #${row.id}`);
      return { ok: true, error: null };
    },
  }),

  adminUpdateSettings: defineAction({
    description: "Admin: bật/tắt đăng ký, chế độ bảo trì, thông báo hệ thống và giới hạn tài khoản/online.",
    request: z.object({
      token: z.string().min(1).max(200),
      registrationOpen: z.boolean(),
      maintenanceMode: z.boolean(),
      announcement: z.string().max(280),
      maxAccounts: z.number().int().min(10).max(1_000_000),
      maxConcurrent: z.number().int().min(1).max(1_000_000),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable(), message: z.string().nullable() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED, message: null };
      await setConfig(ctx, "registration_open", args.registrationOpen ? "1" : "0");
      await setConfig(ctx, "maintenance_mode", args.maintenanceMode ? "1" : "0");
      await setConfig(ctx, "announcement", args.announcement.trim());
      await setConfig(ctx, "max_accounts", String(args.maxAccounts));
      await setConfig(ctx, "max_concurrent", String(args.maxConcurrent));
      const message = `Đăng ký ${args.registrationOpen ? "mở" : "đóng"} · bảo trì ${args.maintenanceMode ? "BẬT" : "tắt"} · tối đa ${args.maxAccounts} tài khoản / ${args.maxConcurrent} online`
        + (args.announcement.trim() ? ` · thông báo: “${args.announcement.trim()}”` : " · không có thông báo");
      await audit(ctx, { id: admin.id, username: admin.username }, "admin_update_settings", null, message);
      return { ok: true, error: null, message };
    },
  }),

  adminAuditLog: defineAction({
    description: "Admin: nhật ký thao tác quản trị và đặt lại mật khẩu gần đây.",
    request: z.object({
      token: z.string().min(1).max(200),
      page: z.number().int().min(1).max(10000),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      total: z.number(),
      entries: z.array(z.object({
        id: z.number(), adminUsername: z.string(), action: z.string(),
        targetUsername: z.string().nullable(), details: z.string().nullable(),
        createdAt: z.string(),
      })),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED, total: 0, entries: [] };
      const db = ctx.db<typeof schema>();
      const [totalRow] = await db.select({ value: count() }).from(schema.adminAuditLog);
      const rows = await db.select().from(schema.adminAuditLog)
        .orderBy(desc(schema.adminAuditLog.id))
        .limit(30).offset((args.page - 1) * 30);
      return {
        ok: true, error: null, total: totalRow?.value ?? 0,
        entries: rows.map((r) => ({
          id: r.id, adminUsername: r.adminUsername, action: r.action,
          targetUsername: r.targetUsername, details: r.details,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),


  adminNotifications: defineAction({
    description: "Admin: hộp thư thông báo đăng ký mới/danh sách chờ (chưa đọc lưu bền vững, trạng thái đọc riêng từng Admin) kèm danh sách chờ chi tiết và cài đặt thông báo.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      unreadCount: z.number(),
      notifications: z.array(adminNotificationSchema),
      waitlist: z.array(waitlistEntrySchema),
      settings: notificationSettingsSchema,
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) {
        return {
          ok: false, error: ADMIN_DENIED, unreadCount: 0, notifications: [],
          waitlist: [], settings: { ...DEFAULT_NOTIFICATION_SETTINGS },
        };
      }
      const { notifications, unreadCount } = await loadAdminNotifications(ctx, admin.id);
      return {
        ok: true, error: null, unreadCount, notifications,
        waitlist: await waitlistEntries(ctx),
        settings: await notificationSettings(ctx, admin.id),
      };
    },
  }),

  adminMarkNotificationsRead: defineAction({
    description: "Admin: đánh dấu đã đọc một thông báo hoặc tất cả (chỉ ảnh hưởng Admin đang đăng nhập).",
    request: z.object({
      token: z.string().min(1).max(200),
      notificationId: z.number().int().min(1).optional(),
      all: z.boolean(),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), unreadCount: z.number(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED, unreadCount: 0 };
      const db = ctx.db<typeof schema>();
      if (args.all) {
        const rows = await db.select({ id: schema.adminNotifications.id })
          .from(schema.adminNotifications);
        for (const row of rows) {
          await db.insert(schema.adminNotificationReads)
            .values({ notificationId: row.id, adminAccountId: admin.id })
            .onConflictDoNothing();
        }
      } else if (args.notificationId) {
        const [row] = await db.select().from(schema.adminNotifications)
          .where(eq(schema.adminNotifications.id, args.notificationId)).limit(1);
        if (!row) return { ok: false, error: "Không tìm thấy thông báo.", unreadCount: 0 };
        await db.insert(schema.adminNotificationReads)
          .values({ notificationId: row.id, adminAccountId: admin.id })
          .onConflictDoNothing();
      }
      const { unreadCount } = await loadAdminNotifications(ctx, admin.id);
      return { ok: true, error: null, unreadCount };
    },
  }),

  adminUpdateNotificationSettings: defineAction({
    description: "Admin: bật/tắt toast trong game, âm thanh, thông báo trình duyệt và cảnh báo danh sách chờ (lưu riêng cho từng Admin).",
    request: z.object({
      token: z.string().min(1).max(200),
      toast: z.boolean(), sound: z.boolean(),
      browser: z.boolean(), waitlistAlerts: z.boolean(),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(),
      settings: notificationSettingsSchema,
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) {
        return { ok: false, error: ADMIN_DENIED, settings: { ...DEFAULT_NOTIFICATION_SETTINGS } };
      }
      const settings: AdminNotificationSettings = {
        toast: args.toast, sound: args.sound,
        browser: args.browser, waitlistAlerts: args.waitlistAlerts,
      };
      await setConfig(ctx, `admin_notif_settings:${admin.id}`, JSON.stringify(settings));
      return { ok: true, error: null, settings };
    },
  }),


  /* ---------- Đồng bộ ví + thông báo người chơi ---------- */

  syncWallet: defineAction({
    description: "Đồng bộ số dư ví khách/tiền quán phía máy chủ và thông báo chưa đọc (Admin nạp tiền, vé số trúng).",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(),
      saveVersion: z.number(), ownerMoneyK: z.number(), guestWalletK: z.number(),
      notifications: z.array(z.object({
        id: z.number(), kind: z.string(), title: z.string(), body: z.string(),
        amountK: z.number().nullable(), wallet: z.string().nullable(), createdAt: z.string(),
      })),
      lotteryWaiting: z.number(), lotteryWonUnclaimed: z.number(),
    }),
    async handler(ctx, args) {
      const empty = {
        ok: false, error: "Phiên đăng nhập đã hết hạn.", saveVersion: 0,
        ownerMoneyK: 0, guestWalletK: 0, notifications: [],
        lotteryWaiting: 0, lotteryWonUnclaimed: 0,
      };
      const account = await accountForToken(ctx, args.token);
      if (!account) return empty;
      await runDueDraws(ctx);
      const loaded = await loadSave(ctx, account.id);
      const balances = loaded ? balancesOf(loaded.state) : { owner: 0, guest: 600 };
      const db = ctx.db<typeof schema>();
      const notifications = await db.select().from(schema.playerNotifications)
        .where(eq(schema.playerNotifications.accountId, account.id))
        .orderBy(desc(schema.playerNotifications.id)).limit(30);
      const tickets = await db.select().from(schema.lotteryTickets)
        .where(eq(schema.lotteryTickets.accountId, account.id));
      return {
        ok: true, error: null,
        saveVersion: loaded?.version ?? 0,
        ownerMoneyK: balances.owner, guestWalletK: balances.guest,
        notifications: notifications.filter((n) => !n.readAt).map((n) => ({
          id: n.id, kind: n.kind, title: n.title, body: n.body,
          amountK: n.amountK, wallet: n.wallet, createdAt: n.createdAt.toISOString(),
        })),
        lotteryWaiting: tickets.filter((t) => t.status === "waiting").length,
        lotteryWonUnclaimed: tickets.filter((t) => t.status === "won").length,
      };
    },
  }),

  ackPlayerNotifications: defineAction({
    description: "Đánh dấu đã đọc các thông báo trong game của chính người chơi.",
    request: z.object({
      token: z.string().min(1).max(200),
      ids: z.array(z.number().int().min(1)).max(50),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
      const db = ctx.db<typeof schema>();
      for (const id of args.ids) {
        await db.update(schema.playerNotifications).set({ readAt: new Date() })
          .where(and(
            eq(schema.playerNotifications.id, id),
            eq(schema.playerNotifications.accountId, account.id),
          ));
      }
      return { ok: true, error: null };
    },
  }),

  /* ---------- Admin: nạp tiền trong game ---------- */

  adminMoneyReport: defineAction({
    description: "Admin: báo cáo nạp tiền trong game, giao dịch gần đây, người nhận nhiều nhất và tìm người chơi kèm số dư hai ví.",
    request: z.object({
      token: z.string().min(1).max(200),
      query: z.string().max(80),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(),
      settings: moneySettingsSchema,
      stats: z.object({
        toppedTodayK: z.number(), toppedWeekK: z.number(),
        toppedGuestK: z.number(), toppedOwnerK: z.number(),
        debitedTodayK: z.number(), txnCount: z.number(),
      }),
      transactions: z.array(walletTxnSchema),
      topRecipients: z.array(z.object({
        accountId: z.number(), username: z.string().nullable(), totalK: z.number(),
      })),
      players: z.array(adminUserSchema),
    }),
    async handler(ctx, args) {
      const settings = await moneySettings(ctx);
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) {
        return {
          ok: false, error: ADMIN_DENIED, settings,
          stats: { toppedTodayK: 0, toppedWeekK: 0, toppedGuestK: 0, toppedOwnerK: 0, debitedTodayK: 0, txnCount: 0 },
          transactions: [], topRecipients: [], players: [],
        };
      }
      const db = ctx.db<typeof schema>();
      const txns = await db.select().from(schema.walletTransactions)
        .orderBy(desc(schema.walletTransactions.id)).limit(500);
      const todayStart = saigonDayStart(new Date()).getTime();
      const weekStart = saigonDayStart(new Date(), 6).getTime();
      const sum = (rows: typeof txns) => rows.reduce((a, t) => a + t.amountK, 0);
      const topups = txns.filter((t) => t.kind === "topup" || t.kind === "reversal");
      const byRecipient = new Map<number, number>();
      for (const t of topups) {
        byRecipient.set(t.accountId, (byRecipient.get(t.accountId) ?? 0) + t.amountK);
      }
      const accounts = await db.select().from(schema.accounts);
      const nameById = new Map(accounts.map((a) => [a.id, a.username]));
      const q = args.query.trim().toLowerCase();
      let players = await buildUserSummaries(ctx);
      if (q) {
        players = players.filter((u) => u.username.toLowerCase().includes(q)
          || u.email.toLowerCase().includes(q)
          || (u.characterName ?? "").toLowerCase().includes(q));
      }
      return {
        ok: true, error: null, settings,
        stats: {
          toppedTodayK: sum(topups.filter((t) => t.createdAt.getTime() >= todayStart)),
          toppedWeekK: sum(topups.filter((t) => t.createdAt.getTime() >= weekStart)),
          toppedGuestK: sum(topups.filter((t) => t.wallet === "guest")),
          toppedOwnerK: sum(topups.filter((t) => t.wallet === "owner")),
          debitedTodayK: -sum(txns.filter((t) => t.kind === "debit" && t.createdAt.getTime() >= todayStart)),
          txnCount: txns.length,
        },
        transactions: await txnOuts(ctx, txns.slice(0, 50)),
        topRecipients: [...byRecipient.entries()]
          .map(([accountId, totalK]) => ({ accountId, username: nameById.get(accountId) ?? null, totalK }))
          .sort((a, b) => b.totalK - a.totalK).slice(0, 8),
        players: players.slice(0, 20),
      };
    },
  }),

  adminTopUp: defineAction({
    description: "Admin: nạp/trừ/hoàn tác tiền trong game vào ví khách hoặc tiền quán của người chơi (có giới hạn, chống gửi trùng, ghi sổ + thông báo).",
    request: z.object({
      token: z.string().min(1).max(200),
      targetId: z.number().int().min(1),
      wallet: z.enum(["guest", "owner"]),
      kind: z.enum(["topup", "debit", "reversal"]),
      amountK: z.number().int().min(1).max(2_000_000),
      reason: z.string().trim().min(1).max(200),
      idempotencyKey: z.string().min(8).max(80),
      reversesId: z.number().int().min(1).optional(),
      allowNegative: z.boolean().optional(),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), message: z.string().nullable(),
      duplicate: z.boolean(),
      balanceAfterK: z.number().nullable(),
      transaction: walletTxnSchema.nullable(),
    }),
    async handler(ctx, args) {
      const fail = (error: string) => ({
        ok: false, error, message: null, duplicate: false,
        balanceAfterK: null, transaction: null,
      });
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return fail(ADMIN_DENIED);
      const db = ctx.db<typeof schema>();
      const [duplicate] = await db.select().from(schema.walletTransactions)
        .where(eq(schema.walletTransactions.idempotencyKey, args.idempotencyKey)).limit(1);
      if (duplicate) {
        const [out] = await txnOuts(ctx, [duplicate]);
        return {
          ok: true, error: null, duplicate: true,
          message: "Giao dịch này đã được ghi trước đó (chống gửi trùng) — không nạp hai lần.",
          balanceAfterK: duplicate.balanceAfterK, transaction: out ?? null,
        };
      }
      const [target] = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.id, args.targetId)).limit(1);
      if (!target) return fail("Không tìm thấy tài khoản người chơi.");
      const settings = await moneySettings(ctx);
      let deltaK = args.kind === "topup" ? args.amountK : -args.amountK;
      let reversesId: number | null = null;
      if (args.kind === "reversal") {
        if (!args.reversesId) return fail("Hoàn tác cần chọn giao dịch gốc.");
        const [original] = await db.select().from(schema.walletTransactions)
          .where(eq(schema.walletTransactions.id, args.reversesId)).limit(1);
        if (!original) return fail("Không tìm thấy giao dịch gốc.");
        if (original.accountId !== target.id || original.wallet !== args.wallet) {
          return fail("Giao dịch gốc không thuộc người chơi/ví đã chọn.");
        }
        if (original.kind !== "topup" && original.kind !== "debit") {
          return fail("Chỉ hoàn tác được giao dịch nạp/trừ của Admin.");
        }
        const [already] = await db.select().from(schema.walletTransactions)
          .where(eq(schema.walletTransactions.reversesId, original.id)).limit(1);
        if (already) return fail("Giao dịch này đã được hoàn tác rồi.");
        deltaK = -original.amountK;
        reversesId = original.id;
      }
      if (Math.abs(deltaK) > settings.topupPerTxLimitK) {
        return fail(`Vượt trần một giao dịch ${settings.topupPerTxLimitK.toLocaleString("vi-VN")}k. ` +
          "Chia nhỏ hoặc nâng trần trong cài đặt nạp tiền.");
      }
      if (deltaK > 0 && args.kind === "topup") {
        const todayStart = saigonDayStart(new Date());
        const todays = await db.select().from(schema.walletTransactions)
          .where(eq(schema.walletTransactions.accountId, target.id));
        const creditedToday = todays
          .filter((t) => (t.kind === "topup" || t.kind === "reversal")
            && t.createdAt.getTime() >= todayStart.getTime())
          .reduce((a, t) => a + t.amountK, 0);
        if (creditedToday + deltaK > settings.topupDailyLimitK) {
          return fail(`Vượt trần nạp trong ngày cho ${target.username}: đã nạp ` +
            `${creditedToday.toLocaleString("vi-VN")}k/${settings.topupDailyLimitK.toLocaleString("vi-VN")}k.`);
        }
      }
      const loaded = await loadSave(ctx, target.id);
      if (!loaded) {
        return fail(`${target.username} chưa tạo nhân vật nên chưa có ví để nạp. ` +
          "Hãy để người chơi vào game tạo nhân vật trước.");
      }
      const before = balancesOf(loaded.state);
      const balanceBeforeK = args.wallet === "owner" ? before.owner : before.guest;
      if (balanceBeforeK + deltaK < 0 && !args.allowNegative) {
        return fail(`Số dư ${WALLET_LABEL[args.wallet]} của ${target.username} chỉ còn ` +
          `${balanceBeforeK.toLocaleString("vi-VN")}k, không trừ âm được. ` +
          "Nếu cố ý cho âm, hãy bật tùy chọn cho phép số dư âm.");
      }
      const historyLine = args.wallet === "guest"
        ? `Admin ${admin.username} ${deltaK >= 0 ? "nạp" : "điều chỉnh"} ${deltaK >= 0 ? "+" : ""}${deltaK.toLocaleString("vi-VN")}k vào ví khách (${args.reason})`
        : undefined;
      const applied = await applyWalletDelta(ctx, target.id, args.wallet, deltaK, historyLine);
      if (!applied) return fail("Không ghi được vào bản lưu của người chơi.");
      const [inserted] = await db.insert(schema.walletTransactions).values({
        accountId: target.id, adminAccountId: admin.id, adminUsername: admin.username,
        wallet: args.wallet, kind: args.kind, amountK: deltaK,
        balanceAfterK: applied.balanceAfterK, reason: args.reason,
        idempotencyKey: args.idempotencyKey, reversesId,
      }).returning();
      const verb = args.kind === "topup" ? "nạp" : args.kind === "debit" ? "trừ" : "hoàn tác";
      await notifyPlayer(ctx, target.id,
        args.kind === "topup" ? "topup" : args.kind === "debit" ? "debit" : "reversal",
        deltaK >= 0
          ? `💰 Admin đã nạp ${deltaK.toLocaleString("vi-VN")}k vào ${WALLET_LABEL[args.wallet]}`
          : `💰 Admin đã điều chỉnh ${deltaK.toLocaleString("vi-VN")}k ở ${WALLET_LABEL[args.wallet]}`,
        `Lý do: ${args.reason}. Số dư mới: ${applied.balanceAfterK.toLocaleString("vi-VN")}k (tiền trong game).`,
        deltaK, args.wallet);
      await audit(ctx, { id: admin.id, username: admin.username },
        `admin_money_${args.kind}`, { id: target.id, username: target.username },
        `${verb} ${deltaK}k ${WALLET_LABEL[args.wallet]} · số dư sau ${applied.balanceAfterK}k · ${args.reason}`);
      const [out] = inserted ? await txnOuts(ctx, [inserted]) : [];
      return {
        ok: true, error: null, duplicate: false,
        message: `Đã ${verb} ${Math.abs(deltaK).toLocaleString("vi-VN")}k ${deltaK >= 0 ? "vào" : "khỏi"} ` +
          `${WALLET_LABEL[args.wallet]} của ${target.username}. Số dư mới ${applied.balanceAfterK.toLocaleString("vi-VN")}k. ` +
          "Người chơi nhận thông báo trong game.",
        balanceAfterK: applied.balanceAfterK, transaction: out ?? null,
      };
    },
  }),

  adminUpdateMoneySettings: defineAction({
    description: "Admin: cài đặt trần nạp tiền và vé số mô phỏng (giá vé, trần vé/ngày, hệ số thưởng, bật/tắt).",
    request: z.object({
      token: z.string().min(1).max(200),
      topupPerTxLimitK: z.number().int().min(1_000).max(2_000_000),
      topupDailyLimitK: z.number().int().min(1_000).max(5_000_000),
      lotteryEnabled: z.boolean(),
      ticketPriceK: z.number().int().min(1).max(1_000),
      dailyTicketCap: z.number().int().min(1).max(200),
      prizeMultiplier: z.number().min(0.1).max(10),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), message: z.string().nullable(),
      settings: moneySettingsSchema,
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) {
        return { ok: false, error: ADMIN_DENIED, message: null, settings: await moneySettings(ctx) };
      }
      const settings: MoneySettings = {
        topupPerTxLimitK: args.topupPerTxLimitK,
        topupDailyLimitK: args.topupDailyLimitK,
        lotteryEnabled: args.lotteryEnabled,
        ticketPriceK: args.ticketPriceK,
        dailyTicketCap: args.dailyTicketCap,
        prizeMultiplier: args.prizeMultiplier,
      };
      await setConfig(ctx, "money_settings", JSON.stringify(settings));
      await audit(ctx, { id: admin.id, username: admin.username }, "admin_money_settings", null,
        `trần/giao dịch ${settings.topupPerTxLimitK}k · trần/ngày ${settings.topupDailyLimitK}k · ` +
        `vé số ${settings.lotteryEnabled ? "bật" : "tắt"} giá ${settings.ticketPriceK}k ` +
        `trần ${settings.dailyTicketCap} vé/ngày · hệ số thưởng x${settings.prizeMultiplier}`);
      return {
        ok: true, error: null, settings,
        message: "Đã lưu cài đặt nạp tiền & vé số mô phỏng.",
      };
    },
  }),

  /* ---------- Vé số mô phỏng phía người chơi ---------- */

  getLotteryState: defineAction({
    description: "Trạng thái vé số mô phỏng: đài/kỳ quay sắp tới, vé của tôi, kết quả gần đây, trần mua và lịch sử chi tiêu.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(),
      settings: moneySettingsSchema,
      nowIso: z.string(), today: z.string(),
      guestWalletK: z.number(), debtK: z.number(),
      stations: z.array(z.object({
        id: z.string(), name: z.string(), region: z.string(),
        weekdays: z.array(z.number()), drawTime: z.string(), digits: z.number(),
        nextDate: z.string(), nextDrawAt: z.string(), seedHash: z.string(),
        salesCutoffAt: z.string(),
        drawsToday: z.boolean(),
      })),
      tickets: z.array(lotteryTicketSchema),
      recentDraws: z.array(lotteryDrawSchema),
      /** Bảng quay ngày: đài hôm nay, đếm ngược kỳ kế, vé chờ/trúng của tôi. */
      daily: z.object({
        todayStations: z.array(z.object({
          stationId: z.string(), stationName: z.string(), region: z.string(),
          drawTime: z.string(), drawAt: z.string(), salesCutoffAt: z.string(),
          status: z.enum(["upcoming", "cutoff", "drawn"]),
          seedHash: z.string(),
          myWaiting: z.number(), myWon: z.number(),
        })),
        nextDraw: z.object({
          stationName: z.string(), region: z.string(),
          drawAt: z.string(), salesCutoffAt: z.string(),
        }).nullable(),
        pendingTickets: z.number(), claimableK: z.number(),
      }),
      todayBought: z.number(), effectiveDailyCap: z.number(),
      selfDailyCap: z.number().nullable(), pausedUntil: z.string().nullable(),
      spending: z.object({
        todayK: z.number(), totalK: z.number(), prizeClaimedK: z.number(),
        prizeUnclaimedK: z.number(), ticketsTotal: z.number(), winsTotal: z.number(),
      }),
      collectionDesignIds: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const settings = await moneySettings(ctx);
      const account = await accountForToken(ctx, args.token);
      const now = new Date();
      const base = {
        settings, nowIso: now.toISOString(), today: saigonParts(now).date,
        guestWalletK: 0, debtK: 0, stations: [], tickets: [], recentDraws: [],
        daily: { todayStations: [], nextDraw: null, pendingTickets: 0, claimableK: 0 },
        todayBought: 0, effectiveDailyCap: settings.dailyTicketCap,
        selfDailyCap: null, pausedUntil: null,
        spending: { todayK: 0, totalK: 0, prizeClaimedK: 0, prizeUnclaimedK: 0, ticketsTotal: 0, winsTotal: 0 },
        collectionDesignIds: [],
      };
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn.", ...base };
      await runDueDraws(ctx);
      const db = ctx.db<typeof schema>();
      const loaded = await loadSave(ctx, account.id);
      const balances = loaded ? balancesOf(loaded.state) : { owner: 0, guest: 600 };
      const customer = loaded?.state.customer as
        { work?: { debt?: { amount?: unknown } | null } } | undefined;
      const debtK = typeof customer?.work?.debt?.amount === "number"
        ? customer.work.debt.amount : 0;
      const stations = [];
      for (const station of LOTTERY_STATIONS) {
        const buyable = await buyableDraw(ctx, station);
        stations.push({
          id: station.id, name: station.name, region: station.region,
          weekdays: station.weekdays, drawTime: station.drawTime, digits: station.digits,
          nextDate: buyable.date, nextDrawAt: buyable.drawAt,
          seedHash: buyable.draw.seedHash,
          salesCutoffAt: new Date(
            new Date(buyable.drawAt).getTime() - LOTTERY_SALES_CUTOFF_MIN * 60_000,
          ).toISOString(),
          drawsToday: station.weekdays.includes(saigonParts(now).weekday),
        });
      }
      const tickets = await db.select().from(schema.lotteryTickets)
        .where(eq(schema.lotteryTickets.accountId, account.id))
        .orderBy(desc(schema.lotteryTickets.id)).limit(120);
      const draws = await db.select().from(schema.lotteryDraws)
        .where(and(eq(schema.lotteryDraws.status, "drawn"), eq(schema.lotteryDraws.isTest, 0)))
        .orderBy(desc(schema.lotteryDraws.id)).limit(30);
      const todayStart = saigonDayStart(now).getTime();
      const todayTickets = tickets.filter((t) => t.createdAt.getTime() >= todayStart);
      const [playerSettings] = await db.select().from(schema.lotteryPlayerSettings)
        .where(eq(schema.lotteryPlayerSettings.accountId, account.id)).limit(1);
      const selfDailyCap = playerSettings?.selfDailyCap ?? null;
      // Bảng trạng thái quay ngày hôm nay (đài theo lịch tuần).
      const todayDate = saigonParts(now).date;
      const todayStations = [];
      for (const station of stationsOn(todayDate)) {
        const draw = await ensureDraw(ctx, station, todayDate, false);
        const drawAt = drawAtIso(station, todayDate);
        const cutoffAt = new Date(
          new Date(drawAt).getTime() - LOTTERY_SALES_CUTOFF_MIN * 60_000,
        ).toISOString();
        const mine = tickets.filter(
          (t) => t.stationId === station.id && t.drawDate === todayDate,
        );
        todayStations.push({
          stationId: station.id, stationName: station.name, region: station.region,
          drawTime: station.drawTime, drawAt, salesCutoffAt: cutoffAt,
          status: (draw.status === "drawn" ? "drawn"
            : now.getTime() >= new Date(cutoffAt).getTime() ? "cutoff" : "upcoming") as
            "upcoming" | "cutoff" | "drawn",
          seedHash: draw.seedHash,
          myWaiting: mine.filter((t) => t.status === "waiting").length,
          myWon: mine.filter((t) => t.status === "won").length,
        });
      }
      todayStations.sort((a, b) => a.drawAt.localeCompare(b.drawAt));
      const nextStation = stations
        .map((st) => ({
          stationName: st.name, region: st.region,
          drawAt: st.nextDrawAt, salesCutoffAt: st.salesCutoffAt,
        }))
        .sort((a, b) => a.drawAt.localeCompare(b.drawAt))[0] ?? null;
      return {
        ok: true, error: null, settings,
        nowIso: now.toISOString(), today: saigonParts(now).date,
        guestWalletK: balances.guest, debtK, stations,
        tickets: tickets.map(ticketOut),
        recentDraws: draws.map(drawOut),
        daily: {
          todayStations,
          nextDraw: nextStation,
          pendingTickets: tickets.filter((t) => t.status === "waiting").length,
          claimableK: tickets.filter((t) => t.status === "won")
            .reduce((a, t) => a + t.prizeK, 0),
        },
        todayBought: todayTickets.length,
        effectiveDailyCap: Math.min(settings.dailyTicketCap, selfDailyCap ?? settings.dailyTicketCap),
        selfDailyCap,
        pausedUntil: playerSettings?.pausedUntil?.toISOString() ?? null,
        spending: {
          todayK: todayTickets.reduce((a, t) => a + t.priceK, 0),
          totalK: tickets.reduce((a, t) => a + t.priceK, 0),
          prizeClaimedK: tickets.filter((t) => t.status === "claimed")
            .reduce((a, t) => a + t.prizeK, 0),
          prizeUnclaimedK: tickets.filter((t) => t.status === "won")
            .reduce((a, t) => a + t.prizeK, 0),
          ticketsTotal: tickets.length,
          winsTotal: tickets.filter((t) => t.status === "won" || t.status === "claimed").length,
        },
        collectionDesignIds: [...new Set(tickets.map((t) => t.designId))],
      };
    },
  }),

  buyLotteryTickets: defineAction({
    description: "Mua vé số mô phỏng bằng ví khách từ cô bán vé số (trần/ngày, không mua khi say/còn nợ ghi sổ, chống gửi trùng).",
    request: z.object({
      token: z.string().min(1).max(200),
      stationId: z.string().min(1).max(40),
      designId: z.string().min(1).max(40),
      numbers: z.array(z.string().regex(/^\d{5,6}$/)).min(1).max(50),
      symbol: z.string().max(8).optional(),
      giftToName: z.string().max(60).optional(),
      groupLabel: z.string().max(60).optional(),
      sharePercent: z.number().int().min(10).max(100),
      intoxicated: z.boolean(),
      idempotencyKey: z.string().min(8).max(80),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), message: z.string().nullable(),
      duplicate: z.boolean(),
      tickets: z.array(lotteryTicketSchema),
      totalK: z.number(), guestWalletK: z.number().nullable(), saveVersion: z.number(),
    }),
    async handler(ctx, args) {
      const fail = (error: string) => ({
        ok: false, error, message: null, duplicate: false, tickets: [],
        totalK: 0, guestWalletK: null, saveVersion: 0,
      });
      const account = await accountForToken(ctx, args.token);
      if (!account) return fail("Phiên đăng nhập đã hết hạn.");
      const db = ctx.db<typeof schema>();
      const [duplicate] = await db.select().from(schema.walletTransactions)
        .where(eq(schema.walletTransactions.idempotencyKey, args.idempotencyKey)).limit(1);
      if (duplicate) {
        const loaded = await loadSave(ctx, account.id);
        return {
          ok: true, error: null, duplicate: true,
          message: "Đơn mua vé này đã được ghi trước đó — không trừ tiền hai lần.",
          tickets: [], totalK: -duplicate.amountK,
          guestWalletK: duplicate.balanceAfterK, saveVersion: loaded?.version ?? 0,
        };
      }
      const settings = await moneySettings(ctx);
      if (!settings.lotteryEnabled) {
        return fail("Admin đang tạm tắt vé số mô phỏng. Cô bán vé số hẹn bạn dịp khác nhé!");
      }
      if (args.intoxicated) {
        return fail("Bạn đang say — cô bán vé số không bán lúc này. Uống nước lọc, nghỉ cho tỉnh táo rồi hẵng mua nhé.");
      }
      const station = stationById(args.stationId);
      if (!station) return fail("Đài quay không hợp lệ.");
      if (!designById(args.designId)) return fail("Mẫu vé không hợp lệ.");
      if (args.numbers.some((n) => n.length !== station.digits)) {
        return fail(`Đài ${station.name} dùng vé ${station.digits} chữ số.`);
      }
      await runDueDraws(ctx);
      const loaded = await loadSave(ctx, account.id);
      if (!loaded) return fail("Hãy tạo nhân vật và vào vai khách trước khi mua vé.");
      const customer = loaded.state.customer as
        { work?: { debt?: { amount?: unknown } | null } } | undefined;
      const debtK = typeof customer?.work?.debt?.amount === "number"
        ? customer.work.debt.amount : 0;
      if (debtK > 0) {
        return fail(`Bạn còn nợ ghi sổ ${debtK.toLocaleString("vi-VN")}k. ` +
          "Không mua vé bằng tiền nợ — đi làm trả nợ trước, vé số chỉ mua bằng tiền dư nhé.");
      }
      const [playerSettings] = await db.select().from(schema.lotteryPlayerSettings)
        .where(eq(schema.lotteryPlayerSettings.accountId, account.id)).limit(1);
      if (playerSettings?.pausedUntil && playerSettings.pausedUntil.getTime() > Date.now()) {
        return fail(`Bạn đang tự tạm dừng mua vé đến ${playerSettings.pausedUntil.toLocaleString("vi-VN")}. ` +
          "Giữ lời hứa với mình nhé!");
      }
      const effectiveCap = Math.min(
        settings.dailyTicketCap, playerSettings?.selfDailyCap ?? settings.dailyTicketCap);
      const todayStart = saigonDayStart(new Date());
      const myTickets = await db.select().from(schema.lotteryTickets)
        .where(eq(schema.lotteryTickets.accountId, account.id));
      const todayBought = myTickets
        .filter((t) => t.createdAt.getTime() >= todayStart.getTime()).length;
      if (todayBought + args.numbers.length > effectiveCap) {
        return fail(`Hôm nay bạn đã mua ${todayBought}/${effectiveCap} vé (trần chơi có trách nhiệm). ` +
          "Mai mua tiếp nhé, đừng cố gỡ.");
      }
      const priceEachK = Math.max(1, Math.round((settings.ticketPriceK * args.sharePercent) / 100));
      const totalK = priceEachK * args.numbers.length;
      const balances = balancesOf(loaded.state);
      if (balances.guest < totalK) {
        return fail(`Ví khách còn ${balances.guest.toLocaleString("vi-VN")}k, chưa đủ mua ` +
          `${args.numbers.length} vé (${totalK.toLocaleString("vi-VN")}k). ` +
          "Đi làm kiếm tiền trước nhé — không ghi nợ mua vé.");
      }
      const buyable = await buyableDraw(ctx, station);
      if (buyable.draw.salesClosed === 1
        || buyable.draw.liveStatus === "live" || buyable.draw.liveStatus === "paused") {
        return fail(`Đài ${station.name} đang quay trực tiếp trong game — đã chốt bán vé kỳ này. ` +
          "Xem quay số và so vé, kỳ sau cô bán tiếp nhé!");
      }
      const applied = await applyWalletDelta(ctx, account.id, "guest", -totalK,
        `Mua ${args.numbers.length} vé số mô phỏng đài ${station.name} kỳ ${buyable.date} -${totalK.toLocaleString("vi-VN")}k`);
      if (!applied) return fail("Không trừ được ví khách.");
      await db.insert(schema.walletTransactions).values({
        accountId: account.id, adminAccountId: null, adminUsername: null,
        wallet: "guest", kind: "lottery_buy", amountK: -totalK,
        balanceAfterK: applied.balanceAfterK,
        reason: `Mua ${args.numbers.length} vé đài ${station.name} kỳ ${buyable.date}`,
        idempotencyKey: args.idempotencyKey, reversesId: null,
      });
      const created: LotteryTicketRow[] = [];
      for (const number of args.numbers) {
        const symbol = station.region === "bac"
          ? (args.symbol && /^\dĐB$/.test(args.symbol)
            ? args.symbol
            : `${1 + Math.floor(Math.random() * 9)}ĐB`)
          : "";
        const [row] = await db.insert(schema.lotteryTickets).values({
          accountId: account.id, stationId: station.id, region: station.region,
          drawDate: buyable.date, number, symbol,
          series: `${randomHex(1).toUpperCase()}${Math.floor(10 + Math.random() * 90)}`,
          serial: `VS-${station.id.toUpperCase()}-${buyable.date.replaceAll("-", "")}-${randomHex(4).toUpperCase()}`,
          designId: args.designId, priceK: priceEachK, status: "waiting",
          giftToName: args.giftToName?.trim() || null,
          groupLabel: args.groupLabel?.trim() || null,
          sharePercent: args.sharePercent,
        }).returning();
        if (row) created.push(row);
      }
      return {
        ok: true, error: null, duplicate: false,
        message: `Cô bán vé số đưa bạn ${created.length} vé đài ${station.name}, kỳ quay ` +
          `${buyable.date} lúc ${station.drawTime}. Chúc may mắn — vé mô phỏng trong game thôi nhé!`,
        tickets: created.map(ticketOut),
        totalK, guestWalletK: applied.balanceAfterK, saveVersion: applied.saveVersion,
      };
    },
  }),

  claimLotteryPrizes: defineAction({
    description: "Lĩnh thưởng vé số mô phỏng đã trúng vào ví khách (tiền trong game).",
    request: z.object({
      token: z.string().min(1).max(200),
      ticketIds: z.array(z.number().int().min(1)).max(100),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), message: z.string().nullable(),
      totalK: z.number(), claimedCount: z.number(),
      guestWalletK: z.number().nullable(), saveVersion: z.number(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) {
        return {
          ok: false, error: "Phiên đăng nhập đã hết hạn.", message: null,
          totalK: 0, claimedCount: 0, guestWalletK: null, saveVersion: 0,
        };
      }
      await runDueDraws(ctx);
      const db = ctx.db<typeof schema>();
      const won = await db.select().from(schema.lotteryTickets)
        .where(and(
          eq(schema.lotteryTickets.accountId, account.id),
          eq(schema.lotteryTickets.status, "won"),
        ));
      const toClaim = args.ticketIds.length
        ? won.filter((t) => args.ticketIds.includes(t.id)) : won;
      if (!toClaim.length) {
        return {
          ok: false, error: "Chưa có vé trúng nào chờ lĩnh thưởng.", message: null,
          totalK: 0, claimedCount: 0, guestWalletK: null, saveVersion: 0,
        };
      }
      // Đánh dấu đã lĩnh có điều kiện trước: bấm lĩnh hai lần/gửi trùng
      // chỉ lần đầu giành được vé, lần sau không cộng tiền nữa.
      const claimedRows: LotteryTicketRow[] = [];
      for (const ticket of toClaim) {
        const rows = await db.update(schema.lotteryTickets)
          .set({ status: "claimed", claimedAt: new Date() })
          .where(and(
            eq(schema.lotteryTickets.id, ticket.id),
            eq(schema.lotteryTickets.status, "won"),
          )).returning();
        if (rows.length) claimedRows.push(ticket);
      }
      if (!claimedRows.length) {
        return {
          ok: false, error: "Thưởng đã được lĩnh rồi — không lĩnh trùng được.",
          message: null, totalK: 0, claimedCount: 0,
          guestWalletK: null, saveVersion: 0,
        };
      }
      const totalK = claimedRows.reduce((a, t) => a + t.prizeK, 0);
      const applied = await applyWalletDelta(ctx, account.id, "guest", totalK,
        `Lĩnh thưởng ${claimedRows.length} vé số mô phỏng +${totalK.toLocaleString("vi-VN")}k vào ví khách`);
      if (!applied) {
        for (const ticket of claimedRows) {
          await db.update(schema.lotteryTickets)
            .set({ status: "won", claimedAt: null })
            .where(eq(schema.lotteryTickets.id, ticket.id));
        }
        return {
          ok: false, error: "Không cộng được vào ví khách.", message: null,
          totalK: 0, claimedCount: 0, guestWalletK: null, saveVersion: 0,
        };
      }
      await db.insert(schema.walletTransactions).values({
        accountId: account.id, adminAccountId: null, adminUsername: null,
        wallet: "guest", kind: "lottery_prize", amountK: totalK,
        balanceAfterK: applied.balanceAfterK,
        reason: `Lĩnh thưởng ${claimedRows.length} vé số mô phỏng`,
        idempotencyKey: `lottery-claim:${account.id}:${claimedRows.map((t) => t.id).join(",")}`,
        reversesId: null,
      }).onConflictDoNothing();
      return {
        ok: true, error: null,
        message: `🎉 Đã lĩnh ${totalK.toLocaleString("vi-VN")}k tiền trong game vào ví khách ` +
          `từ ${claimedRows.length} vé trúng. Nhớ khao bạn bè một bữa nhé!`,
        totalK, claimedCount: claimedRows.length,
        guestWalletK: applied.balanceAfterK, saveVersion: applied.saveVersion,
      };
    },
  }),

  setLotterySelfLimit: defineAction({
    description: "Người chơi tự đặt trần vé/ngày thấp hơn hoặc tạm dừng mua vé số mô phỏng (chơi có trách nhiệm).",
    request: z.object({
      token: z.string().min(1).max(200),
      selfDailyCap: z.number().int().min(1).max(200).nullable(),
      pauseDays: z.number().int().min(0).max(30),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), message: z.string().nullable(),
      selfDailyCap: z.number().nullable(), pausedUntil: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      if (!account) {
        return {
          ok: false, error: "Phiên đăng nhập đã hết hạn.", message: null,
          selfDailyCap: null, pausedUntil: null,
        };
      }
      const db = ctx.db<typeof schema>();
      const pausedUntil = args.pauseDays > 0
        ? new Date(Date.now() + args.pauseDays * 24 * 60 * 60 * 1000) : null;
      const [existing] = await db.select().from(schema.lotteryPlayerSettings)
        .where(eq(schema.lotteryPlayerSettings.accountId, account.id)).limit(1);
      if (existing) {
        await db.update(schema.lotteryPlayerSettings).set({
          selfDailyCap: args.selfDailyCap, pausedUntil, updatedAt: new Date(),
        }).where(eq(schema.lotteryPlayerSettings.accountId, account.id));
      } else {
        await db.insert(schema.lotteryPlayerSettings).values({
          accountId: account.id, selfDailyCap: args.selfDailyCap, pausedUntil,
        });
      }
      return {
        ok: true, error: null,
        message: pausedUntil
          ? `Đã tạm dừng mua vé đến ${pausedUntil.toLocaleString("vi-VN")}. Nghỉ ngơi, đi làm, nhậu vui thôi nhé!`
          : args.selfDailyCap
            ? `Đã tự đặt trần ${args.selfDailyCap} vé/ngày. Chơi có trách nhiệm nhé!`
            : "Đã gỡ giới hạn tự đặt (trần hệ thống của Admin vẫn áp dụng).",
        selfDailyCap: args.selfDailyCap,
        pausedUntil: pausedUntil?.toISOString() ?? null,
      };
    },
  }),

  runScheduledLotteryDraws: defineAction({
    description: "Lịch nền mỗi phút: quay tự động vé số mô phỏng theo giờ đài Nam 16:15/Trung 17:15/Bắc 18:15 (Asia/Saigon), chấm vé, hết hạn thưởng; idempotent.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(), drawn: z.number(), settledTickets: z.number(), serverNow: z.string(),
    }),
    async handler(ctx) {
      const r = await runDueDraws(ctx);
      return { ok: true, drawn: r.drawn, settledTickets: r.settledTickets, serverNow: new Date().toISOString() };
    },
  }),

  /* ---------- Admin: vé số mô phỏng ---------- */

  getLiveDraw: defineAction({
    description: "Phiên quay số trực tiếp trong game hiện tại: bảng giải đã công bố, vé của tôi để so, người trúng khi xong (vé mô phỏng).",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(),
      serverNow: z.string(),
      draw: lotteryDrawSchema.nullable(),
      myTickets: z.array(lotteryTicketSchema),
      ticketCount: z.number(),
      winners: z.array(z.object({
        username: z.string(), number: z.string(),
        prizeTier: z.string().nullable(), prizeK: z.number(),
        giftToName: z.string().nullable(),
      })),
      winnersCount: z.number(), totalPayoutK: z.number(),
    }),
    async handler(ctx, args) {
      const account = await accountForToken(ctx, args.token);
      const empty = {
        serverNow: new Date().toISOString(), draw: null, myTickets: [],
        ticketCount: 0, winners: [], winnersCount: 0, totalPayoutK: 0,
      };
      if (!account) return { ok: false, error: "Phiên đăng nhập đã hết hạn.", ...empty };
      let draw = await currentLiveDraw(ctx);
      if (draw) draw = await advanceLiveDraw(ctx, draw);
      if (!draw) return { ok: true, error: null, ...empty };
      const db = ctx.db<typeof schema>();
      const cleanDate = draw.drawDate.split("#")[0] ?? draw.drawDate;
      const sessionTickets = draw.isTest === 1 ? [] : await db.select().from(schema.lotteryTickets)
        .where(and(
          eq(schema.lotteryTickets.stationId, draw.stationId),
          eq(schema.lotteryTickets.drawDate, cleanDate),
        ));
      const myTickets = sessionTickets.filter((t) => t.accountId === account.id);
      const wonTickets = sessionTickets.filter((t) => t.status === "won" || t.status === "claimed");
      let winners: Array<{
        username: string; number: string; prizeTier: string | null;
        prizeK: number; giftToName: string | null;
      }> = [];
      if (draw.liveStatus === "done" && wonTickets.length) {
        const ids = [...new Set(wonTickets.map((t) => t.accountId))];
        const owners = await db.select().from(schema.accounts)
          .where(inArray(schema.accounts.id, ids));
        const nameOf = new Map(owners.map((a) => [a.id, a.username]));
        winners = wonTickets.slice(0, 20).map((t) => ({
          username: nameOf.get(t.accountId) ?? "khách",
          number: t.number, prizeTier: t.prizeTier, prizeK: t.prizeK,
          giftToName: t.giftToName,
        }));
      }
      return {
        ok: true, error: null, serverNow: new Date().toISOString(),
        draw: drawOut(draw),
        myTickets: myTickets.map(ticketOut),
        ticketCount: sessionTickets.length,
        winners,
        winnersCount: wonTickets.length,
        totalPayoutK: wonTickets.reduce((a, t) => a + t.prizeK, 0),
      };
    },
  }),

  adminLiveDrawControl: defineAction({
    description: "Admin điều khiển phiên quay số trực tiếp trong game: mở phiên, bắt đầu, công bố từng giải, tạm dừng, công bố hết, đổi tốc độ, hủy hoàn tiền (vé mô phỏng).",
    request: z.object({
      token: z.string().min(1).max(200),
      action: z.enum(["open", "start", "reveal_next", "pause", "resume", "reveal_all", "set_speed", "void"]),
      stationId: z.string().min(1).max(40).optional(),
      speed: z.enum(["fast", "medium", "suspense", "manual"]).optional(),
      isTest: z.boolean().optional(),
      scheduledInMinutes: z.number().int().min(0).max(1440).optional(),
      reason: z.string().max(200).optional(),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), message: z.string().nullable(),
      draw: lotteryDrawSchema.nullable(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED, message: null, draw: null };
      const db = ctx.db<typeof schema>();
      const fail = (error: string) => ({ ok: false, error, message: null, draw: null });
      let draw = await currentLiveDraw(ctx);
      if (draw && (draw.liveStatus === "open" || draw.liveStatus === "live" || draw.liveStatus === "paused")) {
        draw = await advanceLiveDraw(ctx, draw);
      }
      const active = draw && (draw.liveStatus === "open" || draw.liveStatus === "live" || draw.liveStatus === "paused")
        ? draw : null;

      if (args.action === "open") {
        if (active) return fail("Đang có một phiên quay trực tiếp chưa xong. Chốt hoặc hủy phiên đó trước.");
        const station = stationById(args.stationId ?? "");
        if (!station) return fail("Chọn đài quay trước nhé.");
        let session: LotteryDrawRow;
        if (args.isTest) {
          const today = saigonParts(new Date()).date;
          const seed = randomHex(16);
          const [row] = await db.insert(schema.lotteryDraws).values({
            stationId: station.id, region: station.region,
            drawDate: `${today}#live-test-${randomHex(3)}`,
            status: "scheduled", isTest: 1,
            seedHash: await sha256(seed), seed,
          }).returning();
          if (!row) return fail("Chưa mở được phiên quay thử.");
          session = row;
        } else {
          const buyable = await buyableDraw(ctx, station);
          session = buyable.draw;
          if (session.status !== "scheduled" || session.liveStatus === "done" || session.liveStatus === "void") {
            return fail("Kỳ này đã quay xong hoặc đã hủy — không quay lại được. Chọn đài/kỳ khác.");
          }
        }
        const tiers = revealTiersFor(station.region);
        const scheduledAt = args.scheduledInMinutes && args.scheduledInMinutes > 0
          ? new Date(Date.now() + args.scheduledInMinutes * 60_000) : null;
        await db.update(schema.lotteryDraws).set({
          liveStatus: "open", revealStep: 0, revealTotal: tiers.length,
          speed: args.speed ?? "fast", hostUsername: admin.username,
          salesClosed: 0, scheduledAt, openedAt: new Date(),
          startedAt: null, lastRevealAt: null, finishedAt: null, voidReason: null,
        }).where(eq(schema.lotteryDraws.id, session.id));
        const opened = await reloadDraw(ctx, session.id);
        await audit(ctx, { id: admin.id, username: admin.username }, "admin_lottery_live_open",
          null, `mở phiên quay trực tiếp đài ${station.name} kỳ ${opened.drawDate.split("#")[0]}${args.isTest ? " (QUAY THỬ, không chấm vé)" : ""} tốc độ ${args.speed ?? "fast"}`);
        // Báo người đang giữ vé kỳ này vào xem/so vé.
        if (!args.isTest) {
          const holders = await db.select().from(schema.lotteryTickets)
            .where(and(
              eq(schema.lotteryTickets.stationId, station.id),
              eq(schema.lotteryTickets.drawDate, opened.drawDate),
              eq(schema.lotteryTickets.status, "waiting"),
            ));
          for (const accountId of [...new Set(holders.map((t) => t.accountId))]) {
            await notifyPlayer(ctx, accountId, "lottery_draw",
              `📺 Sắp quay trực tiếp đài ${station.name}!`,
              "Admin sắp quay số trực tiếp trong game. Mở mục Vé số để xem và so vé của bạn " +
              "(vé mô phỏng, không phải kết quả xổ số chính thức).", null, null);
          }
        }
        return {
          ok: true, error: null,
          message: args.isTest
            ? `Đã mở phiên QUAY THỬ đài ${station.name} — tách riêng, không chấm vé đã bán.`
            : `Đã mở phiên quay trực tiếp đài ${station.name}. Khách giữ vé đã được báo; mã cam kết seed đã công khai.`,
          draw: drawOut(opened),
        };
      }

      if (!active) return fail("Chưa có phiên quay trực tiếp đang mở.");
      const station = stationById(active.stationId);

      if (args.action === "set_speed") {
        if (!args.speed) return fail("Chọn tốc độ quay.");
        await db.update(schema.lotteryDraws).set({ speed: args.speed })
          .where(eq(schema.lotteryDraws.id, active.id));
        return {
          ok: true, error: null,
          message: `Đã đổi tốc độ quay: ${args.speed === "fast" ? "Nhanh" : args.speed === "medium" ? "Vừa" : args.speed === "suspense" ? "Hồi hộp" : "Quay từng giải (thủ công)"}.`,
          draw: drawOut(await reloadDraw(ctx, active.id)),
        };
      }
      if (args.action === "start") {
        if (active.liveStatus !== "open") {
          return fail("Phiên đã bắt đầu rồi — không quay lại, không đổi số được.");
        }
        const started = await startLiveDraw(ctx, active);
        await audit(ctx, { id: admin.id, username: admin.username }, "admin_lottery_live_start",
          null, `bắt đầu quay trực tiếp đài ${station?.name ?? active.stationId} kỳ ${active.drawDate.split("#")[0]}${active.isTest === 1 ? " (thử)" : ""}`);
        return {
          ok: true, error: null,
          message: `Đang quay trực tiếp đài ${station?.name ?? ""} — đã chốt bán vé, số suy từ seed đã cam kết.`,
          draw: drawOut(started),
        };
      }
      if (args.action === "pause" || args.action === "resume") {
        if (args.action === "pause" && active.liveStatus !== "live") return fail("Phiên chưa đang quay.");
        if (args.action === "resume" && active.liveStatus !== "paused") return fail("Phiên không ở trạng thái tạm dừng.");
        await db.update(schema.lotteryDraws).set({
          liveStatus: args.action === "pause" ? "paused" : "live",
          lastRevealAt: new Date(),
        }).where(eq(schema.lotteryDraws.id, active.id));
        return {
          ok: true, error: null,
          message: args.action === "pause" ? "Đã tạm dừng công bố." : "Tiếp tục quay!",
          draw: drawOut(await reloadDraw(ctx, active.id)),
        };
      }
      if (args.action === "reveal_next" || args.action === "reveal_all") {
        if (active.liveStatus === "open") return fail("Bấm “Bắt đầu quay” trước nhé.");
        if (active.liveStatus === "paused") return fail("Phiên đang tạm dừng — tiếp tục trước khi công bố.");
        const tiers = revealTiersFor(active.region);
        if (args.action === "reveal_all" || active.revealStep + 1 >= tiers.length) {
          const done = await finishLiveDraw(ctx, active);
          await audit(ctx, { id: admin.id, username: admin.username }, "admin_lottery_live_finish",
            null, `công bố toàn bộ đài ${station?.name ?? active.stationId} kỳ ${active.drawDate.split("#")[0]}${active.isTest === 1 ? " (thử, không chấm vé)" : ""}`);
          return {
            ok: true, error: null,
            message: active.isTest === 1
              ? "Quay thử xong — không vé nào bị chấm."
              : "Đã công bố toàn bộ và chấm vé. Khách trúng bấm lĩnh thưởng vào ví khách.",
            draw: drawOut(done),
          };
        }
        await db.update(schema.lotteryDraws).set({
          revealStep: active.revealStep + 1, lastRevealAt: new Date(),
        }).where(eq(schema.lotteryDraws.id, active.id));
        return {
          ok: true, error: null, message: "Đã công bố giải tiếp theo.",
          draw: drawOut(await reloadDraw(ctx, active.id)),
        };
      }
      if (args.action === "void") {
        const reason = args.reason?.trim();
        if (!reason) return fail("Nhập lý do hủy phiên (khách sẽ thấy lý do này).");
        const cleanDate = active.drawDate.split("#")[0] ?? active.drawDate;
        let refunded = 0;
        let refundTotalK = 0;
        if (active.isTest !== 1) {
          const waiting = await db.select().from(schema.lotteryTickets)
            .where(and(
              eq(schema.lotteryTickets.stationId, active.stationId),
              eq(schema.lotteryTickets.drawDate, cleanDate),
              eq(schema.lotteryTickets.status, "waiting"),
            ));
          for (const ticket of waiting) {
            const applied = await applyWalletDelta(ctx, ticket.accountId, "guest", ticket.priceK,
              `Hoàn tiền vé đài ${station?.name ?? active.stationId} kỳ ${cleanDate} do Admin hủy phiên quay: ${reason}`);
            if (applied) {
              refunded += 1;
              refundTotalK += ticket.priceK;
              await db.insert(schema.walletTransactions).values({
                accountId: ticket.accountId, adminAccountId: admin.id,
                adminUsername: admin.username, wallet: "guest", kind: "reversal",
                amountK: ticket.priceK, balanceAfterK: applied.balanceAfterK,
                reason: `Hoàn vé số mô phỏng kỳ ${cleanDate} — hủy phiên quay trực tiếp: ${reason}`,
                idempotencyKey: `lottery-void:${ticket.id}`, reversesId: null,
              }).onConflictDoNothing();
              await notifyPlayer(ctx, ticket.accountId, "lottery_draw",
                `Phiên quay đài ${station?.name ?? ""} đã hủy`,
                `Lý do: ${reason}. Vé ${ticket.number} được hoàn ${ticket.priceK.toLocaleString("vi-VN")}k vào ví khách.`,
                ticket.priceK, "guest");
            }
            await db.update(schema.lotteryTickets).set({ status: "voided" })
              .where(eq(schema.lotteryTickets.id, ticket.id));
          }
        }
        await db.update(schema.lotteryDraws).set({
          liveStatus: "void", status: "void", voidReason: reason,
          finishedAt: new Date(), salesClosed: 1,
        }).where(eq(schema.lotteryDraws.id, active.id));
        await audit(ctx, { id: admin.id, username: admin.username }, "admin_lottery_live_void",
          null, `hủy phiên quay trực tiếp đài ${station?.name ?? active.stationId} kỳ ${cleanDate}: ${reason} · hoàn ${refunded} vé/${refundTotalK}k`);
        return {
          ok: true, error: null,
          message: `Đã hủy phiên và hoàn ${refunded} vé (${refundTotalK.toLocaleString("vi-VN")}k) vào ví khách.`,
          draw: drawOut(await reloadDraw(ctx, active.id)),
        };
      }
      return fail("Thao tác không hợp lệ.");
    },
  }),

  adminLotteryReport: defineAction({
    description: "Admin: doanh số vé số mô phỏng, thưởng đã trả/chờ lĩnh, quỹ nhà, kỳ quay gần đây và quay thử.",
    request: z.object({ token: z.string().min(1).max(200) }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(),
      settings: moneySettingsSchema,
      stats: z.object({
        ticketsToday: z.number(), salesTodayK: z.number(),
        salesWeekK: z.number(), salesTotalK: z.number(),
        payoutClaimedK: z.number(), payoutUnclaimedK: z.number(),
        houseBalanceK: z.number(), waitingTickets: z.number(), wonTickets: z.number(),
      }),
      draws: z.array(lotteryDrawSchema),
      testDraws: z.array(lotteryDrawSchema),
      topStations: z.array(z.object({
        stationId: z.string(), stationName: z.string(), tickets: z.number(), salesK: z.number(),
      })),
    }),
    async handler(ctx, args) {
      const settings = await moneySettings(ctx);
      const admin = await requireAdmin(ctx, args.token);
      const emptyStats = {
        ticketsToday: 0, salesTodayK: 0, salesWeekK: 0, salesTotalK: 0,
        payoutClaimedK: 0, payoutUnclaimedK: 0, houseBalanceK: 0,
        waitingTickets: 0, wonTickets: 0,
      };
      if (!admin) {
        return {
          ok: false, error: ADMIN_DENIED, settings, stats: emptyStats,
          draws: [], testDraws: [], topStations: [],
        };
      }
      await runDueDraws(ctx);
      const db = ctx.db<typeof schema>();
      const tickets = await db.select().from(schema.lotteryTickets)
        .orderBy(desc(schema.lotteryTickets.id)).limit(2000);
      const todayStart = saigonDayStart(new Date()).getTime();
      const weekStart = saigonDayStart(new Date(), 6).getTime();
      const sales = (rows: typeof tickets) => rows.reduce((a, t) => a + t.priceK, 0);
      const payoutClaimedK = tickets.filter((t) => t.status === "claimed")
        .reduce((a, t) => a + t.prizeK, 0);
      const payoutUnclaimedK = tickets.filter((t) => t.status === "won")
        .reduce((a, t) => a + t.prizeK, 0);
      const byStation = new Map<string, { tickets: number; salesK: number }>();
      for (const t of tickets) {
        const entry = byStation.get(t.stationId) ?? { tickets: 0, salesK: 0 };
        entry.tickets += 1;
        entry.salesK += t.priceK;
        byStation.set(t.stationId, entry);
      }
      const draws = await db.select().from(schema.lotteryDraws)
        .where(eq(schema.lotteryDraws.isTest, 0))
        .orderBy(desc(schema.lotteryDraws.id)).limit(30);
      const testDraws = await db.select().from(schema.lotteryDraws)
        .where(eq(schema.lotteryDraws.isTest, 1))
        .orderBy(desc(schema.lotteryDraws.id)).limit(10);
      return {
        ok: true, error: null, settings,
        stats: {
          ticketsToday: tickets.filter((t) => t.createdAt.getTime() >= todayStart).length,
          salesTodayK: sales(tickets.filter((t) => t.createdAt.getTime() >= todayStart)),
          salesWeekK: sales(tickets.filter((t) => t.createdAt.getTime() >= weekStart)),
          salesTotalK: sales(tickets),
          payoutClaimedK, payoutUnclaimedK,
          houseBalanceK: sales(tickets) - payoutClaimedK - payoutUnclaimedK,
          waitingTickets: tickets.filter((t) => t.status === "waiting").length,
          wonTickets: tickets.filter((t) => t.status === "won").length,
        },
        draws: draws.map(drawOut),
        testDraws: testDraws.map(drawOut),
        topStations: [...byStation.entries()]
          .map(([stationId, v]) => ({
            stationId, stationName: stationById(stationId)?.name ?? stationId, ...v,
          }))
          .sort((a, b) => b.salesK - a.salesK).slice(0, 8),
      };
    },
  }),

  adminLotteryDraw: defineAction({
    description: "Admin: quay mô phỏng kỳ sắp tới của một đài ngay trong game, hoặc quay thử tách riêng (không chạm vé đã bán).",
    request: z.object({
      token: z.string().min(1).max(200),
      stationId: z.string().min(1).max(40),
      mode: z.enum(["simulate_now", "test"]),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string().nullable(), message: z.string().nullable(),
      draw: lotteryDrawSchema.nullable(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (!admin) return { ok: false, error: ADMIN_DENIED, message: null, draw: null };
      const station = stationById(args.stationId);
      if (!station) return { ok: false, error: "Đài quay không hợp lệ.", message: null, draw: null };
      await runDueDraws(ctx);
      if (args.mode === "test") {
        const today = saigonParts(new Date()).date;
        const db = ctx.db<typeof schema>();
        // Mỗi lần quay thử là một bản ghi riêng, ghi nhãn rõ ràng, không chấm vé.
        const seed = randomHex(16);
        const [row] = await db.insert(schema.lotteryDraws).values({
          stationId: station.id, region: station.region,
          drawDate: `${today}#test-${randomHex(3)}`,
          status: "scheduled", isTest: 1,
          seedHash: await sha256(seed), seed,
        }).returning();
        const drawn = row ? await executeDraw(ctx, row, true) : null;
        await audit(ctx, { id: admin.id, username: admin.username }, "admin_lottery_test_draw",
          null, `quay thử đài ${station.name} (tách riêng, không chấm vé)`);
        return {
          ok: true, error: null,
          message: `Đã quay THỬ đài ${station.name} — kỳ quay thử tách riêng, không ảnh hưởng vé đã bán.`,
          draw: drawn ? drawOut({ ...drawn, drawDate: today }) : null,
        };
      }
      const buyable = await buyableDraw(ctx, station);
      const drawn = await executeDraw(ctx, buyable.draw, true);
      await audit(ctx, { id: admin.id, username: admin.username }, "admin_lottery_simulate_draw",
        null, `quay mô phỏng sớm đài ${station.name} kỳ ${buyable.date} trong game`);
      return {
        ok: true, error: null,
        message: `Đã quay mô phỏng kỳ ${buyable.date} đài ${station.name} ngay trong game ` +
          "(ghi nhãn mô phỏng sớm, kết quả từ seed đã cam kết, vé đã bán được chấm công khai).",
        draw: drawOut(drawn),
      };
    },
  }),

} satisfies ActionsModule;
