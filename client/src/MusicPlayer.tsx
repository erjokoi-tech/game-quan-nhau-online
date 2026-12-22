import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { isAudioRunning, resumeAudio, setMusicOn, setMusicVolume, stopMusic } from "./audio";
import {
  Check, ChevronDown, ChevronUp, GripVertical, ListMusic, ListVideo, Maximize2,
  Minimize2, Music, Pause, Pencil, Play, Plus, Radio, RefreshCw, Repeat, Repeat1,
  EyeOff, Megaphone, MoreHorizontal, Power, Shuffle, SkipBack, SkipForward, Trash2, TriangleAlert, Video, Volume2, VolumeX, X,
} from "lucide-react";

const FIELDS = actionFields<typeof Actions>();

type MusicLibrary = ApiResponse<typeof api, "getMusicLibrary">;
type MusicPlaylist = MusicLibrary["playlists"][number];
type MusicItem = MusicPlaylist["items"][number];
type SocialMusic = ApiResponse<typeof api, "getSocialTableMusic">;
type GlobalMusic = ApiResponse<typeof api, "getGlobalMusic">;
type RepeatMode = "off" | "one" | "all";
/* ---------- Khung phát nhạc: mở rộng / thu nhỏ (mini) / tắt trên máy này ---------- */
type FrameMode = "expanded" | "mini" | "off";

function useFrameMode(key: string, fallback: FrameMode = "expanded"): {
  mode: FrameMode; setMode: (mode: FrameMode) => void;
} {
  const [mode, setModeState] = useState<FrameMode>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === "mini" || saved === "off" || saved === "expanded" ? saved : fallback;
    } catch { return fallback; }
  });
  const setMode = useCallback((next: FrameMode) => {
    setModeState(next);
    try { localStorage.setItem(key, next); } catch { /* bỏ qua */ }
  }, [key]);
  return { mode, setMode };
}

/** Esc thu gọn khung nhạc đang mở (desktop). */
function useEscapeToMini(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, onEscape]);
}

/** Nút khung nhạc dạng icon gọn: thu nhỏ · ẩn · tắt (chỉ máy này). */
function FrameControls({ onMini, onOff, offLabel = "Tắt nhạc", miniLabel = "Ẩn khung nhạc" }: {
  onMini: () => void;
  onOff: () => void;
  offLabel?: string;
  miniLabel?: string;
}) {
  const btn = "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25";
  return (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" onClick={onMini} aria-label="Thu nhỏ khung nhạc" className={btn}>
        <ChevronDown size={16} />
      </button>
      <button type="button" onClick={onMini} aria-label={miniLabel} className={btn}>
        <EyeOff size={15} />
      </button>
      <button type="button" onClick={onOff} aria-label={`${offLabel} trên máy này`}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-600 text-white shadow-lg ring-2 ring-red-200/70">
        <Power size={15} />
      </button>
    </span>
  );
}

/**
 * Viên nhạc duy nhất neo ở HUD trên: icon · tên bài · phát/dừng · loa · mở rộng.
 * Không kéo thả, không tooltip thường trực. children = trình phát mini khi đang phát YouTube.
 */
function MusicPill({ label, playing, muted, onOpen, onToggleMute, onTogglePlay, onClose, children }: {
  label: string;
  playing: boolean;
  muted: boolean;
  onOpen: () => void;
  onToggleMute?: () => void;
  onTogglePlay?: () => void;
  /** X: tắt nhạc + đóng khung trên máy này. */
  onClose?: () => void;
  storageKey?: string;
  children?: ReactNode;
}) {
  const btn = "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25";
  return (
    <div
      className="fixed right-2 top-[112px] z-[65] w-[min(300px,calc(100vw-16px))] overflow-hidden rounded-full border border-amber-100/30 bg-[#171208]/97 shadow-2xl backdrop-blur-md sm:top-[76px]"
      style={children ? { borderRadius: 20 } : undefined}
      role="region" aria-label={`Nhạc: ${label}`}
    >
      <div className="flex h-11 items-center gap-1.5 pl-1.5 pr-1">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-white ${playing ? "bg-red-600" : "bg-zinc-700"}`} aria-hidden="true">
          <Music size={15} />
        </span>
        <button type="button" onClick={onOpen} aria-label={`Mở khung nhạc: ${label}`} aria-expanded={false}
          className="min-w-0 flex-1 truncate text-left text-xs font-extrabold text-amber-50">
          {label}
        </button>
        {onTogglePlay && (
          <button type="button" onClick={onTogglePlay}
            aria-label={playing ? "Tạm dừng nhạc" : "Phát nhạc"} className={btn}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
        )}
        {onToggleMute && (
          <button type="button" onClick={onToggleMute}
            aria-label={muted ? "Bật tiếng nhạc trên máy này" : "Tắt tiếng nhạc trên máy này"}
            aria-pressed={muted} className={btn}>
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
        )}
        <button type="button" onClick={onOpen} aria-label="Mở rộng khung nhạc (thu gọn/mở rộng, nhạc vẫn phát)" aria-expanded={false}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-500 text-[#2a1a05]">
          <ChevronDown size={17} />
        </button>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Tắt nhạc và đóng khung trên máy này"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-600 text-white shadow-lg ring-2 ring-red-200/70">
            <X size={15} />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

interface YouTubeVideoData {
  video_id?: string;
  title?: string;
  author?: string;
}
interface YouTubePlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  loadVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  loadPlaylist: (options: { list: string; listType: "playlist"; index?: number; startSeconds?: number }) => void;
  cuePlaylist: (options: { list: string; listType: "playlist"; index?: number; startSeconds?: number }) => void;
  nextVideo: () => void;
  previousVideo: () => void;
  playVideoAt: (index: number) => void;
  setShuffle: (shuffle: boolean) => void;
  setLoop: (loop: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoData: () => YouTubeVideoData;
  getPlaylistIndex: () => number;
  destroy: () => void;
  getIframe?: () => HTMLIFrameElement;
}
interface YouTubePlayerEvent { target: YouTubePlayer; data?: number; }
interface YouTubeNamespace {
  Player: new (element: HTMLElement, options: Record<string, unknown>) => YouTubePlayer;
}
declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let youtubeApiPromise: Promise<YouTubeNamespace> | null = null;
function loadYouTubeApi(): Promise<YouTubeNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;
  youtubeApiPromise = new Promise<YouTubeNamespace>((resolve, reject) => {
    let settled = false;
    const finish = (yt: YouTubeNamespace) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      window.clearInterval(poll);
      resolve(yt);
    };
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      window.clearInterval(poll);
      youtubeApiPromise = null;
      const stale = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
      stale?.remove();
      reject(new Error(message));
    };
    const previous = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => {
      fail("Không tải được trình phát YouTube. Kiểm tra kết nối rồi thử lại.");
    }, 15000);
    const poll = window.setInterval(() => {
      if (window.YT?.Player) finish(window.YT);
    }, 250);
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT?.Player) finish(window.YT);
      else fail("Trình phát YouTube chưa sẵn sàng.");
    };
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => fail("Không tải được trình phát YouTube. Kiểm tra kết nối rồi thử lại.");
      document.head.appendChild(script);
    }
  });
  return youtubeApiPromise;
}

function safePlay(player: YouTubePlayer | null | undefined) {
  try {
    if (typeof player?.playVideo === "function") player.playVideo();
  } catch { /* player chưa sẵn sàng */ }
}

function safePause(player: YouTubePlayer | null | undefined) {
  try {
    if (typeof player?.pauseVideo === "function") player.pauseVideo();
  } catch { /* player chưa sẵn sàng */ }
}

export interface PlayerProgress {
  currentTime: number;
  duration: number;
  state: number;
  videoId: string | null;
  title: string | null;
  channelName: string | null;
  playlistIndex: number | null;
}

function readPlayerProgress(player: YouTubePlayer): PlayerProgress {
  let data: YouTubeVideoData = {};
  try { data = player.getVideoData() ?? {}; } catch { data = {}; }
  let playlistIndex: number | null = null;
  try {
    const index = player.getPlaylistIndex();
    playlistIndex = Number.isFinite(index) && index >= 0 ? index : null;
  } catch { playlistIndex = null; }
  const rawDuration = Number(player.getDuration() || 0);
  const duration = Number.isFinite(rawDuration) && rawDuration > 0 && rawDuration <= 86400
    ? rawDuration
    : 0;
  return {
    currentTime: Math.max(0, player.getCurrentTime() || 0),
    duration,
    state: player.getPlayerState(),
    videoId: data.video_id || null,
    title: data.title || null,
    channelName: data.author || null,
    playlistIndex,
  };
}

function loadItemIntoPlayer(
  player: YouTubePlayer, item: MusicItem, autoplay: boolean,
  startSeconds: number, playlistIndex: number | null,
) {
  if (item.kind === "playlist") {
    const options = {
      list: item.youtubeId,
      listType: "playlist" as const,
      index: Math.max(0, playlistIndex ?? 0),
      startSeconds: Math.max(0, startSeconds),
    };
    if (autoplay) player.loadPlaylist(options);
    else player.cuePlaylist(options);
  } else {
    const options = { videoId: item.youtubeId, startSeconds: Math.max(0, startSeconds) };
    if (autoplay) player.loadVideoById(options);
    else player.cueVideoById(options);
  }
}

function YouTubePlayerView({
  item, loadKey, autoplay, startSeconds, playlistIndex, volume, muted, expanded, compact = false,
  playerRef, onReady, onStateChange, onError, onProgress, onAutoplayBlocked, onFallback, onClose,
}: {
  item: MusicItem;
  loadKey: string;
  autoplay: boolean;
  startSeconds: number;
  playlistIndex: number | null;
  volume: number;
  muted: boolean;
  expanded: boolean;
  compact?: boolean;
  playerRef: React.MutableRefObject<YouTubePlayer | null>;
  onReady?: (player: YouTubePlayer) => void;
  onStateChange?: (state: number, player: YouTubePlayer) => void;
  onError?: (code: number, player: YouTubePlayer) => void;
  onProgress?: (progress: PlayerProgress) => void;
  onAutoplayBlocked?: () => void;
  /** Nút dự phòng khi YouTube tải quá lâu/lỗi (vd nghe lo-fi). */
  onFallback?: () => void;
  /** X trong trạng thái lỗi: tắt nhạc/đóng khung trên máy này. */
  onClose?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const readyRef = useRef(false);
  const loadedKeyRef = useRef("");
  const latestRef = useRef({ item, loadKey, autoplay, startSeconds, playlistIndex, volume, muted });
  latestRef.current = { item, loadKey, autoplay, startSeconds, playlistIndex, volume, muted };
  const callbacksRef = useRef({ onReady, onStateChange, onError, onProgress, onAutoplayBlocked });
  callbacksRef.current = { onReady, onStateChange, onError, onProgress, onAutoplayBlocked };
  const [loadError, setLoadError] = useState("");
  const [playerLoaded, setPlayerLoaded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (playerLoaded || loadError) { setTimedOut(false); return; }
    setTimedOut(false);
    const timer = window.setTimeout(() => setTimedOut(true), 12000);
    return () => window.clearTimeout(timer);
  }, [loadError, loadKey, playerLoaded, reloadNonce]);

  useEffect(() => {
    let cancelled = false;
    let instance: YouTubePlayer | null = null;
    let progressTimer: number | null = null;
    let autoplayCheckTimer: number | null = null;
    const container = containerRef.current;
    if (!container) return;
    const initial = latestRef.current;
    container.innerHTML = "";
    const host = document.createElement("div");
    host.className = "h-full w-full";
    container.appendChild(host);
    setLoadError("");
    setPlayerLoaded(false);
    readyRef.current = false;
    loadedKeyRef.current = "";

    const applyIframeAttrs = (target: YouTubePlayer | null) => {
      try {
        const iframe = target?.getIframe?.() ?? container.querySelector("iframe");
        if (!iframe) return;
        iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
        iframe.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen");
        iframe.setAttribute("title", `Trình phát YouTube: ${latestRef.current.item.title}`);
      } catch { /* iframe chưa sẵn sàng để gắn quyền */ }
    };

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        const playerVars: Record<string, string | number> = {
          playsinline: 1,
          rel: 0,
          controls: 1,
          enablejsapi: 1,
          // Bắt buộc khi nhúng trong iframe: kèm origin + widget_referrer để tránh lỗi 153
          ...(window.location.origin.startsWith("http")
            ? { origin: window.location.origin, widget_referrer: window.location.href }
            : {}),
          autoplay: initial.autoplay ? 1 : 0,
          start: Math.max(0, Math.floor(initial.startSeconds)),
        };
        if (initial.item.kind === "playlist") {
          playerVars.listType = "playlist";
          playerVars.list = initial.item.youtubeId;
          playerVars.index = Math.max(0, initial.playlistIndex ?? 0);
        }
        instance = new YT.Player(host, {
          width: "100%",
          height: "100%",
          host: "https://www.youtube.com",
          videoId: initial.item.kind === "video" ? initial.item.youtubeId : undefined,
          playerVars,
          events: {
            onReady: (event: YouTubePlayerEvent) => {
              if (cancelled) return;
              const latest = latestRef.current;
              playerRef.current = event.target;
              readyRef.current = true;
              setPlayerLoaded(true);
              applyIframeAttrs(event.target);
              event.target.setVolume(latest.volume);
              if (latest.muted) event.target.mute(); else event.target.unMute();
              if (latest.loadKey !== initial.loadKey) {
                loadedKeyRef.current = latest.loadKey;
                loadItemIntoPlayer(
                  event.target, latest.item, latest.autoplay,
                  latest.startSeconds, latest.playlistIndex,
                );
              } else {
                loadedKeyRef.current = initial.loadKey;
                if (latest.item.kind === "playlist") {
                  loadItemIntoPlayer(
                    event.target, latest.item, latest.autoplay,
                    latest.startSeconds, latest.playlistIndex,
                  );
                } else if (latest.startSeconds > 1) {
                  event.target.seekTo(latest.startSeconds, true);
                  if (latest.autoplay) safePlay(event.target);
                } else if (latest.autoplay) {
                  safePlay(event.target);
                }
              }
              if (latest.autoplay) {
                autoplayCheckTimer = window.setTimeout(() => {
                  if (cancelled || !playerRef.current) return;
                  try {
                    const st = playerRef.current.getPlayerState();
                    if (st === -1 || st === 5) callbacksRef.current.onAutoplayBlocked?.();
                  } catch { /* bỏ qua */ }
                }, 1500);
              }
              callbacksRef.current.onReady?.(event.target);
              callbacksRef.current.onProgress?.(readPlayerProgress(event.target));
              progressTimer = window.setInterval(() => {
                if (!cancelled && playerRef.current) {
                  try {
                    callbacksRef.current.onProgress?.(readPlayerProgress(playerRef.current));
                  } catch { /* player đang chuyển bài */ }
                }
              }, 1000);
            },
            onStateChange: (event: YouTubePlayerEvent) => {
              if (!cancelled) callbacksRef.current.onStateChange?.(event.data ?? -1, event.target);
            },
            onError: (event: YouTubePlayerEvent) => {
              if (!cancelled) callbacksRef.current.onError?.(event.data ?? 0, event.target);
            },
            onAutoplayBlocked: () => {
              if (!cancelled) callbacksRef.current.onAutoplayBlocked?.();
            },
          },
        });
        applyIframeAttrs(instance);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Không tải được trình phát YouTube.");
        }
      });

    return () => {
      cancelled = true;
      if (progressTimer !== null) window.clearInterval(progressTimer);
      if (autoplayCheckTimer !== null) window.clearTimeout(autoplayCheckTimer);
      try { (playerRef.current ?? instance)?.destroy(); } catch { /* player đã bị gỡ */ }
      playerRef.current = null;
      readyRef.current = false;
      container.innerHTML = "";
    };
    // Player được tạo một lần cho mỗi lần gắn; đổi bài dùng loadKey bên dưới.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadNonce]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current || loadedKeyRef.current === loadKey) return;
    loadedKeyRef.current = loadKey;
    loadItemIntoPlayer(player, item, autoplay, startSeconds, playlistIndex);
  }, [autoplay, item, loadKey, playerRef, playlistIndex, startSeconds]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    player.setVolume(volume);
    if (muted) player.mute(); else player.unMute();
  }, [muted, playerRef, volume]);

  return (
    <div className={`relative w-full overflow-hidden bg-black ${compact ? "h-[104px]" : expanded ? "aspect-video max-h-[190px]" : "h-[150px]"}`}>
      <div
        ref={containerRef}
        className="absolute inset-0 [&>iframe]:absolute [&>iframe]:inset-0 [&>iframe]:h-full [&>iframe]:w-full"
        aria-label={`Trình phát YouTube: ${item.title}`}
      />
      {!playerLoaded && !loadError && !timedOut && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/70" role="status">
          <p className="flex items-center gap-2 text-xs font-bold text-amber-100">
            <RefreshCw size={14} className="animate-spin" /> Đang tải YouTube…
          </p>
        </div>
      )}
      {(loadError || timedOut) && !playerLoaded && (
        <div className="absolute inset-0 grid place-items-center bg-black/90 p-3 text-center">
          <div>
            <p role="alert" className="flex items-center justify-center gap-1.5 text-xs font-bold text-amber-50">
              <TriangleAlert size={15} className="text-amber-400" />
              {loadError || "YouTube tải quá lâu (mạng chặn?)."}
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              <button type="button" onClick={() => setReloadNonce((n) => n + 1)}
                className="rounded-full bg-amber-500 px-3 py-2 text-xs font-black text-[#2a1a05]">
                Thử lại
              </button>
              {onFallback && (
                <button type="button" onClick={onFallback}
                  className="rounded-full bg-black/60 px-3 py-2 text-xs font-black text-amber-50 ring-1 ring-amber-100/30">
                  Nghe lo-fi
                </button>
              )}
              {onClose && (
                <button type="button" onClick={onClose} aria-label="Tắt nhạc và đóng khung trên máy này"
                  className="grid h-10 w-10 place-items-center rounded-full bg-red-600 text-white shadow-lg ring-2 ring-red-200/70">
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const fmtDuration = (seconds: number | null | undefined) => {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return "";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
};

function ItemThumbnail({ item, className = "h-14 w-24" }: { item: MusicItem; className?: string }) {
  if (item.thumbnailUrl) {
    return <img src={item.thumbnailUrl} alt={`Ảnh bìa ${item.title}`} className={`${className} shrink-0 rounded-lg object-cover`} />;
  }
  return (
    <span className={`${className} grid shrink-0 place-items-center rounded-lg bg-black/50 text-amber-300 ring-1 ring-amber-100/20`} aria-hidden="true">
      {item.kind === "playlist" ? <ListVideo size={24} /> : <Video size={24} />}
    </span>
  );
}

function MusicQueueList({
  items, activeItemId, canEdit, canPlay, onPlay, onMove, onRemove, onReorder,
}: {
  items: MusicItem[];
  activeItemId: number | null;
  canEdit: boolean;
  canPlay: boolean;
  onPlay?: (item: MusicItem) => void;
  onMove?: (item: MusicItem, direction: "up" | "down") => void;
  onRemove?: (item: MusicItem) => void;
  onReorder?: (orderedItemIds: number[]) => void;
}) {
  const [dragItemId, setDragItemId] = useState<number | null>(null);
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-amber-200/30 bg-black/30 p-4 text-sm text-amber-100/85">
        <ListMusic className="mb-2 text-amber-400" size={24} />
        <p className="font-bold text-amber-50">Hàng đợi đang trống.</p>
        <p className="mt-1">Dán link video hoặc playlist YouTube ở ô phía trên để chủ quán bắt đầu chọn nhạc.</p>
      </div>
    );
  }
  return (
    <ol className="max-h-[420px] space-y-2 overflow-y-auto pr-1" aria-label="Hàng đợi nhạc YouTube">
      {items.map((item, index) => {
        const active = item.id === activeItemId;
        return (
          <li
            key={item.id}
            draggable={canEdit && !!onReorder}
            onDragStart={() => setDragItemId(item.id)}
            onDragEnd={() => setDragItemId(null)}
            onDragOver={(event) => { if (canEdit && dragItemId !== null) event.preventDefault(); }}
            onDrop={(event) => {
              event.preventDefault();
              if (!canEdit || !onReorder || dragItemId === null || dragItemId === item.id) return;
              const ids = items.map((candidate) => candidate.id);
              const from = ids.indexOf(dragItemId);
              const to = ids.indexOf(item.id);
              if (from < 0 || to < 0) return;
              const [moved] = ids.splice(from, 1);
              if (moved !== undefined) ids.splice(to, 0, moved);
              onReorder(ids);
              setDragItemId(null);
            }}
            className={`flex items-center gap-2 rounded-2xl border p-2 ${
              active ? "border-amber-300/70 bg-amber-500/20" : "border-amber-100/15 bg-black/30"
            } ${item.playbackStatus === "error" ? "opacity-75" : ""}`}
          >
            {canEdit && onReorder && (
              <span className="hidden shrink-0 cursor-grab text-amber-100/45 sm:block" aria-hidden="true">
                <GripVertical size={18} />
              </span>
            )}
            <span className="w-6 shrink-0 text-center text-xs font-black text-amber-300">{index + 1}</span>
            <ItemThumbnail item={item} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                  item.kind === "playlist" ? "bg-sky-700 text-white" : "bg-red-700 text-white"
                }`}>
                  {item.kind === "playlist" ? "PLAYLIST" : "VIDEO"}
                </span>
                {active && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-amber-950">ĐANG CHỌN</span>}
                {item.durationSeconds ? (
                  <span className="text-[11px] font-bold text-amber-100/65">{fmtDuration(item.durationSeconds)}</span>
                ) : null}
              </div>
              <div className="mt-0.5 line-clamp-2 text-sm font-extrabold leading-snug text-amber-50">{item.title}</div>
              <div className="truncate text-xs text-amber-100/65">
                {item.channelName || "YouTube"}{item.kind === "playlist" ? " · phát cả playlist theo thứ tự của YouTube" : ""}
              </div>
              {item.playbackStatus === "error" && (
                <div role="status" className="mt-1 flex items-start gap-1 text-xs font-semibold text-red-200">
                  <TriangleAlert size={14} className="mt-0.5 shrink-0" />
                  <span>{item.errorMessage ?? "Bài này không phát được trong trình phát nhúng."}</span>
                </div>
              )}
            </div>
            <div className="flex shrink-0 flex-col gap-1">
              {canPlay && onPlay && (
                <button type="button" aria-label={`Phát ngay ${item.title}`} title="Phát ngay"
                  onClick={() => onPlay(item)}
                  className="grid h-10 w-10 place-items-center rounded-xl bg-amber-500 text-[#2a1a05]">
                  <Play size={18} />
                </button>
              )}
              {canEdit && onMove && (
                <div className="flex gap-1">
                  <button type="button" aria-label={`Đưa ${item.title} lên`} disabled={index === 0}
                    onClick={() => onMove(item, "up")}
                    className="grid h-9 w-9 place-items-center rounded-lg bg-black/50 text-amber-50 ring-1 ring-amber-100/20 disabled:opacity-35">
                    <ChevronUp size={16} />
                  </button>
                  <button type="button" aria-label={`Đưa ${item.title} xuống`} disabled={index === items.length - 1}
                    onClick={() => onMove(item, "down")}
                    className="grid h-9 w-9 place-items-center rounded-lg bg-black/50 text-amber-50 ring-1 ring-amber-100/20 disabled:opacity-35">
                    <ChevronDown size={16} />
                  </button>
                </div>
              )}
              {canEdit && onRemove && (
                <button type="button" aria-label={`Xóa ${item.title} khỏi hàng đợi`}
                  onClick={() => onRemove(item)}
                  className="grid h-9 w-full place-items-center rounded-lg bg-red-950/80 text-red-200 ring-1 ring-red-300/30">
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

type PlaylistResult = {
  ok: boolean; error: string | null; notice: string | null; playlists: MusicPlaylist[];
};
interface PlaylistAdapter {
  create: (name: string) => Promise<PlaylistResult>;
  rename: (playlistId: number, name: string) => Promise<PlaylistResult>;
  add: (playlistId: number, input: string) => Promise<PlaylistResult>;
  move: (itemId: number, direction: "up" | "down") => Promise<PlaylistResult>;
  remove: (itemId: number) => Promise<PlaylistResult>;
  reorder: (playlistId: number, orderedItemIds: number[]) => Promise<PlaylistResult>;
  clear: (playlistId: number) => Promise<PlaylistResult>;
  delete: (playlistId: number) => Promise<PlaylistResult>;
  apply: (next: PlaylistResult) => void;
}

function PlaylistManager({
  token, library, selectedPlaylistId, onSelectPlaylist, activeItemId, onPlayItem,
  heading = "Playlist nhạc của chủ quán", adapter,
}: {
  token: string;
  library: Pick<MusicLibrary, "playlists" | "limits">;
  selectedPlaylistId: number | null;
  onSelectPlaylist: (playlistId: number | null) => void;
  activeItemId: number | null;
  onPlayItem?: (playlist: MusicPlaylist, item: MusicItem) => void;
  heading?: string;
  /** Mặc định: playlist cá nhân của chủ quán/chủ bàn. Admin truyền adapter playlist toàn game. */
  adapter?: PlaylistAdapter;
}) {
  const queryClient = useQueryClient();
  const fieldId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [renameName, setRenameName] = useState("");
  const [input, setInput] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmAction, setConfirmAction] = useState<"clear" | "delete" | null>(null);
  const selected = library.playlists.find((playlist) => playlist.id === selectedPlaylistId)
    ?? library.playlists[0] ?? null;

  useEffect(() => {
    setRenameName(selected?.name ?? "");
    setConfirmAction(null);
  }, [selected?.id, selected?.name]);

  const ops: PlaylistAdapter = adapter ?? {
    create: (name) => api.createMusicPlaylist({ token, playlistName: name }),
    rename: (playlistId, name) => api.renameMusicPlaylist({ token, playlistId, playlistName: name }),
    add: (playlistId, input) => api.addMusicItems({ token, playlistId, input }),
    move: (itemId, direction) => api.moveMusicItem({ token, itemId, direction }),
    remove: (itemId) => api.removeMusicItem({ token, itemId }),
    reorder: (playlistId, orderedItemIds) => api.reorderMusicItems({ token, playlistId, orderedItemIds }),
    clear: (playlistId) => api.clearMusicPlaylist({ token, playlistId }),
    delete: (playlistId) => api.deleteMusicPlaylist({ token, playlistId }),
    apply: (next) => queryClient.setQueryData(["music-library", token], next),
  };

  const applyLibrary = useCallback((next: PlaylistResult) => {
    ops.apply(next);
    if (next.ok) {
      setError("");
      if (next.notice) setNotice(next.notice);
    } else {
      setError(next.error ?? "Thao tác nhạc chưa thực hiện được.");
    }
    return next;
    // ops ổn định theo token/adapter của lần render này
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, token, adapter]);

  const run = async (label: string, action: () => Promise<PlaylistResult>) => {
    if (busy) return null;
    setBusy(label);
    setError("");
    try {
      return applyLibrary(await action());
    } catch {
      setError("Không kết nối được tới máy chủ nhạc. Thử lại nhé.");
      return null;
    } finally {
      setBusy("");
    }
  };

  const createPlaylist = async () => {
    if (!newPlaylistName.trim()) {
      setError("Đặt tên playlist trước nhé, ví dụ “Nhạc lai rai tối thứ Bảy”.");
      return;
    }
    const beforeIds = new Set(library.playlists.map((playlist) => playlist.id));
    const next = await run("create", () => ops.create(newPlaylistName.trim()));
    if (next?.ok) {
      const created = next.playlists.find((playlist) => !beforeIds.has(playlist.id))
        ?? next.playlists[next.playlists.length - 1];
      if (created) onSelectPlaylist(created.id);
      setNewPlaylistName("");
    }
  };

  const addItems = async () => {
    if (!selected) {
      setError("Tạo một playlist trước, rồi dán link YouTube vào playlist đó.");
      return;
    }
    if (!input.trim()) {
      setError("Dán ít nhất một link hoặc ID YouTube trước nhé.");
      return;
    }
    const beforeItemIds = new Set(selected.items.map((item) => item.id));
    const next = await run("add", () => ops.add(selected.id, input.trim()));
    if (next?.ok) {
      setInput("");
      const updatedPlaylist = next.playlists.find((playlist) => playlist.id === selected.id);
      const addedItem = updatedPlaylist?.items.find((item) => !beforeItemIds.has(item.id))
        ?? updatedPlaylist?.items[updatedPlaylist.items.length - 1];
      if (updatedPlaylist && addedItem && onPlayItem) {
        onPlayItem(updatedPlaylist, addedItem);
      }
    }
  };

  return (
    <section aria-label={heading} className="space-y-3">
      <div>
        <h3 className="flex items-center gap-2 text-base font-black text-amber-50">
          <ListMusic size={20} className="text-amber-400" /> {heading}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-amber-100/70">
          Lưu tối đa {library.limits.maxPlaylists} playlist, mỗi playlist {library.limits.maxItemsPerPlaylist} mục.
          Phát bằng trình phát YouTube chính thức; bài riêng tư, bị chặn vùng hoặc không cho nhúng sẽ được đánh dấu và bỏ qua.
        </p>
      </div>

      {notice && <p role="status" className="rounded-xl bg-emerald-950/70 px-3 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-300/30">{notice}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-950/70 px-3 py-2 text-sm font-semibold text-red-100 ring-1 ring-red-300/35">{error}</p>}

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <label htmlFor={`music-new-playlist-${fieldId}`} className="text-sm font-bold">Tạo playlist mới</label>
          <input
            id={`music-new-playlist-${fieldId}`}
            aria-label="Tên playlist mới"
            {...FIELDS.createMusicPlaylist.playlistName}
            value={newPlaylistName}
            onChange={(event) => setNewPlaylistName(event.target.value)}
            placeholder="Ví dụ: Nhạc lai rai tối thứ Bảy"
            className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50 placeholder:text-amber-100/40"
          />
        </div>
        <button type="button" disabled={!!busy} onClick={() => void createPlaylist()}
          className="px-btn mt-auto flex items-center justify-center gap-2 bg-emerald-600 px-4 py-2.5 text-white">
          <Plus size={17} /> {busy === "create" ? "Đang tạo…" : "Tạo playlist"}
        </button>
      </div>

      {library.playlists.length > 0 ? (
        <div>
          <label htmlFor={`music-playlist-select-${fieldId}`} className="text-sm font-bold">Playlist đang sửa / chọn phát</label>
          <select
            id={`music-playlist-select-${fieldId}`}
            aria-label="Playlist đang sửa hoặc chọn phát"
            value={selected?.id ?? ""}
            onChange={(event) => onSelectPlaylist(Number(event.target.value) || null)}
            className="mt-1 w-full rounded-xl border border-amber-100/25 bg-[#2b2016] px-3 py-2.5 font-bold text-amber-50"
          >
            {library.playlists.map((playlist) => (
              <option key={playlist.id} value={playlist.id}>
                {playlist.name} · {playlist.items.length} mục
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-amber-200/30 bg-black/30 p-4 text-sm text-amber-100/85">
          Chưa có playlist nào. Tạo playlist đầu tiên, dán link YouTube rồi chọn phát cho quán hoặc bàn 8 ghế.
        </div>
      )}

      {selected && (
        <>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              <label htmlFor={`music-rename-playlist-${fieldId}`} className="text-sm font-bold">Tên playlist</label>
              <input
                id={`music-rename-playlist-${fieldId}`}
                aria-label="Tên playlist"
                {...FIELDS.renameMusicPlaylist.playlistName}
                value={renameName}
                onChange={(event) => setRenameName(event.target.value)}
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
              />
            </div>
            <button type="button" disabled={!!busy || !renameName.trim() || renameName.trim() === selected.name}
              onClick={() => void run("rename", () => ops.rename(selected.id, renameName.trim()))}
              className="px-btn mt-auto flex items-center justify-center gap-2 bg-[#3a2c1e] px-4 py-2.5 text-amber-50">
              <Pencil size={16} /> Đổi tên
            </button>
          </div>

          <div>
            <label htmlFor={`music-youtube-input-${fieldId}`} className="text-sm font-bold">
              Dán link / ID YouTube vào “{selected.name}”
            </label>
            <textarea
              id={`music-youtube-input-${fieldId}`}
              aria-label="Dán link hoặc ID YouTube"
              {...FIELDS.addMusicItems.input}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              rows={4}
              placeholder={"Mỗi dòng một link, tối đa 30 link/lần:\nyoutube.com/watch?v=…\nyoutu.be/…\nyoutube.com/playlist?list=…\nmusic.youtube.com/watch?v=…\nyoutube.com/shorts/…"}
              className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-sm text-amber-50 placeholder:text-amber-100/40"
            />
            <p className="mt-1 text-xs leading-relaxed text-amber-100/65">
              Link playlist sẽ thành một mục phát cả playlist. Link watch có kèm list sẽ thêm video đó.
              Chỉ nhận YouTube/YouTube Music; link ngoài hoặc sai định dạng sẽ báo rõ từng mục.
            </p>
            <button type="button" disabled={!!busy} onClick={() => void addItems()}
              className="px-btn mt-2 flex w-full items-center justify-center gap-2 bg-red-600 px-4 py-3 text-white">
              <Plus size={18} /> {busy === "add" ? "Đang kiểm tra link và lấy tên bài…" : "Thêm vào hàng đợi"}
            </button>
          </div>

          <MusicQueueList
            items={selected.items}
            activeItemId={activeItemId}
            canEdit
            canPlay={!!onPlayItem}
            onPlay={(item) => onPlayItem?.(selected, item)}
            onMove={(item, direction) => void run(`move-${item.id}`, () => ops.move(item.id, direction))}
            onRemove={(item) => void run(`remove-${item.id}`, () => ops.remove(item.id))}
            onReorder={(orderedItemIds) => void run("reorder", () => ops.reorder(selected.id, orderedItemIds))}
          />

          <div className="flex flex-wrap gap-2">
            {confirmAction === null ? (
              <>
                <button type="button" disabled={!!busy || selected.items.length === 0}
                  onClick={() => setConfirmAction("clear")}
                  className="rounded-xl bg-black/50 px-3 py-2.5 text-sm font-bold text-amber-100 ring-1 ring-amber-100/25 disabled:opacity-40">
                  Xóa toàn bộ bài
                </button>
                <button type="button" disabled={!!busy}
                  onClick={() => setConfirmAction("delete")}
                  className="flex items-center gap-1.5 rounded-xl bg-red-950/80 px-3 py-2.5 text-sm font-bold text-red-200 ring-1 ring-red-300/30">
                  <Trash2 size={15} /> Xóa playlist
                </button>
              </>
            ) : (
              <div className="anim-pop flex flex-wrap items-center gap-2 rounded-xl bg-red-950/60 p-3 ring-1 ring-red-300/30">
                <span className="text-sm font-bold text-red-100">
                  {confirmAction === "clear"
                    ? `Xóa toàn bộ ${selected.items.length} bài trong “${selected.name}”?`
                    : `Xóa hẳn playlist “${selected.name}”?`}
                </span>
                <button type="button" disabled={!!busy}
                  onClick={() => void (async () => {
                    const next = confirmAction === "clear"
                      ? await run("clear", () => ops.clear(selected.id))
                      : await run("delete", () => ops.delete(selected.id));
                    if (next?.ok) {
                      setConfirmAction(null);
                      if (confirmAction === "delete") {
                        onSelectPlaylist(next.playlists[0]?.id ?? null);
                      }
                    }
                  })()}
                  className="px-btn bg-red-600 px-3 py-2 text-sm text-white">
                  Xóa thật
                </button>
                <button type="button" onClick={() => setConfirmAction(null)}
                  className="px-btn bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50">
                  Hủy
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function chooseQueueItem(
  items: MusicItem[], currentItemId: number | null, direction: 1 | -1,
  shuffle: boolean, repeatMode: RepeatMode, reason: "manual" | "ended" | "error",
  excludedIds: Set<number> = new Set(),
): MusicItem | null {
  const playable = items.filter((item) => item.playbackStatus !== "error" && !excludedIds.has(item.id));
  if (playable.length === 0) return null;
  const current = playable.find((item) => item.id === currentItemId) ?? null;
  if (reason === "ended" && repeatMode === "one" && current) return current;
  if (!current) {
    const currentIndex = items.findIndex((item) => item.id === currentItemId);
    if (currentIndex >= 0) {
      const ordered = direction === 1
        ? [...items.slice(currentIndex + 1), ...(repeatMode === "all" ? items.slice(0, currentIndex) : [])]
        : [...items.slice(0, currentIndex).reverse(), ...(repeatMode === "all" ? items.slice(currentIndex + 1).reverse() : [])];
      return ordered.find((item) => item.playbackStatus !== "error" && !excludedIds.has(item.id)) ?? null;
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

function MusicControls({
  playing, canControl, shuffle, repeatMode, volume, muted, currentTime, duration,
  onPlayPause, onPrevious, onNext, onSeek, onShuffle, onRepeat, onVolume, onMuted,
  seekLabel = "Tua nhạc", compact = false,
}: {
  playing: boolean;
  canControl: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  volume: number;
  muted: boolean;
  currentTime: number;
  duration: number;
  onPlayPause?: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onSeek?: (seconds: number) => void;
  onShuffle?: () => void;
  onRepeat?: () => void;
  onVolume: (volume: number) => void;
  onMuted: (muted: boolean) => void;
  seekLabel?: string;
  compact?: boolean;
}) {
  const [seekDraft, setSeekDraft] = useState<number | null>(null);
  const shownTime = seekDraft ?? currentTime;
  return (
    <div className="space-y-2">
      {!compact && <div className="flex items-center gap-2 text-xs font-bold text-amber-100/75">
        <span className="w-12 text-right tabular-nums">{fmtDuration(shownTime) || "0:00"}</span>
        <input
          type="range"
          aria-label={seekLabel}
          min={0}
          max={Math.max(1, Math.floor(duration || 1))}
          step={1}
          value={Math.min(Math.max(0, Math.floor(shownTime)), Math.max(1, Math.floor(duration || 1)))}
          disabled={!canControl || !onSeek || duration <= 0}
          onChange={(event) => setSeekDraft(Number(event.target.value))}
          onPointerUp={() => {
            if (seekDraft !== null) onSeek?.(seekDraft);
            setSeekDraft(null);
          }}
          onKeyUp={() => {
            if (seekDraft !== null) onSeek?.(seekDraft);
            setSeekDraft(null);
          }}
          className="min-w-0 flex-1 accent-amber-400 disabled:opacity-40"
        />
        <span className="w-12 tabular-nums">{fmtDuration(duration) || "--:--"}</span>
      </div>}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button type="button" aria-label="Bài trước" disabled={!canControl || !onPrevious}
          onClick={onPrevious}
          className="grid h-11 w-11 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25 disabled:opacity-40">
          <SkipBack size={19} />
        </button>
        <button type="button" aria-label={playing ? "Tạm dừng nhạc" : "Phát nhạc"}
          disabled={!canControl || !onPlayPause}
          onClick={onPlayPause}
          className="grid h-12 w-12 place-items-center rounded-full bg-amber-500 text-[#2a1a05] shadow-lg disabled:opacity-40">
          {playing ? <Pause size={22} /> : <Play size={22} />}
        </button>
        <button type="button" aria-label="Bài tiếp theo" disabled={!canControl || !onNext}
          onClick={onNext}
          className="grid h-11 w-11 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25 disabled:opacity-40">
          <SkipForward size={19} />
        </button>
        {!compact && <button type="button" aria-label={shuffle ? "Tắt trộn bài" : "Bật trộn bài"}
          aria-pressed={shuffle} disabled={!canControl || !onShuffle}
          onClick={onShuffle}
          className={`grid h-11 w-11 place-items-center rounded-full ring-1 disabled:opacity-40 ${
            shuffle ? "bg-emerald-600 text-white ring-emerald-300/50" : "bg-black/50 text-amber-50 ring-amber-100/25"
          }`}>
          <Shuffle size={18} />
        </button>}
        {!compact && <button type="button"
          aria-label={repeatMode === "off" ? "Bật lặp toàn bộ playlist" : repeatMode === "all" ? "Bật lặp một bài" : "Tắt lặp nhạc"}
          aria-pressed={repeatMode !== "off"} disabled={!canControl || !onRepeat}
          onClick={onRepeat}
          className={`relative grid h-11 w-11 place-items-center rounded-full ring-1 disabled:opacity-40 ${
            repeatMode !== "off" ? "bg-emerald-600 text-white ring-emerald-300/50" : "bg-black/50 text-amber-50 ring-amber-100/25"
          }`}>
          {repeatMode === "one" ? <Repeat1 size={18} /> : <Repeat size={18} />}
          {repeatMode === "all" && <span className="absolute -right-1 -top-1 rounded-full bg-amber-400 px-1 text-[9px] font-black text-amber-950">ALL</span>}
        </button>}
        <div className={compact ? "ml-1 flex items-center gap-2" : "ml-1 flex min-w-40 flex-1 items-center gap-2 sm:max-w-52"}>
          <button type="button" aria-label={muted ? "Bật tiếng trên máy của bạn" : "Tắt tiếng trên máy của bạn"}
            aria-pressed={muted} onClick={() => onMuted(!muted)}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25">
            {muted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>
          {!compact && <input
            type="range"
            aria-label="Âm lượng trên máy của bạn"
            min={0}
            max={100}
            step={1}
            value={muted ? 0 : volume}
            onChange={(event) => {
              const next = Number(event.target.value);
              onVolume(next);
              if (next > 0 && muted) onMuted(false);
            }}
            className="min-w-0 flex-1 accent-amber-400"
          />}
          {!compact && <span className="w-9 text-xs font-black tabular-nums text-amber-100">{muted ? 0 : volume}%</span>}
        </div>
      </div>
    </div>
  );
}

const DEMO_YOUTUBE_ITEM: MusicItem = {
  id: -1, playlistId: -1, position: 0, kind: "video", youtubeId: "M7lc1UVf-VE",
  title: "YouTube Developers Live (video thử nhúng)", channelName: "Google for Developers",
  thumbnailUrl: null, durationSeconds: null, playbackStatus: "unknown", errorMessage: null,
};

export function OwnerMusicDock({
  token, masterEnabled, panelOpen, setPanelOpen, onSourceChange,
  globalOverride = false,
  onEnableMaster, onDisableMaster, contextLabel = "Nhạc quán",
}: {
  token: string;
  masterEnabled: boolean;
  onEnableMaster?: () => void;
  onDisableMaster?: () => void;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  contextLabel?: string;
  onSourceChange: (source: "builtin" | "youtube") => void;
  /** Nhạc toàn game của Admin đang bật: nhạc quán tạm nhường, vẫn sửa được hàng đợi. */
  globalOverride?: boolean;
}) {
  const queryClient = useQueryClient();
  const libraryQuery = useQuery({
    queryKey: ["music-library", token],
    queryFn: () => api.getMusicLibrary({ token }),
    refetchInterval: 30000,
  });
  const library = libraryQuery.data;
  const settings = library?.settings;
  const source = settings?.source ?? "builtin";
  const activePlaylist = library?.playlists.find((playlist) => playlist.id === settings?.activePlaylistId)
    ?? library?.playlists[0] ?? null;
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<number | null>(null);
  const selectedPlaylist = library?.playlists.find((playlist) => playlist.id === selectedPlaylistId)
    ?? activePlaylist;
  const savedCurrentItem = activePlaylist?.items.find((item) => item.id === settings?.currentItemId)
    ?? activePlaylist?.items.find((item) => item.playbackStatus !== "error")
    ?? activePlaylist?.items[0] ?? null;
  const [localDemo, setLocalDemo] = useState(false);
  const [lastPlayerError, setLastPlayerError] = useState("");
  const currentItem = localDemo ? DEMO_YOUTUBE_ITEM : savedCurrentItem;
  const effectiveSource = localDemo ? "youtube" : source;
  const playerRef = useRef<YouTubePlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [progress, setProgress] = useState<PlayerProgress | null>(null);
  const { mode: frameMode, setMode: setFrameMode } = useFrameMode("gqn-frame-owner");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [quickLink, setQuickLink] = useState("");
  const [quickBusy, setQuickBusy] = useState(false);
  const [playNonce, setPlayNonce] = useState(0);
  const [pendingAutoplay, setPendingAutoplay] = useState(false);
  const [volumeDraft, setVolumeDraft] = useState<number | null>(null);
  const attemptedRef = useRef<Set<number>>(new Set());
  const reportedMetadataRef = useRef<Set<string>>(new Set());
  const settingsTimerRef = useRef<number | null>(null);
  const previousMasterRef = useRef(masterEnabled);

  useEffect(() => {
    if (settings?.activePlaylistId && selectedPlaylistId === null) {
      setSelectedPlaylistId(settings.activePlaylistId);
    }
  }, [selectedPlaylistId, settings?.activePlaylistId]);

  useEffect(() => {
    onSourceChange(source);
  }, [onSourceChange, source]);

  useEffect(() => {
    if (!masterEnabled || globalOverride) {
      safePause(playerRef.current);
      setPlaying(false);
      setPendingAutoplay(false);
    } else if (!previousMasterRef.current && effectiveSource === "youtube" && currentItem) {
      setPendingAutoplay(true);
      setPlayNonce((nonce) => nonce + 1);
      safePlay(playerRef.current);
    }
    previousMasterRef.current = masterEnabled;
  }, [currentItem, effectiveSource, globalOverride, masterEnabled]);

  useEscapeToMini(panelOpen, useCallback(() => {
    setPanelOpen(false);
    setFrameMode("mini");
  }, [setFrameMode, setPanelOpen]));
  const turnOffLocal = useCallback(() => {
    safePause(playerRef.current);
    setPlaying(false);
    setPendingAutoplay(false);
    setPanelOpen(false);
    setFrameMode("off");
    onDisableMaster?.();
    setNotice("Đã tắt nhạc trên máy này.");
  }, [onDisableMaster, setFrameMode, setPanelOpen]);
  const reopenFrame = useCallback(() => {
    setFrameMode("expanded");
    onEnableMaster?.();
    setPanelOpen(true);
    if (effectiveSource === "youtube" && currentItem && !globalOverride) {
      setPendingAutoplay(true);
      window.setTimeout(() => safePlay(playerRef.current), 150);
    } else if (effectiveSource === "builtin" && !globalOverride) {
      setMusicOn(true);
      void resumeAudio();
    }
  }, [currentItem, effectiveSource, globalOverride, onEnableMaster, setFrameMode, setPanelOpen]);

  const openMusicPanel = useCallback(() => {
    window.dispatchEvent(new CustomEvent("gqn-music-frame-open"));
    setFrameMode("expanded");
    setPanelOpen(true);
    onEnableMaster?.();
    setError("");
    if (!globalOverride && effectiveSource === "builtin") {
      setMusicVolume(settings?.volume ?? 70);
      setMusicOn(true);
      void resumeAudio().then((running) => {
        setNotice(running ? "" : "Trình duyệt chặn tiếng — bấm Phát.");
      });
    } else if (!globalOverride && effectiveSource === "youtube" && currentItem) {
      setPendingAutoplay(true);
      window.setTimeout(() => safePlay(playerRef.current), 180);
    }
  }, [currentItem, effectiveSource, globalOverride, onEnableMaster, setFrameMode, setPanelOpen, settings?.volume]);

  useEffect(() => {
    if (!panelOpen) window.dispatchEvent(new CustomEvent("gqn-music-closed"));
  }, [panelOpen]);

  useEffect(() => {
    const onOpen = () => openMusicPanel();
    window.addEventListener("gqn-open-music", onOpen);
    return () => window.removeEventListener("gqn-open-music", onOpen);
  }, [openMusicPanel]);

  const applyLibrary = useCallback((next: MusicLibrary) => {
    queryClient.setQueryData(["music-library", token], next);
    if (!next.ok) setError(next.error ?? "Chưa lưu được cài đặt nhạc.");
    else if (next.notice) setNotice(next.notice);
    return next;
  }, [queryClient, token]);

  const updateSettings = useCallback(async (
    patch: Omit<Parameters<typeof api.setMusicSettings>[0], "token">,
  ) => {
    try {
      return applyLibrary(await api.setMusicSettings({ token, ...patch }));
    } catch {
      setError("Không lưu được cài đặt nhạc. Kiểm tra kết nối rồi thử lại.");
      return null;
    }
  }, [applyLibrary, token]);

  const scheduleSettings = useCallback((patch: Omit<Parameters<typeof api.setMusicSettings>[0], "token">) => {
    if (settingsTimerRef.current) window.clearTimeout(settingsTimerRef.current);
    settingsTimerRef.current = window.setTimeout(() => void updateSettings(patch), 450);
  }, [updateSettings]);

  const resetMusicSettings = useCallback(async () => {
    for (const key of [
      "gqn-frame-owner", "gqn-frame-social", "gqn-frame-global",
      "gqn-pill-owner", "gqn-pill-social", "gqn-pill-global",
      "gqn-social-music-volume", "gqn-social-music-muted",
      "gqn-global-music-volume", "gqn-global-music-muted", "gqn-global-music-enabled",
    ]) {
      try { localStorage.removeItem(key); } catch { /* bỏ qua */ }
    }
    setLocalDemo(false);
    setLastPlayerError("");
    setError("");
    setFrameMode("expanded");
    setPanelOpen(true);
    onEnableMaster?.();
    setVolumeDraft(70);
    await updateSettings({ source: "builtin", volume: 70, muted: false });
    setMusicVolume(70);
    setMusicOn(true);
    const running = await resumeAudio();
    setNotice(running ? "Đã đặt lại nhạc (lo-fi, 70%)." : "Đã đặt lại nhạc — bấm Phát.");
  }, [onEnableMaster, setFrameMode, setPanelOpen, updateSettings]);

  const playItem = useCallback(async (
    playlist: MusicPlaylist, item: MusicItem, autoplay = true,
  ) => {
    attemptedRef.current.delete(item.id);
    setLocalDemo(false);
    setLastPlayerError("");
    setError("");
    setNotice("");
    setFrameMode("expanded");
    setSelectedPlaylistId(playlist.id);
    onEnableMaster?.();
    setMusicOn(false);
    setPendingAutoplay(autoplay && !globalOverride);
    setPlayNonce((nonce) => nonce + 1);
    await updateSettings({
      source: "youtube",
      activePlaylistId: playlist.id,
      currentItemId: item.id,
    });
    if (autoplay && !globalOverride) {
      window.setTimeout(() => safePlay(playerRef.current), 350);
    }
    if (globalOverride) {
      setNotice("Nhạc toàn game đang phát — bài này chờ lượt.");
    }
  }, [globalOverride, onEnableMaster, setFrameMode, updateSettings]);

  const quickPlayYouTubeLink = useCallback(async () => {
    const raw = quickLink.trim();
    if (!raw || quickBusy) {
      if (!raw) setError("Dán một link hoặc ID YouTube trước nhé.");
      return;
    }
    setQuickBusy(true);
    setError("");
    setNotice("Đang kiểm tra link YouTube…");
    try {
      let target = selectedPlaylist ?? activePlaylist ?? library?.playlists[0] ?? null;
      if (!target) {
        const createdRes = applyLibrary(await api.createMusicPlaylist({
          token,
          playlistName: "Nhạc quán của tôi",
        }));
        if (!createdRes.ok) return;
        target = createdRes.playlists[createdRes.playlists.length - 1] ?? null;
      }
      if (!target) {
        setError("Chưa tạo được playlist để phát link YouTube.");
        return;
      }
      const beforeItemIds = new Set(target.items.map((item) => item.id));
      const addedRes = applyLibrary(await api.addMusicItems({
        token,
        playlistId: target.id,
        input: raw,
      }));
      if (!addedRes.ok) return;
      const updatedPlaylist = addedRes.playlists.find((playlist) => playlist.id === target!.id) ?? null;
      const newItem = updatedPlaylist?.items.find((item) => !beforeItemIds.has(item.id))
        ?? updatedPlaylist?.items[updatedPlaylist.items.length - 1] ?? null;
      if (!updatedPlaylist || !newItem) {
        setError("Đã lưu playlist nhưng chưa tìm thấy bài vừa thêm.");
        return;
      }
      setQuickLink("");
      await playItem(updatedPlaylist, newItem, true);
    } catch {
      setError("Không kết nối được tới máy chủ nhạc. Thử lại nhé.");
    } finally {
      setQuickBusy(false);
    }
  }, [activePlaylist, applyLibrary, library?.playlists, playItem, quickBusy, quickLink, selectedPlaylist, token]);

  /** Bài thử mở thẳng trong trình phát, không phụ thuộc playlist/máy chủ. */
  const playDemoTrack = useCallback(() => {
    setError("");
    setLastPlayerError("");
    setLocalDemo(true);
    setFrameMode("expanded");
    setPanelOpen(true);
    onEnableMaster?.();
    setMusicOn(false);
    setPendingAutoplay(true);
    setPlayNonce((nonce) => nonce + 1);
    setNotice("");
    window.setTimeout(() => safePlay(playerRef.current), 450);
  }, [onEnableMaster, setFrameMode, setPanelOpen]);

  const moveQueue = useCallback((direction: 1 | -1, reason: "manual" | "ended" | "error" = "manual") => {
    if (!activePlaylist || !settings) return;
    const next = chooseQueueItem(
      activePlaylist.items, currentItem?.id ?? null, direction,
      settings.shuffle, settings.repeatMode, reason, attemptedRef.current,
    );
    if (!next) {
      safePause(playerRef.current);
      setPlaying(false);
      setPendingAutoplay(false);
      setNotice(reason === "error"
        ? "Không còn bài phát được trong playlist. Hãy thêm bài khác hoặc kiểm tra các bài bị đánh dấu lỗi."
        : "Đã hết hàng đợi nhạc của quán.");
      return;
    }
    if (next.id === currentItem?.id && reason === "ended" && settings.repeatMode === "one") {
      try { playerRef.current?.seekTo(0, true); } catch { /* bỏ qua */ }
      safePlay(playerRef.current);
      return;
    }
    void playItem(activePlaylist, next, true);
  }, [activePlaylist, currentItem, playItem, settings]);

  const handlePlayerError = useCallback((code: number) => {
    if (!currentItem) return;
    setLastPlayerError(`YouTube lỗi ${code} · video ${currentItem.youtubeId}`);
    const messages: Record<number, string> = {
      2: "ID hoặc tham số YouTube không hợp lệ.",
      5: "Trình phát HTML5 của YouTube tạm lỗi với nội dung này.",
      100: "Video không tồn tại, đã bị xóa hoặc đang ở chế độ riêng tư.",
      101: "Chủ video không cho phép phát trong trình phát nhúng.",
      150: "Chủ video không cho phép phát trong trình phát nhúng.",
      153: "YouTube không nhận được thông tin nhận diện trang nhúng. Hãy bấm Thử lại hoặc tải lại trang.",
    };
    const isTransient = code === 5 || code === 153;
    if (isTransient) {
      setError(`Tạm lỗi khi phát “${currentItem.title}”: ${messages[code]} (không đánh dấu lỗi vĩnh viễn).`);
      return;
    }
    attemptedRef.current.add(currentItem.id);
    setError(`Đã bỏ qua “${currentItem.title}”: ${messages[code] ?? `YouTube báo lỗi ${code}; video có thể bị chặn vùng hoặc không cho nhúng.`}`);
    if (currentItem.id > 0) {
      void api.reportMusicItemPlayback({
        token, itemId: currentItem.id, status: "error", errorCode: code,
      }).then(applyLibrary).catch(() => undefined);
      window.setTimeout(() => moveQueue(1, "error"), 250);
    }
  }, [applyLibrary, currentItem, moveQueue, token]);

  const handleProgress = useCallback((next: PlayerProgress) => {
    setProgress(next);
    if (!currentItem || currentItem.id < 0 || currentItem.kind !== "video" || !next.duration) return;
    const key = `${currentItem.id}:${Math.round(next.duration)}:${next.title ?? ""}`;
    if (reportedMetadataRef.current.has(key)) return;
    reportedMetadataRef.current.add(key);
    void api.reportMusicItemPlayback({
      token,
      itemId: currentItem.id,
      status: "playable",
      title: next.title ?? undefined,
      channelName: next.channelName ?? undefined,
      durationSeconds: next.duration > 0 && next.duration <= 86400 ? next.duration : undefined,
    }).then(applyLibrary).catch(() => undefined);
  }, [applyLibrary, currentItem, token]);

  const volume = volumeDraft ?? settings?.volume ?? 70;
  const muted = settings?.muted ?? false;
  const nowTitle = progress?.title || currentItem?.title || "Chưa chọn bài";
  const nowChannel = progress?.channelName || currentItem?.channelName || "YouTube";
  const isYoutube = effectiveSource === "youtube" && !!currentItem && (!globalOverride || localDemo);
  const pillLabel = globalOverride && !localDemo
    ? "Nhạc toàn game · Admin"
    : isYoutube ? nowTitle : "Lo-fi đêm Sài Gòn";
  const pillPlaying = isYoutube ? playing : masterEnabled && !globalOverride;

  const togglePlay = () => {
    if (isYoutube) {
      onEnableMaster?.();
      setMusicOn(false);
      if (!playerReady) { setPendingAutoplay(true); setPlayNonce((n) => n + 1); return; }
      if (playing) safePause(playerRef.current);
      else safePlay(playerRef.current);
      return;
    }
    if (masterEnabled && isAudioRunning()) {
      setMusicOn(false);
      onDisableMaster?.();
    } else {
      onEnableMaster?.();
      setMusicVolume(volume);
      setMusicOn(true);
      void resumeAudio().then((running) => {
        if (!running) setNotice("Trình duyệt chặn tiếng — bấm Phát lại.");
      });
    }
  };
  const fallbackLofi = () => {
    setLocalDemo(false);
    setError("");
    setLastPlayerError("");
    void updateSettings({ source: "builtin", muted: false, volume: Math.max(50, volume) });
    onEnableMaster?.();
    setMusicOn(true);
    void resumeAudio();
  };

  if (!library) {
    if (!panelOpen) {
      return (
        <MusicPill label="Lo-fi đêm Sài Gòn" playing={masterEnabled} muted={false}
          onOpen={openMusicPanel} onTogglePlay={togglePlay} storageKey="gqn-pill-owner" />
      );
    }
    return (
      <div className="fixed right-2 top-[112px] z-[70] w-[min(360px,calc(100vw-16px))] rounded-3xl border border-amber-100/25 bg-[#171208]/97 p-3 shadow-2xl backdrop-blur-md sm:top-[76px]" role="region" aria-label="Nhạc quán">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-red-600 text-white"><Music size={15} /></span>
          <span className="min-w-0 flex-1 truncate text-sm font-black text-amber-50">
            {libraryQuery.isError ? "Chưa tải được playlist" : "Đang tải playlist…"}
          </span>
          <button type="button" aria-label="Thu gọn khung nhạc" onClick={() => setPanelOpen(false)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25">
            <ChevronUp size={16} />
          </button>
        </div>
        <div className="mt-2 flex gap-1.5">
          <button type="button" className="flex-1 rounded-full bg-amber-500 px-3 py-2 text-xs font-black text-[#2a1a05]"
            onClick={() => { onEnableMaster?.(); setMusicVolume(70); setMusicOn(true); void resumeAudio(); }}>
            Phát lo-fi
          </button>
          <button type="button" className="flex-1 rounded-full bg-black/55 px-3 py-2 text-xs font-black text-amber-50 ring-1 ring-amber-100/25"
            onClick={() => void libraryQuery.refetch()}>
            Tải lại
          </button>
        </div>
      </div>
    );
  }

  // Nhạc toàn game đang phát: viên nhạc của Admin là viên duy nhất.
  if (globalOverride && !localDemo && !panelOpen) return null;
  // Đã bấm X tắt nhạc: chỉ còn icon nhỏ để mở lại, không che HUD/đơn khách.
  if (frameMode === "off" && !panelOpen) {
    return (
      <button type="button" onClick={reopenFrame}
        aria-label="Mở lại nhạc"
        className="fixed right-2 top-[112px] z-[65] grid h-10 w-10 place-items-center rounded-full border border-amber-100/30 bg-[#171208]/97 text-amber-100 shadow-2xl backdrop-blur-md sm:top-[76px]">
        <Music size={17} />
      </button>
    );
  }

  const iconBtn = "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25";
  const chip = (active: boolean) =>
    `rounded-full px-2.5 py-1.5 text-[11px] font-black ring-1 ${active ? "bg-amber-500 text-[#2a1a05] ring-amber-300" : "bg-black/50 text-amber-100 ring-amber-100/25"}`;

  return (
    <section
      aria-label={contextLabel}
      className={`fixed right-2 top-[112px] z-[70] overflow-y-auto border border-amber-100/25 bg-[#171208]/97 shadow-2xl backdrop-blur-md sm:top-[76px] ${
        panelOpen
          ? "max-h-[55dvh] w-[min(360px,calc(100vw-16px))] rounded-3xl sm:max-h-[calc(100dvh-170px)]"
          : "w-[min(336px,calc(100vw-16px))] rounded-[20px]"
      }`}
    >
      {/* Viên nhạc duy nhất: icon · tên bài · phát/dừng · loa · mở/thu */}
      <div className="sticky top-0 z-10 flex h-11 items-center gap-1.5 bg-[#171208]/97 pl-1.5 pr-1">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-white ${pillPlaying ? "bg-red-600" : "bg-zinc-700"}`} aria-hidden="true">
          <Music size={15} />
        </span>
        <button type="button" aria-expanded={panelOpen}
          aria-label={panelOpen ? "Thu gọn khung nhạc" : `Mở khung nhạc: ${pillLabel}`}
          onClick={() => (panelOpen ? setPanelOpen(false) : openMusicPanel())}
          className="min-w-0 flex-1 text-left">
          <span className="block truncate text-xs font-extrabold leading-tight text-amber-50">{pillLabel}</span>
          {panelOpen && (
            <span className="block truncate text-[10px] font-semibold leading-tight text-amber-100/60">
              {globalOverride && !localDemo ? "Nhạc quán tạm nhường" : isYoutube ? nowChannel : contextLabel}
            </span>
          )}
        </button>
        <button type="button" onClick={togglePlay}
          aria-label={pillPlaying ? "Tạm dừng nhạc" : "Phát nhạc"} className={iconBtn}>
          {pillPlaying ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button type="button" aria-pressed={muted}
          aria-label={muted ? "Bật tiếng nhạc trên máy này" : "Tắt tiếng nhạc trên máy này"}
          onClick={() => void updateSettings({ muted: !muted })} className={iconBtn}>
          {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
        <button type="button" aria-expanded={panelOpen}
          aria-label={panelOpen ? "Thu gọn khung nhạc (nhạc vẫn phát)" : "Mở rộng khung nhạc"}
          onClick={() => (panelOpen ? setPanelOpen(false) : openMusicPanel())}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-500 text-[#2a1a05]">
          {panelOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </button>
        <button type="button" onClick={turnOffLocal}
          aria-label="Tắt nhạc và đóng khung trên máy này"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-600 text-white shadow-lg ring-2 ring-red-200/70">
          <X size={15} />
        </button>
      </div>

      {isYoutube && currentItem && (
        <YouTubePlayerView
          item={currentItem}
          loadKey={`${currentItem.id}:${playNonce}`}
          autoplay={pendingAutoplay}
          startSeconds={0}
          playlistIndex={0}
          volume={volume}
          muted={muted || !masterEnabled}
          expanded={panelOpen}
          compact={!panelOpen}
          playerRef={playerRef}
          onFallback={fallbackLofi}
          onClose={turnOffLocal}
          onReady={() => {
            setPlayerReady(true);
            if (pendingAutoplay && masterEnabled) safePlay(playerRef.current);
          }}
          onStateChange={(state) => {
            setPlaying(state === 1);
            if (state === 1) setPendingAutoplay(false);
            if (state === 0) moveQueue(1, "ended");
          }}
          onError={handlePlayerError}
          onProgress={handleProgress}
          onAutoplayBlocked={() => {
            setPlaying(false);
            setPendingAutoplay(false);
            setNotice("Trình duyệt chặn tự phát — bấm Phát.");
          }}
        />
      )}

      {panelOpen && (
        <div className="space-y-2.5 px-3 py-2.5">
          {/* Nguồn nhạc: chip nhỏ */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chọn nguồn nhạc">
            <button type="button" aria-pressed={effectiveSource === "builtin" && !globalOverride}
              className={chip(effectiveSource === "builtin" && !globalOverride)}
              onClick={() => { setLocalDemo(false); void updateSettings({ source: "builtin" }); if (masterEnabled) setMusicOn(true); }}>
              Lo-fi
            </button>
            <button type="button" aria-pressed={effectiveSource === "youtube"}
              className={chip(effectiveSource === "youtube")}
              onClick={() => {
                if (!activePlaylist) { setError("Chưa có playlist — dán link YouTube ở ô bên dưới để phát ngay."); return; }
                const first = currentItem ?? activePlaylist.items.find((item) => item.playbackStatus !== "error") ?? activePlaylist.items[0] ?? null;
                setLocalDemo(false);
                onEnableMaster?.();
                setMusicOn(false);
                setPendingAutoplay(!globalOverride);
                setPlayNonce((n) => n + 1);
                void updateSettings({ source: "youtube", activePlaylistId: activePlaylist.id, currentItemId: first?.id ?? null });
              }}>
              YouTube
            </button>
            {globalOverride && (
              <span className="rounded-full bg-purple-700 px-2.5 py-1.5 text-[11px] font-black text-white ring-1 ring-purple-300/50">
                Toàn game · Admin
              </span>
            )}
            <span className="ml-auto flex gap-1">
              <button type="button" onClick={() => void playDemoTrack()}
                aria-label="Phát thử YouTube ngay bằng bài lo-fi mẫu"
                className="rounded-full bg-red-600 px-2.5 py-1.5 text-[11px] font-black text-white">
                ▶ Thử YouTube
              </button>
            </span>
          </div>

          {isYoutube && currentItem ? (
            <MusicControls
              playing={playing}
              canControl={masterEnabled}
              shuffle={settings?.shuffle ?? false}
              repeatMode={settings?.repeatMode ?? "off"}
              volume={volume}
              muted={muted}
              currentTime={progress?.currentTime ?? 0}
              duration={progress?.duration ?? currentItem.durationSeconds ?? 0}
              onPlayPause={togglePlay}
              onPrevious={() => {
                if (currentItem.kind === "playlist" && (progress?.playlistIndex ?? 0) > 0) {
                  try { playerRef.current?.previousVideo(); } catch { moveQueue(-1); }
                } else moveQueue(-1);
              }}
              onNext={() => {
                if (currentItem.kind === "playlist") {
                  try { playerRef.current?.nextVideo(); } catch { moveQueue(1); return; }
                  window.setTimeout(() => {
                    try {
                      if (playerRef.current?.getPlayerState() === 0) moveQueue(1, "ended");
                    } catch { /* bỏ qua */ }
                  }, 700);
                } else moveQueue(1);
              }}
              onSeek={(seconds) => {
                try { playerRef.current?.seekTo(seconds, true); } catch { /* bỏ qua */ }
              }}
              onShuffle={() => void updateSettings({ shuffle: !(settings?.shuffle ?? false) })}
              onRepeat={() => void updateSettings({
                repeatMode: settings?.repeatMode === "off" ? "all" : settings?.repeatMode === "all" ? "one" : "off",
              })}
              onVolume={(nextVolume) => {
                setVolumeDraft(nextVolume);
                scheduleSettings({ volume: nextVolume, muted: nextVolume === 0 ? muted : false });
              }}
              onMuted={(nextMuted) => void updateSettings({ muted: nextMuted })}
              seekLabel="Tua nhạc quán YouTube"
              compact
            />
          ) : effectiveSource === "youtube" && !globalOverride ? (
            <p className="text-xs font-semibold text-amber-100/75">
              Playlist YouTube đang trống — thêm link ở mục dưới hoặc nghe lo-fi.
            </p>
          ) : (
            <div className="flex items-center gap-2">
              <button type="button" onClick={togglePlay}
                aria-label={pillPlaying ? "Tạm dừng nhạc lo-fi" : "Phát nhạc lo-fi"}
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-amber-500 px-3 py-2 text-xs font-black text-[#2a1a05]">
                {pillPlaying ? <Pause size={14} /> : <Play size={14} />} Lo-fi
              </button>
              <input type="range" min={0} max={100} value={muted ? 0 : volume}
                aria-label="Âm lượng nhạc lo-fi"
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setVolumeDraft(next);
                  setMusicVolume(next);
                  scheduleSettings({ volume: next, muted: next === 0 });
                }}
                className="min-w-0 flex-1 accent-amber-400" />
              <span className="w-9 shrink-0 text-xs font-black tabular-nums text-amber-100">{muted ? 0 : volume}%</span>
            </div>
          )}

          {(notice || error) && (
            <div className="space-y-1.5">
              {notice && <p role="status" className="truncate text-xs font-semibold text-amber-100/85">{notice}</p>}
              {error && (
                <p role="alert" className="flex flex-wrap items-center gap-2 text-xs font-semibold text-red-200">
                  <span className="min-w-0 flex-1">{error}</span>
                  <button type="button" onClick={fallbackLofi}
                    className="shrink-0 rounded-full bg-amber-500 px-2.5 py-1.5 text-[11px] font-black text-[#2a1a05]">
                    Nghe lo-fi
                  </button>
                </p>
              )}
            </div>
          )}

          <form
            className="flex items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              void quickPlayYouTubeLink();
            }}
          >
            <input
              type="text"
              aria-label="Dán link YouTube để phát ngay"
              value={quickLink}
              onChange={(event) => setQuickLink(event.target.value)}
              placeholder="Dán link YouTube để phát ngay…"
              className="min-w-0 flex-1 rounded-full border border-amber-100/25 bg-black/45 px-3 py-1.5 text-xs text-amber-50 placeholder:text-amber-100/45"
            />
            <button
              type="submit"
              disabled={quickBusy}
              className="shrink-0 rounded-full bg-red-600 px-3 py-1.5 text-xs font-black text-white disabled:opacity-50"
            >
              {quickBusy ? "Đang nạp…" : "▶ Phát ngay"}
            </button>
          </form>

          <details className="rounded-2xl bg-black/35 ring-1 ring-amber-100/15">
            <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-2.5 text-xs font-black text-amber-50">
              <ListMusic size={15} /> Danh sách &amp; thêm link
            </summary>
            <div className="max-h-[38dvh] space-y-3 overflow-y-auto px-3 pb-3">
              {activePlaylist && (
                <div className="flex items-center gap-1.5">
                  <select aria-label="Playlist phát cho quán" value={activePlaylist.id}
                    onChange={(event) => {
                      const playlist = library.playlists.find((candidate) => candidate.id === Number(event.target.value));
                      if (!playlist) return;
                      setSelectedPlaylistId(playlist.id);
                      const first = playlist.items.find((item) => item.playbackStatus !== "error") ?? playlist.items[0] ?? null;
                      void updateSettings({ activePlaylistId: playlist.id, currentItemId: first?.id ?? null });
                      setPlayNonce((nonce) => nonce + 1);
                    }}
                    className="min-w-0 flex-1 rounded-xl border border-amber-100/25 bg-[#2b2016] px-2.5 py-2 text-xs font-bold text-amber-50">
                    {library.playlists.map((playlist) => (
                      <option key={playlist.id} value={playlist.id}>{playlist.name} · {playlist.items.length} mục</option>
                    ))}
                  </select>
                  <button type="button" disabled={!currentItem}
                    onClick={() => currentItem && void playItem(activePlaylist, currentItem, true)}
                    aria-label="Phát playlist này"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-500 text-[#2a1a05] disabled:opacity-40">
                    <Play size={15} />
                  </button>
                </div>
              )}
              <PlaylistManager
                token={token}
                library={library}
                selectedPlaylistId={selectedPlaylist?.id ?? null}
                onSelectPlaylist={setSelectedPlaylistId}
                activeItemId={source === "youtube" ? currentItem?.id ?? null : null}
                onPlayItem={(playlist, item) => void playItem(playlist, item, true)}
              />
            </div>
          </details>

          <details className="rounded-2xl bg-black/35 ring-1 ring-amber-100/15">
            <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-2.5 text-xs font-black text-amber-50">
              <MoreHorizontal size={15} /> Thêm · chẩn đoán &amp; đặt lại
            </summary>
            <div className="space-y-2 px-3 pb-3 text-[11px] font-semibold text-amber-100/70">
              <p>
                Nguồn: {localDemo ? "YouTube thử" : globalOverride ? "Toàn game (Admin)" : source === "youtube" ? "YouTube" : "Lo-fi"}
                {" · "}trình phát {playerReady ? "sẵn sàng" : "chưa sẵn sàng"}
                {currentItem ? ` · video ${currentItem.youtubeId}` : ""}
                {` · ${muted ? 0 : volume}%`}
                {lastPlayerError ? ` · ${lastPlayerError}` : ""}
                {currentItem && (
                  <>
                    {" · "}
                    <a href={currentItem.kind === "playlist"
                        ? `https://www.youtube.com/playlist?list=${currentItem.youtubeId}`
                        : `https://www.youtube.com/watch?v=${currentItem.youtubeId}`}
                      target="_blank" rel="noreferrer" className="font-extrabold text-sky-300 underline">
                      Mở trên YouTube ↗
                    </a>
                  </>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => void resetMusicSettings()}
                  aria-label="Đặt lại cài đặt nhạc"
                  className="rounded-full bg-sky-600 px-3 py-2 text-[11px] font-black text-white">
                  Đặt lại nhạc
                </button>
                {localDemo && (
                  <button type="button" onClick={() => setLocalDemo(false)}
                    className="rounded-full bg-black/55 px-3 py-2 text-[11px] font-black text-amber-50 ring-1 ring-amber-100/25">
                    Thoát bài thử
                  </button>
                )}
                <span className="ml-auto">
                  <FrameControls
                    onMini={() => { setPanelOpen(false); setFrameMode("mini"); }}
                    onOff={turnOffLocal}
                  />
                </span>
              </div>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}

export function SocialMusicPanel({
  token, code, seated,
}: {
  token: string;
  code: string;
  seated: boolean;
}) {
  const queryClient = useQueryClient();
  const musicQuery = useQuery({
    queryKey: ["social-music", token, code],
    queryFn: () => api.getSocialTableMusic({ token, code }),
    enabled: seated,
    refetchInterval: 2500,
  });
  const libraryQuery = useQuery({
    queryKey: ["music-library", token],
    queryFn: () => api.getMusicLibrary({ token }),
    enabled: seated,
    refetchInterval: 30000,
  });
  const globalQuery = useQuery({
    queryKey: ["global-music", token],
    queryFn: () => api.getGlobalMusic({ token }),
    enabled: seated,
    refetchInterval: 3000,
  });
  const globalActive = !!globalQuery.data?.ok && globalQuery.data.source !== "off";
  const data = musicQuery.data;
  const library = libraryQuery.data;
  const isHost = data?.isHost ?? false;
  const playlist = data?.playlist ?? null;
  const currentItem = playlist?.items.find((item) => item.id === data?.currentItemId)
    ?? playlist?.items.find((item) => item.playbackStatus !== "error")
    ?? playlist?.items[0] ?? null;
  const playerRef = useRef<YouTubePlayer | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { mode: frameMode, setMode: setFrameMode } = useFrameMode("gqn-frame-social");
  const [playing, setPlaying] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [progress, setProgress] = useState<PlayerProgress | null>(null);
  const [volume, setVolumeState] = useState(() => {
    try {
      const v = Number(localStorage.getItem("gqn-social-music-volume"));
      return Number.isFinite(v) && v >= 0 && v <= 100 ? v : 70;
    } catch { return 70; }
  });
  const [muted, setMutedState] = useState(() => {
    try { return localStorage.getItem("gqn-social-music-muted") === "1"; } catch { return false; }
  });
  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    try { localStorage.setItem("gqn-social-music-volume", String(v)); } catch { /* bỏ qua */ }
  }, []);
  const setMuted = useCallback((m: boolean) => {
    setMutedState(m);
    try { localStorage.setItem("gqn-social-music-muted", m ? "1" : "0"); } catch { /* bỏ qua */ }
  }, []);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [selectedOwnPlaylistId, setSelectedOwnPlaylistId] = useState<number | null>(null);
  const [requestInput, setRequestInput] = useState("");
  const [locallyPaused, setLocallyPaused] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [syncLabel, setSyncLabel] = useState("Chưa bật nhạc trên máy này");
  const receivedAtRef = useRef(Date.now());
  const lastVersionRef = useRef(0);
  const lastItemIdRef = useRef<number | null>(null);
  const suppressStateSyncRef = useRef(0);
  const lastReportRef = useRef(0);

  useEffect(() => {
    if (!data) return;
    receivedAtRef.current = Date.now();
    if (data.version !== lastVersionRef.current) {
      lastVersionRef.current = data.version;
      if (data.notice) setNotice(data.notice);
    }
  }, [data]);

  useEffect(() => {
    if (library?.settings.activePlaylistId && selectedOwnPlaylistId === null) {
      setSelectedOwnPlaylistId(library.settings.activePlaylistId);
    } else if (library?.playlists[0] && selectedOwnPlaylistId === null) {
      setSelectedOwnPlaylistId(library.playlists[0].id);
    }
  }, [library, selectedOwnPlaylistId]);

  const applySocialMusic = useCallback((next: SocialMusic) => {
    queryClient.setQueryData(["social-music", token, code], next);
    if (next.ok) {
      setError("");
      if (next.notice) setNotice(next.notice);
    } else {
      setError(next.error ?? "Thao tác nhạc chưa thực hiện được.");
    }
    return next;
  }, [code, queryClient, token]);

  const expectedPosition = useCallback(() => {
    if (!data) return 0;
    const elapsed = data.playing ? Math.max(0, (Date.now() - receivedAtRef.current) / 1000) : 0;
    return Math.max(0, data.positionSeconds + elapsed);
  }, [data]);

  const control = useCallback(async (
    action: Parameters<typeof api.controlSocialTableMusic>[0]["action"],
    patch: Omit<Parameters<typeof api.controlSocialTableMusic>[0], "token" | "code" | "action"> = {},
  ) => {
    if (globalActive) {
      if (action !== "report" && action !== "ended" && action !== "error") {
        setError("Đang phát nhạc toàn game của Admin nên nhạc bàn tạm nhường. Hàng đợi vẫn sửa được; Admin tắt nhạc toàn game là bàn phát lại.");
      }
      return null;
    }
    if (!isHost) {
      setError("Chỉ chủ bàn mới điều khiển nhạc chung. Bạn chỉnh được âm lượng/tắt tiếng trên máy của mình.");
      return null;
    }
    suppressStateSyncRef.current = Date.now() + 2500;
    try {
      return applySocialMusic(await api.controlSocialTableMusic({ token, code, action, ...patch }));
    } catch {
      setError("Không gửi được lệnh điều khiển nhạc tới bàn.");
      return null;
    }
  }, [applySocialMusic, code, globalActive, isHost, token]);

  const resync = useCallback((forcePlay = true) => {
    const player = playerRef.current;
    if (!data || !currentItem) return;
    setLocallyPaused(false);
    setAutoplayBlocked(false);
    setError("");
    if (!player || !playerReady) {
      setEnabled(true);
      setSyncLabel("Đang mở trình phát và đồng bộ với bàn…");
      return;
    }
    const target = expectedPosition();
    if (currentItem.kind === "playlist"
      && data.playlistIndex !== null
      && progress?.playlistIndex !== null
      && progress?.playlistIndex !== undefined
      && progress.playlistIndex !== data.playlistIndex) {
      player.playVideoAt(data.playlistIndex);
    }
    player.seekTo(target, true);
    if (data.playing && forcePlay) player.playVideo();
    else if (!data.playing) player.pauseVideo();
    setSyncLabel(`Đã đồng bộ ở ${fmtDuration(target) || "0:00"} với chủ bàn`);
  }, [currentItem, data, expectedPosition, playerReady, progress?.playlistIndex]);

  // Nhạc toàn game đè nhạc bàn; tắt đi thì tự đồng bộ lại nhạc bàn nếu đã bật.
  const wasGlobalActiveRef = useRef(false);
  useEffect(() => {
    if (globalActive) {
      playerRef.current?.pauseVideo();
      setPlaying(false);
      setSyncLabel("Đang phát nhạc toàn game của Admin — nhạc bàn tạm nhường");
    } else if (wasGlobalActiveRef.current && enabled) {
      setSyncLabel("Admin đã tắt nhạc toàn game, đang đồng bộ lại nhạc bàn…");
      const timer = window.setTimeout(() => resync(true), 350);
      wasGlobalActiveRef.current = false;
      return () => window.clearTimeout(timer);
    }
    wasGlobalActiveRef.current = globalActive;
  }, [enabled, globalActive, resync]);

  // Chủ bàn cũng phải nghe trên máy của mình: áp trạng thái phát/dừng của máy chủ
  // lên trình phát local mỗi khi version đổi (kể cả khi điều khiển từ máy khác).
  const hostAppliedVersionRef = useRef(0);
  useEffect(() => {
    if (!enabled || !playerReady || !data || !currentItem || !isHost || globalActive) return;
    if (hostAppliedVersionRef.current === data.version) return;
    hostAppliedVersionRef.current = data.version;
    const player = playerRef.current;
    if (!player) return;
    if (data.playing) {
      const drift = Math.abs((progress?.currentTime ?? 0) - expectedPosition());
      if (drift > 3.5) player.seekTo(expectedPosition(), true);
      player.playVideo();
      setSyncLabel("Bạn đang phát nhạc cho cả bàn trên máy này");
    } else {
      player.pauseVideo();
      setSyncLabel("Bạn đang tạm dừng nhạc của cả bàn");
    }
  }, [currentItem, data, enabled, expectedPosition, globalActive, isHost, playerReady, progress?.currentTime]);

  // Khách tự động bám theo trạng thái chủ bàn sau khi đã bấm bật nhạc.
  useEffect(() => {
    if (!enabled || !playerReady || !data || !currentItem || isHost || globalActive) return;
    const player = playerRef.current;
    if (!player) return;
    const itemChanged = lastItemIdRef.current !== currentItem.id;
    lastItemIdRef.current = currentItem.id;
    if (itemChanged) {
      setLocallyPaused(false);
      setSyncLabel("Chủ bàn vừa chuyển bài, đang đồng bộ…");
      return;
    }
    if (locallyPaused) {
      setSyncLabel("Bạn đang tạm dừng trên máy này — bấm Đồng bộ lại để nghe cùng bàn");
      return;
    }
    const target = expectedPosition();
    const local = progress?.currentTime ?? 0;
    const drift = Math.abs(local - target);
    if (currentItem.kind === "playlist"
      && data.playlistIndex !== null
      && progress?.playlistIndex !== null
      && progress?.playlistIndex !== undefined
      && progress.playlistIndex !== data.playlistIndex) {
      player.playVideoAt(data.playlistIndex);
      window.setTimeout(() => player.seekTo(target, true), 450);
      setSyncLabel("Đang đồng bộ vị trí trong playlist của chủ bàn…");
      return;
    }
    if (drift > 3.5) {
      player.seekTo(target, true);
      setSyncLabel(`Đã chỉnh lệch ${drift.toFixed(1)} giây để nghe cùng bàn`);
    } else {
      setSyncLabel(data.playing ? "Đang nghe cùng vị trí với chủ bàn" : "Chủ bàn đang tạm dừng nhạc");
    }
    if (data.playing && !playing) player.playVideo();
    if (!data.playing && playing) player.pauseVideo();
  }, [
    currentItem, data, enabled, expectedPosition, globalActive, isHost, locallyPaused,
    playerReady, playing, progress?.currentTime, progress?.playlistIndex,
  ]);

  // Chủ bàn báo vị trí định kỳ để khách vào sau vẫn bám đúng bài.
  useEffect(() => {
    if (!enabled || !isHost || !playerReady || !currentItem || globalActive) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || Date.now() - lastReportRef.current < 4500) return;
      lastReportRef.current = Date.now();
      const current = readPlayerProgress(player);
      void control("report", {
        positionSeconds: current.currentTime,
        playing: current.state === 1,
        currentVideoId: current.videoId,
        currentTitle: current.title,
        currentChannel: current.channelName,
        playlistIndex: current.playlistIndex,
        durationSeconds: current.duration || null,
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [control, currentItem, enabled, globalActive, isHost, playerReady]);

  const miniFrame = frameMode === "mini" && !panelOpen;
  useEscapeToMini(panelOpen || expanded, useCallback(() => {
    setPanelOpen(false);
    setExpanded(false);
    setFrameMode("mini");
  }, [setFrameMode]));
  const turnOffLocal = useCallback(() => {
    playerRef.current?.pauseVideo();
    setPlaying(false);
    setEnabled(false);
    setPanelOpen(false);
    setExpanded(false);
    setFrameMode("off");
    setSyncLabel("Bạn đã tắt nhạc cùng bàn trên máy này — nhạc chung của bàn không đổi");
  }, [setFrameMode]);

  if (!seated) {
    return (
      <section aria-label="Nhạc cùng bàn" className="px-panel mt-3 flex flex-wrap items-center gap-3 p-3">
        <span className="grid h-11 w-11 place-items-center rounded-full bg-red-600 text-white"><Music size={21} /></span>
        <div className="min-w-52 flex-1">
          <h3 className="font-black text-amber-50">Nhạc cùng bàn</h3>
          <p className="text-sm text-amber-100/75">Ngồi vào một ghế trống để mở nhạc chung của bàn. Trong lúc chờ, nghe nhạc lo-fi/YouTube của bạn ngay:</p>
        </div>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("gqn-open-music"))}
          className="px-btn flex items-center gap-2 bg-red-600 px-4 py-3 text-white">
          <Play size={18} /> Mở nhạc ngay
        </button>
      </section>
    );
  }

  const nowTitle = progress?.title || data?.currentTitle || currentItem?.title || "Chưa có nhạc chung";
  const nowChannel = progress?.channelName || data?.currentChannel || currentItem?.channelName || "Chủ bàn chưa chọn playlist";
  const selectedOwnPlaylist = library?.playlists.find((candidate) => candidate.id === selectedOwnPlaylistId)
    ?? library?.playlists[0] ?? null;

  const runBusy = async (label: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    setError("");
    try { await action(); } finally { setBusy(""); }
  };

  return (
    <section aria-label="Nhạc YouTube cùng bàn" className="px-panel mt-3 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-3 py-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-red-600 text-white">
          <Music size={21} />
        </span>
        <div className="min-w-52 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="font-black text-amber-50">Nhạc YouTube cùng bàn</h3>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
              isHost ? "bg-amber-400 text-amber-950" : "bg-sky-800 text-sky-100"
            }`}>
              {isHost ? "BẠN LÀ CHỦ BÀN" : "KHÁCH NGHE CÙNG"}
            </span>
            {data?.shuffle && <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-black text-white">TRỘN BÀI</span>}
            {data?.repeatMode !== "off" && data?.repeatMode && (
              <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-black text-white">
                {data.repeatMode === "one" ? "LẶP 1 BÀI" : "LẶP PLAYLIST"}
              </span>
            )}
          </div>
          <div className="mt-0.5 line-clamp-1 text-sm font-extrabold text-amber-100">{nowTitle}</div>
          <div className="truncate text-xs text-amber-100/65">
            {nowChannel}{playlist ? ` · ${playlist.name}` : ""}
          </div>
          <div role="status" className="mt-1 flex items-center gap-1.5 text-xs font-bold text-sky-200">
            <Radio size={14} /> {enabled ? syncLabel : "Bấm “Bật nhạc cùng bàn” để trình duyệt cho phép phát tiếng"}
          </div>
        </div>
        {!enabled && globalActive ? (
          <span role="status" className="flex items-center gap-2 rounded-xl bg-purple-950/70 px-3 py-2.5 text-sm font-bold text-purple-100 ring-1 ring-purple-300/35">
            <Radio size={16} /> Nhạc toàn game đang phát
          </span>
        ) : !enabled ? (
          <button type="button" disabled={!currentItem}
            onClick={() => {
              setEnabled(true);
              setFrameMode("expanded");
              setPanelOpen(true);
              setSyncLabel("Đang mở trình phát và đồng bộ với bàn…");
            }}
            className="px-btn flex items-center gap-2 bg-red-600 px-4 py-3 text-white disabled:opacity-40">
            <Play size={18} /> Bật nhạc cùng bàn
          </button>
        ) : (
          <button type="button" onClick={() => resync(true)}
            className="px-btn flex items-center gap-2 bg-sky-700 px-3 py-2.5 text-sm text-white">
            <RefreshCw size={16} /> Đồng bộ lại
          </button>
        )}
        <button type="button" aria-expanded={panelOpen}
          onClick={() => setPanelOpen((open) => !open)}
          className="px-btn flex items-center gap-2 bg-[#3a2c1e] px-3 py-2.5 text-sm text-amber-50">
          <ListMusic size={17} /> {panelOpen ? "Thu gọn" : isHost ? "Chọn nhạc" : "Hàng đợi"}
        </button>
      </div>

      {enabled && !miniFrame && (
        <div className="flex items-center justify-end px-3 pb-2">
          <FrameControls
            onMini={() => { setPanelOpen(false); setExpanded(false); setFrameMode("mini"); }}
            onOff={turnOffLocal}
          />
        </div>
      )}
      {enabled && miniFrame && (
        <div className="flex items-center justify-between gap-2 px-3 pb-2">
          <span className="text-[11px] font-bold text-amber-100/70">
            Nhạc bàn đang thu nhỏ · {playing ? "đang phát" : "đang dừng"}{muted ? " · tắt tiếng" : ""}
          </span>
          <span className="flex shrink-0 gap-1.5">
            <button type="button" aria-label="Mở lại khung nhạc cùng bàn"
              onClick={() => setFrameMode("expanded")}
              className="grid h-9 w-9 place-items-center rounded-full bg-amber-500 text-[#2a1a05]">
              <ChevronDown size={16} />
            </button>
            <button type="button" aria-label="Tắt nhạc cùng bàn trên máy này, thoát trình phát" title="Tắt nhạc trên máy này"
              onClick={turnOffLocal}
              className="grid h-10 w-10 place-items-center rounded-full bg-red-600 text-white shadow-lg ring-2 ring-red-200/70">
              <Power size={15} />
            </button>
          </span>
        </div>
      )}

      {globalActive && (
        <p role="status" className="mx-3 mb-3 flex items-start gap-2 rounded-xl bg-purple-950/70 px-3 py-2.5 text-sm font-bold text-purple-100 ring-1 ring-purple-300/35">
          <Radio size={17} className="mt-0.5 shrink-0" />
          <span>
            Đang phát nhạc toàn game của Admin{globalQuery.data?.currentTitle ? `: “${globalQuery.data.currentTitle}”` : ""}.
            Nhạc bàn tạm dừng, hàng đợi và yêu cầu bài vẫn giữ nguyên — chủ bàn vẫn chuẩn bị/sửa playlist được.
            Admin tắt nhạc toàn game là bàn tự phát lại.
          </span>
        </p>
      )}
      {musicQuery.isLoading && <p className="px-3 pb-3 text-sm text-amber-100/75">Đang tải nhạc của bàn…</p>}
      {data && !data.ok && (
        <p role="alert" className="mx-3 mb-3 rounded-xl bg-red-950/70 px-3 py-2 text-sm font-semibold text-red-100 ring-1 ring-red-300/35">
          {data.error}
        </p>
      )}
      {notice && <p role="status" className="mx-3 mb-3 rounded-xl bg-emerald-950/70 px-3 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-300/30">{notice}</p>}
      {error && <p role="alert" className="mx-3 mb-3 rounded-xl bg-red-950/70 px-3 py-2 text-sm font-semibold text-red-100 ring-1 ring-red-300/35">{error}</p>}

      {enabled && currentItem && data && (
        <div className="border-t border-amber-100/15">
          <YouTubePlayerView
            item={currentItem}
            loadKey={`${currentItem.id}:${data.currentVideoId ?? ""}:${data.playlistIndex ?? ""}`}
            autoplay={data.playing && !globalActive}
            startSeconds={expectedPosition()}
            playlistIndex={data.playlistIndex}
            volume={volume}
            muted={muted}
            expanded={expanded && !miniFrame}
            compact={miniFrame}
            playerRef={playerRef}
            onReady={(player) => {
              setPlayerReady(true);
              player.seekTo(expectedPosition(), true);
              if (data.playing && !globalActive) player.playVideo();
              else player.pauseVideo();
              setSyncLabel(data.playing ? "Đang nghe cùng vị trí với chủ bàn" : "Chủ bàn đang tạm dừng nhạc");
            }}
            onStateChange={(state, player) => {
              setPlaying(state === 1);
              if (state === 1) setAutoplayBlocked(false);
              const current = readPlayerProgress(player);
              setProgress(current);
              if (isHost && Date.now() > suppressStateSyncRef.current) {
                if (state === 1 || state === 2) {
                  void control("report", {
                    positionSeconds: current.currentTime,
                    playing: state === 1,
                    currentVideoId: current.videoId,
                    currentTitle: current.title,
                    currentChannel: current.channelName,
                    playlistIndex: current.playlistIndex,
                    durationSeconds: current.duration || null,
                  });
                }
              }
              if (!isHost && state === 2 && data.playing) {
                setLocallyPaused(true);
                setSyncLabel("Bạn đang tạm dừng trên máy này — bấm Đồng bộ lại để nghe cùng bàn");
              }
              if (state === 0) {
                if (isHost) void control("ended", { positionSeconds: current.duration });
                else setSyncLabel("Bài vừa kết thúc trên máy bạn, đang chờ chủ bàn chuyển bài…");
              }
            }}
            onError={(code) => {
              const messages: Record<number, string> = {
                2: "ID hoặc tham số YouTube không hợp lệ.",
                5: "Trình phát HTML5 của YouTube không phát được nội dung này.",
                100: "Video không tồn tại, đã bị xóa hoặc đang ở chế độ riêng tư.",
                101: "Chủ video không cho phép phát trong trình phát nhúng.",
                150: "Chủ video không cho phép phát trong trình phát nhúng.",
                153: "YouTube không nhận được thông tin nhận diện trang nhúng. Hãy tải lại trang rồi thử lại.",
              };
              const message = messages[code] ?? `YouTube báo lỗi ${code}; video có thể bị chặn vùng hoặc không cho nhúng.`;
              if (isHost) {
                setError(`Đã bỏ qua bài lỗi: ${message}`);
                void control("error", { errorCode: code });
              } else {
                setError(`Máy của bạn không phát được bài này: ${message} Chủ bàn vẫn điều khiển nhạc chung; bạn có thể tắt tiếng hoặc chờ bài tiếp theo.`);
                setSyncLabel("Bài hiện tại lỗi trên máy của bạn");
              }
            }}
            onProgress={setProgress}
            onAutoplayBlocked={() => {
              setPlaying(false);
              setAutoplayBlocked(true);
              setSyncLabel("Bị trình duyệt chặn tự phát — bấm nút Phát bên dưới");
            }}
          />
          <div className={`space-y-2 px-3 py-3 ${miniFrame ? "hidden" : ""}`}>
            {autoplayBlocked && (
              <button type="button" onClick={() => resync(true)}
                className="px-btn flex w-full items-center justify-center gap-2 bg-red-600 px-4 py-3 text-white">
                <Play size={18} /> Bấm để phát nhạc cùng bàn
              </button>
            )}
            {!playerReady && (
              <p role="status" className="text-xs font-bold text-amber-100/80">
                Đang tải YouTube…
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-amber-100/70">
                {isHost
                  ? "Bạn điều khiển nhạc cho cả bàn. Âm lượng bên dưới chỉ áp dụng trên máy của bạn."
                  : "Chủ bàn điều khiển bài/tua/trộn/lặp. Bạn chỉ chỉnh âm lượng hoặc tắt tiếng trên máy của mình."}
              </p>
              <button type="button" aria-label={expanded ? "Thu nhỏ trình phát" : "Mở rộng trình phát"}
                onClick={() => setExpanded((value) => !value)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25">
                {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
            </div>
            <MusicControls
              playing={playing}
              canControl={isHost && !globalActive}
              shuffle={data.shuffle}
              repeatMode={data.repeatMode}
              volume={volume}
              muted={muted}
              currentTime={progress?.currentTime ?? data.positionSeconds}
              duration={progress?.duration ?? data.durationSeconds ?? currentItem.durationSeconds ?? 0}
              onPlayPause={isHost ? () => {
                // Phát/dừng ngay trên máy chủ bàn trong cử chỉ bấm, rồi đồng bộ cho khách.
                if (playing) playerRef.current?.pauseVideo();
                else playerRef.current?.playVideo();
                setAutoplayBlocked(false);
                void control(playing ? "pause" : "play", {
                positionSeconds: progress?.currentTime ?? data.positionSeconds,
                currentVideoId: progress?.videoId ?? data.currentVideoId,
                currentTitle: progress?.title ?? data.currentTitle,
                currentChannel: progress?.channelName ?? data.currentChannel,
                playlistIndex: progress?.playlistIndex ?? data.playlistIndex,
                durationSeconds: progress?.duration || data.durationSeconds,
                });
              } : undefined}
              onPrevious={isHost ? () => {
                if (currentItem.kind === "playlist" && (progress?.playlistIndex ?? 0) > 0) {
                  playerRef.current?.previousVideo();
                  window.setTimeout(() => {
                    const current = playerRef.current ? readPlayerProgress(playerRef.current) : null;
                    if (current) void control("report", {
                      positionSeconds: current.currentTime,
                      playing: true,
                      currentVideoId: current.videoId,
                      currentTitle: current.title,
                      currentChannel: current.channelName,
                      playlistIndex: current.playlistIndex,
                      durationSeconds: current.duration || null,
                    });
                  }, 700);
                } else void control("previous");
              } : undefined}
              onNext={isHost ? () => {
                if (currentItem.kind === "playlist") {
                  playerRef.current?.nextVideo();
                  window.setTimeout(() => {
                    const current = playerRef.current ? readPlayerProgress(playerRef.current) : null;
                    if (current?.state === 0) void control("ended", { positionSeconds: current.duration });
                    else if (current) void control("report", {
                      positionSeconds: current.currentTime,
                      playing: true,
                      currentVideoId: current.videoId,
                      currentTitle: current.title,
                      currentChannel: current.channelName,
                      playlistIndex: current.playlistIndex,
                      durationSeconds: current.duration || null,
                    });
                  }, 800);
                } else void control("next");
              } : undefined}
              onSeek={isHost ? (seconds) => {
                playerRef.current?.seekTo(seconds, true);
                void control("seek", { positionSeconds: seconds, playing: data.playing });
              } : undefined}
              onShuffle={isHost ? () => void control("shuffle", { shuffle: !data.shuffle }) : undefined}
              onRepeat={isHost ? () => void control("repeat", {
                repeatMode: data.repeatMode === "off" ? "all" : data.repeatMode === "all" ? "one" : "off",
              }) : undefined}
              onVolume={setVolume}
              onMuted={setMuted}
              seekLabel={isHost ? "Tua nhạc chung của bàn" : "Vị trí nhạc chung (chỉ chủ bàn tua được)"}
            />
          </div>
        </div>
      )}

      {!currentItem && (
        <div className="mx-3 mb-3 rounded-2xl border border-dashed border-amber-200/30 bg-black/30 p-4 text-sm text-amber-100/85">
          {isHost
            ? "Bàn chưa có playlist nhạc. Mở “Chọn nhạc”, tạo playlist, dán link YouTube rồi chọn playlist cho cả bàn."
            : "Chủ bàn chưa chọn playlist nhạc. Bạn có thể gửi yêu cầu bài ở mục Hàng đợi để chủ bàn duyệt."}
        </div>
      )}

      {panelOpen && data && (
        <div className="space-y-4 border-t border-amber-100/15 px-3 py-4">
          {isHost && library && (
            <>
              <div className="rounded-2xl bg-black/30 p-3 ring-1 ring-amber-100/15">
                <h4 className="font-black text-amber-50">Playlist phát cho bàn này</h4>
                {library.playlists.length > 0 ? (
                  <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                    <select
                      aria-label="Chọn playlist của chủ bàn cho bàn"
                      value={selectedOwnPlaylist?.id ?? ""}
                      onChange={(event) => setSelectedOwnPlaylistId(Number(event.target.value) || null)}
                      className="w-full rounded-xl border border-amber-100/25 bg-[#2b2016] px-3 py-2.5 font-bold text-amber-50"
                    >
                      {library.playlists.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.name} · {candidate.items.length} mục
                        </option>
                      ))}
                    </select>
                    <button type="button" disabled={!!busy || !selectedOwnPlaylist}
                      onClick={() => void runBusy("set-playlist", async () => {
                        if (!selectedOwnPlaylist) return;
                        applySocialMusic(await api.setSocialTableMusicPlaylist({
                          token, code, playlistId: selectedOwnPlaylist.id,
                        }));
                        setEnabled(true);
                      })}
                      className="px-btn bg-red-600 px-4 py-2.5 text-white">
                      Dùng cho bàn
                    </button>
                    <button type="button" disabled={!!busy || !playlist}
                      onClick={() => void runBusy("clear-playlist", async () => {
                        applySocialMusic(await api.setSocialTableMusicPlaylist({
                          token, code, playlistId: null,
                        }));
                      })}
                      className="rounded-xl bg-black/50 px-3 py-2.5 text-sm font-bold text-amber-100 ring-1 ring-amber-100/25 disabled:opacity-40">
                      Gỡ khỏi bàn
                    </button>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-amber-100/75">
                    Bạn chưa có playlist. Tạo playlist ở phần dưới, dán link YouTube rồi bấm “Dùng cho bàn”.
                  </p>
                )}
                {playlist && !data.canEditPlaylist && (
                  <p role="status" className="mt-2 rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-100 ring-1 ring-amber-300/30">
                    Playlist hiện tại thuộc chủ bàn trước. Bạn vẫn điều khiển phát/dừng/chuyển bài;
                    muốn thêm/xóa/sắp xếp bài, hãy chọn một playlist của chính bạn cho bàn.
                  </p>
                )}
              </div>
              <PlaylistManager
                token={token}
                library={library}
                selectedPlaylistId={selectedOwnPlaylist?.id ?? null}
                onSelectPlaylist={setSelectedOwnPlaylistId}
                activeItemId={data.canEditPlaylist ? currentItem?.id ?? null : null}
                heading="Playlist của chủ bàn"
                onPlayItem={(candidatePlaylist, item) => void runBusy(`play-${item.id}`, async () => {
                  if (playlist?.id !== candidatePlaylist.id) {
                    const selected = applySocialMusic(await api.setSocialTableMusicPlaylist({
                      token, code, playlistId: candidatePlaylist.id,
                    }));
                    if (!selected.ok) return;
                  }
                  setEnabled(true);
                  await control("select", { itemId: item.id, playing: true, positionSeconds: 0 });
                })}
              />
            </>
          )}

          {!isHost && playlist && (
            <div>
              <h4 className="mb-2 flex items-center gap-2 font-black text-amber-50">
                <ListMusic size={19} className="text-amber-400" /> Hàng đợi chủ bàn đang phát
              </h4>
              <MusicQueueList
                items={playlist.items}
                activeItemId={currentItem?.id ?? null}
                canEdit={false}
                canPlay={false}
              />
            </div>
          )}

          <div className="rounded-2xl bg-black/30 p-3 ring-1 ring-amber-100/15">
            <h4 className="font-black text-amber-50">
              {isHost ? "Yêu cầu bài từ khách" : "Yêu cầu một bài cho chủ bàn"}
            </h4>
            {!isHost && (
              <form className="mt-2" onSubmit={(event) => {
                event.preventDefault();
                if (!requestInput.trim()) {
                  setError("Dán link YouTube của bài bạn muốn yêu cầu trước nhé.");
                  return;
                }
                void runBusy("request", async () => {
                  const next = applySocialMusic(await api.requestSocialTableMusic({
                    token, code, input: requestInput.trim(),
                  }));
                  if (next.ok) setRequestInput("");
                });
              }}>
                <label htmlFor="social-music-request" className="text-sm font-bold">
                  Link video/playlist YouTube
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="social-music-request"
                    aria-label="Link video hoặc playlist YouTube yêu cầu"
                    {...FIELDS.requestSocialTableMusic.input}
                    value={requestInput}
                    onChange={(event) => setRequestInput(event.target.value)}
                    placeholder="youtube.com/watch?v=… hoặc youtu.be/…"
                    className="min-w-0 flex-1 rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50 placeholder:text-amber-100/40"
                  />
                  <button type="submit" disabled={!!busy}
                    className="px-btn shrink-0 bg-sky-700 px-4 py-2.5 text-white">
                    Gửi yêu cầu
                  </button>
                </div>
                <p className="mt-1 text-xs text-amber-100/65">
                  Bài chỉ vào hàng đợi khi chủ bàn duyệt. Bạn không điều khiển nhạc chung được.
                </p>
              </form>
            )}
            {data.requests.length === 0 ? (
              <p className="mt-2 text-sm text-amber-100/70">Chưa có yêu cầu bài nào đang chờ duyệt.</p>
            ) : (
              <ul className="mt-3 space-y-2" aria-label="Yêu cầu bài đang chờ duyệt">
                {data.requests.map((request) => (
                  <li key={request.id} className="flex items-center gap-2 rounded-2xl border border-amber-100/15 bg-black/35 p-2">
                    {request.thumbnailUrl ? (
                      <img src={request.thumbnailUrl} alt={`Ảnh bìa ${request.title}`}
                        className="h-14 w-24 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="grid h-14 w-24 shrink-0 place-items-center rounded-lg bg-black/50 text-amber-300" aria-hidden="true">
                        {request.kind === "playlist" ? <ListVideo size={24} /> : <Video size={24} />}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-sm font-extrabold text-amber-50">{request.title}</div>
                      <div className="truncate text-xs text-amber-100/65">
                        {request.channelName || "YouTube"} · {request.displayName} yêu cầu{request.mine ? " (bạn)" : ""}
                      </div>
                    </div>
                    {isHost && (
                      <div className="flex shrink-0 gap-1.5">
                        <button type="button" disabled={!!busy}
                          aria-label={`Duyệt bài ${request.title}`}
                          onClick={() => void runBusy(`accept-${request.id}`, async () => {
                            applySocialMusic(await api.resolveSocialTableMusicRequest({
                              token, code, requestId: request.id, decision: "accept",
                              playlistId: data.canEditPlaylist ? playlist?.id : selectedOwnPlaylist?.id,
                            }));
                          })}
                          className="flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-bold text-white">
                          <Check size={16} /> Duyệt
                        </button>
                        <button type="button" disabled={!!busy}
                          aria-label={`Từ chối bài ${request.title}`}
                          onClick={() => void runBusy(`reject-${request.id}`, async () => {
                            applySocialMusic(await api.resolveSocialTableMusicRequest({
                              token, code, requestId: request.id, decision: "reject",
                            }));
                          })}
                          className="grid h-11 w-11 place-items-center rounded-xl bg-red-950/80 text-red-200 ring-1 ring-red-300/30">
                          <X size={17} />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="rounded-xl bg-sky-950/45 px-3 py-2 text-xs leading-relaxed text-sky-100 ring-1 ring-sky-300/25">
            Nhạc phát trực tiếp bằng trình phát YouTube chính thức, không tải xuống hay tách audio.
            Khả năng phát phụ thuộc YouTube, quyền nhúng, vùng và trạng thái video. Mỗi người có thể tắt tiếng trên máy của mình mà không ảnh hưởng cả bàn.
          </p>
        </div>
      )}
    </section>
  );
}

/* ---------- Nhạc toàn game của Admin: thanh phát cho mọi người chơi ---------- */

const GLOBAL_ENABLED_KEY = "gqn-global-music-enabled";
const GLOBAL_VOLUME_KEY = "gqn-global-music-volume";
const GLOBAL_MUTED_KEY = "gqn-global-music-muted";
const GLOBAL_PREFS_EVENT = "gqn-global-music-prefs";

function readGlobalPrefs(): { volume: number; muted: boolean } {
  try {
    const volume = Number(localStorage.getItem(GLOBAL_VOLUME_KEY));
    return {
      volume: Number.isFinite(volume) && volume >= 0 && volume <= 100 ? volume : 70,
      muted: localStorage.getItem(GLOBAL_MUTED_KEY) === "1",
    };
  } catch {
    return { volume: 70, muted: false };
  }
}

function writeGlobalPrefs(volume: number, muted: boolean) {
  try {
    localStorage.setItem(GLOBAL_VOLUME_KEY, String(volume));
    localStorage.setItem(GLOBAL_MUTED_KEY, muted ? "1" : "0");
  } catch { /* trình duyệt chặn lưu trữ */ }
  window.dispatchEvent(new CustomEvent(GLOBAL_PREFS_EVENT, { detail: { volume, muted } }));
}

function useGlobalPrefs(): {
  volume: number; muted: boolean;
  setVolume: (volume: number) => void; setMuted: (muted: boolean) => void;
} {
  const [prefs, setPrefs] = useState(readGlobalPrefs);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  useEffect(() => {
    const onPrefs = (event: Event) => {
      const detail = (event as CustomEvent<{ volume: number; muted: boolean }>).detail;
      if (detail) {
        prefsRef.current = detail;
        setPrefs(detail);
      }
    };
    window.addEventListener(GLOBAL_PREFS_EVENT, onPrefs);
    return () => window.removeEventListener(GLOBAL_PREFS_EVENT, onPrefs);
  }, []);
  return {
    volume: prefs.volume,
    muted: prefs.muted,
    setVolume: (volume) => {
      const next = { volume, muted: prefsRef.current.muted };
      prefsRef.current = next;
      setPrefs(next);
      writeGlobalPrefs(next.volume, next.muted);
    },
    setMuted: (muted) => {
      const next = { volume: prefsRef.current.volume, muted };
      prefsRef.current = next;
      setPrefs(next);
      writeGlobalPrefs(next.volume, next.muted);
    },
  };
}

export function GlobalMusicBar({
  token, masterEnabled, onEnableMaster, onStateChange,
}: {
  token: string;
  masterEnabled: boolean;
  onEnableMaster: () => void;
  onStateChange?: (active: boolean, source: "off" | "builtin" | "youtube") => void;
  placement?: "game" | "admin";
}) {
  const queryClient = useQueryClient();
  const globalQuery = useQuery({
    queryKey: ["global-music", token],
    queryFn: () => api.getGlobalMusic({ token }),
    refetchInterval: 3000,
  });
  const data = globalQuery.data;
  const active = !!data?.ok && data.source !== "off";
  const currentItem = data?.currentItem ?? null;
  const { volume, muted, setVolume, setMuted } = useGlobalPrefs();
  const [enabled, setEnabled] = useState<boolean>(() => {
    try { return localStorage.getItem(GLOBAL_ENABLED_KEY) === "1"; } catch { return false; }
  });
  const [expanded, setExpanded] = useState(false);
  const { mode: frameMode, setMode: setFrameMode } = useFrameMode("gqn-frame-global");
  const [playing, setPlaying] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [progress, setProgress] = useState<PlayerProgress | null>(null);
  const [locallyPaused, setLocallyPaused] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [syncLabel, setSyncLabel] = useState("Bấm Phát để nghe cùng mọi người");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const playerRef = useRef<YouTubePlayer | null>(null);
  const receivedAtRef = useRef(Date.now());
  const lastItemIdRef = useRef<number | null>(null);
  const lastRevisionRef = useRef(0);
  const reportedRef = useRef<Set<string>>(new Set());
  const wasBuiltinRef = useRef(false);
  const lastReportRef = useRef(0);

  useEffect(() => {
    onStateChange?.(active, data?.source ?? "off");
  }, [active, data?.source, onStateChange]);

  useEffect(() => {
    if (!data) return;
    receivedAtRef.current = Date.now();
    if (data.revision !== lastRevisionRef.current) {
      const first = lastRevisionRef.current === 0;
      lastRevisionRef.current = data.revision;
      if (!first && data.notice) setNotice(data.notice);
    }
  }, [data]);

  const expectedPosition = useCallback(() => {
    if (!data) return 0;
    const elapsed = data.playing ? Math.max(0, (Date.now() - receivedAtRef.current) / 1000) : 0;
    return Math.max(0, data.positionSeconds + elapsed);
  }, [data]);

  const applyGlobal = useCallback((next: GlobalMusic) => {
    queryClient.setQueryData(["global-music", token], next);
    if (next.ok) {
      if (next.notice) setNotice(next.notice);
    } else if (next.error) {
      setError(next.error);
    }
    return next;
  }, [queryClient, token]);

  const resync = useCallback(() => {
    setLocallyPaused(false);
    setNeedsTap(false);
    setError("");
    const player = playerRef.current;
    if (!data || data.source !== "youtube" || !currentItem) {
      setSyncLabel(data?.source === "builtin"
        ? "Đang phát lo-fi toàn game"
        : "Đang đồng bộ nhạc toàn game…");
      return;
    }
    if (!player || !playerReady) {
      setSyncLabel("Đang đồng bộ…");
      return;
    }
    const target = expectedPosition();
    if (currentItem.kind === "playlist" && data.playlistIndex !== null
      && progress?.playlistIndex !== null && progress?.playlistIndex !== undefined
      && progress.playlistIndex !== data.playlistIndex) {
      player.playVideoAt(data.playlistIndex);
      window.setTimeout(() => player.seekTo(target, true), 450);
    } else {
      player.seekTo(target, true);
    }
    if (data.playing && masterEnabled) player.playVideo();
    else player.pauseVideo();
    setSyncLabel("Đã đồng bộ với Admin");
  }, [currentItem, data, expectedPosition, masterEnabled, playerReady, progress?.playlistIndex]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent(expanded ? "gqn-music-frame-open" : "gqn-music-closed"));
  }, [expanded]);

  const enable = useCallback(() => {
    onEnableMaster();
    setEnabled(true);
    setFrameMode("mini");
    setNeedsTap(false);
    try { localStorage.setItem(GLOBAL_ENABLED_KEY, "1"); } catch { /* bỏ qua */ }
    if (data?.source === "builtin" && data.playing && !muted) {
      setMusicVolume(volume);
      setMusicOn(true);
    }
    window.setTimeout(() => resync(), 60);
  }, [data?.playing, data?.source, muted, onEnableMaster, resync, setFrameMode, volume]);

  const disableLocal = useCallback(() => {
    setEnabled(false);
    setExpanded(false);
    setFrameMode("off");
    try { localStorage.setItem(GLOBAL_ENABLED_KEY, "0"); } catch { /* bỏ qua */ }
    playerRef.current?.pauseVideo();
    if (wasBuiltinRef.current) { stopMusic(); wasBuiltinRef.current = false; }
    setSyncLabel("Đã tắt trên máy này");
  }, [setFrameMode]);
  useEscapeToMini(expanded, useCallback(() => {
    setExpanded(false);
    setFrameMode("mini");
  }, [setFrameMode]));

  // Nhạc lo-fi toàn game: sinh trực tiếp trên từng máy, tôn trọng mute/âm lượng local.
  useEffect(() => {
    if (active && data?.source === "builtin") {
      if (enabled && masterEnabled && data.playing && !muted) {
        setMusicVolume(volume);
        setMusicOn(true);
        wasBuiltinRef.current = true;
        setSyncLabel("Đang phát lo-fi toàn game");
      } else {
        stopMusic();
        wasBuiltinRef.current = false;
        if (enabled) {
          setSyncLabel(!masterEnabled
            ? "Nhạc game đang tắt"
            : muted ? "Đang tắt tiếng" : "Admin đang tạm dừng");
        }
      }
    } else if (wasBuiltinRef.current) {
      stopMusic();
      wasBuiltinRef.current = false;
    }
  }, [active, data?.playing, data?.source, enabled, masterEnabled, muted, volume]);

  useEffect(() => () => {
    if (wasBuiltinRef.current) stopMusic();
  }, []);

  // Đồng bộ YouTube toàn game sau khi đã bấm bật một lần.
  useEffect(() => {
    if (!enabled || !playerReady || !data || data.source !== "youtube" || !currentItem) return;
    const player = playerRef.current;
    if (!player) return;
    const itemChanged = lastItemIdRef.current !== currentItem.id;
    lastItemIdRef.current = currentItem.id;
    if (itemChanged) {
      setLocallyPaused(false);
      setSyncLabel("Đang đồng bộ bài mới…");
      return;
    }
    if (!masterEnabled) {
      player.pauseVideo();
      setSyncLabel("Nhạc game đang tắt");
      return;
    }
    if (locallyPaused) {
      setSyncLabel("Bạn đang tạm dừng — bấm Đồng bộ lại");
      return;
    }
    const target = expectedPosition();
    const local = progress?.currentTime ?? 0;
    const drift = Math.abs(local - target);
    if (currentItem.kind === "playlist" && data.playlistIndex !== null
      && progress?.playlistIndex !== null && progress?.playlistIndex !== undefined
      && progress.playlistIndex !== data.playlistIndex) {
      player.playVideoAt(data.playlistIndex);
      window.setTimeout(() => player.seekTo(target, true), 450);
      setSyncLabel("Đang đồng bộ…");
      return;
    }
    if (drift > 3.5 && (data.playing || drift > 6)) {
      player.seekTo(target, true);
      setSyncLabel("Đã đồng bộ lại vị trí");
    } else {
      setSyncLabel(data.playing
        ? "Đang nghe cùng toàn game"
        : "Admin đang tạm dừng");
    }
    if (data.playing && !playing) player.playVideo();
    if (!data.playing && playing) player.pauseVideo();
  }, [
    currentItem, data, enabled, expectedPosition, locallyPaused, masterEnabled,
    playerReady, playing, progress?.currentTime, progress?.playlistIndex,
  ]);

  // Máy của admin báo vị trí định kỳ (chỉ khi đang phát thật) cho người vào sau.
  useEffect(() => {
    if (!enabled || !data?.isAdmin || !playerReady || data.source !== "youtube"
      || !currentItem || !data.playing) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || Date.now() - lastReportRef.current < 4500) return;
      const current = readPlayerProgress(player);
      if (current.state !== 1) return;
      lastReportRef.current = Date.now();
      void api.adminGlobalMusicControl({
        token, action: "report", itemId: currentItem.id,
        positionSeconds: current.currentTime,
        currentVideoId: current.videoId,
        currentTitle: current.title,
        currentChannel: current.channelName,
        playlistIndex: current.playlistIndex,
        durationSeconds: current.duration || null,
      }).then(applyGlobal).catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [applyGlobal, currentItem, data?.isAdmin, data?.playing, data?.source, enabled, playerReady, token]);

  if (!data?.ok || !active) return null;

  const title = data.source === "builtin"
    ? "Lo-fi đêm Sài Gòn"
    : progress?.title || data.currentTitle || currentItem?.title || "Admin chưa chọn bài";
  const subtitle = data.source === "builtin"
    ? "Nhạc toàn game · Admin"
    : `${progress?.channelName || data.currentChannel || currentItem?.channelName || "YouTube"} · Toàn game`;
  const thumbnail = data.currentThumbnailUrl ?? currentItem?.thumbnailUrl ?? null;
  const pillPlaying = enabled && !needsTap && (data.source === "builtin" ? data.playing && !muted : playing);
  const iconBtn = "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-purple-300/30";

  const togglePlay = () => {
    if (!enabled || needsTap) { enable(); return; }
    if (data.source === "youtube") {
      if (playing) { playerRef.current?.pauseVideo(); setLocallyPaused(true); }
      else resync();
    } else if (muted) {
      setMuted(false);
    } else {
      setMuted(true);
    }
  };

  const reportPlayback = (event: "ended" | "error", errorCode?: number) => {
    if (!currentItem) return;
    const key = `${data.revision}:${event}`;
    if (reportedRef.current.has(key)) return;
    reportedRef.current.add(key);
    void api.reportGlobalMusicPlayback({
      token, itemId: currentItem.id, revision: data.revision, event, errorCode,
    }).then(applyGlobal).catch(() => undefined);
  };

  if (frameMode === "off" && !enabled && !expanded) {
    return (
      <button type="button" onClick={enable}
        aria-label="Mở lại nhạc toàn game"
        className="fixed right-2 top-[112px] z-[60] grid h-10 w-10 place-items-center rounded-full border border-purple-300/40 bg-[#170f24]/97 text-purple-100 shadow-2xl backdrop-blur-md sm:top-[76px]">
        <Music size={17} />
      </button>
    );
  }

  return (
    <section
      aria-label="Nhạc toàn game của Admin"
      className={`fixed right-2 top-[112px] z-[60] overflow-y-auto border border-purple-300/40 bg-[#170f24]/97 shadow-2xl backdrop-blur-md sm:top-[76px] ${
        expanded
          ? "max-h-[55dvh] w-[min(360px,calc(100vw-16px))] rounded-3xl sm:max-h-[calc(100dvh-170px)]"
          : "w-[min(336px,calc(100vw-16px))] rounded-[20px]"
      }`}
    >
      {/* Viên nhạc duy nhất khi Admin phát toàn game */}
      <div className="sticky top-0 z-10 flex h-11 items-center gap-1.5 bg-[#170f24]/97 pl-1.5 pr-1">
        {thumbnail ? (
          <img src={thumbnail} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
        ) : (
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-white ${pillPlaying ? "bg-purple-600" : "bg-zinc-700"}`} aria-hidden="true">
            <Radio size={15} />
          </span>
        )}
        <button type="button" aria-expanded={expanded}
          aria-label={expanded ? "Thu gọn khung nhạc toàn game" : `Mở khung nhạc toàn game: ${title}`}
          onClick={() => setExpanded((v) => !v)}
          className="min-w-0 flex-1 text-left">
          <span className="block truncate text-xs font-extrabold leading-tight text-amber-50">{title}</span>
          {expanded && (
            <span className="block truncate text-[10px] font-semibold leading-tight text-purple-200/70">{subtitle}</span>
          )}
        </button>
        <button type="button" onClick={togglePlay}
          aria-label={!enabled || needsTap ? "Bật nhạc toàn game" : pillPlaying ? "Tạm dừng nhạc toàn game trên máy này" : "Phát nhạc toàn game"}
          className={iconBtn}>
          {pillPlaying ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button type="button" aria-pressed={muted}
          aria-label={muted ? "Bật tiếng nhạc toàn game trên máy của bạn" : "Tắt tiếng nhạc toàn game trên máy của bạn"}
          onClick={() => setMuted(!muted)} className={iconBtn}>
          {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
        <button type="button" aria-expanded={expanded}
          aria-label={expanded ? "Thu gọn khung nhạc toàn game (nhạc vẫn phát)" : "Mở rộng khung nhạc toàn game"}
          onClick={() => setExpanded((v) => !v)}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-500 text-[#2a1a05]">
          {expanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </button>
        <button type="button" onClick={disableLocal} title="Tắt nhạc và đóng khung"
          aria-label="Tắt nhạc và đóng khung"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-600 text-white shadow-lg ring-2 ring-red-200/70">
          <X size={15} />
        </button>
      </div>

      {enabled && !needsTap && data.source === "youtube" && currentItem && (
        <YouTubePlayerView
          item={currentItem}
          loadKey={`${currentItem.id}`}
          autoplay={data.playing && masterEnabled}
          startSeconds={expectedPosition()}
          playlistIndex={data.playlistIndex}
          volume={volume}
          muted={muted || !masterEnabled}
          expanded={expanded}
          compact={!expanded}
          playerRef={playerRef}
          onClose={disableLocal}
          onReady={(player) => {
            setPlayerReady(true);
            player.seekTo(expectedPosition(), true);
            if (data.playing && masterEnabled) player.playVideo();
            else player.pauseVideo();
          }}
          onStateChange={(state, player) => {
            setPlaying(state === 1);
            setProgress(readPlayerProgress(player));
            if (state === 1) setNeedsTap(false);
            if (state === 2 && data.playing && masterEnabled) setLocallyPaused(true);
            if (state === 0) reportPlayback("ended");
          }}
          onError={(code) => {
            const messages: Record<number, string> = {
              2: "ID hoặc tham số YouTube không hợp lệ.",
              5: "Trình phát HTML5 của YouTube không phát được nội dung này.",
              100: "Video không tồn tại, đã bị xóa hoặc đang ở chế độ riêng tư.",
              101: "Chủ video không cho phép phát trong trình phát nhúng.",
              150: "Chủ video không cho phép phát trong trình phát nhúng.",
              153: "YouTube không nhận được thông tin nhận diện trang nhúng. Hãy tải lại trang rồi thử lại.",
            };
            const message = messages[code] ?? `YouTube báo lỗi ${code}; video có thể bị chặn vùng hoặc không cho nhúng.`;
            setError(code === 5 || code === 153
              ? `Lỗi trình phát tạm thời: ${message}`
              : `Bài này không phát được, đang bỏ qua: ${message}`);
            reportPlayback("error", code);
          }}
          onProgress={setProgress}
          onAutoplayBlocked={() => {
            setPlaying(false);
            setNeedsTap(true);
            setSyncLabel("Trình duyệt chặn tự phát — bấm Phát");
          }}
        />
      )}

      {expanded && (
        <div className="space-y-2 px-3 py-2.5">
          {data.announcement && (
            <p role="status" className="flex items-center gap-1.5 truncate text-xs font-bold text-purple-100">
              <Megaphone size={14} className="shrink-0" /> {data.announcement}
            </p>
          )}
          {(!enabled || needsTap) ? (
            <button type="button" onClick={enable}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-purple-600 px-4 py-2.5 text-sm font-black text-white">
              <Play size={16} /> Bật nhạc toàn game
            </button>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <span role="status" className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-xs font-bold text-purple-200">
                  <Radio size={14} className="shrink-0" /> {syncLabel}
                </span>
                <button type="button" onClick={resync} aria-label="Đồng bộ lại nhạc toàn game"
                  className="flex shrink-0 items-center gap-1 rounded-full bg-purple-700 px-2.5 py-2 text-[11px] font-black text-white">
                  <RefreshCw size={13} /> Đồng bộ
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input type="range" aria-label="Âm lượng nhạc toàn game trên máy của bạn"
                  min={0} max={100} step={1} value={muted ? 0 : volume}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setVolume(next);
                    if (next > 0 && muted) setMuted(false);
                  }}
                  className="min-w-0 flex-1 accent-purple-400" />
                <span className="w-9 shrink-0 text-xs font-black tabular-nums text-amber-100">{muted ? 0 : volume}%</span>
              </div>
              {!masterEnabled && (
                <button type="button" onClick={onEnableMaster}
                  className="w-full rounded-full bg-amber-500 px-3 py-2 text-xs font-black text-[#2a1a05]">
                  Bật nhạc game
                </button>
              )}
              <details className="rounded-2xl bg-black/35 ring-1 ring-purple-300/20">
                <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-2.5 text-xs font-black text-amber-50">
                  <MoreHorizontal size={15} /> Thêm
                </summary>
                <div className="flex items-center justify-between gap-2 px-3 pb-3">
                  <span className="text-[11px] font-semibold text-amber-100/70">
                    {data.updatedByUsername ? `Admin ${data.updatedByUsername} điều khiển` : "Admin điều khiển"}
                    {data.shuffle ? " · trộn bài" : ""}
                    {data.repeatMode !== "off" ? " · lặp" : ""}
                  </span>
                  <FrameControls
                    onMini={() => { setExpanded(false); setFrameMode("mini"); }}
                    onOff={disableLocal}
                  />
                </div>
              </details>
            </>
          )}
          {(notice || error) && (
            <div className="space-y-1">
              {notice && <p role="status" className="truncate text-xs font-semibold text-amber-100/85">{notice}</p>}
              {error && <p role="alert" className="text-xs font-semibold text-red-200">{error}</p>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------- Admin: điều khiển nhạc toàn game ---------- */

export function AdminGlobalMusicPanel({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const globalQuery = useQuery({
    queryKey: ["global-music", token],
    queryFn: () => api.getGlobalMusic({ token }),
    refetchInterval: 3000,
  });
  const libraryQuery = useQuery({
    queryKey: ["music-library", token],
    queryFn: () => api.getMusicLibrary({ token }),
    refetchInterval: 30000,
  });
  const data = globalQuery.data;
  const library = libraryQuery.data;
  const { volume, muted, setVolume, setMuted } = useGlobalPrefs();
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<number | null>(null);
  const [announcementDraft, setAnnouncementDraft] = useState("");
  const announcementDirtyRef = useRef(false);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [, setTick] = useState(0);
  const receivedAtRef = useRef(Date.now());

  useEffect(() => {
    receivedAtRef.current = Date.now();
    if (data && !announcementDirtyRef.current) setAnnouncementDraft(data.announcement);
  }, [data]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (selectedPlaylistId === null && data) {
      setSelectedPlaylistId(data.playlistId ?? data.playlists[0]?.id ?? null);
    }
  }, [data, selectedPlaylistId]);

  const applyGlobal = useCallback((next: GlobalMusic) => {
    queryClient.setQueryData(["global-music", token], next);
    if (next.ok) {
      setError("");
      if (next.notice) setNotice(next.notice);
    } else {
      setError(next.error ?? "Thao tác nhạc toàn game chưa thực hiện được.");
    }
    return next;
  }, [queryClient, token]);

  const control = useCallback(async (
    action: Parameters<typeof api.adminGlobalMusicControl>[0]["action"],
    patch: Omit<Parameters<typeof api.adminGlobalMusicControl>[0], "token" | "action"> = {},
  ) => {
    setBusy(action);
    try {
      return applyGlobal(await api.adminGlobalMusicControl({ token, action, ...patch }));
    } catch {
      setError("Không gửi được lệnh nhạc toàn game tới máy chủ.");
      return null;
    } finally {
      setBusy("");
    }
  }, [applyGlobal, token]);

  const playlistOp = useCallback(async (
    op: Parameters<typeof api.adminGlobalPlaylistAction>[0]["op"],
    patch: Omit<Parameters<typeof api.adminGlobalPlaylistAction>[0], "token" | "op"> = {},
  ) => {
    try {
      return applyGlobal(await api.adminGlobalPlaylistAction({ token, op, ...patch }));
    } catch {
      setError("Không gửi được thao tác playlist toàn game tới máy chủ.");
      return {
        ok: false, error: "Không kết nối được máy chủ.", notice: null,
        playlists: data?.playlists ?? [],
      } as GlobalMusic;
    }
  }, [applyGlobal, data?.playlists, token]);

  if (globalQuery.isLoading) {
    return <p className="mt-3 text-sm text-[var(--dim)]">Đang tải nhạc toàn game…</p>;
  }
  if (!data?.ok || !data.isAdmin) {
    return (
      <p role="alert" className="mt-3 rounded-xl bg-red-950/60 px-3 py-3 text-sm font-semibold text-red-200">
        {data?.error ?? "Chỉ admin mới xem và điều khiển được nhạc toàn game."}
      </p>
    );
  }

  const selectedPlaylist = data.playlists.find((playlist) => playlist.id === selectedPlaylistId)
    ?? data.playlists.find((playlist) => playlist.id === data.playlistId)
    ?? data.playlists[0] ?? null;
  const currentItem = data.currentItem;
  const position = data.positionSeconds
    + (data.playing ? Math.max(0, (Date.now() - receivedAtRef.current) / 1000) : 0);
  const duration = data.durationSeconds ?? currentItem?.durationSeconds ?? 0;
  const adapter: PlaylistAdapter = {
    create: async (name) => {
      const next = await playlistOp("create", { playlistName: name });
      const created = next.playlists[next.playlists.length - 1];
      if (next.ok && created) setSelectedPlaylistId(created.id);
      return next;
    },
    rename: (playlistId, name) => playlistOp("rename", { playlistId, playlistName: name }),
    add: (playlistId, input) => playlistOp("add", { playlistId, input }),
    move: (itemId, direction) => playlistOp("move", { itemId, direction }),
    remove: (itemId) => playlistOp("remove", { itemId }),
    reorder: (playlistId, orderedItemIds) => playlistOp("reorder", { playlistId, orderedItemIds }),
    clear: (playlistId) => playlistOp("clear", { playlistId }),
    delete: (playlistId) => playlistOp("delete", { playlistId }),
    apply: (next) => { if ("source" in next) applyGlobal(next as GlobalMusic); },
  };

  return (
    <section className="mt-3 space-y-3" aria-label="Nhạc toàn game của Admin">
      <div className="px-panel p-4">
        <h3 className="flex items-center gap-2 text-lg font-black">
          <Radio size={22} className="text-purple-300" /> Nhạc toàn game
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-amber-100/80">
          Khi bật, nhạc này đè nhạc bàn 8 ghế và nhạc chủ quán của mọi người chơi đã bật nhạc trên máy.
          Người chơi vẫn tắt tiếng/chỉnh âm lượng riêng được. Tắt đi, mỗi người tự trở lại nhạc của họ;
          hàng đợi bàn/chủ quán không bị xóa. Mọi thao tác đều ghi nhật ký admin.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-bold">
          <span className="rounded-full bg-purple-900/70 px-2.5 py-1 text-purple-100 ring-1 ring-purple-300/30">
            Nguồn: {data.source === "off" ? "Đang tắt" : data.source === "builtin" ? "Lo-fi có sẵn" : "YouTube"}
          </span>
          <span className="rounded-full bg-black/45 px-2.5 py-1 text-amber-100 ring-1 ring-amber-100/20">
            {data.playing ? "Đang phát" : "Tạm dừng"} · bản đồng bộ #{data.revision}
          </span>
          {data.updatedByUsername && (
            <span className="rounded-full bg-black/45 px-2.5 py-1 text-amber-100 ring-1 ring-amber-100/20">
              Cập nhật bởi Admin {data.updatedByUsername}
              {data.updatedAt ? ` · ${new Date(data.updatedAt).toLocaleTimeString("vi-VN")}` : ""}
            </span>
          )}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-3" role="group" aria-label="Chọn nguồn nhạc toàn game">
          <button type="button" disabled={!!busy} aria-pressed={data.source === "off"}
            onClick={() => void control("setSource", { source: "off" })}
            className={`px-btn px-3 py-3 text-sm ${data.source === "off" ? "bg-zinc-200 text-zinc-900" : "bg-[#2b2016] text-amber-50"}`}>
            Tắt nhạc toàn game
            <span className="block text-xs font-semibold opacity-75">Trả nhạc bàn/chủ quán</span>
          </button>
          <button type="button" disabled={!!busy} aria-pressed={data.source === "builtin"}
            onClick={() => void control("setSource", { source: "builtin", playing: true })}
            className={`px-btn px-3 py-3 text-sm ${data.source === "builtin" ? "bg-amber-500 text-[#2a1a05]" : "bg-[#2b2016] text-amber-50"}`}>
            Nhạc lo-fi có sẵn
            <span className="block text-xs font-semibold opacity-80">Đêm Sài Gòn cho toàn game</span>
          </button>
          <button type="button" disabled={!!busy} aria-pressed={data.source === "youtube"}
            onClick={() => void control("setSource", { source: "youtube", playing: true })}
            className={`px-btn px-3 py-3 text-sm ${data.source === "youtube" ? "bg-red-600 text-white" : "bg-[#2b2016] text-amber-50"}`}>
            YouTube
            <span className="block text-xs font-semibold opacity-80">Playlist toàn game bên dưới</span>
          </button>
        </div>

        <div className="mt-3">
          <label htmlFor="global-music-announcement" className="text-sm font-bold">
            Thông báo kèm nhạc toàn game (hiện trên thanh nhạc của mọi người chơi)
          </label>
          <div className="mt-1 flex flex-wrap gap-2">
            <input
              id="global-music-announcement"
              aria-label="Thông báo kèm nhạc toàn game"
              {...FIELDS.adminGlobalMusicControl.announcement}
              value={announcementDraft}
              onChange={(event) => {
                announcementDirtyRef.current = true;
                setAnnouncementDraft(event.target.value);
              }}
              placeholder="VD: Tối nay Admin mở nhạc lai rai cho toàn quán, mời cả nhà nghe chung!"
              className="min-w-56 flex-1 rounded-xl border border-purple-300/30 bg-black/35 px-3 py-2.5 text-amber-50 placeholder:text-amber-100/40"
            />
            <button type="button" disabled={!!busy}
              onClick={() => void control("announce", { announcement: announcementDraft.trim() })
                .then(() => { announcementDirtyRef.current = false; })}
              className="px-btn flex items-center gap-1.5 bg-purple-600 px-4 py-2.5 text-sm text-white">
              <Megaphone size={16} /> Lưu thông báo
            </button>
            {data.announcement && (
              <button type="button" disabled={!!busy}
                onClick={() => {
                  setAnnouncementDraft("");
                  announcementDirtyRef.current = false;
                  void control("announce", { announcement: "" });
                }}
                className="rounded-xl bg-black/50 px-3 py-2.5 text-sm font-bold text-amber-100 ring-1 ring-amber-100/25">
                Xóa thông báo
              </button>
            )}
          </div>
        </div>

        {notice && <p role="status" className="mt-3 rounded-xl bg-emerald-950/70 px-3 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-300/30">{notice}</p>}
        {error && <p role="alert" className="mt-3 rounded-xl bg-red-950/70 px-3 py-2 text-sm font-semibold text-red-100 ring-1 ring-red-300/35">{error}</p>}

        <div className="mt-4 rounded-2xl bg-black/30 p-3 ring-1 ring-purple-300/25">
          <div className="flex items-center gap-3">
            {data.currentThumbnailUrl || currentItem?.thumbnailUrl ? (
              <img src={data.currentThumbnailUrl ?? currentItem?.thumbnailUrl ?? ""}
                alt={`Ảnh bìa ${data.currentTitle ?? currentItem?.title ?? "nhạc toàn game"}`}
                className="h-14 w-24 shrink-0 rounded-lg object-cover" />
            ) : (
              <span className="grid h-14 w-24 shrink-0 place-items-center rounded-lg bg-purple-900/70 text-purple-200" aria-hidden="true">
                <Radio size={26} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-black uppercase tracking-wide text-purple-300">
                {data.source === "off" ? "Nhạc toàn game đang tắt"
                  : data.source === "builtin" ? "Đang phát lo-fi toàn game" : "Bài toàn game hiện tại"}
              </div>
              <div className="line-clamp-2 font-black text-amber-50">
                {data.source === "builtin" ? "Nhạc lo-fi đêm Sài Gòn"
                  : data.currentTitle ?? currentItem?.title ?? "Chưa chọn bài"}
              </div>
              <div className="truncate text-xs text-amber-100/65">
                {data.source === "builtin" ? "Nhạc có sẵn của game"
                  : `${data.currentChannel ?? currentItem?.channelName ?? "YouTube"}${data.playlistName ? ` · ${data.playlistName}` : ""}`}
              </div>
            </div>
          </div>
          <div className="mt-3">
            <MusicControls
              playing={data.playing}
              canControl={data.source !== "off" && !busy}
              shuffle={data.shuffle}
              repeatMode={data.repeatMode}
              volume={volume}
              muted={muted}
              currentTime={position}
              duration={duration}
              onPlayPause={() => void control(data.playing ? "pause" : "play", {
                positionSeconds: position,
              })}
              onPrevious={data.source === "youtube" ? () => void control("previous") : undefined}
              onNext={data.source === "youtube" ? () => void control("next") : undefined}
              onSeek={data.source === "youtube"
                ? (seconds) => void control("seek", { positionSeconds: seconds, playing: data.playing })
                : undefined}
              onShuffle={data.source === "youtube"
                ? () => void control("shuffle", { shuffle: !data.shuffle }) : undefined}
              onRepeat={data.source === "youtube"
                ? () => void control("repeat", {
                  repeatMode: data.repeatMode === "off" ? "all" : data.repeatMode === "all" ? "one" : "off",
                }) : undefined}
              onVolume={setVolume}
              onMuted={setMuted}
              seekLabel="Tua nhạc toàn game cho mọi người"
            />
            <p className="mt-1 text-center text-xs text-amber-100/60">
              Âm lượng/tắt tiếng ở đây chỉ áp dụng trên máy của bạn.
              Phát/dừng/tua/chuyển bài áp dụng cho toàn game.
              Muốn nghe trên máy này, bấm “Bật nhạc toàn game” ở thanh nhạc góc màn hình.
            </p>
          </div>
        </div>
      </div>

      <div className="px-panel p-4">
        <h3 className="font-black text-amber-50">Playlist phát cho toàn game</h3>
        {data.playlists.length > 0 ? (
          <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <select
              aria-label="Chọn playlist toàn game"
              value={selectedPlaylist?.id ?? ""}
              onChange={(event) => setSelectedPlaylistId(Number(event.target.value) || null)}
              className="w-full rounded-xl border border-purple-300/30 bg-[#2b2016] px-3 py-2.5 font-bold text-amber-50"
            >
              {data.playlists.map((playlist) => (
                <option key={playlist.id} value={playlist.id}>
                  {playlist.name} · {playlist.items.length} mục{playlist.id === data.playlistId ? " · đang chọn cho toàn game" : ""}
                </option>
              ))}
            </select>
            <button type="button" disabled={!!busy || !selectedPlaylist}
              onClick={() => selectedPlaylist && void control("setPlaylist", {
                playlistId: selectedPlaylist.id, playing: true,
              })}
              className="px-btn flex items-center justify-center gap-2 bg-red-600 px-4 py-2.5 text-white">
              <Play size={17} /> Phát cho toàn game
            </button>
            <button type="button" disabled={!!busy || !selectedPlaylist}
              onClick={() => selectedPlaylist && void control("setPlaylist", {
                playlistId: selectedPlaylist.id, playing: false,
              })}
              className="rounded-xl bg-black/50 px-3 py-2.5 text-sm font-bold text-amber-100 ring-1 ring-amber-100/25">
              Chọn, chưa phát
            </button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-amber-100/75">
            Chưa có playlist toàn game. Tạo playlist ở phần dưới, dán link YouTube rồi bấm “Phát cho toàn game”,
            hoặc sao chép một playlist của chính bạn thành playlist toàn game.
          </p>
        )}

        <div className="mt-4">
          <PlaylistManager
            token={token}
            library={{ playlists: data.playlists, limits: data.limits }}
            selectedPlaylistId={selectedPlaylist?.id ?? null}
            onSelectPlaylist={setSelectedPlaylistId}
            activeItemId={data.source === "youtube" ? currentItem?.id ?? null : null}
            heading="Playlist nhạc toàn game (mọi admin cùng quản lý)"
            adapter={adapter}
            onPlayItem={(playlist, item) => void control("select", {
              playlistId: playlist.id, itemId: item.id, playing: true, positionSeconds: 0,
            })}
          />
        </div>

        {library && library.playlists.length > 0 && (
          <div className="mt-4 rounded-2xl bg-black/30 p-3 ring-1 ring-amber-100/15">
            <h4 className="font-black text-amber-50">Playlist của chính bạn</h4>
            <p className="mt-1 text-xs text-amber-100/65">
              Sao chép thành playlist toàn game để mọi admin cùng quản lý; playlist gốc vẫn là của bạn.
            </p>
            <ul className="mt-2 space-y-2">
              {library.playlists.map((playlist) => (
                <li key={playlist.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/35 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-bold text-amber-50">
                    {playlist.name} · {playlist.items.length} mục
                  </span>
                  <button type="button" disabled={!!busy}
                    aria-label={`Sao chép playlist ${playlist.name} thành playlist toàn game`}
                    onClick={() => void playlistOp("copyOwn", { playlistId: playlist.id })}
                    className="rounded-lg bg-purple-700 px-3 py-2 text-xs font-bold text-white">
                    Sao chép thành playlist toàn game
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
