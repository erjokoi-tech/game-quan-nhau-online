import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import {
  LOTTERY_DISCLAIMER, REGION_LABEL, TICKET_DESIGNS, WEEKDAY_LABEL,
  designById, prizeTiersFor, stationById,
  type LotteryRegion,
} from "../../server/src/lotteryData";
import { sfx } from "./audio";
import {
  CalendarClock, Coins, Gift, Heart, History, LayoutGrid, PauseCircle,
  Search, Shuffle, Sparkles, Ticket, Trophy, Users, X,
} from "lucide-react";

const fmtMoney = (k: number) => `${k.toLocaleString("vi-VN")}k`;
const FIELDS = actionFields<typeof Actions>();
type LotteryState = ApiResponse<typeof api, "getLotteryState">;
type MyTicket = LotteryState["tickets"][number];
type DrawOut = LotteryState["recentDraws"][number];

const CO_LINES = [
  "“Vé số đây con! Đài hôm nay cô còn mấy số đẹp, xem thử nghen.”",
  "“Mua một vé lấy hên thôi con, tiền ăn tiền nhậu vẫn là chính.”",
  "“Số nào cũng có cơ hội như nhau, cô không đoán được đâu, vui là chính!”",
  "“Trúng thì khao bạn bè một bữa, không trúng thì coi như ủng hộ cô ly trà đá.”",
];
const LUCKY_STORIES = [
  "Cô kể: “Hồi đó có chú khách quen mua vé ngày sinh nhật vợ, trúng giải Tám, cười cả tối. Chuyện vui thôi, không phải điềm báo đâu con.”",
  "Cô kể: “Bác Năm hay mua số đuôi biển số xe cũ, mấy chục năm rồi, trúng nhỏ vài lần. Bác nói mua cho vui, nhớ chuyện xưa.”",
  "Cô kể: “Có nhóm bạn mua chung một vé, hẹn trúng thì chia đều khao cả quán. Chưa trúng lớn mà tối nào cũng vui.”",
];

function boardNumbers(stationId: string, date: string, digits: number): string[] {
  let h = 2166136261 >>> 0;
  const seed = `${stationId}-${date}-board`;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  const out: string[] = [];
  let state = h || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  while (out.length < 12) {
    const n = String(Math.floor(next() * 10 ** digits)).padStart(digits, "0");
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

function countdownLabel(drawAt: string, nowMs: number): string {
  const diff = new Date(drawAt).getTime() - nowMs;
  if (diff <= 0) return "đang quay mô phỏng…";
  const totalMin = Math.floor(diff / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  const secs = Math.floor((diff % 60000) / 1000);
  if (days > 0) return `còn ${days} ngày ${hours} giờ`;
  if (hours > 0) return `còn ${hours} giờ ${mins} phút`;
  return `còn ${mins}:${String(secs).padStart(2, "0")}`;
}

const STATUS_LABEL: Record<string, string> = {
  waiting: "⏳ Chờ quay", won: "🎉 Trúng — chưa lĩnh", lost: "Không trúng",
  claimed: "✅ Đã lĩnh thưởng", expired: "⌛ Hết hạn lĩnh", voided: "↩️ Đã hủy · hoàn tiền",
};

export const LIVE_DISCLAIMER =
  "Quay trực tiếp trong game • Vé mô phỏng, không phải kết quả xổ số chính thức, không đổi ra tiền thật.";

type LiveDraw = ApiResponse<typeof api, "getLiveDraw">;
const TIER_ROWS: Array<{ key: string; label: string }> = [
  { key: "dacBiet", label: "Đặc biệt" }, { key: "nhat", label: "Giải Nhất" },
  { key: "nhi", label: "Giải Nhì" }, { key: "ba", label: "Giải Ba" },
  { key: "tu", label: "Giải Tư" }, { key: "nam", label: "Giải Năm" },
  { key: "sau", label: "Giải Sáu" }, { key: "bay", label: "Giải Bảy" },
  { key: "tam", label: "Giải Tám" },
];
const REVEAL_ORDER = ["tam", "bay", "sau", "nam", "tu", "ba", "nhi", "nhat", "dacBiet"];

function tierNumbers(draw: NonNullable<LiveDraw["draw"]>, key: string): string[] {
  const r = draw.results;
  if (!r) return [];
  if (key === "dacBiet") return r.dacBiet ? [r.dacBiet] : [];
  return (r as Record<string, string[] | string | null>)[key] as string[] ?? [];
}
function suffixMatch(a: string, b: string): number {
  let n = 0;
  while (n < Math.min(a.length, b.length) && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

/** Bảng quay trực tiếp + so vé của khách, đồng bộ theo máy chủ (poll 1 giây khi đang quay). */
export function LiveDrawBoard({ token, onClaim, compact = false }: {
  token: string;
  onClaim?: () => void;
  compact?: boolean;
}) {
  const liveQuery = useQuery({
    queryKey: ["live-draw", token],
    queryFn: () => api.getLiveDraw({ token }),
    refetchInterval: (query) => {
      const d = query.state.data?.draw;
      return d && (d.liveStatus === "open" || d.liveStatus === "live" || d.liveStatus === "paused") ? 1000 : 15000;
    },
  });
  const data = liveQuery.data;
  const draw = data?.draw;
  const [manualCheck, setManualCheck] = useState("");
  const [replayStep, setReplayStep] = useState<number | null>(null);
  const [fastView, setFastView] = useState(false);
  const prevStepRef = useRef(0);

  useEffect(() => {
    if (!draw) return;
    if (draw.revealStep > prevStepRef.current && draw.liveStatus === "live") sfx("coin");
    prevStepRef.current = draw.revealStep;
  }, [draw?.revealStep, draw?.liveStatus]);

  useEffect(() => {
    if (replayStep === null || !draw) return;
    if (replayStep >= draw.revealTotal) return;
    const id = window.setTimeout(() => setReplayStep((v) => (v === null ? null : v + 1)), fastView ? 350 : 900);
    return () => window.clearTimeout(id);
  }, [replayStep, draw?.revealTotal, fastView]);

  if (!draw) return null;
  const revealed = replayStep === null
    ? draw.revealedTiers
    : REVEAL_ORDER.filter((k) => draw.revealedTiers.includes(k)).slice(0, replayStep);
  const lastTier = revealed.length ? REVEAL_ORDER.filter((k) => revealed.includes(k)).at(-1) : undefined;
  const lastNumbers = lastTier ? tierNumbers(draw, lastTier) : [];
  const allRevealedNumbers = revealed.flatMap((k) => tierNumbers(draw, k));
  const myWon = (data?.myTickets ?? []).filter((t) => t.status === "won");
  const statusLine = draw.liveStatus === "open"
    ? draw.scheduledAt
      ? `Admin ${draw.hostUsername ?? ""} sắp quay lúc ${new Date(draw.scheduledAt).toLocaleTimeString("vi-VN")} — mua vé trước khi chốt!`
      : `Admin ${draw.hostUsername ?? ""} đã mở phiên — sắp bắt đầu quay, mua vé trước khi chốt!`
    : draw.liveStatus === "live"
      ? `🎙️ Cô Tư: “Đang quay đài ${draw.stationName} nè con, so vé theo từng giải nghen!” (${draw.revealStep}/${draw.revealTotal} giải)`
      : draw.liveStatus === "paused"
        ? "⏸️ Admin tạm dừng công bố — chờ chút nghen."
        : draw.liveStatus === "void"
          ? `Phiên đã hủy: ${draw.voidReason ?? ""} Vé đã được hoàn tiền.`
          : `✅ Đã quay xong đài ${draw.stationName} — ${data?.winnersCount ?? 0} vé trúng, tổng thưởng ${fmtMoney(data?.totalPayoutK ?? 0)}.`;

  const compareRow = (number: string, label: string, status?: string, prizeTier?: string | null, prizeK?: number) => {
    const best = allRevealedNumbers.reduce((m, n) => Math.max(m, suffixMatch(number, n)), 0);
    const dacBiet = tierNumbers(draw, "dacBiet")[0];
    const nearMiss = dacBiet && number.length === dacBiet.length
      && [...number].filter((ch, i) => ch !== dacBiet[i]).length === 1;
    return (
      <li key={`${label}-${number}`} className={`flex flex-wrap items-center gap-2 rounded-xl px-2.5 py-2 ring-1 ${
        status === "won" || status === "claimed"
          ? "bg-emerald-950/70 ring-emerald-300/50" : "bg-black/40 ring-amber-100/15"}`}>
        <span className="min-w-0 flex-1 truncate text-xs font-bold text-amber-100/80">{label}</span>
        <span className="font-mono text-lg font-black tracking-[0.18em]" aria-label={`Số ${number}, khớp ${best} số cuối`}>
          {[...number].map((ch, i) => (
            <span key={i} className={i >= number.length - best && best >= 2 ? "text-emerald-300" : "text-amber-100"}>{ch}</span>
          ))}
        </span>
        {status === "won" && <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-black text-emerald-950">🎉 {prizeTier} · {fmtMoney(prizeK ?? 0)}</span>}
        {status === "claimed" && <span className="rounded-full bg-emerald-900 px-2 py-0.5 text-[11px] font-black text-emerald-100">✅ Đã lĩnh {fmtMoney(prizeK ?? 0)}</span>}
        {status === "lost" && <span className="text-[11px] font-bold text-zinc-300">{nearMiss ? "Suýt trúng Đặc biệt!" : "Không trúng"}</span>}
        {!status && best >= 2 && <span className="text-[11px] font-black text-emerald-300">Khớp {best} số cuối{nearMiss ? " · suýt Đặc biệt!" : ""}</span>}
      </li>
    );
  };

  return (
    <section aria-label="Quay số trực tiếp trong game"
      className="mt-3 overflow-hidden rounded-3xl border border-red-300/40 bg-gradient-to-b from-red-950/80 to-black/60 shadow-2xl">
      <div className="flex flex-wrap items-center gap-2 px-3 pt-3">
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-black text-white ${draw.liveStatus === "live" ? "animate-pulse bg-red-600" : "bg-zinc-700"}`}>
          {draw.isTest ? "🔴 QUAY THỬ TRỰC TIẾP" : "🔴 QUAY TRỰC TIẾP"}
        </span>
        <h4 className="font-black text-amber-50">Đài {draw.stationName} · kỳ {draw.drawDate}</h4>
        <span className="text-xs font-bold text-amber-100/70">
          {data?.ticketCount ?? 0} vé trong phiên · mã cam kết <span className="font-mono">{draw.seedHash.slice(0, 12)}…</span>
        </span>
        <span className="ml-auto flex gap-1.5">
          <button type="button" aria-pressed={fastView} onClick={() => setFastView((v) => !v)}
            className={`rounded-full px-2.5 py-1.5 text-[11px] font-black ring-1 ${fastView ? "bg-amber-500 text-[#2a1a05] ring-amber-300" : "bg-black/50 text-amber-50 ring-amber-100/25"}`}>
            Xem nhanh
          </button>
          {draw.liveStatus === "done" && (
            <button type="button" onClick={() => setReplayStep(0)}
              className="rounded-full bg-black/50 px-2.5 py-1.5 text-[11px] font-black text-amber-50 ring-1 ring-amber-100/25">
              ↺ Xem lại
            </button>
          )}
        </span>
      </div>
      <p className="px-3 pt-1 text-[11px] font-bold text-red-200">{LIVE_DISCLAIMER}</p>
      <p role="status" className="px-3 pt-1.5 text-sm font-bold text-amber-100">{statusLine}</p>

      {/* Lồng quay + bóng số giải vừa công bố */}
      <div className="flex items-center justify-center gap-1.5 px-3 py-2" aria-hidden="true">
        {(lastNumbers[0] ? [...lastNumbers[0]] : ["?", "?", "?", "?", "?", "?"]).map((ch, i) => (
          <span key={i}
            className={`grid h-10 w-10 place-items-center rounded-full font-mono text-lg font-black shadow-lg ${
              lastTier === "dacBiet" ? "bg-amber-400 text-amber-950" : "bg-red-600 text-white"} ${draw.liveStatus === "live" ? "animate-bounce" : ""}`}
            style={{ animationDelay: `${i * 90}ms`, animationDuration: fastView ? "450ms" : "800ms" }}>
            {ch}
          </span>
        ))}
      </div>
      {myWon.length > 0 && draw.liveStatus === "done" && (
        <p className="px-3 pb-1 text-center text-lg" aria-hidden="true">🎉🎊🎉</p>
      )}

      <div className={`grid gap-3 px-3 pb-3 ${compact ? "" : "md:grid-cols-2"}`}>
        <div>
          <h5 className="text-xs font-black uppercase tracking-wide text-amber-300">Bảng kết quả</h5>
          <ul className="mt-1.5 space-y-1">
            {TIER_ROWS.filter((row) => draw.region === "bac" ? row.key !== "tam" : true).map((row) => {
              const nums = revealed.includes(row.key) ? tierNumbers(draw, row.key) : [];
              const isLast = row.key === lastTier && draw.liveStatus === "live";
              return (
                <li key={row.key} className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 ring-1 ${
                  row.key === "dacBiet" ? "bg-amber-500/20 ring-amber-300/50" : "bg-black/40 ring-amber-100/10"} ${isLast ? "ring-2 ring-red-400" : ""}`}>
                  <span className="w-20 shrink-0 text-xs font-black text-amber-200">{row.label}</span>
                  <span className="flex flex-wrap gap-1.5 font-mono text-sm font-black tracking-wider text-amber-50">
                    {nums.length ? nums.map((n) => <span key={n}>{n}</span>) : <span className="text-amber-100/35">•••</span>}
                    {row.key === "dacBiet" && revealed.includes("dacBiet") && draw.results?.kyHieu && (
                      <span className="text-sky-300">{draw.results.kyHieu}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {draw.liveStatus === "done" && draw.seed && (
            <p className="mt-1.5 break-all text-[11px] font-semibold text-amber-100/60">
              Kiểm chứng: seed <span className="font-mono">{draw.seed}</span> khớp mã cam kết công khai trước giờ quay.
              {draw.hostUsername ? ` Admin ${draw.hostUsername} dẫn phiên` : ""}
              {draw.startedAt ? ` · bắt đầu ${new Date(draw.startedAt).toLocaleTimeString("vi-VN")}` : ""}
              {draw.finishedAt ? ` · xong ${new Date(draw.finishedAt).toLocaleTimeString("vi-VN")}` : ""}.
            </p>
          )}
          {(data?.winners.length ?? 0) > 0 && (
            <p className="mt-1.5 text-xs font-bold text-emerald-200">
              🏆 Trúng thưởng: {data!.winners.map((w) => `${w.username}${w.giftToName ? ` (tặng ${w.giftToName})` : ""} ${w.prizeTier ?? ""} ${fmtMoney(w.prizeK)}`).join(" · ")}
            </p>
          )}
        </div>
        <div>
          <h5 className="text-xs font-black uppercase tracking-wide text-amber-300">Vé của tôi — so trực tiếp</h5>
          {(data?.myTickets.length ?? 0) === 0 ? (
            <p className="mt-1.5 text-xs font-semibold text-amber-100/70">
              {draw.isTest ? "Phiên quay thử — không chấm vé." : "Bạn chưa có vé kỳ này. Xem quay và dò thử số bên dưới nhé!"}
            </p>
          ) : (
            <ul className="mt-1.5 space-y-1">
              {data!.myTickets.map((t) => compareRow(
                t.number,
                `Vé ${t.stationName}${t.giftToName ? ` · 🎁 ${t.giftToName}` : ""}${t.groupLabel ? ` · 👥 ${t.groupLabel}` : ""}`,
                t.status, t.prizeTier, t.prizeK,
              ))}
            </ul>
          )}
          {myWon.length > 0 && onClaim && (
            <button type="button" onClick={onClaim}
              className="px-btn mt-2 w-full bg-emerald-500 px-4 py-3 text-emerald-950">
              🎉 Lĩnh thưởng {fmtMoney(myWon.reduce((a, t) => a + t.prizeK, 0))} vào ví khách
            </button>
          )}
          <div className="mt-2 flex gap-1.5">
            <input value={manualCheck} inputMode="numeric"
              aria-label="Nhập số để dò thử với kết quả đang quay"
              placeholder="Dò thử số (5–6 chữ số)"
              onChange={(e) => setManualCheck(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="min-w-0 flex-1 rounded-xl border border-amber-100/25 bg-black/50 px-3 py-2.5 font-mono font-bold text-amber-50" />
          </div>
          {manualCheck.length >= 5 && (
            <ul className="mt-1.5">{compareRow(manualCheck, "Số dò thử")}</ul>
          )}
        </div>
      </div>
    </section>
  );
}


export function LotteryPanel({ token, wallet, intoxicated, buddyNames, friendship, onCallCo, onTipCo, onServerBalance, sellerAllowed = true, onBought }: {
  token: string;
  wallet: number;
  intoxicated: boolean;
  buddyNames: string[];
  friendship: number;
  /** Gọi cô bán vé số lại bàn (NPC 3D bước tới). */
  onCallCo: () => void;
  /** Boa cô bằng ví khách (trừ tiền phía client như các tương tác NPC khác). */
  onTipCo: (amountK: number) => boolean;
  /** Báo App áp delta số dư máy chủ vào HUD + phiên bản lưu mới. */
  onServerBalance: (deltaGuestK: number, guestWalletK: number | null, saveVersion: number, message: string) => void;
  /** Chủ quán có cho cô vào bán trong quán không. */
  sellerAllowed?: boolean;
  /** Mua thành công: báo CustomerMode cập nhật nhiệm vụ/tutorial. */
  onBought?: (count: number) => void;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"buy" | "mine" | "results" | "catalog" | "rules">("buy");
  const [region, setRegion] = useState<LotteryRegion>("nam");
  const [stationId, setStationId] = useState("hcm");
  const [designId, setDesignId] = useState("tp-hcm");
  const [selected, setSelected] = useState<string[]>([]);
  const [manual, setManual] = useState("");
  const [symbol, setSymbol] = useState("1ĐB");
  const [giftTo, setGiftTo] = useState("");
  const [share, setShare] = useState(100);
  const [groupLabel, setGroupLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [receipt, setReceipt] = useState<MyTicket[]>([]);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogGroup, setCatalogGroup] = useState("Tất cả");
  const [selectedDrawId, setSelectedDrawId] = useState<number | null>(null);
  const [revealStep, setRevealStep] = useState(99);
  const [selfCapInput, setSelfCapInput] = useState("");
  const [nowMs, setNowMs] = useState(Date.now());
  const [lineIdx, setLineIdx] = useState(0);
  const buyKeyRef = useRef("");

  const stateQuery = useQuery({
    queryKey: ["lottery-state", token],
    queryFn: () => api.getLotteryState({ token }),
    refetchInterval: 15_000,
  });
  const state = stateQuery.data;
  const settings = state?.settings;
  const station = stationById(stationId);
  const stationInfo = state?.stations.find((s) => s.id === stationId);
  const design = designById(designId);
  const digits = station?.digits ?? 6;
  const board = useMemo(
    () => boardNumbers(stationId, stationInfo?.nextDate ?? "", digits),
    [stationId, stationInfo?.nextDate, digits],
  );
  const priceEach = Math.max(1, Math.round(((settings?.ticketPriceK ?? 10) * share) / 100));
  const totalK = priceEach * selected.length;

  useEffect(() => {
    const iv = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, []);

  useEffect(() => {
    if (revealStep >= 12) return;
    const id = window.setTimeout(() => setRevealStep((s) => s + 1), 380);
    return () => window.clearTimeout(id);
  }, [revealStep]);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["lottery-state", token] });

  const pickStation = (id: string) => {
    setStationId(id);
    setSelected([]);
    buyKeyRef.current = "";
    const match = TICKET_DESIGNS.find((d) => d.stationId === id);
    if (match) setDesignId(match.id);
  };

  const toggleNumber = (n: string) => {
    buyKeyRef.current = "";
    setSelected((prev) => prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n].slice(0, 50));
    sfx("click");
  };

  const randomPick = (qty: number) => {
    buyKeyRef.current = "";
    const picked = new Set(selected);
    while (picked.size < Math.min(50, selected.length + qty)) {
      picked.add(String(Math.floor(Math.random() * 10 ** digits)).padStart(digits, "0"));
    }
    setSelected([...picked]);
    sfx("click");
  };

  const addManual = () => {
    const n = manual.replace(/\D/g, "");
    if (n.length !== digits) {
      setNotice(`Số dự thưởng đài ${station?.name} cần đúng ${digits} chữ số.`);
      return;
    }
    if (!selected.includes(n)) toggleNumber(n);
    setManual("");
  };

  const buy = async () => {
    if (!selected.length || busy) return;
    if (!buyKeyRef.current) {
      buyKeyRef.current = `buy-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    setBusy(true);
    try {
      const r = await api.buyLotteryTickets({
        token, stationId, designId, numbers: selected,
        symbol: region === "bac" ? symbol : undefined,
        giftToName: giftTo || undefined,
        groupLabel: share < 100 ? (groupLabel.trim() || "Mua chung tại bàn") : undefined,
        sharePercent: share, intoxicated,
        idempotencyKey: buyKeyRef.current,
      });
      if (r.ok) {
        setReceipt(r.tickets);
        setNotice(r.message ?? "Đã mua vé.");
        if (!r.duplicate) {
          onServerBalance(-r.totalK, r.guestWalletK, r.saveVersion,
            `🎟️ Đã mua ${r.tickets.length} vé đài ${station?.name} · ví khách -${fmtMoney(r.totalK)}`);
          sfx("coin");
          onBought?.(r.tickets.length);
        }
        setSelected([]);
        buyKeyRef.current = "";
        refresh();
      } else {
        setNotice(r.error ?? "Chưa mua được vé.");
        sfx("error");
      }
    } catch {
      setNotice("Có lỗi khi mua vé, thử lại nhé.");
    } finally {
      setBusy(false);
    }
  };

  const claimAll = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.claimLotteryPrizes({ token, ticketIds: [] });
      if (r.ok) {
        setNotice(r.message ?? "Đã lĩnh thưởng.");
        onServerBalance(r.totalK, r.guestWalletK, r.saveVersion,
          `🎉 Lĩnh thưởng vé số +${fmtMoney(r.totalK)} vào ví khách`);
        sfx("coin");
        refresh();
      } else setNotice(r.error ?? "Chưa lĩnh được thưởng.");
    } catch {
      setNotice("Có lỗi khi lĩnh thưởng.");
    } finally {
      setBusy(false);
    }
  };

  const applySelfLimit = async (pauseDays: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const cap = selfCapInput.trim() ? Number(selfCapInput) : null;
      const r = await api.setLotterySelfLimit({
        token,
        selfDailyCap: cap && Number.isFinite(cap) ? Math.max(1, Math.min(200, Math.round(cap))) : null,
        pauseDays,
      });
      setNotice(r.ok ? (r.message ?? "Đã lưu giới hạn.") : (r.error ?? "Chưa lưu được."));
      refresh();
    } catch {
      setNotice("Có lỗi khi lưu giới hạn.");
    } finally {
      setBusy(false);
    }
  };

  const selectedDraw: DrawOut | undefined =
    state?.recentDraws.find((d) => d.id === selectedDrawId) ?? state?.recentDraws[0];
  const myWon = (state?.tickets ?? []).filter((t) => t.status === "won");
  const catalog = TICKET_DESIGNS.filter((d) =>
    (catalogGroup === "Tất cả" || d.group === catalogGroup)
    && d.name.toLowerCase().includes(catalogQuery.trim().toLowerCase()));

  const tabBtn = (id: typeof tab, label: string, Icon: typeof Ticket, badge?: string) => (
    <button key={id} type="button" aria-pressed={tab === id} aria-label={label}
      onClick={() => setTab(id)}
      className={`relative flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-extrabold ${
        tab === id ? "bg-amber-500 text-[#2a1a05]" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
      <Icon size={16} /> {label}
      {badge && (
        <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-black text-emerald-950">{badge}</span>
      )}
    </button>
  );

  const ticketCard = (t: MyTicket) => {
    const d = designById(t.designId);
    return (
      <li key={t.id} className="overflow-hidden rounded-2xl border border-amber-100/20 bg-black/30"
        style={{ borderTop: `5px solid ${d?.color ?? "#f0a63c"}` }}>
        <div className="flex flex-wrap items-center gap-2 px-3 pt-2">
          <span className="text-xl" aria-hidden="true">{d?.motif ?? "🎟️"}</span>
          <span className="font-extrabold">{d?.name ?? t.designId}</span>
          <span className="rounded-full bg-black/50 px-2 py-0.5 text-[11px] font-bold text-amber-100/85">
            Đài {t.stationName} · {REGION_LABEL[t.region as LotteryRegion] ?? t.region}
          </span>
          <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-black ${
            t.status === "won" ? "bg-emerald-500 text-emerald-950"
            : t.status === "claimed" ? "bg-emerald-900 text-emerald-100"
            : t.status === "waiting" ? "bg-amber-500 text-[#2a1a05]"
            : "bg-zinc-700 text-zinc-100"}`}>
            {STATUS_LABEL[t.status] ?? t.status}
          </span>
        </div>
        <div className="px-3 pb-3">
          <div className="mt-1 font-mono text-2xl font-black tracking-[0.22em] text-amber-200">
            {t.number}{t.symbol ? <span className="ml-2 text-base tracking-normal text-sky-300">{t.symbol}</span> : null}
          </div>
          <div className="mt-1 grid gap-x-4 text-xs text-amber-100/80 sm:grid-cols-2">
            <span>Kỳ quay: {t.drawDate} · {new Date(t.drawAt).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}</span>
            <span>Giá vé: {fmtMoney(t.priceK)}{t.sharePercent < 100 ? ` · mua chung ${t.sharePercent}%` : ""}</span>
            <span>Ký hiệu/series: {t.series} · Số seri: <span className="font-mono">{t.serial}</span></span>
            <span>
              {t.prizeTier ? `Trúng ${t.prizeTier}: ${fmtMoney(t.prizeK)}` : "Chưa có giải"}
              {t.giftToName ? ` · 🎁 tặng ${t.giftToName}` : ""}
              {t.groupLabel ? ` · 👥 ${t.groupLabel}` : ""}
            </span>
          </div>
          {/* mã vạch trang trí từ serial */}
          <div className="mt-2 flex h-7 items-stretch gap-[2px]" aria-hidden="true">
            {[...t.serial].map((ch, i) => (
              <span key={i} className="bg-amber-100/70"
                style={{ width: `${1 + (ch.charCodeAt(0) % 4)}px` }} />
            ))}
          </div>
        </div>
      </li>
    );
  };

  return (
    <section className="px-panel p-4" aria-label="Cô bán vé số — vé số mô phỏng">
      <div className="flex flex-wrap items-start gap-3">
        <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-600 text-4xl shadow-lg" aria-hidden="true">
          👒
        </div>
        <div className="min-w-56 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 font-extrabold">
            Cô Tư bán vé số
            <span className="flex items-center gap-1 rounded-full bg-pink-950/70 px-2 py-0.5 text-[11px] font-black text-pink-200 ring-1 ring-pink-300/30">
              <Heart size={12} /> Thân thiết {friendship}/100
            </span>
          </h3>
          <p className="mt-0.5 text-sm leading-relaxed text-amber-100/90">{CO_LINES[lineIdx % CO_LINES.length]}</p>
          <p className="mt-1 text-xs font-semibold text-amber-100/65">
            Cô đi vòng vỉa hè quán → tạp hoá Cô Sáu → cửa phòng VIP. Bấm “Gọi cô lại bàn” để cô bước tới chỗ bạn.
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" onClick={() => { onCallCo(); setNotice("Cô Tư cầm xấp vé bước lại bàn của bạn…"); }}
          className="px-btn flex items-center gap-1.5 bg-amber-500 px-3 py-2.5 text-sm text-[#2a1a05]">
          <Ticket size={16} /> Gọi cô lại bàn
        </button>
        <button type="button" onClick={() => setLineIdx((i) => i + 1)}
          className="px-btn bg-[#3a2c1e] px-3 py-2.5 text-sm text-amber-50">
          💬 Tám chuyện với cô
        </button>
        <button type="button" onClick={() => setNotice(LUCKY_STORIES[Math.floor(Math.random() * LUCKY_STORIES.length)] ?? "")}
          className="px-btn bg-[#3a2c1e] px-3 py-2.5 text-sm text-amber-50">
          🍀 Nghe chuyện số may (giải trí)
        </button>
        {[10, 20].map((amount) => (
          <button key={amount} type="button" aria-label={`Boa cô bán vé số ${amount}k`}
            onClick={() => {
              if (onTipCo(amount)) setNotice(`Cô Tư cười: “Cảm ơn con, cô để dành số đẹp cho con!” (boa ${fmtMoney(amount)})`);
              else setNotice("Ví khách chưa đủ boa cô. Đi làm một việc nhanh trước nhé!");
            }}
            className="px-btn flex items-center gap-1 bg-emerald-700 px-3 py-2.5 text-sm text-white">
            <Coins size={15} /> Boa cô {fmtMoney(amount)}
          </button>
        ))}
      </div>

      <ol className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] font-extrabold text-amber-50 lg:grid-cols-4" aria-label="Cách mua vé số với cô Tư">
        {[
          "1️⃣ Gọi cô Tư tới bàn (nút trên / bấm vào cô trong 3D)",
          "2️⃣ Chọn miền · đài · số trên bảng vé của cô",
          "3️⃣ Trả bằng ví khách — cô đưa vé vào Túi vé",
          "4️⃣ Chờ giờ quay, vé tự dò, trúng thì lĩnh thưởng",
        ].map((step) => (
          <li key={step} className="rounded-xl bg-pink-950/60 px-2.5 py-2 ring-1 ring-pink-300/30">{step}</li>
        ))}
      </ol>
      <p role="status" className="mt-2 rounded-xl bg-black/35 px-3 py-2 text-xs font-bold text-pink-100 ring-1 ring-pink-300/25">
        📍 Cô Tư đang đi vòng {sellerAllowed
          ? "vỉa hè quán → bàn khách → tạp hoá Cô Sáu → cửa phòng VIP"
          : "vỉa hè → tạp hoá Cô Sáu → ngã tư (chủ quán chưa cho cô vào bán trong quán)"}.
        Bấm “Gọi cô lại bàn” là cô đi bộ tới chỗ bạn; trên minimap khi đi dạo cô hiện là “CÔ TƯ 🎟️”.
      </p>

      <p className="mt-3 rounded-xl bg-sky-950/60 px-3 py-2 text-xs font-bold leading-relaxed text-sky-100 ring-1 ring-sky-300/30">
        {LOTTERY_DISCLAIMER} Quay mô phỏng trong game theo lịch đài truyền thống
        (Nam 16:15 · Trung 17:15 · Bắc 18:15), không phải kết quả chính thức.
        Vé chỉ mua bằng ví khách ({fmtMoney(wallet)}), không ghi nợ, trần {state?.effectiveDailyCap ?? "…"} vé/ngày.
      </p>
      {intoxicated && (
        <p role="alert" className="mt-2 rounded-xl bg-red-950/70 px-3 py-2 text-sm font-bold text-red-100 ring-1 ring-red-300/40">
          🍺 Bạn đang say — cô Tư không bán vé lúc này. Uống nước lọc, nghỉ cho tỉnh táo rồi hẵng mua.
        </p>
      )}
      {state && state.debtK > 0 && (
        <p role="alert" className="mt-2 rounded-xl bg-orange-950/70 px-3 py-2 text-sm font-bold text-orange-100 ring-1 ring-orange-300/40">
          📒 Bạn còn nợ ghi sổ {fmtMoney(state.debtK)} — không mua vé bằng tiền nợ. Trả nợ trước nhé.
        </p>
      )}
      {notice && (
        <p role="status" className="anim-pop mt-2 rounded-xl bg-amber-950/70 px-3 py-2 text-sm font-semibold text-amber-100 ring-1 ring-amber-300/30">
          {notice}
        </p>
      )}

      {state?.ok && (
        <section aria-label="Quay vé số hôm nay" className="mt-3 rounded-2xl border border-red-300/35 bg-red-950/35 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock size={17} className="text-red-300" />
            <b>Quay vé số hôm nay · {state.today}</b>
            <span className="text-xs font-bold text-amber-100/70">
              Tự động quay Nam 16:15 · Trung 17:15 · Bắc 18:15 (giờ Việt Nam), chốt bán trước 5 phút — Admin không cần online.
            </span>
          </div>
          {state.daily.nextDraw && (
            <p role="status" className="mt-1.5 text-sm font-extrabold text-amber-100">
              ⏳ Kỳ kế tiếp: đài {state.daily.nextDraw.stationName} ({REGION_LABEL[state.daily.nextDraw.region as LotteryRegion] ?? state.daily.nextDraw.region})
              {" "}{countdownLabel(state.daily.nextDraw.drawAt, nowMs)}
              {" "}· chốt bán {new Date(state.daily.nextDraw.salesCutoffAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
              {state.daily.pendingTickets > 0 && <> · bạn có {state.daily.pendingTickets} vé đang chờ quay</>}
              {state.daily.claimableK > 0 && <> · 🎉 {fmtMoney(state.daily.claimableK)} thưởng chờ lĩnh</>}
            </p>
          )}
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {state.daily.todayStations.map((st) => (
              <li key={st.stationId} className="rounded-xl bg-black/40 px-2.5 py-2 ring-1 ring-amber-100/15">
                <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  <b>{st.stationName}</b>
                  <span className="text-xs font-bold text-amber-100/70">
                    {REGION_LABEL[st.region as LotteryRegion] ?? st.region} · {st.drawTime}
                  </span>
                  <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-black ${
                    st.status === "drawn" ? "bg-emerald-500 text-emerald-950"
                    : st.status === "cutoff" ? "bg-red-600 text-white"
                    : "bg-amber-500 text-[#2a1a05]"}`}>
                    {st.status === "drawn" ? "✅ ĐÃ QUAY" : st.status === "cutoff" ? "🔒 ĐÃ CHỐT BÁN" : countdownLabel(st.drawAt, nowMs)}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-semibold text-amber-100/65">
                  Chốt bán {new Date(st.salesCutoffAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
                  {" "}· mã cam kết <span className="font-mono">{st.seedHash.slice(0, 10)}…</span>
                  {st.myWaiting > 0 && <> · 🎟️ {st.myWaiting} vé của bạn chờ quay</>}
                  {st.myWon > 0 && <> · 🎉 {st.myWon} vé trúng chưa lĩnh</>}
                </p>
                {st.status === "drawn" && (
                  <button type="button" onClick={() => setTab("results")}
                    aria-label={`Xem kết quả đài ${st.stationName} hôm nay`}
                    className="mt-1 text-xs font-black text-sky-300 underline">
                    Xem kết quả & so vé →
                  </button>
                )}
              </li>
            ))}
          </ul>
          {state.daily.claimableK > 0 && (
            <button type="button" disabled={busy} onClick={() => void claimAll()}
              className="px-btn mt-2 w-full bg-emerald-500 px-4 py-3 text-emerald-950">
              🎉 Lĩnh thưởng {fmtMoney(state.daily.claimableK)} vào ví khách
            </button>
          )}
          <p className="mt-1.5 text-[11px] font-semibold text-amber-100/60">
            Mở game sau giờ quay vẫn được chấm vé và lĩnh thưởng (trong 30 ngày), không lĩnh trùng.
            Vé mô phỏng trong game, không phải kết quả xổ số chính thức, không đổi ra tiền thật.
          </p>
        </section>
      )}

      <LiveDrawBoard token={token} onClaim={() => void claimAll()} />

      <nav className="mt-3 flex flex-wrap gap-1.5" aria-label="Mục vé số">
        {tabBtn("buy", "Mua vé", Ticket)}
        {tabBtn("mine", "Vé của tôi", History, myWon.length ? `${myWon.length} trúng` : undefined)}
        {tabBtn("results", "Kết quả quay", Trophy)}
        {tabBtn("catalog", "64 mẫu vé", LayoutGrid)}
        {tabBtn("rules", "Giải & giới hạn", PauseCircle)}
      </nav>

      {stateQuery.isLoading && <p className="mt-3 text-sm text-[var(--dim)]">Cô Tư đang mở xấp vé…</p>}
      {state && !state.ok && (
        <p role="alert" className="mt-3 rounded-xl bg-red-950/60 px-3 py-3 text-sm font-semibold text-red-200">
          {state.error ?? "Chưa tải được vé số."}
        </p>
      )}

      {tab === "buy" && state?.ok && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn miền">
            {(["nam", "trung", "bac"] as LotteryRegion[]).map((r) => (
              <button key={r} type="button" aria-pressed={region === r}
                onClick={() => {
                  setRegion(r);
                  const first = state.stations.find((s) => s.region === r);
                  if (first) pickStation(first.id);
                }}
                className={`rounded-xl px-3 py-2.5 text-sm font-extrabold ${
                  region === r ? "bg-sky-600 text-white" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                {REGION_LABEL[r]} · {r === "nam" ? "16:15" : r === "trung" ? "17:15" : "18:15"}
              </button>
            ))}
            <span className="ml-auto self-center text-xs font-bold text-amber-100/75">
              Hôm nay đã mua {state.todayBought}/{state.effectiveDailyCap} vé · chi {fmtMoney(state.spending.todayK)}
            </span>
          </div>

          <div>
            <h4 className="text-sm font-extrabold text-amber-300">
              Chọn đài quay {region === "bac" ? "(miền Bắc quay chung 27 giải, đài luân phiên)" : `(${region === "nam" ? "21" : "14"} đài luân phiên theo thứ)`}
            </h4>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {state.stations.filter((s) => s.region === region).map((s) => (
                <button key={s.id} type="button" aria-pressed={stationId === s.id}
                  aria-label={`Đài ${s.name}, kỳ tới ${s.nextDate}`}
                  onClick={() => pickStation(s.id)}
                  className={`rounded-xl px-2.5 py-2 text-left text-xs font-bold ${
                    stationId === s.id ? "bg-amber-500 text-[#2a1a05]" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                  {s.name}
                  {s.drawsToday && <span className="ml-1 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-black text-emerald-950">QUAY HÔM NAY</span>}
                  <span className="block text-[10px] opacity-75">
                    {s.weekdays.map((d) => WEEKDAY_LABEL[d]).join(" · ")} · kỳ {s.nextDate}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {station && stationInfo && (
            <div className="rounded-2xl border border-amber-100/20 bg-black/30 p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <CalendarClock size={17} className="text-amber-400" />
                <b>Đài {station.name}</b>
                <span>Kỳ quay mô phỏng {stationInfo.nextDate} lúc {station.drawTime} (giờ Việt Nam)</span>
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-black text-[#2a1a05]">
                  {countdownLabel(stationInfo.nextDrawAt, nowMs)}
                </span>
              </div>
              <p className="mt-1 text-xs text-amber-100/70">
                Vé {digits} chữ số{region === "bac" ? " + ký hiệu" : ""} · giá {fmtMoney(settings?.ticketPriceK ?? 10)}/vé ·
                mẫu vé: {design?.motif} {design?.name} (đổi mẫu ở mục 64 mẫu vé) ·
                chốt bán {new Date(stationInfo.salesCutoffAt).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })} ·
                mã cam kết kỳ quay: <span className="font-mono">{stationInfo.seedHash.slice(0, 12)}…</span>
              </p>

              <h4 className="mt-3 text-sm font-extrabold text-amber-300">Xấp vé trên tay cô Tư — chạm để chọn số in sẵn</h4>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                {board.map((n) => (
                  <button key={n} type="button" aria-pressed={selected.includes(n)}
                    aria-label={`Chọn vé số ${n}`}
                    onClick={() => toggleNumber(n)}
                    className={`rounded-xl px-2 py-2.5 font-mono text-base font-black tracking-widest ${
                      selected.includes(n)
                        ? "bg-emerald-500 text-emerald-950"
                        : "bg-amber-50 text-amber-950 ring-1 ring-amber-300/50"}`}
                    style={{ borderTop: `4px solid ${design?.color ?? "#f0a63c"}` }}>
                    {n}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-end gap-2">
                <div>
                  <label htmlFor="lottery-manual" className="text-xs font-bold">Tự chọn số ({digits} chữ số)</label>
                  <div className="mt-1 flex gap-1.5">
                    <input id="lottery-manual" value={manual} inputMode="numeric"
                      onChange={(e) => setManual(e.target.value.replace(/\D/g, "").slice(0, digits))}
                      placeholder={"0".repeat(digits)}
                      className="w-32 rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 font-mono text-base font-bold tracking-widest text-amber-50" />
                    <button type="button" onClick={addManual}
                      className="px-btn bg-[#3a2c1e] px-3 py-2.5 text-sm text-amber-50">Thêm số</button>
                  </div>
                </div>
                <button type="button" onClick={() => randomPick(1)}
                  className="px-btn flex items-center gap-1.5 bg-sky-700 px-3 py-2.5 text-sm text-white">
                  <Shuffle size={15} /> Số ngẫu nhiên
                </button>
                <button type="button" onClick={() => randomPick(5)}
                  className="px-btn bg-sky-800 px-3 py-2.5 text-sm text-white">Ngẫu nhiên 5 vé</button>
                {region === "bac" && (
                  <label className="text-xs font-bold">
                    Ký hiệu vé Bắc
                    <select value={symbol} aria-label="Ký hiệu vé miền Bắc"
                      onChange={(e) => setSymbol(e.target.value)}
                      className="mt-1 block rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-sm text-amber-50 [&>option]:bg-[#2b2016]">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                        <option key={n} value={`${n}ĐB`}>{n}ĐB</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {selected.length > 0 && (
                <div className="mt-3 rounded-xl bg-black/40 p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="text-sm">Đã chọn {selected.length} vé:</b>
                    {selected.map((n) => (
                      <button key={n} type="button" aria-label={`Bỏ vé số ${n}`}
                        onClick={() => toggleNumber(n)}
                        className="flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 font-mono text-sm font-black text-white">
                        {n} <X size={13} />
                      </button>
                    ))}
                    <button type="button" onClick={() => { setSelected([]); buyKeyRef.current = ""; }}
                      className="text-xs font-bold text-amber-200 underline">Bỏ hết</button>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    <label className="text-xs font-bold">
                      <Gift size={13} className="mr-1 inline" /> Tặng ai?
                      <select value={giftTo} aria-label="Tặng vé cho bạn nhậu"
                        onChange={(e) => setGiftTo(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-sm text-amber-50 [&>option]:bg-[#2b2016]">
                        <option value="">Mua cho mình</option>
                        {buddyNames.map((name) => <option key={name} value={name}>Tặng {name}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-bold">
                      <Users size={13} className="mr-1 inline" /> Mua chung tại bàn
                      <select value={share} aria-label="Tỉ lệ mua chung chia thưởng"
                        onChange={(e) => { setShare(Number(e.target.value)); buyKeyRef.current = ""; }}
                        className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-sm text-amber-50 [&>option]:bg-[#2b2016]">
                        <option value={100}>Một mình (100%)</option>
                        <option value={50}>Chia đôi với bạn (50%)</option>
                        <option value={25}>Bốn người chung (25%)</option>
                      </select>
                    </label>
                    {share < 100 && (
                      <label className="text-xs font-bold">
                        Tên nhóm mua chung
                        <input {...FIELDS.buyLotteryTickets.groupLabel} value={groupLabel}
                          onChange={(e) => setGroupLabel(e.target.value)}
                          placeholder="VD: Bàn quen tối nay"
                          className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/40 px-3 py-2.5 text-sm text-amber-50" />
                      </label>
                    )}
                  </div>
                  <button type="button" disabled={busy || intoxicated || wallet < totalK}
                    onClick={() => void buy()}
                    className="px-btn mt-3 w-full bg-emerald-500 px-4 py-3.5 text-base text-emerald-950">
                    {busy ? "Cô Tư đang xé vé…"
                      : wallet < totalK ? `Ví khách chưa đủ ${fmtMoney(totalK)} (còn ${fmtMoney(wallet)})`
                      : `Mua ${selected.length} vé · ${fmtMoney(totalK)} bằng ví khách`}
                  </button>
                  <p className="mt-1.5 text-center text-xs text-amber-100/70">
                    Giải Đặc biệt {fmtMoney(Math.round(500_000 * (settings?.prizeMultiplier ?? 1)))} tiền trong game ·
                    xác suất 1/{digits === 6 ? "1.000.000" : "≈1.000.000"} · mua vui, đừng cố gỡ khi thua.
                  </p>
                </div>
              )}
            </div>
          )}

          {receipt.length > 0 && (
            <div className="rounded-2xl border border-emerald-300/40 bg-emerald-950/40 p-3">
              <h4 className="flex items-center gap-2 font-extrabold text-emerald-200">
                <Sparkles size={17} /> Biên nhận — cô Tư vừa đưa bạn {receipt.length} vé
              </h4>
              <ul className="mt-2 space-y-2">{receipt.map(ticketCard)}</ul>
            </div>
          )}
        </div>
      )}

      {tab === "mine" && state?.ok && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([
              ["Vé đã mua", `${state.spending.ticketsTotal}`],
              ["Tổng chi", fmtMoney(state.spending.totalK)],
              ["Thưởng đã lĩnh", fmtMoney(state.spending.prizeClaimedK)],
              ["Chờ lĩnh", fmtMoney(state.spending.prizeUnclaimedK)],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-xl bg-black/30 p-3">
                <div className="text-xs font-bold text-[var(--dim)]">{label}</div>
                <div className="mt-0.5 text-lg font-black">{value}</div>
              </div>
            ))}
          </div>
          {myWon.length > 0 && (
            <button type="button" disabled={busy} onClick={() => void claimAll()}
              className="px-btn w-full bg-emerald-500 px-4 py-3.5 text-base text-emerald-950">
              🎉 Lĩnh thưởng {myWon.length} vé trúng · {fmtMoney(state.spending.prizeUnclaimedK)} vào ví khách
            </button>
          )}
          {state.tickets.length === 0 ? (
            <p className="rounded-xl bg-black/30 p-4 text-sm text-[var(--dim)]">
              Bạn chưa có vé nào. Qua mục “Mua vé” chọn một số lấy hên nhé — một vé thôi cũng vui.
            </p>
          ) : (
            <ul className="space-y-2">{state.tickets.map(ticketCard)}</ul>
          )}
          <p className="text-xs text-amber-100/65">
            Vé trúng lĩnh thưởng trong 30 ngày kể từ ngày quay, quá hạn sẽ hết hạn. Thưởng cộng thẳng vào ví khách (tiền trong game).
          </p>
        </div>
      )}

      {tab === "results" && state?.ok && (
        <div className="mt-3 space-y-3">
          {state.recentDraws.length === 0 ? (
            <p className="rounded-xl bg-black/30 p-4 text-sm text-[var(--dim)]">
              Chưa có kỳ quay mô phỏng nào xong. Kết quả sẽ hiện ở đây sau giờ đài
              (Nam 16:15 · Trung 17:15 · Bắc 18:15) hoặc khi Admin quay mô phỏng trong game.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {state.recentDraws.slice(0, 12).map((d) => (
                  <button key={d.id} type="button" aria-pressed={selectedDraw?.id === d.id}
                    aria-label={`Kết quả đài ${d.stationName} kỳ ${d.drawDate}`}
                    onClick={() => { setSelectedDrawId(d.id); setRevealStep(0); }}
                    className={`rounded-xl px-2.5 py-2 text-xs font-bold ${
                      selectedDraw?.id === d.id ? "bg-amber-500 text-[#2a1a05]" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                    {d.stationName} · {d.drawDate}
                    {d.liveStatus === "done" ? " · quay trực tiếp" : d.simulatedEarly ? " · mô phỏng sớm" : ""}
                  </button>
                ))}
              </div>
              {selectedDraw?.results && (
                <div className="rounded-2xl border border-amber-100/20 bg-black/35 p-4" aria-label="Bảng kết quả quay mô phỏng">
                  <div className="flex flex-wrap items-center gap-2">
                    <Trophy size={18} className="text-amber-400" />
                    <b>Đài {selectedDraw.stationName} — kỳ {selectedDraw.drawDate}</b>
                    <span className="rounded-full bg-sky-800 px-2 py-0.5 text-[11px] font-black text-sky-100">
                      QUAY MÔ PHỎNG TRONG GAME
                    </span>
                    <button type="button" onClick={() => setRevealStep(0)}
                      className="px-btn ml-auto bg-[#3a2c1e] px-3 py-2 text-xs text-amber-50">
                      ▶ Xem quay lại từng giải
                    </button>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    {([
                      ["Đặc biệt", [selectedDraw.results.dacBiet + (selectedDraw.results.kyHieu ? ` · ${selectedDraw.results.kyHieu}` : "")]],
                      ["Giải Nhất", selectedDraw.results.nhat],
                      ["Giải Nhì", selectedDraw.results.nhi],
                      ["Giải Ba", selectedDraw.results.ba],
                      ["Giải Tư", selectedDraw.results.tu],
                      ["Giải Năm", selectedDraw.results.nam],
                      ["Giải Sáu", selectedDraw.results.sau],
                      ["Giải Bảy", selectedDraw.results.bay],
                      ...(selectedDraw.results.tam.length ? [["Giải Tám", selectedDraw.results.tam] as [string, string[]]] : []),
                    ] as Array<[string, string[]]>).map(([label, numbers], idx) => (
                      <div key={label}
                        className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 transition-opacity ${
                          idx === 0 ? "bg-amber-500/20 ring-1 ring-amber-300/50" : "bg-black/30"
                        } ${revealStep > idx ? "opacity-100" : "opacity-25"}`}>
                        <span className="w-24 shrink-0 text-sm font-extrabold text-amber-300">{label}</span>
                        <span className="flex flex-wrap gap-1.5">
                          {(revealStep > idx ? numbers : numbers.map(() => "•••")).map((n, i) => (
                            <span key={i} className={`rounded-lg px-2.5 py-1 font-mono font-black tracking-widest ${
                              idx === 0 ? "bg-amber-400 text-xl text-[#2a1a05]" : "bg-amber-50 text-base text-amber-950"}`}>
                              {n}
                            </span>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-amber-100/70">
                    Kiểm chứng: mã cam kết trước quay <span className="font-mono">{selectedDraw.seedHash.slice(0, 16)}…</span>
                    {selectedDraw.seed ? <> · seed lộ sau quay <span className="font-mono">{selectedDraw.seed}</span></> : null}
                    {" "}· kết quả suy ra deterministic từ seed, Admin không sửa được vé/kết quả đã quay.
                    Đây là quay mô phỏng trong game, không phải kết quả chính thức.
                  </p>
                  {state.tickets.some((t) => t.stationId === selectedDraw.stationId && t.drawDate === selectedDraw.drawDate) && (
                    <div className="mt-2 rounded-xl bg-black/40 p-3 text-sm">
                      <b>Vé của bạn kỳ này:</b>{" "}
                      {state.tickets
                        .filter((t) => t.stationId === selectedDraw.stationId && t.drawDate === selectedDraw.drawDate)
                        .map((t) => `${t.number} (${STATUS_LABEL[t.status] ?? t.status}${t.prizeTier ? ` ${t.prizeTier} ${fmtMoney(t.prizeK)}` : ""})`)
                        .join(" · ")}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "catalog" && state?.ok && (
        <div className="mt-3 space-y-3">
          <p className="text-sm leading-relaxed text-amber-100/85">
            Bộ sưu tập <b>64 mẫu vé</b>: 63 tỉnh/thành theo tên đài truyền thống + 1 mẫu kỷ niệm Quán Chú Ba.
            Không phải tỉnh nào cũng là đài quay riêng — đài chơi được theo lịch
            21 đài Nam, 14 đài Trung, Bắc quay chung luân phiên 6 đài.
            Bạn đã sưu tầm <b>{state.collectionDesignIds.length}/64</b> mẫu.
          </p>
          <div className="flex flex-wrap gap-2">
            <label className="flex min-w-52 flex-1 items-center gap-2 rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2">
              <Search size={16} className="shrink-0 text-amber-400" />
              <input value={catalogQuery} aria-label="Tìm mẫu vé theo tỉnh thành"
                onChange={(e) => setCatalogQuery(e.target.value)}
                placeholder="Tìm tỉnh/thành…"
                className="w-full bg-transparent text-sm text-amber-50 outline-none placeholder:text-amber-100/40" />
            </label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc mẫu vé theo miền">
              {["Tất cả", "Miền Bắc", "Miền Trung", "Miền Nam", "Miền Tây", "Kỷ niệm quán"].map((g) => (
                <button key={g} type="button" aria-pressed={catalogGroup === g}
                  onClick={() => setCatalogGroup(g)}
                  className={`rounded-xl px-2.5 py-2 text-xs font-extrabold ${
                    catalogGroup === g ? "bg-amber-500 text-[#2a1a05]" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                  {g}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {catalog.map((d) => {
              const owned = state.collectionDesignIds.includes(d.id);
              return (
                <button key={d.id} type="button"
                  aria-label={`Chọn mẫu vé ${d.name}${owned ? ", đã sưu tầm" : ""}`}
                  onClick={() => {
                    setDesignId(d.id);
                    if (d.stationId) {
                      const st = stationById(d.stationId);
                      if (st) { setRegion(st.region); pickStation(st.id); setDesignId(d.id); }
                    }
                    setTab("buy");
                    setNotice(`Đã chọn mẫu vé ${d.motif} ${d.name}${d.stationId ? "" : " (mẫu sưu tầm — mua kèm đài đang chọn)"}.`);
                  }}
                  className="overflow-hidden rounded-2xl border border-amber-100/20 bg-black/30 text-left"
                  style={{ borderTop: `6px solid ${d.color}` }}>
                  <span className="block px-3 pt-2 text-2xl" aria-hidden="true">{d.motif}</span>
                  <span className="block px-3 font-extrabold leading-tight">{d.name}</span>
                  <span className="block px-3 pb-3 text-[11px] font-semibold text-amber-100/70">
                    {d.group}
                    {d.stationId ? ` · có đài quay ${stationById(d.stationId)?.drawTime}` : " · mẫu sưu tầm"}
                    {owned ? " · ✅ đã có" : ""}
                  </span>
                </button>
              );
            })}
          </div>
          {catalog.length === 0 && (
            <p className="rounded-xl bg-black/30 p-4 text-sm text-[var(--dim)]">Không có mẫu vé nào khớp tìm kiếm.</p>
          )}
        </div>
      )}

      {tab === "rules" && state?.ok && (
        <div className="mt-3 space-y-3">
          {(["nam", "bac"] as LotteryRegion[]).map((r) => (
            <div key={r} className="rounded-2xl border border-amber-100/20 bg-black/30 p-3">
              <h4 className="font-extrabold text-amber-300">
                Cơ cấu giải {r === "bac" ? "Miền Bắc — vé 5 số + ký hiệu, 27 giải" : "Miền Trung/Nam — vé 6 số, 18 giải"}
                {" "}(tiền trong game, hệ số thưởng x{settings?.prizeMultiplier ?? 1})
              </h4>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="text-xs uppercase tracking-wide text-amber-100/60">
                      <th className="py-1 pr-2">Giải</th><th className="py-1 pr-2">Cách khớp</th>
                      <th className="py-1 pr-2">Thưởng</th><th className="py-1">Xác suất</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prizeTiersFor(r).map((tier) => (
                      <tr key={tier.id} className="border-t border-amber-100/10">
                        <td className="py-1.5 pr-2 font-bold">{tier.name}{tier.count > 1 ? ` ×${tier.count}` : ""}</td>
                        <td className="py-1.5 pr-2 text-amber-100/80">{tier.match}</td>
                        <td className="py-1.5 pr-2 font-extrabold text-emerald-300">
                          {fmtMoney(Math.round(tier.prizeK * (settings?.prizeMultiplier ?? 1)))}
                        </td>
                        <td className="py-1.5 text-amber-100/80">{tier.odds}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <div className="rounded-2xl border border-sky-300/30 bg-sky-950/40 p-3">
            <h4 className="flex items-center gap-2 font-extrabold text-sky-200">
              <PauseCircle size={17} /> Chơi có trách nhiệm
            </h4>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-relaxed text-sky-100/90">
              <li>Trần hệ thống: {settings?.dailyTicketCap} vé/ngày; hôm nay bạn đã mua {state.todayBought} vé, chi {fmtMoney(state.spending.todayK)}.</li>
              <li>Không mua vé bằng tiền nợ/ghi sổ, không mua khi đang say. Thua không tạo nợ.</li>
              <li>Đi làm kiếm tiền vẫn là thu nhập chính; vé số chỉ là trò vui lấy hên.</li>
              <li>Đừng cố gỡ: thua hôm nay thì nghỉ, mai tính tiếp. Cô Tư cũng nhắc vậy đó.</li>
            </ul>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="text-xs font-bold">
                Tự đặt trần vé/ngày (thấp hơn trần hệ thống)
                <input value={selfCapInput} inputMode="numeric" aria-label="Trần vé tự đặt mỗi ngày"
                  onChange={(e) => setSelfCapInput(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  placeholder={state.selfDailyCap ? `${state.selfDailyCap}` : "VD: 5"}
                  className="mt-1 block w-32 rounded-xl border border-sky-200/30 bg-black/40 px-3 py-2.5 text-sm text-amber-50" />
              </label>
              <button type="button" disabled={busy} onClick={() => void applySelfLimit(0)}
                className="px-btn bg-sky-700 px-3 py-2.5 text-sm text-white">Lưu trần tự đặt</button>
              {[1, 7, 30].map((days) => (
                <button key={days} type="button" disabled={busy}
                  aria-label={`Tạm dừng mua vé ${days} ngày`}
                  onClick={() => void applySelfLimit(days)}
                  className="px-btn bg-[#3a2c1e] px-3 py-2.5 text-sm text-amber-50">
                  Tạm dừng {days} ngày
                </button>
              ))}
            </div>
            {state.pausedUntil && new Date(state.pausedUntil).getTime() > Date.now() && (
              <p className="mt-2 text-sm font-bold text-sky-200">
                Bạn đang tự tạm dừng mua vé đến {new Date(state.pausedUntil).toLocaleString("vi-VN")}.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
