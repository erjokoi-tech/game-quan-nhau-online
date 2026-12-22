import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Eye, EyeOff, Settings2, X } from "lucide-react";

/**
 * HUD gọn + tự động ẩn cho thanh trên/dưới của game.
 * Cài đặt nhớ riêng theo vai chơi + hướng màn hình trên thiết bị này.
 * Không ẩn khi đang gõ chat, đang mở panel/hộp thoại, đang chạm giữ,
 * hoặc khi nơi gọi báo keepVisible (thông báo quan trọng, sảnh, Admin...).
 * Hiện lại: di chuột/chạm mép trên-dưới, vuốt từ mép, phím H, icon mắt/tay nắm mép.
 */

export type HudSize = "small" | "medium" | "large";
export type HudHideWhich = "top" | "bottom" | "both";

export interface HudSettings {
  size: HudSize;
  autoHide: boolean;
  delaySec: 3 | 5 | 10;
  hideWhich: HudHideWhich;
  /** Độ mờ còn lại khi ẩn: 0 = ẩn hẳn, 0.15 / 0.35 = mờ nhẹ. */
  opacity: number;
}

const DEFAULTS: HudSettings = {
  size: "small", autoHide: false, delaySec: 5, hideWhich: "both", opacity: 0,
};

const orientation = () =>
  typeof window !== "undefined" && window.innerHeight > window.innerWidth
    ? "portrait" : "landscape";
const storageKey = (role: string) => `gqn-hud-${role}-${orientation()}`;

function loadSettings(role: string): HudSettings {
  try {
    const raw = localStorage.getItem(storageKey(role));
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<HudSettings>) };
  } catch { /* bỏ qua */ }
  return DEFAULTS;
}

export function useHudChrome(role: string, opts: { keepVisible?: boolean } = {}) {
  const [settings, setSettings] = useState<HudSettings>(() => loadSettings(role));
  const [hidden, setHidden] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const roleRef = useRef(role);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const keepVisibleRef = useRef(!!opts.keepVisible);
  keepVisibleRef.current = !!opts.keepVisible;
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;
  const timerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ y: number; t: number } | null>(null);
  const activePointersRef = useRef(0);

  // Đổi vai hoặc xoay máy: nạp cài đặt đã nhớ cho vai/hướng đó.
  useEffect(() => {
    roleRef.current = role;
    setSettings(loadSettings(role));
    setHidden(false);
  }, [role]);
  useEffect(() => {
    let last = orientation();
    const onResize = () => {
      const next = orientation();
      if (next === last) return;
      last = next;
      setSettings(loadSettings(roleRef.current));
      setHidden(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const update = useCallback((patch: Partial<HudSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem(storageKey(roleRef.current), JSON.stringify(next)); } catch { /* bỏ qua */ }
      return next;
    });
    if (patch.autoHide === false) setHidden(false);
  }, []);

  const canHide = useCallback(() => {
    if (keepVisibleRef.current || panelOpenRef.current) return false;
    if (activePointersRef.current > 0) return false;
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA"
      || active.tagName === "SELECT" || active.isContentEditable)) return false;
    // Panel/hộp thoại đang mở (chat, cài đặt, sảnh, chi tiết tình huống...)
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) return false;
    return true;
  }, []);

  const poke = useCallback(() => {
    setHidden(false);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const st = settingsRef.current;
    if (!st.autoHide) return;
    timerRef.current = window.setTimeout(() => {
      if (settingsRef.current.autoHide && canHide()) setHidden(true);
      else poke();
    }, st.delaySec * 1000);
  }, [canHide]);

  // Lên lịch ẩn + tương tác làm mới đồng hồ.
  useEffect(() => {
    poke();
    const onPointerDown = () => { activePointersRef.current += 1; poke(); };
    const onPointerUp = () => {
      activePointersRef.current = Math.max(0, activePointersRef.current - 1);
      poke();
    };
    const onMouseMove = (e: MouseEvent) => {
      // Di chuột tới mép trên/dưới: hiện lại HUD.
      if (e.clientY <= 18 || e.clientY >= window.innerHeight - 18) poke();
    };
    const onTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      touchStartRef.current = { y: touch.clientY, t: Date.now() };
      if (touch.clientY <= 22 || touch.clientY >= window.innerHeight - 22) poke();
    };
    const onTouchEnd = (e: TouchEvent) => {
      const start = touchStartRef.current;
      const touch = e.changedTouches[0];
      touchStartRef.current = null;
      if (!start || !touch) return;
      const dy = touch.clientY - start.y;
      // Vuốt xuống từ mép trên / vuốt lên từ mép dưới: hiện lại HUD.
      if ((start.y <= 40 && dy > 36) || (start.y >= window.innerHeight - 40 && dy < -36)) poke();
    };
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA"
        || target.isContentEditable);
      if ((e.key === "h" || e.key === "H") && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setHidden((prev) => {
          if (prev) { poke(); return false; }
          return canHide();
        });
        return;
      }
      poke();
    };
    const onFocusIn = () => poke();
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("pointercancel", onPointerUp, { passive: true });
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("focusin", onFocusIn);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("focusin", onFocusIn);
    };
  }, [poke, settings.autoHide, settings.delaySec]);

  // keepVisible bật lên (thông báo quan trọng/panel) thì hiện lại ngay.
  useEffect(() => {
    if (opts.keepVisible) setHidden(false);
  }, [opts.keepVisible]);

  const hiddenTop = hidden && settings.hideWhich !== "bottom";
  const hiddenBottom = hidden && settings.hideWhich !== "top";
  const topHeight = settings.size === "small" ? 40 : settings.size === "medium" ? 48 : 58;
  const bottomHeight = settings.size === "small" ? 42 : settings.size === "medium" ? 50 : 60;
  /** Chiều cao khung cảnh 3D sau khi trừ thanh trên/dưới hiện tại. */
  const sceneHeight = `calc(100dvh - ${(hiddenTop ? 6 : topHeight) + (hiddenBottom ? 6 : bottomHeight) + 20}px)`;

  const topStyle: CSSProperties = {
    height: hiddenTop ? 0 : undefined,
    opacity: hiddenTop ? settings.opacity : 1,
    transform: hiddenTop ? "translateY(-100%)" : "translateY(0)",
    pointerEvents: hiddenTop && settings.opacity === 0 ? "none" : undefined,
    transition: "transform .32s ease, opacity .32s ease, height .32s ease",
    overflow: hiddenTop ? "hidden" : undefined,
  };
  const bottomStyle: CSSProperties = {
    opacity: hiddenBottom ? settings.opacity : 1,
    transform: hiddenBottom ? "translateY(calc(100% - 6px))" : "translateY(0)",
    pointerEvents: hiddenBottom && settings.opacity === 0 ? "none" : undefined,
    transition: "transform .32s ease, opacity .32s ease",
  };

  const segBtn = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-xs font-black ${active
      ? "bg-amber-500 text-[#2a1a05]"
      : "bg-black/50 text-amber-50 ring-1 ring-amber-100/25"}`;

  const settingsButton = (
    <>
      <button type="button" onClick={() => { setPanelOpen(true); poke(); }}
        aria-label="Cài đặt HUD: kích thước thanh trên dưới và tự động ẩn"
        title="HUD gọn & tự động ẩn (phím H)"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-black/45 text-amber-50 ring-1 ring-amber-100/25">
        {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
      {panelOpen && createPortal(
        <div className="fixed inset-0 z-[88] flex items-start justify-end bg-black/45 p-2"
          role="dialog" aria-modal="true" aria-label="Cài đặt HUD gọn và tự động ẩn">
          <div className="anim-pop mt-10 w-[min(360px,100%)] rounded-3xl border border-amber-100/30 bg-[#1d150c] p-4 shadow-2xl">
            <div className="flex items-center gap-2">
              <Settings2 size={18} className="text-amber-400" />
              <h2 className="flex-1 text-sm font-black text-amber-50">HUD gọn & tự động ẩn</h2>
              <button type="button" onClick={() => setPanelOpen(false)}
                aria-label="Đóng cài đặt HUD"
                className="grid h-8 w-8 place-items-center rounded-lg bg-red-700 text-white">
                <X size={15} />
              </button>
            </div>
            <p className="mt-1 text-[11px] font-semibold leading-relaxed text-amber-100/65">
              Nhớ riêng cho vai chơi và hướng màn hình này. Hiện lại bằng cách di chuột/chạm mép
              trên-dưới, vuốt từ mép, bấm phím H hoặc tay nắm mắt ở mép màn hình.
              HUD không ẩn khi đang gõ chat, mở panel hoặc có thông báo quan trọng.
            </p>
            <div className="mt-3 space-y-3 text-xs font-bold text-amber-100/90">
              <div>
                <span className="mb-1 block">Kích thước thanh trên/dưới</span>
                <div className="flex gap-1.5" role="group" aria-label="Kích thước HUD">
                  {([["small", "Nhỏ"], ["medium", "Vừa"], ["large", "Lớn"]] as const).map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={settings.size === id}
                      aria-label={`Kích thước HUD ${label}`}
                      onClick={() => update({ size: id })} className={segBtn(settings.size === id)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-black/35 px-3 py-2.5">
                <input type="checkbox" checked={settings.autoHide}
                  aria-label="Bật tự động ẩn HUD"
                  onChange={(e) => update({ autoHide: e.target.checked })}
                  className="h-4 w-4 accent-amber-500" />
                Tự động ẩn khi không tương tác
              </label>
              <div>
                <span className="mb-1 block">Ẩn sau</span>
                <div className="flex gap-1.5" role="group" aria-label="Thời gian chờ trước khi ẩn HUD">
                  {([3, 5, 10] as const).map((sec) => (
                    <button key={sec} type="button" aria-pressed={settings.delaySec === sec}
                      aria-label={`Ẩn HUD sau ${sec} giây`}
                      onClick={() => update({ delaySec: sec })} className={segBtn(settings.delaySec === sec)}>
                      {sec} giây
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="mb-1 block">Ẩn thanh nào</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn thanh HUD sẽ ẩn">
                  {([["top", "Thanh trên"], ["bottom", "Thanh dưới"], ["both", "Cả hai"]] as const).map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={settings.hideWhich === id}
                      aria-label={`Ẩn ${label.toLowerCase()}`}
                      onClick={() => update({ hideWhich: id })} className={segBtn(settings.hideWhich === id)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="mb-1 block">Độ mờ khi ẩn</span>
                <div className="flex gap-1.5" role="group" aria-label="Độ mờ của HUD khi ẩn">
                  {([[0, "Ẩn hẳn"], [0.15, "Mờ 15%"], [0.35, "Mờ 35%"]] as const).map(([value, label]) => (
                    <button key={label} type="button" aria-pressed={settings.opacity === value}
                      aria-label={`Độ mờ khi ẩn: ${label}`}
                      onClick={() => update({ opacity: value })} className={segBtn(settings.opacity === value)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-1.5 pt-1">
                <button type="button"
                  onClick={() => { panelOpenRef.current = false; setPanelOpen(false); setHidden(true); }}
                  aria-label="Ẩn HUD ngay bây giờ"
                  className="flex-1 rounded-xl bg-amber-500 px-3 py-2.5 text-xs font-black text-[#2a1a05]">
                  <EyeOff size={14} className="mr-1 inline" /> Ẩn ngay (H)
                </button>
                <button type="button"
                  onClick={() => { setPanelOpen(false); poke(); }}
                  aria-label="Hiện HUD và đóng cài đặt"
                  className="flex-1 rounded-xl bg-black/50 px-3 py-2.5 text-xs font-extrabold text-amber-50 ring-1 ring-amber-100/25">
                  <Eye size={14} className="mr-1 inline" /> Hiện HUD
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );

  const edgeHandles = (
    <>
      {hiddenTop && (
        <button type="button" onClick={poke}
          aria-label="Hiện lại thanh trên (HUD đang ẩn)"
          title="Hiện HUD (H)"
          className="fixed left-1/2 top-0 z-[70] flex -translate-x-1/2 items-center gap-1 rounded-b-full bg-amber-500/92 px-3 py-1 text-[10px] font-black text-[#2a1a05] shadow-lg backdrop-blur-sm"
          style={{ paddingTop: "max(4px, env(safe-area-inset-top))" }}>
          <Eye size={13} /> HUD
        </button>
      )}
      {hiddenBottom && (
        <button type="button" onClick={poke}
          aria-label="Hiện lại thanh dưới (HUD đang ẩn)"
          title="Hiện HUD (H)"
          className="fixed bottom-0 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-1 rounded-t-full bg-amber-500/92 px-3 py-1 text-[10px] font-black text-[#2a1a05] shadow-lg backdrop-blur-sm pb-safe">
          <Eye size={13} /> HUD
        </button>
      )}
    </>
  );

  return {
    settings, update, hidden, hiddenTop, hiddenBottom,
    topHeight, bottomHeight, sceneHeight,
    topStyle, bottomStyle, settingsButton, edgeHandles, poke,
    toggleHidden: () => setHidden((prev) => (prev ? false : canHide())),
  };
}
