import {
  defaultOwnerMarketState,
  type OwnerMarketState,
} from "../../server/src/marketCatalog";
import {
  normalizeOwnerOps,
  type OwnerOpsState,
} from "../../server/src/ownerOpsCatalog";

export type { OwnerMarketState };
export type { OwnerOpsState };
export type Rarity = "Thường" | "Khá" | "Hiếm" | "Anh hùng" | "Huyền thoại";
export type StatKey = "speed" | "patience" | "tip" | "rep" | "atmosphere" | "hygiene" | "civil" | "cook" | "customers";

export interface Item {
  id: string; name: string; rarity: Rarity; reqLevel: number; price: number | null;
  effect: string; source: string; icon: string;
  stats: Partial<Record<StatKey, number>>; extraTables?: number; carry?: number;
}

export const RARITY_COLOR: Record<Rarity, string> = {
  "Thường": "#9fb3c8", "Khá": "#3ecf6e", "Hiếm": "#3ea6ff", "Anh hùng": "#b46bff", "Huyền thoại": "#ffb340",
};

/** 30 vật phẩm đầu tiên — Chương 1 Sài Gòn (giá tính bằng nghìn đồng). */
export const ITEMS: Item[] = [
  { id: "apron", name: "Tạp dề cũ của chú Ba", rarity: "Thường", reqLevel: 1, price: null, effect: "+3% tốc độ phục vụ", source: "Nhận khi bắt đầu", icon: "🧑‍🍳", stats: { speed: 3 } },
  { id: "blue-table", name: "Bàn nhựa xanh", rarity: "Thường", reqLevel: 1, price: 180, effect: "Mở thêm 1 bàn khách", source: "Mua ở chợ", icon: "🟦", stats: {}, extraTables: 1 },
  { id: "red-chair", name: "Ghế nhựa đỏ", rarity: "Thường", reqLevel: 1, price: 120, effect: "+4% kiên nhẫn của khách", source: "Mua ở chợ", icon: "🪑", stats: { patience: 4 } },
  { id: "ice-box", name: "Thùng đá nhỏ", rarity: "Thường", reqLevel: 2, price: 220, effect: "+5% kiên nhẫn, ít lo hết đá", source: "Mua ở chợ", icon: "🧊", stats: { patience: 5 } },
  { id: "charcoal-stove", name: "Bếp than cũ", rarity: "Thường", reqLevel: 2, price: null, effect: "+5% tốc độ món nướng", source: "Có sẵn ở quán", icon: "🔥", stats: { cook: 5 } },
  { id: "old-fan", name: "Quạt máy cũ", rarity: "Thường", reqLevel: 3, price: 260, effect: "+4% không khí, khách boa nhiều hơn", source: "Mua đồ cũ / sửa lại", icon: "🌀", stats: { atmosphere: 4, tip: 2 } },
  { id: "kitchen-knife", name: "Dao bếp thường", rarity: "Thường", reqLevel: 3, price: 200, effect: "+4% tốc độ sơ chế", source: "Mua ở chợ", icon: "🔪", stats: { cook: 4 } },
  { id: "order-book", name: "Sổ ghi order", rarity: "Thường", reqLevel: 4, price: null, effect: "+6% tiền boa, ít giao sai món", source: "Linh tặng (nhiệm vụ)", icon: "📓", stats: { tip: 6 } },
  { id: "flashlight", name: "Đèn pin", rarity: "Thường", reqLevel: 4, price: null, effect: "+5% kiên nhẫn khi mất điện", source: "Tuấn tặng (nhiệm vụ)", icon: "🔦", stats: { patience: 5 } },
  { id: "clean-towel", name: "Khăn lau bàn sạch", rarity: "Thường", reqLevel: 5, price: 90, effect: "+5% vệ sinh, +2% uy tín", source: "Mua ở chợ", icon: "🧺", stats: { hygiene: 5, rep: 2 } },
  { id: "shoes", name: "Giày chống trượt", rarity: "Khá", reqLevel: 5, price: 450, effect: "+7% tốc độ phục vụ", source: "Tiệm giày đầu hẻm", icon: "👟", stats: { speed: 7 } },
  { id: "iron-pan", name: "Chảo gang lớn", rarity: "Khá", reqLevel: 6, price: 520, effect: "+9% tốc độ món xào", source: "Mua ở chợ", icon: "🍳", stats: { cook: 9 } },
  { id: "mini-fridge", name: "Tủ lạnh mini", rarity: "Khá", reqLevel: 6, price: 1400, effect: "+6% uy tín, nguyên liệu ít hỏng", source: "Mua trả góp", icon: "🧊", stats: { rep: 6, hygiene: 4 } },
  { id: "string-lights", name: "Dây đèn vàng", rarity: "Khá", reqLevel: 7, price: null, effect: "+9% không khí buổi tối", source: "Nhiệm vụ trang trí quán", icon: "💡", stats: { atmosphere: 9, tip: 3 } },
  { id: "bluetooth-speaker", name: "Loa Bluetooth cũ", rarity: "Khá", reqLevel: 7, price: 600, effect: "+7% tiền boa", source: "Mua từ Tuấn", icon: "🔊", stats: { tip: 7, atmosphere: 3 } },
  { id: "water-tank", name: "Bình nước lọc lớn", rarity: "Khá", reqLevel: 8, price: null, effect: "+10% điểm nhậu văn minh", source: "Nhiệm vụ khách quen", icon: "💧", stats: { civil: 10 } },
  { id: "steel-cart", name: "Xe đẩy inox", rarity: "Khá", reqLevel: 8, price: 950, effect: "+8% tốc độ, mang món nhanh hơn", source: "Chợ đồ cũ", icon: "🛒", stats: { speed: 8 }, carry: 1 },
  { id: "hand-menu", name: "Biển menu viết tay", rarity: "Khá", reqLevel: 9, price: null, effect: "+7% khách mới, +4% uy tín", source: "Tự làm sau nhiệm vụ", icon: "🪧", stats: { customers: 7, rep: 4 } },
  { id: "japan-knife", name: "Dao bếp Nhật cũ", rarity: "Hiếm", reqLevel: 10, price: null, effect: "+13% tốc độ sơ chế", source: "Bà Tám tặng (cuối chương)", icon: "🗡️", stats: { cook: 13 } },
  { id: "gas-stove", name: "Bếp gas công nghiệp", rarity: "Hiếm", reqLevel: 10, price: 2600, effect: "+13% tốc độ món xào/lẩu", source: "Mua bằng tiền tích lũy", icon: "♨️", stats: { cook: 13 } },
  { id: "karaoke-speaker", name: "Loa kẹo kéo", rarity: "Hiếm", reqLevel: 11, price: 3200, effect: "+16% không khí, mở sự kiện karaoke", source: "Chợ đêm (Chương 2)", icon: "🎤", stats: { atmosphere: 16 } },
  { id: "beer-fridge", name: "Tủ bia hai cánh", rarity: "Hiếm", reqLevel: 12, price: 4500, effect: "+13% doanh thu đồ uống", source: "Nâng cấp quán (Chương 2)", icon: "🍺", stats: { tip: 8, customers: 5 } },
  { id: "bargain-book", name: "Sổ tay mặc cả", rarity: "Hiếm", reqLevel: 12, price: null, effect: "Mua nguyên liệu rẻ hơn 10%", source: "Chuỗi nhiệm vụ chợ", icon: "📖", stats: { rep: 3 } },
  { id: "old-photo", name: "Ảnh quán ngày khai trương", rarity: "Hiếm", reqLevel: 13, price: null, effect: "+11% uy tín, mở hồi tưởng chú Ba", source: "Tìm trong kho (Chương 2)", icon: "🖼️", stats: { rep: 11 } },
  { id: "copper-pot", name: "Nồi lẩu đồng cũ", rarity: "Anh hùng", reqLevel: 14, price: null, effect: "+19% uy tín khi bán lẩu", source: "Nhiệm vụ gia đình", icon: "🍲", stats: { rep: 19, cook: 6 } },
  { id: "neon-sign", name: "Biển neon “Quán Chú Ba”", rarity: "Anh hùng", reqLevel: 15, price: null, effect: "+19% khách mới", source: "Hoàn thành tiệc lớn", icon: "🌃", stats: { customers: 19, atmosphere: 8 } },
  { id: "delivery-bike", name: "Xe máy giao hàng", rarity: "Anh hùng", reqLevel: 16, price: 12000, effect: "Mở nhiệm vụ giao món, +16% thu nhập phụ", source: "Mua/nâng cấp (Chương 3)", icon: "🛵", stats: { speed: 10, tip: 6 } },
  { id: "grandpa-knives", name: "Bộ dao của ông nội", rarity: "Anh hùng", reqLevel: 17, price: null, effect: "+21% tốc độ bếp, mở ký ức gia truyền", source: "Cốt truyện chính", icon: "⚔️", stats: { cook: 21 } },
  { id: "recipe-page", name: "Trang công thức nước chấm thất lạc", rarity: "Huyền thoại", reqLevel: 18, price: null, effect: "Mở món đặc sản, +26% uy tín", source: "Thưởng cuối Chương 1", icon: "📜", stats: { rep: 26, tip: 10 } },
  { id: "first-table", name: "Chiếc bàn đầu tiên của chú Ba", rarity: "Huyền thoại", reqLevel: 20, price: null, effect: "+21% tiền boa khách quen", source: "Uy tín + văn minh cao", icon: "🏆", stats: { tip: 21, rep: 12 } },
  { id: "garden-umbrella", name: "Dù sân vườn lớn", rarity: "Hiếm", reqLevel: 22, price: 6800, effect: "+14% không khí, khách ngồi lâu hơn", source: "Nâng cấp quán sân vườn", icon: "⛱️", stats: { atmosphere: 14, patience: 6 } },
  { id: "aquarium", name: "Bể hải sản tươi sống", rarity: "Hiếm", reqLevel: 32, price: 15000, effect: "+16% uy tín món hải sản", source: "Nhà hàng gia đình", icon: "🦐", stats: { rep: 16, customers: 6 } },
  { id: "regional-recipe", name: "Sổ món vùng miền", rarity: "Anh hùng", reqLevel: 38, price: null, effect: "+18% tốc độ bếp món đặc sản", source: "Đi vùng mới học món (Lv38)", icon: "📗", stats: { cook: 18, rep: 6 } },
  { id: "vip-room", name: "Phòng VIP tiệc", rarity: "Anh hùng", reqLevel: 48, price: 42000, effect: "+20% tiền boa khách VIP", source: "Nhà hàng lớn Hà Nội", icon: "🥂", stats: { tip: 20, atmosphere: 8 } },
  { id: "pos-system", name: "Hệ thống POS quản lý chuỗi", rarity: "Anh hùng", reqLevel: 58, price: 65000, effect: "+18% tốc độ phục vụ toàn hệ thống", source: "Mở chi nhánh đầu tiên", icon: "🖥️", stats: { speed: 18, rep: 5 } },
  { id: "branch-sign", name: "Biển hiệu chi nhánh đồng bộ", rarity: "Anh hùng", reqLevel: 64, price: null, effect: "+20% khách mới mọi chi nhánh", source: "Cột mốc Lv64", icon: "🏪", stats: { customers: 20, atmosphere: 6 } },
  { id: "cold-truck", name: "Xe lạnh vận chuyển nguyên liệu", rarity: "Anh hùng", reqLevel: 72, price: 120000, effect: "+16% uy tín, nguyên liệu luôn tươi", source: "Chuỗi khu vực", icon: "🚚", stats: { rep: 16, hygiene: 10 } },
  { id: "master-chef", name: "Bếp trưởng đồng hành", rarity: "Huyền thoại", reqLevel: 78, price: null, effect: "+24% tốc độ bếp, mở món signature", source: "Cột mốc Lv78", icon: "👨‍🍳", stats: { cook: 24, tip: 8 } },
  { id: "national-brand", name: "Thương hiệu quốc gia", rarity: "Huyền thoại", reqLevel: 86, price: null, effect: "+26% khách mới, +14% uy tín", source: "Chuỗi toàn quốc (Lv86)", icon: "🇻🇳", stats: { customers: 26, rep: 14 } },
  { id: "central-kitchen", name: "Bếp trung tâm hiện đại", rarity: "Huyền thoại", reqLevel: 92, price: 260000, effect: "+26% tốc độ bếp toàn chuỗi", source: "Bếp trung tâm / nhượng quyền", icon: "🏭", stats: { cook: 26, hygiene: 12 } },
  { id: "franchise-kit", name: "Bộ nhượng quyền Quán Chú Ba", rarity: "Huyền thoại", reqLevel: 96, price: null, effect: "+24% tiền boa, thu nhập nhượng quyền", source: "Cột mốc Lv96", icon: "🤝", stats: { tip: 24, customers: 10 } },
  { id: "empire-sign", name: "Biển vàng đế chế quán nhậu", rarity: "Huyền thoại", reqLevel: 99, price: null, effect: "Huyền thoại Lv99: +30% mọi chỉ số danh tiếng", source: "Đạt Level 99", icon: "👑", stats: { rep: 30, tip: 15, customers: 15, atmosphere: 15 } },
];

export interface Dish {
  id: string; name: string; icon: string; price: number; ingredient: number;
  cookSec: number; reqLevel: number; drink?: boolean;
  /** Món có sẵn (bia/trà/đậu phộng): chuẩn bị nhanh gấp 3 lần bình thường. */
  fastServe?: boolean;
}

export const DISHES: Dish[] = [
  { id: "peanut", name: "Đậu phộng rang", icon: "🥜", price: 25, ingredient: 1, cookSec: 2 / 3, reqLevel: 1, fastServe: true },
  { id: "tea", name: "Trà đá", icon: "🧋", price: 10, ingredient: 0, cookSec: 1.5 / 3, reqLevel: 1, drink: true, fastServe: true },
  { id: "beer", name: "Bia hơi", icon: "🍺", price: 35, ingredient: 1, cookSec: 2.5 / 3, reqLevel: 1, drink: true, fastServe: true },
  { id: "squid", name: "Khô mực nướng", icon: "🦑", price: 85, ingredient: 2, cookSec: 5, reqLevel: 1 },
  { id: "tofu", name: "Đậu hũ chiên sả", icon: "🧈", price: 55, ingredient: 2, cookSec: 4, reqLevel: 2 },
  { id: "snail", name: "Ốc xào me", icon: "🐚", price: 95, ingredient: 3, cookSec: 6, reqLevel: 3 },
  { id: "chicken", name: "Cánh gà nướng", icon: "🍗", price: 110, ingredient: 3, cookSec: 7, reqLevel: 4 },
  { id: "hotpot", name: "Lẩu Thái mini", icon: "🍲", price: 220, ingredient: 5, cookSec: 10, reqLevel: 6 },
  { id: "beef", name: "Bò nướng lá lốt", icon: "🥩", price: 160, ingredient: 4, cookSec: 8, reqLevel: 8 },
  { id: "lau-mam", name: "Lẩu mắm Cần Thơ", icon: "🍲", price: 260, ingredient: 6, cookSec: 11, reqLevel: 14 },
  { id: "ga-dalat", name: "Gà nướng Đà Lạt", icon: "🍗", price: 240, ingredient: 5, cookSec: 9, reqLevel: 24 },
  { id: "hai-san", name: "Hải sản Đà Nẵng", icon: "🦐", price: 340, ingredient: 7, cookSec: 11, reqLevel: 34 },
  { id: "bun-bo", name: "Bún bò Huế đặc biệt", icon: "🍜", price: 210, ingredient: 5, cookSec: 8, reqLevel: 42 },
  { id: "bia-hoi-hn", name: "Bia hơi Hà Nội", icon: "🍺", price: 45, ingredient: 1, cookSec: 2 / 3, reqLevel: 50, drink: true, fastServe: true },
  { id: "nem-chua", name: "Nem chua rán", icon: "🍢", price: 120, ingredient: 3, cookSec: 5, reqLevel: 54 },
  { id: "lau-phu-quoc", name: "Lẩu hải sản Phú Quốc", icon: "🍲", price: 460, ingredient: 8, cookSec: 12, reqLevel: 66 },
  { id: "muc-mot-nang", name: "Mực một nắng nướng", icon: "🦑", price: 320, ingredient: 6, cookSec: 9, reqLevel: 74 },
  { id: "oc-huong", name: "Ốc hương rang muối", icon: "🐚", price: 380, ingredient: 7, cookSec: 10, reqLevel: 82 },
  { id: "signature", name: "Món signature Chú Ba", icon: "⭐", price: 620, ingredient: 9, cookSec: 13, reqLevel: 90 },
];

/** XP tích lũy để đạt từng level. 10 level đầu giữ nguyên để không phá tiến trình cũ. */
export const MAX_LEVEL = 99;
const XP_EARLY = [0, 100, 220, 380, 580, 820, 1120, 1480, 1920, 2450];
export const XP_LEVELS: number[] = (() => {
  const arr = [...XP_EARLY];
  for (let lv = 11; lv <= MAX_LEVEL; lv++) {
    const d = lv - 10;
    const inc = Math.round(420 + d * 38 + d * d * 2.2);
    arr.push((arr[lv - 2] ?? 0) + inc);
  }
  return arr;
})();
export function levelFromXp(xp: number): number {
  let lv = 1;
  XP_LEVELS.forEach((need, i) => { if (xp >= need) lv = i + 1; });
  return Math.min(MAX_LEVEL, lv);
}
/** Hệ số thưởng XP theo level để hành trình 99 vẫn đi được khi quán lớn dần. */
export function xpMultiplier(level: number): number {
  return 1 + Math.max(0, level - 1) * 0.07;
}

export interface Tier {
  minLevel: number; maxLevel: number; name: string; short: string; desc: string;
  extraTables: number; staff: number; priceMul: number; branchIncome: number; story: string;
}
/** 10 hạng quán: từ quán cóc vỉa hè đến đế chế chuỗi nhà hàng. */
export const TIERS: Tier[] = [
  { minLevel: 1, maxLevel: 9, name: "Quán cóc vỉa hè", short: "Quán cóc", desc: "Bàn nhựa xanh, ghế đỏ, bếp than của chú Ba.", extraTables: 0, staff: 0, priceMul: 1, branchIncome: 0, story: "Chú Ba nói: quán nhỏ nhưng cái tâm phải lớn." },
  { minLevel: 10, maxLevel: 19, name: "Quán ốc vỉa hè ổn định", short: "Quán ốc", desc: "Khách quen đông dần, biển hiệu sáng đèn, thêm bàn.", extraTables: 1, staff: 1, priceMul: 1.2, branchIncome: 0, story: "Trang công thức đầu tiên đưa quán qua cơn nguy. Khang bắt đầu để ý thật sự." },
  { minLevel: 20, maxLevel: 29, name: "Quán sân vườn", short: "Sân vườn", desc: "Dù che, cây xanh, không gian thoáng cho gia đình.", extraTables: 2, staff: 2, priceMul: 1.45, branchIncome: 0, story: "Chú Ba ngồi dưới tán cây, cười: “Quán mình có bóng mát rồi con.”" },
  { minLevel: 30, maxLevel: 39, name: "Nhà hàng gia đình", short: "Nhà hàng gia đình", desc: "Hương vị Cần Thơ, Đà Lạt vào thực đơn; bếp chuyên nghiệp hơn.", extraTables: 3, staff: 3, priceMul: 1.75, branchIncome: 0, story: "Linh làm sổ sách như công ty thật. Quán không còn là việc tạm thời nữa." },
  { minLevel: 40, maxLevel: 49, name: "Nhà hàng hải sản & đặc sản vùng", short: "Hải sản vùng", desc: "Bể hải sản tươi, món Đà Nẵng — Huế, khách đặt tiệc.", extraTables: 4, staff: 4, priceMul: 2.1, branchIncome: 0, story: "Bà Tám ghé quán, nếm nước chấm rồi gật đầu: “Đúng vị nhà mình.”" },
  { minLevel: 50, maxLevel: 59, name: "Nhà hàng lớn Hà Nội", short: "Nhà hàng lớn", desc: "Khách VIP, tiệc lớn, bia hơi Hà Nội, đội ngũ đông.", extraTables: 4, staff: 5, priceMul: 2.5, branchIncome: 0, story: "Khang mời hợp tác lần đầu. Bạn từ chối khéo: quán này lớn lên bằng khách quen." },
  { minLevel: 60, maxLevel: 69, name: "Chuỗi 2–3 chi nhánh", short: "2–3 chi nhánh", desc: "Chi nhánh mới mở, thu nhập thụ động mỗi ngày, POS đồng bộ.", extraTables: 4, staff: 6, priceMul: 2.95, branchIncome: 900, story: "Chi nhánh thứ hai khai trương. Chú Ba cắt băng mà tay run run." },
  { minLevel: 70, maxLevel: 79, name: "Chuỗi khu vực", short: "Chuỗi khu vực", desc: "Nhiều tỉnh thành, xe lạnh nguyên liệu, bếp trưởng đồng hành.", extraTables: 4, staff: 7, priceMul: 3.45, branchIncome: 2200, story: "Tuấn giờ là trưởng đội giao hàng. Linh lên giám đốc vận hành." },
  { minLevel: 80, maxLevel: 89, name: "Chuỗi toàn quốc", short: "Toàn quốc", desc: "Thương hiệu quốc gia, mặt tiền hiện đại, khách khắp nơi.", extraTables: 4, staff: 8, priceMul: 4, branchIncome: 4800, story: "Báo chí gọi đây là “đế chế quán nhậu tử tế”. Bạn vẫn nhắc: đã uống thì gọi xe về." },
  { minLevel: 90, maxLevel: 99, name: "Thương hiệu quốc gia — bếp trung tâm & nhượng quyền", short: "Đế chế Chú Ba", desc: "Bếp trung tâm, nhượng quyền, Lv99 là huyền thoại đế chế quán nhậu.", extraTables: 4, staff: 10, priceMul: 4.6, branchIncome: 9500, story: "Từ chiếc bàn nhựa đầu tiên đến đế chế — mà quán gốc vỉa hè vẫn giữ nguyên một góc cho khách quen." },
];
export function tierIndexForLevel(level: number): number {
  const idx = TIERS.findIndex((t) => level >= t.minLevel && level <= t.maxLevel);
  return idx >= 0 ? idx : TIERS.length - 1;
}
export function tierForLevel(level: number): Tier {
  return TIERS[tierIndexForLevel(level)] ?? TIERS[0]!;
}


/* ---------- Phân chia cấp chủ quán & VIP (bảng đã duyệt) ---------- */
export interface OwnerBand {
  minLevel: number; maxLevel: number; name: string; tables: string;
  unlocks: string; maxBonus: number;
}
export const OWNER_ROADMAP: OwnerBand[] = [
  { minLevel: 1, maxLevel: 9, name: "Quán cóc vỉa hè", tables: "4–6 bàn", unlocks: "Thực đơn cơ bản · 1 bếp · Linh/Tuấn hỗ trợ", maxBonus: 0 },
  { minLevel: 10, maxLevel: 19, name: "Quán ốc ổn định", tables: "6–8 bàn", unlocks: "Món xào/ốc · nâng cấp bếp", maxBonus: 5 },
  { minLevel: 20, maxLevel: 29, name: "Quán sân vườn", tables: "8–10 bàn", unlocks: "Karaoke loa kẹo kéo · khách quen · sự kiện bàn", maxBonus: 10 },
  { minLevel: 30, maxLevel: 39, name: "Nhà hàng gia đình", tables: "10–12 bàn", unlocks: "Phòng VIP thường · thêm nhân viên", maxBonus: 15 },
  { minLevel: 40, maxLevel: 49, name: "Đặc sản vùng miền", tables: "10–12 bàn", unlocks: "Thực đơn Bắc/Trung/Nam/Miền Tây · khách VIP · tiệc nhỏ", maxBonus: 20 },
  { minLevel: 50, maxLevel: 59, name: "Nhà hàng lớn", tables: "12–16 bàn", unlocks: "3 hạng phòng VIP · quản lý ca/nhân viên theo khu", maxBonus: 25 },
  { minLevel: 60, maxLevel: 69, name: "Chuỗi 2–3 chi nhánh", tables: "2–3 chi nhánh", unlocks: "Bếp trung tâm nhỏ · báo cáo doanh thu chi nhánh", maxBonus: 30 },
  { minLevel: 70, maxLevel: 79, name: "Chuỗi khu vực", tables: "Nhiều quán/miền", unlocks: "Sự kiện thương hiệu khu vực", maxBonus: 35 },
  { minLevel: 80, maxLevel: 89, name: "Chuỗi toàn quốc", tables: "4 miền", unlocks: "Thử nghiệm nhượng quyền", maxBonus: 40 },
  { minLevel: 90, maxLevel: 98, name: "Thương hiệu quốc gia", tables: "Toàn quốc", unlocks: "Bếp trung tâm · đào tạo nhân viên · thực đơn theo mùa", maxBonus: 45 },
  { minLevel: 99, maxLevel: 99, name: "Huyền thoại quán nhậu", tables: "Đế chế", unlocks: "Danh hiệu · trang trí/đồng phục đặc biệt · sự kiện huyền thoại", maxBonus: 50 },
];
/** Bonus tốc độ nền theo cấp: nội suy mượt trong từng băng, Lv99 = +50%. */
export function levelSpeedBonus(level: number): number {
  const lv = Math.max(1, Math.min(99, level));
  if (lv >= 99) return 50;
  const band = OWNER_ROADMAP.find((b) => lv >= b.minLevel && lv <= b.maxLevel) ?? OWNER_ROADMAP[0]!;
  const prevMax = OWNER_ROADMAP[OWNER_ROADMAP.indexOf(band) - 1]?.maxBonus ?? 0;
  const span = Math.max(1, band.maxLevel - band.minLevel + 1);
  const frac = (lv - band.minLevel + 1) / span;
  return Math.round((prevMax + (band.maxBonus - prevMax) * frac) * 10) / 10;
}
/** Số bếp nền theo cấp (chưa cộng VIP). */
export function baseStoves(level: number): number {
  return level >= 50 ? 4 : level >= 30 ? 3 : level >= 10 ? 2 : 1;
}

export type VipPlanId = "free" | "dong" | "bac" | "vang" | "kimcuong";
export interface VipPlan {
  id: VipPlanId; name: string; trayChoices: number[];
  cook: number; serve: number; patience: number; tip: number; combo: number;
  extraStoves: number; perks: string;
}
export const VIP_PLANS: VipPlan[] = [
  { id: "free", name: "Miễn phí", trayChoices: [3], cook: 0, serve: 0, patience: 0, tip: 0, combo: 0, extraStoves: 0,
    perks: "Khay cố định 3 phần ở mọi cấp · lên được Lv99 · mở mọi món/bản đồ/phòng VIP/cốt truyện · nhân viên tự bưng cơ bản" },
  { id: "dong", name: "VIP Đồng", trayChoices: [4, 5], cook: 10, serve: 10, patience: 5, tip: 0, combo: 0, extraStoves: 1,
    perks: "Chọn khay 4 hoặc 5 · nấu +10% · phục vụ +10% · kiên nhẫn +5% · +1 bếp" },
  { id: "bac", name: "VIP Bạc", trayChoices: [5, 6], cook: 20, serve: 20, patience: 10, tip: 0, combo: 10, extraStoves: 1,
    perks: "Chọn khay 5 hoặc 6 · nấu/phục vụ +20% · kiên nhẫn +10% · combo +10% · +1 bếp · nhân viên tự bưng món chín" },
  { id: "vang", name: "VIP Vàng", trayChoices: [6, 8], cook: 30, serve: 35, patience: 15, tip: 10, combo: 10, extraStoves: 2,
    perks: "Chọn khay 6 hoặc 8 · nấu +30% · phục vụ +35% · kiên nhẫn +15% · boa +10% · +2 bếp · ưu tiên đơn khẩn tự động" },
  { id: "kimcuong", name: "VIP Kim Cương", trayChoices: [8, 10], cook: 45, serve: 50, patience: 20, tip: 20, combo: 15, extraStoves: 3,
    perks: "Chọn khay 8 hoặc 10 · nấu +45% · phục vụ +50% · kiên nhẫn +20% · boa +20% · +3 bếp · tự nấu món thiếu · tự bưng món chín · gợi ý thứ tự phục vụ tối ưu · huy hiệu/khung tên/đồng phục/trang trí VIP" },
];
export const vipPlanOf = (id: string | null | undefined): VipPlan =>
  VIP_PLANS.find((p) => p.id === id) ?? VIP_PLANS[0]!;

export interface Quest { id: string; title: string; desc: string; reward: string; }
export const QUESTS: Quest[] = [
  { id: "q1", title: "Buổi tối đầu tiên", desc: "Phục vụ thành công 5 món trong ca đêm đầu tiên.", reward: "+60 XP" },
  { id: "q2", title: "Đi chợ sớm", desc: "Mua nguyên liệu ở chợ 1 lần.", reward: "+40 XP" },
  { id: "q3", title: "Sổ nợ của Linh", desc: "Gặp Linh để kiểm tra sổ nợ quán.", reward: "Sổ ghi order" },
  { id: "q4", title: "Đèn pin của Tuấn", desc: "Nhờ Tuấn sửa điện / mượn đèn pin.", reward: "Đèn pin" },
  { id: "q5", title: "Khách quen quay lại", desc: "Đạt uy tín 30.", reward: "+120k" },
  { id: "q6", title: "Nước chấm bà Tám", desc: "Học nước chấm nguyên bản từ bà Tám (Lv5).", reward: "+150 XP" },
  { id: "q7", title: "Dây đèn vàng", desc: "Trang trí quán khi đạt Lv7 (gặp Linh).", reward: "Dây đèn vàng" },
  { id: "q8", title: "Nhậu văn minh", desc: "Đạt 5 điểm nhậu văn minh (mời nước / gọi xe).", reward: "Bình nước lọc lớn" },
  { id: "q9", title: "Đối mặt Khang", desc: "Nghe đề nghị mua lại mặt bằng của Khang.", reward: "+200 XP" },
  { id: "q10", title: "Tiệc lớn & trang công thức", desc: "Đạt Lv10 và phục vụ tổng cộng 120 món.", reward: "Trang công thức thất lạc + Dao Nhật" },
  { id: "q11", title: "Quán ốc ổn định", desc: "Đạt Level 10 — quán vỉa hè đứng vững.", reward: "Thưởng cột mốc + mở hạng Quán ốc" },
  { id: "q12", title: "Bóng mát sân vườn", desc: "Đạt Level 20 — mở quán sân vườn.", reward: "Thưởng cột mốc + thêm bàn & nhân viên" },
  { id: "q13", title: "Nhà hàng gia đình", desc: "Đạt Level 30 — hương vị Cần Thơ, Đà Lạt.", reward: "Thưởng cột mốc + món vùng miền" },
  { id: "q14", title: "Đặc sản ba miền", desc: "Đạt Level 40 — hải sản Đà Nẵng, món Huế.", reward: "Thưởng cột mốc + bể hải sản" },
  { id: "q15", title: "Nhà hàng lớn Hà Nội", desc: "Đạt Level 50 — khách VIP và tiệc lớn.", reward: "Thưởng cột mốc + phòng VIP" },
  { id: "q16", title: "Chi nhánh đầu tiên", desc: "Đạt Level 60 — mở 2–3 chi nhánh, có thu nhập thụ động.", reward: "Thưởng cột mốc + thu nhập chi nhánh" },
  { id: "q17", title: "Chuỗi khu vực", desc: "Đạt Level 70 — phủ nhiều tỉnh thành.", reward: "Thưởng cột mốc + xe lạnh nguyên liệu" },
  { id: "q18", title: "Chuỗi toàn quốc", desc: "Đạt Level 80 — thương hiệu khắp Việt Nam.", reward: "Thưởng cột mốc lớn" },
  { id: "q19", title: "Bếp trung tâm & nhượng quyền", desc: "Đạt Level 90 — vận hành như tập đoàn F&B.", reward: "Thưởng cột mốc rất lớn" },
  { id: "q20", title: "Huyền thoại Lv99", desc: "Đạt Level 99 — đế chế quán nhậu Chú Ba.", reward: "Biển vàng đế chế + kết thúc huyền thoại" },
  { id: "q21", title: "Khách quen của quán", desc: "Nhập vai khách nhậu và hoàn thành 5 lượt ghé quán.", reward: "+300 XP, công thức kỷ niệm" },
  { id: "q22", title: "Nhậu văn minh bền bỉ", desc: "Đạt 50 điểm nhậu văn minh.", reward: "+500 XP" },
];

export const HOMETOWNS = [
  { id: "saigon", name: "Sài Gòn", trait: "+giao tiếp, khách kiên nhẫn hơn" },
  { id: "mientay", name: "Miền Tây", trait: "+nấu lẩu/món đồng quê nhanh hơn" },
  { id: "mientrung", name: "Miền Trung", trait: "tiết kiệm nguyên liệu" },
  { id: "mienbac", name: "Miền Bắc", trait: "mặc cả, mua nguyên liệu rẻ hơn" },
] as const;

export const CUSTOMER_NAMES = ["Anh Tư", "Chị Lan", "Bác Năm", "Nhóm bạn học", "Anh shipper", "Cô giáo Hằng", "Chú xe ôm", "Cặp đôi trẻ", "Anh thợ hồ", "Chị bán vé số", "Nhóm đồng nghiệp", "Ông Sáu"];
export const CUSTOMER_LINES = ["Em ơi, cho anh thêm đá!", "Món này giống hồi xưa nè.", "Ngồi vỉa hè mát ghê.", "Chú Ba đâu rồi con?", "Ăn xong nhớ gọi xe về nha.", "Quán nay đông vui quá!"];

export interface Character { name: string; gender: "nam" | "nu"; hair: number; skin: number; outfit: number; hometown: string; }

/* ================= Vai khách nhậu: túi đồ, tạp hoá, bạn nhậu =================
 * Tách hẳn khỏi vai chủ quán: ví khách riêng, túi đồ riêng, nhiệm vụ riêng,
 * điểm thân thiết riêng. Vật phẩm chủ quán (ITEMS) không bao giờ hiện ở vai
 * khách và ngược lại. */
export type GuestItemCategory =
  | "Đồ dùng cá nhân" | "Đồ bàn nhậu" | "Xã hội & quà tặng"
  | "Trò chơi" | "Tiện ích & an toàn" | "Kỷ niệm & sưu tầm" | "Đồ nghề đi làm";
export type GuestItemUse =
  | "self" | "share" | "gift" | "party" | "game" | "safe" | "photo" | "karaoke" | "coupon";
export interface GuestItem {
  id: string; name: string; category: GuestItemCategory; rarity: Rarity;
  price: number; icon: string; desc: string; use: GuestItemUse;
  /** Điểm thân thiết khi tặng/chia sẻ; điểm văn minh khi dùng đồ an toàn. */
  friendship?: number; civil?: number; loyalty?: number;
  /** Hiếm: tạp hoá chỉ bán ít, xoay theo ngày. */
  limited?: boolean;
}
export const GUEST_BAG_CAPACITY = 40;
export const GUEST_ITEMS: GuestItem[] = [
  // Đồ dùng cá nhân
  { id: "g-tissue", name: "Khăn giấy bỏ túi", category: "Đồ dùng cá nhân", rarity: "Thường", price: 8, icon: "🧻", desc: "Lau tay, lau bàn, cứu nguy mọi tình huống.", use: "self" },
  { id: "g-mint", name: "Kẹo bạc hà", category: "Đồ dùng cá nhân", rarity: "Thường", price: 10, icon: "🍬", desc: "Thơm miệng sau bữa nhậu, mời cả bàn.", use: "share", friendship: 1 },
  { id: "g-water", name: "Nước suối 500ml", category: "Đồ dùng cá nhân", rarity: "Thường", price: 10, icon: "💧", desc: "Uống xen kẽ cho tỉnh táo.", use: "self", civil: 1 },
  { id: "g-tea-bottle", name: "Trà đá đóng chai", category: "Đồ dùng cá nhân", rarity: "Thường", price: 15, icon: "🧋", desc: "Trà đá mang theo, mát lạnh.", use: "share", friendship: 1 },
  { id: "g-fan", name: "Quạt tay giấy", category: "Đồ dùng cá nhân", rarity: "Thường", price: 20, icon: "🪭", desc: "Quạt mát cho mình và người bên cạnh.", use: "self" },
  { id: "g-powerbank", name: "Sạc dự phòng 10.000mAh", category: "Đồ dùng cá nhân", rarity: "Khá", price: 180, icon: "🔋", desc: "Cứu điện thoại cả bàn, ai cũng quý.", use: "share", friendship: 2 },
  { id: "g-raincoat", name: "Áo mưa tiện lợi", category: "Đồ dùng cá nhân", rarity: "Thường", price: 25, icon: "🌧️", desc: "Mưa Sài Gòn bất chợt không lo.", use: "self" },
  { id: "g-sanitizer", name: "Nước rửa tay khô", category: "Đồ dùng cá nhân", rarity: "Thường", price: 30, icon: "🧴", desc: "Sạch tay trước khi bốc mồi.", use: "share", friendship: 1 },
  // Đồ bàn nhậu
  { id: "g-peanut-pack", name: "Đậu phộng rang gói", category: "Đồ bàn nhậu", rarity: "Thường", price: 20, icon: "🥜", desc: "Đổ ra đĩa, cả bàn nhâm nhi.", use: "share", friendship: 1 },
  { id: "g-dried-chicken", name: "Khô gà lá chanh", category: "Đồ bàn nhậu", rarity: "Khá", price: 65, icon: "🍗", desc: "Mồi bén mang từ tạp hoá qua.", use: "share", friendship: 2 },
  { id: "g-rice-paper", name: "Bánh tráng trộn", category: "Đồ bàn nhậu", rarity: "Thường", price: 25, icon: "🌯", desc: "Chua cay mặn ngọt, ăn là ghiền.", use: "share", friendship: 1 },
  { id: "g-fruit", name: "Trái cây gọt sẵn", category: "Đồ bàn nhậu", rarity: "Khá", price: 55, icon: "🍉", desc: "Dưa hấu, ổi, xoài — giải ngấy cực tốt.", use: "share", friendship: 2, civil: 1 },
  { id: "g-own-glass", name: "Ly riêng khắc tên", category: "Đồ bàn nhậu", rarity: "Hiếm", price: 120, icon: "🥛", desc: "Ly của riêng bạn, quán giữ hộ trên kệ.", use: "self", loyalty: 5, limited: true },
  { id: "g-chopsticks", name: "Đũa riêng hộp gỗ", category: "Đồ bàn nhậu", rarity: "Khá", price: 45, icon: "🥢", desc: "Đũa cá nhân, vệ sinh và phong cách.", use: "self" },
  { id: "g-opener", name: "Đồ mở bia hình cá", category: "Đồ bàn nhậu", rarity: "Thường", price: 35, icon: "🐟", desc: "Mở nắp chai cho cả bàn, không cần gọi nhân viên.", use: "share", friendship: 1 },
  // Xã hội & quà tặng
  { id: "g-flower", name: "Bó hoa tươi", category: "Xã hội & quà tặng", rarity: "Khá", price: 90, icon: "💐", desc: "Tặng bạn nhậu hoặc chủ quán, ai cũng cười.", use: "gift", friendship: 4 },
  { id: "g-cake", name: "Bánh sinh nhật mini", category: "Xã hội & quà tặng", rarity: "Hiếm", price: 220, icon: "🎂", desc: "Thắp nến tại bàn, cả quán hát chúc mừng.", use: "party", friendship: 5, limited: true },
  { id: "g-confetti", name: "Pháo giấy tiệc", category: "Xã hội & quà tặng", rarity: "Khá", price: 40, icon: "🎉", desc: "Bắn pháo giấy, bàn bên cũng reo hò.", use: "party", friendship: 2 },
  { id: "g-card", name: "Thiệp viết tay", category: "Xã hội & quà tặng", rarity: "Thường", price: 15, icon: "💌", desc: "Vài dòng chân thành hơn ngàn lời nói.", use: "gift", friendship: 3 },
  { id: "g-gift-owner", name: "Quà cho chủ quán", category: "Xã hội & quà tặng", rarity: "Hiếm", price: 150, icon: "🎁", desc: "Hộp trà ngon tặng chú Ba, quán nhớ ơn khách quen.", use: "gift", friendship: 5, loyalty: 8, limited: true },
  { id: "g-lucky-money", name: "Bao lì xì may mắn", category: "Xã hội & quà tặng", rarity: "Khá", price: 50, icon: "🧧", desc: "Lì xì nhân viên phục vụ, lấy hên cả tối.", use: "gift", friendship: 3, loyalty: 4 },
  // Trò chơi
  { id: "g-cards", name: "Bộ bài tây", category: "Trò chơi", rarity: "Thường", price: 30, icon: "🃏", desc: "Tiến lên, phỏm — thua thì uống trà đá.", use: "game", friendship: 2 },
  { id: "g-dice", name: "Cặp xúc xắc", category: "Trò chơi", rarity: "Thường", price: 20, icon: "🎲", desc: "Đổ xí ngầu chọn người gọi món tiếp.", use: "game", friendship: 2 },
  { id: "g-spin-bottle", name: "Chai quay thách đố", category: "Trò chơi", rarity: "Khá", price: 35, icon: "🍾", desc: "Quay chai, trúng ai người đó kể chuyện vui.", use: "game", friendship: 2 },
  { id: "g-mic", name: "Mic karaoke không dây", category: "Trò chơi", rarity: "Hiếm", price: 260, icon: "🎤", desc: "Mic riêng của bạn: hát karaoke cùng loa kẹo kéo, cộng điểm trình diễn.", use: "karaoke", limited: true },
  { id: "g-speaker-mini", name: "Loa mini Bluetooth", category: "Trò chơi", rarity: "Hiếm", price: 320, icon: "🔊", desc: "Loa kẹo kéo mini của riêng bạn: mở karaoke mọi lúc, LED nháy theo nhịp.", use: "karaoke", limited: true },
  { id: "g-speaker-battery", name: "Pin loa dự phòng", category: "Trò chơi", rarity: "Khá", price: 80, icon: "🪫", desc: "Pin đầy cho loa, hát thêm vài bài nữa.", use: "karaoke" },
  { id: "g-led-strip", name: "Dây đèn LED bàn nhậu", category: "Trò chơi", rarity: "Khá", price: 95, icon: "💡", desc: "Đèn LED đổi màu quanh bàn, không khí lên hẳn.", use: "party", friendship: 2 },
  // Tiện ích & an toàn
  { id: "g-ride-voucher", name: "Voucher gọi xe về", category: "Tiện ích & an toàn", rarity: "Khá", price: 60, icon: "🚕", desc: "Đã uống là gọi xe. An toàn cho mình và mọi người.", use: "safe", civil: 3 },
  { id: "g-parking-card", name: "Thẻ gửi xe tháng", category: "Tiện ích & an toàn", rarity: "Khá", price: 100, icon: "🅿️", desc: "Gửi xe gọn gàng, không lo mất vé.", use: "self", loyalty: 3 },
  { id: "g-driver-badge", name: "Huy hiệu tài xế tỉnh táo", category: "Tiện ích & an toàn", rarity: "Hiếm", price: 70, icon: "🏅", desc: "Đeo huy hiệu: hôm nay bạn là người đưa cả nhóm về an toàn.", use: "safe", civil: 4, loyalty: 6, limited: true },
  { id: "g-coupon", name: "Coupon giảm 20k", category: "Tiện ích & an toàn", rarity: "Khá", price: 30, icon: "🎟️", desc: "Giảm 20k hóa đơn bàn của bạn.", use: "coupon" },
  { id: "g-vip-ticket", name: "Vé bàn VIP một tối", category: "Tiện ích & an toàn", rarity: "Anh hùng", price: 400, icon: "🥂", desc: "Bàn đẹp nhất quán, phục vụ ưu tiên một tối.", use: "self", loyalty: 15, limited: true },
  // Kỷ niệm & sưu tầm
  { id: "g-camera", name: "Máy ảnh lấy liền", category: "Kỷ niệm & sưu tầm", rarity: "Hiếm", price: 350, icon: "📸", desc: "Chụp ảnh nhóm tại bàn, in ra dán sổ lưu niệm.", use: "photo", friendship: 3, limited: true },
  { id: "g-album", name: "Sổ lưu niệm quán", category: "Kỷ niệm & sưu tầm", rarity: "Khá", price: 85, icon: "📔", desc: "Dán ảnh, ghi lại những tối đáng nhớ.", use: "photo", loyalty: 4 },
  { id: "g-stamp", name: "Tem sưu tầm của quán", category: "Kỷ niệm & sưu tầm", rarity: "Hiếm", price: 45, icon: "🏷️", desc: "Tem kỷ niệm chỉ khách quen mới có.", use: "self", loyalty: 6, limited: true },
  { id: "g-group-photo", name: "Khung ảnh nhóm", category: "Kỷ niệm & sưu tầm", rarity: "Khá", price: 75, icon: "🖼️", desc: "Đóng khung ảnh cả nhóm, treo ở góc khách quen.", use: "photo", friendship: 3, loyalty: 5 },
  // Đồ nghề đi làm (mở việc tốt hơn, không phải vật phẩm chủ quán)
  { id: "g-helmet", name: "Mũ bảo hiểm đạt chuẩn", category: "Đồ nghề đi làm", rarity: "Khá", price: 120, icon: "🪖", desc: "Bắt buộc khi giao hàng/chở khách. An toàn là trên hết.", use: "safe", civil: 1 },
  { id: "g-delivery-box", name: "Thùng giao hàng giữ nhiệt", category: "Đồ nghề đi làm", rarity: "Khá", price: 160, icon: "🧰", desc: "Giữ món nóng, giao nhanh, khách boa nhiều hơn.", use: "self" },
  { id: "g-work-gloves", name: "Găng tay lao động", category: "Đồ nghề đi làm", rarity: "Thường", price: 35, icon: "🧤", desc: "Khuân hàng, dọn phố, phụ chợ không lo trầy tay.", use: "self" },
  { id: "g-reflective-vest", name: "Áo phản quang", category: "Đồ nghề đi làm", rarity: "Thường", price: 45, icon: "🦺", desc: "Trông xe, điều tiết giao thông buổi tối an toàn.", use: "safe", civil: 1 },
  { id: "g-toolkit", name: "Bộ dụng cụ sửa chữa", category: "Đồ nghề đi làm", rarity: "Hiếm", price: 280, icon: "🛠️", desc: "Sửa loa karaoke, xe máy, điện nước nhẹ.", use: "self", limited: true },
  { id: "g-work-shirt", name: "Áo đồng phục đi làm", category: "Đồ nghề đi làm", rarity: "Khá", price: 90, icon: "👕", desc: "Gọn gàng chuyên nghiệp: phát tờ rơi, MC, hướng dẫn khách.", use: "self" },
  { id: "g-rain-boots", name: "Ủng đi mưa", category: "Đồ nghề đi làm", rarity: "Thường", price: 55, icon: "🥾", desc: "Dọn phố sau mưa, giao hàng ngày ngập.", use: "self" },
];
export const guestItemById = (id: string) => GUEST_ITEMS.find((i) => i.id === id);
export const GUEST_ITEM_CATEGORIES: GuestItemCategory[] = [
  "Đồ dùng cá nhân", "Đồ bàn nhậu", "Xã hội & quà tặng",
  "Trò chơi", "Tiện ích & an toàn", "Kỷ niệm & sưu tầm", "Đồ nghề đi làm",
];

/** Danh hiệu khách quen theo điểm thân thiết/loyalty của vai khách. */
export const GUEST_TITLES: Array<{ minLoyalty: number; title: string }> = [
  { minLoyalty: 0, title: "Khách ghé thử" },
  { minLoyalty: 30, title: "Khách quen mặt" },
  { minLoyalty: 80, title: "Khách ruột của quán" },
  { minLoyalty: 160, title: "Bạn thân của chú Ba" },
  { minLoyalty: 300, title: "Huyền thoại bàn nhựa" },
];
export function guestTitle(loyalty: number): string {
  let title = GUEST_TITLES[0]?.title ?? "Khách ghé thử";
  for (const t of GUEST_TITLES) if (loyalty >= t.minLoyalty) title = t.title;
  return title;
}

/** Bạn nhậu NPC gọi được tới bàn (vai khách). */
export interface Buddy {
  id: string; name: string; personality: string; favDish: string; favDrink: string;
  nonAlcoholic: boolean; color: string; gender: "nam" | "nu";
  distanceKm: number; etaMin: number; unlockVisits: number;
  acceptLine: string; declineLine: string; arriveLine: string; chatLines: string[];
  /** Ngày sinh nhật trong lịch game (1–30, theo vòng ngày chơi). */
  birthdayDay: number;
  allergy: string;
  storyQuest: string;
  storyGoal: number; // mốc thân thiết để mở kỷ niệm
  memory: string;
}
export const BUDDIES: Buddy[] = [
  { id: "b-tuan", name: "Tuấn shipper", personality: "Vui tính, kể chuyện đường phố", favDish: "Ốc xào me", favDrink: "Trà đá", nonAlcoholic: true, color: "#1e7fd9", gender: "nam", distanceKm: 1.2, etaMin: 6, unlockVisits: 0,
    acceptLine: "“Ok luôn! Tao giao nốt đơn này rồi phóng qua. Giữ ghế cạnh mày nha!”",
    declineLine: "“Hôm nay đơn dồn quá, tao kẹt rồi. Mai tao qua bù, hứa luôn!”",
    arriveLine: "“Tới rồi nè! Đường kẹt mà tao lách hẻm thần tốc luôn.”",
    chatLines: ["Hôm nay giao hàng gặp khách dễ thương lắm…", "Quán này là trạm nạp pin của tao đó."] , birthdayDay: 12, allergy: "Không ăn cay nhiều", storyQuest: "Nghe Tuấn kể 3 chuyện đường phố (thân thiết 30)", storyGoal: 30, memory: "Tuấn tặng bạn chiếc móc khóa xe máy kỷ niệm."},
  { id: "b-lan", name: "Chị Lan kế toán", personality: "Chu đáo, hay chia bill công bằng", favDish: "Đậu hũ chiên sả", favDrink: "Nước ngọt", nonAlcoholic: true, color: "#c9749b", gender: "nu", distanceKm: 2.4, etaMin: 10, unlockVisits: 0,
    acceptLine: "“Được, chị qua liền. Nhớ gọi thêm đậu hũ chiên sả cho chị nhé!”",
    declineLine: "“Chị đang chốt sổ cuối tháng, hôm nay không đi được rồi em.”",
    arriveLine: "“Chị tới rồi! Ai chưa gọi nước thì chị gọi một vòng nước ngọt.”",
    chatLines: ["Chia bill cứ để chị tính, công bằng từng nghìn.", "Cuối tuần này mình tổ chức sinh nhật cho bé nhà chị ở đây nhé?"] , birthdayDay: 5, allergy: "Dị ứng hải sản", storyQuest: "Nhờ chị Lan chia bill 2 lần (thân thiết 30)", storyGoal: 30, memory: "Chị Lan dạy bạn cách quản lý chi tiêu bàn nhậu."},
  { id: "b-hung", name: "Hùng cơ khí", personality: "Thẳng thắn, mê karaoke", favDish: "Khô mực nướng", favDrink: "Bia hơi", nonAlcoholic: false, color: "#d9a03c", gender: "nam", distanceKm: 3.1, etaMin: 12, unlockVisits: 1,
    acceptLine: "“Đi chứ! Tao mang theo giọng ca vàng đây, chuẩn bị loa đi!”",
    declineLine: "“Xưởng đang sửa gấp con xe, tao chưa dứt ra được.”",
    arriveLine: "“Hùng tới rồi! Cho tao ly bia hơi, rồi lên bài karaoke luôn!”",
    chatLines: ["Bài tủ của tao là bài về quê hương, hát là cả bàn im lặng.", "Xe ai hư cứ hú tao, sửa giá bạn bè."] , birthdayDay: 21, allergy: "Không dị ứng", storyQuest: "Song ca karaoke với Hùng (thân thiết 40)", storyGoal: 40, memory: "Hùng khắc tên bạn lên chiếc mic kỷ niệm của quán."},
  { id: "b-mai", name: "Mai sinh viên", personality: "Năng động, thích chụp ảnh nhóm", favDish: "Bánh tráng trộn", favDrink: "Trà đá", nonAlcoholic: true, color: "#3ecf6e", gender: "nu", distanceKm: 0.8, etaMin: 5, unlockVisits: 1,
    acceptLine: "“Đi liền đi liền! Em mang máy ảnh qua chụp cả nhóm nha!”",
    declineLine: "“Em đang ôn thi, tối nay phải ở nhà rồi. Chụp ảnh gửi em xem với!”",
    arriveLine: "“Em tới rồi! Cả nhóm cười lên, em chụp một tấm kỷ niệm nè!”",
    chatLines: ["Quán này lên hình đẹp ghê, đèn vàng ấm lắm.", "Tuần sau nhóm em thi xong, mình làm bữa lớn nhé!"] , birthdayDay: 9, allergy: "Không uống đồ có cồn", storyQuest: "Chụp ảnh nhóm cùng Mai (thân thiết 30)", storyGoal: 30, memory: "Mai in tặng bạn tấm ảnh nhóm đẹp nhất."},
  { id: "b-nam", name: "Bác Năm", personality: "Khách quen 20 năm, kể chuyện xưa", favDish: "Khô mực nướng", favDrink: "Trà đá", nonAlcoholic: true, color: "#31556e", gender: "nam", distanceKm: 0.5, etaMin: 4, unlockVisits: 2,
    acceptLine: "“Bác qua liền, bàn quen của bác mà. Pha sẵn ly trà đá nhé con.”",
    declineLine: "“Tối nay bác hơi mệt, để mai bác ghé. Nhớ uống nước lọc nghe con.”",
    arriveLine: "“Bác tới rồi. Ngồi bàn này là nhớ hồi quán còn hai cái bàn nhựa…”",
    chatLines: ["Hồi đó chú Ba cho bác ghi sổ cả tháng trời.", "Uống vừa thôi con, về sớm cho nhà yên tâm."] , birthdayDay: 2, allergy: "Ăn nhạt, ít muối", storyQuest: "Nghe chuyện quán xưa của bác Năm (thân thiết 40)", storyGoal: 40, memory: "Bác Năm kể bí mật chiếc bàn đầu tiên của chú Ba."},
  { id: "b-thao", name: "Thảo điều dưỡng", personality: "Nhẹ nhàng, nhắc uống có trách nhiệm", favDish: "Lẩu Thái mini", favDrink: "Nước lọc", nonAlcoholic: true, color: "#2ee6c8", gender: "nu", distanceKm: 4.2, etaMin: 15, unlockVisits: 2,
    acceptLine: "“Mình tan ca rồi, qua ngay. Mình lái xe nên chỉ uống nước lọc thôi nhé.”",
    declineLine: "“Mình trực đêm nay rồi, hẹn buổi khác nhé. Nhớ gọi xe về đó!”",
    arriveLine: "“Mình tới rồi! Ai uống bia thì lát mình gọi xe giúp, yên tâm.”",
    chatLines: ["Uống xen kẽ nước lọc là sáng mai vẫn khỏe re.", "Lẩu ở đây ngon mà không quá cay, hợp với mình."] , birthdayDay: 17, allergy: "Tài xế tỉnh táo, không cồn", storyQuest: "Về nhà an toàn cùng Thảo 2 lần (thân thiết 40)", storyGoal: 40, memory: "Thảo tặng huy hiệu tài xế tỉnh táo thủ công."},
  { id: "b-khoa", name: "Khoa nhạc công", personality: "Đàn hát, hay song ca", favDish: "Cánh gà nướng", favDrink: "Bia hơi", nonAlcoholic: false, color: "#6d5bb0", gender: "nam", distanceKm: 2.9, etaMin: 11, unlockVisits: 3,
    acceptLine: "“Qua liền! Tao mang đàn theo, tối nay song ca một bài nhé.”",
    declineLine: "“Tao đang diễn ở quán cà phê rồi, khuya mới xong.”",
    arriveLine: "“Khoa đây! Lên nhạc đi, tao đệm cho cả bàn hát.”",
    chatLines: ["Hát không cần hay, cần vui và đúng nhịp.", "Bài này tao viết tặng quán mình đó."] , birthdayDay: 26, allergy: "Không dị ứng", storyQuest: "Hát bài Khoa sáng tác tặng quán (thân thiết 50)", storyGoal: 50, memory: "Khoa viết tặng bạn một đoạn điệp khúc riêng."},
  { id: "b-chi-sau", name: "Cô Sáu tạp hoá", personality: "Chủ tạp hoá đối diện, hào phóng", favDish: "Đậu phộng rang", favDrink: "Trà đá", nonAlcoholic: true, color: "#ff8a3c", gender: "nu", distanceKm: 0.1, etaMin: 2, unlockVisits: 3,
    acceptLine: "“Cô đóng cửa tiệm rồi qua liền, ngay đối diện mà con!”",
    declineLine: "“Cô còn trông tiệm, khách mua đồ khuya nhiều lắm con.”",
    arriveLine: "“Cô qua rồi nè! Cô mang theo ít trái cây tráng miệng cho cả bàn.”",
    chatLines: ["Tiệm cô cái gì cũng có, thiếu gì cứ qua lấy.", "Khách quen của quán là khách quen của cô luôn."] , birthdayDay: 14, allergy: "Không dị ứng", storyQuest: "Mua đồ tạp hoá ủng hộ cô Sáu (thân thiết 30)", storyGoal: 30, memory: "Cô Sáu để dành cho bạn món hiếm mỗi khi hàng về."},
];

/** Nhiệm vụ riêng của vai khách — thưởng vật phẩm/coupon/danh hiệu khách. */
export interface GuestQuest { id: string; title: string; desc: string; reward: string; counter: keyof GuestCounters; goal: number; }
export interface GuestCounters {
  groceryBuys: number; giftsGiven: number; buddiesCalled: number; photosTaken: number;
  safeRides: number; itemsUsed: number; karaokeSongs: number; sharedItems: number;
  /** Vé số mô phỏng đã mua từ cô Tư (tutorial lần đầu). */
  lotteryTickets?: number;
}
export const GUEST_QUESTS: GuestQuest[] = [
  { id: "gq1", title: "Qua tạp hoá đối diện", desc: "Mua đồ ở tạp hoá Cô Sáu 3 lần.", reward: "Coupon giảm 20k", counter: "groceryBuys", goal: 3 },
  { id: "gq2", title: "Gọi bạn tới nhậu", desc: "Gọi bạn nhậu tới bàn thành công 3 lần.", reward: "Bộ bài tây + danh hiệu", counter: "buddiesCalled", goal: 3 },
  { id: "gq3", title: "Chia sẻ là vui", desc: "Chia sẻ đồ cho cả bàn 5 lần.", reward: "Khô gà lá chanh", counter: "sharedItems", goal: 5 },
  { id: "gq4", title: "Tấm lòng khách quen", desc: "Tặng quà 3 lần.", reward: "Tem sưu tầm của quán", counter: "giftsGiven", goal: 3 },
  { id: "gq5", title: "Ảnh nhóm kỷ niệm", desc: "Chụp ảnh nhóm tại bàn 2 lần.", reward: "Khung ảnh nhóm", counter: "photosTaken", goal: 2 },
  { id: "gq6", title: "Về nhà an toàn", desc: "Gọi xe về an toàn 3 lần.", reward: "Huy hiệu tài xế tỉnh táo", counter: "safeRides", goal: 3 },
  { id: "gq7", title: "Giọng ca bàn nhựa", desc: "Hát karaoke cùng loa kẹo kéo 3 bài.", reward: "Dây đèn LED bàn nhậu", counter: "karaokeSongs", goal: 3 },
  { id: "gq8", title: "Túi đồ đầy đủ", desc: "Dùng vật phẩm khách 10 lần.", reward: "Voucher gọi xe về", counter: "itemsUsed", goal: 10 },
];

/** Bài karaoke gốc của quán (lời tự sáng tác, không dùng nhạc có bản quyền). */
export interface KaraokeSong { id: string; title: string; mood: string; tempo: number; lines: string[]; }
export const KARAOKE_SONGS: KaraokeSong[] = [
  { id: "ks1", title: "Bàn nhựa đêm nay", mood: "Vui nhộn", tempo: 112, lines: [
    "Bàn nhựa xanh, ghế đỏ thân quen", "Đèn vàng sáng, phố đêm lên đèn",
    "Bạn bè tới, nâng ly trà đá", "Chuyện vui kể mãi chẳng muốn về nhà"] },
  { id: "ks2", title: "Quê hương trong ly trà", mood: "Trữ tình", tempo: 84, lines: [
    "Chiều quê khói bếp bay xa", "Mẹ ngồi đợi trước hiên nhà",
    "Ly trà đá giữa phố đông người", "Nhớ quê, lòng bỗng mỉm cười"] },
  { id: "ks3", title: "Dô một tiếng cho đời vui", mood: "Sôi động", tempo: 124, lines: [
    "Dô một tiếng, xua tan mệt mỏi", "Bạn bên ta, đời thêm phơi phới",
    "Ăn món ngon, kể chuyện đường dài", "Về nhà an toàn, mai lại gặp nhau"] },
  { id: "ks4", title: "Sài Gòn không ngủ", mood: "Lãng mạn", tempo: 96, lines: [
    "Phố lên đèn, xe qua như nước", "Tiếng rao đêm vọng cuối con đường",
    "Ngồi vỉa hè nghe gió mát lành", "Sài Gòn ơi, thương quá là thương"] },
];

export interface CustomerStats {
  visits: number; spent: number; reviews: number; civilChoices: number;
  recipes: string[]; eventsDone: number; chatsDone: number;
  /** Ví riêng của vai khách (nghìn đồng), tách khỏi tiền quán của chủ quán. */
  wallet: number;
  /** Điểm khách quen (loyalty) — chỉ vai khách. */
  loyalty: number;
  /** Túi đồ khách: guestItemId -> số lượng. */
  bag: Record<string, number>;
  /** Thân thiết theo NPC/bạn nhậu id (0–100). */
  friendship: Record<string, number>;
  counters: GuestCounters;
  guestQuestsDone: string[];
  photos: string[];
  /** Lịch sử ví khách (mới nhất trước, tối đa 30 dòng). */
  walletHistory: string[];
  /** Sinh nhật của khách (ngày trong lịch game 1–30, 0 = chưa đặt). */
  birthdayDay: number;
  /** Mốc chi tiêu đã nhận thưởng. */
  spendMilestones: number[];
  /** Việc làm kiếm tiền + nợ + năng lượng riêng của vai khách. */
  work: GuestWorkState;
  /** Bối cảnh VIP đã dùng gần nhất. */
  lastVipThemeId?: string;
}
export function defaultGuestCounters(): GuestCounters {
  return { groceryBuys: 0, giftsGiven: 0, buddiesCalled: 0, photosTaken: 0, safeRides: 0, itemsUsed: 0, karaokeSongs: 0, sharedItems: 0, lotteryTickets: 0 };
}
/** Thiết bị karaoke của quán — chỉ chủ quán quản lý, khách chỉ thuê/dùng. */
export interface OwnerKaraoke {
  speakerLevel: number; // 0 chưa có, 1 loa quán, 2 loa kẹo kéo lớn, 3 dàn LED
  rentalPrice: number; // nghìn đồng / lượt hát thuê loa quán
  volumeLimit: number; // 30–100
  curfewHour: number; // giờ ngừng karaoke (21–24, 24 = không giới hạn sớm)
  enabled: boolean;
}
export function defaultOwnerKaraoke(): OwnerKaraoke {
  return { speakerLevel: 1, rentalPrice: 30, volumeLimit: 80, curfewHour: 23, enabled: true };
}

export type UniformThemeId = "classic" | "aodai" | "dress" | "vest" | "vip";
export const UNIFORM_THEMES: Array<{ id: UniformThemeId; name: string; desc: string }> = [
  { id: "classic", name: "Tạp dề truyền thống", desc: "Áo thun + tạp dề kem, thân thiện vỉa hè." },
  { id: "aodai", name: "Áo dài cách tân", desc: "Áo dài ôm vừa, xẻ tà thanh lịch; nam sơ mi gile." },
  { id: "dress", name: "Đầm phục vụ sang", desc: "Đầm ôm vừa phải, thắt eo, giày cao gót; nam vest đen." },
  { id: "vest", name: "Vest lịch lãm", desc: "Nam vest + nơ cổ, nữ đầm đen thắt eo vàng." },
  { id: "vip", name: "VIP đen vàng", desc: "Đồng phục phòng VIP: đen huyền, điểm vàng, bảng tên." },
];

/** Cài đặt vận hành của chủ quán — khách chỉ thấy giá/quy định, không sửa được. */
export interface OwnerSettings {
  uniformTheme: UniformThemeId;
  vipEnabled: boolean;
  vipFeeMul: number; // hệ số giá phòng VIP 0.7–1.6
  vipMinSpend: number; // chi tiêu tối thiểu phòng VIP (nghìn đồng)
  vipStaffName: string;
  noiseRule: string;
  /** Bối cảnh VIP chủ quán mở cho khách (rỗng/thiếu = mở tất cả). */
  vipThemesEnabled?: string[];
  /** Phong cách nhân viên VIP chủ quán cho phép khách chọn. */
  vipServerStyles?: VipServerStyle[];
  /** Chủ quán cho cô Tư vào bán vé số trong quán (false = cô đứng vỉa hè). */
  lotterySellerAllowed?: boolean;
  /** Hoa hồng/ phí chỗ bán cô Tư trả quán (% doanh số vé mô phỏng). */
  lotteryCommissionPct?: number;
}
export function defaultOwnerSettings(): OwnerSettings {
  return {
    uniformTheme: "aodai", vipEnabled: true, vipFeeMul: 1, vipMinSpend: 300,
    vipStaffName: "Ngọc Anh", noiseRule: "Sau 22h giảm âm lượng karaoke, tôn trọng hàng xóm.",
    vipThemesEnabled: VIP_THEMES.map((t) => t.id),
    vipServerStyles: ["nu", "nam"],
    lotterySellerAllowed: true, lotteryCommissionPct: 5,
  };
}

/** Yêu cầu từ vai khách gửi chủ quán; chủ quán phản hồi ở màn hình chủ quán. */
export interface GuestRequest {
  id: string; day: number; kind: "tip" | "rate" | "gift" | "song" | "reserve" | "vip" | "compliment";
  text: string; status: "pending" | "done"; response?: string;
}

/** Hạng phòng VIP riêng tư. */
export interface VipTier {
  id: string; name: string; fee: number; capacity: number; durationMin: number;
  desc: string; perks: string[];
}
export const VIP_TIERS: VipTier[] = [
  { id: "vip-thuong", name: "VIP Thường", fee: 200, capacity: 6, durationMin: 120,
    desc: "Phòng riêng sofa êm, TV karaoke, loa kẹo kéo riêng.",
    perks: ["Phục vụ riêng", "Karaoke + mic", "Phông chụp ảnh"] },
  { id: "vip-sang", name: "VIP Sang", fee: 450, capacity: 8, durationMin: 180,
    desc: "Phòng rộng, đèn LED đổi màu, thực đơn cao cấp, setup sinh nhật.",
    perks: ["Phục vụ riêng ưu tiên", "Setup sự kiện", "Trái cây chào phòng", "Karaoke + song ca"] },
  { id: "vip-chutich", name: "VIP Chủ tịch", fee: 900, capacity: 10, durationMin: 240,
    desc: "Phòng đẹp nhất quán, rèm riêng tư, phục vụ riêng suốt buổi.",
    perks: ["Phục vụ riêng toàn buổi", "Bánh sinh nhật tặng kèm", "Gọi xe về miễn phí", "Ảnh nhóm đóng khung"] },
];

/** Sự kiện tại bàn do khách tổ chức/tham gia. */
export interface TableEvent {
  id: string; name: string; icon: string; cost: number; desc: string;
  reward: string; loyalty: number; friendship: number; civil?: number;
  needItem?: string;
}
export const TABLE_EVENTS: TableEvent[] = [
  { id: "ev-birthday", name: "Sinh nhật tại bàn", icon: "🎂", cost: 120, desc: "Trang trí bóng, thắp nến, cả quán hát chúc mừng.", reward: "+loyalty, +thân thiết", loyalty: 12, friendship: 4, needItem: "g-cake" },
  { id: "ev-reunion", name: "Họp lớp / hội ngộ", icon: "🎓", cost: 80, desc: "Bạn cũ gặp lại, kể chuyện xưa, chụp ảnh nhóm.", reward: "+loyalty, ảnh kỷ niệm", loyalty: 10, friendship: 3 },
  { id: "ev-yearend", name: "Tất niên cuối năm", icon: "🧧", cost: 200, desc: "Bữa tiệc tổng kết năm, lì xì nhân viên, pháo giấy.", reward: "+loyalty lớn", loyalty: 18, friendship: 5, needItem: "g-confetti" },
  { id: "ev-football", name: "Xem bóng đá", icon: "⚽", cost: 0, desc: "Cả quán cổ vũ đội nhà, đoán tỉ số nhận coupon.", reward: "Coupon nếu đoán đúng", loyalty: 6, friendship: 2 },
  { id: "ev-rain", name: "Mưa bất chợt", icon: "🌧️", cost: 0, desc: "Mưa Sài Gòn đổ xuống, quán kéo bạt, tặng trà nóng.", reward: "+văn minh khi giúp bàn bên", loyalty: 5, friendship: 2, civil: 2 },
  { id: "ev-blackout", name: "Mất điện", icon: "🕯️", cost: 0, desc: "Điện chập chờn, thắp nến, hát mộc cùng nhau.", reward: "+thân thiết", loyalty: 6, friendship: 3 },
  { id: "ev-mc", name: "MC giao lưu", icon: "🎙️", cost: 50, desc: "MC dẫn trò chơi, bốc thăm bàn may mắn.", reward: "Quà bất ngờ", loyalty: 8, friendship: 2 },
  { id: "ev-lucky", name: "Bàn may mắn", icon: "🍀", cost: 0, desc: "Bàn của bạn được chọn nhận món tặng của bếp.", reward: "Món tặng + loyalty", loyalty: 9, friendship: 2 },
  { id: "ev-karaoke-contest", name: "Thi karaoke", icon: "🏆", cost: 60, desc: "Thi hát cùng các bàn, loa kẹo kéo + LED, chấm điểm.", reward: "Cúp giọng ca bàn nhựa", loyalty: 14, friendship: 4 },
  { id: "ev-surprise", name: "Quà bất ngờ", icon: "🎁", cost: 0, desc: "Chủ quán gửi tặng khách quen một món kỷ niệm.", reward: "Vật phẩm kỷ niệm", loyalty: 10, friendship: 3 },
];
/* ================= Việc làm / nhiệm vụ kiếm tiền của vai khách =================
 * Hết tiền không bao giờ kẹt game: đi làm, bán đồ, vay bạn, ghi sổ nợ quán
 * (không lãi, hạn rõ ràng), đổi loyalty, ăn món nhẹ tiền, ngủ sang ngày mới.
 * Chỉ vai khách thấy bảng việc; chủ quán chỉ thấy tổng hợp thị trường lao động. */
export type GuestSkillKey = "delivery" | "social" | "stamina" | "tech" | "perform" | "drive";
export const GUEST_SKILLS: Array<{ id: GuestSkillKey; name: string; icon: string }> = [
  { id: "delivery", name: "Giao hàng", icon: "🛵" },
  { id: "social", name: "Giao tiếp", icon: "💬" },
  { id: "stamina", name: "Sức bền", icon: "💪" },
  { id: "tech", name: "Kỹ thuật", icon: "🛠️" },
  { id: "perform", name: "Biểu diễn", icon: "🎤" },
  { id: "drive", name: "Lái xe an toàn", icon: "🚕" },
];
export type GuestJobCategory =
  | "Việc nhanh" | "Việc theo ca" | "Nhiệm vụ bạn bè"
  | "Nhiệm vụ khu phố" | "Việc kỹ năng" | "Việc khẩn khi hết tiền";
export const GUEST_JOB_CATEGORIES: GuestJobCategory[] = [
  "Việc nhanh", "Việc theo ca", "Nhiệm vụ bạn bè",
  "Nhiệm vụ khu phố", "Việc kỹ năng", "Việc khẩn khi hết tiền",
];
export type GuestJobMinigame = "timing" | "sequence" | "choice" | "count";
export interface GuestJob {
  id: string; title: string; category: GuestJobCategory;
  cadence: "Hằng ngày" | "Hằng tuần" | "Cốt truyện";
  difficulty: "Dễ" | "Vừa" | "Khó";
  employer: string; npc: string; location: string;
  /** Điểm đến trong thành phố 5 km (tọa độ thế giới) để đặt waypoint. */
  pos: [number, number];
  travelMin: number; timeMin: number; energyCost: number;
  pay: number; tipChance: number; tipMax: number;
  skill: GuestSkillKey; reqSkillLv: number;
  reqItem?: string;
  loyalty: number; friendship?: number; buddyId?: string; civil?: number;
  cooldownDays: number;
  minigame: GuestJobMinigame;
  desc: string; steps: string[];
  /** Việc lái/giao xe: cấm khi đang say. */
  driving?: boolean;
}
export const GUEST_JOBS: GuestJob[] = [
  { id: "job-ice", title: "Giao nước đá cho các quán", category: "Việc khẩn khi hết tiền", cadence: "Hằng ngày", difficulty: "Dễ",
    employer: "Cô Sáu tạp hoá", npc: "Cô Sáu", location: "Tạp hoá Cô Sáu đối diện quán", pos: [0, 12.7],
    travelMin: 3, timeMin: 30, energyCost: 12, pay: 90, tipChance: 0.35, tipMax: 30,
    skill: "stamina", reqSkillLv: 1, loyalty: 2, friendship: 2, buddyId: "b-chi-sau", cooldownDays: 1,
    minigame: "count", desc: "Phụ cô Sáu chất bao đá lên xe, giao quanh khu phố. Việc có ngay khi ví cạn.",
    steps: ["Chất bao đá lên xe", "Giao 3 quán gần", "Nhận tiền công"] },
  { id: "job-shelves", title: "Phụ tạp hoá xếp hàng", category: "Việc khẩn khi hết tiền", cadence: "Hằng ngày", difficulty: "Dễ",
    employer: "Cô Sáu tạp hoá", npc: "Cô Sáu", location: "Tạp hoá Cô Sáu đối diện quán", pos: [0, 12.7],
    travelMin: 3, timeMin: 45, energyCost: 10, pay: 80, tipChance: 0.25, tipMax: 25,
    skill: "social", reqSkillLv: 1, loyalty: 2, friendship: 2, buddyId: "b-chi-sau", cooldownDays: 1,
    minigame: "sequence", desc: "Xếp kẹo, nước, đồ khô lên kệ đúng nhóm, kiểm hạn dùng giúp cô Sáu.",
    steps: ["Nhận thùng hàng", "Xếp đúng kệ theo nhóm", "Cô Sáu kiểm tra"] },
  { id: "job-flyer", title: "Phát tờ rơi khai trương", category: "Việc nhanh", cadence: "Hằng ngày", difficulty: "Dễ",
    employer: "Tiệm trà sữa đầu phố", npc: "Chị chủ tiệm", location: "Ngã tư trước quán", pos: [14, 8],
    travelMin: 5, timeMin: 40, energyCost: 10, pay: 85, tipChance: 0.2, tipMax: 20,
    skill: "social", reqSkillLv: 1, loyalty: 1, cooldownDays: 1,
    minigame: "choice", desc: "Đứng ngã tư mời khách ghé tiệm mới, cười tươi, không chèo kéo.",
    steps: ["Nhận xấp tờ rơi", "Mời khách qua đường", "Báo cáo số tờ đã phát"] },
  { id: "job-parking", title: "Trông xe buổi tối", category: "Việc theo ca", cadence: "Hằng ngày", difficulty: "Dễ",
    employer: "Bãi xe khu phố", npc: "Anh bảo vệ", location: "Bãi xe cạnh quán", pos: [-16, 6],
    travelMin: 4, timeMin: 90, energyCost: 14, pay: 140, tipChance: 0.45, tipMax: 40,
    skill: "social", reqSkillLv: 1, reqItem: "g-reflective-vest", loyalty: 2, cooldownDays: 1,
    minigame: "sequence", desc: "Dắt xe, ghi thẻ, xếp xe gọn. Khách về muộn hay boa thêm.",
    steps: ["Nhận ca + thẻ xe", "Xếp xe theo hàng", "Trả xe đúng thẻ"] },
  { id: "job-food-delivery", title: "Giao đồ ăn bằng xe máy", category: "Việc nhanh", cadence: "Hằng ngày", difficulty: "Vừa",
    employer: "Đội giao hàng của Tuấn", npc: "Tuấn shipper", location: "Điểm tập kết shipper", pos: [26, -14],
    travelMin: 8, timeMin: 60, energyCost: 16, pay: 170, tipChance: 0.5, tipMax: 60,
    skill: "delivery", reqSkillLv: 1, reqItem: "g-helmet", loyalty: 2, friendship: 3, buddyId: "b-tuan", cooldownDays: 1,
    minigame: "timing", driving: true, desc: "Tuấn chia đơn: giao 3 phần ăn quanh khu, đúng giờ, đội mũ đầy đủ.",
    steps: ["Nhận 3 đơn từ Tuấn", "Lái xe giao đúng địa chỉ", "Thu tiền + đánh giá sao"] },
  { id: "job-flowers", title: "Giao hoa sinh nhật", category: "Việc nhanh", cadence: "Hằng ngày", difficulty: "Dễ",
    employer: "Tiệm hoa góc phố", npc: "Chị bán hoa", location: "Tiệm hoa phố bên", pos: [-24, -10],
    travelMin: 7, timeMin: 45, energyCost: 10, pay: 120, tipChance: 0.55, tipMax: 50,
    skill: "delivery", reqSkillLv: 1, reqItem: "g-helmet", loyalty: 2, cooldownDays: 1,
    minigame: "choice", driving: true, desc: "Giao bó hoa + thiệp, chúc mừng sinh nhật thay người gửi.",
    steps: ["Nhận hoa + thiệp", "Giao tận tay người nhận", "Chụp ảnh xác nhận"] },
  { id: "job-docs", title: "Giao hồ sơ văn phòng", category: "Việc kỹ năng", cadence: "Hằng ngày", difficulty: "Vừa",
    employer: "Văn phòng kế toán", npc: "Chị Lan kế toán", location: "Tòa nhà văn phòng", pos: [38, 20],
    travelMin: 12, timeMin: 60, energyCost: 12, pay: 190, tipChance: 0.3, tipMax: 40,
    skill: "delivery", reqSkillLv: 2, reqItem: "g-helmet", loyalty: 2, friendship: 3, buddyId: "b-lan", cooldownDays: 1,
    minigame: "sequence", driving: true, desc: "Chị Lan nhờ giao hồ sơ gấp, ký nhận đầy đủ, không mở phong bì.",
    steps: ["Nhận phong bì niêm phong", "Giao đúng phòng ban", "Mang biên nhận về"] },
  { id: "job-market", title: "Khuân hàng ở chợ", category: "Việc theo ca", cadence: "Hằng ngày", difficulty: "Vừa",
    employer: "Chợ khu phố", npc: "Anh quản chợ", location: "Chợ sáng khu phố", pos: [-34, 22],
    travelMin: 10, timeMin: 90, energyCost: 24, pay: 200, tipChance: 0.3, tipMax: 40,
    skill: "stamina", reqSkillLv: 1, reqItem: "g-work-gloves", loyalty: 2, cooldownDays: 1,
    minigame: "count", desc: "Khuân rau củ, thùng trái cây từ xe tải vào sạp. Việc nặng nhưng công cao.",
    steps: ["Đeo găng tay", "Khuân 10 thùng vào sạp", "Uống nước, nhận công"] },
  { id: "job-kitchen", title: "Phụ bếp quán khác", category: "Việc theo ca", cadence: "Hằng ngày", difficulty: "Vừa",
    employer: "Quán ốc phố bên", npc: "Anh bếp trưởng", location: "Quán ốc cách 2 con phố", pos: [18, -26],
    travelMin: 9, timeMin: 120, energyCost: 20, pay: 240, tipChance: 0.4, tipMax: 60,
    skill: "stamina", reqSkillLv: 2, loyalty: 3, cooldownDays: 1,
    minigame: "timing", desc: "Sơ chế, rửa rau, phụ bếp giờ cao điểm. Học thêm nghề bếp.",
    steps: ["Rửa tay, đeo tạp dề", "Sơ chế theo lệnh bếp", "Dọn bếp cuối ca"] },
  { id: "job-speaker-fix", title: "Sửa loa karaoke kẹo kéo", category: "Việc kỹ năng", cadence: "Hằng tuần", difficulty: "Khó",
    employer: "Hùng cơ khí giới thiệu", npc: "Hùng cơ khí", location: "Xưởng của Hùng", pos: [-28, -22],
    travelMin: 11, timeMin: 75, energyCost: 14, pay: 320, tipChance: 0.45, tipMax: 80,
    skill: "tech", reqSkillLv: 2, reqItem: "g-toolkit", loyalty: 3, friendship: 4, buddyId: "b-hung", cooldownDays: 3,
    minigame: "sequence", desc: "Loa rè, pin chai, LED chập chờn — sửa xong cả quán hát tiếp.",
    steps: ["Kiểm tra pin + mạch", "Thay dây, hàn mối nối", "Test loa cùng Hùng"] },
  { id: "job-mc", title: "Làm MC karaoke tối thứ bảy", category: "Việc kỹ năng", cadence: "Hằng tuần", difficulty: "Vừa",
    employer: "Quán cà phê sân vườn", npc: "Khoa nhạc công", location: "Sân khấu nhỏ khu phố", pos: [30, 30],
    travelMin: 12, timeMin: 120, energyCost: 16, pay: 350, tipChance: 0.6, tipMax: 120,
    skill: "perform", reqSkillLv: 2, reqItem: "g-work-shirt", loyalty: 4, friendship: 4, buddyId: "b-khoa", cooldownDays: 4,
    minigame: "choice", desc: "Dẫn chương trình, giới thiệu ca sĩ nghiệp dư, giữ lửa cả tối.",
    steps: ["Nhận kịch bản", "Dẫn 3 tiết mục", "Trao giải giọng ca"] },
  { id: "job-photo", title: "Chụp ảnh nhóm / sự kiện", category: "Việc kỹ năng", cadence: "Hằng tuần", difficulty: "Vừa",
    employer: "Mai sinh viên giới thiệu", npc: "Mai sinh viên", location: "Phố đi bộ", pos: [44, -6],
    travelMin: 13, timeMin: 90, energyCost: 12, pay: 300, tipChance: 0.5, tipMax: 90,
    skill: "perform", reqSkillLv: 1, reqItem: "g-camera", loyalty: 3, friendship: 4, buddyId: "b-mai", cooldownDays: 3,
    minigame: "timing", desc: "Chụp ảnh nhóm, sinh nhật, họp lớp; in ảnh lấy liền tại chỗ.",
    steps: ["Dựng góc chụp", "Bấm máy đúng khoảnh khắc", "In + giao ảnh"] },
  { id: "job-review", title: "Review quán / livestream ẩm thực", category: "Việc kỹ năng", cadence: "Hằng tuần", difficulty: "Vừa",
    employer: "Kênh ẩm thực khu phố", npc: "Admin kênh", location: "Quán mới mở", pos: [-44, 8],
    travelMin: 14, timeMin: 90, energyCost: 12, pay: 330, tipChance: 0.5, tipMax: 110,
    skill: "social", reqSkillLv: 2, reqItem: "g-powerbank", loyalty: 4, cooldownDays: 4,
    minigame: "choice", desc: "Quay review thật lòng, không nói quá, giới thiệu món ngon khu phố.",
    steps: ["Thử món + ghi cảm nhận", "Livestream trả lời khán giả", "Đăng bài review"] },
  { id: "job-tour", title: "Hướng dẫn khách du lịch dạo phố", category: "Nhiệm vụ khu phố", cadence: "Hằng tuần", difficulty: "Vừa",
    employer: "Nhóm khách du lịch", npc: "Trưởng nhóm khách", location: "Chợ + phố cổ khu phố", pos: [52, 26],
    travelMin: 15, timeMin: 150, energyCost: 18, pay: 420, tipChance: 0.65, tipMax: 150,
    skill: "social", reqSkillLv: 3, loyalty: 5, cooldownDays: 5,
    minigame: "choice", desc: "Dẫn khách đi chợ, ăn món địa phương, kể chuyện khu phố.",
    steps: ["Đón khách ở điểm hẹn", "Dạo chợ + ăn vặt", "Tiễn khách, nhận boa"] },
  { id: "job-driver", title: "Tài xế tỉnh táo chở khách về", category: "Nhiệm vụ khu phố", cadence: "Hằng ngày", difficulty: "Vừa",
    employer: "Thảo điều dưỡng giới thiệu", npc: "Thảo điều dưỡng", location: "Cổng quán — điểm đón khách", pos: [6, 10],
    travelMin: 4, timeMin: 60, energyCost: 12, pay: 220, tipChance: 0.55, tipMax: 70,
    skill: "drive", reqSkillLv: 1, reqItem: "g-helmet", loyalty: 4, friendship: 4, buddyId: "b-thao", civil: 5, cooldownDays: 1,
    minigame: "timing", driving: true, desc: "Bạn không uống nên lái xe chở khách đã uống về nhà an toàn. Nhậu văn minh được trả công!",
    steps: ["Xác nhận tỉnh táo 100%", "Chở khách về tận nhà", "Nhắn tin báo an toàn"] },
  { id: "job-cleanup", title: "Dọn phố sau mưa", category: "Nhiệm vụ khu phố", cadence: "Hằng ngày", difficulty: "Dễ",
    employer: "Tổ dân phố", npc: "Bác tổ trưởng", location: "Hẻm ngập nước gần quán", pos: [-12, 18],
    travelMin: 6, timeMin: 75, energyCost: 20, pay: 160, tipChance: 0.3, tipMax: 40,
    skill: "stamina", reqSkillLv: 1, reqItem: "g-rain-boots", loyalty: 4, civil: 3, cooldownDays: 2,
    minigame: "count", desc: "Quét nước, thông cống, dọn rác sau cơn mưa Sài Gòn.",
    steps: ["Mặc ủng, đeo găng", "Thông cống + quét hẻm", "Bác tổ trưởng nghiệm thu"] },
  { id: "job-move", title: "Giúp bạn chuyển nhà", category: "Nhiệm vụ bạn bè", cadence: "Cốt truyện", difficulty: "Vừa",
    employer: "Tuấn shipper", npc: "Tuấn shipper", location: "Phòng trọ của Tuấn", pos: [22, 12],
    travelMin: 9, timeMin: 120, energyCost: 26, pay: 260, tipChance: 0.4, tipMax: 60,
    skill: "stamina", reqSkillLv: 1, loyalty: 3, friendship: 6, buddyId: "b-tuan", cooldownDays: 7,
    minigame: "count", desc: "Tuấn chuyển trọ gần quán hơn. Khuân đồ giúp bạn, xong Tuấn bao trà đá.",
    steps: ["Đóng thùng đồ", "Khuân xuống xe", "Sắp xếp phòng mới"] },
  { id: "job-bike-fix", title: "Phụ Hùng sửa xe máy", category: "Nhiệm vụ bạn bè", cadence: "Hằng tuần", difficulty: "Vừa",
    employer: "Hùng cơ khí", npc: "Hùng cơ khí", location: "Xưởng sửa xe của Hùng", pos: [-28, -22],
    travelMin: 11, timeMin: 90, energyCost: 16, pay: 280, tipChance: 0.4, tipMax: 70,
    skill: "tech", reqSkillLv: 1, loyalty: 3, friendship: 5, buddyId: "b-hung", cooldownDays: 3,
    minigame: "sequence", desc: "Thay nhớt, vá lốp, chỉnh phanh cùng Hùng. Học nghề, có công.",
    steps: ["Kiểm tra xe khách", "Thay nhớt + vá lốp", "Chạy thử, bàn giao"] },
  { id: "job-birthday", title: "Tổ chức sinh nhật cho bạn", category: "Nhiệm vụ bạn bè", cadence: "Hằng tuần", difficulty: "Dễ",
    employer: "Chị Lan kế toán", npc: "Chị Lan kế toán", location: "Nhà chị Lan", pos: [16, 34],
    travelMin: 10, timeMin: 90, energyCost: 12, pay: 240, tipChance: 0.5, tipMax: 80,
    skill: "social", reqSkillLv: 1, loyalty: 3, friendship: 5, buddyId: "b-lan", cooldownDays: 4,
    minigame: "choice", desc: "Trang trí, đặt bánh, dẫn trò chơi sinh nhật cho bé nhà chị Lan.",
    steps: ["Trang trí bóng + phông", "Dẫn trò chơi", "Thổi nến, chụp ảnh"] },
  { id: "job-elderly", title: "Đi chợ giúp bác Năm", category: "Nhiệm vụ bạn bè", cadence: "Hằng ngày", difficulty: "Dễ",
    employer: "Bác Năm", npc: "Bác Năm", location: "Nhà bác Năm → chợ", pos: [-8, -16],
    travelMin: 5, timeMin: 60, energyCost: 10, pay: 100, tipChance: 0.35, tipMax: 30,
    skill: "social", reqSkillLv: 1, loyalty: 3, friendship: 4, buddyId: "b-nam", civil: 2, cooldownDays: 1,
    minigame: "sequence", desc: "Đi chợ theo danh sách của bác, chọn đồ tươi, xách về tận nhà.",
    steps: ["Nhận danh sách", "Mua đúng + tươi", "Xách về, pha trà cho bác"] },
];
export const guestJobById = (id: string) => GUEST_JOBS.find((j) => j.id === id);

/** Cấp kỹ năng từ XP kỹ năng (0–...): mỗi cấp cần thêm XP. */
export function guestSkillLevel(xp: number): number {
  return Math.min(10, 1 + Math.floor(Math.sqrt(Math.max(0, xp)) / 2));
}
export const GUEST_JOB_TITLES: Array<{ minJobs: number; title: string }> = [
  { minJobs: 0, title: "Người mới đi làm" },
  { minJobs: 3, title: "Chăm chỉ khu phố" },
  { minJobs: 8, title: "Thợ việc đáng tin" },
  { minJobs: 16, title: "Chuyên gia việc vặt" },
  { minJobs: 30, title: "Huyền thoại kiếm tiền nhậu" },
];
export function guestJobTitle(jobsDone: number): string {
  let title = GUEST_JOB_TITLES[0]?.title ?? "Người mới đi làm";
  for (const t of GUEST_JOB_TITLES) if (jobsDone >= t.minJobs) title = t.title;
  return title;
}
/** Hạn mức ghi sổ nợ quán theo loyalty + uy tín. Không lãi, hạn 3 ngày. */
export function guestDebtLimit(loyalty: number, reputation: number): number {
  return 100 + Math.min(400, Math.floor(loyalty / 2)) + Math.min(200, reputation * 2);
}

export interface GuestDebt {
  amount: number; dueDay: number;
  source: "quan" | "buddy"; buddyId?: string; label: string;
  /** Ngày đã nhắc/đã trừ uy tín vì quá hạn (tránh trừ lặp). */
  penalizedDay?: number;
}
export interface GuestWorkState {
  energy: number; // 0–100, riêng vai khách
  skills: Record<GuestSkillKey, number>; // XP kỹ năng
  jobsDone: number; earnings: number;
  employerRep: Record<string, number>;
  cooldownUntil: Record<string, number>; // jobId -> ngày được nhận lại
  debt: GuestDebt | null;
  history: string[];
  lastLoyaltyExchangeDay: number;
  achievements: string[];
}
export function defaultGuestWork(): GuestWorkState {
  return {
    energy: 100,
    skills: { delivery: 0, social: 0, stamina: 0, tech: 0, perform: 0, drive: 0 },
    jobsDone: 0, earnings: 0, employerRep: {}, cooldownUntil: {},
    debt: null, history: [], lastLoyaltyExchangeDay: 0, achievements: [],
  };
}

/* ================= Bối cảnh phòng VIP ================= */
export type VipServerStyle = "nu" | "nam";
export interface VipTheme {
  id: string; name: string; icon: string; desc: string;
  /** Phụ phí bối cảnh (nghìn đồng) cộng vào phí hạng phòng. */
  feeAdd: number;
  /** Loyalty tối thiểu để mở bối cảnh (khách quen càng nhiều càng sang). */
  reqLoyalty: number;
  decor: string[]; lighting: string;
  /** Màu trang phục phục vụ VIP theo bối cảnh. */
  serverColor: string; serverOutfit: string;
  /** Gradient xem trước trên thẻ chọn bối cảnh. */
  preview: string;
}
export const VIP_THEMES: VipTheme[] = [
  { id: "skyline", name: "Sài Gòn skyline sân thượng", icon: "🌃", feeAdd: 150, reqLoyalty: 0,
    desc: "Kính lớn nhìn toàn cảnh Sài Gòn lên đèn, lan can sân thượng, gió mát.",
    decor: ["Cửa kính skyline", "Lan can + cây sân thượng", "Đèn dây vàng"], lighting: "Đèn vàng ấm + ánh đèn thành phố",
    serverColor: "#1c1c22", serverOutfit: "Đầm đen vàng / vest đen", preview: "linear-gradient(160deg,#0d1b3e,#274b8f 55%,#f0a63c)" },
  { id: "neon", name: "Neon karaoke", icon: "🪩", feeAdd: 120, reqLoyalty: 0,
    desc: "Đèn neon hồng–xanh, quả cầu disco, sàn LED nháy theo nhịp karaoke.",
    decor: ["Ống neon tường", "Cầu disco", "Sàn LED"], lighting: "Neon đổi màu theo nhạc",
    serverColor: "#7d1f5a", serverOutfit: "Đầm neon hồng / vest tím", preview: "linear-gradient(160deg,#2a0a3e,#c2187a 55%,#2ee6c8)" },
  { id: "tropical", name: "Vườn nhiệt đới", icon: "🌿", feeAdd: 100, reqLoyalty: 0,
    desc: "Cây xanh phủ quanh, tre nứa, sofa mây, như ngồi giữa khu vườn.",
    decor: ["Cây nhiệt đới", "Vách tre", "Sofa mây"], lighting: "Sáng xanh dịu như nắng qua lá",
    serverColor: "#0f766e", serverOutfit: "Áo dài xanh lá / sơ mi gile xanh", preview: "linear-gradient(160deg,#0b3d2e,#1d7a4a 55%,#a8e063)" },
  { id: "beach", name: "Biển hoàng hôn", icon: "🌅", feeAdd: 180, reqLoyalty: 30,
    desc: "Phông biển hoàng hôn, cát vàng, dừa nghiêng, ghế dài thư giãn.",
    decor: ["Phông hoàng hôn biển", "Cây dừa", "Ván lướt sóng trang trí"], lighting: "Cam hoàng hôn ấm",
    serverColor: "#c95a2a", serverOutfit: "Đầm cam san hô / vest be", preview: "linear-gradient(160deg,#3e1a5a,#e0632a 55%,#ffd93c)" },
  { id: "classic", name: "Cổ điển gỗ & đồng", icon: "🕯️", feeAdd: 200, reqLoyalty: 30,
    desc: "Gỗ trầm, đèn đồng, sofa da nâu, kệ sách — sang kiểu xưa.",
    decor: ["Ốp gỗ trầm", "Đèn đồng", "Kệ sách + sofa da"], lighting: "Nến + đèn đồng ấm",
    serverColor: "#5a2e1e", serverOutfit: "Đầm nâu đồng / vest nâu", preview: "linear-gradient(160deg,#2a1a10,#7a4a26 55%,#d4af37)" },
  { id: "executive", name: "Doanh nhân đen–vàng", icon: "🥂", feeAdd: 300, reqLoyalty: 80,
    desc: "Đen huyền điểm vàng, bàn đá, tủ trưng bày, kính nhìn phố tài chính.",
    decor: ["Bàn đá đen", "Tủ cúp + tranh", "Kính phố tài chính"], lighting: "Trắng ấm sang trọng",
    serverColor: "#14141a", serverOutfit: "Đầm đen–vàng / vest đen–vàng", preview: "linear-gradient(160deg,#0a0a0f,#2a2a33 55%,#d4af37)" },
  { id: "birthday", name: "Sinh nhật pastel", icon: "🎂", feeAdd: 130, reqLoyalty: 0,
    desc: "Bong bóng pastel, dây cờ, bàn bánh sinh nhật, phông chụp ảnh ngọt ngào.",
    decor: ["Bong bóng pastel", "Dây cờ", "Bàn bánh + phông ảnh"], lighting: "Hồng pastel dịu",
    serverColor: "#c9749b", serverOutfit: "Đầm hồng pastel / vest hồng nhạt", preview: "linear-gradient(160deg,#5a2a4a,#e89bc0 55%,#fff2c8)" },
  { id: "hoian", name: "Phố cổ Hội An đèn lồng", icon: "🏮", feeAdd: 160, reqLoyalty: 30,
    desc: "Tường vàng phố cổ, đèn lồng đủ màu treo cao, cửa gỗ chạm trổ.",
    decor: ["Đèn lồng Hội An", "Tường vàng cổ", "Cửa gỗ"], lighting: "Ánh đèn lồng ấm áp",
    serverColor: "#b45a1e", serverOutfit: "Áo dài vàng nghệ / gile nâu", preview: "linear-gradient(160deg,#4a2408,#d98a2a 55%,#ff5a3c)" },
  { id: "mekong", name: "Miền Tây sông nước", icon: "🚣", feeAdd: 140, reqLoyalty: 30,
    desc: "Sàn gỗ bến sông, phông sông nước, xuồng ba lá, dừa nước đung đưa.",
    decor: ["Phông sông Miền Tây", "Xuồng ba lá trang trí", "Sàn gỗ bến"], lighting: "Chiều vàng trên sông",
    serverColor: "#2e6b4f", serverOutfit: "Áo bà ba cách tân / sơ mi xanh sông", preview: "linear-gradient(160deg,#123a3a,#2a8a7a 55%,#ffd9a0)" },
  { id: "sen", name: "Bắc Bộ trà sen", icon: "🪷", feeAdd: 170, reqLoyalty: 80,
    desc: "Hồ sen nhỏ, bình phong lụa, bàn trà gỗ, thư thái kiểu Hà Nội xưa.",
    decor: ["Hồ sen + hoa sen", "Bình phong lụa", "Bàn trà gỗ"], lighting: "Sáng dịu thanh tao",
    serverColor: "#8a5a7a", serverOutfit: "Áo dài tím sen / gile xám", preview: "linear-gradient(160deg,#2e2a4a,#8a7ab8 55%,#f2c8d8)" },
];
export const vipThemeById = (id: string) => VIP_THEMES.find((t) => t.id === id) ?? VIP_THEMES[0]!;
export const VIP_EVENT_SETUPS = [
  { id: "thuong", name: "Thường — thư giãn", fee: 0, desc: "Sofa, karaoke, phục vụ riêng." },
  { id: "sinhnhat", name: "Sinh nhật", fee: 120, desc: "Bong bóng, bánh, pháo giấy, MC chúc mừng." },
  { id: "hoplop", name: "Họp lớp / hội ngộ", fee: 80, desc: "Phông ảnh nhóm, bảng kỷ niệm, karaoke song ca." },
  { id: "tatnien", name: "Tất niên / tổng kết", fee: 180, desc: "Trang trí đỏ vàng, lì xì, bốc thăm may mắn." },
] as const;
export type VipEventSetupId = (typeof VIP_EVENT_SETUPS)[number]["id"];

export interface GameState {
  character: Character; day: number; energy: number; money: number; xp: number;
  reputation: number; civil: number; ingredients: number;
  owned: string[]; equipped: string[]; questsDone: string[];
  flags: Record<string, boolean>; dayFlags: string[];
  stats: { served: number; earned: number; shifts: number; lost: number };
  log: string[]; storySeen: boolean; chapterDone: boolean;
  mode?: "owner" | "customer" | "social";
  customer?: CustomerStats;
  ownerKaraoke?: OwnerKaraoke;
  ownerSettings?: OwnerSettings;
  /** Đi chợ theo menu trong ngày: kế hoạch món, kho lô nguyên liệu, sơ chế, báo cáo. */
  market?: OwnerMarketState;
  guestRequests?: GuestRequest[];
  empireDone?: boolean;
  regionId?: string;
  sceneId?: string;
  visitedScenes?: string[];
  vipTest?: boolean;
  customSceneName?: string;
  customSceneActive?: boolean;
  /** Vận hành chủ quán: cảnh quán, nâng cấp/vật liệu, sổ lãi lỗ, tuân thủ. */
  ownerOps?: OwnerOpsState;
}
export function defaultCustomerStats(): CustomerStats {
  return {
    visits: 0, spent: 0, reviews: 0, civilChoices: 0, recipes: [], eventsDone: 0, chatsDone: 0,
    wallet: 600, loyalty: 0,
    bag: { "g-tissue": 2, "g-mint": 1, "g-water": 1 },
    friendship: {}, counters: defaultGuestCounters(), guestQuestsDone: [], photos: [],
    walletHistory: [], birthdayDay: 0, spendMilestones: [], work: defaultGuestWork(),
  };
}
/** Bổ sung trường mới cho save cũ mà không mất tiến trình. */
export function normalizeGameState(g: GameState): GameState {
  if (!g.mode) g.mode = "owner";
  if (!g.customer) g.customer = defaultCustomerStats();
  // save cũ chưa có ví/túi đồ khách: cấp ví khởi đầu + túi đồ cơ bản một lần
  const c = g.customer;
  if (typeof c.wallet !== "number") c.wallet = 600;
  if (typeof c.loyalty !== "number") c.loyalty = Math.min(120, (c.visits ?? 0) * 8);
  if (!c.bag || typeof c.bag !== "object") c.bag = { "g-tissue": 2, "g-mint": 1, "g-water": 1 };
  if (!c.friendship || typeof c.friendship !== "object") c.friendship = {};
  if (!c.counters) c.counters = defaultGuestCounters();
  if (!Array.isArray(c.guestQuestsDone)) c.guestQuestsDone = [];
  if (!Array.isArray(c.photos)) c.photos = [];
  if (!Array.isArray(c.walletHistory)) c.walletHistory = [];
  if (typeof c.birthdayDay !== "number") c.birthdayDay = 0;
  if (!Array.isArray(c.spendMilestones)) c.spendMilestones = [];
  if (!c.work || typeof c.work !== "object") c.work = defaultGuestWork();
  const w = c.work;
  if (typeof w.energy !== "number") w.energy = 100;
  w.energy = Math.max(0, Math.min(100, w.energy));
  if (!w.skills || typeof w.skills !== "object") w.skills = defaultGuestWork().skills;
  for (const s of GUEST_SKILLS) if (typeof w.skills[s.id] !== "number") w.skills[s.id] = 0;
  if (typeof w.jobsDone !== "number") w.jobsDone = 0;
  if (typeof w.earnings !== "number") w.earnings = 0;
  if (!w.employerRep || typeof w.employerRep !== "object") w.employerRep = {};
  if (!w.cooldownUntil || typeof w.cooldownUntil !== "object") w.cooldownUntil = {};
  if (w.debt !== null && (typeof w.debt !== "object" || typeof w.debt?.amount !== "number")) w.debt = null;
  if (!Array.isArray(w.history)) w.history = [];
  if (typeof w.lastLoyaltyExchangeDay !== "number") w.lastLoyaltyExchangeDay = 0;
  if (!Array.isArray(w.achievements)) w.achievements = [];
  if (!g.ownerKaraoke) g.ownerKaraoke = defaultOwnerKaraoke();
  if (!g.ownerSettings) g.ownerSettings = defaultOwnerSettings();
  if (!Array.isArray(g.ownerSettings.vipThemesEnabled)) {
    g.ownerSettings.vipThemesEnabled = VIP_THEMES.map((t) => t.id);
  }
  if (!Array.isArray(g.ownerSettings.vipServerStyles) || g.ownerSettings.vipServerStyles.length === 0) {
    g.ownerSettings.vipServerStyles = ["nu", "nam"];
  }
  if (!Array.isArray(g.guestRequests)) g.guestRequests = [];
  // Chợ nguyên liệu theo ngày: save cũ chưa có thì khởi tạo trống, giữ nguyên
  // `ingredients` cũ làm kho dự phòng linh hoạt trong ca tối.
  if (!g.market || typeof g.market !== "object") {
    g.market = defaultOwnerMarketState(typeof g.day === "number" ? g.day : 1);
  }
  const mk = g.market;
  const dayNow = typeof g.day === "number" ? g.day : 1;
  if (typeof mk.planDay !== "number") mk.planDay = dayNow;
  if (!mk.menuPlan || typeof mk.menuPlan !== "object") mk.menuPlan = {};
  if (!mk.lastMenuPlan || typeof mk.lastMenuPlan !== "object") mk.lastMenuPlan = {};
  if (!Array.isArray(mk.inventory)) mk.inventory = [];
  mk.inventory = mk.inventory
    .filter((lot) => lot && typeof lot.ingredientId === "string" && typeof lot.qty === "number" && lot.qty > 0)
    .slice(0, 240);
  if (!mk.boughtToday || typeof mk.boughtToday !== "object") mk.boughtToday = {};
  if (typeof mk.boughtDay !== "number") mk.boughtDay = dayNow;
  if (typeof mk.spendTodayK !== "number") mk.spendTodayK = 0;
  if (!mk.supplierRep || typeof mk.supplierRep !== "object") mk.supplierRep = {};
  if (typeof mk.bargainDay !== "number") mk.bargainDay = dayNow;
  if (!mk.bargainAttempts || typeof mk.bargainAttempts !== "object") mk.bargainAttempts = {};
  if (!mk.bargainDiscount || typeof mk.bargainDiscount !== "object") mk.bargainDiscount = {};
  if (typeof mk.prepDay !== "number") mk.prepDay = dayNow;
  if (!Array.isArray(mk.prepDone)) mk.prepDone = [];
  if (typeof mk.standingOrder !== "boolean") mk.standingOrder = false;
  if (mk.lastReport !== null && (typeof mk.lastReport !== "object" || !mk.lastReport)) mk.lastReport = null;
  if (!g.flags) g.flags = {};
  if (!g.dayFlags) g.dayFlags = [];
  if (!g.log) g.log = [];
  if (!g.regionId) g.regionId = "nam";
  if (!g.sceneId) g.sceneId = "nam-4";
  if (!g.visitedScenes) g.visitedScenes = [g.sceneId];
  g.ownerOps = normalizeOwnerOps(g.ownerOps, dayNow);
  return g;
}
