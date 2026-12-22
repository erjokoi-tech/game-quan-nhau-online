import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import type { GameState } from "./gameData";
import { DishImage } from "./DishImage";
import { setSfxOn, sfx } from "./audio";
import { SocialMusicPanel } from "./MusicPlayer";
import { formatEffects, useSurpriseEvents } from "./SurpriseEventLayer";
import { levelFromXp } from "./gameData";
import { sceneStyleById } from "../../server/src/ownerOpsCatalog";
import {
Armchair, Beer, BookOpen, CarTaxiFront, ChefHat, Copy, Crown, CupSoda, Dices, DoorOpen,
GlassWater, Glasses, Hand, Layers, Martini, Megaphone, MessageCircle, Mic, Plus,
Receipt, RefreshCw, Send, Sparkles, Star, Trash2, User, UtensilsCrossed, Volume2, VolumeX,
Wine, X,
} from "lucide-react";

const FIELDS = actionFields<typeof Actions>();

type TableState = ApiResponse<typeof api, "getSocialTable">;
type Seat = TableState["seats"][number];

const fmtMoney = (k: number) => `${k.toLocaleString("vi-VN")}k`;
const SHIRT_COLORS = ["#1e7fd9", "#e5484d", "#2f9e5f", "#ffb340", "#8a5cf6", "#ec4899", "#14b8a6", "#f5ead6"];
const AVATAR_STYLES = [
  { id: "classic", label: "Cổ điển", Icon: User },
  { id: "cap", label: "Mũ lưỡi trai", Icon: Crown },
  { id: "glasses", label: "Kính mát", Icon: Glasses },
  { id: "star", label: "Ngôi sao", Icon: Star },
] as const;
const DRINKS = [
  { id: "beer", label: "Bia hơi", note: "35k · có cồn", Icon: Beer, alcohol: true },
  { id: "spirits", label: "Rượu gạo", note: "45k · có cồn", Icon: Martini, alcohol: true },
  { id: "soft", label: "Nước ngọt", note: "18k · tài xế tỉnh táo", Icon: CupSoda, alcohol: false },
  { id: "tea", label: "Trà đá", note: "10k · tài xế tỉnh táo", Icon: GlassWater, alcohol: false },
  { id: "water", label: "Nước lọc", note: "5k · tài xế tỉnh táo", Icon: GlassWater, alcohol: false },
] as const;
type DrinkId = typeof DRINKS[number]["id"];

const MENU = [
  { id: "peanut", name: "Đậu phộng rang", price: 25, alcohol: false },
  { id: "squid", name: "Khô mực nướng", price: 85, alcohol: false },
  { id: "tofu", name: "Đậu hũ chiên sả", price: 55, alcohol: false },
  { id: "snail", name: "Ốc xào me", price: 95, alcohol: false },
  { id: "chicken", name: "Cánh gà nướng", price: 110, alcohol: false },
  { id: "hotpot", name: "Lẩu Thái mini", price: 220, alcohol: false },
  { id: "beer", name: "Bia hơi", price: 35, alcohol: true },
  { id: "spirits", name: "Rượu gạo nhà nấu", price: 45, alcohol: true },
  { id: "soda", name: "Nước ngọt", price: 18, alcohol: false },
  { id: "tea", name: "Trà đá", price: 10, alcohol: false },
  { id: "water", name: "Nước lọc", price: 5, alcohol: false },
];
const QUICK_PHRASES = [
  "DÔ! Cụng ly nào!", "Cho mình thêm đá nhé", "Món này ngon quá!",
  "Uống chậm thôi, ăn kèm món nè", "Ai gọi thêm mồi không?",
  "Nhớ uống nước lọc nữa nhé", "Đã uống là gọi xe về nha", "Chúc cả bàn vui vẻ!",
];
const STAFF = [
  { role: "Pha chế · Chú Ba", Icon: Wine, lines: ["Bia lạnh sẵn rồi con, uống chậm thôi nghen.", "Ai lái xe thì trà đá, chú mời ly đầu."] },
  { role: "Phục vụ · Linh", Icon: ChefHat, lines: ["Bàn mình cần thêm đá hay mồi cứ gọi em nhé!", "Món nóng đang ra, cả bàn chờ chút ạ."] },
  { role: "MC · Tuấn", Icon: Mic, lines: ["Quay chai chọn người kể chuyện vui nào!", "DÔ một tiếng cho xôm bàn đi cả nhà!"] },
];

function AvatarBadge({ seat, size = 52 }: { seat: Seat; size?: number }) {
  const style = AVATAR_STYLES.find((s) => s.id === seat.avatarStyle) ?? AVATAR_STYLES[0];
  const Icon = style.Icon;
  return (
    <span className="relative grid shrink-0 place-items-center rounded-full ring-2 ring-amber-100/50"
      style={{ width: size, height: size, background: seat.shirtColor }}
      aria-hidden="true">
      <Icon size={size * 0.52} className="text-white drop-shadow" />
      <span className="absolute -bottom-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-black/80 px-1 text-[10px] font-black text-amber-300 ring-1 ring-amber-200/50">
        {seat.shirtNumber}
      </span>
      <span className={`absolute -left-0.5 -top-0.5 h-3 w-3 rounded-full ring-2 ring-[#171208] ${seat.online ? "bg-emerald-400" : "bg-zinc-500"}`} />
    </span>
  );
}

export function SocialTable({ token, game, mutate, addXp, onExit }: {
  token: string;
  game: GameState;
  mutate: (fn: (g: GameState, msgs: string[]) => void) => void;
  addXp: (g: GameState, amount: number, msgs: string[]) => void;
  onExit: () => void;
}) {
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(game.character.name);
  const [avatarStyle, setAvatarStyle] = useState<string>("classic");
  const [shirtColor, setShirtColor] = useState(SHIRT_COLORS[game.character.outfit] ?? SHIRT_COLORS[0]!);
  const [backName, setBackName] = useState(game.character.name.slice(0, 16));
  const [shirtNumber, setShirtNumber] = useState(8);
  const [drink, setDrink] = useState<DrinkId>("tea");
  const [tableName, setTableName] = useState(`Bàn của ${game.character.name}`);
  const [joinCode, setJoinCode] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [pendingSeat, setPendingSeat] = useState<number | null>(null);
  const [notice, setNotice] = useState("Chọn phong cách, đồ uống mở đầu rồi vào bàn 8 ghế cùng bạn bè. Ghế trống đang sáng là ghế còn chỗ.");
  const [busy, setBusy] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [chatText, setChatText] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [staffIdx, setStaffIdx] = useState(0);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const iv = window.setInterval(() => setStaffIdx((i) => i + 1), 6500);
    return () => window.clearInterval(iv);
  }, []);

  const listQuery = useQuery({
    queryKey: ["social-tables", token],
    queryFn: () => api.listSocialTables({ token }),
    enabled: !code,
    refetchInterval: 8000,
  });
  const tableQuery = useQuery({
    queryKey: ["social-table", token, code],
    queryFn: () => api.getSocialTable({ token, code: code ?? "" }),
    enabled: !!code,
    refetchInterval: 2500,
  });
  const table = tableQuery.data;
  const mySeat = table?.seats.find((s) => s.seatIndex === table.mySeatIndex) ?? null;
  const seated = !!mySeat;
  const occupancy = table?.seats.length ?? 0;

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [table?.messages.length, chatOpen]);

  const refresh = (state?: TableState) => {
    if (code && state) queryClient.setQueryData(["social-table", token, code], state);
    void queryClient.invalidateQueries({ queryKey: ["social-table", token, code] });
    void queryClient.invalidateQueries({ queryKey: ["social-tables", token] });
  };
  const playSfx = (kind: Parameters<typeof sfx>[0]) => { if (soundOn) sfx(kind); };

  const rewardOnce = (flag: string, apply: (g: GameState, msgs: string[]) => void) => {
    if (game.dayFlags.includes(flag)) return;
    mutate((g, msgs) => {
      if (!g.dayFlags.includes(flag)) {
        g.dayFlags.push(flag);
        apply(g, msgs);
      }
    });
  };

  const joinSeat = async (targetCode: string, seatIndex: number) => {
    if (!displayName.trim()) { setNotice("Đặt tên hiển thị ở bàn trước nhé."); return; }
    setBusy(true);
    try {
      const r = await api.joinSocialTable({
        token, code: targetCode, seatIndex,
        displayName: displayName.trim(), avatarStyle: avatarStyle as "classic" | "cap" | "glasses" | "star",
        shirtColor, backName: backName.trim(), shirtNumber, drink,
      });
      setCode(targetCode);
      if (r.ok) {
        queryClient.setQueryData(["social-table", token, targetCode], r);
        setPendingSeat(null);
        const driver = drink === "soft" || drink === "tea" || drink === "water";
        setNotice(driver
          ? `Bạn ngồi ghế ${seatIndex + 1} với huy hiệu Tài xế tỉnh táo. Mời bạn bè bằng mã ${targetCode}.`
          : `Bạn ngồi ghế ${seatIndex + 1}. Uống có chừng mực và nhớ gọi xe về nhé. Mã bàn: ${targetCode}.`);
        if (driver) rewardOnce("social-driver", (g, msgs) => {
          g.civil += 1;
          msgs.push("Huy hiệu Tài xế tỉnh táo ở bàn 8 ghế: +1 nhậu văn minh.");
        });
        playSfx("bell");
      } else {
        setNotice(r.error ?? "Chưa ngồi được vào ghế này.");
        if (r.code) queryClient.setQueryData(["social-table", token, targetCode], r);
        playSfx("error");
      }
    } catch {
      setNotice("Không kết nối được tới bàn. Thử lại nhé.");
    } finally {
      setBusy(false);
    }
  };

  const createAndSit = async () => {
    if (!displayName.trim()) { setNotice("Đặt tên hiển thị ở bàn trước nhé."); return; }
    setBusy(true);
    try {
      const r = await api.createSocialTable({ token, tableName: tableName.trim() || `Bàn của ${displayName}` });
      if (r.ok && r.code) {
        setBusy(false);
        await joinSeat(r.code, 0);
      } else {
        setNotice(r.error ?? "Chưa mở được bàn.");
        setBusy(false);
      }
    } catch {
      setNotice("Không mở được bàn. Thử lại nhé.");
      setBusy(false);
    }
  };

  const quickJoin = async () => {
    const open = (listQuery.data?.tables ?? []).find((t) => t.occupancy < 8);
    if (!open) {
      setNotice("Chưa có bàn trống đang mở — mình mở bàn mới cho bạn nhé.");
      await createAndSit();
      return;
    }
    setCode(open.code);
    setNotice(`Đang vào “${open.name}” (${open.occupancy}/8 người). Chọn một ghế trống đang sáng để ngồi.`);
  };

  const doAction = async (action: "order" | "pour" | "cheers" | "sip" | "finish" | "spin" | "game" | "water" | "refuse" | "pay", itemId?: string) => {
    if (!code || busy) return;
    if (action === "pay" && mySeat && mySeat.billK > game.money) {
      setNotice(`Hóa đơn của bạn ${fmtMoney(mySeat.billK)} đang hơn số tiền mang theo ${fmtMoney(game.money)}. Về vai chủ quán kiếm thêm rồi quay lại tính nhé.`);
      playSfx("error");
      return;
    }
    setBusy(true);
    try {
      const r = await api.socialTableAction({ token, code, action, itemId });
      if (r.ok) {
        queryClient.setQueryData(["social-table", token, code], r);
        if (r.notice) setNotice(r.notice);
        if (action === "cheers") {
          playSfx("bell");
          rewardOnce("social-cheers", (g, msgs) => {
            addXp(g, 15, msgs);
            msgs.push("Cụng ly DÔ cùng bàn 8 ghế: +15 XP giao lưu.");
          });
        } else if (action === "water" || action === "refuse") {
          playSfx("serve");
          rewardOnce(`social-${action}`, (g, msgs) => {
            g.civil += 1;
            msgs.push("Uống nước/từ chối khéo ở bàn 8 ghế: +1 nhậu văn minh.");
          });
        } else if (action === "pay" && r.paidK > 0) {
          playSfx("coin");
          mutate((g, msgs) => {
            g.money -= r.paidK;
            g.log.unshift(`Ngày ${g.day}: tính tiền bàn 8 ghế ${fmtMoney(r.paidK)}.`);
            msgs.push(`Đã trả ${fmtMoney(r.paidK)} hóa đơn bàn 8 ghế.`);
          });
        } else if (action === "order") {
          playSfx("click");
          setMenuOpen(false);
        } else {
          playSfx("click");
        }
      } else {
        setNotice(r.error ?? "Hành động chưa thực hiện được.");
        playSfx("error");
      }
    } catch {
      setNotice("Mất kết nối tới bàn. Thử lại nhé.");
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async (text: string, kind: "chat" | "quick") => {
    if (!text.trim()) { setNotice("Nhập nội dung tin nhắn trước khi gửi nhé."); return; }
    if (!code || busy) return;
    setBusy(true);
    try {
      const r = await api.sendSocialMessage({ token, code, text: text.trim(), kind });
      if (r.ok) {
        queryClient.setQueryData(["social-table", token, code], r);
        setChatText("");
        playSfx("click");
      } else setNotice(r.error ?? "Chưa gửi được tin nhắn.");
    } catch {
      setNotice("Chưa gửi được tin nhắn. Thử lại nhé.");
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!code) return;
    setBusy(true);
    try {
      await api.leaveSocialTable({ token, code });
    } catch { /* vẫn rời phía client */ }
    setCode(null);
    setPendingSeat(null);
    setBusy(false);
    setNotice("Bạn đã rời bàn. Chọn bàn khác hoặc mở bàn mới nhé.");
    refresh();
  };

  const closeTable = async () => {
    if (!code) return;
    setBusy(true);
    try {
      const r = await api.closeSocialTable({ token, code });
      if (r.ok) {
        setCode(null);
        setNotice("Đã đóng bàn. Cảm ơn cả nhóm, nhớ về nhà an toàn.");
        refresh();
      } else setNotice(r.error ?? "Chưa đóng được bàn.");
    } catch {
      setNotice("Chưa đóng được bàn. Thử lại nhé.");
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setNotice(`Đã sao chép mã bàn ${code}. Gửi mã này cho bạn bè, họ đăng nhập rồi nhập mã để vào cùng bàn.`);
    } catch {
      setNotice(`Mã bàn của bạn là ${code}. Gửi mã này cho bạn bè để vào cùng bàn.`);
    }
  };

  // Tình huống bất ngờ quanh quán ở bàn 8 ghế: chủ bàn kích hoạt/chọn xử lý,
  // diễn biến chia sẻ cho cả bàn qua tin nhắn chung; khách chỉ xem.
  const isHost = !!mySeat?.isHost;
  const shareSurprise = (text: string) => {
    if (!code) return;
    void api.sendSocialMessage({ token, code, text: text.slice(0, 240), kind: "chat" })
      .then((r) => { if (r.ok) queryClient.setQueryData(["social-table", token, code], r); })
      .catch(() => { /* mất kết nối: tình huống vẫn diễn ở máy chủ bàn */ });
  };
  const surprise = useSurpriseEvents({
    role: "guest",
    level: levelFromXp(game.xp),
    enabled: seated && isHost,
    canChoose: isHost,
    onShare: isHost ? shareSurprise : undefined,
    onEffect: (fx, event, choice) => {
      mutate((g, msgs) => {
        if (g.customer) {
          g.customer.wallet = Math.max(0, g.customer.wallet + fx.moneyK);
          g.customer.loyalty = Math.max(0, g.customer.loyalty + fx.loyalty);
        }
        g.reputation = Math.max(0, Math.min(100, g.reputation + fx.reputation));
        g.civil = Math.max(0, g.civil + fx.civil);
        if (fx.xp) addXp(g, fx.xp, msgs);
        g.log.unshift(`Ngày ${g.day}: bàn 8 ghế xử lý tình huống ${event.id} ${event.title} — ${choice.label}.`);
      });
      setNotice(`${event.icon} ${event.title} — ${choice.label}. ${choice.outcome} (${formatEffects(fx)})`);
    },
  });
  const surpriseSeenMsgRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!seated || isHost) return;
    for (const m of table?.messages ?? []) {
      const key = `${m.id}-${m.text.slice(0, 24)}`;
      if (surpriseSeenMsgRef.current.has(key)) continue;
      surpriseSeenMsgRef.current.add(key);
      const spawnMatch = m.text.match(/Tình huống bất ngờ (SE-\d{4})/);
      if (spawnMatch?.[1]) surprise.triggerById(spawnMatch[1], true);
      const doneMatch = m.text.match(/Đã xử lý (SE-\d{4})/);
      if (doneMatch?.[1]) surprise.resolveExternal(doneMatch[1]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table?.messages, seated, isHost]);

  const identityForm = (
    <section className="px-panel p-4" aria-label="Phong cách của bạn ở bàn">
      <h3 className="flex items-center gap-2 font-extrabold">
        <Sparkles size={18} className="text-amber-400" /> Phong cách vào bàn
      </h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="social-display-name" className="text-sm font-bold">Tên hiển thị</label>
          <input id="social-display-name" aria-label="Tên hiển thị" {...FIELDS.joinSocialTable.displayName} value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
        </div>
        <div>
          <label htmlFor="social-back-name" className="text-sm font-bold">Tên sau lưng áo</label>
          <input id="social-back-name" aria-label="Tên sau lưng áo" {...FIELDS.joinSocialTable.backName} value={backName}
            onChange={(e) => setBackName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <div className="text-sm font-bold">Kiểu avatar</div>
          <div className="mt-1 flex gap-1.5" role="group" aria-label="Kiểu avatar">
            {AVATAR_STYLES.map(({ id, label, Icon }) => (
              <button key={id} type="button" aria-label={label} title={label} aria-pressed={avatarStyle === id}
                onClick={() => setAvatarStyle(id)}
                className={`grid h-11 w-11 place-items-center rounded-xl ${avatarStyle === id ? "bg-amber-500 text-[#2a1a05]" : "bg-black/40 text-amber-50 ring-1 ring-amber-100/25"}`}>
                <Icon size={20} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="text-sm font-bold">Màu áo</div>
          <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Màu áo">
            {SHIRT_COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Màu áo ${c}`} aria-pressed={shirtColor === c}
                onClick={() => setShirtColor(c)}
                className={`h-9 w-9 rounded-xl border-4 ${shirtColor === c ? "border-amber-400" : "border-black/50"}`}
                style={{ background: c }} />
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="social-shirt-number" className="text-sm font-bold">Số áo (0–99)</label>
          <input id="social-shirt-number" aria-label="Số áo" {...FIELDS.joinSocialTable.shirtNumber} type="number" value={shirtNumber}
            onChange={(e) => setShirtNumber(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
            className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
        </div>
      </div>
      <div className="mt-3">
        <div className="text-sm font-bold">Đồ uống mở đầu</div>
        <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label="Đồ uống mở đầu">
          {DRINKS.map(({ id, label, note, Icon, alcohol }) => (
            <button key={id} type="button" aria-pressed={drink === id} onClick={() => setDrink(id)}
              className={`px-btn px-2 py-2.5 text-left ${drink === id ? "bg-amber-500 text-[#2a1a05]" : "bg-[#2b2016] text-amber-50"}`}>
              <Icon size={20} />
              <span className="mt-1 block text-xs font-extrabold leading-tight">{label}</span>
              <span className="block text-[10px] opacity-80">{note}</span>
              {!alcohol && <span className="mt-1 inline-block rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-white">TÀI XẾ TỈNH TÁO</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-3 rounded-xl bg-black/30 px-3 py-2">
        <span className="relative grid h-12 w-12 place-items-center rounded-full ring-2 ring-amber-100/50" style={{ background: shirtColor }} aria-hidden="true">
          {(() => { const Icon = (AVATAR_STYLES.find((s) => s.id === avatarStyle) ?? AVATAR_STYLES[0]).Icon; return <Icon size={26} className="text-white" />; })()}
          <span className="absolute -bottom-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-black/80 px-1 text-[10px] font-black text-amber-300">{shirtNumber}</span>
        </span>
        <div className="min-w-0 text-sm">
          <div className="truncate font-extrabold">{displayName || "Tên của bạn"} · áo “{backName || "—"}” số {shirtNumber}</div>
          <div className="text-xs text-[var(--dim)]">
            {DRINKS.find((d) => d.id === drink)?.label}
            {(drink === "soft" || drink === "tea" || drink === "water") ? " · huy hiệu Tài xế tỉnh táo" : " · uống có chừng mực, gọi xe về"}
          </div>
        </div>
      </div>
    </section>
  );

  if (!code) {
    const tables = listQuery.data?.tables ?? [];
    return (
      <main className="mx-auto max-w-6xl px-3 pb-6 pt-3">
        {(() => {
          const style = sceneStyleById(game.ownerOps?.sceneStyleId);
          return (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-100/20 px-3 py-2 text-xs font-semibold text-amber-50"
              style={{ background: `linear-gradient(90deg, ${style.facade}, ${style.awning})` }}
              aria-label={`Cảnh quán hiện tại: ${style.name}`}>
              <span className="rounded-full px-2 py-0.5 font-black" style={{ background: style.signBg, color: style.signFg }}>
                {style.signText}
              </span>
              <span>{style.icon} {style.name} · {style.layoutLabel}</span>
              <span className="text-amber-100/75">Khách: {style.customerMix}</span>
            </div>
          );
        })()}
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-xl font-black">
            <Armchair size={24} className="text-amber-400" /> Bàn nhậu 8 ghế cùng bạn bè
          </h2>
          <span className="rounded-full bg-emerald-900/70 px-2.5 py-1 text-xs font-bold text-emerald-200 ring-1 ring-emerald-300/30">
            Đồng bộ thật qua mã bàn · chat & hành động chung
          </span>
          <button type="button" onClick={onExit} className="px-btn ml-auto bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50">
            Về chủ quán
          </button>
        </div>
        <p role="status" className="mt-2 rounded-xl bg-black/40 px-3 py-2 text-sm font-semibold text-amber-100">{notice}</p>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {identityForm}
          <section className="px-panel p-4" aria-label="Mở bàn hoặc vào bàn">
            <h3 className="flex items-center gap-2 font-extrabold">
              <Plus size={18} className="text-amber-400" /> Vào bàn nhanh
            </h3>
            <button type="button" disabled={busy} onClick={() => void quickJoin()}
              className="px-btn mt-3 w-full bg-emerald-500 px-4 py-3.5 text-base text-emerald-950">
              Vào nhanh bàn đang mở còn ghế trống
            </button>
            <div className="mt-4">
              <label htmlFor="social-table-name" className="text-sm font-bold">Tên bàn mới của bạn</label>
              <input id="social-table-name" {...FIELDS.createSocialTable.tableName} value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
              <button type="button" disabled={busy} onClick={() => void createAndSit()}
                className="px-btn mt-2 w-full bg-amber-500 px-4 py-3 text-[#2a1a05]">
                Mở bàn mới & ngồi ghế 1
              </button>
            </div>
            <div className="mt-4">
              <label htmlFor="social-join-code" className="text-sm font-bold">Nhập mã bàn bạn bè gửi</label>
              <div className="mt-1 flex gap-2">
                <input id="social-join-code" {...FIELDS.getSocialTable.code} value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="VD: K7QX2M"
                  className="min-w-0 flex-1 rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 font-mono font-bold uppercase tracking-widest text-amber-50" />
                <button type="button" disabled={busy || joinCode.trim().length < 4}
                  onClick={() => { setCode(joinCode.trim()); setNotice("Đang mở bàn theo mã. Chọn ghế trống đang sáng để ngồi nhé."); }}
                  className="px-btn shrink-0 bg-sky-700 px-4 py-2.5 text-white">
                  Mở bàn
                </button>
              </div>
            </div>
            <h4 className="mt-5 text-sm font-extrabold uppercase tracking-wide text-amber-300">Bàn đang mở</h4>
            {listQuery.isLoading ? (
              <p className="mt-2 text-sm text-[var(--dim)]">Đang xem bàn nào còn ghế…</p>
            ) : tables.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--dim)]">Chưa có bàn nào đang mở. Mở bàn đầu tiên và gửi mã cho bạn bè nhé.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {tables.map((t) => (
                  <li key={t.code}>
                    <button type="button" disabled={t.occupancy >= 8}
                      onClick={() => { setCode(t.code); setNotice(`Đang vào “${t.name}”. Chọn ghế trống đang sáng để ngồi.`); }}
                      className="px-btn flex w-full items-center gap-3 bg-[#2b2016] px-3 py-2.5 text-left text-amber-50">
                      <Armchair size={20} className="shrink-0 text-amber-400" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{t.name}</span>
                        <span className="block text-xs text-amber-100/65">Chủ bàn {t.hostName} · mã {t.code}</span>
                      </span>
                      <span className={`rounded-full px-2 py-1 text-xs font-black ${t.occupancy >= 8 ? "bg-red-900 text-red-200" : "bg-emerald-800 text-emerald-100"}`}>
                        {t.occupancy}/8
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-sky-300/25 bg-sky-950/40 p-3 text-xs leading-relaxed text-sky-100">
              <CarTaxiFront size={16} className="mt-0.5 shrink-0" />
              Nhậu văn minh: đồ không cồn luôn sẵn sàng, quán nhắc khi đủ 3 ly có cồn.
              Đã uống rượu bia thì không lái xe — gọi xe về hoặc nhờ bạn tỉnh táo đưa về.
            </p>
          </section>
        </div>
      </main>
    );
  }

  const staff = STAFF[staffIdx % STAFF.length]!;
  const staffLine = staff.lines[Math.floor(staffIdx / STAFF.length) % staff.lines.length]!;
  const spinAngle = table?.spinSeat !== null && table?.spinSeat !== undefined
    ? table.spinSeat * 45 : 20;
  const seatByIndex = new Map((table?.seats ?? []).map((s) => [s.seatIndex, s]));

  return (
    <main className="mx-auto max-w-[1400px] px-1.5 pb-4 pt-2 sm:px-3">
      {/* HUD gọn */}
      <div className="flex flex-wrap items-center gap-1.5" aria-label="Thông tin bàn">
        <span className="rounded-full bg-black/60 px-3 py-1.5 text-sm font-black text-amber-50 ring-1 ring-amber-100/25">
          {table?.name ?? "Bàn 8 ghế"}
        </span>
        <button type="button" onClick={() => void copyCode()} aria-label={`Sao chép mã mời ${code}`}
          className="flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-1.5 text-sm font-black text-[#2a1a05]">
          <Copy size={15} /> Mã {code}
        </button>
        <span className="rounded-full bg-black/60 px-3 py-1.5 text-sm font-bold ring-1 ring-amber-100/20">
          {occupancy}/8 người
        </span>
        <span className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold ring-1 ${
          (mySeat?.alcoholCount ?? 0) >= 3 ? "bg-red-950/85 text-red-200 ring-red-400/50"
          : (mySeat?.alcoholCount ?? 0) >= 2 ? "bg-amber-950/85 text-amber-200 ring-amber-400/50"
          : "bg-black/60 ring-amber-100/20"}`}>
          <Beer size={15} /> Ly có cồn của bạn: {mySeat?.alcoholCount ?? 0}/3
        </span>
        <button type="button" aria-pressed={billOpen} onClick={() => setBillOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-full bg-emerald-950/85 px-3 py-1.5 text-sm font-bold text-emerald-200 ring-1 ring-emerald-300/40">
          <Receipt size={15} /> Hóa đơn {fmtMoney(mySeat?.billK ?? 0)}
        </button>
        <button type="button" aria-label={soundOn ? "Tắt âm thanh bàn" : "Bật âm thanh bàn"}
          onClick={() => { const next = !soundOn; setSoundOn(next); setSfxOn(next); }}
          className="grid h-9 w-9 place-items-center rounded-full bg-black/60 ring-1 ring-amber-100/25">
          {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
        </button>
        <span className="ml-auto flex gap-1.5">
          {seated && (
            <button type="button" disabled={busy} onClick={() => void leave()}
              className="flex items-center gap-1.5 rounded-full bg-[#3a2c1e] px-3 py-1.5 text-sm font-bold text-amber-50 ring-1 ring-amber-100/25">
              <DoorOpen size={15} /> Rời bàn
            </button>
          )}
          {!seated && (
            <button type="button" onClick={() => { setCode(null); setPendingSeat(null); }}
              className="rounded-full bg-[#3a2c1e] px-3 py-1.5 text-sm font-bold text-amber-50 ring-1 ring-amber-100/25">
              Chọn bàn khác
            </button>
          )}
        </span>
      </div>

      <p role="status" className="mt-2 rounded-xl bg-black/40 px-3 py-2 text-sm font-semibold text-amber-100">
        {tableQuery.isLoading ? "Đang mở bàn…" : table && !table.ok ? table.error : notice}
      </p>
      {table?.lastAction && (
        <p className="mt-1.5 flex items-center gap-2 rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 ring-1 ring-amber-300/25">
          <Megaphone size={14} className="shrink-0" /> {table.lastAction}
        </p>
      )}
      <SocialMusicPanel token={token} code={code} seated={seated} />
      <div className="relative">
        {surprise.layer}
      </div>
      {seated && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl bg-black/40 px-3 py-2 ring-1 ring-amber-100/20">
          <span className="text-sm font-extrabold text-amber-100">
            ⚡ Tình huống quanh quán (1.000 tình huống)
            {isHost ? " — bạn là chủ bàn, bạn chọn cách xử lý cho cả bàn" : " — chủ bàn chọn cách xử lý, cả bàn cùng xem"}
          </span>
          <span className="ml-auto flex gap-1.5">
            {isHost && (
              <button type="button" onClick={() => surprise.triggerNow(null)}
                aria-label="Chủ bàn kích hoạt một tình huống bất ngờ ngẫu nhiên cho cả bàn"
                className="rounded-full bg-amber-500 px-3 py-2 text-xs font-black text-[#2a1a05]">
                🎲 Tình huống ngẫu nhiên
              </button>
            )}
            <button type="button" onClick={surprise.openJournal}
              aria-label="Mở nhật ký và cài đặt tình huống bất ngờ"
              className="rounded-full bg-black/55 px-3 py-2 text-xs font-extrabold text-amber-50 ring-1 ring-amber-100/30">
              Nhật ký & cài đặt
            </button>
          </span>
        </div>
      )}

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          {/* Nhân viên quán */}
          <div className="mb-2 flex flex-wrap gap-2" aria-label="Nhân viên phục vụ bàn">
            {STAFF.map((s, i) => {
              const active = STAFF[staffIdx % STAFF.length] === s;
              const Icon = s.Icon;
              return (
                <div key={s.role} className={`flex min-w-52 flex-1 items-start gap-2 rounded-2xl px-3 py-2 ring-1 transition ${
                  active ? "bg-amber-500/20 ring-amber-300/50" : "bg-black/35 ring-amber-100/15"}`}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-500/25 text-amber-300">
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-black text-amber-300">{s.role}</span>
                    <span className="block text-xs leading-snug text-amber-50/90">
                      {active ? `“${staffLine}”` : i === 0 ? "Đứng quầy pha chế" : i === 1 ? "Sẵn sàng lên món" : "Dẫn trò chơi của bàn"}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>

          {/* Sơ đồ ghế tròn */}
          <section className="relative mx-auto aspect-square w-full max-w-[640px] overflow-hidden rounded-3xl border border-amber-100/20 bg-[radial-gradient(circle_at_50%_42%,#4a3520_0%,#2b2016_55%,#171208_100%)] shadow-2xl"
            aria-label="Sơ đồ 8 ghế quanh bàn tròn">
            <div className="absolute left-1/2 top-1/2 grid aspect-square w-[52%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-amber-200/25 bg-[radial-gradient(circle,#6b4a2a_0%,#4a3018_70%)] shadow-[inset_0_0_40px_rgba(0,0,0,.55)]">
              <div className="flex w-[86%] flex-col items-center gap-1 text-center">
                <div className="w-full rounded-md bg-black/80 px-2 py-1 font-mono text-[11px] font-black tracking-wider text-emerald-300 ring-1 ring-emerald-400/40 sm:text-xs">
                  BÀN {code} · {occupancy}/8 · DÔ ×{table?.cheersCount ?? 0}
                </div>
                <div className="relative grid h-16 w-16 place-items-center sm:h-20 sm:w-20" aria-hidden="true">
                  <Wine size={54} className="text-amber-200 drop-shadow-[0_6px_10px_rgba(0,0,0,.6)] transition-transform duration-700"
                    style={{ transform: `rotate(${spinAngle}deg)` }} />
                </div>
                <div className="flex items-center gap-3 text-amber-100/85" aria-hidden="true">
                  <span className="flex flex-col items-center text-[9px] font-bold"><Layers size={18} /> Bài</span>
                  <span className="flex flex-col items-center text-[9px] font-bold"><BookOpen size={18} /> Thực đơn</span>
                  <span className="flex flex-col items-center text-[9px] font-bold"><GlassWater size={18} /> Nước lọc</span>
                </div>
                {table?.spinSeat !== null && table?.spinSeat !== undefined && (
                  <div className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-[#2a1a05]">
                    Chai chỉ ghế {table.spinSeat + 1}
                  </div>
                )}
              </div>
            </div>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((seatIndex) => {
              const angle = ((seatIndex * 45 - 90) * Math.PI) / 180;
              const left = 50 + 41 * Math.cos(angle);
              const top = 50 + 41 * Math.sin(angle);
              const seat = seatByIndex.get(seatIndex);
              const isMine = table?.mySeatIndex === seatIndex;
              const isPending = pendingSeat === seatIndex;
              return (
                <button key={seatIndex} type="button" disabled={busy || (!!seat && !isMine)}
                  aria-label={seat
                    ? `Ghế ${seatIndex + 1}: ${seat.displayName}${isMine ? " (bạn)" : ""}, ${seat.alcoholCount} ly có cồn, hóa đơn ${seat.billK}k`
                    : `Ghế ${seatIndex + 1} trống — chọn để ngồi`}
                  aria-pressed={isPending || isMine}
                  onClick={() => {
                    if (isMine) { setNotice("Đây là ghế của bạn. Bấm ghế trống khác nếu muốn đổi chỗ."); return; }
                    if (seated) void joinSeat(code, seatIndex);
                    else setPendingSeat(seatIndex);
                  }}
                  className="absolute z-10 flex w-24 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 text-center transition sm:w-28"
                  style={{ left: `${left}%`, top: `${top}%` }}>
                  {seat ? (
                    <>
                      <AvatarBadge seat={seat} size={50} />
                      <span className={`max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-black ${
                        isMine ? "bg-emerald-500 text-emerald-950" : "bg-black/70 text-amber-50"}`}>
                        {seat.displayName}{seat.isHost ? " · chủ bàn" : ""}
                      </span>
                      <span className="max-w-full truncate text-[10px] font-semibold text-amber-100/75">
                        Áo “{seat.backName || "—"}” #{seat.shirtNumber}
                      </span>
                      <span className="flex flex-wrap justify-center gap-1">
                        {seat.isDriver && (
                          <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-white">TÀI XẾ TỈNH TÁO</span>
                        )}
                        <span className="rounded-full bg-black/65 px-1.5 py-0.5 text-[9px] font-bold text-amber-100">
                          {seat.alcoholCount} ly cồn · {fmtMoney(seat.billK)}
                        </span>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className={`seat-glow grid h-[50px] w-[50px] place-items-center rounded-full border-2 border-dashed ${
                        isPending ? "border-emerald-300 bg-emerald-500/35 text-emerald-100" : "border-amber-200/70 bg-amber-400/15 text-amber-200"}`}>
                        <Armchair size={24} />
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                        isPending ? "bg-emerald-500 text-emerald-950" : "bg-black/70 text-amber-100"}`}>
                        Ghế {seatIndex + 1} trống
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </section>

          {!seated && table?.ok && (
            <div className="mt-3 space-y-3">
              {identityForm}
              <button type="button" disabled={busy || pendingSeat === null}
                onClick={() => pendingSeat !== null && void joinSeat(code, pendingSeat)}
                className="px-btn w-full bg-emerald-500 px-4 py-3.5 text-base text-emerald-950">
                {pendingSeat === null ? "Chọn một ghế trống đang sáng ở trên" : `Ngồi vào ghế ${pendingSeat + 1}`}
              </button>
            </div>
          )}

          {seated && (
            <>
              {/* Nhậu có trách nhiệm */}
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-sky-300/25 bg-sky-950/45 p-3">
                <span className="flex min-w-56 flex-1 items-start gap-2 text-xs leading-relaxed text-sky-100">
                  <CarTaxiFront size={17} className="mt-0.5 shrink-0" />
                  {(mySeat?.alcoholCount ?? 0) >= 3
                    ? "Bạn đã đủ 3 ly có cồn — quán dừng đồ có cồn cho bạn ở bàn này. Uống nước, ăn mồi và gọi xe về nhé."
                    : (mySeat?.alcoholCount ?? 0) >= 2
                    ? "Bạn đã uống 2 ly có cồn. Uống chậm lại, thêm nước lọc và chuẩn bị gọi xe về."
                    : "Nước lọc và trà đá luôn sẵn sàng. Đã uống rượu bia thì không lái xe."}
                </span>
                <button type="button" disabled={busy} onClick={() => void doAction("water")}
                  className="px-btn flex items-center gap-1.5 bg-sky-600 px-3 py-2.5 text-sm text-white">
                  <GlassWater size={16} /> Nước lọc 5k
                </button>
                <button type="button" disabled={busy} onClick={() => void doAction("refuse")}
                  className="px-btn flex items-center gap-1.5 bg-[#2b2016] px-3 py-2.5 text-sm text-amber-50 ring-1 ring-sky-200/30">
                  <Hand size={16} /> Từ chối khéo
                </button>
              </div>

              {menuOpen && (
                <section className="px-panel anim-pop mt-3 p-3" aria-label="Gọi món cho bàn">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-extrabold">
                      <UtensilsCrossed size={18} className="text-amber-400" /> Gọi món / đồ uống
                    </h3>
                    <button type="button" aria-label="Đóng thực đơn" onClick={() => setMenuOpen(false)}
                      className="grid h-9 w-9 place-items-center rounded-full bg-black/50 ring-1 ring-amber-100/25">
                      <X size={16} />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {MENU.map((item) => (
                      <button key={item.id} type="button" disabled={busy}
                        aria-label={`Gọi ${item.name}, ${item.price}k${item.alcohol ? ", có cồn" : ""}`}
                        onClick={() => void doAction("order", item.id)}
                        className="px-btn overflow-hidden bg-[#2b2016] text-left text-amber-50">
                        <DishImage dishId={item.id} badge className="h-16 w-full" />
                        <span className="block px-2 py-1.5">
                          <span className="block text-xs font-bold leading-tight">{item.name}</span>
                          <span className="block text-[11px] text-amber-100/65">
                            {fmtMoney(item.price)}{item.alcohol ? " · có cồn" : " · không cồn"}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {billOpen && (
                <section className="px-panel anim-pop mt-3 p-4" aria-label="Hóa đơn của bàn">
                  <h3 className="flex items-center gap-2 font-extrabold">
                    <Receipt size={18} className="text-amber-400" /> Hóa đơn từng ghế
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {(table?.seats ?? []).map((s) => (
                      <li key={s.seatIndex} className="flex items-center justify-between gap-2 border-b border-white/5 py-1.5">
                        <span className="flex min-w-0 items-center gap-2">
                          <AvatarBadge seat={s} size={30} />
                          <span className="truncate font-bold">Ghế {s.seatIndex + 1} · {s.displayName}</span>
                          {s.isDriver && <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-white">TÀI XẾ</span>}
                        </span>
                        <span className="font-extrabold text-amber-300">{fmtMoney(s.billK)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">
                      Phần của bạn: {fmtMoney(mySeat?.billK ?? 0)} · tiền mang theo {fmtMoney(game.money)}
                    </span>
                    <button type="button" disabled={busy || (mySeat?.billK ?? 0) <= 0}
                      onClick={() => void doAction("pay")}
                      className="px-btn ml-auto bg-amber-500 px-4 py-2.5 text-sm text-[#2a1a05]">
                      Tính tiền phần của tôi
                    </button>
                  </div>
                </section>
              )}

              {/* Thanh hành động xã hội */}
              <nav className="sticky bottom-[76px] z-20 mt-3 grid grid-cols-4 gap-1.5 rounded-2xl border border-amber-100/25 bg-[#171208]/95 p-1.5 shadow-2xl backdrop-blur-md sm:grid-cols-7"
                aria-label="Hành động ở bàn">
                {([
                  ["order", UtensilsCrossed, "Gọi món", () => setMenuOpen((v) => !v)],
                  ["pour", Wine, "Rót thêm", () => void doAction("pour")],
                  ["cheers", Beer, "DÔ!", () => void doAction("cheers")],
                  ["sip", GlassWater, "Nhấp", () => void doAction("sip")],
                  ["finish", Sparkles, "Cạn ly", () => void doAction("finish")],
                  ["game", Dices, "Xúc xắc", () => void doAction("game")],
                  ["spin", RefreshCw, "Quay chai", () => void doAction("spin")],
                ] as const).map(([id, Icon, label, onClick]) => (
                  <button key={id} type="button" disabled={busy} onClick={onClick} aria-label={label}
                    className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-extrabold ${
                      id === "cheers" ? "bg-amber-500 text-[#2a1a05]" : "bg-black/50 text-amber-50 ring-1 ring-amber-100/20"}`}>
                    <Icon size={20} />
                    {label}
                  </button>
                ))}
              </nav>
              {mySeat?.isHost && (
                <button type="button" disabled={busy} onClick={() => void closeTable()}
                  className="mt-2 flex items-center gap-1.5 rounded-full bg-red-950/80 px-3 py-2 text-xs font-bold text-red-200 ring-1 ring-red-300/35">
                  <Trash2 size={14} /> Đóng bàn cho cả nhóm (chủ bàn)
                </button>
              )}
            </>
          )}
        </div>

        {/* Chat bàn */}
        <aside className="min-w-0">
          <section className="px-panel overflow-hidden" aria-label="Chat của bàn">
            <button type="button" aria-expanded={chatOpen} onClick={() => setChatOpen((v) => !v)}
              className="flex w-full items-center gap-2 px-4 py-3 text-left font-extrabold">
              <MessageCircle size={18} className="text-amber-400" />
              Chat bàn {code}
              <span className="ml-auto text-xs font-bold text-[var(--dim)]">{chatOpen ? "Thu gọn" : "Mở chat"}</span>
            </button>
            {chatOpen && (
              <div className="px-3 pb-3">
                <div ref={chatScrollRef} className="h-72 space-y-2 overflow-y-auto rounded-xl bg-black/35 p-2.5" aria-live="polite">
                  {(table?.messages ?? []).length === 0 && (
                    <p className="text-sm text-[var(--dim)]">Chưa có tin nhắn nào. Chào cả bàn một tiếng nhé!</p>
                  )}
                  {(table?.messages ?? []).map((m) => (
                    <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm leading-snug ${
                        m.kind === "system" ? "bg-sky-950/70 text-sky-100 ring-1 ring-sky-300/25"
                        : m.kind === "action" ? "bg-amber-500/20 text-amber-100 ring-1 ring-amber-300/30"
                        : m.mine ? "bg-emerald-700 text-white"
                        : "bg-[#2b2016] text-amber-50 ring-1 ring-amber-100/15"}`}>
                        {m.kind !== "system" && (
                          <div className="text-[10px] font-black uppercase tracking-wide opacity-75">{m.displayName}</div>
                        )}
                        <div>{m.text}</div>
                      </div>
                    </div>
                  ))}
                </div>
                {seated ? (
                  <>
                    <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Câu nói nhanh">
                      {QUICK_PHRASES.map((phrase) => (
                        <button key={phrase} type="button" disabled={busy}
                          onClick={() => void sendMessage(phrase, "quick")}
                          className="rounded-full bg-black/45 px-2.5 py-1.5 text-xs font-bold text-amber-100 ring-1 ring-amber-100/25">
                          {phrase}
                        </button>
                      ))}
                    </div>
                    <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void sendMessage(chatText, "chat"); }}>
                      <label htmlFor="social-chat-input" className="sr-only">Nhắn cho cả bàn</label>
                      <input id="social-chat-input" {...FIELDS.sendSocialMessage.text} value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder="Nhắn cho cả bàn…"
                        className="min-w-0 flex-1 rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
                      <button type="submit" disabled={busy || !chatText.trim()} aria-label="Gửi tin nhắn"
                        className="px-btn grid w-12 shrink-0 place-items-center bg-amber-500 text-[#2a1a05]">
                        <Send size={18} />
                      </button>
                    </form>
                  </>
                ) : (
                  <p className="mt-2 text-xs text-[var(--dim)]">Ngồi vào một ghế để chat và dùng câu nói nhanh cùng cả bàn.</p>
                )}
              </div>
            )}
          </section>
          <section className="px-panel mt-3 p-4" aria-label="Người ở bàn">
            <h3 className="font-extrabold">Người ở bàn ({occupancy}/8)</h3>
            <ul className="mt-2 space-y-2">
              {(table?.seats ?? []).map((s) => (
                <li key={s.seatIndex} className="flex items-center gap-2.5 text-sm">
                  <AvatarBadge seat={s} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">
                      Ghế {s.seatIndex + 1} · {s.displayName}{s.isHost ? " · chủ bàn" : ""}
                    </span>
                    <span className="block text-xs text-[var(--dim)]">
                      {s.online ? "Đang ở bàn" : "Tạm vắng"} · {s.alcoholCount} ly có cồn · hóa đơn {fmtMoney(s.billK)}
                    </span>
                  </span>
                  {s.isDriver && (
                    <span className="rounded-full bg-emerald-600 px-2 py-1 text-[9px] font-black text-white">TÀI XẾ TỈNH TÁO</span>
                  )}
                </li>
              ))}
              {occupancy === 0 && <li className="text-sm text-[var(--dim)]">Bàn chưa có ai ngồi.</li>}
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
