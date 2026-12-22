import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import {
Armchair, ChevronLeft, ChevronRight, Coins, Copy, Crown, KeyRound, LayoutDashboard, Lock,
LockOpen, Radio, RotateCcw, ScrollText, Search, Settings, Shield, ShieldCheck, Trash2,
Ticket, UserRound, Users, X, Zap,
} from "lucide-react";
import { AdminGlobalMusicPanel } from "./MusicPlayer";
import { SURPRISE_CATALOG_STATS } from "./surpriseEvents";
import { AdminLiveDrawStudio, AdminLotteryPanel, AdminMoneyPanel } from "./AdminMoney";

const FIELDS = actionFields<typeof Actions>();

type AdminUser = ApiResponse<typeof api, "adminListUsers">["users"][number];
type UserAction = "lock" | "unlock" | "resetProgress" | "grantVip" | "revokeVip" | "promote" | "demote" | "delete";

const fmtDate = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })
  : "—";
const ACTION_LABELS: Record<string, string> = {
  admin_lock: "Khóa tài khoản", admin_unlock: "Mở khóa", admin_resetProgress: "Xóa tiến trình",
  admin_grantVip: "Cấp VIP", admin_revokeVip: "Thu VIP", admin_promote: "Thăng admin",
  admin_demote: "Hạ quyền admin", admin_delete: "Xóa tài khoản",
  admin_issue_reset_code: "Cấp mã đặt lại mật khẩu",
  admin_dismiss_reset_request: "Bỏ qua yêu cầu quên mật khẩu",
  admin_update_settings: "Đổi cài đặt hệ thống",
  admin_close_social_table: "Đóng bàn 8 ghế",
  global_music_control: "Điều khiển nhạc toàn game",
  global_music_playlist: "Quản lý playlist toàn game",
  global_music_auto_skip: "Tự bỏ qua bài lỗi toàn game",
  global_music_ended: "Bài toàn game kết thúc, chuyển bài",
  password_reset_with_code: "Đặt lại mật khẩu bằng mã",
  generate_recovery_code: "Tạo mã khôi phục",
  change_password: "Đổi mật khẩu",
  admin_money_topup: "Nạp tiền trong game",
  admin_money_debit: "Trừ tiền trong game",
  admin_money_reversal: "Hoàn tác giao dịch tiền",
  admin_money_settings: "Đổi cài đặt nạp tiền/vé số",
  admin_market_settings: "Đổi cài đặt chợ nguyên liệu",
  admin_lottery_simulate_draw: "Quay mô phỏng vé số",
  admin_lottery_test_draw: "Quay thử vé số",
  admin_lottery_live_open: "Mở phiên quay trực tiếp",
  admin_lottery_live_start: "Bắt đầu quay trực tiếp",
  admin_lottery_live_finish: "Công bố toàn bộ quay trực tiếp",
  admin_lottery_live_void: "Hủy phiên quay trực tiếp (hoàn vé)",
};

export function AdminPanel({ token, username, onClose, focusUser }: {
  token: string;
  username: string | null;
  onClose: () => void;
  /** Từ thông báo đăng ký mới: mở tab Người dùng và tìm sẵn username. */
  focusUser?: { username: string; nonce: number } | null;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"overview" | "users" | "money" | "lottery" | "live" | "resets" | "music" | "settings" | "audit">("overview");
  const [moneyTarget, setMoneyTarget] = useState<{ id: number; nonce: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "admin" | "vip" | "locked" | "online" | "nosave">("all");
  const [page, setPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);
  const [confirm, setConfirm] = useState<{ user: AdminUser; action: UserAction; label: string } | null>(null);
  const [vipTierPick, setVipTierPick] = useState<"dong" | "bac" | "vang" | "kimcuong">("bac");
  const [vipDaysPick, setVipDaysPick] = useState(30);
  const [deleteText, setDeleteText] = useState("");
  const [issuedCode, setIssuedCode] = useState<{ username: string; code: string; expiresAt: string } | null>(null);
  const [settingsForm, setSettingsForm] = useState({
    registrationOpen: true, maintenanceMode: false, announcement: "",
    maxAccounts: 10000, maxConcurrent: 10000,
  });
  const [marketForm, setMarketForm] = useState({ priceMultiplier: 1, event: "" });

  const overviewQuery = useQuery({
    queryKey: ["admin-overview", token],
    queryFn: () => api.adminOverview({ token }),
    refetchInterval: 30000,
  });
  const usersQuery = useQuery({
    queryKey: ["admin-users", token, query, filter, page],
    queryFn: () => api.adminListUsers({ token, query, filter, page, pageSize: 10 }),
    enabled: tab === "users",
  });
  const resetsQuery = useQuery({
    queryKey: ["admin-resets", token],
    queryFn: () => api.adminListResetRequests({ token }),
    enabled: tab === "resets" || tab === "overview",
    refetchInterval: 30000,
  });
  const marketQuery = useQuery({
    queryKey: ["admin-market-settings", token],
    queryFn: () => api.getMarketSettings({ token }),
    enabled: tab === "settings",
  });
  const auditQuery = useQuery({
    queryKey: ["admin-audit", token, auditPage],
    queryFn: () => api.adminAuditLog({ token, page: auditPage }),
    enabled: tab === "audit",
  });

  // Bấm thông báo đăng ký mới -> nhảy tới đúng người dùng.
  useEffect(() => {
    if (!focusUser) return;
    setTab("users");
    setQuery(focusUser.username);
    setFilter("all");
    setPage(1);
  }, [focusUser?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const overview = overviewQuery.data;
  useEffect(() => {
    if (overview?.settings) setSettingsForm(overview.settings);
  }, [overview?.settings?.registrationOpen, overview?.settings?.maintenanceMode,
    overview?.settings?.announcement, overview?.settings?.maxAccounts,
    overview?.settings?.maxConcurrent]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (marketQuery.data?.settings) setMarketForm(marketQuery.data.settings);
  }, [marketQuery.data?.settings?.priceMultiplier, marketQuery.data?.settings?.event]);

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-overview", token] });
    void queryClient.invalidateQueries({ queryKey: ["admin-users", token] });
    void queryClient.invalidateQueries({ queryKey: ["admin-resets", token] });
    void queryClient.invalidateQueries({ queryKey: ["admin-audit", token] });
    void queryClient.invalidateQueries({ queryKey: ["community-status"] });
  };

  const runUserAction = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await api.adminUserAction({
        token, targetId: confirm.user.id, action: confirm.action,
        confirmText: confirm.action === "delete" ? deleteText : undefined,
        vipTier: confirm.action === "grantVip" ? vipTierPick : undefined,
        vipDays: confirm.action === "grantVip" ? vipDaysPick : undefined,
      });
      setNotice(r.ok ? (r.message ?? "Đã thực hiện.") : (r.error ?? "Chưa thực hiện được."));
      if (r.ok) { setConfirm(null); setDeleteText(""); refreshAll(); }
    } catch {
      setNotice("Có lỗi khi thực hiện thao tác admin.");
    } finally {
      setBusy(false);
    }
  };

  const issueCode = async (targetId: number, requestId?: number) => {
    setBusy(true);
    try {
      const r = await api.adminIssueResetCode({ token, targetId, requestId });
      if (r.ok && r.code && r.username && r.expiresAt) {
        setIssuedCode({ username: r.username, code: r.code, expiresAt: r.expiresAt });
        setNotice(`Đã cấp mã đặt lại mật khẩu cho ${r.username}. Mã hiện một lần bên dưới, hãy chuyển riêng cho người dùng.`);
        refreshAll();
      } else setNotice(r.error ?? "Chưa cấp được mã.");
    } catch {
      setNotice("Có lỗi khi cấp mã.");
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async () => {
    setBusy(true);
    try {
      const r = await api.adminUpdateSettings({ token, ...settingsForm });
      setNotice(r.ok ? (r.message ?? "Đã lưu cài đặt.") : (r.error ?? "Chưa lưu được cài đặt."));
      if (r.ok) refreshAll();
    } catch {
      setNotice("Có lỗi khi lưu cài đặt.");
    } finally {
      setBusy(false);
    }
  };

  const saveMarketSettings = async () => {
    setBusy(true);
    try {
      const r = await api.adminUpdateMarketSettings({ token, ...marketForm });
      setNotice(r.ok
        ? `Đã lưu cài đặt chợ: hệ số giá x${r.settings.priceMultiplier}${r.settings.event ? ` · sự kiện: ${r.settings.event}` : ""}.`
        : (r.error ?? "Chưa lưu được cài đặt chợ."));
      if (r.ok) {
        setMarketForm(r.settings);
        void queryClient.invalidateQueries({ queryKey: ["admin-market-settings", token] });
        void queryClient.invalidateQueries({ queryKey: ["admin-audit", token] });
      }
    } catch {
      setNotice("Có lỗi khi lưu cài đặt chợ.");
    } finally {
      setBusy(false);
    }
  };

  const userActionButtons = (u: AdminUser) => {
    const btn = (action: UserAction, label: string, className: string) => (
      <button key={action} type="button" disabled={busy}
        aria-label={`${label}: ${u.username}`}
        onClick={() => { setConfirm({ user: u, action, label }); setDeleteText(""); }}
        className={`rounded-lg px-2.5 py-2 text-xs font-bold ${className}`}>
        {label}
      </button>
    );
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {u.locked
          ? btn("unlock", "Mở khóa", "bg-emerald-800 text-emerald-100")
          : btn("lock", "Khóa", "bg-red-900/80 text-red-100")}
        {btn("resetProgress", "Xóa tiến trình", "bg-[#3a2c1e] text-amber-100")}
        {btn("grantVip", u.vip ? "Đổi hạng VIP" : "Cấp VIP", "bg-yellow-400 text-yellow-950")}
        {u.vip && btn("revokeVip", "Thu VIP admin cấp", "bg-yellow-900/80 text-yellow-100")}
        {u.role === "admin"
          ? btn("demote", "Hạ quyền admin", "bg-purple-900/80 text-purple-100")
          : btn("promote", "Thăng admin", "bg-purple-700 text-white")}
        <button type="button" disabled={busy} aria-label={`Nạp tiền trong game cho ${u.username}`}
          onClick={() => { setMoneyTarget({ id: u.id, nonce: Date.now() }); setTab("money"); }}
          className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-2 text-xs font-bold text-white">
          <Coins size={13} /> Nạp tiền
        </button>
        <button type="button" disabled={busy} aria-label={`Cấp mã đặt lại mật khẩu: ${u.username}`}
          onClick={() => void issueCode(u.id)}
          className="flex items-center gap-1 rounded-lg bg-sky-800 px-2.5 py-2 text-xs font-bold text-sky-100">
          <KeyRound size={13} /> Mã đặt lại MK
        </button>
        {btn("delete", "Xóa tài khoản", "bg-red-700 text-white")}
      </div>
    );
  };

  const userCard = (u: AdminUser, withActions: boolean) => (
    <li key={u.id} className="rounded-2xl border border-amber-100/15 bg-black/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`h-2.5 w-2.5 rounded-full ${u.online ? "bg-emerald-400" : "bg-zinc-600"}`} aria-hidden="true" />
        <span className="font-extrabold">{u.username}</span>
        {u.role === "admin" && (
          <span className="flex items-center gap-1 rounded-full bg-purple-700 px-2 py-0.5 text-[10px] font-black text-white">
            <ShieldCheck size={11} /> ADMIN
          </span>
        )}
        {u.vip && (
          <span className="flex items-center gap-1 rounded-full bg-yellow-400 px-2 py-0.5 text-[10px] font-black text-yellow-950">
            <Crown size={11} /> VIP
          </span>
        )}
        {u.locked && (
          <span className="flex items-center gap-1 rounded-full bg-red-800 px-2 py-0.5 text-[10px] font-black text-red-100">
            <Lock size={11} /> ĐÃ KHÓA
          </span>
        )}
        <span className="ml-auto text-xs text-[var(--dim)]">#{u.id} · đăng ký {fmtDate(u.createdAt)}</span>
      </div>
      <div className="mt-1 grid gap-x-4 gap-y-0.5 text-xs text-amber-100/80 sm:grid-cols-2">
        <span>Email: {u.email}</span>
        <span>Nhân vật: {u.characterName ?? "chưa tạo"}{u.level !== null ? ` · Lv${u.level}` : ""}{u.day !== null ? ` · Ngày ${u.day}` : ""}{u.money !== null ? ` · ${u.money.toLocaleString("vi-VN")}k` : ""}</span>
        <span>Ví khách: {u.guestWallet !== null ? `${u.guestWallet.toLocaleString("vi-VN")}k` : "—"} · Tiền quán: {u.money !== null ? `${u.money.toLocaleString("vi-VN")}k` : "—"}</span>
        <span>VIP: {u.vip ? `${{ dong: "Đồng", bac: "Bạc", vang: "Vàng", kimcuong: "Kim Cương", free: "Miễn phí" }[u.vipTier]} · khay ${u.vipTrayCapacity} phần · ${u.vipSource}` : "Miễn phí · khay 3 phần"}</span>
        <span>Ảnh VIP: {u.photoCount}/3 · {u.hasSave ? "có tiến trình" : "chưa có tiến trình"} · online gần nhất {fmtDate(u.lastSeenAt)}</span>
      </div>
      {withActions && userActionButtons(u)}
    </li>
  );

  const tabs = [
    ["overview", LayoutDashboard, "Tổng quan"],
    ["users", Users, "Người dùng"],
    ["money", Coins, "Nạp tiền"],
    ["lottery", Ticket, "Vé số"],
    ["live", Radio, "Quay số trực tiếp"],
    ["resets", KeyRound, `Quên MK${overview?.stats?.pendingResets ? ` (${overview.stats.pendingResets})` : ""}`],
    ["music", Radio, "Nhạc toàn game"],
    ["settings", Settings, "Cài đặt"],
    ["audit", ScrollText, "Nhật ký"],
  ] as const;

  return (
    <main className="mx-auto max-w-6xl px-3 pb-8 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-xl font-black">
          <Shield size={24} className="text-purple-300" /> Bảng điều khiển admin
        </h2>
        <span className="rounded-full bg-purple-900/70 px-2.5 py-1 text-xs font-bold text-purple-100 ring-1 ring-purple-300/30">
          {username} · quyền kiểm tra phía server
        </span>
        <button type="button" onClick={onClose} aria-label="Đóng bảng admin"
          className="px-btn ml-auto flex items-center gap-1.5 bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50">
          <X size={16} /> Về game
        </button>
      </div>

      <nav className="mt-3 flex gap-1.5 overflow-x-auto pb-1" aria-label="Mục quản trị">
        {tabs.map(([id, Icon, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-extrabold ${
              tab === id ? "bg-purple-600 text-white" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
            <Icon size={16} /> {label}
          </button>
        ))}
        <button type="button" disabled={busy} onClick={refreshAll} aria-label="Làm mới số liệu admin"
          className="flex shrink-0 items-center gap-1.5 rounded-xl bg-black/45 px-3 py-2.5 text-sm font-bold text-amber-50 ring-1 ring-amber-100/20">
          <RotateCcw size={15} /> Làm mới
        </button>
      </nav>

      {notice && (
        <p role="status" className="mt-2 rounded-xl bg-purple-950/60 px-3 py-2 text-sm font-semibold text-purple-100 ring-1 ring-purple-300/30">
          {notice}
        </p>
      )}
      {issuedCode && (
        <div className="anim-pop mt-2 rounded-2xl border border-sky-300/40 bg-sky-950/60 p-4" role="status">
          <div className="text-sm font-bold text-sky-100">
            Mã đặt lại mật khẩu cho <b>{issuedCode.username}</b> — hạn đến {fmtDate(issuedCode.expiresAt)}, dùng một lần.
            Mã chỉ hiện lần này, hãy chuyển riêng cho người dùng (không đăng công khai).
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded-xl bg-black/60 px-4 py-2.5 font-mono text-lg font-black tracking-widest text-sky-200">
              {issuedCode.code}
            </code>
            <button type="button" aria-label="Sao chép mã đặt lại mật khẩu"
              onClick={() => void navigator.clipboard?.writeText(issuedCode.code).then(() => setNotice("Đã sao chép mã.")).catch(() => undefined)}
              className="px-btn flex items-center gap-1.5 bg-sky-600 px-3 py-2.5 text-sm text-white">
              <Copy size={15} /> Sao chép mã
            </button>
            <button type="button" onClick={() => setIssuedCode(null)}
              className="px-btn bg-[#3a2c1e] px-3 py-2.5 text-sm text-amber-50">
              Đã chuyển cho người dùng
            </button>
          </div>
          <p className="mt-2 text-xs text-sky-100/75">
            Người dùng vào màn hình đăng nhập → “Quên mật khẩu?” → nhập tên đăng nhập/email, mã này và mật khẩu mới.
          </p>
        </div>
      )}

      {overviewQuery.isLoading && tab === "overview" && (
        <p className="mt-4 text-sm text-[var(--dim)]">Đang tải số liệu quản trị…</p>
      )}
      {overview && !overview.ok && (
        <p role="alert" className="mt-4 rounded-xl bg-red-950/60 px-3 py-3 text-sm font-semibold text-red-200">
          {overview.error ?? "Bạn không có quyền quản trị."}
        </p>
      )}

      {tab === "overview" && overview?.ok && overview.stats && (
        <div className="mt-3 space-y-3">
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" aria-label="Số liệu tổng quan">
            {([
              ["Tài khoản đăng ký", overview.stats.registered, Users],
              ["Đang online", overview.stats.online, UserRound],
              ["Phiên hoạt động", overview.stats.activeSessions, LayoutDashboard],
              ["Danh sách chờ", overview.stats.waitlist, ScrollText],
              ["Bản tiến trình", overview.stats.saves, RotateCcw],
              ["Ảnh VIP", overview.stats.vipPhotos, Crown],
              ["Tài khoản VIP", overview.stats.vipAccounts, Crown],
              ["Tài khoản bị khóa", overview.stats.locked, Lock],
              ["Admin", overview.stats.admins, ShieldCheck],
              ["Yêu cầu quên MK chờ", overview.stats.pendingResets, KeyRound],
              ["Bàn 8 ghế đang mở", overview.stats.openTables, Armchair],
              ["Người đang ngồi bàn", overview.stats.seatedNow, Armchair],
            ] as const).map(([label, value, Icon]) => (
              <div key={label} className="px-panel p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--dim)]">
                  <Icon size={14} className="text-amber-400" /> {label}
                </div>
                <div className="mt-1 text-2xl font-black">{value.toLocaleString("vi-VN")}</div>
              </div>
            ))}
          </section>
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="px-panel p-4" aria-label="Phân bổ level">
              <h3 className="font-extrabold">Phân bổ level người chơi</h3>
              <div className="mt-3 space-y-2">
                {overview.levelBuckets.map((b) => {
                  const max = Math.max(1, ...overview.levelBuckets.map((x) => x.count));
                  return (
                    <div key={b.label} className="flex items-center gap-2 text-sm">
                      <span className="w-36 shrink-0 font-semibold">{b.label}</span>
                      <span className="h-4 flex-1 overflow-hidden rounded-full bg-black/45">
                        <span className="block h-full rounded-full bg-amber-500" style={{ width: `${(b.count / max) * 100}%` }} />
                      </span>
                      <span className="w-10 text-right font-extrabold">{b.count}</span>
                    </div>
                  );
                })}
              </div>
              <h3 className="mt-5 font-extrabold">Bàn 8 ghế đang mở</h3>
              {overview.openTables.length === 0 ? (
                <p className="mt-1 text-sm text-[var(--dim)]">Chưa có bàn nào đang mở.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-sm">
                  {overview.openTables.map((t) => (
                    <li key={t.code} className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2">
                      <Armchair size={16} className="text-amber-400" />
                      <span className="min-w-0 flex-1 truncate font-bold">{t.name} · mã {t.code}</span>
                      <span className="font-extrabold">{t.occupancy}/8</span>
                      <button type="button" disabled={busy} aria-label={`Đóng bàn ${t.code}`}
                        onClick={() => void (async () => {
                          setBusy(true);
                          try {
                            const r = await api.closeSocialTable({ token, code: t.code });
                            setNotice(r.ok ? `Đã đóng bàn ${t.code}.` : (r.error ?? "Chưa đóng được bàn."));
                            if (r.ok) refreshAll();
                          } finally { setBusy(false); }
                        })()}
                        className="rounded-lg bg-red-900/80 px-2.5 py-1.5 text-xs font-bold text-red-100">
                        Đóng bàn
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="px-panel p-4" aria-label="Đăng ký gần đây">
              <h3 className="font-extrabold">Đăng ký gần đây</h3>
              <ul className="mt-2 space-y-2">
                {overview.recentUsers.map((u) => userCard(u, false))}
                {overview.recentUsers.length === 0 && <li className="text-sm text-[var(--dim)]">Chưa có tài khoản nào.</li>}
              </ul>
              <h3 className="mt-5 font-extrabold">
                Danh sách chờ chi tiết ({overview.waitlistEntries.length})
              </h3>
              {overview.waitlistEntries.length === 0 ? (
                <p className="mt-1 text-sm text-[var(--dim)]">
                  Chưa có ai chờ suất. Người đăng ký khi đã đủ giới hạn tài khoản
                  sẽ hiện tại đây và chuông thông báo sẽ báo cho Admin.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-sm">
                  {overview.waitlistEntries.map((w) => (
                    <li key={w.id} className="rounded-xl bg-black/30 px-3 py-2">
                      <span className="font-extrabold">#{w.position} {w.username}</span>
                      <span className="block break-words text-xs text-amber-100/80">{w.email}</span>
                      <span className="text-xs text-[var(--dim)]">
                        Vào danh sách chờ {fmtDate(w.createdAt)} · đang chờ suất
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {tab === "users" && (
        <section className="mt-3" aria-label="Quản lý người dùng">
          <div className="flex flex-wrap gap-2">
            <label className="flex min-w-56 flex-1 items-center gap-2 rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2">
              <Search size={16} className="shrink-0 text-amber-400" />
              <input {...FIELDS.adminListUsers.query} value={query} aria-label="Tìm người dùng theo tên, email hoặc nhân vật"
                onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                placeholder="Tìm tên đăng nhập, email, nhân vật…"
                className="w-full bg-transparent text-sm text-amber-50 outline-none placeholder:text-amber-100/40" />
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2 text-sm font-bold">
              Lọc
              <select value={filter} aria-label="Lọc người dùng"
                onChange={(e) => { setFilter(e.target.value as typeof filter); setPage(1); }}
                className="bg-transparent text-amber-50 outline-none [&>option]:bg-[#2b2016]">
                <option value="all">Tất cả</option>
                <option value="admin">Admin</option>
                <option value="vip">VIP</option>
                <option value="locked">Đã khóa</option>
                <option value="online">Đang online</option>
                <option value="nosave">Chưa có tiến trình</option>
              </select>
            </label>
          </div>
          {usersQuery.isLoading ? (
            <p className="mt-3 text-sm text-[var(--dim)]">Đang tải danh sách người dùng…</p>
          ) : usersQuery.data && !usersQuery.data.ok ? (
            <p role="alert" className="mt-3 rounded-xl bg-red-950/60 px-3 py-3 text-sm font-semibold text-red-200">{usersQuery.data.error}</p>
          ) : (
            <>
              <p className="mt-2 text-sm text-[var(--dim)]">
                {usersQuery.data?.total ?? 0} tài khoản · trang {usersQuery.data?.page ?? 1}/{usersQuery.data?.totalPages ?? 1}
              </p>
              <ul className="mt-2 space-y-2">
                {(usersQuery.data?.users ?? []).map((u) => userCard(u, true))}
                {(usersQuery.data?.users ?? []).length === 0 && (
                  <li className="px-panel p-4 text-sm text-[var(--dim)]">Không có tài khoản nào khớp tìm kiếm/lọc.</li>
                )}
              </ul>
              <div className="mt-3 flex items-center justify-center gap-2">
                <button type="button" disabled={page <= 1} aria-label="Trang người dùng trước"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-btn flex items-center gap-1 bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50">
                  <ChevronLeft size={16} /> Trước
                </button>
                <span className="text-sm font-bold">Trang {usersQuery.data?.page ?? page}</span>
                <button type="button" disabled={page >= (usersQuery.data?.totalPages ?? 1)} aria-label="Trang người dùng sau"
                  onClick={() => setPage((p) => p + 1)}
                  className="px-btn flex items-center gap-1 bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50">
                  Sau <ChevronRight size={16} />
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {tab === "resets" && (
        <section className="mt-3" aria-label="Yêu cầu đặt lại mật khẩu">
          <p className="text-sm text-[var(--dim)]">
            Người dùng gửi yêu cầu từ màn hình “Quên mật khẩu?”. Cấp mã dùng một lần hạn 24 giờ rồi chuyển riêng cho họ;
            không có email tự động trong bản test local này.
          </p>
          {resetsQuery.isLoading ? (
            <p className="mt-3 text-sm text-[var(--dim)]">Đang tải yêu cầu…</p>
          ) : (resetsQuery.data?.requests ?? []).length === 0 ? (
            <p className="px-panel mt-3 p-4 text-sm text-[var(--dim)]">Chưa có yêu cầu đặt lại mật khẩu nào.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {(resetsQuery.data?.requests ?? []).map((r) => (
                <li key={r.id} className="rounded-2xl border border-amber-100/15 bg-black/30 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <KeyRound size={16} className="text-sky-300" />
                    <span className="font-extrabold">{r.username ?? r.identifier}</span>
                    {r.email && <span className="text-xs text-[var(--dim)]">{r.email}</span>}
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                      r.status === "pending" ? "bg-amber-500 text-[#2a1a05]"
                      : r.status === "fulfilled" ? "bg-emerald-800 text-emerald-100"
                      : "bg-zinc-700 text-zinc-100"}`}>
                      {r.status === "pending" ? "ĐANG CHỜ" : r.status === "fulfilled" ? "ĐÃ CẤP MÃ" : "ĐÃ BỎ QUA"}
                    </span>
                    <span className="ml-auto text-xs text-[var(--dim)]">#{r.id} · {fmtDate(r.createdAt)}</span>
                  </div>
                  {r.status === "pending" && r.accountId && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button type="button" disabled={busy}
                        aria-label={`Cấp mã đặt lại mật khẩu cho ${r.username ?? r.identifier}`}
                        onClick={() => void issueCode(r.accountId!, r.id)}
                        className="flex items-center gap-1 rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white">
                        <KeyRound size={13} /> Cấp mã 24 giờ
                      </button>
                      <button type="button" disabled={busy} aria-label={`Bỏ qua yêu cầu ${r.id}`}
                        onClick={() => void (async () => {
                          setBusy(true);
                          try {
                            const res = await api.adminDismissResetRequest({ token, requestId: r.id });
                            setNotice(res.ok ? `Đã bỏ qua yêu cầu #${r.id}.` : (res.error ?? "Chưa bỏ qua được."));
                            if (res.ok) refreshAll();
                          } finally { setBusy(false); }
                        })()}
                        className="rounded-lg bg-[#3a2c1e] px-3 py-2 text-xs font-bold text-amber-100">
                        Bỏ qua
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "money" && <AdminMoneyPanel token={token} focusTargetId={moneyTarget} />}
      {tab === "lottery" && <AdminLotteryPanel token={token} />}
      {tab === "live" && <AdminLiveDrawStudio token={token} />}
      {tab === "music" && <AdminGlobalMusicPanel token={token} />}

      {tab === "settings" && (<>
        <section className="px-panel mt-3 max-w-2xl p-4" aria-label="Cài đặt hệ thống">
          <h3 className="flex items-center gap-2 font-extrabold">
            <Settings size={18} className="text-amber-400" /> Cài đặt hệ thống
          </h3>
          <div className="mt-3 space-y-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-black/30 px-3 py-3 text-sm font-semibold">
              <input type="checkbox" checked={settingsForm.registrationOpen} className="h-5 w-5"
                onChange={(e) => setSettingsForm((f) => ({ ...f, registrationOpen: e.target.checked }))} />
              Mở đăng ký tài khoản mới
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-black/30 px-3 py-3 text-sm font-semibold">
              <input type="checkbox" checked={settingsForm.maintenanceMode} className="h-5 w-5"
                onChange={(e) => setSettingsForm((f) => ({ ...f, maintenanceMode: e.target.checked }))} />
              Chế độ bảo trì (người dùng thường không đăng nhập/đăng ký được; admin vẫn vào)
            </label>
            <div>
              <label htmlFor="admin-announcement" className="text-sm font-bold">Thông báo hệ thống (hiện ở màn hình đăng nhập và trong game)</label>
              <textarea id="admin-announcement" {...FIELDS.adminUpdateSettings.announcement} rows={3} value={settingsForm.announcement}
                onChange={(e) => setSettingsForm((f) => ({ ...f, announcement: e.target.value }))}
                placeholder="VD: Tối nay 20h mở bàn giao lưu, mời cả nhà ghé quán!"
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="admin-max-accounts" className="text-sm font-bold">Tối đa tài khoản đăng ký</label>
                <input id="admin-max-accounts" {...FIELDS.adminUpdateSettings.maxAccounts} type="number" value={settingsForm.maxAccounts}
                  onChange={(e) => setSettingsForm((f) => ({ ...f, maxAccounts: Number(e.target.value) || 0 }))}
                  className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
              </div>
              <div>
                <label htmlFor="admin-max-concurrent" className="text-sm font-bold">Tối đa người online cùng lúc</label>
                <input id="admin-max-concurrent" {...FIELDS.adminUpdateSettings.maxConcurrent} type="number" value={settingsForm.maxConcurrent}
                  onChange={(e) => setSettingsForm((f) => ({ ...f, maxConcurrent: Number(e.target.value) || 0 }))}
                  className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
              </div>
            </div>
          </div>
          <button type="button" disabled={busy} onClick={() => void saveSettings()}
            className="px-btn mt-4 w-full bg-purple-600 px-4 py-3 text-white">
            Lưu cài đặt hệ thống
          </button>
          <p className="mt-2 text-xs text-[var(--dim)]">
            Mọi thay đổi đều ghi vào nhật ký admin. Giới hạn mặc định: 10.000 tài khoản và 10.000 người online cùng lúc.
          </p>
        </section>
        <section className="px-panel mt-3 max-w-2xl p-4" aria-label="Cài đặt chợ nguyên liệu">
          <h3 className="flex items-center gap-2 font-extrabold">
            <Settings size={18} className="text-emerald-400" /> Chợ nguyên liệu của chủ quán
          </h3>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Hệ số giá nhân vào mọi báo giá chợ (0,3–3). Sự kiện chợ hiện trong dự báo buổi sáng
            và ảnh hưởng giá/tồn kho; để trống để dùng sự kiện tự nhiên theo ngày.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr]">
            <div>
              <label htmlFor="admin-market-multiplier" className="text-sm font-bold">Hệ số giá chợ</label>
              <input id="admin-market-multiplier" {...FIELDS.adminUpdateMarketSettings.priceMultiplier}
                type="number" step="0.05" value={marketForm.priceMultiplier}
                onChange={(e) => setMarketForm((f) => ({ ...f, priceMultiplier: Number(e.target.value) || 1 }))}
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
            </div>
            <div>
              <label htmlFor="admin-market-event" className="text-sm font-bold">Sự kiện chợ toàn game</label>
              <input id="admin-market-event" {...FIELDS.adminUpdateMarketSettings.event}
                value={marketForm.event}
                onChange={(e) => setMarketForm((f) => ({ ...f, event: e.target.value }))}
                placeholder="VD: Mùa ốc hương, hải sản rẻ hơn; hoặc mưa lớn, rau khan hiếm"
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
            </div>
          </div>
          <button type="button" disabled={busy || marketQuery.isLoading}
            onClick={() => void saveMarketSettings()}
            className="px-btn mt-4 w-full bg-emerald-600 px-4 py-3 text-white">
            {marketQuery.isLoading ? "Đang tải cài đặt chợ…" : "Lưu cài đặt chợ"}
          </button>
        </section>
        <section className="px-panel mt-3 max-w-2xl p-4" aria-label="Catalog tình huống bất ngờ quanh quán">
          <h3 className="flex items-center gap-2 font-extrabold">
            <Zap size={18} className="text-amber-400" /> Tình huống bất ngờ quanh quán
          </h3>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Catalog {SURPRISE_CATALOG_STATS.total.toLocaleString("vi-VN")} tình huống
            ({SURPRISE_CATALOG_STATS.uniqueIds.toLocaleString("vi-VN")} mã riêng SE-0001…SE-1000,
            {SURPRISE_CATALOG_STATS.uniqueDescriptions.toLocaleString("vi-VN")} mô tả khác nhau),
            10 nhóm × 100. Tình huống tự xuất hiện ngẫu nhiên quanh quán ở vai chủ quán,
            vai khách và bàn 8 ghế (chủ bàn chọn xử lý). Người chơi tự chỉnh tần suất
            Ít/Vừa/Nhiều/Tắt, trần mức độ, giờ yên tĩnh trong nhật ký “Quanh quán”.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-1.5 text-sm font-bold sm:grid-cols-3">
            {SURPRISE_CATALOG_STATS.byCategory.map((cat) => (
              <li key={cat.id} className="rounded-xl bg-black/30 px-3 py-2 ring-1 ring-amber-100/15">
                {cat.icon} {cat.label}
                <span className="block text-xs font-extrabold text-amber-300">{cat.count} tình huống</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--dim)]">
            Nội dung hư cấu trong game: va chạm giao thông chỉ ở mức nhẹ, không thương tích nặng;
            scandal là tin đồn hư cấu, không nhắc người/thương hiệu thật; khách đã uống rượu bia
            luôn được hướng gọi xe/tài xế tỉnh táo.
          </p>
        </section>
      </>)}

      {tab === "audit" && (
        <section className="mt-3" aria-label="Nhật ký admin">
          {auditQuery.isLoading ? (
            <p className="text-sm text-[var(--dim)]">Đang tải nhật ký…</p>
          ) : (auditQuery.data?.entries ?? []).length === 0 ? (
            <p className="px-panel p-4 text-sm text-[var(--dim)]">Chưa có thao tác nào trong nhật ký.</p>
          ) : (
            <>
              <p className="text-sm text-[var(--dim)]">{auditQuery.data?.total ?? 0} bản ghi · trang {auditPage}</p>
              <ul className="mt-2 space-y-1.5">
                {(auditQuery.data?.entries ?? []).map((e) => (
                  <li key={e.id} className="rounded-xl border border-amber-100/12 bg-black/30 px-3 py-2 text-sm">
                    <span className="font-extrabold text-purple-200">{ACTION_LABELS[e.action] ?? e.action}</span>
                    <span className="text-amber-100/85"> · {e.adminUsername}</span>
                    {e.targetUsername && <span className="text-amber-100/85"> → {e.targetUsername}</span>}
                    <span className="float-right text-xs text-[var(--dim)]">{fmtDate(e.createdAt)}</span>
                    {e.details && <div className="mt-0.5 text-xs text-[var(--dim)]">{e.details}</div>}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center justify-center gap-2">
                <button type="button" disabled={auditPage <= 1} aria-label="Trang nhật ký trước"
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  className="px-btn flex items-center gap-1 bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50">
                  <ChevronLeft size={16} /> Trước
                </button>
                <button type="button" disabled={(auditQuery.data?.entries ?? []).length < 30} aria-label="Trang nhật ký sau"
                  onClick={() => setAuditPage((p) => p + 1)}
                  className="px-btn flex items-center gap-1 bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50">
                  Sau <ChevronRight size={16} />
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 pb-safe sm:items-center"
          role="dialog" aria-modal="true" aria-label={`Xác nhận ${confirm.label}`}>
          <div className="px-panel anim-pop w-full max-w-md p-5">
            <h3 className="flex items-center gap-2 text-lg font-black">
              {confirm.action === "delete" ? <Trash2 size={20} className="text-red-400" />
                : confirm.action === "lock" ? <Lock size={20} className="text-red-300" />
                : confirm.action === "unlock" ? <LockOpen size={20} className="text-emerald-300" />
                : <Shield size={20} className="text-purple-300" />}
              {confirm.label}: {confirm.user.username}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-amber-100/85">
              {confirm.action === "delete"
                ? "Xóa hẳn tài khoản, tiến trình, ảnh VIP và mọi phiên đăng nhập. Không khôi phục được."
                : confirm.action === "lock"
                ? "Tài khoản sẽ bị đăng xuất mọi phiên và không đăng nhập lại được cho tới khi mở khóa."
                : confirm.action === "resetProgress"
                ? "Xóa tiến trình game (nhân vật, level, tiền). Tài khoản và ảnh VIP vẫn giữ."
                : confirm.action === "promote"
                ? "Tài khoản này sẽ có toàn quyền admin, gồm quản lý người dùng và cài đặt hệ thống."
                : confirm.action === "demote"
                ? "Tài khoản này sẽ mất quyền admin."
                : confirm.action === "grantVip"
                ? "Chọn hạng VIP và số ngày (0 = không hạn). Khay/bonus theo hạng, máy chủ xác nhận; ảnh cảnh VIP giữ nguyên."
                : "Thu VIP do admin cấp. VIP chỉ do admin cấp (hoặc quyền đã ghi nhận từ trước); đạt Lv20/uy tín 60 không tự tạo VIP."}
            </p>
            {confirm.action === "grantVip" && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <label className="text-sm font-bold">
                  Hạng VIP
                  <select aria-label="Hạng VIP cấp cho người dùng" value={vipTierPick}
                    onChange={(e) => setVipTierPick(e.target.value as typeof vipTierPick)}
                    className="mt-1 w-full rounded-xl border border-amber-100/30 bg-black/40 px-3 py-2.5 text-amber-50">
                    <option value="dong">VIP Đồng (khay 4–5)</option>
                    <option value="bac">VIP Bạc (khay 5–6)</option>
                    <option value="vang">VIP Vàng (khay 6–8)</option>
                    <option value="kimcuong">VIP Kim Cương (khay 8–10)</option>
                  </select>
                </label>
                <label className="text-sm font-bold">
                  Số ngày (0 = không hạn)
                  <input type="number" aria-label="Số ngày VIP" {...FIELDS.adminUserAction.vipDays}
                    value={vipDaysPick}
                    onChange={(e) => setVipDaysPick(Math.max(0, Math.min(3650, Number(e.target.value) || 0)))}
                    className="mt-1 w-full rounded-xl border border-amber-100/30 bg-black/40 px-3 py-2.5 text-amber-50" />
                </label>
              </div>
            )}
            {confirm.action === "delete" && (
              <div className="mt-3">
                <label htmlFor="admin-delete-confirm" className="text-sm font-bold">
                  Gõ đúng tên đăng nhập “{confirm.user.username}” để xác nhận
                </label>
                <input id="admin-delete-confirm" {...FIELDS.adminUserAction.confirmText} value={deleteText}
                  onChange={(e) => setDeleteText(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-red-300/40 bg-black/40 px-3 py-2.5 text-amber-50" />
              </div>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => { setConfirm(null); setDeleteText(""); }}
                className="px-btn bg-[#3a2c1e] px-4 py-3 text-amber-50">
                Hủy
              </button>
              <button type="button" disabled={busy || (confirm.action === "delete" && deleteText !== confirm.user.username)}
                onClick={() => void runUserAction()}
                className={`px-btn px-4 py-3 ${confirm.action === "delete" || confirm.action === "lock" ? "bg-red-600 text-white" : "bg-purple-600 text-white"}`}>
                {busy ? "Đang thực hiện…" : `Xác nhận ${confirm.label.toLowerCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
