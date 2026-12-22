import { useEffect, useMemo, useRef, useState } from "react";
import {
  BUDDIES, DISHES, GUEST_BAG_CAPACITY, GUEST_ITEMS, GUEST_ITEM_CATEGORIES, GUEST_QUESTS,
  GUEST_JOBS, GUEST_JOB_CATEGORIES, GUEST_SKILLS, KARAOKE_SONGS, RARITY_COLOR, TABLE_EVENTS,
  VIP_EVENT_SETUPS, VIP_THEMES, VIP_TIERS, guestDebtLimit, guestItemById, guestJobTitle,
  guestSkillLevel, guestTitle, levelFromXp, tierForLevel, tierIndexForLevel, vipThemeById,
  xpMultiplier,
  type Buddy, type GameState, type GuestItem, type GuestJob, type VipEventSetupId,
  type VipServerStyle, type VipTheme, type VipTier,
} from "./gameData";
import { sceneStyleById } from "../../server/src/ownerOpsCatalog";
import { CameraDock, RoamHud, Tavern3D, VipRoomHud, createRoamState, type CameraPreset, type RoamState, type SceneVisual, type ServerAt, type SpeechBubble, type TableOverlay, type VipLightMode } from "./Tavern3D";
import { DishImage } from "./DishImage";
import { LotteryPanel } from "./LotteryPanel";
import { FullscreenButton } from "./FullscreenButton";
import { formatEffects, useSurpriseEvents } from "./SurpriseEventLayer";
import { isKaraokePlaying, resumeAudio, sfx, startKaraokeBacking, stopKaraokeBacking } from "./audio";
import {
  Backpack, Beer, BellRing, Briefcase, CarTaxiFront, ChefHat, Crown, Footprints, GlassWater, Heart,
  MessageCircle, Mic, Moon, Music, PartyPopper, Phone, Plus, Receipt, ShoppingBasket, Sparkles, Star,
  Store, Ticket, UserPlus, Users, UtensilsCrossed, Wallet, X
} from "lucide-react";
import type { UniformTheme } from "./Tavern3D";
import {
  dishPortionsFromStock, missingForDish, stockByIngredient,
} from "../../server/src/marketCatalog";

const fmtMoney = (k: number) => `${k.toLocaleString("vi-VN")}k`;

interface MenuItem { id: string; name: string; price: number; drink?: boolean; alcohol?: boolean; note: string; icon: string; available?: boolean; availabilityNote?: string; cookSec?: number; fastServe?: boolean; }
const EXTRA_MENU: MenuItem[] = [
  { id: "water", name: "Nước lọc", price: 5, drink: true, note: "Không cồn · tỉnh táo", icon: "💧" },
  { id: "soda", name: "Nước ngọt", price: 18, drink: true, note: "Không cồn · mát lạnh", icon: "🥤" },
];

/** Khói bốc trên hình món nóng. */
function Steam() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-full">
      <span className="steam-wisp" style={{ left: "32%" }} />
      <span className="steam-wisp" style={{ left: "50%", animationDelay: "0.55s" }} />
      <span className="steam-wisp" style={{ left: "66%", animationDelay: "1.1s" }} />
    </span>
  );
}
const isHotDish = (item?: MenuItem) => !!item && !item.drink && item.id !== "peanut";
const VIP_MENU: MenuItem[] = [
  { id: "vip-seafood", name: "Hải sản VIP hấp sả", price: 520, note: "Thực đơn phòng VIP", icon: "🦐" },
  { id: "vip-beef", name: "Bò Wagyu nướng đá", price: 680, note: "Thực đơn phòng VIP", icon: "🥩" },
  { id: "vip-fruit", name: "Tháp trái cây VIP", price: 240, note: "Thực đơn phòng VIP", icon: "🍍" },
  { id: "vip-juice", name: "Nước ép detox VIP", price: 90, drink: true, note: "Không cồn · phòng VIP", icon: "🧃" },
];
function hashCode(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Tồn kho + khuyến mãi tạp hoá xoay theo ngày chơi, deterministic. */
function shopOffer(day: number, item: GuestItem): { stock: number; price: number; promo: boolean } {
  const h = hashCode(`${day}-${item.id}`);
  const stock = item.limited ? h % 3 : 3 + (h % 7);
  const promo = h % 5 === 0;
  return { stock, promo, price: promo ? Math.max(5, Math.round(item.price * 0.85)) : item.price };
}
function walletLog(g: GameState, line: string) {
  if (!g.customer) return;
  g.customer.walletHistory.unshift(`Ngày ${g.day}: ${line}`);
  g.customer.walletHistory = g.customer.walletHistory.slice(0, 30);
}
function grantGuestItem(g: GameState, id: string, qty: number, msgs: string[]) {
  if (!g.customer) return;
  g.customer.bag[id] = (g.customer.bag[id] ?? 0) + qty;
  const item = guestItemById(id);
  if (item) msgs.push(`Túi đồ khách +${qty} ${item.icon} ${item.name}`);
}
const GUEST_QUEST_REWARD_ITEM: Record<string, string> = {
  gq1: "g-coupon", gq2: "g-cards", gq3: "g-dried-chicken", gq4: "g-stamp",
  gq5: "g-group-photo", gq6: "g-driver-badge", gq7: "g-led-strip", gq8: "g-ride-voucher",
};
function checkGuestQuests(g: GameState, msgs: string[]) {
  if (!g.customer) return;
  for (const q of GUEST_QUESTS) {
    if (g.customer.guestQuestsDone.includes(q.id)) continue;
    if ((g.customer.counters[q.counter] ?? 0) >= q.goal) {
      g.customer.guestQuestsDone.push(q.id);
      g.customer.loyalty += 15;
      msgs.push(`Nhiệm vụ khách xong: ${q.title} — thưởng ${q.reward} (+15 loyalty)`);
      const rewardId = GUEST_QUEST_REWARD_ITEM[q.id];
      if (rewardId) grantGuestItem(g, rewardId, 1, msgs);
    }
  }
}
function bumpFriendship(g: GameState, id: string, delta: number) {
  if (!g.customer) return;
  g.customer.friendship[id] = Math.max(0, Math.min(100, (g.customer.friendship[id] ?? 0) + delta));
}
export type GuestPanelId = "menu" | "table" | "bill" | "chat" | "events" | "bag" | "shop" | "buddies" | "karaoke" | "vip" | "jobs" | "lottery";

interface ChatChoice { label: string; reply: string; action?: "order-more" | "pay" | "ice"; }
interface NpcChat { id: string; name: string; role: string; greeting: string; choices: ChatChoice[]; followups: ChatChoice[]; closing: string; }
const NPC_CHATS: NpcChat[] = [
  {
    id: "chuba", name: "Chú Ba", role: "Chủ quán gốc", greeting: "“Ngồi đi con. Hôm nay bếp than đỏ lửa, món nào cũng thơm. Con dạo này khỏe không?”",
    choices: [
      { label: "Hỏi bí quyết nước chấm", reply: "“Bí quyết là đừng vội. Nếm, chỉnh, rồi nếm lại. Quán lớn cỡ nào cũng vậy thôi con.”" },
      { label: "Kể chuyện công việc", reply: "“Mất việc không phải hết đường. Con thấy đó, từ bàn nhựa này mà đi lên được.”" },
      { label: "Nhắc chú giữ sức khỏe", reply: "“Ừ, chú biết rồi. Có tụi con lo quán, chú chỉ đứng bếp cho vui thôi.”" },
    ],
    followups: [
      { label: "Chú dạy con thêm một chiêu bếp", reply: "“Lửa than phải đều, tay đảo phải nhanh. Món ngon là món khách nhớ đường quay lại.”" },
      { label: "Mời chú ngồi nghỉ một lát", reply: "“Ừ, chú ngồi với con một lát. Quán đông mà lòng vẫn ấm là được.”" },
    ],
    closing: "“Thôi, chú vào bếp đây. Ăn ngon miệng nghen con!”",
  },
  {
    id: "linh", name: "Linh", role: "Quản lý vận hành", greeting: "“Khách quen tới rồi! Hôm nay quán đông, nhưng mình vẫn giữ giá mềm cho bàn quen nhé.”",
    choices: [
      { label: "Hỏi tình hình quán", reply: "“Doanh thu ổn, khách quay lại nhiều. Quan trọng là nhân viên không bị quá tải.”" },
      { label: "Góp ý thực đơn", reply: "“Ghi nhận liền! Món vùng miền đang được khách khen nhất tháng này.”" },
      { label: "Hỏi chuyện mở chi nhánh", reply: "“Mở thì mở, nhưng quán gốc này phải giữ nguyên hồn vỉa hè. Đó là điều kiện của tớ.”" },
    ],
    followups: [
      { label: "Khen Linh phục vụ nhanh", reply: "“Cảm ơn nha! Khách quen vui là tụi mình có thêm động lực liền.”" },
      { label: "Hỏi món nào đang hot", reply: "“Món đặc sản của cảnh này đang được gọi nhiều nhất đó, thử gọi thêm một phần xem.”" },
    ],
    closing: "“Mình quay lại phục vụ đây, cần gì cứ gọi mình nhé!”",
  },
  {
    id: "tuan", name: "Tuấn", role: "Shipper ruột", greeting: "“Ê, ngồi bàn quen hả? Tao mới giao xong mấy đơn, ghé ăn đĩa ốc cho đỡ mệt.”",
    choices: [
      { label: "Hỏi đường phố Sài Gòn", reply: "“Mưa là ngập hẻm này, nắng là kẹt đường kia. Nhưng quán mình thì khách vẫn tìm tới.”" },
      { label: "Mời Tuấn ly trà đá", reply: "“Ngon! Trà đá vỉa hè vẫn là chân ái. Cảm ơn mày nha.”" },
      { label: "Hỏi chuyện giao hàng", reply: "“Giờ đội giao hàng đông rồi, nhưng đơn của khách quen tao vẫn tự chạy.”" },
    ],
    followups: [
      { label: "Rủ Tuấn ngồi ăn chung", reply: "“Ngồi thì ngồi! Tao gọi thêm đĩa đậu phộng, kể mày nghe chuyện đường phố.”" },
      { label: "Hỏi Tuấn có mệt không", reply: "“Mệt chứ, nhưng ghé quán quen là nạp lại pin liền à.”" },
    ],
    closing: "“Thôi tao chạy đơn tiếp đây, ăn ngon miệng nha!”",
  },
  {
    id: "regular", name: "Bác Năm", role: "Khách quen 20 năm", greeting: "“Bác ngồi bàn này từ hồi quán còn hai cái bàn nhựa. Nay đông vui quá chừng.”",
    choices: [
      { label: "Nghe chuyện quán xưa", reply: "“Hồi đó chú Ba cho bác ghi sổ cả tháng. Quán này nuôi bao nhiêu người qua khó khăn…”" },
      { label: "Hỏi món bác thích nhất", reply: "“Khô mực nướng, chấm nước chấm nhà làm. Ăn là nhớ quê.”" },
      { label: "Chúc bác sức khỏe", reply: "“Cảm ơn con. Bác uống trà đá thôi, về sớm cho bà nhà yên tâm.”" },
    ],
    followups: [
      { label: "Mời bác thêm ly trà đá", reply: "“Bác cảm ơn con. Trà đá quán này uống mấy chục năm vẫn ngon.”" },
      { label: "Hẹn bác tối mai gặp lại", reply: "“Ừ, tối nào bác cũng ngồi bàn quen này. Mai gặp lại con nhé.”" },
    ],
    closing: "“Bác về bàn của bác đây, con ăn ngon miệng.”",
  },
];

const CO_VE_SO_CHAT: NpcChat = {
  id: "veso", name: "Cô Tư bán vé số", role: "Cô bán vé số quanh quán",
  greeting: "“Vé số đây con! Đài hôm nay cô còn mấy số đẹp. Mua một vé lấy hên thôi, tiền nhậu vẫn là chính nghen.”",
  choices: [
    { label: "Cô đi bán quanh đây lâu chưa?", reply: "“Cô bán quanh khu này hơn mười năm rồi con. Quán chú Ba, tạp hoá cô Sáu, cô ghé hết. Khách quen ai cô cũng nhớ mặt.”" },
    { label: "Số nào dễ trúng hả cô?", reply: "“Số nào cũng như nhau hết con ơi, cô không đoán được đâu. Mua vui lấy hên, đừng mua nhiều, đừng cố gỡ.”" },
    { label: "Chúc cô bán đắt hàng", reply: "“Cảm ơn con! Con cũng nhậu vui, nhớ uống nước lọc và gọi xe về an toàn nghen.”" },
  ],
  followups: [
    { label: "Hỏi cô chuyện số may", reply: "“Có chú khách mua vé ngày sinh nhật vợ, trúng giải nhỏ, cười cả tối. Chuyện vui thôi con, không phải điềm báo gì đâu.”" },
    { label: "Mời cô ly trà đá", reply: "“Cô cảm ơn con. Trà đá quán này uống mát ruột lắm. Cô ngồi nghỉ chút rồi đi bán tiếp.”" },
  ],
  closing: "“Cô đi bán tiếp đây con. Chúc con may mắn, nhậu vui và về nhà an toàn!”",
};

const STAFF_CHAT: NpcChat = {
  id: "linh", name: "Linh", role: "Nhân viên phục vụ",
  greeting: "“Dạ, anh/chị cần em hỗ trợ gì ạ?”",
  choices: [
    { label: "Cho mình thêm đá và nước lọc", reply: "“Dạ có ngay, em mang thêm đá và nước lọc ra liền ạ.”", action: "ice" },
    { label: "Mình muốn gọi thêm món", reply: "“Dạ, anh/chị xem thực đơn và chọn món, em ghi order ngay ạ.”", action: "order-more" },
    { label: "Tính tiền giúp mình", reply: "“Dạ, em mang hóa đơn ra cho anh/chị đây ạ.”", action: "pay" },
  ],
  followups: [],
  closing: "“Dạ, cần gì anh/chị cứ gọi em nhé!”",
};


const CO_SAU_CHAT: NpcChat = {
  id: "taphoa", name: "Cô Sáu", role: "Chủ tạp hoá đối diện",
  greeting: "“Qua chào cô hả con? Tối nay quán chú Ba đông khách ghê. Con dạo này làm ăn sao rồi?”",
  choices: [
    { label: "Hỏi cô bán đắt không", reply: "“Đắt chứ con. Khách nhậu qua mua khăn lạnh, bật lửa, nước suối suốt. Cô để giá mềm cho khách quen của quán đó.”" },
    { label: "Khen tạp hoá đủ đồ", reply: "“Cô nhập đủ thứ cho bà con khu này. Thiếu gì cứ qua cô, đừng ngại nghen con.”" },
    { label: "Hỏi chuyện khu phố", reply: "“Khu này tối nào cũng vui. Có quán chú Ba là cả xóm có chỗ tụ họp, cô bán cũng nhờ vậy.”" },
  ],
  followups: [
    { label: "Mời cô qua quán ăn tối", reply: "“Để cô đóng cửa tiệm rồi qua. Món nướng chú Ba làm là cô mê nhất đó.”" },
    { label: "Chúc cô sức khỏe", reply: "“Cảm ơn con. Con cũng nhớ uống nước lọc, nhậu vui mà về nhà an toàn nghen.”" },
  ],
  closing: "“Thôi cô vào bán tiếp đây. Cần gì cứ qua tạp hoá gọi cô!”",
};

const VIP_SERVER_CHAT: NpcChat = {
  id: "vipserver", name: "Nhân viên VIP", role: "Phục vụ riêng phòng VIP",
  greeting: "“Dạ em chào anh/chị ạ. Phòng hôm nay anh/chị thấy thoải mái không ạ? Em đứng đây hỗ trợ riêng cho bàn mình.”",
  choices: [
    { label: "Khen phục vụ chu đáo", reply: "“Dạ em cảm ơn anh/chị nhiều ạ. Được phục vụ bàn mình là niềm vui của em.”" },
    { label: "Hỏi món ngon của phòng VIP", reply: "“Dạ món đặc sản của quán và trái cây tráng miệng đang được khách VIP khen nhất ạ, em mang lên thử nhé?”" },
    { label: "Hỏi chuyện karaoke", reply: "“Dạ loa và mic em đã chỉnh sẵn, anh/chị chọn bài là hát được ngay ạ. Em cổ vũ nhiệt tình luôn!”" },
  ],
  followups: [
    { label: "Nhờ chỉnh đèn dịu hơn", reply: "“Dạ em chỉnh đèn dịu lại ngay ạ, không khí sẽ ấm cúng hơn.”" },
    { label: "Cảm ơn và mời em nghỉ tay", reply: "“Dạ em cảm ơn anh/chị quan tâm ạ. Em đứng ngoài cửa, cần gì anh/chị bấm gọi em nhé.”" },
  ],
  closing: "“Dạ em xin phép đứng ngoài cửa chờ ạ, chúc anh/chị vui vẻ!”",
};

const GUEST_TABLE_CHATS: Record<number, NpcChat> = {
  2: {
    id: "guest-table-2", name: "Anh Minh", role: "Khách quen bàn bên",
    greeting: "“Ê, chào bạn! Ngồi bàn quen nữa hả? Tối nay quán đông vui ghê. Bạn dạo này sao rồi?”",
    choices: [
      { label: "Hỏi anh Minh món nào ngon", reply: "“Món nướng ở đây là nhất, nước chấm chú Ba pha không đâu giống. Gọi thêm đĩa nữa là hết sảy.”" },
      { label: "Nói chuyện bóng đá", reply: "“Tối nay có trận hay đó, quán mở TV là cả xóm hò reo. Bạn cổ vũ đội nào?”" },
      { label: "Mời anh Minh DÔ một ly trà đá", reply: "“DÔ! Trà đá vỉa hè mà cụng ly cũng vui như bia. Nhậu văn minh là vậy đó bạn.”" },
    ],
    followups: [
      { label: "Hẹn cuối tuần gặp lại ở quán", reply: "“Nhất trí! Cuối tuần mình lại ngồi hai bàn cạnh nhau, kể chuyện tiếp.”" },
      { label: "Hỏi anh Minh về nhà bằng gì", reply: "“Mình gọi xe về cho an toàn. Uống vui thì vui, về nhà bình an mới trọn vẹn.”" },
    ],
    closing: "“Thôi mình quay lại bàn đây, ăn ngon miệng nha bạn!”",
  },
  3: {
    id: "guest-table-3", name: "Chị Lan", role: "Khách quen bàn bên",
    greeting: "“Chào em! Lại gặp ở quán chú Ba nè. Hôm nay em đi một mình hay chờ bạn vậy?”",
    choices: [
      { label: "Khen chị Lan chọn món khéo", reply: "“Chị ăn ở đây quen rồi, món nào tươi chị biết hết. Em thử món đặc sản hôm nay đi, ngon lắm.”" },
      { label: "Hỏi chị chuyện công việc", reply: "“Công việc bận nhưng tối ghé quán quen ăn bữa ngon là nạp lại năng lượng liền em à.”" },
      { label: "Mời chị ly nước lọc", reply: "“Cảm ơn em. Uống nước lọc xen kẽ là bí quyết ngồi lâu mà vẫn tỉnh táo đó.”" },
    ],
    followups: [
      { label: "Hỏi chị hay ngồi bàn này không", reply: "“Bàn này chị ngồi mấy năm rồi, nhân viên quen mặt hết. Quán này như nhà thứ hai vậy.”" },
      { label: "Chúc chị buổi tối vui vẻ", reply: "“Cảm ơn em nhiều. Em cũng ăn ngon miệng, về nhà an toàn nhé!”" },
    ],
    closing: "“Chị quay lại bàn với bạn đây, hẹn gặp em tối khác nhé!”",
  },
};

/** Lời chào khi gặp lại — không lặp nguyên câu chào đầu tiên. */
const ALT_GREETINGS: Record<string, string[]> = {
  chuba: ["“Lại ghé hả con? Ngồi đi, bếp than đang đỏ. Hôm nay con muốn ăn món gì?”", "“Con tới là chú vui rồi. Dạo này ngủ nghỉ đủ không con?”"],
  linh: ["“Lại gặp nhau rồi! Bàn quen của bạn mình vẫn giữ sẵn nè.”", "“Chào bạn! Hôm nay quán có món mới, mình gợi ý cho nhé?”"],
  tuan: ["“Ê, lại ngồi bàn quen hả? Tao mới chạy xong một vòng, mệt muốn xỉu.”", "“Gặp nữa rồi! Hôm nay đường phố đỡ kẹt, tao ghé sớm.”"],
  regular: ["“Con lại tới hả? Bác vẫn ngồi bàn quen này chờ chuyện phiếm đây.”", "“Tối nay đông vui quá con nhỉ. Ngồi xuống kể bác nghe chuyện hôm nay.”"],
  veso: ["“Lại gặp con rồi! Vé chiều nay cô còn mấy số nè, xem thử không con?”", "“Chào con! Hôm nay cô đi vòng sớm, ghé chào khách quen trước.”"],
  taphoa: ["“Qua chào cô nữa hả con? Tiệm cô tối nay bán chạy lắm.”", "“Con ghé là cô vui. Cần gì cứ nói cô lấy cho.”"],
  vipserver: ["“Dạ em chào anh/chị ạ, lại được phục vụ bàn mình em vui lắm ạ.”"],
  "guest-table-2": ["“Ê bạn, lại gặp ở bàn bên nè! Hôm nay gọi món gì vậy?”", "“Chào bạn! Quán đông thế này mà vẫn gặp nhau, duyên ghê.”"],
  "guest-table-3": ["“Chào em, lại gặp nhau rồi! Tối nay em gọi món gì ngon vậy?”", "“Em tới là bàn bên vui thêm. Ngồi ăn ngon miệng nhé em.”"],
};
function greetingFor(npc: NpcChat, count: number): string {
  if (count <= 0) return npc.greeting;
  const alts = ALT_GREETINGS[npc.id];
  if (alts?.length) return alts[(count - 1) % alts.length]!;
  return "“Lại gặp nhau rồi! Hôm nay bạn khỏe không?”";
}

type Phase = "menu" | "ordered" | "waiting" | "serving" | "eating" | "pay" | "done";

export function CustomerMode({ game, mutate, onExitToOwner, onOpenSocial, panelRequest, uniformTheme, sceneName, visual, specialtyDishId, addXp, token, lotteryBadge, onServerBalance }: {
  game: GameState;
  mutate: (fn: (g: GameState, msgs: string[]) => void) => void;
  /** Mở sảnh đổi vai (xác nhận) — không đổi vai trực tiếp trong màn hình khách. */
  onExitToOwner: () => void;
  /** Mời người chơi thật qua bàn 8 ghế/mã mời. */
  onOpenSocial: () => void;
  panelRequest: { panel: GuestPanelId; nonce: number } | null;
  uniformTheme: UniformTheme;
  sceneName: string;
  visual: SceneVisual;
  specialtyDishId: string;
  addXp: (g: GameState, amount: number, msgs: string[]) => void;
  /** Token phiên để mua vé số mô phỏng phía máy chủ. */
  token: string;
  /** Số vé trúng chưa lĩnh (badge icon vé số). */
  lotteryBadge: number;
  onServerBalance: (deltaGuestK: number, guestWalletK: number | null, saveVersion: number, message: string) => void;
}) {
  const level = levelFromXp(game.xp);
  const tier = tierForLevel(level);
  const tierIdx = tierIndexForLevel(level);
  const firstVisitToday = useRef(!game.dayFlags.includes("customer-visit")).current;
  const [phase, setPhase] = useState<Phase>("menu");
  const [cart, setCart] = useState<string[]>([]);
  const [ordered, setOrdered] = useState<Array<{ id: string; eaten: boolean; served: boolean }>>([]);
  const [roundStart, setRoundStart] = useState(0);
  const [waitLeft, setWaitLeft] = useState(0);
  const [waitTotal, setWaitTotal] = useState(1);
  const [chatNpc, setChatNpc] = useState<NpcChat | null>(null);
  const [, setChatReply] = useState("");
  const [chatRound, setChatRound] = useState(0);
  const [, setPlayerLine] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatHistory, setChatHistory] = useState<Array<{ who: "player" | "npc"; name: string; text: string }>>([]);
  const greetCountRef = useRef<Record<string, number>>((() => {
    try { return JSON.parse(localStorage.getItem("npc-greet-counts") ?? "{}") as Record<string, number>; }
    catch { return {}; }
  })());
  const [speech, setSpeech] = useState<SpeechBubble | null>(null);
  const panelRef = useRef<GuestPanelId | null>("menu");
  const chatNpcRef = useRef<NpcChat | null>(null);
  const vipInsideRef = useRef(false);
  const speechTimers = useRef<number[]>([]);
  const [chatXp, setChatXp] = useState(0);
  const [chatted, setChatted] = useState<string[]>([]);
  const [event, setEvent] = useState<null | "karaoke" | "guess" | "birthday" | "story">(null);
  const [eventXp, setEventXp] = useState(0);
  const [eventDone, setEventDone] = useState<string[]>([]);
  const [civilChoices, setCivilChoices] = useState(0);
  const [stoppedAlcohol, setStoppedAlcohol] = useState(false);
  const [tip, setTip] = useState(0);
  const [review, setReview] = useState(5);
  const [rideHome, setRideHome] = useState(false);
  const [resetNonce] = useState(0);
  const [placed, setPlaced] = useState(false);
  const [panel, setPanel] = useState<GuestPanelId | null>("menu");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("free");
  const [roam, setRoam] = useState(false);
  const [roamSky, setRoamSky] = useState<"night" | "dusk" | "day">("night");
  const roamStateRef = useRef<RoamState>(createRoamState());
  const [roamTick, setRoamTick] = useState(0);
  const [objectiveIdx, setObjectiveIdx] = useState(0);
  // ---- vai khách: ví, túi đồ, tạp hoá, bạn nhậu, karaoke, VIP, an toàn ----
  const wallet = game.customer?.wallet ?? 600;
  const loyalty = game.customer?.loyalty ?? 0;
  const bag = game.customer?.bag ?? {};
  const bagCount = Object.values(bag).reduce((a, b) => a + b, 0);
  const ownerKaraoke = game.ownerKaraoke ?? { speakerLevel: 1, rentalPrice: 30, volumeLimit: 80, curfewHour: 23, enabled: true };
  const ownerSettings = game.ownerSettings;
  const [bagCategory, setBagCategory] = useState<string>("Tất cả");
  const [bagSort, setBagSort] = useState<"name" | "qty" | "rarity">("name");
  const [shopCategory, setShopCategory] = useState<string>("Tất cả");
  const [shopCart, setShopCart] = useState<Record<string, number>>({});
  const [receipt, setReceipt] = useState<string[]>([]);
  const [occasion, setOccasion] = useState("Nhậu vui cuối tuần");
  const [inviteMsg, setInviteMsg] = useState("Qua quán chú Ba ngồi bàn quen với mình nhé!");
  const [callState, setCallState] = useState<Record<string, "calling" | "coming" | "seated" | "declined" | "busy" | "waitlist">>({});
  /** Nhiều bạn nhậu: mỗi người một ghế riêng đã giữ (seatIndex 1..), không chồng ghế. */
  type SeatBuddy = {
    buddy: Buddy; phase: "coming" | "seated"; key: string; seatIndex: number;
    order: { name: string; price: number } | null; etaMin: number;
  };
  const [buddies, setBuddies] = useState<SeatBuddy[]>([]);
  const [waitlist, setWaitlist] = useState<Buddy[]>([]);
  const [preferredSeat, setPreferredSeat] = useState<number | null>(null);
  const [selectedBuddyId, setSelectedBuddyId] = useState<string | null>(null);
  const pendingCalls = useRef(0);
  const [splitMode, setSplitMode] = useState<"self" | "split" | "treat">("self");
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [vipTier, setVipTier] = useState<VipTier | null>(null);
  const [vipFee, setVipFee] = useState(0);
  const [vipTheme, setVipTheme] = useState<VipTheme>(() => vipThemeById(game.customer?.lastVipThemeId ?? "skyline"));
  const [vipPreview, setVipPreview] = useState(false);
  /** Đang ở BÊN TRONG phòng VIP (tách khỏi đã đặt phòng: ra quán vẫn giữ phòng). */
  const [vipInside, setVipInside] = useState(false);
  /** Đi lại tự do trong phòng VIP (joystick/WASD), tắt = ngồi sofa. */
  const [vipWalk, setVipWalk] = useState(false);
  /** Mốc hết giờ phòng theo đồng hồ buổi nhậu (sessionMin). */
  const [vipEndsAtMin, setVipEndsAtMin] = useState<number | null>(null);
  const [vipServerStyle, setVipServerStyle] = useState<VipServerStyle>("nu");
  const [vipEventSetup, setVipEventSetup] = useState<VipEventSetupId>("thuong");
  const [vipLight, setVipLight] = useState<VipLightMode>("warm");
  const [vipPickTier, setVipPickTier] = useState<VipTier>(VIP_TIERS[0]!);
  // ---- việc làm kiếm tiền + hết tiền ----
  const [jobCategory, setJobCategory] = useState<string>("Tất cả");
  const [activeJob, setActiveJob] = useState<null | {
    job: GuestJob; stage: "travel" | "dialogue" | "work" | "report"; score: number; step: number;
    payMul?: number; reported?: boolean;
    seq: number[]; seqPos: number; taps: number; choiceDone: boolean;
  }>(null);
  const [jobPos, setJobPos] = useState(0);
  const jobDir = useRef(1);
  const [brokeNeed, setBrokeNeed] = useState<string | null>(null);
  // ---- suy ra: việc làm/nợ, ghế bạn nhậu, sức chứa bàn ----
  const work = game.customer?.work;
  const workEnergy = work?.energy ?? 100;
  const debt = work?.debt ?? null;
  const debtLimit = guestDebtLimit(loyalty, game.reputation);
  const walletLow = wallet < 60;
  /** Sức chứa: bàn khách 8 ghế (gồm bạn), VIP theo hạng phòng. */
  const tableCapacity = vipTier ? vipTier.capacity : 8;
  const seatedBuddies = buddies.filter((b) => b.phase === "seated");
  const activeBuddy = seatedBuddies[0] ?? buddies[0] ?? null;
  const buddyOrderTotal = seatedBuddies.reduce((sum, b) => sum + (b.order?.price ?? 0), 0);
  const occupiedSeats = new Set(buddies.map((b) => b.seatIndex));
  const emptySeats = Array.from({ length: tableCapacity - 1 }, (_, i) => i + 1)
    .filter((seat) => !occupiedSeats.has(seat));
  /** Chọn ghế trống: ưu tiên ghế chủ bàn chạm chọn, rồi ghế gần bạn nhất (1,7,2,6...). */
  const pickSeat = (current: SeatBuddy[], preferred: number | null): number | null => {
    const taken = new Set(current.map((b) => b.seatIndex));
    if (preferred && preferred < tableCapacity && !taken.has(preferred)) return preferred;
    const order = [1, 7, 2, 6, 3, 5, 4, 8, 9];
    for (const seat of order) {
      if (seat < tableCapacity && !taken.has(seat)) return seat;
    }
    return null;
  };
  const [karaokeSong, setKaraokeSong] = useState(KARAOKE_SONGS[0]!);
  const [karaokeQueue, setKaraokeQueue] = useState<string[]>([]);
  const [singing, setSinging] = useState<null | { songId: string; line: number; score: number; combo: number; duet: boolean }>(null);
  const [speakerReady, setSpeakerReady] = useState<null | "own" | "rent" | "vip">(null);
  const [sessionMin, setSessionMin] = useState(0);
  const [waterReminded, setWaterReminded] = useState(0);
  const callTimers = useRef<number[]>([]);
  const clockHour = 19 + Math.floor(sessionMin / 60);
  const clockLabel = `${String(clockHour % 24).padStart(2, "0")}:${String(sessionMin % 60).padStart(2, "0")}`;
  useEffect(() => {
    const iv = window.setInterval(() => setSessionMin((m) => m + 1), 20000);
    return () => window.clearInterval(iv);
  }, []);
  useEffect(() => {
    if (!panelRequest) return;
    setPanel(panelRequest.panel);
    setRoam(false);
  }, [panelRequest]);
  useEffect(() => () => {
    callTimers.current.forEach((id) => window.clearTimeout(id));
    stopKaraokeBacking();
  }, []);
  useEffect(() => {
    if (!roam && !vipWalk) return;
    const iv = window.setInterval(() => setRoamTick((t) => t + 1), 220);
    return () => window.clearInterval(iv);
  }, [roam, vipWalk]);
  const lotteryBought = game.customer?.counters.lotteryTickets ?? 0;
  const OBJECTIVES: Array<{ id: string; label: string; pos: [number, number] }> = [
    ...(lotteryBought === 0
      ? [{ id: "veso", label: "Tìm cô Tư bán vé số (bảng tên hồng) — bấm vào cô hoặc nút Gọi cô tới bàn",
           pos: [roamStateRef.current.coTuX ?? -4.6, roamStateRef.current.coTuZ ?? 4.4] as [number, number] }]
      : []),
    { id: "taphoa", label: "Qua vạch sang tạp hoá Cô Sáu đối diện mua đồ", pos: [0, 12.7] },
    { id: "chuba", label: "Tới bếp chào chú Ba", pos: [5.55, -0.15] },
    { id: "table", label: "Về bàn của bạn gọi món", pos: [0, -0.55] },
    { id: "bike", label: "Lên xe máy dạo quanh khu phố", pos: [roamStateRef.current.bikeX, roamStateRef.current.bikeZ] },
    { id: "door", label: "Quay lại quán, vào bàn ngồi", pos: [0, -3.1] },
  ];
  const objective = OBJECTIVES[Math.min(objectiveIdx, OBJECTIVES.length - 1)]!;
  const roamTargetLabel = (() => {
    void roamTick;
    const st = roamStateRef.current;
    if (st.riding) return "Xuống xe";
    switch (st.targetId) {
      case "table": return "Ngồi vào bàn · gọi món";
      case "door": return "Vào quán, ngồi bàn của bạn";
      case "chuba": return "Trò chuyện với chú Ba";
      case "counter": return "Gọi món tại quầy bếp";
      case "linh": return "Trò chuyện với Linh";
      case "tuan": return "Trò chuyện với Tuấn";
      case "veso": return "Mua vé số với cô Tư";
      case "regular": return "Trò chuyện với Bác Năm";
      case "bike": return "Lên xe máy";
      case "taphoa": return "Vào tạp hoá Cô Sáu mua đồ";
      case "buddy": return "Trò chuyện với bạn nhậu";
      case "viptable": return "Ngồi sofa · gọi món VIP";
      case "vipkaraoke": return "Mở karaoke TV + loa";
      case "vipminibar": return "Xem minibar · gọi đá/nước";
      case "vipphoto": return "Chụp ảnh góc VIP";
      case "vipdoor": return "Ra khỏi phòng (giữ phòng)";
      case "vipserver": return "Gọi nhân viên VIP riêng";
      default: return null;
    }
  })();
  const advanceObjective = (id: string) => {
    if (objective.id === id) setObjectiveIdx((i) => Math.min(i + 1, OBJECTIVES.length - 1));
  };
  const roamAction = () => {
    const st = roamStateRef.current;
    if (st.riding) {
      st.riding = false;
      st.x = st.bikeX + 0.8; st.z = st.bikeZ + 0.4;
      setNotice("Bạn xuống xe, dựng xe gọn bên vỉa hè.");
      return;
    }
    switch (st.targetId) {
      case "bike":
        st.riding = true;
        advanceObjective("bike");
        setNotice("Lên xe! Joystick/W-S ga, A-D lái, Shift chạy nhanh. Nhớ đội mũ và đi chậm trong hẻm.");
        sfx("bell");
        break;
      case "table":
      case "door":
        advanceObjective(st.targetId);
        setRoam(false);
        setPhase("menu");
        setNotice("Bạn ngồi vào bàn quen. Xem thực đơn và gọi món nhé!");
        break;
      case "counter":
        setRoam(false);
        setPhase("menu");
        setNotice("Bạn gọi món tại quầy — Linh ghi order, xem thực đơn chọn món nhé.");
        break;
      case "chuba": advanceObjective("chuba"); startChat(NPC_CHATS[0]!); break;
      case "linh": startChat(NPC_CHATS[1]!); break;
      case "tuan": startChat(NPC_CHATS[2]!); break;
      case "regular": startChat(NPC_CHATS[3]!); break;
      case "veso":
        advanceObjective("veso");
        setRoam(false);
        callCoTu(true);
        break;
      case "taphoa":
        advanceObjective("taphoa");
        setRoam(false);
        setPanel("shop");
        setSpeech({ npcId: "taphoa", speaker: "npc", name: "Cô Sáu", text: "Qua đường an toàn rồi hả con? Vào lựa đồ đi, hôm nay có khuyến mãi đó!" });
        setNotice("Bạn qua vạch sang tạp hoá Cô Sáu đối diện quán. Chọn đồ, thanh toán bằng ví khách rồi quay lại bàn.");
        sfx("bell");
        break;
      case "buddy":
        setPanel("buddies");
        break;
      case "viptable":
        setVipWalk(false);
        setPanel("menu");
        setNotice("Bạn ngồi xuống sofa VIP. Xem thực đơn VIP và gọi món, nhân viên riêng bưng vào phòng.");
        break;
      case "vipkaraoke":
        vipServerAction("karaoke");
        break;
      case "vipminibar":
        vipServerAction("ice");
        setNotice("Minibar phòng VIP: chai, ly, xô đá và trái cây. Nhân viên riêng thêm đá/nước lọc cho bạn.");
        break;
      case "vipphoto":
        setNotice("📸 Góc chụp ảnh VIP: đèn vòng + khung neon theo bối cảnh phòng. Cả bàn tạo dáng, lưu niệm buổi nhậu!");
        sfx("bell");
        break;
      case "vipdoor":
        leaveVipRoom();
        break;
      case "vipserver":
        vipServerAction("ice");
        break;
      default: break;
    }
  };
  useEffect(() => {
    if (!roam) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "e") roamAction();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roam, objectiveIdx, phase]);
  const sceneRef = useRef<HTMLDivElement>(null);
  const [summary, setSummary] = useState<string[]>([]);
  const [noticeVisible, setNoticeVisible] = useState(true);
  const noticeTimerRef = useRef<number | null>(null);
  const setNotice = (text: string) => {
    setNoticeRaw(text);
    setNoticeVisible(true);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNoticeVisible(false), 7000);
  };
  useEffect(() => {
    const t = window.setTimeout(() => setCameraHintVisible(false), 8000);
    const t2 = window.setTimeout(() => setNoticeVisible(false), 9000);
    return () => { window.clearTimeout(t); window.clearTimeout(t2); };
  }, []);
  const [cameraHintVisible, setCameraHintVisible] = useState(true);
  const [notice, setNoticeRaw] = useState(
    `Bạn bước vào ${tier.name} với vai khách quen. Ví khách riêng, túi đồ riêng: gọi món, qua tạp hoá đối diện, gọi bạn nhậu tới, hát karaoke loa kẹo kéo hoặc đặt phòng VIP.`,
  );
  // karaoke rhythm
  const [karaokeOn, setKaraokeOn] = useState(false);
  const [karaokePos, setKaraokePos] = useState(0);
  const [karaokeHits, setKaraokeHits] = useState(0);
  const karaokeDir = useRef(1);
  useEffect(() => { window.scrollTo({ top: 0 }); }, []);
  // panel mở chồng lên cảnh; lúc Linh bưng món thì đóng để xem trọn khung 3D
  const prevPhase = useRef<Phase>("menu");
  useEffect(() => {
    const prev = prevPhase.current;
    prevPhase.current = phase;
    if (phase === prev) return;
    if (phase === "ordered" || phase === "waiting" || phase === "serving") setPanel(null);
    else if (phase === "eating" || phase === "done") setPanel((cur) => (cur === null || cur === "menu" ? "table" : cur));
    else if (phase === "pay") setPanel("bill");
    else if (phase === "menu") setPanel((cur) => (cur === null || cur === "table" || cur === "bill" ? "menu" : cur));
  }, [phase]);

  const menu: MenuItem[] = useMemo(() => {
    const market = game.market;
    const plan = market && market.planDay === game.day ? market.menuPlan : {};
    const hasPlan = Object.keys(plan).length > 0;
    const stock = stockByIngredient(market?.inventory ?? [], game.day);
    const stockQty = Object.values(stock).reduce((sum, n) => sum + n, 0);
    const reserve = Math.max(0, game.ingredients - stockQty);
    const dishes = DISHES.filter((d) => d.reqLevel <= level).map((d) => {
      const portions = dishPortionsFromStock(d.id, stock);
      const missingUnits = missingForDish(d.id, stock)
        .reduce((sum, line) => sum + line.missing, 0);
      const inPlan = !hasPlan || (plan[d.id] ?? 0) > 0;
      const hasStock = portions > 0 || missingUnits <= reserve;
      const available = inPlan && hasStock;
      const discountPct = game.ownerOps?.discounts[d.id]?.day === game.day
        ? game.ownerOps.discounts[d.id]!.pct : 0;
      return {
        id: d.id, name: d.name,
        price: Math.round(d.price * tier.priceMul
          * sceneStyleById(game.ownerOps?.sceneStyleId).spendMul
          * (1 - discountPct / 100)),
        icon: d.icon,
        drink: d.drink, alcohol: d.id === "beer" || d.id === "bia-hoi-hn",
        cookSec: d.cookSec, fastServe: d.fastServe,
        note: d.drink ? (d.id === "tea" ? "Không cồn · giải khát" : "Có cồn · uống có trách nhiệm") : "Món nhậu đặc trưng",
        available,
        availabilityNote: !inPlan
          ? "Không có trong menu hôm nay"
          : !hasStock
            ? "Hết món hôm nay — bếp đã hết nguyên liệu"
            : discountPct > 0
              ? `Giảm ${discountPct}% hôm nay`
              : hasPlan
                ? `Menu hôm nay · còn nấu được khoảng ${portions + (missingUnits <= reserve ? 1 : 0)} phần`
                : undefined,
      };
    });
    return vipTier ? [...dishes, ...EXTRA_MENU, ...VIP_MENU] : [...dishes, ...EXTRA_MENU];
  }, [game.day, game.ingredients, game.market, game.ownerOps, level, tier.priceMul, vipTier]);
  const itemOf = (id: string) => menu.find((m) => m.id === id);
  const cartTotal = cart.reduce((sum, id) => sum + (itemOf(id)?.price ?? 0), 0);
  const billTotal = ordered.reduce((sum, o) => sum + (itemOf(o.id)?.price ?? 0), 0);
  const drinks = ordered.filter((o) => itemOf(o.id)?.alcohol).length;
  const quality = Math.min(5, 3 + Math.floor(tierIdx / 3) + (game.reputation >= 60 ? 1 : 0));
  const roundItems = ordered.slice(roundStart);
  const groupedTab = (() => {
    const map = new Map<string, number>();
    for (const o of ordered) map.set(o.id, (map.get(o.id) ?? 0) + 1);
    return [...map.entries()].map(([id, qty]) => ({ id, qty }));
  })();
  const later = (ms: number, fn: () => void) => {
    const id = window.setTimeout(fn, ms);
    speechTimers.current.push(id);
  };
  const sayNpc = (npc: NpcChat, text: string) =>
    setSpeech({ npcId: npc.id, speaker: "npc", name: npc.name, text });
  /** Gọi cô Tư tới bàn: cô đi bộ tới cạnh bàn, mở bảng vé của cô. */
  const callCoTu = (openBoard = true) => {
    setChatNpc(CO_VE_SO_CHAT);
    setSpeech({ npcId: "veso", speaker: "npc", name: "Cô Tư · Bán vé số",
      text: "Cô tới rồi con! Xem bảng vé của cô nè: chọn đài, chọn số, trả bằng ví khách." });
    if (openBoard) setPanel("lottery");
    setNotice("Cô Tư đang đi tới bàn của bạn — chọn đài và số trên bảng vé của cô để mua.");
    sfx("click");
  };
  // Cô Tư rao định kỳ khi đang đi vòng (không ở VIP, không đang nói chuyện khác)
  const raoIdx = useRef(0);
  useEffect(() => {
    const lines = [
      "Vé số chiều nay nè con! Đài miền Nam 16h15, Trung 17h15, Bắc 18h15!",
      "Vé số đây! 10k một vé mô phỏng, mua lấy hên thôi nghen con!",
      "Ai mua vé số không? Cô còn mấy số đẹp trên bảng nè!",
    ];
    const iv = window.setInterval(() => {
      if (vipInsideRef.current || panelRef.current === "lottery" || chatNpcRef.current) return;
      setSpeech({ npcId: "veso", speaker: "npc", name: "Cô Tư · Bán vé số",
        text: lines[raoIdx.current % lines.length]! });
      raoIdx.current += 1;
      window.setTimeout(() => setSpeech((cur) => (cur?.npcId === "veso" && !chatNpcRef.current ? null : cur)), 5200);
    }, 26000);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const serverAt: ServerAt =
    phase === "ordered" ? "player"
    : phase === "waiting" ? "kitchen"
    : phase === "serving" ? "serving"
    : "home";

  // Linh bước tới bàn, đáp "À, có ngay!" rồi mới vào bếp
  useEffect(() => {
    if (phase !== "ordered") return;
    const id = window.setTimeout(() => {
      setPhase("waiting");
      setSpeech(null);
      setNotice("Linh vào bếp báo món, bếp than đang đỏ lửa…");
      sfx("cook");
    }, 3200);
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== "waiting") return;
    const iv = window.setInterval(() => {
      setWaitLeft((t) => {
        if (t <= 0.2) {
          window.clearInterval(iv);
          setPhase("serving");
          setNotice("Món xong rồi! Linh đang bưng khay món ra bàn của bạn — nhìn lên quán 3D nhé.");
          sfx("bell");
          return 0;
        }
        return t - 0.2;
      });
    }, 200);
    return () => window.clearInterval(iv);
  }, [phase]);

  // Linh đi tới bàn (~2,2s) -> đặt món lên bàn 3D -> bắt đầu thưởng thức
  useEffect(() => {
    if (phase !== "serving") return;
    sceneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const placeTimer = window.setTimeout(() => {
      setPlaced(true);
      setOrdered((prev) => prev.map((o, i) => (i >= roundStart ? { ...o, served: true } : o)));
      sfx("serve");
      setSpeech({ npcId: "linh", speaker: "npc", name: "Linh", text: "Món của anh/chị đây ạ, chúc ngon miệng!" });
      setNotice("Linh đặt món lên bàn của bạn: “Món của anh/chị đây ạ, chúc ngon miệng!”");
    }, 2500);
    const eatTimer = window.setTimeout(() => {
      setPhase("eating");
      setNotice("Món đã lên bàn, còn bốc khói! Thưởng thức, gọi thêm hoặc tính tiền tùy bạn.");
      later(1800, () => setSpeech((sp) => (sp?.npcId === "linh" ? null : sp)));
    }, 3600);
    return () => { window.clearTimeout(placeTimer); window.clearTimeout(eatTimer); };
  }, [phase, roundStart]);

  useEffect(() => {
    if (!karaokeOn) return;
    const iv = window.setInterval(() => {
      setKaraokePos((pos) => {
        let next = pos + karaokeDir.current * 3.2;
        if (next >= 100) { next = 100; karaokeDir.current = -1; }
        if (next <= 0) { next = 0; karaokeDir.current = 1; }
        return next;
      });
    }, 30);
    return () => window.clearInterval(iv);
  }, [karaokeOn]);

  const addToCart = (item: MenuItem) => {
    if (item.available === false) {
      setNotice(`${item.name}: ${item.availabilityNote ?? "hết món hôm nay"}. Chọn món còn trong menu hôm nay nhé.`);
      return;
    }
    if (item.alcohol && stoppedAlcohol) { setNotice("Bạn đã chọn dừng đồ có cồn. Trà đá, nước ngọt, nước lọc vẫn sẵn sàng!"); return; }
    if (item.alcohol && cart.filter((id) => itemOf(id)?.alcohol).length + drinks >= 3) {
      setNotice("Quán nhắc khéo: 3 ly là đủ vui rồi. Thêm nước lọc nhé — nhậu văn minh mới bền.");
      return;
    }
    if (billTotal + cartTotal + item.price > wallet + couponDiscount) {
      setNotice(`Vượt ví khách: hóa đơn đang chạy ${fmtMoney(billTotal)}, ví khách còn ${fmtMoney(wallet)}. Hết tiền thì đi làm kiếm tiền, ghi sổ, vay bạn hoặc chọn món nhẹ tiền — xem bảng Việc làm nhé.`);
      openBroke(`${item.name} ${fmtMoney(item.price)}`);
      return;
    }
    setCart((c) => [...c, item.id]);
    sfx("click");
  };

  const confirmOrder = () => {
    if (cart.length === 0) { setNotice("Chọn ít nhất một món/đồ uống trước nhé."); return; }
    const names = cart.map((id) => itemOf(id)?.name ?? id).join(", ");
    const more = ordered.length > 0;
    setRoundStart(ordered.length);
    setOrdered((prev) => [...prev, ...cart.map((id) => ({ id, eaten: false, served: false }))]);
    setCart([]);
    setPlaced(false);
    const baseWait = Math.max(4, 6 - tierIdx * 0.25);
    // Bia/trà/đậu phộng có sẵn: chuẩn bị nhanh gấp 3; đơn toàn món nhanh chờ 1/3.
    const allFast = cart.every((id) => itemOf(id)?.fastServe);
    const wait = allFast ? Math.max(1.2, baseWait / 3) : baseWait;
    setWaitTotal(wait);
    setWaitLeft(wait);
    setPhase("ordered");
    setSpeech({ npcId: "linh", speaker: "npc", name: "Linh", text: "À, có ngay!" });
    setNotice(`${more ? "Gọi thêm" : "Đã gọi"}: ${names}. Linh bước tới bàn đáp: “À, có ngay!” rồi vào bếp báo món.`);
    sfx("bell");
    sceneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const startChat = (npc: NpcChat) => {
    const count = greetCountRef.current[npc.id] ?? 0;
    greetCountRef.current = { ...greetCountRef.current, [npc.id]: count + 1 };
    try { localStorage.setItem("npc-greet-counts", JSON.stringify(greetCountRef.current)); } catch { /* bỏ qua */ }
    const hello = npc.id === "chuba" || npc.id === "regular" || npc.id === "veso" || npc.id === "taphoa"
      ? `Dạ con chào ${npc.name}! Hôm nay quán đông vui quá, con ghé chào một tiếng ạ.`
      : npc.id === "vipserver"
        ? "Chào em, cảm ơn em đã phục vụ chu đáo nhé!"
        : `Chào ${npc.name}! Lâu rồi mới gặp, dạo này khỏe không?`;
    const greeting = greetingFor(npc, count);
    setChatNpc(npc);
    setChatRound(0);
    setChatReply(greeting);
    setPlayerLine("");
    setChatBusy(true);
    setChatHistory([{ who: "player", name: game.character.name, text: hello }]);
    setSpeech({ npcId: npc.id, speaker: "player", name: game.character.name, text: hello });
    later(1100, () => {
      setChatHistory((h) => [...h, { who: "npc", name: npc.name, text: greeting }]);
      sayNpc(npc, greeting.replace(/[“”]/g, ""));
      setChatBusy(false);
    });
    setPanel("chat");
    setNotice(`${npc.name} quay sang chào bạn${count > 0 ? " (người quen — chào thân mật hơn)" : ""}. Chọn câu đáp để trò chuyện tiếp.`);
    sceneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    sfx("click");
  };

  const endChat = () => {
    if (!chatNpc) return;
    sayNpc(chatNpc, chatNpc.closing.replace(/[“”]/g, ""));
    setNotice(`${chatNpc.name}: ${chatNpc.closing}`);
    setChatNpc(null);
    setChatBusy(false);
    later(1900, () => setSpeech(null));
  };

  const doChat = (npc: NpcChat, choice: ChatChoice) => {
    if (chatBusy) return;
    setPlayerLine(choice.label);
    setChatReply("");
    setChatBusy(true);
    setChatHistory((h) => [...h, { who: "player", name: game.character.name, text: choice.label }]);
    setSpeech({ npcId: npc.id, speaker: "player", name: game.character.name, text: choice.label });
    if (!chatted.includes(npc.id) && npc !== STAFF_CHAT) {
      setChatted((c) => [...c, npc.id]);
      mutate((g) => { bumpFriendship(g, npc.id, 2); });
      const alreadyToday = game.dayFlags.includes(`chat-${npc.id}`);
      if (!alreadyToday && firstVisitToday) setChatXp((x) => x + 18);
    }
    sfx("click");
    later(1400, () => {
      setChatReply(choice.reply);
      setChatHistory((h) => [...h, { who: "npc", name: npc.name, text: choice.reply }]);
      sayNpc(npc, choice.reply.replace(/[“”]/g, ""));
      setChatRound((r) => r + 1);
      setChatBusy(false);
      if (choice.action === "ice") {
        setCivilChoices((c) => c + 1);
        setNotice("Linh mang thêm đá và nước lọc ra bàn. +1 nhậu văn minh.");
      }
      if (choice.action === "order-more") {
        later(1500, () => { endChat(); setPhase("menu"); setNotice("Xem thực đơn và gọi thêm món nhé — hóa đơn vẫn đang chạy."); });
      }
      if (choice.action === "pay" && ordered.length > 0) {
        later(1500, () => { endChat(); setPhase("pay"); });
      }
    });
  };

  useEffect(() => {
    if (drinks === 0 || waterReminded >= drinks) return;
    const id = window.setTimeout(() => {
      setWaterReminded(drinks);
      setNotice("💧 Nhắc văn minh: uống thêm nước lọc xen kẽ nhé. Nhân viên mang nước miễn phí, đã uống là gọi xe về.");
      setSpeech({ npcId: "linh", speaker: "npc", name: "Linh", text: "Anh/chị uống thêm nước lọc cho tỉnh táo nhé, em mang ra liền!" });
    }, 45000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drinks]);

  const completeEvent = (id: string, xp: number, text: string) => {
    if (eventDone.includes(id)) { setNotice("Sự kiện này hôm nay bạn đã tham gia rồi."); return; }
    setEventDone((d) => [...d, id]);
    if (firstVisitToday) setEventXp((x) => x + xp);
    setNotice(text);
    sfx("levelup");
  };

  const hitKaraoke = () => {
    if (karaokePos >= 40 && karaokePos <= 60) {
      const hits = karaokeHits + 1;
      setKaraokeHits(hits);
      sfx("coin");
      setSinging((cur) => cur ? { ...cur, score: cur.score + 25 + cur.combo * 5, combo: cur.combo + 1 } : cur);
      if (hits === 3) completeEvent("karaoke", 45, "Karaoke bắt nhịp chuẩn 3 lần! Cả quán vỗ tay theo loa kẹo kéo. (+XP sự kiện)");
      else setNotice(`Bắt nhịp trúng! Combo x${hits} — loa LED nháy theo nhịp, hát tiếp nhé.`);
    } else {
      setSinging((cur) => cur ? { ...cur, combo: 0 } : cur);
      setNotice("Lệch nhịp rồi, chờ vạch sáng vào vùng xanh giữa thanh nhé.");
      sfx("error");
    }
  };


  /* ---------- Túi đồ khách: dùng / chia sẻ / tặng / bán lại ---------- */
  const useGuestItem = (item: GuestItem, action: "use" | "share" | "gift" | "sell") => {
    if ((bag[item.id] ?? 0) <= 0) return;
    const targetBuddy = activeBuddy?.phase === "seated" ? activeBuddy.buddy : null;
    let effectText = "";
    mutate((g, msgs) => {
      if (!g.customer) return;
      const c = g.customer;
      if (action === "sell") {
        const back = Math.round(item.price * 0.5);
        c.bag[item.id] = Math.max(0, (c.bag[item.id] ?? 0) - 1);
        c.wallet += back;
        walletLog(g, `Bán lại ${item.name} ở tạp hoá +${fmtMoney(back)}`);
        effectText = `Bán lại ${item.name} cho cô Sáu, ví khách +${fmtMoney(back)}.`;
        return;
      }
      c.bag[item.id] = Math.max(0, (c.bag[item.id] ?? 0) - 1);
      c.counters.itemsUsed += 1;
      if (action === "share") c.counters.sharedItems += 1;
      if (action === "gift") c.counters.giftsGiven += 1;
      const friendDelta = (item.friendship ?? 1) + (action === "gift" ? 2 : 0);
      if (targetBuddy) bumpFriendship(g, targetBuddy.id, friendDelta);
      if (item.id === "g-gift-owner") bumpFriendship(g, "chuba", 5);
      if (item.civil) { g.civil += item.civil; c.civilChoices += item.civil; }
      if (item.loyalty) c.loyalty += item.loyalty;
      if (item.use === "photo") {
        c.counters.photosTaken += 1;
        c.photos.unshift(`Ngày ${g.day} tại ${sceneName}${targetBuddy ? ` cùng ${targetBuddy.name}` : ""}`);
        c.photos = c.photos.slice(0, 24);
      }
      if (item.use === "safe") c.counters.safeRides += 1;
      checkGuestQuests(g, msgs);
    });
    if (action === "sell") { setNotice(effectText); sfx("coin"); return; }
    // hiệu ứng nhìn thấy tại bàn
    if (item.use === "coupon") {
      setCouponDiscount((d) => d + 20);
      setNotice("Đã áp coupon giảm 20k vào hóa đơn bàn của bạn.");
    } else if (item.use === "safe") {
      setRideHome(true);
      setCivilChoices((c) => c + 2);
      setNotice(`${item.icon} ${item.name}: đã đặt xe về an toàn. +điểm nhậu văn minh, bạn bè yên tâm.`);
      setSpeech({ npcId: "linh", speaker: "npc", name: "Linh", text: "Đã uống là gọi xe về, quán cảm ơn bạn nhiều!" });
    } else if (item.use === "karaoke") {
      if (item.id === "g-speaker-mini") {
        setSpeakerReady("own");
        setPanel("karaoke");
        setNotice("Loa mini của bạn đã sẵn sàng cạnh bàn. Chọn bài và hát thôi!");
      } else if (item.id === "g-mic") {
        setPanel("karaoke");
        setNotice("Mic riêng đã kết nối với loa. Điểm trình diễn được cộng thêm khi hát.");
      } else {
        setNotice("Pin loa đầy rồi, hát thêm vài bài nữa nhé!");
      }
    } else if (item.use === "party") {
      setSpeech({ npcId: targetBuddy ? "buddy" : "linh", speaker: "npc", name: targetBuddy?.name ?? "Cả quán", text: "Wow! Bàn mình vui quá, cả quán vỗ tay nào!" });
      setNotice(`${item.icon} ${item.name}: cả bàn reo hò, bàn bên cũng quay sang chúc mừng. +thân thiết.`);
      sfx("levelup");
    } else if (item.use === "game") {
      const roll = 1 + Math.floor(Math.random() * 6);
      setSpeech({ npcId: targetBuddy ? "buddy" : "regular", speaker: "npc", name: targetBuddy?.name ?? "Bác Năm", text: item.id === "g-dice" ? `Đổ được ${roll} nút! Ai thua thì uống trà đá nhé.` : "Chơi nào! Thua thì kể chuyện vui, không ép uống." });
      setNotice(`${item.icon} ${item.name}: trò chơi tại bàn bắt đầu, không khí ấm hẳn. +thân thiết.`);
    } else if (item.use === "photo") {
      setNotice(`${item.icon} ${item.name}: đã chụp ảnh nhóm tại bàn, lưu vào kỷ niệm khách quen.`);
      sfx("bell");
    } else if (action === "gift") {
      setSpeech({ npcId: item.id === "g-gift-owner" ? "chuba" : targetBuddy ? "buddy" : "linh", speaker: "npc", name: item.id === "g-gift-owner" ? "Chú Ba" : targetBuddy?.name ?? "Linh", text: "Cảm ơn con/bạn nhiều lắm! Khách quen quý hóa quá." });
      setNotice(`Đã tặng ${item.icon} ${item.name}. +thân thiết${item.loyalty ? ", +loyalty" : ""}.`);
    } else if (action === "share") {
      setSpeech({ npcId: targetBuddy ? "buddy" : "regular", speaker: "npc", name: targetBuddy?.name ?? "Bác Năm", text: "Cảm ơn nhé! Chia sẻ vậy mới vui." });
      setNotice(`Đã chia sẻ ${item.icon} ${item.name} cho cả bàn. +thân thiết.`);
    } else {
      setNotice(`Đã dùng ${item.icon} ${item.name}. ${item.desc}`);
    }
    sfx("serve");
  };

  /* ---------- Tạp hoá Cô Sáu đối diện ---------- */
  const shopCartTotal = Object.entries(shopCart).reduce((sum, [id, qty]) => {
    const item = guestItemById(id);
    return sum + (item ? shopOffer(game.day, item).price * qty : 0);
  }, 0);
  const shopCartCount = Object.values(shopCart).reduce((a, b) => a + b, 0);
  const checkoutShop = () => {
    if (shopCartCount === 0) { setNotice("Giỏ tạp hoá đang trống. Chọn vài món trước nhé."); return; }
    if (shopCartTotal > wallet) { setNotice(`Ví khách còn ${fmtMoney(wallet)}, giỏ hàng ${fmtMoney(shopCartTotal)}. Bớt món, bán lại đồ cũ, hoặc đi làm kiếm thêm nhé.`); openBroke(`giỏ tạp hoá ${fmtMoney(shopCartTotal)}`); return; }
    if (bagCount + shopCartCount > GUEST_BAG_CAPACITY) {
      setNotice(`Túi đồ khách đầy (${bagCount}/${GUEST_BAG_CAPACITY}). Dùng/bán bớt đồ rồi mua tiếp nhé.`); sfx("error"); return;
    }
    const lines: string[] = [];
    mutate((g, msgs) => {
      if (!g.customer) return;
      const c = g.customer;
      c.wallet -= shopCartTotal;
      c.loyalty += Math.floor(shopCartTotal / 20);
      c.counters.groceryBuys += 1;
      bumpFriendship(g, "taphoa", 2);
      for (const [id, qty] of Object.entries(shopCart)) {
        c.bag[id] = (c.bag[id] ?? 0) + qty;
        const item = guestItemById(id);
        if (item) lines.push(`${item.icon} ${item.name} ×${qty} — ${fmtMoney(shopOffer(game.day, item).price * qty)}`);
      }
      walletLog(g, `Mua tạp hoá Cô Sáu -${fmtMoney(shopCartTotal)} (+${Math.floor(shopCartTotal / 20)} loyalty)`);
      checkGuestQuests(g, msgs);
    });
    lines.push(`Tổng ${fmtMoney(shopCartTotal)} · ví khách còn ${fmtMoney(wallet - shopCartTotal)} · +${Math.floor(shopCartTotal / 20)} loyalty`);
    setReceipt(lines);
    setShopCart({});
    setSpeech({ npcId: "taphoa", speaker: "npc", name: "Cô Sáu", text: "Cảm ơn con! Đồ bỏ túi rồi đó, qua đường nhớ nhìn đèn nghe con." });
    setNotice("Đã thanh toán ở tạp hoá Cô Sáu, đồ vào túi khách. Bấm “Về bàn của tôi” hoặc đi dạo qua vạch về quán.");
    sfx("coin");
  };

  /* ---------- Gọi bạn nhậu tới bàn: nhiều người, mỗi người một ghế riêng ---------- */
  const inviteWaitlistNext = (current: SeatBuddy[]) => {
    setWaitlist((wl) => {
      const next = wl[0];
      if (next && current.length < tableCapacity - 1) {
        window.setTimeout(() => callBuddy(next), 600);
        setNotice(`Ghế vừa trống — đang gọi ${next.name} từ danh sách chờ tới ngồi ghế còn trống.`);
        return wl.slice(1);
      }
      return wl;
    });
  };
  const callBuddy = (buddy: Buddy) => {
    if (buddies.some((b) => b.buddy.id === buddy.id)) {
      setNotice(`${buddy.name} đã có ghế riêng ở bàn rồi (ghế số ${(buddies.find((b) => b.buddy.id === buddy.id)?.seatIndex ?? 0) + 1}).`);
      return;
    }
    if (callState[buddy.id] === "calling") return;
    // hết ghế trống: cảnh báo trước, không gọi chồng ghế
    if (buddies.length + pendingCalls.current >= tableCapacity - 1) {
      setNotice(
        `Bàn đã đủ ${tableCapacity} ghế (${buddies.length} bạn + bạn). Không còn ghế trống cho ${buddy.name}. ` +
        `Chọn: thêm vào danh sách chờ, đặt phòng VIP rộng hơn, hoặc chờ một bạn rời bàn rồi gọi tiếp.`,
      );
      setPanel("buddies");
      sfx("error");
      return;
    }
    const friendship = game.customer?.friendship[buddy.id] ?? 0;
    const moodRoll = hashCode(`${game.day}-${buddy.id}-mood`) % 100;
    pendingCalls.current += 1;
    setCallState((st) => ({ ...st, [buddy.id]: "calling" }));
    setNotice(`📞 Đang gọi ${buddy.name}… “${inviteMsg}” (${occasion}) — còn ${tableCapacity - 1 - buddies.length} ghế trống.`);
    sfx("bell");
    const acceptChance = 55 + friendship * 0.4 + (moodRoll > 70 ? 15 : moodRoll < 20 ? -20 : 0);
    const accepted = Math.random() * 100 < acceptChance;
    const preferred = preferredSeat;
    const t1 = window.setTimeout(() => {
      pendingCalls.current = Math.max(0, pendingCalls.current - 1);
      if (!accepted) {
        setCallState((st) => ({ ...st, [buddy.id]: moodRoll < 20 ? "busy" : "declined" }));
        setNotice(`${buddy.name}: ${buddy.declineLine} Ghế vẫn trống cho người khác — gọi bạn khác hoặc tăng thân thiết bằng quà tặng.`);
        sfx("error");
        return;
      }
      const key = `${buddy.id}-${Date.now()}`;
      setBuddies((current) => {
        const seatIndex = pickSeat(current, preferred);
        if (seatIndex === null) {
          // bàn vừa đầy trong lúc bạn đang nhận lời: vào danh sách chờ, không ngồi chồng
          setWaitlist((wl) => (wl.some((b) => b.id === buddy.id) ? wl : [...wl, buddy]));
          setCallState((st) => ({ ...st, [buddy.id]: "waitlist" }));
          setNotice(`${buddy.name} nhận lời nhưng bàn vừa hết ghế trống — đã đưa vào danh sách chờ. Có ghế trống sẽ gọi ngay, hoặc bạn đặt phòng VIP rộng hơn.`);
          return current;
        }
        setCallState((st) => ({ ...st, [buddy.id]: "coming" }));
        setNotice(
          `${buddy.name}: ${buddy.acceptLine} Đang tới từ ${buddy.distanceKm} km, ETA ${buddy.etaMin} phút. ` +
          `Đã giữ riêng ghế số ${seatIndex + 1} cho ${buddy.name} — không ai ngồi trùng ghế này.`,
        );
        const arrivalMs = 7400 + current.length * 900;
        const t2 = window.setTimeout(() => {
          setBuddies((cur) => cur.map((b) => {
            if (b.key !== key) return b;
            const fav = menu.find((m) => m.name === buddy.favDish) ?? menu[0];
            return { ...b, phase: "seated" as const, order: fav ? { name: fav.name, price: fav.price } : null };
          }));
          setCallState((st) => ({ ...st, [buddy.id]: "seated" }));
          setSpeech({ npcId: "buddy", speaker: "npc", name: buddy.name, text: buddy.arriveLine.replace(/[“”]/g, "") });
          setNotice(
            `${buddy.name} đã tới, qua vạch an toàn, kéo ghế số ${seatIndex + 1} của riêng mình ra ngồi, quay mặt vào bàn ` +
            `và gọi ${buddy.favDish} + ${buddy.favDrink}${buddy.nonAlcoholic ? " (không cồn)" : ""}. Dị ứng/lưu ý: ${buddy.allergy}.`,
          );
          mutate((g, msgs) => {
            if (!g.customer) return;
            g.customer.counters.buddiesCalled += 1;
            bumpFriendship(g, buddy.id, 3);
            checkGuestQuests(g, msgs);
          });
          sfx("levelup");
          later(4200, () => setSpeech(null));
        }, arrivalMs);
        callTimers.current.push(t2);
        return [...current, { buddy, phase: "coming" as const, key, seatIndex, order: null, etaMin: buddy.etaMin }];
      });
      setPreferredSeat(null);
      sceneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 1700);
    callTimers.current.push(t1);
  };
  const addToWaitlist = (buddy: Buddy) => {
    if (waitlist.some((b) => b.id === buddy.id) || buddies.some((b) => b.buddy.id === buddy.id)) return;
    setWaitlist((wl) => [...wl, buddy]);
    setCallState((st) => ({ ...st, [buddy.id]: "waitlist" }));
    setNotice(`${buddy.name} vào danh sách chờ. Khi có ghế trống, quán sẽ gọi ${buddy.name} tới ngồi ghế đó ngay.`);
  };
  const cancelBuddy = (target?: SeatBuddy) => {
    const seatBuddy = target ?? buddies.find((b) => b.phase === "coming") ?? buddies[0];
    if (!seatBuddy) return;
    const next = buddies.filter((b) => b.key !== seatBuddy.key);
    setBuddies(next);
    setCallState((st) => ({ ...st, [seatBuddy.buddy.id]: "declined" }));
    setNotice(`Đã hủy lời mời ${seatBuddy.buddy.name}. Ghế số ${seatBuddy.seatIndex + 1} trống lại cho người khác.`);
    inviteWaitlistNext(next);
  };
  const buddyLeave = (target?: SeatBuddy) => {
    const seatBuddy = target ?? seatedBuddies[0] ?? buddies[0];
    if (!seatBuddy) return;
    const buddy = seatBuddy.buddy;
    setSpeech({ npcId: "buddy", speaker: "npc", name: buddy.name, text: "Mình về trước nhé, đã gọi xe rồi. Hẹn tối khác!" });
    mutate((g) => { bumpFriendship(g, buddy.id, 2); });
    const next = buddies.filter((b) => b.key !== seatBuddy.key);
    setBuddies(next);
    setCallState((st) => ({ ...st, [buddy.id]: "declined" }));
    if (next.filter((b) => b.phase === "seated").length === 0) setSplitMode("self");
    setNotice(`${buddy.name} chào bàn, gọi xe về an toàn. Ghế số ${seatBuddy.seatIndex + 1} đã trống — gọi bạn khác tới ngồi ghế này được rồi. +thân thiết.`);
    later(2600, () => setSpeech(null));
    inviteWaitlistNext(next);
  };
  /** Đổi ghế: bạn đứng dậy đi sang ghế trống được chọn rồi ngồi xuống. */
  const moveBuddyToSeat = (seatBuddy: SeatBuddy, seatIndex: number) => {
    if (occupiedSeats.has(seatIndex) || seatIndex >= tableCapacity || seatIndex < 1) {
      setNotice(`Ghế số ${seatIndex + 1} đã có người giữ/ngồi. Chọn ghế còn trống nhé.`);
      sfx("error");
      return;
    }
    setBuddies((cur) => cur.map((b) => (b.key === seatBuddy.key ? { ...b, seatIndex } : b)));
    setNotice(`${seatBuddy.buddy.name} đứng dậy, đi vòng qua bàn sang ghế số ${seatIndex + 1} còn trống và ngồi xuống. Ghế cũ trống lại.`);
    sfx("click");
  };
  const cheersAll = () => {
    if (seatedBuddies.length === 0) { setNotice("Chưa có bạn nào ngồi cùng bàn để DÔ. Gọi bạn tới trước nhé!"); return; }
    setSpeech({
      npcId: "buddy", speaker: "npc",
      name: seatedBuddies.map((b) => b.buddy.name).join(", "),
      text: "DÔ! Cụng ly nào cả bàn!",
    });
    mutate((g) => {
      for (const b of seatedBuddies) bumpFriendship(g, b.buddy.id, 1);
      if (g.customer) g.customer.loyalty += 2;
    });
    setNotice(`🍻 Cả bàn ${seatedBuddies.length + 1} người cùng DÔ! Mỗi bạn ngồi ghế riêng, cụng ly, +thân thiết. Uống chậm, ăn kèm món, nhớ nước lọc.`);
    sfx("levelup");
    later(3200, () => setSpeech(null));
  };

  /* ---------- Karaoke có loa kẹo kéo ---------- */
  const hasOwnSpeaker = (bag["g-speaker-mini"] ?? 0) > 0 || speakerReady === "own";
  const hasMic = (bag["g-mic"] ?? 0) > 0;
  const startKaraoke = (song = karaokeSong, duet = false) => {
    if (!ownerKaraoke.enabled && !hasOwnSpeaker && !vipTier) {
      setNotice("Chủ quán đang tạm ngừng karaoke. Bạn có thể dùng loa mini của mình mua ở tạp hoá đối diện.");
      return;
    }
    if (clockHour >= ownerKaraoke.curfewHour && ownerKaraoke.curfewHour < 24) {
      setNotice(`Đã ${clockLabel} — qua giờ karaoke của quán (${ownerKaraoke.curfewHour}h) để tôn trọng hàng xóm. Mai hát sớm hơn nhé!`);
      return;
    }
    let source = speakerReady;
    if (vipTier) source = "vip";
    else if (hasOwnSpeaker) source = "own";
    else if (ownerKaraoke.speakerLevel > 0) {
      if (speakerReady !== "rent") {
        if (wallet < ownerKaraoke.rentalPrice) {
          setNotice(`Thuê loa quán ${fmtMoney(ownerKaraoke.rentalPrice)}/bài mà ví khách chưa đủ. Làm một việc nhanh là đủ tiền hát rồi!`);
          openBroke(`thuê loa karaoke ${fmtMoney(ownerKaraoke.rentalPrice)}`);
          return;
        }
        mutate((g) => {
          if (!g.customer) return;
          g.customer.wallet -= ownerKaraoke.rentalPrice;
          walletLog(g, `Thuê loa karaoke của quán -${fmtMoney(ownerKaraoke.rentalPrice)}`);
        });
        setNotice(`Nhân viên kéo loa kẹo kéo của quán ra cạnh bàn (thuê ${fmtMoney(ownerKaraoke.rentalPrice)}). LED sáng, mic sẵn sàng!`);
      }
      source = "rent";
    } else {
      setNotice("Chưa có loa/mic: thuê loa quán, mua loa mini + mic ở tạp hoá đối diện, hoặc đặt phòng VIP.");
      setPanel("shop");
      return;
    }
    setSpeakerReady(source);
    setRoam(false);
    setKaraokeSong(song);
    setSinging({ songId: song.id, line: 0, score: 0, combo: 0, duet });
    setKaraokeOn(true);
    setKaraokeHits(0);
    void resumeAudio().then(() => {
      const vol = clockHour >= 22 ? Math.min(ownerKaraoke.volumeLimit, 55) : ownerKaraoke.volumeLimit;
      startKaraokeBacking(song.tempo, vol);
    });
    setSpeech({ npcId: activeBuddy?.phase === "seated" ? "buddy" : "linh", speaker: "npc", name: activeBuddy?.phase === "seated" ? activeBuddy.buddy.name : "Linh", text: duet ? "Song ca nào! Mình hát đoạn hai nhé!" : "Loa lên rồi, hát đi bạn ơi!" });
    setNotice(`🎤 Đang hát “${song.title}” qua ${source === "own" ? "loa mini của bạn" : source === "vip" ? "loa phòng VIP" : "loa kẹo kéo của quán"}${hasMic ? " + mic riêng (+điểm)" : ""}. Nhạc nền bàn tự nhỏ lại, hát xong sẽ khôi phục.`);
    sceneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const stopKaraoke = (finished = false) => {
    setSinging((cur) => {
      if (cur && finished) {
        const song = KARAOKE_SONGS.find((x) => x.id === cur.songId) ?? karaokeSong;
        const total = cur.score + (hasMic ? 15 : 0) + (cur.duet ? 20 : 0);
        mutate((g, msgs) => {
          if (!g.customer) return;
          g.customer.counters.karaokeSongs += 1;
          g.customer.loyalty += 6;
          if (activeBuddy?.phase === "seated") bumpFriendship(g, activeBuddy.buddy.id, cur.duet ? 5 : 2);
          checkGuestQuests(g, msgs);
        });
        setNotice(`Hát xong “${song.title}”: ${total} điểm${cur.duet ? " song ca" : ""}. Cả bàn vỗ tay! Loa tắt LED, nhân viên cất loa, nhạc nền khôi phục.`);
        sfx("levelup");
      } else if (cur) {
        setNotice("Đã dừng karaoke. Loa được cất gọn, nhạc nền bàn khôi phục.");
      }
      return null;
    });
    setKaraokeOn(false);
    stopKaraokeBacking();
    if (speakerReady === "rent") setSpeakerReady(null);
    const nextId = karaokeQueue[0];
    if (finished && nextId) {
      setKaraokeQueue((q) => q.slice(1));
      const nextSong = KARAOKE_SONGS.find((x) => x.id === nextId);
      if (nextSong) window.setTimeout(() => startKaraoke(nextSong), 900);
    }
  };
  useEffect(() => {
    if (!singing) return;
    const iv = window.setInterval(() => {
      setSinging((cur) => {
        if (!cur) return cur;
        const song = KARAOKE_SONGS.find((x) => x.id === cur.songId) ?? karaokeSong;
        if (cur.line + 1 >= song.lines.length) {
          window.clearInterval(iv);
          window.setTimeout(() => stopKaraoke(true), 300);
          return cur;
        }
        return { ...cur, line: cur.line + 1 };
      });
    }, 3400);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [singing?.songId]);

  /* ---------- Hết tiền thì làm sao? + Việc làm kiếm tiền (chỉ vai khách) ---------- */
  const intoxicated = drinks >= 2 && !stoppedAlcohol;
  const openBroke = (need: string) => {
    setBrokeNeed(need);
    setPanel("jobs");
    sfx("error");
  };
  const drinkWaterSober = () => {
    setStoppedAlcohol(true);
    setCivilChoices((c) => c + 1);
    mutate((g) => {
      if (g.customer?.work) g.customer.work.energy = Math.min(100, g.customer.work.energy + 8);
    });
    setNotice("💧 Bạn uống nước lọc, dừng đồ có cồn, ngồi nghỉ cho tỉnh táo. Giờ mới được lái xe/giao hàng an toàn. +văn minh, +năng lượng.");
    setSpeech({ npcId: "linh", speaker: "npc", name: "Linh", text: "Nước lọc đây ạ. Tỉnh táo rồi hẵng đi làm/lái xe nhé!" });
  };
  const restGuest = () => {
    setSessionMin((m) => m + 30);
    mutate((g) => {
      if (g.customer?.work) g.customer.work.energy = Math.min(100, g.customer.work.energy + 35);
    });
    setNotice("😴 Bạn chợp mắt nghỉ 30 phút ở góc quán, ăn nhẹ và uống nước. Năng lượng +35, sẵn sàng đi làm tiếp.");
  };
  const sleepNextDay = () => {
    let overdueMsg = "";
    mutate((g, msgs) => {
      g.day += 1;
      g.energy = 100;
      g.dayFlags = [];
      if (g.customer?.work) {
        g.customer.work.energy = 100;
        const d = g.customer.work.debt;
        if (d && g.day > d.dueDay && d.penalizedDay !== g.day) {
          d.penalizedDay = g.day;
          g.customer.loyalty = Math.max(0, g.customer.loyalty - 8);
          g.reputation = Math.max(0, g.reputation - 2);
          if (d.buddyId) bumpFriendship(g, d.buddyId, -4);
          overdueMsg = ` Sổ nợ ${fmtMoney(d.amount)} (${d.label}) đã quá hạn ngày ${d.dueDay}: -8 loyalty, -2 uy tín. Trả sớm để giữ uy tín nhé.`;
          msgs.push(overdueMsg.trim());
        }
        g.customer.work.history.unshift(`Ngày ${g.day}: ngủ dậy, năng lượng đầy, việc mới đã mở.`);
        g.customer.work.history = g.customer.work.history.slice(0, 30);
      }
      msgs.push(`Ngày ${g.day} bắt đầu. Năng lượng đầy, bảng việc làm đã làm mới.`);
    });
    resetSession();
    setSessionMin(0);
    setEventDone([]);
    setNotice(`🌅 Sang ngày mới! Năng lượng đầy 100, việc hằng ngày mở lại, tạp hoá đổi hàng.${overdueMsg} Ví khách ${fmtMoney(wallet)}${debt ? ` · còn nợ ${fmtMoney(debt.amount)} hạn ngày ${debt.dueDay}` : ""}.`);
    setPanel("jobs");
  };
  const ghiSoNo = (amount: number) => {
    if (debt) { setNotice(`Bạn đang nợ ${fmtMoney(debt.amount)} (${debt.label}, hạn ngày ${debt.dueDay}). Trả hết rồi mới ghi sổ tiếp được.`); return; }
    if (amount > debtLimit) { setNotice(`Hạn mức ghi sổ của bạn là ${fmtMoney(debtLimit)} theo loyalty/uy tín. Ghi ít hơn hoặc đi làm tăng uy tín trước.`); return; }
    mutate((g, msgs) => {
      if (!g.customer?.work) return;
      g.customer.wallet += amount;
      g.customer.work.debt = { amount, dueDay: g.day + 3, source: "quan", label: "ghi sổ nợ quán chú Ba" };
      walletLog(g, `Ghi sổ nợ quán +${fmtMoney(amount)} (không lãi, hạn ngày ${g.day + 3})`);
      msgs.push(`Chú Ba ghi sổ ${fmtMoney(amount)}, không lãi, hạn trả ngày ${g.day + 3}.`);
    });
    setSpeech({ npcId: "chuba", speaker: "npc", name: "Chú Ba", text: `Chú ghi sổ ${fmtMoney(amount)} cho con, không lãi đâu. Ba ngày nữa trả chú là được, đi làm kiếm tiền đi con.` });
    setNotice(`📒 Đã ghi sổ nợ quán ${fmtMoney(amount)} vào ví khách. Không lãi, hạn trả ngày ${game.day + 3}. Quá hạn sẽ giảm loyalty/uy tín. Đi làm kiếm tiền trả nợ nhé!`);
    sfx("coin");
  };
  const borrowFromBuddy = (buddy: Buddy) => {
    const friendship = game.customer?.friendship[buddy.id] ?? 0;
    if (debt) { setNotice(`Đang có khoản nợ ${fmtMoney(debt.amount)} chưa trả. Trả xong mới vay tiếp được.`); return; }
    if (friendship < 10) {
      setNotice(`${buddy.name} chưa đủ thân để cho vay (thân thiết ${friendship}/100, cần 10). Tặng quà, gọi tới bàn, giúp việc bạn bè để tăng thân thiết.`);
      return;
    }
    const amount = 100 + Math.min(200, friendship * 2);
    mutate((g, msgs) => {
      if (!g.customer?.work) return;
      g.customer.wallet += amount;
      g.customer.work.debt = { amount, dueDay: g.day + 3, source: "buddy", buddyId: buddy.id, label: `vay ${buddy.name}` };
      walletLog(g, `Vay ${buddy.name} +${fmtMoney(amount)} (hạn ngày ${g.day + 3})`);
      msgs.push(`${buddy.name} cho vay ${fmtMoney(amount)}, hạn trả ngày ${g.day + 3}.`);
    });
    setNotice(`🤝 ${buddy.name} cho bạn vay ${fmtMoney(amount)} (không lãi, hạn ngày ${game.day + 3}). Trả đúng hạn để giữ tình bạn; quá hạn sẽ giảm thân thiết.`);
    sfx("coin");
  };
  const repayDebt = (amount: number) => {
    if (!debt) return;
    const pay = Math.min(amount, debt.amount, wallet);
    if (pay <= 0) { setNotice(`Ví khách còn ${fmtMoney(wallet)}, chưa đủ trả nợ. Đi làm một việc nhanh trước nhé!`); setPanel("jobs"); return; }
    mutate((g, msgs) => {
      if (!g.customer?.work?.debt) return;
      const d = g.customer.work.debt;
      g.customer.wallet -= pay;
      d.amount -= pay;
      walletLog(g, `Trả nợ ${d.label} -${fmtMoney(pay)}${d.amount <= 0 ? " (hết nợ!)" : ` (còn ${fmtMoney(d.amount)})`}`);
      if (d.amount <= 0) {
        g.customer.loyalty += 6;
        if (d.buddyId) bumpFriendship(g, d.buddyId, 4);
        g.customer.work.debt = null;
        msgs.push("Đã trả hết nợ! +6 loyalty, uy tín khách quen tăng.");
      }
    });
    setNotice(pay >= debt.amount
      ? `🎉 Đã trả hết nợ ${fmtMoney(debt.amount)}! Sổ sạch, +6 loyalty. Giờ nhậu tiếp bằng tiền mình làm ra mới ngon.`
      : `Đã trả ${fmtMoney(pay)}, còn nợ ${fmtMoney(debt.amount - pay)} hạn ngày ${debt.dueDay}.`);
    sfx("coin");
  };
  const exchangeLoyalty = () => {
    if (loyalty < 50) { setNotice(`Cần 50 loyalty để đổi coupon/credit, bạn đang có ${loyalty}. Ghé quán, đi làm, giúp khu phố để tích loyalty.`); return; }
    if (work && work.lastLoyaltyExchangeDay === game.day) { setNotice("Hôm nay đã đổi loyalty rồi, mai đổi tiếp nhé."); return; }
    mutate((g, msgs) => {
      if (!g.customer?.work) return;
      g.customer.loyalty -= 50;
      g.customer.work.lastLoyaltyExchangeDay = g.day;
      g.customer.bag["g-coupon"] = (g.customer.bag["g-coupon"] ?? 0) + 1;
      g.customer.wallet += 30;
      walletLog(g, "Đổi 50 loyalty: +coupon 20k +30k credit quán tri ân");
      msgs.push("Đổi 50 loyalty lấy coupon giảm 20k + 30k credit vào ví khách.");
    });
    setNotice("🎟️ Đã đổi 50 loyalty: nhận coupon giảm 20k (trong túi đồ) + 30k credit vào ví khách.");
    sfx("coin");
  };
  const jobBlockedReason = (job: GuestJob): string | null => {
    const skillLv = guestSkillLevel(work?.skills[job.skill] ?? 0);
    if (skillLv < job.reqSkillLv) return `Cần kỹ năng ${GUEST_SKILLS.find((x) => x.id === job.skill)?.name} cấp ${job.reqSkillLv} (bạn cấp ${skillLv})`;
    if (job.reqItem && (bag[job.reqItem] ?? 0) <= 0) {
      return `Cần ${guestItemById(job.reqItem)?.icon ?? ""} ${guestItemById(job.reqItem)?.name ?? "đồ nghề"} — mua ở tạp hoá Cô Sáu`;
    }
    const until = work?.cooldownUntil[job.id] ?? 0;
    if (until > game.day) return `Việc này mở lại ngày ${until} (hồi chiêu ${job.cooldownDays} ngày)`;
    if (job.driving && intoxicated) return "Đang say: uống nước lọc + nghỉ cho tỉnh táo rồi mới lái xe/giao hàng";
    if (workEnergy < job.energyCost) return `Cần ${job.energyCost} năng lượng (bạn còn ${workEnergy}) — nghỉ ngơi hoặc ngủ sang ngày mới`;
    return null;
  };
  const acceptJob = (job: GuestJob) => {
    const blocked = jobBlockedReason(job);
    if (blocked) { setNotice(`Chưa nhận được việc “${job.title}”: ${blocked}.`); sfx("error"); return; }
    if (activeJob) { setNotice(`Đang làm việc “${activeJob.job.title}”. Xong việc này rồi nhận việc khác nhé.`); return; }
    setActiveJob({
      job, stage: "travel", score: 0, step: 0,
      seq: [2, 0, 3, 1, 4].slice(0, job.difficulty === "Khó" ? 5 : 4), seqPos: 0, taps: 0, choiceDone: false,
    });
    setBrokeNeed(null);
    roamStateRef.current.waypoint = { x: job.pos[0], z: job.pos[1], label: `${job.npc} · ${job.location}` };
    setPanel(null);
    setRoam(true);
    setNotice(
      `🧭 Mục tiêu: rời quán, đi theo ★ tới ${job.location} gặp ${job.npc} (${job.employer}) để trao đổi nhận việc “${job.title}”. ` +
      `Không thể bắt đầu việc khi còn ngồi ở quán. Công dự kiến ${fmtMoney(job.pay)} + boa, tốn ${job.energyCost} năng lượng.`,
    );
    sfx("bell");
  };
  const jobDistance = () => {
    if (!activeJob) return null;
    const st = roamStateRef.current;
    return Math.round(Math.hypot(st.x - activeJob.job.pos[0], st.z - activeJob.job.pos[1]));
  };
  const travelToJob = () => {
    if (!activeJob || (activeJob.stage !== "travel" && activeJob.stage !== "report")) return;
    const job = activeJob.job;
    roamStateRef.current.waypoint = { x: job.pos[0], z: job.pos[1], label: `${job.npc} · ${job.location}` };
    setPanel(null);
    setRoam(true);
    setNotice(`🧭 Đi theo ★ tới ${job.location} gặp ${job.npc}. Còn khoảng ${jobDistance() ?? "?"} m — tới nơi đứng đối diện NPC để trao đổi, không xử lý từ xa được.`);
  };
  // Tới gần NPC giao việc -> mở hội thoại đối mặt (nhận việc / báo cáo nhận công)
  useEffect(() => {
    if (!roam || !activeJob) return;
    if (activeJob.stage !== "travel" && activeJob.stage !== "report") return;
    const dist = jobDistance();
    if (dist !== null && dist <= 3.2) {
      setActiveJob((cur) => (cur && (cur.stage === "travel" || cur.stage === "report")
        ? { ...cur, stage: "dialogue" } : cur));
      sfx("bell");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roam, roamTick, activeJob?.stage, activeJob?.job.id]);
  const finishJob = (score: number) => {
    if (!activeJob) return;
    // Làm xong chưa nhận tiền ngay: quay lại gặp NPC báo cáo rồi mới lĩnh công.
    setActiveJob((cur) => (cur ? { ...cur, stage: "report", score, reported: true } : cur));
    roamStateRef.current.waypoint = {
      x: activeJob.job.pos[0], z: activeJob.job.pos[1],
      label: `${activeJob.job.npc} · báo cáo nhận công`,
    };
    setPanel(null);
    setRoam(true);
    setNotice(`✅ Đã làm xong phần việc (điểm ${score}/100). Quay lại gặp ${activeJob.job.npc} tại ${activeJob.job.location} để báo cáo và nhận công — tiền chưa vào ví.`);
    sfx("bell");
  };
  const payJob = (score: number) => {
    if (!activeJob) return;
    const job = activeJob.job;
    const skillLv = guestSkillLevel(work?.skills[job.skill] ?? 0);
    const skillBonus = Math.round(job.pay * (skillLv - 1) * 0.08);
    const repBonus = Math.round(job.pay * Math.min(0.2, (work?.employerRep[job.employer] ?? 0) * 0.02));
    const success = score >= 50;
    const basePay = Math.round((success ? job.pay + skillBonus + repBonus : job.pay * 0.4) * (activeJob.payMul ?? 1));
    const tip = success && Math.random() < job.tipChance
      ? Math.round(job.tipMax * (0.5 + Math.random() * 0.5) * (score / 100))
      : 0;
    const total = basePay + tip;
    setSessionMin((m) => m + job.timeMin);
    mutate((g, msgs) => {
      if (!g.customer?.work) return;
      const c = g.customer;
      const w = c.work;
      c.wallet += total;
      w.energy = Math.max(0, w.energy - job.energyCost);
      w.jobsDone += 1;
      w.earnings += total;
      w.skills[job.skill] += success ? 6 : 3;
      w.employerRep[job.employer] = Math.min(10, (w.employerRep[job.employer] ?? 0) + (success ? 1 : 0));
      w.cooldownUntil[job.id] = g.day + job.cooldownDays;
      c.loyalty += job.loyalty;
      if (job.buddyId && job.friendship) bumpFriendship(g, job.buddyId, job.friendship);
      if (job.civil) { g.civil += job.civil; c.civilChoices += job.civil; }
      walletLog(g, `Làm việc ${job.title} +${fmtMoney(total)}${tip ? ` (gồm boa ${fmtMoney(tip)})` : ""}`);
      w.history.unshift(`Ngày ${g.day}: ${job.title} — ${success ? "hoàn thành" : "chưa đạt, nhận 40% công"} +${fmtMoney(total)} (điểm ${score})`);
      w.history = w.history.slice(0, 30);
      const title = guestJobTitle(w.jobsDone);
      if (!w.achievements.includes(title) && w.jobsDone >= 3) {
        w.achievements.push(title);
        msgs.push(`Danh hiệu đi làm mới: ${title}!`);
      }
      if (w.jobsDone === 1) msgs.push("Việc làm đầu tiên hoàn thành! Có tiền nhậu bằng sức mình rồi.");
      msgs.push(`Nhận công ${fmtMoney(total)} từ ${job.employer}. Ví khách ${fmtMoney(c.wallet)}.`);
    });
    setActiveJob(null);
    setSpeech({
      npcId: "buddy", speaker: "npc", name: job.npc,
      text: success ? `Làm tốt lắm! Công ${fmtMoney(basePay)}${tip ? `, khách boa thêm ${fmtMoney(tip)}` : ""}. Hẹn ca sau nhé!`
        : "Hôm nay chưa đạt lắm, nhận 40% công. Nghỉ ngơi rồi thử lại sau nhé.",
    });
    setNotice(
      success
        ? `💰 Hoàn thành “${job.title}” điểm ${score}/100: +${fmtMoney(total)} vào ví khách${tip ? ` (boa ${fmtMoney(tip)})` : ""}, ` +
          `-${job.energyCost} năng lượng, +kỹ năng ${GUEST_SKILLS.find((x) => x.id === job.skill)?.name}, +${job.loyalty} loyalty${job.civil ? `, +${job.civil} nhậu văn minh` : ""}. ` +
          `Ví khách giờ ${fmtMoney(wallet + total)} — đủ một bàn nhậu vừa rồi đó!`
        : `Chưa đạt yêu cầu “${job.title}” (điểm ${score}/100): nhận 40% công ${fmtMoney(total)}, vẫn +kỹ năng. Việc mở lại ngày ${game.day + job.cooldownDays}; làm việc dễ hơn để luyện tay.`,
    );
    sfx(success ? "coin" : "error");
  };
  // thanh nhịp mini-game việc làm
  useEffect(() => {
    if (!activeJob || activeJob.stage !== "work" || activeJob.job.minigame !== "timing") return;
    const iv = window.setInterval(() => {
      setJobPos((pos) => {
        let next = pos + jobDir.current * 3.6;
        if (next >= 100) { next = 100; jobDir.current = -1; }
        if (next <= 0) { next = 0; jobDir.current = 1; }
        return next;
      });
    }, 30);
    return () => window.clearInterval(iv);
  }, [activeJob?.job.id, activeJob?.stage]);

  /* ---------- Phòng VIP: bối cảnh + hạng phòng + phục vụ riêng ---------- */
  const vipSetup = VIP_EVENT_SETUPS.find((x) => x.id === vipEventSetup) ?? VIP_EVENT_SETUPS[0];
  const vipFeeFor = (tier: VipTier, theme: VipTheme) =>
    Math.round(tier.fee * (ownerSettings?.vipFeeMul ?? 1)) + theme.feeAdd + vipSetup.fee;
  const enabledVipThemes = VIP_THEMES.filter(
    (t) => !ownerSettings?.vipThemesEnabled || ownerSettings.vipThemesEnabled.includes(t.id),
  );
  const allowedServerStyles = ownerSettings?.vipServerStyles ?? ["nu", "nam"];
  const bookVip = (tier: VipTier, theme: VipTheme = vipTheme) => {
    if (ownerSettings && !ownerSettings.vipEnabled) { setNotice("Chủ quán đang tạm đóng phòng VIP."); return; }
    if (!enabledVipThemes.some((t) => t.id === theme.id)) {
      setNotice(`Bối cảnh ${theme.name} đang tạm đóng theo cài đặt chủ quán. Chọn bối cảnh khác nhé.`);
      return;
    }
    if (loyalty < theme.reqLoyalty) {
      setNotice(`Bối cảnh ${theme.name} mở cho khách quen ${theme.reqLoyalty} loyalty (bạn có ${loyalty}). Ghé quán/đi làm tích loyalty hoặc chọn bối cảnh khác.`);
      return;
    }
    if (buddies.length + 1 > tier.capacity) {
      setNotice(
        `Phòng ${tier.name} chứa ${tier.capacity} người mà bàn đang có ${buddies.length + 1} người (mỗi bạn một ghế). ` +
        `Chọn hạng phòng rộng hơn hoặc bớt bạn trước khi đặt.`,
      );
      sfx("error");
      return;
    }
    const fee = vipFeeFor(tier, theme);
    if (wallet < fee) {
      setNotice(`Phòng ${tier.name} · ${theme.name} phí ${fmtMoney(fee)}, ví khách còn ${fmtMoney(wallet)}. Đi làm việc kỹ năng/ca dài để dành tiền VIP nhé!`);
      openBroke(`phòng VIP ${tier.name} ${theme.name} ${fmtMoney(fee)}`);
      return;
    }
    const staffName = ownerSettings?.vipStaffName ?? "Ngọc Anh";
    mutate((g, msgs) => {
      if (!g.customer) return;
      g.customer.wallet -= fee;
      g.customer.loyalty += 10;
      g.customer.lastVipThemeId = theme.id;
      walletLog(g, `Đặt phòng ${tier.name} · ${theme.name} -${fmtMoney(fee)}`);
      g.guestRequests = [...(g.guestRequests ?? []), {
        id: `req-${Date.now()}`, day: g.day, kind: "vip" as const,
        text: `Khách đặt phòng ${tier.name} bối cảnh ${theme.name} (${tier.capacity} người, ${tier.durationMin} phút, setup ${vipSetup.name}, phục vụ ${vipServerStyle === "nu" ? "nữ" : "nam"})`,
        status: "pending" as const,
      }];
      msgs.push(`Đã đặt phòng ${tier.name} · ${theme.name}. Nhân viên riêng ${staffName} đón bạn ở cửa phòng.`);
    });
    setVipTier(tier);
    setVipTheme(theme);
    setVipFee(fee);
    setVipPreview(false);
    setVipEndsAtMin(sessionMin + tier.durationMin);
    setSpeakerReady("vip");
    // Đặt xong là BƯỚC VÀO PHÒNG luôn: cửa mở, nhân viên đón, camera trong phòng.
    // (Muốn ra quán thì bấm "Rời phòng" — phòng vẫn giữ, vào lại bằng nút Vào phòng VIP.)
    setVipInside(true);
    setVipWalk(false);
    setRoam(false);
    setCameraPreset("free");
    setPanel(null);
    setSpeech({
      npcId: "vipserver", speaker: "npc", name: staffName,
      text: vipServerStyle === "nu"
        ? `Em chào anh/chị, em là ${staffName}. Phòng ${theme.name} đã sẵn sàng, em phục vụ riêng suốt buổi ạ!`
        : `Em chào anh/chị, em là ${staffName}. Phòng ${theme.name} đã sẵn sàng, em phục vụ riêng suốt buổi ạ!`,
    });
    setNotice(
      `👑 Đã vào phòng ${tier.name} · bối cảnh ${theme.icon} ${theme.name} (phí ${fmtMoney(fee)}, tối đa ${tier.capacity} người, ${tier.durationMin} phút, ` +
      `chi tiêu món tối thiểu ${fmtMoney(ownerSettings?.vipMinSpend ?? 300)}). ${theme.desc} ` +
      `Nhân viên riêng ${staffName} (${theme.serverOutfit}) đón khách, bưng khay, chỉnh karaoke. Mời thêm bạn — mỗi người một ghế riêng trong phòng.`,
    );
    sfx("levelup");
    sceneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const previewVipTheme = (theme: VipTheme) => {
    setVipTheme(theme);
    setVipPreview(true);
    setVipInside(true);
    setVipWalk(false);
    setRoam(false);
    setCameraPreset("free");
    setPanel(null);
    setNotice(
      `👀 Đang đứng TRONG phòng xem trước bối cảnh ${theme.icon} ${theme.name}: ${theme.desc} Trang trí: ${theme.decor.join(", ")}. ` +
      `Ánh sáng: ${theme.lighting}. Phục vụ riêng mặc ${theme.serverOutfit}. Bấm các chip bối cảnh để đổi phòng xem, "Đi trong phòng" để đi lại, rồi đặt phòng này.`,
    );
    sceneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  /** Vào (lại) phòng VIP đã đặt: cửa mở, nhân viên đón, giữ nguyên hóa đơn/bạn/túi đồ. */
  const enterVipRoom = () => {
    if (!vipTier && !vipPreview) { setPanel("vip"); return; }
    setVipInside(true);
    setVipWalk(false);
    setRoam(false);
    setCameraPreset("free");
    setPanel(null);
    const staffName = ownerSettings?.vipStaffName ?? "Ngọc Anh";
    setSpeech({
      npcId: "vipserver", speaker: "npc", name: staffName,
      text: `Em chào anh/chị, mời anh/chị vào phòng ${vipTheme.name} ạ. Em phục vụ riêng suốt buổi!`,
    });
    setNotice(`👑 Đã vào trong phòng ${vipTier?.name ?? vipPickTier.name} · ${vipTheme.icon} ${vipTheme.name}. Sofa, bàn, TV karaoke, loa/mic, minibar và nhân viên riêng đều ở trong phòng — kéo xoay camera, đổi góc Bàn VIP/Karaoke, hoặc bấm "Đi trong phòng".`);
    sfx("bell");
    sceneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  /** Ra khỏi phòng về sân quán nhưng GIỮ phòng đã đặt (hóa đơn/bạn/túi đồ nguyên vẹn). */
  const leaveVipRoom = () => {
    setVipInside(false);
    setVipWalk(false);
    setPanel(null);
    setCameraPreset("free");
    if (vipPreview && !vipTier) {
      setVipPreview(false);
      setNotice("Đã đóng xem trước, quay lại sân quán.");
    } else {
      setNotice("Bạn ra sân quán hóng gió — phòng VIP vẫn giữ nguyên, hóa đơn/bạn nhậu/túi đồ không mất. Bấm nút Vào phòng VIP để vào lại.");
    }
  };
  /** Trả phòng hẳn (kết thúc đặt phòng). */
  const exitVip = () => {
    setVipTier(null);
    setVipPreview(false);
    setVipInside(false);
    setVipWalk(false);
    setVipEndsAtMin(null);
    setSpeakerReady(null);
    if (singing) stopKaraoke(false);
    setNotice("Bạn trả phòng VIP, quay lại sân quán. Nhân viên riêng cúi chào tạm biệt và nhắc gọi xe về an toàn.");
  };
  /** Bật/tắt đi lại trong phòng: đứng dậy từ sofa / ngồi xuống lại. */
  const toggleVipWalk = () => {
    if (vipWalk) {
      setVipWalk(false);
      roamStateRef.current.moveX = 0;
      roamStateRef.current.moveZ = 0;
      setNotice("Bạn ngồi xuống sofa VIP. Gọi món, hát karaoke hoặc gọi nhân viên riêng ngay tại bàn.");
      return;
    }
    const st = roamStateRef.current;
    st.x = -42 + 3.35; st.z = 3.1; st.heading = -2.35;
    st.moveX = 0; st.moveZ = 0; st.riding = false;
    st.camYaw = 0.75; st.camPitch = 0.38; st.camDist = 4.2;
    st.waypoint = null;
    setVipWalk(true);
    setPanel(null);
    setNotice("🚶 Đi lại trong phòng VIP: joystick hoặc WASD/mũi tên, kéo để xoay camera. Tới gần bàn/TV/minibar/góc chụp ảnh/nhân viên để tương tác, bấm Ngồi xuống sofa khi muốn ngồi.");
  };
  const vipServerAction = (action: "ice" | "order" | "karaoke" | "cake" | "bill" | "ride" | "compliment" | "tip") => {
    const staffName = ownerSettings?.vipStaffName ?? "Ngọc Anh";
    if (action === "tip") {
      if (wallet < 20) { setNotice("Boa nhân viên VIP 20k mà ví khách chưa đủ. Đi làm một việc nhanh nhé!"); openBroke("boa nhân viên VIP 20k"); return; }
      mutate((g) => {
        if (!g.customer) return;
        g.customer.wallet -= 20;
        g.customer.loyalty += 3;
        walletLog(g, `Boa nhân viên VIP ${staffName} -20k`);
      });
      setSpeech({ npcId: "vipserver", speaker: "npc", name: staffName, text: "Em cảm ơn anh/chị nhiều ạ! Em sẽ phục vụ chu đáo hơn nữa." });
      setNotice(`💛 Đã boa ${staffName} 20k một cách lịch sự. +3 loyalty.`);
      sfx("coin");
      return;
    }
    const lines: Record<string, { speech: string; notice: string }> = {
      ice: {
        speech: "Dạ em thêm đá, nước lọc và khăn lạnh cho anh/chị ngay ạ.",
        notice: "Nhân viên VIP riêng bước tới sofa: thêm đá/nước lọc, nhắc uống xen kẽ cho tỉnh táo.",
      },
      order: {
        speech: "Dạ anh/chị xem thực đơn VIP, em ghi món và báo bếp ưu tiên ạ.",
        notice: "Nhân viên riêng đưa thực đơn VIP. Chọn món ở bảng Thực đơn, món sẽ được bưng vào phòng.",
      },
      karaoke: {
        speech: "Dạ em mở TV karaoke, chỉnh loa và mic cho anh/chị hát ạ.",
        notice: "Loa + TV karaoke trong phòng đã sẵn sàng, mic trên giá cạnh sofa. Chọn bài và hát thôi!",
      },
      cake: {
        speech: "Dạ em mang bánh và pháo giấy vào, cả phòng cùng chúc mừng ạ!",
        notice: "Nhân viên mang bánh/sự kiện vào phòng, trang trí theo setup bạn chọn khi đặt phòng.",
      },
      bill: {
        speech: "Dạ em trình hóa đơn chi tiết, anh/chị kiểm tra giúp em ạ.",
        notice: "Hóa đơn phòng VIP được trình tại bàn. Kiểm tra món, chia bill với bạn bè rồi thanh toán.",
      },
      ride: {
        speech: "Dạ em gọi xe về an toàn cho anh/chị, xe tới cửa quán em sẽ báo ạ.",
        notice: "Nhân viên VIP đã gọi xe về an toàn. Đã uống là không lái xe — nhậu văn minh.",
      },
      compliment: {
        speech: "Em cảm ơn anh/chị đã khen ạ! Được phục vụ anh/chị là niềm vui của em.",
        notice: `Bạn khen ${staffName} phục vụ chu đáo, trang phục đẹp. Lời khen lịch sự, +thân thiết với quán.`,
      },
    };
    const line = lines[action];
    if (!line) return;
    setSpeech({ npcId: "vipserver", speaker: "npc", name: staffName, text: line.speech });
    setNotice(line.notice);
    if (action === "ice" || action === "ride") setCivilChoices((c) => c + 1);
    if (action === "order") setPanel("menu");
    if (action === "karaoke") setPanel("karaoke");
    if (action === "bill") setPhase("pay");
    if (action === "ride") setRideHome(true);
    if (action === "compliment") {
      mutate((g) => { if (g.customer) g.customer.loyalty += 2; });
    }
    sfx("bell");
  };

  /* ---------- Sự kiện bàn + yêu cầu gửi chủ quán ---------- */
  const joinTableEvent = (ev: (typeof TABLE_EVENTS)[number]) => {
    if (eventDone.includes(ev.id)) { setNotice("Sự kiện này hôm nay bàn bạn đã tham gia rồi."); return; }
    if (ev.needItem && (bag[ev.needItem] ?? 0) <= 0) {
      const need = guestItemById(ev.needItem);
      setNotice(`Sự kiện cần ${need?.icon ?? ""} ${need?.name ?? "vật phẩm"} — qua tạp hoá đối diện mua trước nhé.`);
      setPanel("shop");
      return;
    }
    if (wallet < ev.cost) { setNotice(`Sự kiện tốn ${fmtMoney(ev.cost)}, ví khách chưa đủ. Đi làm kiếm thêm hoặc chọn sự kiện miễn phí nhé.`); openBroke(`sự kiện ${ev.name} ${fmtMoney(ev.cost)}`); return; }
    mutate((g, msgs) => {
      if (!g.customer) return;
      const c = g.customer;
      c.wallet -= ev.cost;
      c.loyalty += ev.loyalty;
      if (ev.needItem) c.bag[ev.needItem] = Math.max(0, (c.bag[ev.needItem] ?? 0) - 1);
      if (activeBuddy?.phase === "seated") bumpFriendship(g, activeBuddy.buddy.id, ev.friendship);
      if (ev.civil) g.civil += ev.civil;
      if (ev.id === "ev-football" && Math.random() > 0.45) grantGuestItem(g, "g-coupon", 1, msgs);
      if (ev.id === "ev-surprise" || ev.id === "ev-lucky") grantGuestItem(g, "g-stamp", 1, msgs);
      if (ev.id === "ev-reunion") {
        c.counters.photosTaken += 1;
        c.photos.unshift(`Ngày ${g.day}: hội ngộ tại ${sceneName}`);
      }
      walletLog(g, `Sự kiện ${ev.name} -${fmtMoney(ev.cost)} (+${ev.loyalty} loyalty)`);
      checkGuestQuests(g, msgs);
    });
    setEventDone((d) => [...d, ev.id]);
    setSpeech({ npcId: activeBuddy?.phase === "seated" ? "buddy" : "linh", speaker: "npc", name: activeBuddy?.phase === "seated" ? activeBuddy.buddy.name : "MC của quán", text: `${ev.icon} ${ev.name} bắt đầu! Cả bàn vui lên nào!` });
    setNotice(`${ev.icon} ${ev.name}: ${ev.desc} Thưởng: ${ev.reward}. Xong sự kiện nhân viên dọn bàn sạch sẽ.`);
    sfx("levelup");
  };
  const sendGuestRequest = (kind: "tip" | "rate" | "gift" | "song" | "reserve" | "compliment", text: string) => {
    mutate((g, msgs) => {
      g.guestRequests = [...(g.guestRequests ?? []), {
        id: `req-${Date.now()}`, day: g.day, kind, text, status: "pending" as const,
      }].slice(-20);
      msgs.push("Đã gửi tới chủ quán. Chủ quán sẽ phản hồi ở màn hình chủ quán.");
    });
    setNotice("Đã gửi yêu cầu tới chủ quán (boa/đánh giá/tặng quà/yêu cầu bài/đặt bàn).");
  };

  const buddyShare = seatedBuddies.length
    ? splitMode === "split"
      ? Math.round(((billTotal + buddyOrderTotal) / (seatedBuddies.length + 1)) * seatedBuddies.length)
      : splitMode === "treat" ? 0
      : buddyOrderTotal
    : 0;
  const finishVisit = () => {
    const gross = billTotal + tip + (splitMode !== "self" ? buddyOrderTotal : 0);
    const totalPay = Math.max(0, gross - couponDiscount - (splitMode === "self" ? 0 : buddyShare));
    if (totalPay > wallet) {
      setNotice(`Ví khách còn ${fmtMoney(wallet)}, cần thanh toán ${fmtMoney(totalPay)}. Giảm boa, dùng coupon, chia bill với bạn, ghi sổ nợ quán hoặc đi làm kiếm thêm — không kẹt đâu!`);
      openBroke(`hóa đơn ${fmtMoney(totalPay)}`);
      return;
    }
    if (vipTier && billTotal < (ownerSettings?.vipMinSpend ?? 300)) {
      setNotice(`Phòng VIP yêu cầu chi tiêu tối thiểu ${fmtMoney(ownerSettings?.vipMinSpend ?? 300)} (hóa đơn món đang ${fmtMoney(billTotal)}). Gọi thêm món VIP nhé.`);
      return;
    }
    const civilGain = civilChoices + (rideHome ? 2 : 0) + (drinks === 0 ? 1 : 0);
    const baseXp = 30 + Math.min(ordered.length, 5) * 12 + chatXp + eventXp;
    const xpGain = Math.round(baseXp * xpMultiplier(level) * (firstVisitToday ? 1 : 0.2));
    const loyaltyGain = Math.floor(totalPay / 25) + (review >= 4 ? 5 : 0) + (rideHome ? 4 : 0);
    const lines: string[] = [];
    mutate((g, msgs) => {
      g.civil += civilGain;
      if (firstVisitToday && review >= 4) g.reputation = Math.min(100, g.reputation + 2);
      if (firstVisitToday && review <= 2) g.reputation = Math.max(0, g.reputation - 1);
      if (!g.customer) return;
      const c = g.customer;
      c.wallet -= totalPay;
      c.loyalty += loyaltyGain;
      c.visits += 1;
      c.spent += totalPay;
      c.reviews += 1;
      c.civilChoices += civilGain;
      c.eventsDone += eventDone.length;
      c.chatsDone += chatted.length;
      if (rideHome) c.counters.safeRides += 1;
      for (const b of seatedBuddies) bumpFriendship(g, b.buddy.id, splitMode === "treat" ? 4 : 3);
      walletLog(g, `Thanh toán bàn${vipTier ? ` phòng ${vipTier.name}` : ""} -${fmtMoney(totalPay)} (+${loyaltyGain} loyalty)`);
      // mốc chi tiêu khách quen
      for (const milestone of [500, 1500, 3000, 6000, 12000]) {
        if (c.spent >= milestone && !c.spendMilestones.includes(milestone)) {
          c.spendMilestones.push(milestone);
          grantGuestItem(g, milestone >= 3000 ? "g-cake" : "g-coupon", 1, msgs);
          msgs.push(`Mốc chi tiêu khách quen ${fmtMoney(milestone)}: nhận quà tri ân!`);
        }
      }
      // sinh nhật khách / bạn nhậu hôm nay
      if (c.birthdayDay > 0 && g.day % 30 === c.birthdayDay % 30) {
        grantGuestItem(g, "g-cake", 1, msgs);
        msgs.push("Sinh nhật của bạn hôm nay! Quán tặng bánh sinh nhật mini.");
      }
      for (const npcId of chatted) {
        if (!g.dayFlags.includes(`chat-${npcId}`)) g.dayFlags.push(`chat-${npcId}`);
      }
      if (!g.dayFlags.includes("customer-visit")) g.dayFlags.push("customer-visit");
      const firstDish = ordered.find((o) => !EXTRA_MENU.some((e) => e.id === o.id) && !VIP_MENU.some((e) => e.id === o.id));
      if (firstVisitToday && firstDish) {
        const dishName = itemOf(firstDish.id)?.name ?? firstDish.id;
        if (!c.recipes.includes(dishName)) {
          c.recipes.push(dishName);
          msgs.push(`Học được công thức kỷ niệm: ${dishName} (${c.recipes.length} công thức đã sưu tầm)`);
          lines.push(`Công thức mới: ${dishName}`);
        }
      }
      g.guestRequests = [...(g.guestRequests ?? []), {
        id: `req-${Date.now()}`, day: g.day, kind: "rate" as const,
        text: `Khách đánh giá ${review} sao, boa ${fmtMoney(tip)}, chi ${fmtMoney(totalPay)}${vipTier ? ` tại phòng ${vipTier.name}` : ""}`,
        status: "pending" as const,
      }].slice(-20);
      checkGuestQuests(g, msgs);
      g.log.unshift(`Ngày ${g.day}: ghé quán vai khách, chi ${fmtMoney(totalPay)}, đánh giá ${review} sao.`);
      addXp(g, xpGain, msgs);
      msgs.push(`Kết thúc lượt khách nhậu: +${xpGain} XP, +${civilGain} nhậu văn minh, +${loyaltyGain} loyalty${firstVisitToday ? "" : " (lượt phụ trong ngày: XP giảm để tránh farm)"}.`);
    });
    lines.unshift(`Đã thanh toán từ ví khách ${fmtMoney(totalPay)} (món ${fmtMoney(billTotal)} + boa ${fmtMoney(tip)}${couponDiscount ? ` − coupon ${fmtMoney(couponDiscount)}` : ""}${splitMode !== "self" && seatedBuddies.length ? ` · ${splitMode === "treat" ? `bạn mời cả bàn (${seatedBuddies.map((b) => b.buddy.name).join(", ")})` : `${seatedBuddies.map((b) => b.buddy.name).join(", ")} chia bill ${seatedBuddies.length + 1} người`}` : ""}) · Đánh giá ${review} sao`);
    lines.push(`+${xpGain} XP · +${civilGain} điểm nhậu văn minh · +${loyaltyGain} loyalty (${guestTitle(loyalty + loyaltyGain)})`);
    if (rideHome) lines.push("Đã gọi xe về an toàn. Chú Ba gật đầu: “Vậy mới là khách quen của quán.” Bạn nhậu nhắn tin kiểm tra bạn về tới nhà chưa.");
    if (seatedBuddies.length) lines.push(`${seatedBuddies.map((b) => b.buddy.name).join(", ")} chào tạm biệt, hẹn lần sau lại gọi nhau tới bàn quen.`);
    setSummary(lines);
    setPhase("done");
    if (singing) stopKaraoke(false);
    sfx("coin");
  };

  const resetSession = () => {
    setPhase("menu"); setCart([]); setOrdered([]); setPlaced(false); setTip(0); setReview(5);
    setRideHome(false); setCivilChoices(0); setStoppedAlcohol(false);
    setChatNpc(null); setChatReply(""); setPlayerLine(""); setSpeech(null); setRoundStart(0);
    setEvent(null); setKaraokeHits(0); setKaraokeOn(false);
    setCouponDiscount(0); setVipFee(0); setSplitMode("self");
    setNotice("Một lượt ghé quán mới. Lượt phụ trong cùng ngày nhận ít XP hơn để cân bằng kinh tế.");
  };

  const sceneTables = [
    { id: 0, customer: { seed: 7, stage: "order" as const } },
    { id: 1, customer: null },
    { id: 2, customer: { seed: 12, stage: "order" as const } },
    { id: 3, customer: { seed: 21, stage: "order" as const } },
    { id: 4, customer: null },
    { id: 5, customer: null }, // bàn quen của Bác Năm
  ];
  const overlayThumbs = (ids: string[], eatenFlags?: boolean[]) => (
    <span className="mt-1 flex flex-wrap justify-center gap-1">
      {ids.slice(0, 6).map((id, i) => (
        <span key={`${id}-${i}`} className="relative block">
          <DishImage dishId={id} badge className={`h-9 w-11 rounded-md ring-1 ring-amber-100/40 ${eatenFlags?.[i] ? "opacity-45 saturate-50" : ""}`} />
          {isHotDish(itemOf(id)) && !eatenFlags?.[i] && <Steam />}
          {eatenFlags?.[i] && (
            <span className="absolute inset-0 grid place-items-center text-sm font-black text-emerald-300">✓</span>
          )}
        </span>
      ))}
      {ids.length > 6 && (
        <span className="grid h-9 w-9 place-items-center rounded-md bg-black/60 text-[11px] font-extrabold text-amber-100">
          +{ids.length - 6}
        </span>
      )}
    </span>
  );
  const overlays: TableOverlay[] = sceneTables.map((tb) => ({
    id: tb.id,
    ariaLabel: tb.id === 1 ? "Bàn của bạn" : tb.id === 5 ? "Bàn của Bác Năm — bấm để trò chuyện" : `Bàn khách quen ${tb.id + 1} — bấm để chào`,
    highlight: tb.id === 1,
    urgent: false,
    content: tb.id === 1 ? (
      <span className="block w-40 text-center">
        <span className="block text-xs font-extrabold text-emerald-200">Bàn của {game.character.name}</span>
        <span className="block text-[11px] font-semibold text-amber-100/85">
          {phase === "menu" ? (cart.length ? `Đã chọn ${cart.length} món` : ordered.length ? `Hóa đơn ${fmtMoney(billTotal)} · gọi thêm?` : "Đang xem thực đơn")
            : phase === "ordered" ? "Linh: “À, có ngay!”"
            : phase === "waiting" ? "Bếp đang làm món của bạn…"
            : phase === "serving" ? (placed ? "Món đã đặt lên bàn!" : "Linh đang bưng món tới…")
            : phase === "eating" ? `Món trên bàn · hóa đơn ${fmtMoney(billTotal)}`
            : phase === "pay" ? "Đang tính tiền" : "Khách quen của quán"}
        </span>
        {phase === "menu" && (ordered.length > 0 || cart.length > 0) &&
          overlayThumbs([...ordered.filter((o) => o.served).map((o) => o.id), ...cart])}
        {(phase === "ordered" || phase === "waiting" || phase === "serving") &&
          overlayThumbs(ordered.map((o) => o.id), ordered.map((o) => o.eaten))}
        {(phase === "eating" || phase === "pay") && ordered.length > 0 &&
          overlayThumbs(ordered.map((o) => o.id), ordered.map((o) => o.eaten))}
        {(phase === "eating" || phase === "pay") && ordered.length > 0 && (
          <span className="mt-1 block text-[10px] leading-tight text-amber-100/75">
            {ordered.map((o) => itemOf(o.id)?.name).join(" · ")}
          </span>
        )}
      </span>
    ) : (
      <span className="block text-center text-[11px] font-bold text-amber-100/90">
        {tb.id === 5 ? "Bác Năm · bấm để trò chuyện" : tb.customer ? "Khách quen · bấm để chào" : "Bàn trống"}
      </span>
    ),
  }));

  const dockBtn = (
    id: typeof panel, Icon: typeof UtensilsCrossed, label: string, badge?: string,
  ) => (
    <button key={label} type="button" aria-pressed={panel === id} aria-label={label} title={label}
      onClick={() => setPanel(panel === id ? null : id)}
      className={`relative flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl text-[8.5px] font-extrabold shadow-lg backdrop-blur-sm transition-colors ${
        panel === id ? "bg-amber-500 text-[#2a1a05]" : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"
      }`}>
      <Icon size={19} />
      {label}
      {badge && (
        <span className="absolute -right-1 -top-1 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-black text-emerald-950 shadow">
          {badge}
        </span>
      )}
    </button>
  );

  const inVipRoom = vipInside && (!!vipTier || vipPreview);
  panelRef.current = panel;
  chatNpcRef.current = chatNpc;
  vipInsideRef.current = inVipRoom;
  const vipTimeLeft = vipTier && vipEndsAtMin !== null ? Math.max(0, vipEndsAtMin - sessionMin) : null;
  // 1.000 tình huống bất ngờ quanh quán (vai khách): lựa chọn đổi ví khách,
  // loyalty, uy tín, văn minh, năng lượng đi làm và XP — không có quyền quản lý quán.
  const surprise = useSurpriseEvents({
    role: "guest",
    level,
    enabled: !inVipRoom,
    onEffect: (fx, event, choice) => {
      mutate((g, msgs) => {
        if (g.customer) {
          g.customer.wallet = Math.max(0, g.customer.wallet + fx.moneyK);
          g.customer.loyalty = Math.max(0, g.customer.loyalty + fx.loyalty);
          if (g.customer.work) {
            g.customer.work.energy = Math.max(0, Math.min(100, g.customer.work.energy + fx.energy));
          }
          if (fx.moneyK) walletLog(g, `Tình huống ${event.id} (${event.title}): ${fx.moneyK > 0 ? "+" : ""}${fmtMoney(fx.moneyK)}`);
        }
        g.reputation = Math.max(0, Math.min(100, g.reputation + fx.reputation));
        g.civil = Math.max(0, g.civil + fx.civil);
        if (fx.xp) addXp(g, fx.xp, msgs);
        g.log.unshift(`Ngày ${g.day}: tình huống ${event.id} ${event.title} — ${choice.label}.`);
      });
      setNotice(`${event.icon} ${event.title} — ${choice.label}. ${choice.outcome} (${formatEffects(fx)})`);
    },
  });

  return (
    <div className="mx-auto max-w-[1400px] px-1.5 pb-3 sm:px-3">
      <div ref={sceneRef}
        className="relative min-h-[440px] overflow-hidden rounded-2xl border border-amber-100/20 shadow-2xl"
        style={{ height: "var(--gqn-scene-h, calc(100dvh - 110px))" }}>
        <Tavern3D
          tables={sceneTables}
          overlays={overlays}
          character={game.character}
          tierIndex={tierIdx}
          tierName={`${tier.short} · ${sceneName}`}
          visual={roam && roamSky !== "night" ? { ...visual, sky: roamSky === "day" ? "#8fc3e8" : "#c97a52", facade: "#c8a878" } : visual}
          customerMode
          roam={vipWalk || roam}
          roamState={roamStateRef.current}
          objectivePos={roam && !vipWalk ? (activeJob && (activeJob.stage === "travel" || activeJob.stage === "report") ? activeJob.job.pos : objective.pos) : null}
          resetNonce={resetNonce}
          playerTableId={1}
          servedDishes={ordered.filter((o) => o.served)}
          servingDishIds={roundItems.map((o) => o.id)}
          serverAt={serverAt}
          talkNpcId={chatNpc?.id ?? null}
          speech={speech}
          cameraPreset={cameraPreset}
          karaokeOn={karaokeOn}
          buddies={buddies.map((b) => ({
            key: b.key, color: b.buddy.color, gender: b.buddy.gender,
            phase: b.phase, seatIndex: b.seatIndex, name: b.buddy.name,
          }))}
          uniformTheme={uniformTheme}
          vipTier={inVipRoom ? (vipTier?.name ?? vipPickTier.name) : null}
          vipThemeId={vipTheme.id}
          vipThemeName={vipTheme.name}
          vipServerStyle={vipServerStyle}
          vipServerColor={vipTheme.serverColor}
          vipLight={vipLight}
          lotterySellerAllowed={ownerSettings?.lotterySellerAllowed ?? true}
          streetEvent={surprise.visual}
          onNpcClick={(npcId) => {
            if (npcId === "veso") { callCoTu(true); return; }
            if (npcId === "taphoa") { startChat(CO_SAU_CHAT); return; }
            const npc = NPC_CHATS.find((n) => n.id === npcId);
            if (npc) { startChat(npc); return; }
            if (npcId === "linh") { startChat(STAFF_CHAT); return; }
            if (npcId === "vipserver") { startChat(VIP_SERVER_CHAT); return; }
            if (npcId === "buddy") { setNotice("Bạn nhậu nâng ly DÔ chào bạn! Bấm icon Bạn bè để rủ ngồi chung, tặng quà."); return; }
          }}
          onTableClick={(id) => {
            if (id === 1) { setNotice("Đây là bàn của bạn. Kéo để xoay camera, bấm icon thực đơn để gọi món."); return; }
            if (id === 5) { startChat(NPC_CHATS[3]!); return; }
            if (id === 0) { startChat(NPC_CHATS[2]!); return; }
            const guestChat = GUEST_TABLE_CHATS[id];
            if (guestChat) { startChat(guestChat); return; }
            setNotice("Bàn trống — khách quen sẽ ghé ngồi lát nữa.");
          }}
        />

        {surprise.layer}
        {/* badge trạng thái góc trái */}
        <div className="absolute left-2 top-2 z-20 flex max-w-[calc(100%-84px)] flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-extrabold text-amber-50 backdrop-blur-sm">
            <Beer size={14} className="text-amber-400" /> {inVipRoom ? `Trong phòng ${vipTier?.name ?? vipPickTier.name} · ${vipTheme.name}${vipPreview && !vipTier ? " (xem trước)" : ""}` : vipTier ? `Đã đặt ${vipTier.name} · ${vipTheme.name}` : "Khách nhậu"} · Lv{level}
          </span>
          <span className="hidden rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-bold text-amber-100/85 backdrop-blur-sm sm:block">
            {tier.short} · {sceneName}
          </span>
          <button type="button" onClick={() => setPanel("jobs")} aria-label="Mở bảng việc làm kiếm tiền"
            className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-extrabold backdrop-blur-sm ${walletLow ? "bg-red-600 text-white" : "bg-black/60"}`}
            title="Ví riêng của vai khách — bấm để đi làm kiếm tiền">
            <Wallet size={14} className="text-amber-400" /> Ví khách {fmtMoney(wallet)}{walletLow ? " · hết tiền? Đi làm!" : ""}
          </button>
          <span className="hidden items-center gap-1 rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-extrabold text-emerald-200 backdrop-blur-sm sm:flex" title="Năng lượng đi làm của vai khách">
            ⚡ {workEnergy}/100
          </span>
          {debt && (
            <button type="button" onClick={() => setPanel("jobs")} aria-label="Xem sổ nợ và trả nợ"
              className="flex items-center gap-1 rounded-full bg-orange-600 px-2.5 py-1.5 text-xs font-extrabold text-white backdrop-blur-sm">
              📒 Nợ {fmtMoney(debt.amount)} · hạn ngày {debt.dueDay}
            </button>
          )}
          <span className="hidden items-center gap-1 rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-extrabold text-pink-200 backdrop-blur-sm sm:flex" title="Điểm khách quen">
            <Heart size={14} /> {loyalty} · {guestTitle(loyalty)}
          </span>
          <span className="hidden rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-bold text-sky-200 backdrop-blur-sm md:block" title="Giờ trong buổi nhậu">
            🕖 {clockLabel}{vipTier ? ` · ${vipTier.name}` : ""}
          </span>
          {ordered.length > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-950/80 px-2.5 py-1.5 text-xs font-extrabold text-emerald-200 ring-1 ring-emerald-300/40 backdrop-blur-sm">
              <Receipt size={14} /> Hóa đơn {fmtMoney(billTotal)}
            </span>
          )}
          <button type="button" onClick={onExitToOwner} aria-label="Ra sảnh đổi vai" title="Ra sảnh để đổi vai (xác nhận)"
            className="flex items-center gap-1.5 rounded-full bg-amber-500 px-2.5 py-1.5 text-xs font-extrabold text-[#2a1a05] shadow backdrop-blur-sm">
            <Store size={14} /> Sảnh đổi vai
          </button>
        </div>

        {/* hướng dẫn lần đầu: tìm cô Tư bán vé số */}
        {lotteryBought === 0 && panel !== "lottery" && !inVipRoom && (
          <button type="button" onClick={() => callCoTu(true)}
            aria-label="Tìm cô Tư bán vé số, gọi cô tới bàn"
            className="absolute left-2 top-24 z-40 flex max-w-[calc(100%-16px)] items-center gap-2 rounded-full bg-pink-600 px-3.5 py-2.5 text-left text-xs font-extrabold text-white shadow-2xl ring-2 ring-pink-200 sm:top-auto sm:bottom-3">
            🎟️ Nhiệm vụ: Tìm cô Tư bán vé số
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-black text-pink-700">Gọi cô tới bàn</span>
          </button>
        )}

        {/* dock chức năng: mobile nằm đáy (ngón cái), desktop dọc bên phải */}
        <nav className="absolute inset-x-1 bottom-1 z-20 flex gap-1.5 overflow-x-auto pb-safe sm:inset-x-auto sm:bottom-auto sm:right-2 sm:top-1/2 sm:max-h-[calc(100%-12px)] sm:-translate-y-1/2 sm:flex-col sm:overflow-x-hidden sm:overflow-y-auto sm:pr-0.5" aria-label="Chức năng vai khách nhậu">
          {dockBtn("menu", UtensilsCrossed, "Thực đơn", cart.length ? `${cart.length}` : undefined)}
          {dockBtn("table", ChefHat, "Trên bàn", ordered.filter((o) => o.served).length ? `${ordered.filter((o) => o.served).length}` : undefined)}
          {dockBtn("bag", Backpack, "Túi đồ", bagCount ? `${bagCount}` : undefined)}
          {dockBtn("shop", ShoppingBasket, "Tạp hoá", shopCartCount ? `${shopCartCount}` : undefined)}
          {dockBtn("buddies", Phone, "Gọi bạn", seatedBuddies.length ? `${seatedBuddies.length}` : buddies.length ? "…" : undefined)}
          {dockBtn("karaoke", Mic, "Karaoke", singing ? "♪" : undefined)}
          {dockBtn("vip", Crown, "Phòng VIP", vipTier ? "✓" : undefined)}
          {dockBtn("jobs", Briefcase, "Việc làm", walletLow || debt ? "!" : activeJob ? "…" : undefined)}
          {dockBtn("lottery", Ticket, "Vé số", lotteryBadge ? `${lotteryBadge} trúng` : undefined)}
          {dockBtn("bill", Receipt, "Hóa đơn", ordered.length ? fmtMoney(billTotal) : undefined)}
          {dockBtn("chat", MessageCircle, "Trò chuyện")}
          {dockBtn("events", PartyPopper, "Sự kiện")}
          {surprise.dockButton}
          <button type="button" aria-label="Mở nhạc của bạn" title="Mở nhạc: lo-fi / YouTube"
            onClick={() => window.dispatchEvent(new CustomEvent("gqn-open-music"))}
            className="flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl bg-red-700 text-[8.5px] font-extrabold text-white shadow-lg ring-1 ring-red-200/40">
            <Music size={21} />
            Nhạc
          </button>
          <FullscreenButton compact />
          <button type="button" aria-pressed={inVipRoom ? vipWalk : roam}
            aria-label={inVipRoom ? (vipWalk ? "Ngồi xuống sofa VIP" : "Đi lại trong phòng VIP") : "Đi dạo quanh quán"}
            title={inVipRoom ? "Đi lại trong phòng VIP / ngồi xuống sofa" : "Đi dạo quanh quán (thế giới mở)"}
            onClick={() => {
              if (inVipRoom) { toggleVipWalk(); return; }
              const next = !roam;
              setRoam(next);
              if (next) {
                setPanel(null);
                setNotice("Đi dạo quanh quán & khu phố: WASD/joystick di chuyển, kéo để xoay camera, tới gần người/bàn/xe để tương tác.");
              }
            }}
            className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl text-[8.5px] font-extrabold shadow-lg backdrop-blur-sm ${(inVipRoom ? vipWalk : roam) ? "bg-emerald-500 text-emerald-950" : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"}`}>
            <Footprints size={21} />
            {inVipRoom ? (vipWalk ? "Ngồi sofa" : "Đi trong phòng") : "Đi dạo"}
          </button>
          <button type="button" aria-label="Gọi nhân viên" title="Gọi nhân viên"
            onClick={() => startChat(STAFF_CHAT)}
            className="flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl bg-sky-700/90 text-[8.5px] font-extrabold text-white shadow-lg ring-1 ring-sky-200/40 backdrop-blur-sm">
            <BellRing size={21} />
            Nhân viên
          </button>
          <CameraDock preset={cameraPreset} vipMode={inVipRoom} onChange={(preset) => {
            setCameraPreset(preset);
            setNotice(inVipRoom
              ? preset === "pov" ? "Góc POV trong phòng VIP — kéo để nhìn quanh sofa, TV, minibar và cửa phòng."
                : preset === "viptable" ? "Góc Bàn VIP: sofa, bàn, món ăn và bạn nhậu."
                : preset === "karaoke" ? "Góc Karaoke/TV: màn hình lời bài hát, loa và mic."
                : preset === "character" ? "Góc nhân vật trong phòng VIP."
                : preset === "top" ? "Góc trên cao trong phòng: thấy toàn bộ sofa/bàn/minibar."
                : "Góc tự do trong phòng VIP: kéo xoay, camera không xuyên tường."
              : preset === "pov"
              ? "Góc POV từ mắt bạn — kéo trên màn hình để nhìn quanh quán và đường phố."
              : preset === "owner" ? "Góc chủ quán: từ bếp/quầy nhìn ra các bàn."
              : preset === "neighbor" ? "Góc bàn bên: ngồi bàn kế bên nhìn sang bàn của bạn."
              : preset === "character" ? "Góc nhân vật: sau vai bạn, thấy cả bàn và món."
              : preset === "top" ? "Góc trên cao: toàn cảnh quán và xe qua lại ngoài đường."
              : "Góc tự do: kéo để xoay quanh quán.");
          }} />
        </nav>

        {(phase === "ordered" || phase === "waiting" || phase === "serving") && roundItems.length > 0 && (
          <div className="anim-serve pointer-events-none absolute bottom-12 left-1/2 z-20 w-[min(430px,calc(100%-92px))] -translate-x-1/2 rounded-2xl border border-amber-200/35 bg-[#171208]/92 px-3 py-2 shadow-2xl backdrop-blur-sm" role="status">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl" aria-hidden="true">{phase === "waiting" ? "👨‍🍳" : "🙋‍♀️"}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-extrabold text-amber-100">
                  {phase === "ordered" ? "Linh: “À, có ngay!” — đang vào bếp báo món"
                    : phase === "waiting" ? "Bếp đang làm món của bạn…"
                    : placed ? "Linh đã đặt món lên bàn!" : "Linh đang bưng món ra bàn của bạn…"}
                </span>
                <span className="block text-[11px] text-amber-100/70">
                  {roundItems.map((o) => `${itemOf(o.id)?.icon ?? ""} ${itemOf(o.id)?.name ?? o.id}`).join(" · ")}
                </span>
              </span>
              <span className="anim-tray flex gap-1">
                {roundItems.slice(0, 4).map((o, i) => (
                  <span key={i} className="relative block">
                    <DishImage dishId={o.id} badge className="h-10 w-12 rounded-lg ring-1 ring-amber-100/40" />
                    {isHotDish(itemOf(o.id)) && <Steam />}
                  </span>
                ))}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/50">
              <div className="h-full bg-amber-400 transition-all duration-200"
                style={{ width: phase === "ordered" ? "18%" : phase === "waiting" ? `${18 + (1 - waitLeft / waitTotal) * 52}%` : placed ? "100%" : "88%" }} />
            </div>
          </div>
        )}

        {roam && !inVipRoom && (
          <RoamHud
            state={roamStateRef.current}
            targetLabel={roamTargetLabel}
            objectiveLabel={objective.label}
            objectivePos={objective.pos}
            onAction={roamAction}
            onExit={() => { setRoam(false); setNotice("Bạn quay lại bàn quen của mình."); }}
            skyMode={roamSky}
            onCycleSky={() => setRoamSky((m) => (m === "night" ? "dusk" : m === "dusk" ? "day" : "night"))}
            regionId={visual.regionId}
            backdrop={visual.backdrop}
          />
        )}
        {/* Thanh điều khiển phòng VIP: vào/ra phòng, đi lại, gọi phục vụ, đổi bối cảnh xem trước */}
        {inVipRoom && (
          <>
            <VipRoomHud
              state={roamStateRef.current}
              walking={vipWalk}
              roomLabel={`${vipTier?.name ?? vipPickTier.name} · ${vipTheme.icon} ${vipTheme.name}${vipPreview && !vipTier ? " · xem trước" : ""}`}
              timeLabel={vipTimeLeft !== null ? `Còn ${vipTimeLeft} phút` : "Chưa đặt phòng"}
              guestLabel={`${buddies.length + 1}/${(vipTier ?? vipPickTier).capacity} người`}
            />
            <div className="absolute bottom-12 left-1/2 z-30 flex w-max max-w-[calc(100%-92px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5"
              role="group" aria-label="Điều khiển phòng VIP">
              <button type="button" onClick={toggleVipWalk} aria-pressed={vipWalk}
                className="px-btn bg-emerald-500 px-3 py-2 text-xs text-emerald-950 shadow-xl">
                {vipWalk ? "🛋️ Ngồi xuống sofa" : "🚶 Đi trong phòng"}
              </button>
              <button type="button" onClick={() => vipServerAction("ice")}
                className="px-btn bg-yellow-500 px-3 py-2 text-xs text-yellow-950 shadow-xl">
                🔔 Gọi phục vụ riêng
              </button>
              <button type="button" onClick={() => setPanel("menu")}
                className="px-btn bg-black/70 px-3 py-2 text-xs text-amber-50 shadow-xl">
                🍽️ Gọi món
              </button>
              <button type="button" onClick={() => setPanel("karaoke")}
                className="px-btn bg-fuchsia-700 px-3 py-2 text-xs text-white shadow-xl">
                🎤 Karaoke
              </button>
              {vipPreview && !vipTier && (
                <button type="button" onClick={() => bookVip(vipPickTier, vipTheme)}
                  className="px-btn bg-amber-500 px-3 py-2 text-xs text-amber-950 shadow-xl">
                  👑 Đặt phòng này & ở lại
                </button>
              )}
              {vipWalk && roamTargetLabel && (
                <button type="button" onClick={roamAction}
                  className="px-btn bg-sky-500 px-3 py-2 text-xs text-sky-950 shadow-xl">
                  ✋ {roamTargetLabel} (E)
                </button>
              )}
              <button type="button" onClick={leaveVipRoom}
                className="px-btn bg-red-800 px-3 py-2 text-xs text-white shadow-xl">
                🚪 Rời phòng
              </button>
            </div>
            {vipPreview && !vipTier && (
              <div className="absolute left-1/2 top-14 z-30 flex max-w-[calc(100%-92px)] -translate-x-1/2 gap-1 overflow-x-auto pb-1"
                role="group" aria-label="Đổi bối cảnh xem trước trong phòng">
                {enabledVipThemes.map((theme) => (
                  <button key={theme.id} type="button" aria-pressed={vipTheme.id === theme.id}
                    aria-label={`Xem bối cảnh ${theme.name} trong phòng`}
                    onClick={() => previewVipTheme(theme)}
                    className={`shrink-0 rounded-full px-2.5 py-1.5 text-[11px] font-extrabold shadow ${vipTheme.id === theme.id ? "bg-yellow-500 text-yellow-950" : "bg-black/65 text-amber-50 ring-1 ring-amber-100/25"}`}>
                    {theme.icon} {theme.name}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {!inVipRoom && vipTier && (
          <button type="button" onClick={enterVipRoom}
            className="px-btn anim-pop absolute bottom-16 left-1/2 z-40 w-max max-w-[calc(100%-92px)] -translate-x-1/2 bg-yellow-500 px-5 py-3 text-base text-yellow-950 shadow-2xl">
            👑 Vào phòng VIP {vipTier.name} · {vipTheme.name}
            {vipTimeLeft !== null ? ` · còn ${vipTimeLeft} phút` : ""}
          </button>
        )}

        {phase === "menu" && cart.length > 0 && !roam && (
          <button type="button" onClick={confirmOrder}
            className="px-btn anim-pop absolute bottom-16 left-1/2 z-40 w-max max-w-[calc(100%-92px)] -translate-x-1/2 bg-emerald-500 px-5 py-3 text-base text-emerald-950 shadow-2xl">
            {ordered.length ? "Gọi thêm" : "Gọi"} {cart.length} món · {fmtMoney(cartTotal)} — bếp làm ngay
          </button>
        )}
        {noticeVisible && (
          <div role="status" className={`anim-pop absolute bottom-2 left-2 z-10 flex ${roam ? "hidden" : ""} max-w-[min(520px,calc(100%-92px))] items-start gap-2 rounded-xl bg-black/68 px-2.5 py-1.5 text-[11px] font-semibold leading-snug text-amber-100 shadow-lg backdrop-blur-sm sm:text-xs`}>
            <span className="line-clamp-2 flex-1">{notice}</span>
            <button type="button" onClick={() => setNoticeVisible(false)}
              aria-label="Đóng thông báo hướng dẫn"
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/15 text-amber-50">
              <X size={13} />
            </button>
          </div>
        )}
        {cameraHintVisible && (
          <div className="pointer-events-none absolute bottom-2 right-[64px] z-10 hidden rounded-lg bg-black/45 px-2 py-1 text-[10px] font-semibold text-amber-50/80 backdrop-blur-sm lg:block">
            Kéo xoay · cuộn/chụm zoom · chuột phải kéo dịch chuyển
          </div>
        )}

        {/* panel mở chồng lên cảnh */}
        {panel && (
          <div className="anim-pop absolute inset-x-1 bottom-[60px] z-30 max-h-[62%] overflow-y-auto rounded-2xl border border-amber-100/25 bg-[#171208]/95 shadow-2xl backdrop-blur-md sm:inset-x-auto sm:left-3 sm:bottom-14 sm:max-h-[58%] sm:w-[min(620px,calc(100%-96px))]"
            role="region" aria-label="Bảng chức năng">
            <div className="sticky top-0 z-10 flex items-center justify-between bg-[#171208]/95 px-3 py-2">
              <span className="text-xs font-extrabold uppercase tracking-wide text-amber-300">
                {panel === "menu" ? (ordered.length ? "Gọi thêm món" : vipTier ? `Thực đơn phòng ${vipTier.name}` : "Thực đơn")
                  : panel === "table" ? "Món trên bàn của bạn"
                  : panel === "bill" ? "Hóa đơn đang chạy"
                  : panel === "bag" ? `Túi đồ khách (${bagCount}/${GUEST_BAG_CAPACITY})`
                  : panel === "shop" ? "Tạp hoá Cô Sáu — đối diện quán"
                  : panel === "buddies" ? "Gọi bạn nhậu tới bàn"
                  : panel === "karaoke" ? "Karaoke loa kẹo kéo"
                  : panel === "vip" ? "Phòng VIP · bối cảnh & phục vụ riêng"
                  : panel === "jobs" ? "Việc làm kiếm tiền nhậu"
                  : panel === "lottery" ? "Cô Tư bán vé số — vé mô phỏng"
                  : panel === "chat" ? "Giao lưu trong quán" : "Sự kiện tối nay"}
              </span>
              <button type="button" aria-label="Đóng bảng" onClick={() => setPanel(null)}
                className="grid h-9 w-9 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25">
                <X size={17} />
              </button>
            </div>
            <div className="space-y-3 px-3 pb-3">
          {phase === "menu" && panel === "menu" && (
            <section className="px-panel p-4" aria-label="Thực đơn khách nhậu">
              <h3 className="flex items-center gap-2 font-extrabold">
                <UtensilsCrossed size={18} className="text-amber-400" />
                {ordered.length ? "Gọi thêm món" : "Thực đơn hôm nay"}
              </h3>
              {ordered.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl bg-emerald-950/60 px-2.5 py-2 text-xs font-bold text-emerald-100 ring-1 ring-emerald-300/25">
                  <Receipt size={14} /> Hóa đơn đang chạy {fmtMoney(billTotal)}:
                  {groupedTab.map(({ id, qty }) => (
                    <span key={id} className="flex items-center gap-1 rounded-full bg-black/40 py-0.5 pl-0.5 pr-2">
                      <DishImage dishId={id} className="h-5 w-6 rounded-full" />
                      {itemOf(id)?.name} ×{qty}
                    </span>
                  ))}
                </div>
              )}
              <p className="mt-1 text-xs text-[var(--dim)]">
                Giá theo hạng quán {tier.short}. Món hết nguyên liệu hoặc ngoài menu hôm nay sẽ ghi rõ và không gọi được. Có trà đá, nước ngọt, nước lọc không cồn.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {menu.map((item) => (
                  <button key={item.id} type="button" onClick={() => addToCart(item)}
                    disabled={item.available === false}
                    aria-label={item.available === false
                      ? `${item.name}: ${item.availabilityNote ?? "hết món hôm nay"}`
                      : `Gọi ${item.name}, ${item.price}k`}
                    className={`px-btn overflow-hidden bg-[#2b2016] text-left text-amber-50 ${item.available === false ? "opacity-55 saturate-50" : ""}`}>
                    <span className="relative block">
                      <DishImage dishId={item.id} badge className="h-20 w-full" />
                      {item.available === false && (
                        <span className="absolute right-1.5 top-1.5 rounded-full bg-red-700 px-2 py-0.5 text-[11px] font-extrabold text-white shadow">
                          Hết món
                        </span>
                      )}
                      {cart.includes(item.id) && (
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-extrabold text-white shadow">
                          Đã chọn ×{cart.filter((id) => id === item.id).length}
                        </span>
                      )}
                    </span>
                    <span className="block px-2 py-1.5">
                      <span className="block text-xs font-bold leading-tight">
                        {item.name}{item.id === specialtyDishId ? " · đặc sản cảnh" : ""}
                      </span>
                      <span className="block text-[11px] text-amber-100/60">{item.note}</span>
                      {item.fastServe && (
                        <span className="mt-0.5 inline-block rounded-full bg-sky-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                          ⚡ NHANH ×3 · ~{(item.cookSec ?? 0).toFixed(1)}s
                        </span>
                      )}
                      {item.availabilityNote && (
                        <span className={`block text-[11px] font-bold ${item.available === false ? "text-red-300" : "text-emerald-300"}`}>
                          {item.availabilityNote}
                        </span>
                      )}
                      <span className="mt-0.5 block text-xs font-extrabold text-amber-400">{fmtMoney(item.price)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(phase === "ordered" || phase === "waiting" || phase === "serving") && panel === "table" && (
            <section className="px-panel p-5 text-center" aria-label={phase === "waiting" ? "Bếp đang làm món" : "Nhân viên đang bưng món ra bàn"}>
              <ChefHat className="mx-auto text-amber-400" size={34} />
              <h3 className="mt-2 font-extrabold">
                {phase === "ordered" ? "Linh: “À, có ngay!”" : phase === "waiting" ? "Bếp đang làm món của bạn…" : placed ? "Món đã đặt lên bàn của bạn!" : "Linh đang bưng món ra bàn…"}
              </h3>
              <p className="mt-1 text-sm text-[var(--dim)]">
                {phase === "ordered"
                  ? "Linh bước tới bàn nghe gọi món, đáp “À, có ngay!” rồi vào bếp báo món."
                  : phase === "waiting"
                  ? "Món đang trên bếp than. Trong lúc chờ, bạn có thể trò chuyện với mọi người trong quán."
                  : "Linh bưng khay tới bàn của bạn và đặt từng món xuống."}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                {roundItems.map((o, i) => {
                  const item = itemOf(o.id);
                  return (
                    <figure key={i} className="anim-pop w-28 overflow-hidden rounded-xl bg-black/35 ring-1 ring-amber-100/20">
                      <span className="relative block">
                        <DishImage dishId={o.id} badge className="h-20 w-full" />
                        {isHotDish(item) && <Steam />}
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-extrabold text-amber-100">
                          {phase === "ordered" ? "🙋‍♀️ À, có ngay!" : phase === "waiting" ? "🔥 Đang nấu" : placed ? "✓ Đã lên bàn" : "🛎️ Đang bưng ra"}
                        </span>
                      </span>
                      <figcaption className="px-2 py-1.5 text-xs font-bold leading-tight">
                        {item?.icon} {item?.name}
                        <span className="block text-amber-400">{fmtMoney(item?.price ?? 0)}</span>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
              <div className="mx-auto mt-4 h-3 max-w-sm overflow-hidden rounded-full bg-black/45">
                <div className="h-full bg-amber-500 transition-all duration-200"
                  style={{ width: phase === "ordered" ? "18%" : phase === "waiting" ? `${18 + (1 - waitLeft / waitTotal) * 52}%` : placed ? "100%" : "88%" }} />
              </div>
              <p className="mt-2 text-sm font-bold">
                {phase === "ordered" ? "Linh đang vào bếp…" : phase === "waiting" ? `Còn khoảng ${Math.ceil(waitLeft)} giây` : placed ? "Chuẩn bị thưởng thức thôi!" : "Món sắp tới bàn…"}
              </p>
            </section>
          )}

          {phase === "eating" && panel === "table" && (
            <section className="px-panel p-4" aria-label="Thưởng thức món">
              <h3 className="font-extrabold">Món trên bàn — thưởng thức thôi</h3>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Chất lượng quán hiện tại: {"★".repeat(quality)}{"☆".repeat(5 - quality)} theo hạng quán và uy tín.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ordered.map((o, i) => {
                  const item = itemOf(o.id);
                  return (
                    <button key={`${o.id}-${i}`} type="button" disabled={o.eaten}
                      aria-label={o.eaten ? `Đã dùng ${item?.name}` : `Thưởng thức ${item?.name}`}
                      onClick={() => {
                        setOrdered((prev) => prev.map((x, j) => j === i ? { ...x, eaten: true } : x));
                        setNotice(item?.alcohol
                          ? `${item.name}: mát lạnh, vừa miệng. Nhớ uống chậm và ăn kèm món nhé.`
                          : `${item?.name}: ${quality >= 4 ? "ngon đúng vị quán quen, trình bày chỉn chu." : "vị ổn, ấm cúng kiểu vỉa hè."}`);
                        sfx("serve");
                      }}
                      className={`px-btn overflow-hidden text-left ${o.eaten ? "bg-emerald-900/60 text-emerald-100" : "bg-[#2b2016] text-amber-50"}`}>
                      <span className="relative block">
                        <DishImage dishId={o.id} badge className={`h-24 w-full ${o.eaten ? "opacity-50 saturate-50" : ""}`} />
                        {isHotDish(item) && !o.eaten && <Steam />}
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-extrabold text-amber-100">
                          {o.eaten ? "✓ Đã dùng" : "🍽️ Trên bàn của bạn"}
                        </span>
                      </span>
                      <span className="block px-2 py-1.5 text-xs font-bold leading-tight">
                        {item?.icon} {item?.name}
                        <span className="block text-[11px] font-semibold text-amber-100/70">
                          {fmtMoney(item?.price ?? 0)} · {o.eaten ? "đã dùng xong" : "bấm để thưởng thức"}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {drinks >= 2 && !stoppedAlcohol && (
                <div className="mt-3 rounded-xl border border-sky-300/30 bg-sky-950/50 p-3 text-sm">
                  <b>Quán nhắc khéo:</b> bạn đã dùng {drinks} ly có cồn. Dừng tại đây, uống nước lọc sẽ được cộng điểm nhậu văn minh.
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="px-btn flex items-center gap-1.5 bg-sky-600 px-3 py-2 text-sm text-white"
                      onClick={() => { setStoppedAlcohol(true); setCivilChoices((c) => c + 2); setNotice("Bạn chọn dừng đồ có cồn và uống nước lọc. +2 nhậu văn minh khi kết thúc lượt."); }}>
                      <GlassWater size={16} /> Dừng & uống nước lọc
                    </button>
                  </div>
                </div>
              )}
              <div className="mt-4 grid grid-cols-3 gap-2">
                <button type="button" className="px-btn flex items-center justify-center gap-1.5 bg-emerald-600 px-2 py-3 text-sm text-white"
                  onClick={() => { setPhase("menu"); setNotice(`Gọi thêm món nhé — hóa đơn đang chạy ${fmtMoney(billTotal)}, món trên bàn vẫn nguyên.`); }}>
                  <Plus size={17} /> Gọi thêm
                </button>
                <button type="button" className="px-btn flex items-center justify-center gap-1.5 bg-sky-700 px-2 py-3 text-sm text-white"
                  onClick={() => startChat(STAFF_CHAT)}>
                  <BellRing size={17} /> Nhân viên
                </button>
                <button type="button" className="px-btn flex items-center justify-center gap-1.5 bg-amber-500 px-2 py-3 text-sm text-[#2a1a05]"
                  onClick={() => setPhase("pay")}>
                  <Receipt size={17} /> Tính tiền
                </button>
              </div>
              <p className="mt-2 text-center text-xs text-[var(--dim)]">
                Hóa đơn đang chạy: <b className="text-emerald-300">{fmtMoney(billTotal)}</b> · gọi thêm bao nhiêu lượt cũng được, tính tiền khi bạn muốn.
              </p>
            </section>
          )}

          {phase === "pay" && panel === "bill" && (
            <section className="px-panel p-4" aria-label="Thanh toán và đánh giá">
              <h3 className="flex items-center gap-2 font-extrabold"><Receipt size={18} className="text-amber-400" /> Hóa đơn của bạn</h3>
              <ul className="mt-2 space-y-1 text-sm">
                {groupedTab.map(({ id, qty }) => (
                  <li key={id} className="flex items-center justify-between gap-2 border-b border-white/5 py-1.5">
                    <span className="flex items-center gap-2">
                      <DishImage dishId={id} badge className="h-9 w-12 rounded-md ring-1 ring-amber-100/25" />
                      {itemOf(id)?.icon} {itemOf(id)?.name} <b className="text-amber-300">×{qty}</b>
                    </span>
                    <b>{fmtMoney((itemOf(id)?.price ?? 0) * qty)}</b>
                  </li>
                ))}
                {seatedBuddies.map((b) => (
                  <li key={b.key} className="flex justify-between py-1 text-sky-200">
                    <span>{b.buddy.name} (ghế {b.seatIndex + 1}) gọi {b.order?.name ?? b.buddy.favDish}</span>
                    <span>{fmtMoney(b.order?.price ?? 0)}</span>
                  </li>
                ))}
                {vipTier && <li className="flex justify-between py-1 text-yellow-200"><span>Phí phòng {vipTier.name} (đã trả khi đặt)</span><span>{fmtMoney(vipFee)}</span></li>}
                {couponDiscount > 0 && <li className="flex justify-between py-1 text-emerald-300"><span>Coupon giảm giá</span><span>−{fmtMoney(couponDiscount)}</span></li>}
                <li className="flex justify-between py-1 font-extrabold"><span>Tổng món của bạn</span><span>{fmtMoney(billTotal)}</span></li>
              </ul>
              {seatedBuddies.length > 0 && (
                <div className="mt-3">
                  <div className="text-sm font-bold">Chia bill với {seatedBuddies.map((b) => b.buddy.name).join(", ")} ({seatedBuddies.length + 1} người)</div>
                  <div className="mt-1 flex flex-wrap gap-2" role="group" aria-label="Cách chia hóa đơn">
                    {([["self", "Mình tự trả phần mình"], ["split", "Chia đều cả bàn"], ["treat", "Bạn mời cả bàn"]] as const).map(([mode, label]) => (
                      <button key={mode} type="button" aria-pressed={splitMode === mode} onClick={() => setSplitMode(mode)}
                        className={`px-btn px-3 py-2 text-sm ${splitMode === mode ? "bg-sky-500 text-white" : "bg-[#3a2c1e] text-amber-50"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-3">
                <div className="text-sm font-bold">Tiền boa cho nhân viên</div>
                <div className="mt-1 flex gap-2" role="group" aria-label="Chọn tiền boa">
                  {[0, 10, 20, 50].map((v) => (
                    <button key={v} type="button" aria-pressed={tip === v} onClick={() => setTip(v)}
                      className={`px-btn px-3 py-2 text-sm ${tip === v ? "bg-amber-500 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>
                      {v === 0 ? "Không boa" : fmtMoney(v)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-3">
                <div className="text-sm font-bold">Đánh giá quán</div>
                <div className="mt-1 flex gap-1" role="group" aria-label="Đánh giá số sao">
                  {[1, 2, 3, 4, 5].map((v) => (
                    <button key={v} type="button" aria-label={`${v} sao`} aria-pressed={review === v}
                      onClick={() => setReview(v)} className="rounded-lg bg-black/30 p-2">
                      <Star size={22} className={v <= review ? "fill-amber-400 text-amber-400" : "text-amber-100/35"} />
                    </button>
                  ))}
                </div>
              </div>
              <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-xl bg-sky-950/50 px-3 py-2.5 text-sm font-semibold">
                <input type="checkbox" checked={rideHome} onChange={(e) => setRideHome(e.target.checked)} className="h-5 w-5" />
                <CarTaxiFront size={18} className="text-sky-300" />
                Gọi xe về nhà an toàn {drinks > 0 ? "(đã dùng đồ có cồn — rất nên chọn)" : "(+điểm văn minh)"}
              </label>
              <button type="button" className="px-btn mt-3 flex w-full items-center justify-center gap-1.5 bg-emerald-700 px-4 py-2.5 text-sm text-white"
                onClick={() => { setPhase("menu"); setNotice("Chưa tính tiền vội — gọi thêm món, hóa đơn vẫn đang chạy."); }}>
                <Plus size={16} /> Chưa vội, gọi thêm món
              </button>
              <button type="button" className="px-btn mt-2 w-full bg-amber-500 px-4 py-3 text-[#2a1a05]" onClick={finishVisit}>
                Thanh toán từ ví khách & kết thúc lượt
              </button>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="px-btn bg-black/40 px-3 py-2 text-xs text-amber-50"
                  onClick={() => sendGuestRequest("compliment", "Khách khen nhân viên phục vụ chu đáo")}>
                  Khen nhân viên
                </button>
                <button type="button" className="px-btn bg-black/40 px-3 py-2 text-xs text-amber-50"
                  onClick={() => sendGuestRequest("reserve", "Khách muốn đặt bàn quen cho tối mai")}>
                  Đặt bàn tối mai
                </button>
              </div>
            </section>
          )}

          {phase === "done" && panel === "table" && (
            <section className="px-panel p-5 text-center" aria-label="Tổng kết lượt khách">
              <Sparkles className="mx-auto text-amber-400" size={32} />
              <h3 className="mt-2 text-lg font-extrabold">Cảm ơn bạn đã ghé quán!</h3>
              <ul className="mx-auto mt-3 max-w-md space-y-1.5 text-sm text-amber-100/90">
                {summary.map((line, i) => <li key={i} className="rounded-lg bg-black/30 px-3 py-2">{line}</li>)}
              </ul>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button type="button" className="px-btn bg-[#3a2c1e] px-4 py-2.5 text-amber-50" onClick={resetSession}>
                  Ghé thêm một lượt
                </button>
                <button type="button" className="px-btn flex items-center gap-2 bg-amber-500 px-4 py-2.5 text-[#2a1a05]" onClick={onExitToOwner}>
                  <Store size={16} /> Ra sảnh đổi vai
                </button>
              </div>
            </section>
          )}
          {panel === "bill" && phase !== "pay" && (
            <section className="px-panel p-4" aria-label="Hóa đơn đang chạy">
              <h3 className="flex items-center gap-2 font-extrabold"><Receipt size={18} className="text-amber-400" /> Hóa đơn đang chạy</h3>
              {ordered.length === 0
                ? <p className="mt-1 text-sm text-[var(--dim)]">Chưa gọi món nào. Bấm icon thực đơn để gọi món đầu tiên.</p>
                : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {groupedTab.map(({ id, qty }) => (
                      <li key={id} className="flex items-center justify-between gap-2 border-b border-white/5 py-1.5">
                        <span className="flex items-center gap-2">
                          <DishImage dishId={id} badge className="h-9 w-12 rounded-md ring-1 ring-amber-100/25" />
                          {itemOf(id)?.icon} {itemOf(id)?.name} <b className="text-amber-300">×{qty}</b>
                        </span>
                        <b>{fmtMoney((itemOf(id)?.price ?? 0) * qty)}</b>
                      </li>
                    ))}
                    <li className="flex justify-between py-1 font-extrabold"><span>Tổng đang chạy</span><span>{fmtMoney(billTotal)}</span></li>
                  </ul>
                )}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" className="px-btn flex items-center justify-center gap-1.5 bg-emerald-600 px-3 py-2.5 text-sm text-white"
                  onClick={() => setPhase("menu")}>
                  <Plus size={16} /> Gọi thêm
                </button>
                <button type="button" disabled={ordered.length === 0}
                  className="px-btn flex items-center justify-center gap-1.5 bg-amber-500 px-3 py-2.5 text-sm text-[#2a1a05]"
                  onClick={() => setPhase("pay")}>
                  <Receipt size={16} /> Tính tiền
                </button>
              </div>
            </section>
          )}

          {phase === "menu" && (panel === "menu" || panel === "bill") && (
            <section className="px-panel p-4" aria-label="Giỏ gọi món">
              <h3 className="font-extrabold">{ordered.length ? "Giỏ gọi thêm" : "Món đã chọn"} ({cart.length})</h3>
              {cart.length === 0
                ? <p className="mt-1 text-sm text-[var(--dim)]">Chưa chọn món nào. Bấm món ở thực đơn để thêm vào.</p>
                : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {cart.map((id, i) => (
                      <li key={i} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <DishImage dishId={id} badge className="h-9 w-12 rounded-md ring-1 ring-amber-100/25" />
                          <span>{itemOf(id)?.icon} {itemOf(id)?.name}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          <b>{fmtMoney(itemOf(id)?.price ?? 0)}</b>
                          <button type="button" aria-label={`Bỏ ${itemOf(id)?.name}`}
                            className="rounded bg-black/35 px-2 py-0.5 text-xs"
                            onClick={() => setCart((c) => c.filter((_, j) => j !== i))}>Bỏ</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              {ordered.length > 0 && (
                <div className="mt-2 flex justify-between text-sm text-emerald-200">
                  <span>Hóa đơn đang chạy</span><b>{fmtMoney(billTotal)}</b>
                </div>
              )}
              <div className="mt-1 flex justify-between border-t border-white/10 pt-2 font-extrabold">
                <span>{ordered.length ? "Giỏ gọi thêm" : "Tạm tính"}</span><span>{fmtMoney(cartTotal)}</span>
              </div>
              {ordered.length > 0 && (
                <div className="flex justify-between text-sm font-bold text-amber-200">
                  <span>Tổng dự kiến</span><span>{fmtMoney(billTotal + cartTotal)}</span>
                </div>
              )}
              <button type="button" disabled={cart.length === 0}
                className="px-btn mt-3 w-full bg-amber-500 px-4 py-3 text-[#2a1a05]" onClick={confirmOrder}>
                {cart.length === 0 ? "Gọi món" : `${ordered.length ? "Gọi thêm" : "Gọi"} ${cart.length} món · ${fmtMoney(cartTotal)} — Linh: “À, có ngay!”`}
              </button>
              <button type="button" className="px-btn mt-2 flex w-full items-center justify-center gap-2 bg-sky-700 px-3 py-2 text-sm text-white"
                onClick={() => {
                  if (!stoppedAlcohol) { setStoppedAlcohol(true); setCivilChoices((c) => c + 1); }
                  setNotice("Bạn chọn không dùng đồ có cồn trong lượt này. +1 nhậu văn minh.");
                }}>
                <GlassWater size={16} /> Hôm nay không uống đồ có cồn
              </button>
            </section>
          )}

          {panel === "chat" && (
          <section className="px-panel p-4" aria-label="Trò chuyện">
            <h3 className="flex items-center gap-2 font-extrabold"><MessageCircle size={18} className="text-amber-400" /> Trò chuyện</h3>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[...NPC_CHATS, CO_VE_SO_CHAT, CO_SAU_CHAT].map((npc) => (
                <button key={npc.id} type="button" aria-pressed={chatNpc?.id === npc.id && chatNpc !== STAFF_CHAT}
                  onClick={() => startChat(npc)}
                  className={`px-btn px-3 py-2 text-left text-sm ${chatNpc?.id === npc.id ? "bg-amber-500 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>
                  <span className="block font-bold">{npc.name}</span>
                  <span className="block text-[11px] opacity-75">{npc.role}{chatted.includes(npc.id) ? " · đã trò chuyện" : ""}</span>
                </button>
              ))}
            </div>
            {chatNpc && (
              <div className="anim-pop mt-3 rounded-xl bg-black/30 p-3" aria-label={`Hội thoại với ${chatNpc.name}`}>
                <div className="flex items-center justify-between">
                  <div className="text-sm font-extrabold text-sky-300">
                    {chatNpc.name} <span className="font-semibold text-amber-100/60">· {chatNpc.role} · thân thiết {game.customer?.friendship[chatNpc.id] ?? 0}/100</span>
                  </div>
                  <button type="button" onClick={endChat} aria-label="Kết thúc trò chuyện"
                    className="flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-xs font-bold text-amber-50 ring-1 ring-amber-100/25">
                    <X size={13} /> Kết thúc
                  </button>
                </div>
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto pr-1" aria-label="Nội dung trò chuyện">
                  {chatHistory.map((line, i) => (
                    <p key={i} className={line.who === "player"
                      ? "ml-auto max-w-[92%] rounded-2xl rounded-br-md bg-emerald-50 px-3 py-2 text-sm font-semibold leading-relaxed text-emerald-950"
                      : "max-w-[92%] rounded-2xl rounded-bl-md bg-amber-50 px-3 py-2 text-sm font-semibold leading-relaxed text-amber-950"}>
                      <span className={`block text-[10px] font-extrabold uppercase tracking-wide ${line.who === "player" ? "text-emerald-700" : "text-amber-700"}`}>{line.name}</span>
                      {line.text}
                    </p>
                  ))}
                  {chatBusy && <p className="text-xs font-semibold text-amber-100/70">{chatNpc.name} đang trả lời…</p>}
                </div>
                {!chatBusy && (
                  <div className="mt-2.5 space-y-1.5">
                    {(() => { const opts = chatRound === 0 ? chatNpc.choices : chatRound === 1 ? chatNpc.followups : []; const rot = opts.length ? ((greetCountRef.current[chatNpc.id] ?? 1) - 1) % opts.length : 0; return [...opts.slice(rot), ...opts.slice(0, rot)]; })().map((choice) => (
                      <button key={choice.label} type="button" onClick={() => doChat(chatNpc, choice)}
                        className="px-btn w-full bg-[#2b2016] px-3 py-2 text-left text-sm text-amber-50">
                        💬 {choice.label}
                      </button>
                    ))}
                    {chatRound >= 2 && (
                      <button type="button" onClick={endChat}
                        className="px-btn w-full bg-amber-500 px-3 py-2 text-sm text-[#2a1a05]">
                        Chào {chatNpc.name}, quay lại bàn của mình
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {!chatNpc && (
              <p className="mt-2 text-xs text-[var(--dim)]">
                Bấm tên một người — họ sẽ bước lại gần bàn, quay mặt vào bạn và hiện bong bóng thoại trên đầu.
                Hoặc bấm icon Nhân viên ở dock để gọi Linh.
              </p>
            )}
          </section>
          )}
          {panel === "events" && (
          <section className="px-panel p-4" aria-label="Sự kiện tại quán">
            <h3 className="flex items-center gap-2 font-extrabold"><PartyPopper size={18} className="text-amber-400" /> Sự kiện tối nay</h3>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {([
                ["karaoke", "Karaoke bắt nhịp", Music],
                ["guess", "Đoán món của bếp", ChefHat],
                ["birthday", "Sinh nhật bàn bên", PartyPopper],
                ["story", "Chuyện khách quen", MessageCircle],
              ] as const).map(([id, label, Icon]) => (
                <button key={id} type="button" aria-pressed={event === id}
                  onClick={() => setEvent(event === id ? null : id)}
                  className={`px-btn flex items-center gap-2 px-3 py-2 text-left text-sm ${event === id ? "bg-amber-500 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>
                  <Icon size={16} /> {label}{eventDone.includes(id) ? " ✓" : ""}
                </button>
              ))}
            </div>
            <div className="mt-3">
              <h4 className="text-sm font-extrabold text-amber-300">Sự kiện tại bàn (khách tổ chức)</h4>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {TABLE_EVENTS.map((ev) => (
                  <button key={ev.id} type="button" disabled={eventDone.includes(ev.id)}
                    aria-label={`Tham gia sự kiện ${ev.name}${ev.cost ? `, tốn ${ev.cost}k` : ""}`}
                    onClick={() => joinTableEvent(ev)}
                    className="px-btn bg-[#2b2016] px-2.5 py-2 text-left text-amber-50">
                    <span className="block text-sm font-bold">{ev.icon} {ev.name}{eventDone.includes(ev.id) ? " ✓" : ""}</span>
                    <span className="block text-[11px] leading-snug text-amber-100/65">{ev.desc}</span>
                    <span className="mt-0.5 block text-[11px] font-extrabold text-amber-400">
                      {ev.cost ? `${fmtMoney(ev.cost)} · ` : "Miễn phí · "}{ev.reward}
                      {ev.needItem ? ` · cần ${guestItemById(ev.needItem)?.name}` : ""}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {event === "karaoke" && (
              <div className="anim-pop mt-3 rounded-xl bg-black/30 p-3">
                <p className="text-sm">Karaoke nay có <b>loa kẹo kéo</b> kéo ra cạnh bàn, LED + sóng âm + mic. Mở bảng Karaoke để chọn bài, xếp hàng, song ca.</p>
                <button type="button" className="px-btn mt-2 flex items-center gap-1.5 bg-fuchsia-700 px-3 py-2 text-sm text-white"
                  onClick={() => setPanel("karaoke")}>
                  <Mic size={16} /> Mở karaoke loa kẹo kéo
                </button>
                <div className="relative mt-3 h-5 overflow-hidden rounded-full bg-black/50" aria-hidden="true">
                  <div className="absolute inset-y-0 bg-emerald-500/45" style={{ left: "40%", width: "20%" }} />
                  <div className="absolute inset-y-0 w-1.5 bg-amber-300" style={{ left: `${karaokePos}%` }} />
                </div>
                <div className="mt-2 flex gap-2">
                  {!karaokeOn ? (
                    <button type="button" className="px-btn bg-amber-500 px-3 py-2 text-sm text-[#2a1a05]"
                      onClick={() => { setKaraokeOn(true); setKaraokeHits(0); }}>
                      Bắt đầu hát
                    </button>
                  ) : (
                    <button type="button" className="px-btn bg-emerald-600 px-3 py-2 text-sm text-white" onClick={hitKaraoke}>
                      Bắt nhịp ({karaokeHits}/3)
                    </button>
                  )}
                </div>
              </div>
            )}
            {event === "guess" && (
              <div className="anim-pop mt-3 rounded-xl bg-black/30 p-3">
                <p className="text-sm">Bếp gợi ý: <i>“Món này chua ngọt, vỏ giòn, ăn kèm rau răm, là đặc sản bàn ốc.”</i> Đó là món nào?</p>
                <div className="mt-2 space-y-1.5">
                  {["Ốc xào me", "Đậu phộng rang", "Trà đá"].map((opt) => (
                    <button key={opt} type="button" className="px-btn w-full bg-[#2b2016] px-3 py-2 text-left text-sm text-amber-50"
                      onClick={() => opt === "Ốc xào me"
                        ? completeEvent("guess", 35, "Đoán đúng ốc xào me! Bếp tặng bạn bí quyết pha nước chấm chua ngọt. (+XP sự kiện)")
                        : setNotice("Chưa đúng rồi, nghe lại gợi ý của bếp nhé.")}>
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {event === "birthday" && (
              <div className="anim-pop mt-3 rounded-xl bg-black/30 p-3">
                <p className="text-sm">Bàn bên tổ chức sinh nhật, mời cả quán nâng ly. Bạn chúc mừng bằng trà đá — vui mà vẫn văn minh.</p>
                <button type="button" className="px-btn mt-2 bg-amber-500 px-3 py-2 text-sm text-[#2a1a05]"
                  onClick={() => { setCivilChoices((c) => c + 1); completeEvent("birthday", 30, "Bạn chúc sinh nhật bằng ly trà đá. Cả bàn cười vang, quán ấm hẳn. (+XP, +văn minh)"); }}>
                  Nâng ly trà đá chúc mừng
                </button>
              </div>
            )}
            {event === "story" && (
              <div className="anim-pop mt-3 rounded-xl bg-black/30 p-3">
                <p className="text-sm">Bác Năm kể: hồi quán khó khăn nhất, chú Ba vẫn cho khách quen ghi sổ. Bạn đáp thế nào?</p>
                <div className="mt-2 space-y-1.5">
                  <button type="button" className="px-btn w-full bg-[#2b2016] px-3 py-2 text-left text-sm text-amber-50"
                    onClick={() => completeEvent("story", 35, "“Quán giữ khách bằng cái tình, khách giữ quán bằng lòng tin.” Bác Năm gật gù. (+XP sự kiện)")}>
                    “Quán giữ khách bằng cái tình bác nhỉ”
                  </button>
                  <button type="button" className="px-btn w-full bg-[#2b2016] px-3 py-2 text-left text-sm text-amber-50"
                    onClick={() => setNotice("Bác Năm cười hiền: “Tiền quan trọng, nhưng tình nghĩa mới giữ quán mấy chục năm con à.”")}>
                    “Quan trọng nhất vẫn là doanh thu”
                  </button>
                </div>
              </div>
            )}
          </section>
          )}
          {panel === "bag" && (
          <section className="px-panel p-4" aria-label="Túi đồ khách">
            <h3 className="flex items-center gap-2 font-extrabold"><Backpack size={18} className="text-amber-400" /> Túi đồ khách · {bagCount}/{GUEST_BAG_CAPACITY}</h3>
            <p className="mt-1 text-xs text-[var(--dim)]">
              Ví khách {fmtMoney(wallet)} · {loyalty} loyalty · {guestTitle(loyalty)} · công thức {game.customer?.recipes.length ?? 0} · ảnh nhóm {game.customer?.photos.length ?? 0}.
              Đây là đồ riêng của vai khách, không lẫn vật phẩm chủ quán.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Lọc túi đồ theo loại">
              {["Tất cả", ...GUEST_ITEM_CATEGORIES].map((cat) => (
                <button key={cat} type="button" aria-pressed={bagCategory === cat} onClick={() => setBagCategory(cat)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${bagCategory === cat ? "bg-amber-500 text-[#2a1a05]" : "bg-black/40 text-amber-100/80"}`}>
                  {cat}
                </button>
              ))}
              <select aria-label="Sắp xếp túi đồ" value={bagSort} onChange={(e) => setBagSort(e.target.value as typeof bagSort)}
                className="rounded-full bg-black/50 px-2 py-1 text-[11px] font-bold text-amber-50">
                <option value="name">Tên A–Z</option>
                <option value="qty">Số lượng</option>
                <option value="rarity">Độ hiếm</option>
              </select>
            </div>
            {bagCount === 0 && (
              <p className="mt-3 rounded-xl bg-black/30 p-3 text-sm">
                Túi đồ trống. Qua <b>tạp hoá Cô Sáu đối diện</b> mua khăn giấy, đồ ăn vặt, quà tặng, loa mini…
                <button type="button" className="px-btn ml-2 bg-emerald-600 px-3 py-1.5 text-sm text-white" onClick={() => setPanel("shop")}>Qua tạp hoá</button>
              </p>
            )}
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {GUEST_ITEMS.filter((item) => (bag[item.id] ?? 0) > 0 && (bagCategory === "Tất cả" || item.category === bagCategory))
                .sort((a, b) => bagSort === "qty" ? (bag[b.id] ?? 0) - (bag[a.id] ?? 0)
                  : bagSort === "rarity" ? b.price - a.price : a.name.localeCompare(b.name, "vi"))
                .map((item) => (
                <article key={item.id} className="rounded-xl bg-black/30 p-2.5 ring-1 ring-amber-100/15">
                  <div className="flex items-start gap-2">
                    <span className="text-2xl" aria-hidden="true">{item.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold leading-tight">
                        {item.name} <span className="text-emerald-300">×{bag[item.id]}</span>
                      </div>
                      <div className="text-[11px] font-bold" style={{ color: RARITY_COLOR[item.rarity] }}>
                        {item.rarity} · {item.category}
                      </div>
                      <p className="text-[11px] leading-snug text-amber-100/70">{item.desc}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button type="button" className="px-btn bg-amber-500 px-2.5 py-1.5 text-xs text-[#2a1a05]"
                      aria-label={`Dùng ${item.name}`} onClick={() => useGuestItem(item, "use")}>Dùng</button>
                    {(item.use === "share" || item.use === "party" || item.use === "game") && (
                      <button type="button" className="px-btn bg-emerald-700 px-2.5 py-1.5 text-xs text-white"
                        aria-label={`Chia sẻ ${item.name} cho cả bàn`} onClick={() => useGuestItem(item, "share")}>Chia sẻ bàn</button>
                    )}
                    {(item.use === "gift" || item.friendship) && (
                      <button type="button" className="px-btn bg-pink-700 px-2.5 py-1.5 text-xs text-white"
                        aria-label={`Tặng ${item.name}`} onClick={() => useGuestItem(item, "gift")}>
                        Tặng{activeBuddy?.phase === "seated" ? ` ${activeBuddy.buddy.name}` : ""}
                      </button>
                    )}
                    <button type="button" className="px-btn bg-[#3a2c1e] px-2.5 py-1.5 text-xs text-amber-50"
                      aria-label={`Bán lại ${item.name} cho tạp hoá`} onClick={() => useGuestItem(item, "sell")}>
                      Bán lại {fmtMoney(Math.round(item.price * 0.5))}
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <h4 className="mt-4 text-sm font-extrabold text-amber-300">Nhiệm vụ khách quen</h4>
            <ul className="mt-1.5 space-y-1.5">
              {GUEST_QUESTS.map((q) => {
                const done = game.customer?.guestQuestsDone.includes(q.id);
                const prog = Math.min(q.goal, game.customer?.counters[q.counter] ?? 0);
                return (
                  <li key={q.id} className="flex items-center justify-between gap-2 rounded-lg bg-black/30 px-2.5 py-1.5 text-xs">
                    <span><b>{done ? "✓ " : ""}{q.title}</b> — {q.desc}</span>
                    <span className="shrink-0 font-extrabold text-amber-300">{prog}/{q.goal} · {q.reward}</span>
                  </li>
                );
              })}
            </ul>
            {(game.customer?.walletHistory.length ?? 0) > 0 && (
              <>
                <h4 className="mt-4 text-sm font-extrabold text-amber-300">Lịch sử ví khách</h4>
                <ul className="mt-1 space-y-0.5 text-[11px] text-amber-100/75">
                  {game.customer?.walletHistory.slice(0, 6).map((line, i) => <li key={i}>• {line}</li>)}
                </ul>
              </>
            )}
          </section>
          )}

          {panel === "shop" && (
          <section className="px-panel p-4" aria-label="Tạp hoá Cô Sáu đối diện quán">
            <h3 className="flex items-center gap-2 font-extrabold"><ShoppingBasket size={18} className="text-emerald-400" /> Tạp hoá Cô Sáu — đối diện quán</h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
              Cô Sáu: “Qua đường nhớ đi đúng vạch, nhìn đèn nghe con. Hôm nay ngày {game.day}, hàng và khuyến mãi xoay theo ngày.
              Mua bằng ví khách ({fmtMoney(wallet)}), tích loyalty, thân thiết với cô {game.customer?.friendship.taphoa ?? 0}/100.”
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" className="px-btn flex items-center gap-1.5 bg-sky-700 px-3 py-2 text-sm text-white"
                onClick={() => {
                  setPanel(null);
                  setRoam(true);
                  setObjectiveIdx(0);
                  setNotice("Đi dạo: qua vạch trước quán sang tạp hoá đối diện, tới cửa tiệm bấm tương tác. Nhìn đèn giao thông, xe qua lại nhé!");
                }}>
                <Footprints size={16} /> Đi bộ qua tạp hoá (3D)
              </button>
              <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50"
                onClick={() => { setPanel("menu"); setNotice("Bạn quay lại bàn của mình trong quán."); }}>
                Về bàn của tôi
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Lọc hàng tạp hoá theo loại">
              {["Tất cả", ...GUEST_ITEM_CATEGORIES].map((cat) => (
                <button key={cat} type="button" aria-pressed={shopCategory === cat} onClick={() => setShopCategory(cat)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${shopCategory === cat ? "bg-emerald-500 text-emerald-950" : "bg-black/40 text-amber-100/80"}`}>
                  {cat}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {GUEST_ITEMS.filter((item) => shopCategory === "Tất cả" || item.category === shopCategory).map((item) => {
                const offer = shopOffer(game.day, item);
                const inCart = shopCart[item.id] ?? 0;
                return (
                  <article key={item.id} className="rounded-xl bg-black/30 p-2.5 ring-1 ring-amber-100/15">
                    <div className="text-2xl" aria-hidden="true">{item.icon}</div>
                    <div className="text-xs font-extrabold leading-tight">{item.name}</div>
                    <div className="text-[10px] font-bold" style={{ color: RARITY_COLOR[item.rarity] }}>
                      {item.rarity}{item.limited ? " · hàng hiếm" : ""}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-amber-100/65">{item.desc}</p>
                    <div className="mt-1 text-xs font-extrabold text-amber-300">
                      {offer.promo && <span className="mr-1 rounded bg-red-600 px-1 py-0.5 text-[9px] text-white">-15%</span>}
                      {fmtMoney(offer.price)}
                      {offer.promo && <span className="ml-1 text-amber-100/50 line-through">{fmtMoney(item.price)}</span>}
                      <span className="ml-1 font-semibold text-amber-100/60">còn {offer.stock}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button type="button" disabled={inCart <= 0} aria-label={`Bớt ${item.name} khỏi giỏ`}
                        className="px-btn bg-[#3a2c1e] px-2 py-1 text-xs text-amber-50"
                        onClick={() => setShopCart((c) => ({ ...c, [item.id]: Math.max(0, (c[item.id] ?? 0) - 1) }))}>−</button>
                      <span className="min-w-5 text-center text-sm font-extrabold">{inCart}</span>
                      <button type="button" disabled={offer.stock <= inCart} aria-label={`Thêm ${item.name} vào giỏ tạp hoá`}
                        className="px-btn bg-emerald-600 px-2 py-1 text-xs text-white"
                        onClick={() => { setShopCart((c) => ({ ...c, [item.id]: (c[item.id] ?? 0) + 1 })); sfx("click"); }}>+</button>
                      {(bag[item.id] ?? 0) > 0 && <span className="text-[10px] font-bold text-sky-300">túi có {bag[item.id]}</span>}
                    </div>
                  </article>
                );
              })}
            </div>
            {receipt.length > 0 && (
              <div className="mt-3 rounded-xl bg-emerald-950/60 p-3 text-xs ring-1 ring-emerald-300/30" role="status" aria-label="Hóa đơn tạp hoá">
                <b>🧾 Hóa đơn tạp hoá Cô Sáu</b>
                <ul className="mt-1 space-y-0.5">{receipt.map((line, i) => <li key={i}>{line}</li>)}</ul>
              </div>
            )}
            <button type="button" disabled={shopCartCount === 0}
              className="px-btn mt-3 w-full bg-emerald-500 px-4 py-3 text-emerald-950" onClick={checkoutShop}>
              {shopCartCount === 0 ? "Chọn đồ vào giỏ" : `Thanh toán ${shopCartCount} món · ${fmtMoney(shopCartTotal)} bằng ví khách`}
            </button>
          </section>
          )}

          {panel === "buddies" && (
          <section className="px-panel p-4" aria-label="Gọi bạn nhậu tới bàn">
            <h3 className="flex items-center gap-2 font-extrabold"><Phone size={18} className="text-sky-400" /> Gọi bạn nhậu tới</h3>
            <p className="mt-1 text-xs text-[var(--dim)]">
              Gọi nhiều bạn cùng lúc được: mỗi người nhận một ghế trống riêng, giữ ghế ngay khi nhận lời,
              đi tới ngồi đúng ghế đó — không bao giờ ngồi chồng lên nhau. Bàn {tableCapacity} ghế
              {vipTier ? ` trong phòng ${vipTier.name}` : ""}, còn {emptySeats.length} ghế trống.
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="text-xs font-bold">Dịp mời
                <select aria-label="Dịp mời bạn nhậu" value={occasion} onChange={(e) => setOccasion(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-sm text-amber-50">
                  {["Nhậu vui cuối tuần", "Sinh nhật", "Họp lớp", "Tất niên", "Xem bóng đá", "Karaoke song ca", "Tâm sự chuyện đời"].map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold">Lời mời
                <input aria-label="Lời mời bạn nhậu" value={inviteMsg} maxLength={90}
                  onChange={(e) => setInviteMsg(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-sm text-amber-50" />
              </label>
            </div>
            {/* sơ đồ ghế: mỗi bạn một ghế riêng, không ngồi chồng */}
            <div className="mt-3 rounded-xl bg-black/30 p-3 ring-1 ring-sky-300/25" aria-label="Sơ đồ ghế bàn nhậu">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-sm">
                  🪑 Sơ đồ ghế {vipTier ? `phòng ${vipTier.name}` : "bàn của bạn"} · {tableCapacity} ghế ·
                  {" "}{buddies.length + 1} người · còn {emptySeats.length} ghế trống
                </b>
                <button type="button" disabled={seatedBuddies.length === 0}
                  className="px-btn bg-amber-500 px-3 py-1.5 text-xs text-[#2a1a05]" onClick={cheersAll}>
                  🍻 DÔ cả bàn ({seatedBuddies.length + 1} người)
                </button>
              </div>
              <p className="mt-1 text-[11px] text-amber-100/70">
                Chạm ghế trống để chọn ghế cho bạn sắp gọi, hoặc chạm bạn đang ngồi rồi chạm ghế trống để đổi ghế.
                Ghế được giữ ngay khi bạn nhận lời; từ chối/hủy/rời bàn thì ghế trống lại.
              </p>
              <div className="mx-auto mt-2 grid max-w-md grid-cols-4 gap-1.5">
                {Array.from({ length: tableCapacity }, (_, seatIndex) => {
                  const occupant = buddies.find((b) => b.seatIndex === seatIndex);
                  const isPlayer = seatIndex === 0;
                  const selected = occupant && selectedBuddyId === occupant.buddy.id;
                  return (
                    <button key={seatIndex} type="button"
                      aria-label={isPlayer
                        ? `Ghế 1 của bạn`
                        : occupant
                          ? `Ghế ${seatIndex + 1}: ${occupant.buddy.name} ${occupant.phase === "coming" ? `đang tới, ETA ${occupant.etaMin} phút, đã giữ ghế` : "đang ngồi"}`
                          : `Ghế ${seatIndex + 1} còn trống`}
                      aria-pressed={preferredSeat === seatIndex || !!selected}
                      onClick={() => {
                        if (isPlayer) { setNotice("Ghế số 1 là ghế của bạn, chủ bàn."); return; }
                        if (occupant) {
                          setSelectedBuddyId(selected ? null : occupant.buddy.id);
                          setNotice(selected
                            ? `Bỏ chọn ${occupant.buddy.name}.`
                            : `Đã chọn ${occupant.buddy.name} ở ghế ${seatIndex + 1}. Chạm một ghế trống để bạn đổi sang ghế đó.`);
                          return;
                        }
                        const moving = buddies.find((b) => b.buddy.id === selectedBuddyId && b.phase === "seated");
                        if (moving) {
                          moveBuddyToSeat(moving, seatIndex);
                          setSelectedBuddyId(null);
                        } else {
                          setPreferredSeat(preferredSeat === seatIndex ? null : seatIndex);
                          setNotice(preferredSeat === seatIndex
                            ? "Bỏ chọn ghế ưu tiên, hệ thống tự xếp ghế trống gần bạn nhất."
                            : `Đã chọn ghế số ${seatIndex + 1} còn trống cho bạn sắp gọi tới.`);
                        }
                      }}
                      className={`min-h-16 rounded-xl px-1.5 py-2 text-center text-[11px] font-extrabold leading-tight ring-2 ${
                        isPlayer ? "bg-amber-500 text-[#2a1a05] ring-amber-200"
                          : occupant?.phase === "seated" ? "bg-emerald-700 text-white ring-emerald-300"
                          : occupant ? "bg-sky-700 text-white ring-sky-300"
                          : preferredSeat === seatIndex ? "bg-yellow-500 text-yellow-950 ring-yellow-200"
                          : "bg-black/45 text-amber-100/75 ring-amber-100/20"
                      } ${selected ? "outline outline-2 outline-white" : ""}`}>
                      <span className="block text-base" aria-hidden="true">
                        {isPlayer ? "🧑" : occupant ? occupant.buddy.name.charAt(0) : "🪑"}
                      </span>
                      Ghế {seatIndex + 1}
                      <span className="block font-bold opacity-90">
                        {isPlayer ? "Bạn (chủ bàn)"
                          : occupant?.phase === "seated" ? occupant.buddy.name
                          : occupant ? `${occupant.buddy.name} · ETA ${occupant.etaMin}p`
                          : preferredSeat === seatIndex ? "Đã chọn cho bạn tới" : "Còn trống"}
                      </span>
                    </button>
                  );
                })}
              </div>
              {emptySeats.length === 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs" role="alert">
                  <b className="text-orange-300">Bàn đã hết ghế trống!</b>
                  <span className="text-amber-100/80">Gọi thêm người sẽ vào danh sách chờ, hoặc:</span>
                  <button type="button" className="px-btn bg-yellow-500 px-2.5 py-1.5 text-xs text-yellow-950" onClick={() => setPanel("vip")}>
                    Đặt phòng VIP rộng hơn
                  </button>
                  <button type="button" className="px-btn bg-emerald-600 px-2.5 py-1.5 text-xs text-white" onClick={onOpenSocial}>
                    Bàn 8 ghế người thật
                  </button>
                </div>
              )}
              {waitlist.length > 0 && (
                <p className="mt-2 text-xs font-bold text-sky-200">
                  Danh sách chờ ghế: {waitlist.map((b) => b.name).join(" → ")} (có ghế trống sẽ gọi ngay)
                </p>
              )}
            </div>
            {buddies.length > 0 && (
              <div className="mt-3 space-y-2" aria-label="Bạn nhậu đang tới và đang ngồi">
                {buddies.map((seatBuddy) => (
                  <div key={seatBuddy.key} className="rounded-xl bg-sky-950/60 p-3 text-sm ring-1 ring-sky-300/30" role="status">
                    <b>{seatBuddy.buddy.name}</b> · ghế số {seatBuddy.seatIndex + 1} — {seatBuddy.phase === "coming"
                      ? `đã nhận lời, đang tới (${seatBuddy.buddy.distanceKm} km · ETA ${seatBuddy.etaMin} phút), ghế riêng đã giữ`
                      : `đang ngồi ghế riêng, gọi ${seatBuddy.order?.name ?? seatBuddy.buddy.favDish} + ${seatBuddy.buddy.favDrink}`}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {seatBuddy.phase === "coming" ? (
                        <button type="button" className="px-btn bg-red-700 px-3 py-1.5 text-xs text-white"
                          aria-label={`Hủy lời mời ${seatBuddy.buddy.name}`}
                          onClick={() => cancelBuddy(seatBuddy)}>Hủy lời mời, nhả ghế</button>
                      ) : (
                        <>
                          <button type="button" className="px-btn bg-fuchsia-700 px-3 py-1.5 text-xs text-white"
                            onClick={() => { setPanel("karaoke"); startKaraoke(karaokeSong, true); }}>
                            🎤 Song ca karaoke
                          </button>
                          <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-1.5 text-xs text-amber-50"
                            onClick={() => setNotice(`${seatBuddy.buddy.name}: “${seatBuddy.buddy.chatLines[Math.floor(Math.random() * seatBuddy.buddy.chatLines.length)]}”`)}>
                            Trò chuyện
                          </button>
                          <button type="button" className="px-btn bg-amber-600 px-3 py-1.5 text-xs text-amber-950"
                            onClick={() => { setSelectedBuddyId(seatBuddy.buddy.id); setNotice(`Chạm một ghế trống trong sơ đồ để ${seatBuddy.buddy.name} đổi ghế.`); }}>
                            Đổi ghế
                          </button>
                          <button type="button" className="px-btn bg-sky-700 px-3 py-1.5 text-xs text-white"
                            aria-label={`${seatBuddy.buddy.name} gọi xe về trước`}
                            onClick={() => buddyLeave(seatBuddy)}>
                            Bạn gọi xe về trước
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {BUDDIES.map((buddy) => {
                const friendship = game.customer?.friendship[buddy.id] ?? 0;
                const locked = (game.customer?.visits ?? 0) < buddy.unlockVisits;
                const status = callState[buddy.id];
                const isBirthday = game.day % 30 === buddy.birthdayDay % 30;
                return (
                  <article key={buddy.id} className="rounded-xl bg-black/30 p-3 ring-1 ring-amber-100/15">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg font-black text-white"
                        style={{ background: buddy.color }} aria-hidden="true">
                        {buddy.name.charAt(0)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-extrabold leading-tight">
                          {buddy.name}{isBirthday ? " 🎂 sinh nhật hôm nay!" : ""}
                        </div>
                        <div className="text-[11px] text-amber-100/70">{buddy.personality}</div>
                        <div className="text-[11px] font-bold text-pink-300">Thân thiết {friendship}/100 · cách {buddy.distanceKm} km · ETA {buddy.etaMin} phút</div>
                      </div>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-amber-100/70">
                      Thích {buddy.favDish} + {buddy.favDrink}{buddy.nonAlcoholic ? " (không cồn)" : ""} · {buddy.allergy}.
                      <br />Câu chuyện: {buddy.storyQuest}{friendship >= buddy.storyGoal ? ` ✓ ${buddy.memory}` : ""}
                    </p>
                    <div className="mt-2 flex gap-1.5">
                      <button type="button" disabled={locked || status === "calling" || status === "coming" || buddies.some((b) => b.buddy.id === buddy.id)}
                        aria-label={`Gọi ${buddy.name} tới bàn`}
                        className="px-btn flex flex-1 items-center justify-center gap-1.5 bg-sky-600 px-3 py-2 text-sm text-white"
                        onClick={() => callBuddy(buddy)}>
                        <Phone size={15} />
                        {locked ? `Mở sau ${buddy.unlockVisits} lượt ghé quán`
                          : status === "calling" ? "Đang gọi… 📞"
                          : status === "coming" ? `Đang tới ghế ${(buddies.find((b) => b.buddy.id === buddy.id)?.seatIndex ?? 0) + 1}…`
                          : buddies.some((b) => b.buddy.id === buddy.id) ? `Đang ngồi ghế ${(buddies.find((b) => b.buddy.id === buddy.id)?.seatIndex ?? 0) + 1}`
                          : status === "waitlist" ? "Đang chờ ghế trống"
                          : emptySeats.length === 0 ? "Bàn hết ghế trống"
                          : status === "declined" || status === "busy" ? "Gọi lại" : `Gọi ${buddy.name} tới`}
                      </button>
                      {!locked && !buddies.some((b) => b.buddy.id === buddy.id) && status !== "waitlist" && (
                        <button type="button" className="px-btn bg-[#3a2c1e] px-2.5 py-2 text-xs text-amber-50"
                          aria-label={`Thêm ${buddy.name} vào danh sách chờ ghế`}
                          onClick={() => addToWaitlist(buddy)}>
                          Chờ ghế
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="mt-3 rounded-xl bg-black/30 p-3 text-sm">
              <b className="flex items-center gap-1.5"><UserPlus size={16} className="text-emerald-400" /> Mời người chơi thật</b>
              <p className="mt-1 text-xs text-amber-100/75">
                Mở bàn 8 ghế, gửi mã mời cho bạn bè đăng nhập vào cùng bàn. Mỗi người thật cũng giữ một ghế riêng
                phía máy chủ (không trùng ghế khi hai người vào cùng lúc), chat và DÔ đồng bộ.
                Không lộ thông tin riêng tư; bạn tự quyết định gửi mã cho ai.
              </p>
              <button type="button" className="px-btn mt-2 flex items-center gap-1.5 bg-emerald-600 px-3 py-2 text-sm text-white" onClick={onOpenSocial}>
                <Users size={16} /> Mở bàn 8 ghế / nhập mã mời
              </button>
            </div>
          </section>
          )}

          {panel === "karaoke" && (
          <section className="px-panel p-4" aria-label="Karaoke loa kẹo kéo">
            <h3 className="flex items-center gap-2 font-extrabold"><Mic size={18} className="text-fuchsia-400" /> Karaoke loa kẹo kéo</h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
              {vipTier ? "Loa + TV karaoke riêng trong phòng VIP, nhân viên chỉnh giúp bạn."
                : hasOwnSpeaker ? "Bạn có loa mini riêng trong túi đồ — mở hát mọi lúc."
                : ownerKaraoke.speakerLevel > 0 ? `Thuê loa quán ${fmtMoney(ownerKaraoke.rentalPrice)}/bài, nhân viên kéo loa ra cạnh bàn.`
                : "Quán chưa có loa: mua loa mini + mic ở tạp hoá đối diện hoặc đặt phòng VIP."}
              {" "}Giới hạn âm lượng {ownerKaraoke.volumeLimit}% · ngừng hát sau {ownerKaraoke.curfewHour}h · bây giờ {clockLabel}.
              {hasMic ? " Mic riêng: +15 điểm." : " Chưa có mic riêng (tạp hoá có bán)."}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {KARAOKE_SONGS.map((song) => (
                <button key={song.id} type="button" aria-pressed={karaokeSong.id === song.id}
                  aria-label={`Chọn bài ${song.title}`}
                  onClick={() => setKaraokeSong(song)}
                  className={`px-btn px-2.5 py-2 text-left text-sm ${karaokeSong.id === song.id ? "bg-fuchsia-600 text-white" : "bg-[#2b2016] text-amber-50"}`}>
                  <span className="block font-bold">♪ {song.title}</span>
                  <span className="block text-[11px] opacity-75">{song.mood} · nhịp {song.tempo}</span>
                </button>
              ))}
            </div>
            {singing ? (
              <div className="anim-pop mt-3 rounded-xl bg-fuchsia-950/50 p-3 ring-1 ring-fuchsia-300/30" role="status" aria-label="Đang hát karaoke">
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span>🔊 Loa đang phát · {singing.duet ? "song ca" : "đơn ca"}</span>
                  <span>Điểm {singing.score} · Combo x{singing.combo}</span>
                </div>
                <div className="mt-2 space-y-1 text-center">
                  {(KARAOKE_SONGS.find((x) => x.id === singing.songId)?.lines ?? []).map((line, i) => (
                    <p key={i} className={i === singing.line
                      ? "rounded-lg bg-fuchsia-500/30 px-2 py-1 text-base font-black text-white"
                      : "text-sm font-semibold text-amber-100/45"}>
                      {line}
                    </p>
                  ))}
                </div>
                <div className="relative mt-3 h-5 overflow-hidden rounded-full bg-black/50" aria-hidden="true">
                  <div className="absolute inset-y-0 bg-emerald-500/45" style={{ left: "40%", width: "20%" }} />
                  <div className="absolute inset-y-0 w-1.5 bg-amber-300" style={{ left: `${karaokePos}%` }} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="px-btn bg-emerald-600 px-3 py-2 text-sm text-white" onClick={hitKaraoke}>
                    Bắt nhịp ({karaokeHits})
                  </button>
                  <button type="button" className="px-btn bg-red-700 px-3 py-2 text-sm text-white" onClick={() => stopKaraoke(false)}>
                    Dừng hát, cất loa
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-amber-100/70">
                  Nhạc đệm gốc đang phát qua loa, nhạc nền bàn đã nhỏ lại. Ai tắt tiếng trên máy mình vẫn thấy lời + LED.
                  {isKaraokePlaying() ? " Trạng thái: đang phát." : ""}
                </p>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="px-btn flex items-center gap-1.5 bg-fuchsia-600 px-4 py-2.5 text-sm text-white"
                  onClick={() => startKaraoke(karaokeSong, false)}>
                  <Mic size={16} /> Kéo loa ra & hát
                </button>
                <button type="button" disabled={activeBuddy?.phase !== "seated"}
                  className="px-btn bg-pink-700 px-3 py-2.5 text-sm text-white"
                  onClick={() => startKaraoke(karaokeSong, true)}>
                  Song ca với bạn nhậu
                </button>
                <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-2.5 text-sm text-amber-50"
                  onClick={() => {
                    setKaraokeQueue((q) => [...q, karaokeSong.id]);
                    setNotice(`Đã xếp “${karaokeSong.title}” vào hàng chờ karaoke (${karaokeQueue.length + 1} bài).`);
                  }}>
                  Xếp hàng bài này
                </button>
                {!hasOwnSpeaker && !vipTier && (
                  <button type="button" className="px-btn bg-emerald-700 px-3 py-2.5 text-sm text-white" onClick={() => setPanel("shop")}>
                    Mua loa/mic ở tạp hoá
                  </button>
                )}
              </div>
            )}
            {karaokeQueue.length > 0 && (
              <p className="mt-2 text-xs font-bold text-amber-200">
                Hàng chờ: {karaokeQueue.map((id) => KARAOKE_SONGS.find((x) => x.id === id)?.title ?? id).join(" → ")}
              </p>
            )}
            <button type="button" className="px-btn mt-3 bg-black/40 px-3 py-2 text-xs text-amber-50"
              onClick={() => sendGuestRequest("song", `Khách yêu cầu bài karaoke “${karaokeSong.title}”`)}>
              Gửi yêu cầu bài tới chủ quán/MC
            </button>
          </section>
          )}

          {activeJob?.stage === "dialogue" && (
            <div className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-md rounded-2xl border border-amber-100/30 bg-[#1d150d]/97 p-4 shadow-2xl"
              role="dialog" aria-modal="true" aria-label={`Trao đổi với ${activeJob.job.npc}`}>
              <b className="text-amber-300">🧑 {activeJob.job.npc} · {activeJob.job.employer}</b>
              <p className="mt-1 text-sm leading-relaxed">
                {activeJob.reported
                  ? `“Xong rồi hả? Để tôi kiểm tra… Điểm làm việc ${activeJob.score}/100. Báo cáo xong là nhận công ngay tại đây.”`
                  : `“Tới rồi hả! Việc “${activeJob.job.title}” tại ${activeJob.job.location}: ${activeJob.job.desc} Các bước: ${activeJob.job.steps.join(" → ")}. Công ${fmtMoney(activeJob.job.pay)}${activeJob.job.tipChance > 0 ? " + cơ hội boa" : ""}, tốn ${activeJob.job.energyCost} năng lượng.”`}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {activeJob.reported ? (
                  <button type="button" className="px-btn bg-emerald-500 px-4 py-2.5 text-sm text-emerald-950"
                    onClick={() => payJob(activeJob.score)}>
                    Báo cáo xong — nhận công
                  </button>
                ) : (<>
                  <button type="button" className="px-btn bg-emerald-500 px-4 py-2.5 text-sm text-emerald-950"
                    onClick={() => {
                      setSessionMin((m) => m + activeJob.job.travelMin);
                      setActiveJob((cur) => (cur ? { ...cur, stage: "work" } : cur));
                      setPanel("jobs");
                      setNotice(`📍 ${activeJob.job.npc} đã giao việc trực tiếp. Làm mini-game tại điểm làm, xong quay lại báo cáo nhận công.`);
                    }}>
                    Nhận việc, bắt đầu làm
                  </button>
                  <button type="button" className="px-btn bg-amber-500 px-3 py-2.5 text-sm text-[#2a1a05]"
                    aria-label="Thương lượng tiền công với NPC giao việc"
                    onClick={() => {
                      const ok = (activeJob.job.id.length + game.day) % 2 === 0;
                      setActiveJob((cur) => (cur ? { ...cur, payMul: ok ? 1.1 : 1 } : cur));
                      setNotice(ok
                        ? `${activeJob.job.npc} gật đầu: tăng 10% công nếu làm đạt. Bấm “Nhận việc” để bắt đầu.`
                        : `${activeJob.job.npc} lắc đầu: công đã chốt theo bảng giá. Bấm “Nhận việc” nếu đồng ý.`);
                    }}>
                    Thương lượng +10% công
                  </button>
                  <button type="button" className="px-btn bg-red-700 px-3 py-2.5 text-sm text-white"
                    onClick={() => { setActiveJob(null); setNotice(`Đã từ chối việc “${activeJob.job.title}” sau khi gặp ${activeJob.job.npc}. Không mất năng lượng.`); }}>
                    Từ chối việc
                  </button>
                </>)}
              </div>
            </div>
          )}
          {panel === "jobs" && (
          <section className="px-panel p-4" aria-label="Việc làm kiếm tiền của khách nhậu">
            <h3 className="flex items-center gap-2 font-extrabold">
              <Briefcase size={18} className="text-emerald-400" /> Việc làm / Nhiệm vụ kiếm tiền nhậu
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
              Chỉ vai khách mới có bảng việc này. Làm việc thật: di chuyển tới điểm làm trong thành phố 5 km,
              chơi mini-game, nhận công + boa, tăng kỹ năng và uy tín với người thuê.
              Một việc nhanh đủ tiền một bàn nhậu vừa; VIP/karaoke/quà tặng cần dành dụm hoặc việc kỹ năng cao hơn.
            </p>
            {(walletLow || brokeNeed) && (
              <div className="mt-3 rounded-xl bg-red-950/60 p-3 ring-1 ring-red-300/40" role="alert" aria-label="Hết tiền thì làm sao">
                <b className="text-red-200">
                  💸 {brokeNeed ? `Chưa đủ tiền cho ${brokeNeed}. ` : ""}Nhậu xong hết tiền thì phải làm sao?
                </b>
                <p className="mt-1 text-xs leading-relaxed text-red-100/85">
                  Không kẹt game đâu: đi làm kiếm tiền ngay, bán lại đồ ở tạp hoá, vay bạn nhậu thân thiết,
                  ghi sổ nợ quán không lãi (hạn {debtLimit}k theo uy tín, trả trong 3 ngày), đổi loyalty lấy coupon,
                  gọi món nhẹ tiền không cồn, hoặc về ngủ sang ngày mới. Không vay nặng lãi, không cờ bạc.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" className="px-btn bg-emerald-500 px-3 py-2 text-sm text-emerald-950"
                    onClick={() => { setJobCategory("Việc khẩn khi hết tiền"); setBrokeNeed(null); }}>
                    💼 Việc khẩn có tiền ngay
                  </button>
                  <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50" onClick={() => setPanel("bag")}>
                    Bán lại đồ trong túi
                  </button>
                  <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50" onClick={() => setPanel("menu")}>
                    Món nhẹ tiền / không cồn
                  </button>
                  <button type="button" className="px-btn flex items-center gap-1 bg-sky-700 px-3 py-2 text-sm text-white" onClick={sleepNextDay}>
                    <Moon size={15} /> Về ngủ sang ngày mới
                  </button>
                </div>
              </div>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
              <div className="rounded-xl bg-black/30 p-2.5">
                <div className="font-black text-amber-300">{fmtMoney(wallet)}</div>
                <div className="text-amber-100/65">Ví khách</div>
              </div>
              <div className="rounded-xl bg-black/30 p-2.5">
                <div className="font-black text-emerald-300">⚡ {workEnergy}/100</div>
                <div className="mx-auto mt-1 h-1.5 max-w-24 overflow-hidden rounded-full bg-black/60">
                  <div className="h-full bg-emerald-400" style={{ width: `${workEnergy}%` }} />
                </div>
                <div className="text-amber-100/65">Năng lượng</div>
              </div>
              <div className="rounded-xl bg-black/30 p-2.5">
                <div className="font-black text-sky-300">{guestJobTitle(work?.jobsDone ?? 0)}</div>
                <div className="text-amber-100/65">{work?.jobsDone ?? 0} việc · kiếm {fmtMoney(work?.earnings ?? 0)}</div>
              </div>
              <div className="rounded-xl bg-black/30 p-2.5">
                <div className={`font-black ${debt ? "text-orange-300" : "text-emerald-300"}`}>
                  {debt ? `Nợ ${fmtMoney(debt.amount)}` : "Không nợ"}
                </div>
                <div className="text-amber-100/65">{debt ? `${debt.label} · hạn ngày ${debt.dueDay}` : `Hạn ghi sổ ${fmtMoney(debtLimit)}`}</div>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Kỹ năng đi làm">
              {GUEST_SKILLS.map((skill) => (
                <span key={skill.id} className="rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-extrabold text-amber-100/90">
                  {skill.icon} {skill.name} cấp {guestSkillLevel(work?.skills[skill.id] ?? 0)}
                </span>
              ))}
              {intoxicated && (
                <span className="rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-extrabold text-white">
                  🍺 Đang say nhẹ — uống nước/nghỉ trước khi lái xe
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" className="px-btn bg-sky-700 px-3 py-2 text-xs text-white" onClick={drinkWaterSober}>
                💧 Uống nước lọc cho tỉnh táo
              </button>
              <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-2 text-xs text-amber-50" onClick={restGuest}>
                😴 Nghỉ 30 phút (+35 năng lượng)
              </button>
              <button type="button" className="px-btn flex items-center gap-1 bg-indigo-700 px-3 py-2 text-xs text-white" onClick={sleepNextDay}>
                <Moon size={14} /> Ngủ sang ngày mới
              </button>
              <button type="button" className="px-btn bg-amber-600 px-3 py-2 text-xs text-amber-950" onClick={exchangeLoyalty}>
                🎟️ Đổi 50 loyalty ({loyalty}) lấy coupon + 30k
              </button>
            </div>

            {/* sổ nợ / vay bạn / ghi sổ */}
            <div className="mt-3 rounded-xl bg-black/30 p-3 ring-1 ring-amber-100/15" aria-label="Sổ nợ của khách">
              <b className="text-sm">📒 Sổ nợ & vay mượn văn minh</b>
              {debt ? (
                <div className="mt-1 text-sm">
                  Đang nợ <b className="text-orange-300">{fmtMoney(debt.amount)}</b> — {debt.label},
                  không lãi, hạn trả <b>ngày {debt.dueDay}</b> (hôm nay ngày {game.day}).
                  {game.day > debt.dueDay ? " Đã quá hạn: loyalty/uy tín giảm mỗi ngày, trả ngay nhé!" : " Trả đúng hạn được +loyalty."}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[50, 100, debt.amount].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i).map((amount) => (
                      <button key={amount} type="button" className="px-btn bg-emerald-600 px-3 py-2 text-sm text-white"
                        aria-label={`Trả nợ ${amount}k`} onClick={() => repayDebt(amount)}>
                        Trả {fmtMoney(Math.min(amount, debt.amount))}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-1 text-xs text-amber-100/75">
                    Ghi sổ nợ quán chú Ba không lãi, hạn 3 ngày, tối đa {fmtMoney(debtLimit)} theo loyalty/uy tín.
                    Hoặc vay bạn nhậu thân thiết từ 10 điểm. Chỉ một khoản nợ một lúc.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[100, 200, 300].filter((a) => a <= debtLimit).map((amount) => (
                      <button key={amount} type="button" className="px-btn bg-orange-600 px-3 py-2 text-sm text-white"
                        aria-label={`Ghi sổ nợ quán ${amount}k`} onClick={() => ghiSoNo(amount)}>
                        Ghi sổ {fmtMoney(amount)}
                      </button>
                    ))}
                    {BUDDIES.filter((b) => (game.customer?.friendship[b.id] ?? 0) >= 10).slice(0, 3).map((buddy) => (
                      <button key={buddy.id} type="button" className="px-btn bg-sky-700 px-3 py-2 text-sm text-white"
                        aria-label={`Vay tiền ${buddy.name}`} onClick={() => borrowFromBuddy(buddy)}>
                        Vay {buddy.name}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* việc đang làm + mini-game */}
            {activeJob && (
              <div className="anim-pop mt-3 rounded-xl bg-emerald-950/60 p-3 ring-1 ring-emerald-300/35" role="status" aria-label="Việc đang làm">
                <b>🧑‍🏭 Đang làm: {activeJob.job.title}</b>
                <p className="mt-1 text-xs leading-relaxed text-emerald-100/85">
                  {activeJob.job.employer} · {activeJob.job.location} · công {fmtMoney(activeJob.job.pay)}
                  {activeJob.job.tipChance > 0 ? ` + boa ${Math.round(activeJob.job.tipChance * 100)}%` : ""} ·
                  tốn {activeJob.job.energyCost} năng lượng · {activeJob.job.steps.join(" → ")}
                </p>
                {activeJob.stage === "travel" || activeJob.stage === "report" ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className="w-full text-xs font-bold text-amber-200">
                      🧭 {activeJob.stage === "report" ? "Báo cáo nhận công" : "Đi gặp NPC giao việc"}: {activeJob.job.npc} tại {activeJob.job.location}
                      {" "}· còn khoảng {jobDistance() ?? "?"} m · không xử lý khi ngồi ở quán
                    </span>
                    <button type="button" className="px-btn bg-emerald-500 px-4 py-2.5 text-sm text-emerald-950" onClick={travelToJob}>
                      🧭 Đi theo ★ tới gặp {activeJob.job.npc}
                    </button>
                    <button type="button" className="px-btn bg-sky-700 px-3 py-2.5 text-sm text-white"
                      onClick={() => {
                        roamStateRef.current.waypoint = { x: activeJob.job.pos[0], z: activeJob.job.pos[1], label: activeJob.job.location };
                        setPanel(null);
                        setRoam(true);
                        setNotice(`★ Waypoint đã đặt tới ${activeJob.job.location}. Đi bộ/lái xe tới đứng đối diện ${activeJob.job.npc} để trao đổi trực tiếp.`);
                      }}>
                      ★ Đặt waypoint + đi dạo 3D
                    </button>
                    <button type="button" className="px-btn bg-red-700 px-3 py-2.5 text-sm text-white"
                      onClick={() => { setActiveJob(null); setNotice(`Đã hủy việc “${activeJob.job.title}” trước khi vào ca. Không mất năng lượng.`); }}>
                      Hủy việc
                    </button>
                  </div>
                ) : (
                  <div className="mt-2">
                    {activeJob.job.minigame === "timing" && (
                      <div>
                        <p className="text-sm font-bold">Bắt nhịp đúng lúc: bấm khi vạch sáng vào vùng xanh (3 lượt).</p>
                        <div className="relative mt-2 h-6 overflow-hidden rounded-full bg-black/50" aria-hidden="true">
                          <div className="absolute inset-y-0 bg-emerald-500/50" style={{ left: "40%", width: "20%" }} />
                          <div className="absolute inset-y-0 w-2 bg-amber-300" style={{ left: `${jobPos}%` }} />
                        </div>
                        <button type="button" className="px-btn mt-2 bg-emerald-500 px-4 py-2.5 text-sm text-emerald-950"
                          aria-label="Bắt nhịp làm việc"
                          onClick={() => {
                            const hit = jobPos >= 40 && jobPos <= 60;
                            const score = activeJob.score + (hit ? 34 : 10);
                            const step = activeJob.step + 1;
                            sfx(hit ? "coin" : "error");
                            if (step >= 3) finishJob(Math.min(100, score));
                            else {
                              setActiveJob({ ...activeJob, score, step });
                              setNotice(hit ? `Chuẩn nhịp! (${step}/3)` : `Lệch nhịp rồi (${step}/3), tập trung lượt sau nhé.`);
                            }
                          }}>
                          Bắt nhịp ({activeJob.step}/3)
                        </button>
                      </div>
                    )}
                    {activeJob.job.minigame === "sequence" && (
                      <div>
                        <p className="text-sm font-bold">
                          Làm đúng thứ tự: bấm các bước theo số thứ tự hiện trên nút ({activeJob.seqPos}/{activeJob.seq.length}).
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {[0, 1, 2, 3, 4].slice(0, activeJob.seq.length).map((n) => (
                            <button key={n} type="button" className="px-btn bg-[#2b2016] px-3.5 py-2.5 text-sm text-amber-50"
                              aria-label={`Bước việc số ${n + 1}`}
                              onClick={() => {
                                if (activeJob.seq[activeJob.seqPos] === n) {
                                  const seqPos = activeJob.seqPos + 1;
                                  sfx("click");
                                  if (seqPos >= activeJob.seq.length) finishJob(Math.max(30, 100 - activeJob.step * 15));
                                  else setActiveJob({ ...activeJob, seqPos });
                                } else {
                                  sfx("error");
                                  setActiveJob({ ...activeJob, step: activeJob.step + 1 });
                                  setNotice("Sai thứ tự rồi! Nhìn số thứ tự cần bấm tiếp theo nhé.");
                                }
                              }}>
                              {activeJob.seq.indexOf(n) + 1}. {activeJob.job.steps[n % activeJob.job.steps.length]}
                            </button>
                          ))}
                        </div>
                        <p className="mt-1 text-xs text-amber-100/70">Tiếp theo: bước số {activeJob.seqPos + 1}</p>
                      </div>
                    )}
                    {activeJob.job.minigame === "count" && (
                      <div>
                        <p className="text-sm font-bold">
                          Việc tay chân: bấm liên tục để khuân/dọn ({activeJob.taps}/{activeJob.job.difficulty === "Khó" ? 24 : activeJob.job.difficulty === "Vừa" ? 18 : 12}).
                        </p>
                        <div className="mt-2 h-3 overflow-hidden rounded-full bg-black/50">
                          <div className="h-full bg-emerald-400 transition-all"
                            style={{ width: `${Math.min(100, activeJob.taps / (activeJob.job.difficulty === "Khó" ? 24 : activeJob.job.difficulty === "Vừa" ? 18 : 12) * 100)}%` }} />
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <button type="button" className="px-btn bg-emerald-500 px-4 py-3 text-base text-emerald-950"
                            aria-label="Khuân hàng / dọn dẹp"
                            onClick={() => {
                              const target = activeJob.job.difficulty === "Khó" ? 24 : activeJob.job.difficulty === "Vừa" ? 18 : 12;
                              const taps = activeJob.taps + 1;
                              if (taps >= target) finishJob(100);
                              else setActiveJob({ ...activeJob, taps });
                            }}>
                            💪 Khuân / dọn ({activeJob.taps})
                          </button>
                          {activeJob.taps >= 6 && (
                            <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-3 text-sm text-amber-50"
                              onClick={() => finishJob(Math.round(activeJob.taps / (activeJob.job.difficulty === "Khó" ? 24 : activeJob.job.difficulty === "Vừa" ? 18 : 12) * 100))}>
                              Xong sớm, nhận công theo sức
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {activeJob.job.minigame === "choice" && (
                      <div>
                        <p className="text-sm font-bold">{activeJob.job.npc} hỏi: “Theo bạn, làm thế nào cho khách hài lòng nhất?”</p>
                        <div className="mt-2 space-y-1.5">
                          {[
                            { text: "Lắng nghe kỹ, làm đúng yêu cầu, cười thân thiện và cảm ơn khách", score: 100 },
                            { text: "Làm thật nhanh cho xong, ít nói chuyện", score: 58 },
                            { text: "Hứa thật nhiều điều mình chưa chắc làm được", score: 32 },
                          ].map((opt) => (
                            <button key={opt.text} type="button" className="px-btn w-full bg-[#2b2016] px-3 py-2.5 text-left text-sm text-amber-50"
                              onClick={() => finishJob(opt.score)}>
                              💬 {opt.text}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Lọc việc làm theo nhóm">
              {["Tất cả", ...GUEST_JOB_CATEGORIES].map((cat) => (
                <button key={cat} type="button" aria-pressed={jobCategory === cat} onClick={() => setJobCategory(cat)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${jobCategory === cat ? "bg-emerald-500 text-emerald-950" : "bg-black/40 text-amber-100/80"}`}>
                  {cat}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {GUEST_JOBS.filter((job) => jobCategory === "Tất cả" || job.category === jobCategory).map((job) => {
                const blocked = jobBlockedReason(job);
                const skill = GUEST_SKILLS.find((x) => x.id === job.skill);
                return (
                  <article key={job.id} className="rounded-xl bg-black/30 p-3 ring-1 ring-amber-100/15">
                    <div className="flex items-start justify-between gap-2">
                      <b className="text-sm leading-tight">{skill?.icon} {job.title}</b>
                      <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-black text-white">
                        {fmtMoney(job.pay)}+
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-amber-100/75">{job.desc}</p>
                    <ul className="mt-1.5 space-y-0.5 text-[11px] text-amber-100/70">
                      <li>🏷️ {job.category} · {job.cadence} · {job.difficulty} · {job.employer}</li>
                      <li>📍 {job.location} · đi {job.travelMin} phút · làm {job.timeMin} phút · ⚡{job.energyCost}</li>
                      <li>
                        {skill?.name} cấp {job.reqSkillLv}+
                        {job.reqItem ? ` · cần ${guestItemById(job.reqItem)?.name}` : ""}
                        {job.driving ? " · lái xe (phải tỉnh táo)" : ""}
                      </li>
                      <li>
                        Boa {Math.round(job.tipChance * 100)}% tới {fmtMoney(job.tipMax)} · +{job.loyalty} loyalty
                        {job.friendship ? ` · +${job.friendship} thân thiết` : ""}
                        {job.civil ? ` · +${job.civil} văn minh` : ""}
                        {(work?.employerRep[job.employer] ?? 0) > 0 ? ` · uy tín thuê ${work?.employerRep[job.employer]}/10` : ""}
                      </li>
                      <li>Hồi chiêu {job.cooldownDays} ngày · chưa đạt nhận 40% công, thử lại sau hồi chiêu</li>
                    </ul>
                    <button type="button" disabled={!!activeJob}
                      aria-label={`Nhận việc ${job.title}, công ${job.pay}k`}
                      className={`px-btn mt-2 w-full px-3 py-2 text-sm ${blocked ? "bg-[#3a2c1e] text-amber-100/70" : "bg-emerald-500 text-emerald-950"}`}
                      onClick={() => acceptJob(job)}>
                      {activeJob?.job.id === job.id ? "Đang làm việc này…"
                        : blocked ? `Chưa đủ điều kiện: ${blocked}`
                        : `Nhận việc · ${fmtMoney(job.pay)}`}
                    </button>
                  </article>
                );
              })}
            </div>
            {(work?.history.length ?? 0) > 0 && (
              <>
                <h4 className="mt-4 text-sm font-extrabold text-amber-300">Lịch sử đi làm & thu nhập</h4>
                <ul className="mt-1 space-y-0.5 text-[11px] text-amber-100/75">
                  {work?.history.slice(0, 8).map((line, i) => <li key={i}>• {line}</li>)}
                </ul>
              </>
            )}
          </section>
          )}

          {panel === "lottery" && (
            <LotteryPanel
              token={token}
              wallet={wallet}
              intoxicated={intoxicated}
              buddyNames={seatedBuddies.map((b) => b.buddy.name)}
              friendship={game.customer?.friendship["veso"] ?? 0}
              sellerAllowed={ownerSettings?.lotterySellerAllowed ?? true}
              onCallCo={() => callCoTu(false)}
              onBought={(count) => {
                mutate((g, msgs) => {
                  if (!g.customer) return;
                  g.customer.counters.lotteryTickets = (g.customer.counters.lotteryTickets ?? 0) + count;
                  msgs.push("Đã nhận vé từ cô Tư vào Túi vé — chờ giờ quay rồi dò vé nhé!");
                });
                setSpeech({ npcId: "veso", speaker: "npc", name: "Cô Tư · Bán vé số",
                  text: "Cô đưa vé rồi nè con! Vé nằm trong Túi vé, tới giờ quay cô báo kết quả." });
              }}
              onTipCo={(amountK) => {
                if (wallet < amountK) return false;
                mutate((g, msgs) => {
                  if (!g.customer) return;
                  g.customer.wallet -= amountK;
                  walletLog(g, `Boa cô Tư bán vé số -${fmtMoney(amountK)}`);
                  bumpFriendship(g, "veso", 3);
                  msgs.push(`Boa cô Tư bán vé số ${fmtMoney(amountK)} · thân thiết +3`);
                });
                sfx("coin");
                return true;
              }}
              onServerBalance={onServerBalance}
            />
          )}
          {panel === "vip" && (
          <section className="px-panel p-4" aria-label="Phòng VIP riêng tư">
            <h3 className="flex items-center gap-2 font-extrabold"><Crown size={18} className="text-yellow-400" /> Phòng VIP · bối cảnh & phục vụ riêng</h3>
            {vipTier ? (
              <div className="mt-2 rounded-xl bg-yellow-950/50 p-3 text-sm ring-1 ring-yellow-300/30">
                <b>{inVipRoom ? "Đang ở trong phòng" : "Đã đặt phòng (đang ở sân quán)"} {vipTier.name} · {vipTheme.icon} {vipTheme.name}</b>
                {vipTimeLeft !== null && <span className="ml-2 rounded-full bg-yellow-500 px-2 py-0.5 text-[11px] font-black text-yellow-950">Còn {vipTimeLeft} phút</span>}
                <span className="block text-xs text-amber-100/80">
                  Phí đã trả {fmtMoney(vipFee)} · tối đa {vipTier.capacity} người ({buddies.length + 1} đang có mặt, mỗi người một ghế) · {vipTier.durationMin} phút ·
                  setup {vipSetup.name}
                </span>
                <p className="mt-1 text-xs leading-relaxed text-amber-100/75">
                  {vipTheme.desc} Trang trí: {vipTheme.decor.join(", ")}. Ánh sáng: {vipTheme.lighting}.
                  Nhân viên riêng {ownerSettings?.vipStaffName ?? "Ngọc Anh"} ({vipServerStyle === "nu" ? "nữ" : "nam"}, {vipTheme.serverOutfit})
                  đón khách, ghi món, bưng khay, thêm đá/nước, chỉnh karaoke, mang bánh, trình hóa đơn và gọi xe về.
                  Quy định: {ownerSettings?.noiseRule ?? "Giữ âm lượng vừa phải."}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Chế độ ánh sáng phòng VIP">
                  <span className="text-xs font-extrabold text-amber-200">Ánh sáng:</span>
                  {([["warm", "Ấm cúng"], ["neon", "Neon"], ["party", "Tiệc sôi động"]] as const).map(([mode, label]) => (
                    <button key={mode} type="button" aria-pressed={vipLight === mode}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${vipLight === mode ? "bg-yellow-500 text-yellow-950" : "bg-black/40 text-amber-100/85"}`}
                      onClick={() => { setVipLight(mode); setNotice(`Đã chuyển ánh sáng phòng VIP sang ${label}.`); }}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {!inVipRoom && (
                    <button type="button" className="px-btn bg-yellow-500 px-4 py-2.5 text-sm text-yellow-950" onClick={enterVipRoom}>
                      👑 Vào phòng VIP
                    </button>
                  )}
                  {inVipRoom && (
                    <button type="button" className="px-btn bg-emerald-600 px-3 py-2 text-sm text-white" onClick={() => { setPanel(null); toggleVipWalk(); }}>
                      {vipWalk ? "🛋️ Ngồi xuống sofa" : "🚶 Đi trong phòng"}
                    </button>
                  )}
                  <button type="button" className="px-btn flex items-center gap-1.5 bg-yellow-500 px-3 py-2 text-sm text-yellow-950" onClick={() => vipServerAction("ice")}>
                    <BellRing size={15} /> Gọi phục vụ · đá/nước
                  </button>
                  <button type="button" className="px-btn bg-emerald-600 px-3 py-2 text-sm text-white" onClick={() => vipServerAction("order")}>
                    Gọi món VIP
                  </button>
                  <button type="button" className="px-btn bg-fuchsia-700 px-3 py-2 text-sm text-white" onClick={() => vipServerAction("karaoke")}>
                    Karaoke TV + loa VIP
                  </button>
                  <button type="button" className="px-btn bg-pink-700 px-3 py-2 text-sm text-white" onClick={() => vipServerAction("cake")}>
                    Mang bánh / sự kiện
                  </button>
                  <button type="button" className="px-btn bg-sky-700 px-3 py-2 text-sm text-white" onClick={() => setPanel("buddies")}>
                    Mời bạn vào phòng
                  </button>
                  <button type="button" className="px-btn bg-black/50 px-3 py-2 text-sm text-amber-50" onClick={() => vipServerAction("compliment")}>
                    Khen phục vụ
                  </button>
                  <button type="button" className="px-btn bg-amber-600 px-3 py-2 text-sm text-amber-950" onClick={() => vipServerAction("tip")}>
                    Boa phục vụ 20k
                  </button>
                  <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50" onClick={() => vipServerAction("bill")}>
                    Trình hóa đơn
                  </button>
                  <button type="button" className="px-btn bg-sky-800 px-3 py-2 text-sm text-white" onClick={() => vipServerAction("ride")}>
                    Gọi xe về an toàn
                  </button>
                  {inVipRoom && (
                    <button type="button" className="px-btn bg-red-800 px-3 py-2 text-sm text-white" onClick={leaveVipRoom}>
                      🚪 Rời phòng (giữ phòng)
                    </button>
                  )}
                  <button type="button" className="px-btn bg-black/60 px-3 py-2 text-sm text-red-200" onClick={exitVip}>
                    Trả phòng hẳn
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
                  Chọn bối cảnh, hạng phòng, setup sự kiện và phong cách phục vụ riêng rồi đặt bằng ví khách ({fmtMoney(wallet)}).
                  Chủ quán đặt giá/bối cảnh mở/quy định; khách chỉ chọn và sử dụng.
                  Chi tiêu món tối thiểu {fmtMoney(ownerSettings?.vipMinSpend ?? 300)}.
                  {ownerSettings && !ownerSettings.vipEnabled ? " Phòng VIP đang tạm đóng theo cài đặt chủ quán." : ""}
                  {vipPreview ? ` Đang xem trước từ BÊN TRONG bối cảnh ${vipTheme.name} — đặt phòng để ở lại thật.` : ""}
                </p>
                <h4 className="mt-3 text-sm font-extrabold text-yellow-300">1 · Bối cảnh phòng VIP ({enabledVipThemes.length} bối cảnh đang mở)</h4>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {VIP_THEMES.map((theme) => {
                    const enabled = enabledVipThemes.some((t) => t.id === theme.id);
                    const locked = loyalty < theme.reqLoyalty;
                    return (
                      <article key={theme.id}
                        className={`overflow-hidden rounded-xl ring-2 ${vipTheme.id === theme.id ? "ring-yellow-400" : "ring-amber-100/15"} ${enabled ? "" : "opacity-45"}`}>
                        <button type="button" disabled={!enabled}
                          aria-label={`Chọn bối cảnh ${theme.name}`}
                          aria-pressed={vipTheme.id === theme.id}
                          className="block w-full text-left"
                          onClick={() => setVipTheme(theme)}>
                          <span className="block h-16 p-2" style={{ background: theme.preview }}>
                            <span className="text-2xl" aria-hidden="true">{theme.icon}</span>
                            <span className="block text-xs font-black leading-tight text-white drop-shadow">{theme.name}</span>
                          </span>
                          <span className="block bg-black/40 p-2 text-[11px] leading-snug text-amber-100/80">
                            {theme.desc}
                            <span className="mt-1 block font-extrabold text-amber-300">
                              +{fmtMoney(theme.feeAdd)}{theme.reqLoyalty ? ` · cần ${theme.reqLoyalty} loyalty${locked ? ` (bạn ${loyalty})` : " ✓"}` : " · mở cho mọi khách"}
                              {!enabled ? " · chủ quán đang đóng" : ""}
                            </span>
                            <span className="block text-amber-100/60">Phục vụ: {theme.serverOutfit}</span>
                          </span>
                        </button>
                        <button type="button" disabled={!enabled}
                          aria-label={`Xem trước 3D bối cảnh ${theme.name}`}
                          className="px-btn m-2 mt-0 bg-sky-700 px-2.5 py-1.5 text-xs text-white"
                          onClick={() => previewVipTheme(theme)}>
                          👀 Xem trước 3D
                        </button>
                      </article>
                    );
                  })}
                </div>
                <h4 className="mt-4 text-sm font-extrabold text-yellow-300">2 · Hạng phòng, setup & phục vụ riêng</h4>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {VIP_TIERS.map((tier) => (
                    <button key={tier.id} type="button" aria-pressed={vipPickTier.id === tier.id}
                      aria-label={`Chọn hạng phòng ${tier.name}`}
                      onClick={() => setVipPickTier(tier)}
                      className={`px-btn p-3 text-left ${vipPickTier.id === tier.id ? "bg-yellow-500 text-yellow-950" : "bg-black/30 text-amber-50"}`}>
                      <span className="block font-extrabold">👑 {tier.name}</span>
                      <span className="block text-[11px] leading-snug opacity-80">{tier.desc}</span>
                      <span className="mt-1 block text-xs font-extrabold">
                        {fmtMoney(vipFeeFor(tier, vipTheme))} · {tier.capacity} người · {tier.durationMin} phút
                      </span>
                      <span className="block text-[11px] opacity-75">{tier.perks.join(" · ")}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="text-xs font-bold">Setup sự kiện
                    <select aria-label="Setup sự kiện phòng VIP" value={vipEventSetup}
                      onChange={(e) => setVipEventSetup(e.target.value as VipEventSetupId)}
                      className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-sm text-amber-50">
                      {VIP_EVENT_SETUPS.map((setup) => (
                        <option key={setup.id} value={setup.id}>
                          {setup.name}{setup.fee ? ` (+${setup.fee}k)` : ""} — {setup.desc}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="text-xs font-bold">
                    Nhân viên phục vụ riêng
                    <div className="mt-1 flex gap-1.5" role="group" aria-label="Phong cách nhân viên VIP">
                      {allowedServerStyles.includes("nu") && (
                        <button type="button" aria-pressed={vipServerStyle === "nu"}
                          className={`px-btn flex-1 px-2 py-2 text-sm ${vipServerStyle === "nu" ? "bg-pink-600 text-white" : "bg-[#3a2c1e] text-amber-50"}`}
                          onClick={() => setVipServerStyle("nu")}>
                          👩 Nữ glamorous
                        </button>
                      )}
                      {allowedServerStyles.includes("nam") && (
                        <button type="button" aria-pressed={vipServerStyle === "nam"}
                          className={`px-btn flex-1 px-2 py-2 text-sm ${vipServerStyle === "nam" ? "bg-sky-600 text-white" : "bg-[#3a2c1e] text-amber-50"}`}
                          onClick={() => setVipServerStyle("nam")}>
                          👨 Nam lịch lãm
                        </button>
                      )}
                    </div>
                    <span className="mt-1 block font-semibold text-amber-100/65">
                      {ownerSettings?.vipStaffName ?? "Ngọc Anh"} · {vipTheme.serverOutfit} · bưng khay, karaoke, hóa đơn, gọi xe
                    </span>
                  </div>
                </div>
                <div className="mt-3 rounded-xl bg-black/30 p-3 text-sm">
                  <b>{vipPickTier.name} · {vipTheme.icon} {vipTheme.name}</b> · setup {vipSetup.name} ·
                  phục vụ {vipServerStyle === "nu" ? "nữ glamorous" : "nam lịch lãm"} ·
                  tổng phí <b className="text-yellow-300">{fmtMoney(vipFeeFor(vipPickTier, vipTheme))}</b>
                  <span className="block text-xs text-amber-100/70">
                    Tối đa {vipPickTier.capacity} người — bàn hiện có {buddies.length + 1} người, mỗi bạn một ghế riêng.
                    Riêng tư, mời bạn NPC hoặc người chơi thật bằng mã bàn 8 ghế, hóa đơn/chia tiền/boa như thường.
                  </span>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button type="button" className="px-btn bg-yellow-500 px-4 py-2.5 text-sm text-yellow-950"
                      aria-label={`Đặt phòng ${vipPickTier.name} bối cảnh ${vipTheme.name}`}
                      onClick={() => bookVip(vipPickTier, vipTheme)}>
                      👑 Đặt phòng & vào ngay
                    </button>
                    <button type="button" className="px-btn bg-sky-700 px-3 py-2.5 text-sm text-white"
                      onClick={() => previewVipTheme(vipTheme)}>
                      👀 Xem trước 3D
                    </button>
                    {vipPreview && (
                      <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-2.5 text-sm text-amber-50"
                        onClick={() => { setVipPreview(false); setNotice("Đã đóng xem trước, quay lại sân quán."); }}>
                        Đóng xem trước
                      </button>
                    )}
                    <button type="button" className="px-btn bg-black/40 px-3 py-2.5 text-xs text-amber-50"
                      onClick={() => sendGuestRequest("reserve", `Khách muốn đặt trước phòng VIP ${vipPickTier.name} bối cảnh ${vipTheme.name}`)}>
                      Gửi yêu cầu đặt trước tới chủ quán
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
          )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
