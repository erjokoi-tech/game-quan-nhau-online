import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing, Check, CheckCheck, Clock3, UserPlus, Users, X } from "lucide-react";
import { api, type ApiResponse } from "./api";

type NotificationItem = ApiResponse<typeof api, "adminNotifications">["notifications"][number];
type NotifSettings = ApiResponse<typeof api, "adminNotifications">["settings"];

/**
 * Chuông thông báo đăng ký mới cho Admin.
 * - Hỏi server mỗi 15 giây; thông báo chưa đọc lưu bền vững phía server nên
 *   Admin offline vẫn thấy khi đăng nhập lại.
 * - Trạng thái đã đọc riêng cho từng Admin.
 * - Toast/âm thanh/thông báo trình duyệt chỉ khi Admin đang mở game; đóng
 *   hẳn game thì không có email/SMS/push (chưa cấu hình dịch vụ ngoài).
 */

// Nhớ qua các lần remount trong cùng phiên trang để không toast lặp.
const seenByToken = new Map<string, Set<number>>();
const summarizedTokens = new Set<string>();

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

const STATUS_LABEL: Record<NotificationItem["status"], string> = {
  active: "Đã đăng ký & vào game",
  queued: "Đã đăng ký, đang chờ suất online",
  waitlisted: "Vào danh sách chờ (đủ suất tài khoản)",
};

function playChime() {
  try {
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const notes: Array<[number, number]> = [[880, 0], [1174.66, 0.14]];
    for (const [freq, delay] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.32);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.36);
    }
    window.setTimeout(() => void ctx.close().catch(() => undefined), 800);
  } catch {
    // Trình duyệt chặn âm thanh khi chưa tương tác: bỏ qua, toast vẫn hiện.
  }
}

interface Toast {
  key: string;
  title: string;
  body: string;
  username: string | null;
}

export function AdminNotificationBell({ token, onOpenUser, floating = false }: {
  token: string;
  /** Mở Admin → Người dùng, tìm sẵn username này. */
  onOpenUser: (username: string) => void;
  floating?: boolean;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "registration" | "waitlist">("all");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notice, setNotice] = useState("");
  const [browserPermission, setBrowserPermission] = useState<string>(
    typeof Notification !== "undefined" ? Notification.permission : "unsupported",
  );
  const firstLoadRef = useRef(true);

  const query = useQuery({
    queryKey: ["admin-notifications", token],
    queryFn: () => api.adminNotifications({ token }),
    refetchInterval: 15000,
  });
  const data = query.data?.ok ? query.data : null;
  const unread = data?.unreadCount ?? 0;
  const settings: NotifSettings = data?.settings
    ?? { toast: true, sound: false, browser: false, waitlistAlerts: true };
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const pushToast = (toast: Toast) => {
    setToasts((prev) => [...prev.slice(-2), toast]);
    window.setTimeout(
      () => setToasts((prev) => prev.filter((t) => t.key !== toast.key)),
      14000,
    );
  };

  // Phát hiện thông báo mới giữa các lần hỏi server để toast/âm thanh/trình duyệt.
  useEffect(() => {
    if (!data) return;
    const seen = seenByToken.get(token) ?? new Set<number>();
    seenByToken.set(token, seen);
    const fresh = data.notifications.filter((n) => !seen.has(n.id));
    for (const n of data.notifications) seen.add(n.id);
    const s = settingsRef.current;
    if (firstLoadRef.current) {
      firstLoadRef.current = false;
      // Đăng nhập lại thấy thông báo chưa đọc từ lúc offline: nhắc một lần/phiên.
      if (data.unreadCount > 0 && s.toast && !summarizedTokens.has(token)) {
        summarizedTokens.add(token);
        pushToast({
          key: `summary-${Date.now()}`,
          title: `🔔 ${data.unreadCount} thông báo đăng ký chưa đọc`,
          body: "Có người đăng ký mới hoặc vào danh sách chờ trong lúc bạn offline. Bấm chuông để xem.",
          username: null,
        });
      }
      return;
    }
    for (const n of fresh) {
      if (n.kind === "waitlist" && !s.waitlistAlerts) continue;
      const title = n.kind === "waitlist"
        ? "📋 Có người vào danh sách chờ"
        : "🎉 Có người đăng ký mới";
      const body = `${n.username} · ${n.email} · ${STATUS_LABEL[n.status]}`;
      if (s.toast) {
        pushToast({
          key: `n-${n.id}`, title, body,
          username: n.kind === "registration" ? n.username : null,
        });
      }
      if (s.sound) playChime();
      if (s.browser && typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          const browserNotif = new Notification(title, { body, tag: `admin-notif-${n.id}` });
          browserNotif.onclick = () => { window.focus(); setOpen(true); browserNotif.close(); };
        } catch {
          // Một số trình duyệt di động không cho tạo Notification trực tiếp.
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, token]);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin-notifications", token] });

  const markRead = async (notificationId?: number) => {
    try {
      await api.adminMarkNotificationsRead({
        token,
        notificationId,
        all: notificationId === undefined,
      });
      refresh();
    } catch {
      setNotice("Chưa đánh dấu đã đọc được, thử lại nhé.");
    }
  };

  const updateSettings = async (next: NotifSettings) => {
    try {
      await api.adminUpdateNotificationSettings({ token, ...next });
      refresh();
    } catch {
      setNotice("Chưa lưu được cài đặt thông báo.");
    }
  };

  const requestBrowserPermission = async () => {
    if (typeof Notification === "undefined") {
      setNotice("Trình duyệt này không hỗ trợ thông báo trình duyệt.");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setBrowserPermission(permission);
      if (permission === "granted") {
        await updateSettings({ ...settings, browser: true });
        setNotice("Đã bật thông báo trình duyệt. Chỉ hoạt động khi tab game đang mở (kể cả chạy nền).");
      } else {
        setNotice("Trình duyệt chưa cấp quyền thông báo. Bạn có thể cấp lại trong cài đặt trình duyệt.");
      }
    } catch {
      setNotice("Chưa xin được quyền thông báo trình duyệt.");
    }
  };

  const openNotification = (n: NotificationItem) => {
    if (!n.read) void markRead(n.id);
    if (n.kind === "registration") {
      setOpen(false);
      onOpenUser(n.username);
    }
  };

  const visible = (data?.notifications ?? []).filter(
    (n) => filter === "all" || n.kind === filter,
  );

  const toggleRow = (
    label: string,
    hint: string,
    checked: boolean,
    onChange: (value: boolean) => void,
  ) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-black/30 px-3 py-2.5 text-sm">
      <input type="checkbox" checked={checked} className="mt-0.5 h-5 w-5 shrink-0"
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="font-bold">{label}</span>
        <span className="block text-xs text-[var(--dim)]">{hint}</span>
      </span>
    </label>
  );

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        aria-label={unread > 0
          ? `Thông báo đăng ký mới: ${unread} chưa đọc`
          : "Thông báo đăng ký mới"}
        title="Thông báo đăng ký mới"
        className={`${floating
          ? "fixed right-3 top-3 z-40 shadow-lg"
          : "relative"} grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-purple-600 text-white shadow`}>
        {unread > 0 ? <BellRing size={16} /> : <Bell size={16} />}
        <span className="sr-only">Đăng ký mới</span>
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-black text-white ring-2 ring-[var(--bg)]"
            aria-hidden="true">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-24 right-3 z-50 flex w-[min(92vw,360px)] flex-col gap-2 pb-safe sm:bottom-6"
          aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.key} role="status"
              className="anim-pop pointer-events-auto rounded-2xl border border-purple-300/40 bg-[#2b1d3d]/97 p-3.5 shadow-2xl">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-purple-100">{toast.title}</p>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-purple-100/85">{toast.body}</p>
                </div>
                <button type="button" aria-label="Đóng thông báo nổi"
                  onClick={() => setToasts((prev) => prev.filter((t) => t.key !== toast.key))}
                  className="shrink-0 rounded-lg bg-black/40 p-1.5 text-purple-100">
                  <X size={14} />
                </button>
              </div>
              <div className="mt-2 flex gap-1.5">
                <button type="button"
                  onClick={() => {
                    setToasts((prev) => prev.filter((t) => t.key !== toast.key));
                    if (toast.username) onOpenUser(toast.username);
                    else setOpen(true);
                  }}
                  className="rounded-lg bg-purple-600 px-3 py-2 text-xs font-extrabold text-white">
                  {toast.username ? "Xem người dùng" : "Mở hộp thư"}
                </button>
                <button type="button"
                  onClick={() => setToasts((prev) => prev.filter((t) => t.key !== toast.key))}
                  className="rounded-lg bg-black/40 px-3 py-2 text-xs font-bold text-purple-100">
                  Để sau
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-stretch sm:justify-end"
          role="dialog" aria-modal="true" aria-label="Hộp thư thông báo đăng ký mới">
          <div className="anim-pop flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-[#221a13] shadow-2xl ring-1 ring-purple-300/30 sm:max-h-none sm:rounded-none">
            <div className="flex items-center gap-2 border-b border-amber-100/15 px-4 py-3">
              <BellRing size={20} className="text-purple-300" />
              <div className="min-w-0 flex-1">
                <h3 className="font-black leading-tight">Thông báo đăng ký mới</h3>
                <p className="text-xs text-[var(--dim)]">
                  {unread > 0 ? `${unread} chưa đọc · ` : "Đã đọc hết · "}
                  trạng thái đã đọc riêng cho từng Admin
                </p>
              </div>
              <button type="button" aria-label="Đánh dấu tất cả thông báo đã đọc"
                disabled={unread === 0}
                onClick={() => void markRead()}
                className="flex items-center gap-1 rounded-lg bg-purple-700 px-2.5 py-2 text-xs font-extrabold text-white disabled:opacity-40">
                <CheckCheck size={14} /> Đọc tất cả
              </button>
              <button type="button" aria-label="Đóng hộp thư thông báo"
                onClick={() => setOpen(false)}
                className="rounded-lg bg-black/45 p-2 text-amber-50">
                <X size={16} />
              </button>
            </div>

            <div className="flex gap-1.5 px-4 pt-3" role="group" aria-label="Lọc thông báo">
              {([
                ["all", "Tất cả"],
                ["registration", "Đăng ký mới"],
                ["waitlist", "Danh sách chờ"],
              ] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  className={`rounded-xl px-3 py-2 text-xs font-extrabold ${
                    filter === id ? "bg-purple-600 text-white" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                  {label}
                </button>
              ))}
              <button type="button" onClick={refresh} aria-label="Làm mới thông báo"
                className="ml-auto rounded-xl bg-black/45 px-3 py-2 text-xs font-bold text-amber-50 ring-1 ring-amber-100/20">
                Làm mới
              </button>
            </div>

            {notice && (
              <p role="status" className="mx-4 mt-2 rounded-xl bg-purple-950/60 px-3 py-2 text-xs font-semibold text-purple-100 ring-1 ring-purple-300/30">
                {notice}
              </p>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 pb-safe">
              {query.isLoading ? (
                <p className="text-sm text-[var(--dim)]">Đang tải thông báo…</p>
              ) : visible.length === 0 ? (
                <p className="rounded-2xl bg-black/30 p-4 text-sm text-[var(--dim)]">
                  Chưa có thông báo nào ở mục này. Khi có người đăng ký thành công
                  hoặc vào danh sách chờ, thông báo sẽ xuất hiện tại đây và chuông
                  sẽ hiện số chưa đọc kể cả khi bạn offline lúc họ đăng ký.
                </p>
              ) : (
                <ul className="space-y-2">
                  {visible.map((n) => (
                    <li key={n.id}
                      className={`rounded-2xl border p-3 ${
                        n.read
                          ? "border-amber-100/12 bg-black/25 opacity-75"
                          : "border-purple-300/45 bg-purple-950/45"}`}>
                      <button type="button" onClick={() => openNotification(n)}
                        aria-label={n.kind === "registration"
                          ? `Mở người dùng ${n.username} trong Admin`
                          : `Đánh dấu đã đọc thông báo danh sách chờ của ${n.username}`}
                        className="block w-full text-left">
                        <span className="flex flex-wrap items-center gap-2">
                          {n.kind === "registration"
                            ? <UserPlus size={16} className="text-emerald-300" />
                            : <Clock3 size={16} className="text-amber-300" />}
                          <span className="font-extrabold">{n.username}</span>
                          {!n.read && (
                            <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-black text-white">MỚI</span>
                          )}
                          <span className="ml-auto text-xs text-[var(--dim)]">{fmtDate(n.createdAt)}</span>
                        </span>
                        <span className="mt-1 block break-words text-xs text-amber-100/85">
                          {n.email}
                          {n.accountId !== null ? ` · tài khoản #${n.accountId}` : ""}
                        </span>
                        <span className="mt-0.5 block text-xs text-[var(--dim)]">
                          {STATUS_LABEL[n.status]} · nguồn: không rõ (không phân biệt link công khai/local)
                          {n.kind === "registration" ? " · bấm để mở trong Admin → Người dùng" : ""}
                        </span>
                      </button>
                      {!n.read && (
                        <button type="button" onClick={() => void markRead(n.id)}
                          aria-label={`Đánh dấu đã đọc thông báo của ${n.username}`}
                          className="mt-2 flex items-center gap-1 rounded-lg bg-purple-700 px-2.5 py-1.5 text-xs font-extrabold text-white">
                          <Check size={13} /> Đánh dấu đã đọc
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <section className="mt-4" aria-label="Danh sách chờ chi tiết">
                <h4 className="flex items-center gap-1.5 text-sm font-black">
                  <Users size={15} className="text-amber-400" />
                  Danh sách chờ chi tiết ({data?.waitlist.length ?? 0})
                </h4>
                {(data?.waitlist.length ?? 0) === 0 ? (
                  <p className="mt-1 text-xs text-[var(--dim)]">
                    Chưa có ai trong danh sách chờ. Người đăng ký khi đã đủ suất tài
                    khoản sẽ hiện tại đây theo thứ tự.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {data?.waitlist.map((w) => (
                      <li key={w.id} className="rounded-xl bg-black/30 px-3 py-2 text-xs">
                        <span className="font-extrabold">#{w.position} {w.username}</span>
                        <span className="block break-words text-amber-100/80">{w.email}</span>
                        <span className="text-[var(--dim)]">Vào danh sách chờ {fmtDate(w.createdAt)} · đang chờ suất</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="mt-4 space-y-2" aria-label="Cài đặt thông báo đăng ký">
                <h4 className="text-sm font-black">Cài đặt thông báo của bạn</h4>
                {toggleRow(
                  "Thông báo nổi (toast) trong game",
                  "Hiện hộp thông báo góc màn hình khi có đăng ký mới lúc bạn đang chơi.",
                  settings.toast,
                  (v) => void updateSettings({ ...settings, toast: v }),
                )}
                {toggleRow(
                  "Âm thanh chuông",
                  "Phát tiếng chuông ngắn kèm thông báo mới (trình duyệt có thể chặn nếu chưa chạm vào trang).",
                  settings.sound,
                  (v) => { if (v) playChime(); void updateSettings({ ...settings, sound: v }); },
                )}
                {toggleRow(
                  "Cảnh báo danh sách chờ",
                  "Toast/âm thanh/thông báo trình duyệt khi có người vào danh sách chờ. Tắt vẫn lưu vào hộp thư.",
                  settings.waitlistAlerts,
                  (v) => void updateSettings({ ...settings, waitlistAlerts: v }),
                )}
                {toggleRow(
                  "Thông báo trình duyệt",
                  browserPermission === "granted"
                    ? "Đã được cấp quyền. Chỉ hiện khi tab game đang mở (kể cả chạy nền)."
                    : browserPermission === "denied"
                      ? "Trình duyệt đang chặn quyền. Hãy cấp lại trong cài đặt trình duyệt."
                      : browserPermission === "unsupported"
                        ? "Trình duyệt này không hỗ trợ thông báo trình duyệt."
                        : "Cần bấm nút cấp quyền bên dưới trước khi bật được.",
                  settings.browser && browserPermission === "granted",
                  (v) => {
                    if (v && browserPermission !== "granted") void requestBrowserPermission();
                    else void updateSettings({ ...settings, browser: v });
                  },
                )}
                {browserPermission !== "granted" && browserPermission !== "unsupported" && (
                  <button type="button" onClick={() => void requestBrowserPermission()}
                    className="w-full rounded-xl bg-purple-600 px-3 py-2.5 text-sm font-extrabold text-white">
                    Cấp quyền thông báo trình duyệt
                  </button>
                )}
                <p className="rounded-xl bg-black/30 px-3 py-2.5 text-xs leading-relaxed text-[var(--dim)]">
                  Lưu ý: thông báo trình duyệt chỉ hoạt động khi tab game đang mở
                  (kể cả chạy nền). Đóng hẳn game sẽ <b>không</b> có email, SMS hay
                  push — hệ thống chưa cấu hình dịch vụ gửi ngoài. Thông báo vẫn
                  được lưu chưa đọc trong hộp thư này và hiện khi bạn đăng nhập lại.
                  Chuông và hộp thư luôn bật; các công tắc trên chỉ chỉnh cách nhắc.
                </p>
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
