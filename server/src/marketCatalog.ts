/**
 * Catalog chợ nguyên liệu dùng chung client + server.
 * File thuần dữ liệu/hàm deterministic: client hiển thị báo giá, server tính lại
 * đúng cùng công thức khi thanh toán nên không tin giá client gửi lên.
 * Giá tính bằng nghìn đồng trong game (k), số lượng tính theo đơn vị của từng
 * nguyên liệu (phần/bó/kg/thùng...), công thức món dùng đúng các đơn vị này.
 */

export type MarketQuality = "thuong" | "tuoi" | "dacbiet";
export type MarketTransport = "tucho" | "xemay" | "giaotan";

export interface MarketLot {
  id: string;
  ingredientId: string;
  qty: number;
  unitCostK: number;
  quality: MarketQuality;
  qualityScore: number;
  boughtDay: number;
  expiresDay: number;
  stallId: string;
}

export interface MarketDayReport {
  day: number;
  revenueK: number;
  tipsK: number;
  marketSpendK: number;
  wasteQty: number;
  wasteCostK: number;
  carriedQty: number;
  served: number;
  lost: number;
  soldOutDishIds: string[];
  suggestion: string;
}

export interface OwnerMarketState {
  /** Ngày của kế hoạch menu hiện tại. */
  planDay: number;
  /** dishId -> số phần dự kiến bán hôm nay. */
  menuPlan: Record<string, number>;
  /** Menu ngày trước để sao chép nhanh. */
  lastMenuPlan: Record<string, number>;
  inventory: MarketLot[];
  /** offerKey `${stallId}:${ingredientId}` -> đã mua hôm nay (trừ tồn sạp). */
  boughtToday: Record<string, number>;
  boughtDay: number;
  spendTodayK: number;
  supplierRep: Record<string, number>;
  bargainDay: number;
  bargainAttempts: Record<string, number>;
  bargainDiscount: Record<string, number>;
  prepDay: number;
  prepDone: string[];
  standingOrder: boolean;
  lastReport: MarketDayReport | null;
}

export function defaultOwnerMarketState(day = 1): OwnerMarketState {
  return {
    planDay: day,
    menuPlan: {},
    lastMenuPlan: {},
    inventory: [],
    boughtToday: {},
    boughtDay: day,
    spendTodayK: 0,
    supplierRep: {},
    bargainDay: day,
    bargainAttempts: {},
    bargainDiscount: {},
    prepDay: day,
    prepDone: [],
    standingOrder: false,
    lastReport: null,
  };
}

export interface StallDef {
  id: string;
  name: string;
  seller: string;
  category: string;
  icon: string;
  color: string;
  greeting: string;
  /** Hệ số giá nền của sạp và độ tươi trung bình. */
  priceBias: number;
  freshnessBias: number;
  wholesale?: boolean;
  reqLevel?: number;
}

export const MARKET_STALLS: StallDef[] = [
  {
    id: "rau", name: "Sạp rau Cô Bảy", seller: "Cô Bảy", category: "Rau củ & lá thơm",
    icon: "🥬", color: "#2f9e5f", priceBias: 0.96, freshnessBias: 6,
    greeting: "Rau mới hái lúc 4 giờ sáng nè con, lấy nhiều cô bớt cho quán quen!",
  },
  {
    id: "thit", name: "Sạp thịt Anh Dũng", seller: "Anh Dũng", category: "Thịt tươi",
    icon: "🥩", color: "#c94a4a", priceBias: 1.02, freshnessBias: 4,
    greeting: "Thịt mới xẻ, gà ta thả vườn. Quán lấy đều thì anh giữ phần ngon.",
  },
  {
    id: "haisan", name: "Sạp hải sản Chị Mười", seller: "Chị Mười", category: "Ốc & hải sản",
    icon: "🦐", color: "#1e7fd9", priceBias: 1.05, freshnessBias: 8,
    greeting: "Ốc còn bò, tôm còn nhảy nè! Biển động là mai giá khác đó nghen.",
  },
  {
    id: "kho", name: "Sạp đồ khô Bà Tư", seller: "Bà Tư", category: "Đồ khô & bún",
    icon: "🦑", color: "#b47a2b", priceBias: 0.98, freshnessBias: 0,
    greeting: "Khô mực bà phơi nắng thiệt, không tẩm màu. Để dành được lâu con ơi.",
  },
  {
    id: "giavi", name: "Sạp gia vị Cô Năm", seller: "Cô Năm", category: "Gia vị & đậu hũ",
    icon: "🌶️", color: "#e07a2b", priceBias: 0.94, freshnessBias: 2,
    greeting: "Me, mắm, sả ớt đủ hết. Thiếu vị là khách chê liền đó con.",
  },
  {
    id: "douong", name: "Đại lý đồ uống Anh Ba", seller: "Anh Ba", category: "Bia, trà & đá",
    icon: "🍺", color: "#d9a41e", priceBias: 0.97, freshnessBias: 3,
    greeting: "Bia hơi mới giao, đá cây sạch. Lấy thùng lớn anh chở tận quán.",
  },
  {
    id: "taphoa-cho", name: "Tạp hoá trong chợ", seller: "Chú Sáu", category: "Hàng tạp hoá",
    icon: "🧺", color: "#7a6a9a", priceBias: 1.14, freshnessBias: -8,
    greeting: "Chú có đủ thứ lặt vặt, giá hơi nhỉnh nhưng khỏi chạy nhiều sạp.",
  },
  {
    id: "daumoi", name: "Chợ đầu mối (sỉ)", seller: "Anh Hai đầu mối", category: "Bán sỉ cho quán",
    icon: "🚚", color: "#3a7a7a", priceBias: 0.86, freshnessBias: -2,
    greeting: "Quán lấy số lượng lớn thì giá sỉ. Nhỏ lẻ anh không bán đâu nghen.",
    wholesale: true, reqLevel: 10,
  },
];

export interface IngredientDef {
  id: string;
  name: string;
  icon: string;
  unit: string;
  category: string;
  stallId: string;
  altStallId: string;
  basePriceK: number;
  shelfDays: number;
  baseStock: number;
  origin: string;
  /** Miền bán rẻ/tươi hơn: bac | trung | nam | tay. */
  homeRegion?: string;
  rare?: boolean;
  /** Nguyên liệu thay thế được khi thiếu (chất lượng giảm nhẹ). */
  substituteId?: string;
  storage: "tuoi" | "lanh" | "kho" | "dong";
}

export const INGREDIENTS: IngredientDef[] = [
  { id: "rau-thom", name: "Rau thơm", icon: "🌿", unit: "bó", category: "Rau", stallId: "rau", altStallId: "taphoa-cho", basePriceK: 3, shelfDays: 2, baseStock: 60, origin: "Vườn ngoại thành", storage: "tuoi" },
  { id: "rau-song", name: "Rau sống ăn kèm", icon: "🥬", unit: "rổ", category: "Rau", stallId: "rau", altStallId: "taphoa-cho", basePriceK: 4, shelfDays: 2, baseStock: 50, origin: "Chợ đầu mối rau", storage: "tuoi" },
  { id: "la-lot", name: "Lá lốt", icon: "🍃", unit: "bó", category: "Rau", stallId: "rau", altStallId: "giavi", basePriceK: 5, shelfDays: 2, baseStock: 30, origin: "Vườn nhà dân", storage: "tuoi", substituteId: "rau-thom" },
  { id: "sa-ot", name: "Sả ớt", icon: "🌶️", unit: "phần", category: "Gia vị", stallId: "giavi", altStallId: "rau", basePriceK: 3, shelfDays: 4, baseStock: 70, origin: "Vườn quê", storage: "tuoi" },
  { id: "me", name: "Me chua", icon: "🫘", unit: "phần", category: "Gia vị", stallId: "giavi", altStallId: "kho", basePriceK: 4, shelfDays: 14, baseStock: 45, origin: "Miền Tây", homeRegion: "tay", storage: "kho" },
  { id: "mam", name: "Mắm cá linh", icon: "🏺", unit: "hũ nhỏ", category: "Gia vị", stallId: "giavi", altStallId: "kho", basePriceK: 8, shelfDays: 30, baseStock: 25, origin: "Châu Đốc, An Giang", homeRegion: "tay", storage: "kho" },
  { id: "gia-vi-lau", name: "Gia vị lẩu", icon: "🍲", unit: "gói", category: "Gia vị", stallId: "giavi", altStallId: "taphoa-cho", basePriceK: 6, shelfDays: 21, baseStock: 40, origin: "Cơ sở gia vị địa phương", storage: "kho" },
  { id: "dau-phong", name: "Đậu phộng sống", icon: "🥜", unit: "phần", category: "Đồ khô", stallId: "kho", altStallId: "taphoa-cho", basePriceK: 6, shelfDays: 30, baseStock: 55, origin: "Đất đỏ miền Đông", storage: "kho" },
  { id: "dau-hu", name: "Đậu hũ tươi", icon: "🧈", unit: "miếng lớn", category: "Đậu hũ", stallId: "giavi", altStallId: "taphoa-cho", basePriceK: 8, shelfDays: 2, baseStock: 45, origin: "Lò đậu hũ trong hẻm", storage: "lanh" },
  { id: "bun", name: "Bún tươi", icon: "🍜", unit: "phần", category: "Bún", stallId: "kho", altStallId: "taphoa-cho", basePriceK: 4, shelfDays: 2, baseStock: 60, origin: "Lò bún sáng sớm", storage: "tuoi" },
  { id: "oc", name: "Ốc tươi", icon: "🐚", unit: "phần", category: "Hải sản", stallId: "haisan", altStallId: "daumoi", basePriceK: 14, shelfDays: 2, baseStock: 40, origin: "Bến cá ven biển", homeRegion: "nam", storage: "lanh" },
  { id: "oc-huong", name: "Ốc hương", icon: "🐚", unit: "phần", category: "Hải sản", stallId: "haisan", altStallId: "daumoi", basePriceK: 48, shelfDays: 2, baseStock: 14, origin: "Vùng biển Khánh Hòa", homeRegion: "trung", rare: true, storage: "lanh", substituteId: "oc" },
  { id: "tom", name: "Tôm tươi", icon: "🦐", unit: "phần", category: "Hải sản", stallId: "haisan", altStallId: "daumoi", basePriceK: 24, shelfDays: 2, baseStock: 30, origin: "Vuông tôm miền Tây", homeRegion: "tay", storage: "lanh", substituteId: "hai-san" },
  { id: "ca", name: "Cá đồng/cá biển", icon: "🐟", unit: "phần", category: "Hải sản", stallId: "haisan", altStallId: "daumoi", basePriceK: 16, shelfDays: 2, baseStock: 35, origin: "Chợ cá buổi sớm", storage: "lanh", substituteId: "hai-san" },
  { id: "hai-san", name: "Hải sản tổng hợp", icon: "🦑", unit: "phần", category: "Hải sản", stallId: "haisan", altStallId: "daumoi", basePriceK: 18, shelfDays: 2, baseStock: 38, origin: "Cảng cá Đà Nẵng", homeRegion: "trung", storage: "lanh", substituteId: "tom" },
  { id: "muc-kho", name: "Khô mực", icon: "🦑", unit: "con", category: "Đồ khô", stallId: "kho", altStallId: "haisan", basePriceK: 18, shelfDays: 30, baseStock: 35, origin: "Phan Thiết", homeRegion: "trung", storage: "kho" },
  { id: "muc-mot-nang", name: "Mực một nắng", icon: "🦑", unit: "con lớn", category: "Hải sản", stallId: "haisan", altStallId: "kho", basePriceK: 55, shelfDays: 5, baseStock: 12, origin: "Côn Đảo", homeRegion: "nam", rare: true, storage: "dong", substituteId: "muc-kho" },
  { id: "ga", name: "Gà ta", icon: "🍗", unit: "phần", category: "Thịt", stallId: "thit", altStallId: "daumoi", basePriceK: 18, shelfDays: 3, baseStock: 42, origin: "Trại gà thả vườn", storage: "lanh" },
  { id: "bo", name: "Thịt bò", icon: "🥩", unit: "phần", category: "Thịt", stallId: "thit", altStallId: "daumoi", basePriceK: 28, shelfDays: 3, baseStock: 32, origin: "Lò mổ địa phương", storage: "lanh", substituteId: "ga" },
  { id: "nem", name: "Nem chua thịt", icon: "🍢", unit: "phần", category: "Thịt", stallId: "thit", altStallId: "kho", basePriceK: 16, shelfDays: 5, baseStock: 30, origin: "Thanh Hóa", homeRegion: "bac", storage: "lanh" },
  { id: "bia", name: "Bia hơi (phần ly)", icon: "🍺", unit: "phần", category: "Đồ uống", stallId: "douong", altStallId: "taphoa-cho", basePriceK: 12, shelfDays: 3, baseStock: 80, origin: "Nhà máy bia địa phương", storage: "lanh" },
  { id: "tra", name: "Trà đá (phần pha)", icon: "🧋", unit: "phần", category: "Đồ uống", stallId: "douong", altStallId: "taphoa-cho", basePriceK: 2, shelfDays: 14, baseStock: 90, origin: "Trà Thái Nguyên", homeRegion: "bac", storage: "kho" },
  { id: "da", name: "Đá viên sạch", icon: "🧊", unit: "phần", category: "Đồ uống", stallId: "douong", altStallId: "taphoa-cho", basePriceK: 1, shelfDays: 2, baseStock: 120, origin: "Xưởng đá gần chợ", storage: "dong" },
];

export const ingredientById = (id: string): IngredientDef | undefined =>
  INGREDIENTS.find((i) => i.id === id);
export const stallById = (id: string): StallDef | undefined =>
  MARKET_STALLS.find((s) => s.id === id);

/** Công thức: dishId -> nguyên liệu cần cho 1 phần bán. */
export const DISH_RECIPES: Record<string, Array<{ ingredientId: string; qty: number }>> = {
  peanut: [{ ingredientId: "dau-phong", qty: 1 }, { ingredientId: "sa-ot", qty: 1 }],
  tea: [{ ingredientId: "tra", qty: 1 }, { ingredientId: "da", qty: 1 }],
  beer: [{ ingredientId: "bia", qty: 1 }, { ingredientId: "da", qty: 1 }],
  squid: [{ ingredientId: "muc-kho", qty: 2 }, { ingredientId: "sa-ot", qty: 1 }],
  tofu: [{ ingredientId: "dau-hu", qty: 2 }, { ingredientId: "sa-ot", qty: 1 }, { ingredientId: "rau-thom", qty: 1 }],
  snail: [{ ingredientId: "oc", qty: 2 }, { ingredientId: "me", qty: 1 }, { ingredientId: "rau-thom", qty: 1 }],
  chicken: [{ ingredientId: "ga", qty: 2 }, { ingredientId: "sa-ot", qty: 1 }, { ingredientId: "rau-song", qty: 1 }],
  hotpot: [
    { ingredientId: "hai-san", qty: 2 }, { ingredientId: "rau-song", qty: 2 },
    { ingredientId: "gia-vi-lau", qty: 1 }, { ingredientId: "bun", qty: 1 },
  ],
  beef: [{ ingredientId: "bo", qty: 2 }, { ingredientId: "la-lot", qty: 1 }, { ingredientId: "rau-song", qty: 1 }],
  "lau-mam": [
    { ingredientId: "ca", qty: 2 }, { ingredientId: "mam", qty: 1 },
    { ingredientId: "rau-song", qty: 2 }, { ingredientId: "bun", qty: 1 },
  ],
  "ga-dalat": [{ ingredientId: "ga", qty: 3 }, { ingredientId: "rau-song", qty: 1 }, { ingredientId: "gia-vi-lau", qty: 1 }],
  "hai-san": [
    { ingredientId: "hai-san", qty: 4 }, { ingredientId: "rau-thom", qty: 1 },
    { ingredientId: "sa-ot", qty: 1 }, { ingredientId: "gia-vi-lau", qty: 1 },
  ],
  "bun-bo": [
    { ingredientId: "bo", qty: 2 }, { ingredientId: "bun", qty: 2 },
    { ingredientId: "rau-thom", qty: 1 }, { ingredientId: "sa-ot", qty: 1 },
  ],
  "bia-hoi-hn": [{ ingredientId: "bia", qty: 1 }, { ingredientId: "da", qty: 1 }],
  "nem-chua": [{ ingredientId: "nem", qty: 2 }, { ingredientId: "rau-thom", qty: 1 }],
  "lau-phu-quoc": [
    { ingredientId: "hai-san", qty: 4 }, { ingredientId: "tom", qty: 2 },
    { ingredientId: "rau-song", qty: 1 }, { ingredientId: "gia-vi-lau", qty: 1 },
  ],
  "muc-mot-nang": [{ ingredientId: "muc-mot-nang", qty: 2 }, { ingredientId: "sa-ot", qty: 1 }, { ingredientId: "rau-thom", qty: 1 }],
  "oc-huong": [{ ingredientId: "oc-huong", qty: 3 }, { ingredientId: "gia-vi-lau", qty: 1 }, { ingredientId: "rau-thom", qty: 1 }],
  signature: [
    { ingredientId: "bo", qty: 2 }, { ingredientId: "hai-san", qty: 2 },
    { ingredientId: "rau-song", qty: 1 }, { ingredientId: "gia-vi-lau", qty: 1 },
    { ingredientId: "mam", qty: 1 },
  ],
};

export const recipeForDish = (dishId: string) => DISH_RECIPES[dishId] ?? [];

export const QUALITY_META: Record<MarketQuality, { label: string; priceMul: number; score: number; shelfBonus: number }> = {
  thuong: { label: "Thường", priceMul: 0.85, score: 62, shelfBonus: -1 },
  tuoi: { label: "Tươi ngon", priceMul: 1, score: 82, shelfBonus: 0 },
  dacbiet: { label: "Đặc biệt", priceMul: 1.38, score: 96, shelfBonus: 1 },
};

export interface PrepTaskDef {
  id: string; name: string; icon: string; energy: number;
  cookBonus: number; qualityBonus: number; desc: string;
}
export const PREP_TASKS: PrepTaskDef[] = [
  { id: "rua-rau", name: "Rửa & nhặt rau", icon: "🥬", energy: 6, cookBonus: 3, qualityBonus: 3, desc: "Rau sạch, lên món nhanh và tươi hơn." },
  { id: "uop-thit", name: "Cắt & ướp thịt/hải sản", icon: "🥩", energy: 10, cookBonus: 7, qualityBonus: 5, desc: "Ướp sớm thấm vị, bếp ra món nhanh hơn." },
  { id: "nuoc-lau", name: "Nấu nước lẩu & nước chấm", icon: "🍲", energy: 8, cookBonus: 5, qualityBonus: 6, desc: "Nước dùng sẵn, vị ổn định cả ca." },
  { id: "uop-da", name: "Ướp đá & xếp đồ uống", icon: "🧊", energy: 4, cookBonus: 2, qualityBonus: 2, desc: "Bia/trà lạnh sâu, khách hài lòng hơn." },
];

/* ---------- deterministic helpers ---------- */
function hashNum(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function marketRand(seed: string): number {
  let a = hashNum(seed);
  a ^= a << 13; a ^= a >>> 17; a ^= a << 5;
  return ((a >>> 0) % 10000) / 10000;
}

export interface MarketForecast {
  weekdayLabel: string;
  isWeekend: boolean;
  weather: string;
  weatherIcon: string;
  event: string;
  expectedCustomers: number;
  demandMul: number;
  priceNote: string;
}

const WEEKDAYS = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"];

/** Dự báo ngày chơi: thứ trong tuần, thời tiết, sự kiện, lượng khách dự kiến. */
export function marketForecast(args: {
  day: number; regionId: string; sceneWeather?: string;
  level: number; reputation: number; tables: number;
  adminEvent?: string;
}): MarketForecast {
  const weekdayIdx = ((args.day - 1) % 7 + 7) % 7;
  const isWeekend = weekdayIdx >= 5;
  const r = marketRand(`forecast:${args.day}:${args.regionId}`);
  const weathers = [
    { label: "Nắng đẹp, gió nhẹ", icon: "☀️", mul: 1.08 },
    { label: "Nóng oi, khách thích đồ lạnh", icon: "🌡️", mul: 1.02 },
    { label: "Mưa rào chiều tối", icon: "🌧️", mul: 0.82 },
    { label: "Mát trời, ngồi lâu", icon: "🍃", mul: 1.12 },
    { label: "Ẩm ướt sau mưa", icon: "💧", mul: 0.92 },
  ];
  const weather = weathers[Math.floor(r * weathers.length)] ?? weathers[0]!;
  const events = [
    "Ngày thường, khách quen là chính",
    "Có trận bóng đá tối nay — bàn đông hơn",
    "Chợ phiên gần quán, nguyên liệu đa dạng",
    "Sinh nhật/tiệc nhỏ trong khu phố",
    "Khách du lịch ghé khu phố nhiều hơn",
    "Ngày lương, khách chi thoải tay",
  ];
  const event = args.adminEvent?.trim()
    ? args.adminEvent.trim()
    : isWeekend
      ? "Cuối tuần — gia đình và nhóm bạn đi ăn đông"
      : events[Math.floor(marketRand(`event:${args.day}`) * events.length)] ?? events[0]!;
  const demandMul = weather.mul * (isWeekend ? 1.35 : weekdayIdx === 4 ? 1.18 : 1)
    * (args.adminEvent?.trim() ? 1.15 : 1);
  const expectedCustomers = Math.max(4, Math.round(
    (args.tables * 2.6 + Math.min(18, args.level * 0.22) + args.reputation * 0.08) * demandMul,
  ));
  return {
    weekdayLabel: WEEKDAYS[weekdayIdx] ?? "Thứ Hai",
    isWeekend,
    weather: args.sceneWeather ? `${weather.label} · ${args.sceneWeather}` : weather.label,
    weatherIcon: weather.icon,
    event,
    expectedCustomers,
    demandMul,
    priceNote: weather.label.includes("Mưa")
      ? "Mưa làm rau/hải sản nhỉnh giá, đồ khô ổn định."
      : weather.label.includes("Nóng")
        ? "Trời nóng: đá, bia, trà dễ tăng giá."
        : "Giá chợ dao động theo ngày, so sạp trước khi mua.",
  };
}

export interface MarketQuoteContext {
  day: number;
  regionId: string;
  level: number;
  tierPriceMul: number;
  adminMultiplier: number;
  adminEvent: string;
  supplierRep: Record<string, number>;
  bargainDiscount: Record<string, number>;
  hometown: string;
  hasBargainBook: boolean;
}

export interface MarketOffer {
  ingredientId: string;
  stallId: string;
  unitPriceK: number;
  stock: number;
  trendPct: number;
  freshness: number;
  origin: string;
  rare: boolean;
}

function rawUnitPrice(ing: IngredientDef, stall: StallDef, ctx: MarketQuoteContext, day: number): number {
  const daily = 0.82 + marketRand(`price:${day}:${ing.id}:${stall.id}`) * 0.42;
  const regionMul = ing.homeRegion && ing.homeRegion === ctx.regionId ? 0.9
    : ing.homeRegion ? 1.08 : 1;
  const tierScale = 0.8 + Math.max(0, ctx.tierPriceMul - 1) * 0.35;
  const eventMul = ctx.adminEvent.trim() ? 1.05 : 1;
  return ing.basePriceK * stall.priceBias * daily * regionMul * tierScale
    * Math.max(0.3, Math.min(3, ctx.adminMultiplier || 1)) * eventMul;
}

/** Trần giảm mặc cả server chấp nhận theo quan hệ/quê quán/sổ tay. */
export function maxBargainDiscount(ctx: {
  stallId: string; supplierRep: Record<string, number>;
  hometown: string; hasBargainBook: boolean;
}): number {
  const rep = Math.max(0, Math.min(100, ctx.supplierRep[ctx.stallId] ?? 0));
  return Math.min(18, 5 + rep * 0.08 + (ctx.hometown === "mienbac" ? 3 : 0)
    + (ctx.hasBargainBook ? 4 : 0));
}

export function supplierDiscountPct(rep: number): number {
  return Math.min(8, Math.floor(Math.max(0, rep) / 12));
}

export function marketOffer(
  ingredientId: string, stallId: string, ctx: MarketQuoteContext,
  quality: MarketQuality = "tuoi", boughtToday = 0,
): MarketOffer | null {
  const ing = ingredientById(ingredientId);
  const stall = stallById(stallId);
  if (!ing || !stall) return null;
  const todayRaw = rawUnitPrice(ing, stall, ctx, ctx.day);
  const yesterdayRaw = rawUnitPrice(ing, stall, ctx, ctx.day - 1);
  const bargain = Math.max(0, Math.min(
    maxBargainDiscount({ stallId, supplierRep: ctx.supplierRep, hometown: ctx.hometown, hasBargainBook: ctx.hasBargainBook }),
    ctx.bargainDiscount[stallId] ?? 0,
  ));
  const loyalty = supplierDiscountPct(ctx.supplierRep[stallId] ?? 0);
  const unitPriceK = Math.max(1, Math.round(
    todayRaw * QUALITY_META[quality].priceMul * (1 - bargain / 100) * (1 - loyalty / 100),
  ));
  const stockBase = ing.baseStock * (stall.wholesale ? 2.4 : stall.id === ing.stallId ? 1 : 0.55);
  const stockToday = Math.max(0, Math.round(
    stockBase * (0.45 + marketRand(`stock:${ctx.day}:${ing.id}:${stall.id}`) * 0.95),
  ));
  const freshness = Math.max(35, Math.min(99, Math.round(
    72 + stall.freshnessBias + (marketRand(`fresh:${ctx.day}:${ing.id}:${stall.id}`) - 0.5) * 24
    + (quality === "dacbiet" ? 10 : quality === "thuong" ? -12 : 0),
  )));
  return {
    ingredientId, stallId, unitPriceK,
    stock: Math.max(0, stockToday - boughtToday),
    trendPct: Math.round(((todayRaw - yesterdayRaw) / Math.max(1, yesterdayRaw)) * 100),
    freshness,
    origin: ing.origin,
    rare: !!ing.rare,
  };
}

export function stallsForIngredient(ingredientId: string, level: number): StallDef[] {
  const ing = ingredientById(ingredientId);
  if (!ing) return [];
  const ids = [ing.stallId, ing.altStallId, "daumoi", "taphoa-cho"];
  const seen = new Set<string>();
  const out: StallDef[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const stall = stallById(id);
    if (!stall) continue;
    if (stall.reqLevel && level < stall.reqLevel) continue;
    out.push(stall);
  }
  return out;
}

/** Tổng nguyên liệu cần cho kế hoạch menu (dishId -> phần). */
export function requiredIngredients(menuPlan: Record<string, number>): Record<string, number> {
  const need: Record<string, number> = {};
  for (const [dishId, portions] of Object.entries(menuPlan)) {
    if (!portions || portions <= 0) continue;
    for (const line of recipeForDish(dishId)) {
      need[line.ingredientId] = (need[line.ingredientId] ?? 0) + line.qty * portions;
    }
  }
  return need;
}

/** Tồn kho theo nguyên liệu, chỉ tính lô chưa hết hạn ở ngày `day`. */
export function stockByIngredient(lots: MarketLot[], day: number): Record<string, number> {
  const stock: Record<string, number> = {};
  for (const lot of lots) {
    if (lot.qty <= 0 || lot.expiresDay < day) continue;
    stock[lot.ingredientId] = (stock[lot.ingredientId] ?? 0) + lot.qty;
  }
  return stock;
}

/** Số phần nấu được từ tồn kho cụ thể (kể cả nguyên liệu thay thế). */
export function dishPortionsFromStock(dishId: string, stock: Record<string, number>): number {
  const recipe = recipeForDish(dishId);
  if (!recipe.length) return 99;
  let portions = Number.POSITIVE_INFINITY;
  for (const line of recipe) {
    const ing = ingredientById(line.ingredientId);
    const available = (stock[line.ingredientId] ?? 0)
      + (ing?.substituteId ? (stock[ing.substituteId] ?? 0) : 0);
    portions = Math.min(portions, Math.floor(available / line.qty));
  }
  return Number.isFinite(portions) ? Math.max(0, portions) : 0;
}

export interface MissingLine { ingredientId: string; need: number; have: number; missing: number }
export function missingForDish(dishId: string, stock: Record<string, number>, portions = 1): MissingLine[] {
  const out: MissingLine[] = [];
  for (const line of recipeForDish(dishId)) {
    const ing = ingredientById(line.ingredientId);
    const have = (stock[line.ingredientId] ?? 0)
      + (ing?.substituteId ? (stock[ing.substituteId] ?? 0) : 0);
    const need = line.qty * portions;
    if (have < need) out.push({ ingredientId: line.ingredientId, need, have, missing: need - have });
  }
  return out;
}

/** Sức chứa giỏ/xe chở theo cấp và vật phẩm (server tính lại). */
export function basketCapacity(level: number, owned: string[], transport: MarketTransport): number {
  if (transport === "giaotan") return 999;
  let cap = 45 + Math.min(90, level * 1.2);
  if (owned.includes("steel-cart")) cap += 25;
  if (owned.includes("delivery-bike")) cap += 35;
  if (owned.includes("cold-truck")) cap += 120;
  if (transport === "xemay") cap += 35;
  return Math.round(cap);
}

export function transportMeta(transport: MarketTransport): { label: string; energy: number; feeK: number; feePct: number; desc: string } {
  switch (transport) {
    case "xemay":
      return { label: "Xe máy chở về", energy: 5, feeK: 15, feePct: 0, desc: "Nhanh hơn, chở được nhiều hơn, tốn ít xăng." };
    case "giaotan":
      return { label: "Sạp giao tận quán", energy: 0, feeK: 30, feePct: 4, desc: "Không tốn sức, không giới hạn giỏ, phí giao 4% + 30k." };
    default:
      return { label: "Tự xách giỏ đi chợ", energy: 10, feeK: 0, feePct: 0, desc: "Không tốn phí, giỏ có giới hạn, tốn 10 năng lượng." };
  }
}

/** Giảm giá mua sỉ theo tổng số lượng giỏ hàng. */
export function bulkDiscountPct(totalQty: number, wholesaleStall: boolean): number {
  if (totalQty >= 120) return wholesaleStall ? 10 : 6;
  if (totalQty >= 70) return wholesaleStall ? 7 : 4;
  if (totalQty >= 35) return 2;
  return 0;
}
