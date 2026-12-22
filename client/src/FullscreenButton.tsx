import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize, Minimize, X } from "lucide-react";

/**
 * Toàn màn hình cho khung game.
 * 1) Thử Fullscreen API thật trên gốc game (kèm tiền tố webkit cho Safari cũ).
 * 2) Nếu trình duyệt/iframe nhúng chặn (thiếu quyền allowfullscreen, iPhone
 *    Safari không hỗ trợ phần tử thường…), tự chuyển sang "mở rộng đầy cửa
 *    sổ": khung game phủ kín viewport trình duyệt + thông báo lý do rõ ràng,
 *    không im lặng thất bại. Esc hoặc bấm lại để thoát cả hai chế độ.
 */
const EXPANDED_CLASS = "gqn-expanded";
const CHANGE_EVENT = "gqn-fullscreen-change";

function gameRoot(): HTMLElement {
  return document.querySelector<HTMLElement>("[data-hatch-space-root]")
    ?? document.documentElement;
}

function isExpanded(): boolean {
  return document.documentElement.classList.contains(EXPANDED_CLASS);
}

function notify() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
  window.dispatchEvent(new Event("resize"));
}

type FsElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};
type FsDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenEnabled?: boolean;
};

function nativeFsElement(): Element | null {
  const d = document as FsDocument;
  return document.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

export function FullscreenButton({ compact = false }: { compact?: boolean }) {
  const [isFs, setIsFs] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const sync = () => {
      setIsFs(!!nativeFsElement());
      setExpanded(isExpanded());
    };
    sync();
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    window.addEventListener(CHANGE_EVENT, sync);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isExpanded()) {
        document.documentElement.classList.remove(EXPANDED_CLASS);
        notify();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const active = isFs || expanded;

  const exitExpanded = () => {
    document.documentElement.classList.remove(EXPANDED_CLASS);
    setNotice("");
    notify();
  };

  const enterExpanded = (reason: string) => {
    document.documentElement.classList.add(EXPANDED_CLASS);
    setNotice(
      `${reason} Game đã mở rộng phủ kín cửa sổ trình duyệt thay thế — ` +
      "bấm nút Thu nhỏ hoặc phím Esc để thoát.",
    );
    notify();
  };

  const toggle = async () => {
    setNotice("");
    if (expanded) { exitExpanded(); return; }
    const d = document as FsDocument;
    if (nativeFsElement()) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else await d.webkitExitFullscreen?.();
      } catch { /* trình duyệt tự thoát bằng Esc/cử chỉ */ }
      notify();
      return;
    }
    const root = gameRoot() as FsElement;
    const enabled = document.fullscreenEnabled ?? d.webkitFullscreenEnabled ?? false;
    if (!enabled || (!root.requestFullscreen && !root.webkitRequestFullscreen)) {
      enterExpanded("Trình duyệt/khung nhúng này không cấp quyền toàn màn hình thật.");
      return;
    }
    try {
      if (root.requestFullscreen) {
        // navigationUI: "hide" giúp ẩn thanh điều hướng trên Chrome Android.
        await root.requestFullscreen({ navigationUI: "hide" } as FullscreenOptions);
      } else {
        await root.webkitRequestFullscreen?.();
      }
      // Mobile: xin xoay ngang nếu được, bị từ chối thì giữ nguyên hướng.
      try {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (o: string) => Promise<void>;
        };
        await orientation.lock?.("landscape");
      } catch { /* trình duyệt không cho khóa hướng */ }
      notify();
    } catch {
      enterExpanded("Trình duyệt đã chặn yêu cầu toàn màn hình thật trong khung này.");
    }
  };

  return (
    <span className="relative inline-flex shrink-0">
      <button type="button" onClick={() => void toggle()}
        aria-label={active ? "Thoát toàn màn hình" : "Toàn màn hình"}
        aria-pressed={active}
        title={active ? "Thoát toàn màn hình (Esc)" : "Toàn màn hình"}
        className={compact
          ? `relative flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl text-[9px] font-extrabold shadow-lg backdrop-blur-sm ${
              active ? "bg-amber-500 text-[#2a1a05]" : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"
            }`
          : "px-btn flex h-8 items-center gap-1 whitespace-nowrap bg-[#3a2c1e] px-2 text-[11px] font-extrabold text-amber-50"}>
        {active ? <Minimize size={compact ? 21 : 15} /> : <Maximize size={compact ? 21 : 15} />}
        {compact ? (active ? "Thu nhỏ" : "Toàn màn") : active ? "Thu nhỏ" : "Toàn màn hình"}
      </button>
      {notice && createPortal(
        <div role="status"
          className="fixed inset-x-3 bottom-3 z-[96] mx-auto flex max-w-md items-start gap-2 rounded-2xl bg-amber-100 px-3.5 py-3 text-sm font-bold text-[#2a1a05] shadow-2xl">
          <span className="flex-1">{notice}</span>
          <button type="button" aria-label="Đóng thông báo toàn màn hình"
            onClick={() => setNotice("")}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#2a1a05] text-amber-100">
            <X size={16} />
          </button>
        </div>,
        document.body,
      )}
    </span>
  );
}
