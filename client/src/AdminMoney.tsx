import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { LOTTERY_DISCLAIMER, LOTTERY_STATIONS, REGION_LABEL, type LotteryRegion } from "../../server/src/lotteryData";
import { LiveDrawBoard, LIVE_DISCLAIMER } from "./LotteryPanel";
import {
  Coins, Download, History, RotateCcw, Search, Settings, Ticket, Trophy, Wallet, X,
} from "lucide-react";

const fmtMoney = (k: number) => `${k.toLocaleString("vi-VN")}k`;
const FIELDS = actionFields<typeof Actions>();
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
type MoneyReport = ApiResponse<typeof api, "adminMoneyReport">;
type Player = MoneyReport["players"][number];
type Txn = MoneyReport["transactions"][number];

const KIND_LABEL: Record<string, string> = {
  topup: "Nạp tiền", debit: "Trừ tiền", reversal: "Hoàn tác",
  lottery_buy: "Mua vé số", lottery_prize: "Thưởng vé số",
};
const PRESETS = [50, 100, 200, 500, 1000, 5000, 10000, 50000];
const REASONS = [
  "Thưởng sự kiện", "Hỗ trợ người chơi mới", "Đền bù lỗi game",
  "Quà tặng Admin", "Điều chỉnh số dư", "Test tính năng",
];

export function AdminMoneyPanel({ token, focusTargetId }: {
  token: string;
  focusTargetId: { id: number; nonce: number } | null;
}) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [targetId, setTargetId] = useState<number | null>(null);
  const [wallet, setWallet] = useState<"guest" | "owner">("guest");
  const [kind, setKind] = useState<"topup" | "debit">("topup");
  const [amountK, setAmountK] = useState(500);
  const [reason, setReason] = useState(REASONS[0]!);
  const [allowNegative, setAllowNegative] = useState(false);
  const [confirm, setConfirm] = useState<null | { mode: "apply" } | { mode: "reversal"; txn: Txn }>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [settingsForm, setSettingsForm] = useState({ topupPerTxLimitK: 200000, topupDailyLimitK: 500000 });
  const idemRef = useRef("");

  const reportQuery = useQuery({
    queryKey: ["admin-money", token, query],
    queryFn: () => api.adminMoneyReport({ token, query }),
  });
  const report = reportQuery.data;
  const target: Player | undefined = report?.players.find((p) => p.id === targetId)
    ?? report?.players[0];

  useEffect(() => {
    if (focusTargetId) setTargetId(focusTargetId.id);
  }, [focusTargetId?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (report?.settings) {
      setSettingsForm({
        topupPerTxLimitK: report.settings.topupPerTxLimitK,
        topupDailyLimitK: report.settings.topupDailyLimitK,
      });
    }
  }, [report?.settings?.topupPerTxLimitK, report?.settings?.topupDailyLimitK]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-money", token] });
    void queryClient.invalidateQueries({ queryKey: ["admin-users", token] });
    void queryClient.invalidateQueries({ queryKey: ["admin-overview", token] });
    void queryClient.invalidateQueries({ queryKey: ["admin-audit", token] });
  };

  const balanceBefore = target
    ? (wallet === "guest" ? target.guestWallet : target.money) : null;
  const deltaK = kind === "topup" ? amountK : -amountK;
  const balanceAfter = balanceBefore !== null ? balanceBefore + deltaK : null;

  const submit = async () => {
    if (!confirm || busy) return;
    if (!idemRef.current) {
      idemRef.current = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    setBusy(true);
    try {
      const r = confirm.mode === "reversal"
        ? await api.adminTopUp({
            token, targetId: confirm.txn.accountId,
            wallet: confirm.txn.wallet as "guest" | "owner",
            kind: "reversal", amountK: Math.abs(confirm.txn.amountK),
            reason: `Hoàn tác giao dịch #${confirm.txn.id}: ${reason}`,
            idempotencyKey: idemRef.current,
            reversesId: confirm.txn.id, allowNegative,
          })
        : target ? await api.adminTopUp({
            token, targetId: target.id, wallet, kind, amountK, reason,
            idempotencyKey: idemRef.current, allowNegative,
          }) : null;
      if (r) {
        setNotice(r.ok ? (r.message ?? "Đã thực hiện.") : (r.error ?? "Chưa thực hiện được."));
        if (r.ok) { setConfirm(null); idemRef.current = ""; refresh(); }
      }
    } catch {
      setNotice("Có lỗi khi thực hiện giao dịch.");
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async () => {
    if (!report?.settings || busy) return;
    setBusy(true);
    try {
      const r = await api.adminUpdateMoneySettings({
        token, ...report.settings, ...settingsForm,
      });
      setNotice(r.ok ? (r.message ?? "Đã lưu.") : (r.error ?? "Chưa lưu được."));
      if (r.ok) refresh();
    } catch {
      setNotice("Có lỗi khi lưu cài đặt.");
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    if (!report) return;
    const rows = [
      ["id", "thoi_gian", "nguoi_choi", "admin", "vi", "loai", "so_tien_k", "so_du_sau_k", "ly_do"],
      ...report.transactions.map((t) => [
        t.id, t.createdAt, t.username ?? t.accountId, t.adminUsername ?? "",
        t.wallet, KIND_LABEL[t.kind] ?? t.kind, t.amountK, t.balanceAfterK,
        `"${t.reason.replaceAll('"', '""')}"`,
      ]),
    ];
    const blob = new Blob(["﻿" + rows.map((r) => r.join(",")).join("\n")],
      { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "giao-dich-tien-trong-game.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="mt-3 space-y-3" aria-label="Nạp tiền trong game cho người chơi">
      <p className="rounded-xl bg-sky-950/60 px-3 py-2 text-sm font-semibold leading-relaxed text-sky-100 ring-1 ring-sky-300/30">
        💰 Nạp <b>tiền trong game</b> cho người chơi — không phải tiền thật, không cổng thanh toán,
        không rút/đổi ra tiền thật. Mọi giao dịch ghi sổ, ghi nhật ký Admin và gửi thông báo trong game cho người chơi.
      </p>
      {notice && (
        <p role="status" className="rounded-xl bg-purple-950/60 px-3 py-2 text-sm font-semibold text-purple-100 ring-1 ring-purple-300/30">
          {notice}
        </p>
      )}
      {report && !report.ok && (
        <p role="alert" className="rounded-xl bg-red-950/60 px-3 py-3 text-sm font-semibold text-red-200">{report.error}</p>
      )}

      {report?.ok && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="Báo cáo nạp tiền">
          {([
            ["Nạp hôm nay", fmtMoney(report.stats.toppedTodayK)],
            ["Nạp 7 ngày", fmtMoney(report.stats.toppedWeekK)],
            ["Vào ví khách", fmtMoney(report.stats.toppedGuestK)],
            ["Vào tiền quán", fmtMoney(report.stats.toppedOwnerK)],
            ["Đã trừ hôm nay", fmtMoney(report.stats.debitedTodayK)],
            ["Tổng giao dịch", `${report.stats.txnCount}`],
          ] as const).map(([label, value]) => (
            <div key={label} className="px-panel p-3">
              <div className="text-xs font-bold text-[var(--dim)]">{label}</div>
              <div className="mt-1 text-xl font-black">{value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="px-panel p-4">
          <h3 className="flex items-center gap-2 font-extrabold">
            <Coins size={18} className="text-amber-400" /> Nạp / trừ tiền người chơi
          </h3>
          <label className="mt-3 flex items-center gap-2 rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2">
            <Search size={16} className="shrink-0 text-amber-400" />
            <input {...FIELDS.adminMoneyReport.query} value={query} aria-label="Tìm người chơi để nạp tiền"
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên đăng nhập, email, nhân vật…"
              className="w-full bg-transparent text-sm text-amber-50 outline-none placeholder:text-amber-100/40" />
          </label>
          <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto" role="listbox" aria-label="Chọn người chơi">
            {(report?.players ?? []).map((p) => (
              <button key={p.id} type="button" role="option" aria-selected={target?.id === p.id}
                aria-label={`Chọn người chơi ${p.username}`}
                onClick={() => setTargetId(p.id)}
                className={`w-full rounded-xl px-3 py-2.5 text-left text-sm ${
                  target?.id === p.id ? "bg-purple-600 text-white" : "bg-black/35 text-amber-50 ring-1 ring-amber-100/15"}`}>
                <span className="flex flex-wrap items-center gap-2">
                  <b>{p.username}</b>
                  {p.role === "admin" && <span className="rounded-full bg-purple-900 px-2 py-0.5 text-[10px] font-black">ADMIN</span>}
                  <span className="text-xs opacity-80">{p.characterName ?? "chưa tạo nhân vật"}{p.level ? ` · Lv${p.level}` : ""}</span>
                  <span className="ml-auto text-xs font-bold">
                    Ví khách {p.guestWallet !== null ? fmtMoney(p.guestWallet) : "—"} · Tiền quán {p.money !== null ? fmtMoney(p.money) : "—"}
                  </span>
                </span>
              </button>
            ))}
            {(report?.players ?? []).length === 0 && (
              <p className="rounded-xl bg-black/30 p-3 text-sm text-[var(--dim)]">Không có người chơi nào khớp tìm kiếm.</p>
            )}
          </div>

          {target && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Chọn ví">
                {([
                  ["guest", "Ví khách", target.guestWallet],
                  ["owner", "Tiền quán", target.money],
                ] as const).map(([id, label, balance]) => (
                  <button key={id} type="button" aria-pressed={wallet === id}
                    aria-label={`${label}, số dư ${balance !== null ? fmtMoney(balance) : "chưa có"}`}
                    onClick={() => setWallet(id)}
                    className={`rounded-2xl px-3 py-3 text-left ${
                      wallet === id ? "bg-amber-500 text-[#2a1a05]" : "bg-black/40 text-amber-50 ring-1 ring-amber-100/20"}`}>
                    <span className="flex items-center gap-1.5 text-sm font-extrabold"><Wallet size={15} /> {label}</span>
                    <span className="mt-0.5 block text-lg font-black">{balance !== null ? fmtMoney(balance) : "Chưa có ví"}</span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Loại giao dịch">
                <button type="button" aria-pressed={kind === "topup"} onClick={() => setKind("topup")}
                  className={`rounded-xl px-3 py-2.5 font-extrabold ${kind === "topup" ? "bg-emerald-500 text-emerald-950" : "bg-black/40 text-amber-50 ring-1 ring-amber-100/20"}`}>
                  ＋ Nạp tiền
                </button>
                <button type="button" aria-pressed={kind === "debit"} onClick={() => setKind("debit")}
                  className={`rounded-xl px-3 py-2.5 font-extrabold ${kind === "debit" ? "bg-red-500 text-white" : "bg-black/40 text-amber-50 ring-1 ring-amber-100/20"}`}>
                  － Trừ / điều chỉnh
                </button>
              </div>
              <div>
                <span className="text-sm font-bold">Số tiền (nghìn đồng trong game)</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {PRESETS.map((preset) => (
                    <button key={preset} type="button" aria-pressed={amountK === preset}
                      aria-label={`Chọn số tiền ${fmtMoney(preset)}`}
                      onClick={() => setAmountK(preset)}
                      className={`rounded-xl px-3 py-2.5 text-sm font-extrabold ${
                        amountK === preset ? "bg-amber-500 text-[#2a1a05]" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                      {fmtMoney(preset)}
                    </button>
                  ))}
                </div>
                <label className="mt-2 block text-xs font-bold">
                  Hoặc nhập số tùy chỉnh (k)
                  <input {...FIELDS.adminTopUp.amountK} type="number" value={amountK}
                    aria-label="Số tiền tùy chỉnh tính bằng nghìn đồng trong game"
                    onChange={(e) => setAmountK(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                    className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50" />
                </label>
                {report?.settings && amountK > report.settings.topupPerTxLimitK && (
                  <p className="mt-1 text-xs font-bold text-red-300">
                    Vượt trần một giao dịch {fmtMoney(report.settings.topupPerTxLimitK)} — chia nhỏ hoặc nâng trần bên dưới.
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="topup-reason" className="text-sm font-bold">Lý do / ghi chú (hiện trong thông báo người chơi)</label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {REASONS.map((r) => (
                    <button key={r} type="button" aria-pressed={reason === r}
                      onClick={() => setReason(r)}
                      className={`rounded-full px-2.5 py-1.5 text-xs font-bold ${
                        reason === r ? "bg-purple-600 text-white" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                      {r}
                    </button>
                  ))}
                </div>
                <input {...FIELDS.adminTopUp.reason} id="topup-reason" value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50" />
              </div>
              {kind === "debit" && (
                <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-black/30 px-3 py-3 text-sm font-semibold">
                  <input type="checkbox" checked={allowNegative} className="h-5 w-5"
                    onChange={(e) => setAllowNegative(e.target.checked)} />
                  Cho phép số dư âm (chỉ bật khi cố ý điều chỉnh)
                </label>
              )}
              <button type="button"
                disabled={!target.hasSave || amountK < 1 || !reason.trim()
                  || (balanceAfter !== null && balanceAfter < 0 && !allowNegative)}
                onClick={() => { idemRef.current = ""; setConfirm({ mode: "apply" }); }}
                className="px-btn w-full bg-purple-600 px-4 py-3.5 text-base text-white">
                {!target.hasSave
                  ? `${target.username} chưa tạo nhân vật — chưa nạp được`
                  : `Xem xác nhận ${kind === "topup" ? "nạp" : "trừ"} ${fmtMoney(amountK)} ${kind === "topup" ? "vào" : "khỏi"} ${wallet === "guest" ? "ví khách" : "tiền quán"} của ${target.username}`}
              </button>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="px-panel p-4">
            <h3 className="flex items-center gap-2 font-extrabold">
              <Settings size={18} className="text-amber-400" /> Giới hạn nạp tiền
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-bold">
                Trần một giao dịch (k)
                <input {...FIELDS.adminUpdateMoneySettings.topupPerTxLimitK} type="number" value={settingsForm.topupPerTxLimitK}
                  aria-label="Trần một giao dịch nạp tiền"
                  onChange={(e) => setSettingsForm((f) => ({ ...f, topupPerTxLimitK: Number(e.target.value) || 0 }))}
                  className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50" />
              </label>
              <label className="text-sm font-bold">
                Trần nạp/người chơi/ngày (k)
                <input {...FIELDS.adminUpdateMoneySettings.topupDailyLimitK} type="number" value={settingsForm.topupDailyLimitK}
                  aria-label="Trần nạp mỗi người chơi mỗi ngày"
                  onChange={(e) => setSettingsForm((f) => ({ ...f, topupDailyLimitK: Number(e.target.value) || 0 }))}
                  className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50" />
              </label>
            </div>
            <button type="button" disabled={busy} onClick={() => void saveSettings()}
              className="px-btn mt-3 w-full bg-purple-600 px-4 py-3 text-white">
              Lưu giới hạn nạp tiền
            </button>
            <p className="mt-2 text-xs text-[var(--dim)]">
              Admin nạp cho chính tài khoản test của mình cũng qua đúng luồng này và đều ghi nhật ký.
              Người chơi thường không tự nạp được cho mình hay người khác.
            </p>
          </div>

          <div className="px-panel p-4">
            <h3 className="flex items-center gap-2 font-extrabold">
              <Trophy size={18} className="text-amber-400" /> Người nhận nạp nhiều nhất
            </h3>
            {(report?.topRecipients ?? []).length === 0 ? (
              <p className="mt-2 text-sm text-[var(--dim)]">Chưa có giao dịch nạp nào.</p>
            ) : (
              <ol className="mt-2 space-y-1.5 text-sm">
                {report!.topRecipients.map((r, i) => (
                  <li key={r.accountId} className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2">
                    <span className="font-black text-amber-400">#{i + 1}</span>
                    <span className="font-bold">{r.username ?? `#${r.accountId}`}</span>
                    <span className="ml-auto font-extrabold text-emerald-300">{fmtMoney(r.totalK)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>

      <div className="px-panel p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-2 font-extrabold">
            <History size={18} className="text-amber-400" /> Lịch sử giao dịch tiền trong game
          </h3>
          <button type="button" onClick={exportCsv} aria-label="Xuất lịch sử giao dịch ra CSV"
            className="px-btn ml-auto flex items-center gap-1.5 bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50">
            <Download size={15} /> Xuất CSV
          </button>
        </div>
        {(report?.transactions ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-[var(--dim)]">Chưa có giao dịch nào. Nạp thử cho một người chơi ở trên nhé.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {report!.transactions.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/30 px-3 py-2 text-sm">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                  t.amountK >= 0 ? "bg-emerald-800 text-emerald-100" : "bg-red-900/80 text-red-100"}`}>
                  {KIND_LABEL[t.kind] ?? t.kind}
                </span>
                <b>{t.username ?? `#${t.accountId}`}</b>
                <span>{t.wallet === "guest" ? "Ví khách" : "Tiền quán"}</span>
                <span className={`font-extrabold ${t.amountK >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                  {t.amountK >= 0 ? "+" : ""}{fmtMoney(t.amountK)}
                </span>
                <span className="text-amber-100/75">→ số dư {fmtMoney(t.balanceAfterK)}</span>
                <span className="w-full text-xs text-amber-100/65 sm:w-auto sm:flex-1">
                  {t.reason}{t.adminUsername ? ` · Admin ${t.adminUsername}` : " · hệ thống"}
                  {t.reversesId ? ` · hoàn tác #${t.reversesId}` : ""}
                </span>
                <span className="text-xs text-[var(--dim)]">#{t.id} · {fmtDate(t.createdAt)}</span>
                {(t.kind === "topup" || t.kind === "debit") && !t.reversed && (
                  <button type="button" disabled={busy}
                    aria-label={`Hoàn tác giao dịch ${t.id}`}
                    onClick={() => { idemRef.current = ""; setConfirm({ mode: "reversal", txn: t }); }}
                    className="flex items-center gap-1 rounded-lg bg-orange-800 px-2.5 py-1.5 text-xs font-bold text-orange-100">
                    <RotateCcw size={13} /> Hoàn tác
                  </button>
                )}
                {t.reversed && <span className="text-xs font-bold text-orange-300">đã hoàn tác</span>}
              </li>
            ))}
          </ul>
        )}
      </div>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 pb-safe sm:items-center"
          role="dialog" aria-modal="true" aria-label="Xác nhận giao dịch tiền trong game">
          <div className="px-panel anim-pop w-full max-w-md p-5">
            <h3 className="flex items-center gap-2 text-lg font-black">
              <Coins size={20} className="text-amber-400" />
              {confirm.mode === "reversal" ? "Xác nhận hoàn tác giao dịch" : "Xác nhận giao dịch"}
            </h3>
            {confirm.mode === "reversal" ? (
              <p className="mt-2 text-sm leading-relaxed text-amber-100/90">
                Hoàn tác giao dịch #{confirm.txn.id} ({KIND_LABEL[confirm.txn.kind]}{" "}
                {confirm.txn.amountK >= 0 ? "+" : ""}{fmtMoney(confirm.txn.amountK)} ·{" "}
                {confirm.txn.wallet === "guest" ? "Ví khách" : "Tiền quán"} của{" "}
                <b>{confirm.txn.username}</b>). Hệ thống ghi một giao dịch ngược mới,
                không xóa lịch sử cũ. Lý do: {reason}
              </p>
            ) : target && (
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-[var(--dim)]">Người chơi</dt><dd className="font-extrabold">{target.username}{target.characterName ? ` (${target.characterName})` : ""}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--dim)]">Ví</dt><dd className="font-extrabold">{wallet === "guest" ? "Ví khách" : "Tiền quán"}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--dim)]">Loại</dt><dd className="font-extrabold">{kind === "topup" ? "Nạp tiền" : "Trừ / điều chỉnh"}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--dim)]">Số tiền</dt><dd className={`font-black ${deltaK >= 0 ? "text-emerald-300" : "text-red-300"}`}>{deltaK >= 0 ? "+" : ""}{fmtMoney(deltaK)}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--dim)]">Số dư hiện tại</dt><dd className="font-bold">{balanceBefore !== null ? fmtMoney(balanceBefore) : "—"}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--dim)]">Số dư sau</dt><dd className="font-black text-amber-300">{balanceAfter !== null ? fmtMoney(balanceAfter) : "—"}</dd></div>
                <div className="flex justify-between gap-3"><dt className="shrink-0 text-[var(--dim)]">Lý do</dt><dd className="text-right font-semibold">{reason}</dd></div>
              </dl>
            )}
            <p className="mt-3 text-xs leading-relaxed text-amber-100/70">
              Tiền trong game, không đổi ra tiền thật. Người chơi nhận thông báo + biên nhận trong game;
              giao dịch ghi sổ và nhật ký Admin, gửi trùng không nạp hai lần.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setConfirm(null)}
                className="px-btn flex items-center justify-center gap-1 bg-[#3a2c1e] px-4 py-3 text-amber-50">
                <X size={16} /> Hủy
              </button>
              <button type="button" disabled={busy} onClick={() => void submit()}
                className="px-btn bg-purple-600 px-4 py-3 text-white">
                {busy ? "Đang ghi sổ…" : "Xác nhận thực hiện"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Phòng điều khiển quay số trực tiếp trong game cho Admin. */
export function AdminLiveDrawStudio({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const [region, setRegion] = useState<LotteryRegion>("nam");
  const [stationId, setStationId] = useState("hcm");
  const [speed, setSpeed] = useState<"fast" | "medium" | "suspense" | "manual">("fast");
  const [scheduleMin, setScheduleMin] = useState(0);
  const [isTest, setIsTest] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const liveQuery = useQuery({
    queryKey: ["live-draw", token],
    queryFn: () => api.getLiveDraw({ token }),
    refetchInterval: 1000,
  });
  const draw = liveQuery.data?.draw;
  const active = draw && (draw.liveStatus === "open" || draw.liveStatus === "live" || draw.liveStatus === "paused")
    ? draw : null;

  const control = async (action: "open" | "start" | "reveal_next" | "pause" | "resume" | "reveal_all" | "set_speed" | "void",
    extra: { speed?: typeof speed } = {}) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.adminLiveDrawControl({
        token, action,
        stationId: action === "open" ? stationId : undefined,
        speed: action === "open" ? speed : extra.speed,
        isTest: action === "open" ? isTest : undefined,
        scheduledInMinutes: action === "open" ? scheduleMin : undefined,
        reason: action === "void" ? voidReason : undefined,
      });
      setNotice(r.ok ? (r.message ?? "Đã thực hiện.") : (r.error ?? "Chưa thực hiện được."));
      if (r.ok) {
        setConfirmVoid(false);
        void queryClient.invalidateQueries({ queryKey: ["live-draw", token] });
        void queryClient.invalidateQueries({ queryKey: ["admin-lottery", token] });
        void queryClient.invalidateQueries({ queryKey: ["admin-audit", token] });
      }
    } catch {
      setNotice("Có lỗi khi điều khiển phiên quay.");
    } finally {
      setBusy(false);
    }
  };

  const speedBtn = (id: typeof speed, label: string, hint: string) => (
    <button key={id} type="button" aria-pressed={(active?.speed ?? speed) === id}
      aria-label={`Tốc độ quay ${label}: ${hint}`}
      onClick={() => {
        setSpeed(id);
        if (active) void control("set_speed", { speed: id });
      }}
      className={`rounded-xl px-3 py-2.5 text-sm font-extrabold ${
        (active?.speed ?? speed) === id ? "bg-red-600 text-white" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
      {label}<span className="block text-[10px] font-bold opacity-80">{hint}</span>
    </button>
  );

  return (
    <section className="mt-3 space-y-3" aria-label="Quay số trực tiếp trong game">
      <p className="rounded-xl bg-red-950/60 px-3 py-2 text-sm font-bold leading-relaxed text-red-100 ring-1 ring-red-300/30">
        📺 {LIVE_DISCLAIMER} Seed được cam kết (mã hash công khai) trước khi quay;
        Admin không sửa số, không quay lại phiên đã bán vé. Hủy phiên sẽ hoàn tiền vé + ghi nhật ký.
      </p>
      {notice && (
        <p role="status" className="rounded-xl bg-purple-950/60 px-3 py-2 text-sm font-semibold text-purple-100 ring-1 ring-purple-300/30">{notice}</p>
      )}

      {!active && (
        <div className="px-panel p-4">
          <h3 className="font-extrabold">Mở phiên quay trực tiếp</h3>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Chọn miền quay trực tiếp">
            {(["nam", "trung", "bac"] as LotteryRegion[]).map((r) => (
              <button key={r} type="button" aria-pressed={region === r}
                onClick={() => {
                  setRegion(r);
                  const first = LOTTERY_STATIONS.find((s) => s.region === r);
                  if (first) setStationId(first.id);
                }}
                className={`rounded-xl px-3 py-2.5 text-sm font-extrabold ${region === r ? "bg-sky-600 text-white" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                {REGION_LABEL[r]} · {r === "bac" ? "vé 5 số + ký hiệu" : "vé 6 số"}
              </button>
            ))}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-bold">
              Đài quay
              <select value={stationId} aria-label="Chọn đài quay trực tiếp"
                onChange={(e) => setStationId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50 [&>option]:bg-[#2b2016]">
                {LOTTERY_STATIONS.filter((s) => s.region === region).map((s) => (
                  <option key={s.id} value={s.id}>{s.name} · lịch {s.drawTime}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-bold">
              Hẹn giờ bắt đầu
              <select value={scheduleMin} aria-label="Hẹn giờ bắt đầu quay"
                onChange={(e) => setScheduleMin(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50 [&>option]:bg-[#2b2016]">
                <option value={0}>Quay ngay khi Admin bấm Bắt đầu</option>
                <option value={1}>Tự bắt đầu sau 1 phút</option>
                <option value={3}>Tự bắt đầu sau 3 phút</option>
                <option value={5}>Tự bắt đầu sau 5 phút</option>
                <option value={10}>Tự bắt đầu sau 10 phút</option>
              </select>
            </label>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label="Tốc độ công bố">
            {speedBtn("fast", "⚡ Nhanh", "≈23 giây cả kỳ")}
            {speedBtn("medium", "Vừa", "≈40 giây")}
            {speedBtn("suspense", "Hồi hộp", "≈72 giây")}
            {speedBtn("manual", "Từng giải", "Admin bấm công bố")}
          </div>
          <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl bg-black/30 px-3 py-3 text-sm font-semibold">
            <input type="checkbox" checked={isTest} className="h-5 w-5"
              onChange={(e) => setIsTest(e.target.checked)} />
            Phiên QUAY THỬ (ghi nhãn rõ, không chấm vé đã bán)
          </label>
          <button type="button" disabled={busy} onClick={() => void control("open")}
            className="px-btn mt-3 w-full bg-red-600 px-4 py-3.5 text-base text-white">
            📺 Mở phiên quay{isTest ? " thử" : ""} — báo khách vào xem &amp; so vé
          </button>
        </div>
      )}

      {active && (
        <div className="px-panel p-4">
          <h3 className="font-extrabold">
            Đang dẫn phiên: đài {active.stationName} · kỳ {active.drawDate}
            {active.isTest ? " · QUAY THỬ" : ""} · {active.revealStep}/{active.revealTotal} giải
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label="Tốc độ công bố">
            {speedBtn("fast", "⚡ Nhanh", "≈23 giây")}
            {speedBtn("medium", "Vừa", "≈40 giây")}
            {speedBtn("suspense", "Hồi hộp", "≈72 giây")}
            {speedBtn("manual", "Từng giải", "thủ công")}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {active.liveStatus === "open" && (
              <button type="button" disabled={busy} onClick={() => void control("start")}
                className="px-btn flex-1 bg-red-600 px-4 py-3.5 text-base text-white">
                ▶ Bắt đầu quay (chốt bán vé)
              </button>
            )}
            {active.liveStatus === "live" && (
              <>
                <button type="button" disabled={busy} onClick={() => void control("reveal_next")}
                  className="px-btn bg-amber-500 px-4 py-3 text-[#2a1a05]">Công bố giải tiếp</button>
                <button type="button" disabled={busy} onClick={() => void control("pause")}
                  className="px-btn bg-[#3a2c1e] px-4 py-3 text-amber-50">⏸ Tạm dừng</button>
              </>
            )}
            {active.liveStatus === "paused" && (
              <button type="button" disabled={busy} onClick={() => void control("resume")}
                className="px-btn bg-emerald-600 px-4 py-3 text-white">▶ Tiếp tục quay</button>
            )}
            {active.liveStatus !== "open" && (
              <button type="button" disabled={busy || active.liveStatus === "paused"}
                onClick={() => void control("reveal_all")}
                className="px-btn bg-purple-600 px-4 py-3 text-white">Công bố toàn bộ</button>
            )}
          </div>
          <div className="mt-3 rounded-2xl bg-red-950/50 p-3 ring-1 ring-red-300/25">
            <label className="text-sm font-bold text-red-100">
              Hủy phiên khẩn cấp (hoàn tiền vé + ghi nhật ký)
              <input {...FIELDS.adminLiveDrawControl.reason} value={voidReason}
                aria-label="Lý do hủy phiên quay trực tiếp"
                placeholder="Lý do hủy — khách sẽ thấy lý do này"
                onChange={(e) => { setVoidReason(e.target.value); setConfirmVoid(false); }}
                className="mt-1 w-full rounded-xl border border-red-300/30 bg-black/40 px-3 py-2.5 text-amber-50" />
            </label>
            {!confirmVoid ? (
              <button type="button" disabled={busy || !voidReason.trim()}
                onClick={() => setConfirmVoid(true)}
                className="px-btn mt-2 bg-red-900 px-4 py-2.5 text-sm text-red-100 disabled:opacity-40">
                Hủy phiên &amp; hoàn tiền vé…
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={() => void control("void")}
                className="px-btn mt-2 bg-red-600 px-4 py-2.5 text-sm text-white">
                Xác nhận hủy + hoàn tiền toàn bộ vé kỳ này
              </button>
            )}
          </div>
        </div>
      )}

      <LiveDrawBoard token={token} />
      {draw?.liveStatus === "done" && (
        <p className="text-sm font-semibold text-[var(--dim)]">
          Phiên vừa xong: đài {draw.stationName} kỳ {draw.drawDate} · {liveQuery.data?.winnersCount ?? 0} vé trúng ·
          tổng thưởng {fmtMoney(liveQuery.data?.totalPayoutK ?? 0)}. Mở phiên mới ở trên khi sẵn sàng.
        </p>
      )}
    </section>
  );
}

export function AdminLotteryPanel({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const [stationId, setStationId] = useState("hcm");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmMode, setConfirmMode] = useState<null | "simulate_now" | "test">(null);
  const [form, setForm] = useState({
    lotteryEnabled: true, ticketPriceK: 10, dailyTicketCap: 20, prizeMultiplier: 1,
  });

  const reportQuery = useQuery({
    queryKey: ["admin-lottery", token],
    queryFn: () => api.adminLotteryReport({ token }),
    refetchInterval: 30_000,
  });
  const report = reportQuery.data;

  useEffect(() => {
    if (report?.settings) {
      setForm({
        lotteryEnabled: report.settings.lotteryEnabled,
        ticketPriceK: report.settings.ticketPriceK,
        dailyTicketCap: report.settings.dailyTicketCap,
        prizeMultiplier: report.settings.prizeMultiplier,
      });
    }
  }, [report?.settings?.lotteryEnabled, report?.settings?.ticketPriceK,
    report?.settings?.dailyTicketCap, report?.settings?.prizeMultiplier]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-lottery", token] });
    void queryClient.invalidateQueries({ queryKey: ["admin-money", token] });
    void queryClient.invalidateQueries({ queryKey: ["admin-audit", token] });
  };

  const saveSettings = async () => {
    if (!report?.settings || busy) return;
    setBusy(true);
    try {
      const r = await api.adminUpdateMoneySettings({ token, ...report.settings, ...form });
      setNotice(r.ok ? (r.message ?? "Đã lưu.") : (r.error ?? "Chưa lưu được."));
      if (r.ok) refresh();
    } catch {
      setNotice("Có lỗi khi lưu cài đặt vé số.");
    } finally {
      setBusy(false);
    }
  };

  const runDraw = async () => {
    if (!confirmMode || busy) return;
    setBusy(true);
    try {
      const r = await api.adminLotteryDraw({ token, stationId, mode: confirmMode });
      setNotice(r.ok ? (r.message ?? "Đã quay.") : (r.error ?? "Chưa quay được."));
      if (r.ok) { setConfirmMode(null); refresh(); }
    } catch {
      setNotice("Có lỗi khi quay mô phỏng.");
    } finally {
      setBusy(false);
    }
  };

  const station = useMemo(
    () => LOTTERY_STATIONS.find((s) => s.id === stationId), [stationId]);

  return (
    <section className="mt-3 space-y-3" aria-label="Quản trị vé số mô phỏng">
      <p className="rounded-xl bg-sky-950/60 px-3 py-2 text-sm font-semibold leading-relaxed text-sky-100 ring-1 ring-sky-300/30">
        🎟️ {LOTTERY_DISCLAIMER} Kết quả quay mô phỏng phía máy chủ từ seed đã cam kết trước giờ quay;
        Admin không sửa được vé/kết quả đã quay. Quay thử tách riêng, ghi nhãn rõ ràng.
      </p>
      {notice && (
        <p role="status" className="rounded-xl bg-purple-950/60 px-3 py-2 text-sm font-semibold text-purple-100 ring-1 ring-purple-300/30">
          {notice}
        </p>
      )}
      {report && !report.ok && (
        <p role="alert" className="rounded-xl bg-red-950/60 px-3 py-3 text-sm font-semibold text-red-200">{report.error}</p>
      )}
      {report?.ok && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="Báo cáo vé số">
          {([
            ["Vé bán hôm nay", `${report.stats.ticketsToday} vé · ${fmtMoney(report.stats.salesTodayK)}`],
            ["Doanh số 7 ngày", fmtMoney(report.stats.salesWeekK)],
            ["Doanh số tổng", fmtMoney(report.stats.salesTotalK)],
            ["Thưởng đã trả", fmtMoney(report.stats.payoutClaimedK)],
            ["Thưởng chờ lĩnh", fmtMoney(report.stats.payoutUnclaimedK)],
            ["Quỹ nhà (ước tính)", fmtMoney(report.stats.houseBalanceK)],
            ["Vé chờ quay", `${report.stats.waitingTickets}`],
            ["Vé trúng chờ lĩnh", `${report.stats.wonTickets}`],
          ] as const).map(([label, value]) => (
            <div key={label} className="px-panel p-3">
              <div className="text-xs font-bold text-[var(--dim)]">{label}</div>
              <div className="mt-1 text-lg font-black">{value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="px-panel p-4">
          <h3 className="flex items-center gap-2 font-extrabold">
            <Settings size={18} className="text-amber-400" /> Cài đặt vé số mô phỏng
          </h3>
          <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl bg-black/30 px-3 py-3 text-sm font-semibold">
            <input type="checkbox" checked={form.lotteryEnabled} className="h-5 w-5"
              onChange={(e) => setForm((f) => ({ ...f, lotteryEnabled: e.target.checked }))} />
            Bật bán vé số mô phỏng (cô Tư bán vé)
          </label>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-bold">
              Giá vé (k)
              <input {...FIELDS.adminUpdateMoneySettings.ticketPriceK} type="number" value={form.ticketPriceK}
                aria-label="Giá vé số mô phỏng"
                onChange={(e) => setForm((f) => ({ ...f, ticketPriceK: Number(e.target.value) || 0 }))}
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50" />
            </label>
            <label className="text-sm font-bold">
              Trần vé/người/ngày
              <input {...FIELDS.adminUpdateMoneySettings.dailyTicketCap} type="number" value={form.dailyTicketCap}
                aria-label="Trần vé mỗi người chơi mỗi ngày"
                onChange={(e) => setForm((f) => ({ ...f, dailyTicketCap: Number(e.target.value) || 0 }))}
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50" />
            </label>
            <label className="text-sm font-bold">
              Hệ số thưởng
              <input {...FIELDS.adminUpdateMoneySettings.prizeMultiplier} type="number" value={form.prizeMultiplier}
                aria-label="Hệ số thưởng vé số"
                onChange={(e) => setForm((f) => ({ ...f, prizeMultiplier: Number(e.target.value) || 1 }))}
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50" />
            </label>
          </div>
          <button type="button" disabled={busy} onClick={() => void saveSettings()}
            className="px-btn mt-3 w-full bg-purple-600 px-4 py-3 text-white">
            Lưu cài đặt vé số
          </button>
          <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
            Hệ số thưởng áp dụng cho kỳ quay sau khi lưu. Người chơi tự đặt trần thấp hơn/tạm dừng được;
            không mua vé bằng tiền nợ, không mua khi say.
          </p>
        </div>

        <div className="px-panel p-4">
          <h3 className="flex items-center gap-2 font-extrabold">
            <Ticket size={18} className="text-amber-400" /> Quay mô phỏng / quay thử
          </h3>
          <label className="mt-3 block text-sm font-bold">
            Đài quay
            <select value={stationId} aria-label="Chọn đài quay mô phỏng"
              onChange={(e) => setStationId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-amber-50 [&>option]:bg-[#2b2016]">
              {(["nam", "trung", "bac"] as const).map((region) => (
                <optgroup key={region} label={REGION_LABEL[region]}>
                  {LOTTERY_STATIONS.filter((s) => s.region === region).map((s) => (
                    <option key={s.id} value={s.id}>{s.name} · {s.drawTime}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button type="button" disabled={busy} onClick={() => setConfirmMode("simulate_now")}
              className="px-btn bg-amber-500 px-4 py-3 text-[#2a1a05]">
              Quay mô phỏng kỳ tới ngay
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirmMode("test")}
              className="px-btn bg-[#3a2c1e] px-4 py-3 text-amber-50">
              Quay thử (tách riêng)
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
            “Quay mô phỏng kỳ tới ngay” chốt kỳ sắp tới của đài {station?.name} trong game
            (ghi nhãn mô phỏng sớm, chấm vé đã bán công khai từ seed cam kết).
            “Quay thử” chỉ để xem cơ cấu số, không chấm vé nào.
          </p>
          {(report?.topStations ?? []).length > 0 && (
            <>
              <h4 className="mt-4 font-extrabold">Đài bán chạy</h4>
              <ol className="mt-1.5 space-y-1.5 text-sm">
                {report!.topStations.map((s, i) => (
                  <li key={s.stationId} className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2">
                    <span className="font-black text-amber-400">#{i + 1}</span>
                    <span className="font-bold">Đài {s.stationName}</span>
                    <span className="ml-auto font-extrabold">{s.tickets} vé · {fmtMoney(s.salesK)}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="px-panel p-4">
          <h3 className="flex items-center gap-2 font-extrabold">
            <Trophy size={18} className="text-amber-400" /> Kỳ quay gần đây
          </h3>
          {(report?.draws ?? []).length === 0 ? (
            <p className="mt-2 text-sm text-[var(--dim)]">Chưa có kỳ quay nào.</p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-sm">
              {report!.draws.map((d) => (
                <li key={d.id} className="rounded-xl bg-black/30 px-3 py-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <b>Đài {d.stationName}</b>
                    <span>{d.drawDate}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                      d.status === "drawn" ? "bg-emerald-800 text-emerald-100" : "bg-amber-500 text-[#2a1a05]"}`}>
                      {d.status === "drawn" ? "ĐÃ QUAY" : "CHỜ QUAY"}
                    </span>
                    {d.simulatedEarly && (
                      <span className="rounded-full bg-sky-800 px-2 py-0.5 text-[11px] font-black text-sky-100">MÔ PHỎNG SỚM</span>
                    )}
                    {d.results && (
                      <span className="ml-auto font-mono font-black tracking-widest text-amber-300">
                        ĐB {d.results.dacBiet}{d.results.kyHieu ? ` ${d.results.kyHieu}` : ""}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs text-amber-100/65">
                    Cam kết <span className="font-mono">{d.seedHash.slice(0, 16)}…</span>
                    {d.seed ? <> · seed <span className="font-mono">{d.seed}</span></> : " · seed chưa lộ"}
                    {d.drawnAt ? ` · quay lúc ${fmtDate(d.drawnAt)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="px-panel p-4">
          <h3 className="flex items-center gap-2 font-extrabold">
            <History size={18} className="text-amber-400" /> Quay thử (tách riêng)
          </h3>
          {(report?.testDraws ?? []).length === 0 ? (
            <p className="mt-2 text-sm text-[var(--dim)]">Chưa có lần quay thử nào.</p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-sm">
              {report!.testDraws.map((d) => (
                <li key={d.id} className="rounded-xl bg-black/30 px-3 py-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-zinc-600 px-2 py-0.5 text-[11px] font-black text-white">QUAY THỬ</span>
                    <b>Đài {d.stationName}</b>
                    <span>{d.drawDate}</span>
                    {d.results && (
                      <span className="ml-auto font-mono font-black tracking-widest text-amber-300">
                        ĐB {d.results.dacBiet}{d.results.kyHieu ? ` ${d.results.kyHieu}` : ""}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {confirmMode && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 pb-safe sm:items-center"
          role="dialog" aria-modal="true" aria-label="Xác nhận quay vé số mô phỏng">
          <div className="px-panel anim-pop w-full max-w-md p-5">
            <h3 className="flex items-center gap-2 text-lg font-black">
              <Ticket size={20} className="text-amber-400" />
              {confirmMode === "test" ? "Quay thử" : "Quay mô phỏng kỳ tới"} — đài {station?.name}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-amber-100/90">
              {confirmMode === "test"
                ? "Kỳ quay thử tách riêng, ghi nhãn QUAY THỬ, không chấm vé đã bán và không ảnh hưởng kỳ thật trong game."
                : "Chốt kỳ quay sắp tới của đài này ngay trong game, ghi nhãn mô phỏng sớm. " +
                  "Kết quả suy ra từ seed đã cam kết trước; vé đã bán được chấm công khai, người trúng nhận thông báo. " +
                  "Không sửa lại được sau khi quay."}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setConfirmMode(null)}
                className="px-btn flex items-center justify-center gap-1 bg-[#3a2c1e] px-4 py-3 text-amber-50">
                <X size={16} /> Hủy
              </button>
              <button type="button" disabled={busy} onClick={() => void runDraw()}
                className="px-btn bg-purple-600 px-4 py-3 text-white">
                {busy ? "Đang quay…" : "Xác nhận quay"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
