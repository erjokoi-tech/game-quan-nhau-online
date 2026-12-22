import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, MapPin, Settings2, Siren, Timer, X, Zap } from "lucide-react";
import { sfx } from "./audio";
import {
  SURPRISE_CATALOG_STATS, pickSurpriseEvent, surpriseEventById,
  type SurpriseCategoryId, type SurpriseChoice, type SurpriseEffects, type SurpriseEvent,
} from "./surpriseEvents";
import type { StreetEventVisual } from "./Tavern3D";

export type SurpriseFrequency = "off" | "low" | "normal" | "high";

interface SurpriseSettings {
  frequency: SurpriseFrequency;
  severityCap: number;
  quietHours: boolean;
  maxConcurrent: number;
}

interface JournalEntry {
  eventId: string;
  title: string;
  categoryLabel: string;
  icon: string;
  choiceLabel: string;
  outcome: string;
  effectsSummary: string;
  role: "owner" | "guest";
  at: number;
}

interface ActiveSurprise {
  event: SurpriseEvent;
  startedAt: number;
  expiresAt: number;
  escalated: boolean;
  escalationApplied: boolean;
  resolvedChoice: SurpriseChoice | null;
  resolvedAt: number | null;
  readOnly: boolean;
}

const SETTINGS_KEY = "gqn-surprise-settings";
const JOURNAL_KEY = "gqn-surprise-journal";
const SEEN_KEY = "gqn-surprise-seen";
const SCORES_KEY = "gqn-surprise-scores";

const FREQ_LABEL: Record<SurpriseFrequency, string> = {
  off: "Tắt", low: "Ít", normal: "Vừa", high: "Nhiều",
};
/** Khoảng chờ tới tình huống đầu tiên / giữa hai tình huống (giây). */
const FREQ_TIMING: Record<Exclude<SurpriseFrequency, "off">, { first: [number, number]; gap: [number, number] }> = {
  low: { first: [35, 60], gap: [130, 220] },
  normal: { first: [14, 24], gap: [65, 120] },
  high: { first: [6, 12], gap: [28, 55] },
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}
function saveJson(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* bỏ qua */ }
}

export function formatEffects(fx: SurpriseEffects): string {
  const parts: string[] = [];
  const add = (v: number, label: string) => {
    if (v) parts.push(`${v > 0 ? "+" : ""}${v} ${label}`);
  };
  add(fx.moneyK, "k tiền");
  add(fx.reputation, "uy tín");
  add(fx.loyalty, "loyalty");
  add(fx.civil, "văn minh");
  add(fx.energy, "năng lượng");
  add(fx.xp, "XP");
  add(fx.patienceSec, "giây kiên nhẫn khách");
  add(fx.safety, "an toàn khu phố");
  add(fx.relationship, "thân thiết khu phố");
  return parts.length ? parts.join(" · ") : "Không đổi chỉ số";
}

const MINI_POS: Record<SurpriseEvent["locationId"], [number, number]> = {
  table: [42, 38], sidewalk: [34, 55], intersection: [74, 62], grocery: [38, 84],
  vipdoor: [62, 48], market: [12, 58], street: [58, 66],
};

export interface UseSurpriseEventsOptions {
  role: "owner" | "guest";
  level: number;
  /** false = tạm dừng sinh tình huống mới (vd đang trong phòng VIP). */
  enabled?: boolean;
  /** Bàn 8 ghế: chỉ chủ bàn được chọn cách xử lý. */
  canChoose?: boolean;
  onEffect: (fx: SurpriseEffects, event: SurpriseEvent, choice: SurpriseChoice) => void;
  /** Chia sẻ diễn biến cho bàn 8 ghế (chủ bàn gửi tin nhắn chung). */
  onShare?: (text: string) => void;
}

export function useSurpriseEvents(opts: UseSurpriseEventsOptions) {
  const { role, level } = opts;
  const enabled = opts.enabled ?? true;
  const canChoose = opts.canChoose ?? true;
  const onEffectRef = useRef(opts.onEffect);
  onEffectRef.current = opts.onEffect;
  const onShareRef = useRef(opts.onShare);
  onShareRef.current = opts.onShare;

  const [settings, setSettings] = useState<SurpriseSettings>(() => ({
    frequency: "normal", severityCap: 5, quietHours: true, maxConcurrent: 1,
    ...loadJson<Partial<SurpriseSettings>>(SETTINGS_KEY, {}),
  }));
  const [actives, setActives] = useState<ActiveSurprise[]>([]);
  const [journal, setJournal] = useState<JournalEntry[]>(() => loadJson(JOURNAL_KEY, []));
  const [seenIds, setSeenIds] = useState<string[]>(() => loadJson(SEEN_KEY, []));
  const [scores, setScores] = useState<{ safety: number; relationship: number }>(
    () => loadJson(SCORES_KEY, { safety: 50, relationship: 50 }));
  const [panelOpen, setPanelOpen] = useState(false);
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [, setTick] = useState(0);

  const activesRef = useRef(actives);
  activesRef.current = actives;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const seenRef = useRef(seenIds);
  seenRef.current = seenIds;
  const nextSpawnAtRef = useRef<number | null>(null);
  const spawnedOnceRef = useRef(false);

  const updateSettings = useCallback((patch: Partial<SurpriseSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveJson(SETTINGS_KEY, next);
      return next;
    });
    // Đổi tần suất: lên lịch lại từ đầu cho dễ cảm nhận.
    nextSpawnAtRef.current = null;
    spawnedOnceRef.current = false;
  }, []);

  const spawn = useCallback((category?: SurpriseCategoryId | null, forced?: SurpriseEvent, readOnly = false) => {
    const st = settingsRef.current;
    if (activesRef.current.filter((a) => !a.resolvedChoice).length >= st.maxConcurrent && !forced) return null;
    const event = forced ?? pickSurpriseEvent({
      seenIds: seenRef.current, category: category ?? null,
      severityCap: st.severityCap, level,
    });
    if (activesRef.current.some((a) => a.event.id === event.id && !a.resolvedChoice)) return null;
    const now = Date.now();
    const active: ActiveSurprise = {
      event, startedAt: now, expiresAt: now + event.durationSec * 1000,
      escalated: false, escalationApplied: false,
      resolvedChoice: null, resolvedAt: null, readOnly,
    };
    setActives((prev) => [...prev.filter((a) => !a.resolvedChoice), active].slice(-2));
    setSeenIds((prev) => {
      const next = prev.includes(event.id) ? prev : [...prev, event.id].slice(-1000);
      saveJson(SEEN_KEY, next);
      return next;
    });
    spawnedOnceRef.current = true;
    sfx(event.tone === "positive" ? "bell" : "error");
    if (!readOnly) {
      onShareRef.current?.(
        `⚡ Tình huống bất ngờ ${event.id}: ${event.icon} ${event.title} tại ${event.locationLabel}. Chủ bàn chọn cách xử lý nhé!`);
    }
    return active;
  }, [level]);

  const resolve = useCallback((active: ActiveSurprise, choice: SurpriseChoice, auto = false) => {
    if (active.resolvedChoice) return;
    const now = Date.now();
    setActives((prev) => prev.map((a) =>
      a.event.id === active.event.id && a.startedAt === active.startedAt
        ? { ...a, resolvedChoice: choice, resolvedAt: now }
        : a));
    if (!active.readOnly) {
      onEffectRef.current(choice.effects, active.event, choice);
      setScores((prev) => {
        const next = {
          safety: Math.max(0, Math.min(100, prev.safety + choice.effects.safety)),
          relationship: Math.max(0, Math.min(100, prev.relationship + choice.effects.relationship)),
        };
        saveJson(SCORES_KEY, next);
        return next;
      });
      const entry: JournalEntry = {
        eventId: active.event.id,
        title: active.event.title,
        categoryLabel: active.event.categoryLabel,
        icon: active.event.icon,
        choiceLabel: auto ? `${choice.label} (hết thời gian)` : choice.label,
        outcome: choice.outcome,
        effectsSummary: formatEffects(choice.effects),
        role, at: now,
      };
      setJournal((prev) => {
        const next = [entry, ...prev].slice(0, 80);
        saveJson(JOURNAL_KEY, next);
        return next;
      });
      onShareRef.current?.(
        `✅ Đã xử lý ${active.event.id} (${active.event.title}): ${choice.label}. ${formatEffects(choice.effects)}.`);
    }
    sfx(choice.id === "ignore" || choice.id === "watch" ? "click" : "serve");
    setDetailKey(null);
    // Lên lịch tình huống tiếp theo sau thời gian hồi.
    const st = settingsRef.current;
    if (st.frequency !== "off") {
      const [lo, hi] = FREQ_TIMING[st.frequency].gap;
      nextSpawnAtRef.current = now + (lo + Math.random() * (hi - lo)) * 1000;
    }
  }, [role]);

  // Vòng đời: sinh ngẫu nhiên, leo thang, hết hạn, dọn sự kiện đã xử lý.
  useEffect(() => {
    const iv = window.setInterval(() => {
      setTick((t) => t + 1);
      const now = Date.now();
      const st = settingsRef.current;
      // dọn sự kiện đã xử lý sau 4,5 giây diễn cảnh kết thúc
      setActives((prev) => {
        const kept = prev.filter((a) => !(a.resolvedAt && now - a.resolvedAt > 4500));
        return kept.length === prev.length ? prev : kept;
      });
      for (const active of activesRef.current) {
        if (active.resolvedChoice) continue;
        const ageSec = (now - active.startedAt) / 1000;
        if (ageSec > 35 && !active.escalated && active.event.tone === "tense") {
          setActives((prev) => prev.map((a) =>
            a.startedAt === active.startedAt ? { ...a, escalated: true, escalationApplied: true } : a));
          if (!active.readOnly && !active.escalationApplied) {
            const ignoreChoice = active.event.choices.find((c) => c.id === "ignore");
            if (ignoreChoice) {
              onEffectRef.current(
                { ...ignoreChoice.effects, moneyK: 0, reputation: -1, loyalty: 0, civil: 0, energy: 0, xp: 0, safety: -2, relationship: -1 },
                active.event, { ...ignoreChoice, label: "Để tình huống leo thang" });
            }
          }
          sfx("error");
        }
        if (now > active.expiresAt) {
          const ignoreChoice = active.event.choices.find((c) => c.id === "ignore")
            ?? active.event.choices[active.event.choices.length - 1]!;
          resolve(active, ignoreChoice, true);
        }
      }
      // sinh tình huống ngẫu nhiên quanh quán
      if (!enabled || st.frequency === "off") return;
      const hour = new Date().getHours();
      if (st.quietHours && (hour >= 23 || hour < 6)) return;
      const unresolved = activesRef.current.filter((a) => !a.resolvedChoice).length;
      if (unresolved >= st.maxConcurrent) return;
      if (nextSpawnAtRef.current === null) {
        const [lo, hi] = spawnedOnceRef.current
          ? FREQ_TIMING[st.frequency].gap
          : FREQ_TIMING[st.frequency].first;
        nextSpawnAtRef.current = now + (lo + Math.random() * (hi - lo)) * 1000;
        return;
      }
      if (now >= nextSpawnAtRef.current) {
        nextSpawnAtRef.current = null;
        spawn();
      }
    }, 1000);
    return () => window.clearInterval(iv);
  }, [enabled, resolve, spawn]);

  const triggerNow = useCallback((category?: SurpriseCategoryId | null) => {
    setPanelOpen(false);
    const active = spawn(category ?? null);
    if (active) setDetailKey(`${active.event.id}-${active.startedAt}`);
    return active;
  }, [spawn]);

  const triggerById = useCallback((id: string, readOnly = true) => {
    const event = surpriseEventById(id);
    if (!event) return null;
    return spawn(null, event, readOnly);
  }, [spawn]);

  /** Bàn 8 ghế: chủ bàn đã xử lý (tin nhắn chung) — đóng tình huống ở máy khách. */
  const resolveExternal = useCallback((id: string) => {
    const active = activesRef.current.find((a) => a.event.id === id && !a.resolvedChoice);
    if (!active) return;
    const watch = active.event.choices.find((c) => c.id === "watch") ?? active.event.choices[0]!;
    resolve({ ...active, readOnly: true }, watch);
  }, [resolve]);

  const primary = actives.find((a) => !a.resolvedChoice) ?? actives[0] ?? null;
  const dialogueIdx = primary
    ? Math.floor((Date.now() - primary.startedAt) / 4200) % primary.event.dialogue.length
    : 0;
  const visual: StreetEventVisual | null = primary ? {
    key: `${primary.event.id}-${primary.startedAt}`,
    animation: primary.event.animation,
    locationId: primary.event.locationId,
    icon: primary.event.icon,
    severity: primary.event.severity,
    tone: primary.event.tone,
    speaker: primary.resolvedChoice
      ? primary.event.actors[0] ?? "Mọi người"
      : primary.event.dialogue[dialogueIdx]?.speaker ?? primary.event.actors[0] ?? "",
    dialogueText: primary.resolvedChoice
      ? "Cảm ơn mọi người đã hỗ trợ! Mọi việc ổn rồi."
      : primary.event.dialogue[dialogueIdx]?.text ?? "",
    escalated: primary.escalated && !primary.resolvedChoice,
    resolved: !!primary.resolvedChoice,
  } : null;

  const detail = actives.find((a) => `${a.event.id}-${a.startedAt}` === detailKey && !a.resolvedChoice) ?? null;

  const layer = (
    <>
      {/* Banner tình huống đang diễn ra + marker minimap */}
      {actives.filter((a) => !a.resolvedChoice).map((active, idx) => {
        const remainSec = Math.max(0, Math.ceil((active.expiresAt - Date.now()) / 1000));
        const [mx, my] = MINI_POS[active.event.locationId];
        return (
          <div key={`${active.event.id}-${active.startedAt}`}
            className={`anim-pop absolute left-1/2 z-[45] w-[min(560px,calc(100%-92px))] -translate-x-1/2 rounded-2xl border shadow-2xl backdrop-blur-md ${
              active.escalated
                ? "border-red-400/80 bg-red-950/92"
                : active.event.tone === "positive"
                  ? "border-emerald-300/70 bg-emerald-950/92"
                  : "border-amber-300/70 bg-[#241806]/94"
            }`}
            style={{ top: 52 + idx * 86 }}
            role="alert" aria-label={`Tình huống bất ngờ: ${active.event.title} tại ${active.event.locationLabel}`}>
            <div className="flex items-center gap-2 px-2.5 py-2">
              <span className="relative hidden h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-[#24301f] ring-1 ring-white/25 min-[480px]:block"
                aria-hidden="true" title="Vị trí tình huống quanh quán">
                <span className="absolute inset-x-0 top-[52%] h-[18%] bg-[#3a3f47]" />
                <span className="absolute inset-y-0 left-[68%] w-[14%] bg-[#3a3f47]" />
                <span className="absolute left-[30%] top-[26%] rounded bg-amber-500 px-0.5 text-[6px] font-black text-[#2a1a05]">QUÁN</span>
                <span className="anim-floaty absolute grid h-4 w-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-red-600 text-[9px] ring-2 ring-white/70"
                  style={{ left: `${mx}%`, top: `${my}%` }}>{active.event.icon}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <b className="truncate text-[13px] font-black text-amber-50">
                    {active.event.icon} {active.event.title}
                  </b>
                  {active.escalated && (
                    <span className="flex items-center gap-0.5 rounded-full bg-red-600 px-1.5 py-0.5 text-[9px] font-black text-white">
                      <Siren size={10} /> ĐANG LEO THANG
                    </span>
                  )}
                  <span className="rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-black text-amber-100">
                    {active.event.id} · mức {active.event.severity}/5
                  </span>
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] font-bold text-amber-100/80">
                  <span className="flex items-center gap-0.5"><MapPin size={11} /> {active.event.locationLabel} · cách {active.event.distanceM}m</span>
                  <span className="flex items-center gap-0.5"><Timer size={11} /> còn {remainSec}s</span>
                  <span className="hidden sm:inline">{active.event.categoryLabel}</span>
                </span>
              </span>
              <span className="flex shrink-0 flex-col gap-1 sm:flex-row">
                <button type="button"
                  onClick={() => setDetailKey(`${active.event.id}-${active.startedAt}`)}
                  aria-label={`Xem và xử lý tình huống ${active.event.title}`}
                  className="rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-[#2a1a05] shadow">
                  {canChoose && !active.readOnly ? "Xử lý ngay" : "Xem diễn biến"}
                </button>
                {canChoose && !active.readOnly && (
                  <button type="button"
                    onClick={() => {
                      const ignore = active.event.choices.find((c) => c.id === "ignore");
                      if (ignore) resolve(active, ignore);
                    }}
                    aria-label={`Bỏ qua tình huống ${active.event.title}`}
                    className="rounded-xl bg-black/55 px-2.5 py-2 text-xs font-extrabold text-amber-50 ring-1 ring-amber-100/30">
                    Bỏ qua
                  </button>
                )}
              </span>
            </div>
            <div className="mx-2.5 mb-2 h-1 overflow-hidden rounded-full bg-black/60" aria-hidden="true">
              <div className={`h-full transition-all duration-1000 ${active.escalated ? "bg-red-500" : "bg-amber-400"}`}
                style={{ width: `${Math.max(0, Math.min(100, (remainSec / active.event.durationSec) * 100))}%` }} />
            </div>
          </div>
        );
      })}

      {/* Chi tiết + lựa chọn xử lý */}
      {detail && createPortal(
        <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/55 p-2 sm:items-center"
          role="dialog" aria-modal="true" aria-label={`Tình huống bất ngờ ${detail.event.title}`}>
          <div className="anim-pop max-h-[92dvh] w-[min(620px,100%)] overflow-y-auto rounded-3xl border border-amber-100/30 bg-[#1d150c] p-4 shadow-2xl">
            <div className="flex items-start gap-2">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-500/20 text-2xl ring-1 ring-amber-300/40" aria-hidden="true">
                {detail.event.icon}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-black leading-snug text-amber-50">{detail.event.title}</h2>
                <p className="mt-0.5 text-xs font-bold text-amber-100/70">
                  {detail.event.id} · {detail.event.categoryLabel} · {detail.event.locationLabel} · cách {detail.event.distanceM}m · mức {detail.event.severity}/5
                  {detail.escalated ? " · ĐANG LEO THANG" : ""}
                </p>
              </div>
              <button type="button" onClick={() => setDetailKey(null)}
                aria-label="Đóng chi tiết tình huống, xem tiếp diễn biến"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-red-700 text-white">
                <X size={17} />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-amber-50/95">{detail.event.description}</p>
            <div className="mt-3 space-y-1.5" aria-label="Hội thoại tại hiện trường">
              {detail.event.dialogue.map((line, i) => (
                <p key={i} className={`max-w-[88%] rounded-2xl px-3 py-2 text-[13px] font-semibold leading-snug ${
                  i % 2 === 0
                    ? "bg-amber-50 text-amber-950"
                    : "ml-auto bg-sky-100 text-sky-950"
                }`}>
                  <b className="block text-[10px] font-extrabold uppercase tracking-wide opacity-60">{line.speaker}</b>
                  “{line.text}”
                </p>
              ))}
            </div>
            {detail.event.safetyNote && (
              <p className="mt-3 rounded-xl bg-sky-950/70 px-3 py-2 text-xs font-semibold leading-relaxed text-sky-100 ring-1 ring-sky-300/30">
                🛟 {detail.event.safetyNote}
              </p>
            )}
            <p className="mt-2 text-[11px] font-bold text-amber-100/60">
              Bối cảnh: {detail.event.regions.join(" / ")} · {detail.event.times.join(", ")} · {detail.event.weathers.join(", ")}
              {" "}· còn {Math.max(0, Math.ceil((detail.expiresAt - Date.now()) / 1000))}s trước khi tình huống tự kết thúc
            </p>
            {canChoose && !detail.readOnly ? (
              <div className="mt-3 grid gap-1.5" role="group" aria-label="Cách xử lý tình huống">
                {detail.event.choices.filter((c) => c.roles.includes(role)).map((choice) => (
                  <button key={choice.id} type="button"
                    onClick={() => resolve(detail, choice)}
                    aria-label={`${choice.label}. ${choice.hint}. Ảnh hưởng: ${formatEffects(choice.effects)}`}
                    className={`rounded-2xl px-3.5 py-2.5 text-left shadow transition hover:brightness-110 ${
                      choice.id === "ignore" || choice.id === "watch"
                        ? "bg-black/50 text-amber-50 ring-1 ring-amber-100/25"
                        : "bg-amber-500 text-[#2a1a05]"
                    }`}>
                    <span className="block text-sm font-black">{choice.label}</span>
                    <span className={`block text-xs font-semibold ${choice.id === "ignore" || choice.id === "watch" ? "text-amber-100/70" : "text-[#2a1a05]/75"}`}>
                      {choice.hint} · {formatEffects(choice.effects)}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-xl bg-black/45 px-3 py-2.5 text-center text-sm font-bold text-amber-100">
                Chủ bàn đang chọn cách xử lý — cả bàn cùng xem diễn biến nhé!
              </p>
            )}
          </div>
        </div>,
        document.body,
      )}

      {/* Nhật ký + cài đặt + catalog 1.000 tình huống */}
      {panelOpen && createPortal(
        <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/55 p-2 sm:items-center"
          role="dialog" aria-modal="true" aria-label="Nhật ký và cài đặt tình huống bất ngờ quanh quán">
          <div className="anim-pop max-h-[92dvh] w-[min(680px,100%)] overflow-y-auto rounded-3xl border border-amber-100/30 bg-[#1d150c] p-4 shadow-2xl">
            <div className="flex items-start gap-2">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-500 text-[#2a1a05]" aria-hidden="true">
                <Zap size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-black text-amber-50">
                  Tình huống bất ngờ quanh quán
                </h2>
                <p className="text-xs font-bold text-amber-100/70">
                  Catalog {SURPRISE_CATALOG_STATS.total.toLocaleString("vi-VN")} tình huống
                  ({SURPRISE_CATALOG_STATS.uniqueIds.toLocaleString("vi-VN")} mã riêng) ·
                  đã gặp {seenIds.length.toLocaleString("vi-VN")}/{SURPRISE_CATALOG_STATS.total.toLocaleString("vi-VN")} ·
                  an toàn khu phố {scores.safety}/100 · thân thiết {scores.relationship}/100
                </p>
              </div>
              <button type="button" onClick={() => setPanelOpen(false)}
                aria-label="Đóng nhật ký tình huống"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-red-700 text-white">
                <X size={17} />
              </button>
            </div>

            <section className="mt-4 rounded-2xl bg-black/35 p-3 ring-1 ring-amber-100/15" aria-label="Cài đặt tần suất tình huống">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-amber-200">
                <Settings2 size={16} /> Tần suất & giới hạn
              </h3>
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Tần suất xuất hiện tình huống">
                {(Object.keys(FREQ_LABEL) as SurpriseFrequency[]).map((freq) => (
                  <button key={freq} type="button" aria-pressed={settings.frequency === freq}
                    aria-label={`Tần suất tình huống: ${FREQ_LABEL[freq]}`}
                    onClick={() => updateSettings({ frequency: freq })}
                    className={`rounded-full px-3.5 py-2 text-xs font-black ${
                      settings.frequency === freq
                        ? "bg-amber-500 text-[#2a1a05]"
                        : "bg-black/50 text-amber-50 ring-1 ring-amber-100/25"
                    }`}>
                    {FREQ_LABEL[freq]}
                  </button>
                ))}
              </div>
              <div className="mt-3 grid gap-2 text-xs font-bold text-amber-100/85 sm:grid-cols-3">
                <label className="grid gap-1">
                  Mức độ tối đa
                  <select aria-label="Mức độ tình huống tối đa"
                    value={settings.severityCap}
                    onChange={(e) => updateSettings({ severityCap: Number(e.target.value) })}
                    className="rounded-xl bg-black/55 px-2.5 py-2 text-amber-50 ring-1 ring-amber-100/25">
                    <option value={2}>Nhẹ (mức 1–2)</option>
                    <option value={3}>Vừa (mức 1–3)</option>
                    <option value={4}>Cao (mức 1–4)</option>
                    <option value={5}>Mọi mức (1–5)</option>
                  </select>
                </label>
                <label className="grid gap-1">
                  Cùng lúc tối đa
                  <select aria-label="Số tình huống cùng lúc tối đa"
                    value={settings.maxConcurrent}
                    onChange={(e) => updateSettings({ maxConcurrent: Number(e.target.value) })}
                    className="rounded-xl bg-black/55 px-2.5 py-2 text-amber-50 ring-1 ring-amber-100/25">
                    <option value={1}>1 tình huống</option>
                    <option value={2}>2 tình huống</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 pt-5">
                  <input type="checkbox" checked={settings.quietHours}
                    aria-label="Giờ yên tĩnh 23 giờ đến 6 giờ không sinh tình huống mới"
                    onChange={(e) => updateSettings({ quietHours: e.target.checked })}
                    className="h-4 w-4 accent-amber-500" />
                  Giờ yên tĩnh 23h–6h
                </label>
              </div>
              <p className="mt-2 text-[11px] font-semibold text-amber-100/60">
                Mặc định “Vừa”: tình huống đầu tiên sau khoảng 14–24 giây, sau đó cách nhau 65–120 giây,
                không lặp lại cho tới khi gặp hết catalog. Chọn “Tắt” để chơi phục vụ thuần túy.
              </p>
            </section>

            <section className="mt-3" aria-label="Danh mục tình huống theo nhóm">
              <h3 className="text-sm font-black text-amber-200">
                10 nhóm × 100 tình huống — bấm để ra xem một tình huống ngay
              </h3>
              <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {SURPRISE_CATALOG_STATS.byCategory.map((cat) => (
                  <button key={cat.id} type="button"
                    onClick={() => triggerNow(cat.id)}
                    aria-label={`Kích hoạt tình huống nhóm ${cat.label} (${cat.count} tình huống)`}
                    className="rounded-2xl bg-black/45 px-3 py-2.5 text-left ring-1 ring-amber-100/20 transition hover:bg-amber-500/20">
                    <span className="block text-sm font-black text-amber-50">{cat.icon} {cat.label}</span>
                    <span className="block text-[11px] font-bold text-amber-100/65">{cat.count} tình huống · ra xem ngay</span>
                  </button>
                ))}
                <button type="button"
                  onClick={() => triggerNow(null)}
                  aria-label="Kích hoạt một tình huống ngẫu nhiên bất kỳ trong 1000 tình huống"
                  className="rounded-2xl bg-amber-500 px-3 py-2.5 text-left text-[#2a1a05] shadow">
                  <span className="block text-sm font-black">🎲 Ngẫu nhiên bất kỳ</span>
                  <span className="block text-[11px] font-bold opacity-75">1 trong 1.000 tình huống</span>
                </button>
              </div>
            </section>

            <section className="mt-4" aria-label="Nhật ký tình huống đã xử lý">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-amber-200">
                <BookOpen size={16} /> Nhật ký quanh quán ({journal.length})
              </h3>
              {journal.length === 0 ? (
                <p className="mt-2 rounded-xl bg-black/35 px-3 py-3 text-sm font-semibold text-amber-100/75">
                  Chưa có tình huống nào được xử lý. Tình huống sẽ tự xuất hiện quanh quán,
                  hoặc bấm một nhóm ở trên để ra xem ngay.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {journal.slice(0, 20).map((entry, i) => (
                    <li key={`${entry.eventId}-${entry.at}-${i}`}
                      className="rounded-2xl bg-black/35 px-3 py-2.5 ring-1 ring-amber-100/12">
                      <p className="text-[13px] font-black text-amber-50">
                        {entry.icon} {entry.title}
                        <span className="ml-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-black text-amber-100">
                          {entry.eventId}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs font-semibold leading-relaxed text-amber-100/80">
                        {entry.categoryLabel} · {entry.role === "owner" ? "Chủ quán" : "Khách nhậu"} chọn: {entry.choiceLabel}
                      </p>
                      <p className="text-xs leading-relaxed text-amber-100/70">{entry.outcome}</p>
                      <p className="mt-0.5 text-[11px] font-extrabold text-emerald-300">{entry.effectsSummary}</p>
                    </li>
                  ))}
                </ul>
              )}
              {seenIds.length > 0 && (
                <button type="button"
                  onClick={() => { setSeenIds([]); saveJson(SEEN_KEY, []); }}
                  aria-label="Đặt lại danh sách tình huống đã gặp"
                  className="mt-3 rounded-full bg-black/50 px-3 py-2 text-xs font-extrabold text-amber-100 ring-1 ring-amber-100/25">
                  Đặt lại danh sách đã gặp ({seenIds.length})
                </button>
              )}
            </section>
          </div>
        </div>,
        document.body,
      )}
    </>
  );

  const dockButton = useMemo(() => (
    <button type="button" onClick={() => setPanelOpen(true)}
      aria-label={`Mở nhật ký tình huống bất ngờ quanh quán, catalog 1000 tình huống${primary && !primary.resolvedChoice ? ", đang có tình huống cần xử lý" : ""}`}
      title="Tình huống bất ngờ quanh quán (1.000 tình huống)"
      className={`relative flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl text-[9px] font-extrabold shadow-lg backdrop-blur-sm ${
        primary && !primary.resolvedChoice
          ? "anim-pulse bg-red-600 text-white ring-2 ring-red-200/70"
          : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"
      }`}>
      <Zap size={21} />
      Quanh quán
      {primary && !primary.resolvedChoice && (
        <span className="absolute -right-1 -top-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-[#2a1a05] shadow">!</span>
      )}
    </button>
  ), [primary]);

  return {
    visual,
    layer,
    dockButton,
    activeEvent: primary?.event ?? null,
    settings,
    updateSettings,
    triggerNow,
    triggerById,
    resolveExternal,
    openJournal: () => setPanelOpen(true),
    journalCount: journal.length,
    seenCount: seenIds.length,
  };
}
