/**
 * Vé số MÔ PHỎNG trong game — tham khảo cấu trúc xổ số kiến thiết truyền
 * thống Việt Nam (lịch đài, giờ quay, cơ cấu giải) nhưng kết quả quay là
 * mô phỏng phía máy chủ game, KHÔNG phải kết quả chính thức, vé không đổi
 * ra tiền thật. File thuần dữ liệu/hàm, dùng chung cho client và server.
 *
 * Catalog 64 mẫu vé: 63 tỉnh/thành (theo đơn vị hành chính trước sáp nhập,
 * khớp tên các đài quay truyền thống) + 1 mẫu kỷ niệm của quán. Không phải
 * tỉnh nào cũng là đài quay riêng: đài chơi được theo lịch 21 đài Nam,
 * 14 đài Trung và miền Bắc quay chung luân phiên 6 đài.
 */
export type LotteryRegion = "bac" | "trung" | "nam";

export const LOTTERY_DISCLAIMER =
  "Tiền trong game • Vé số mô phỏng, không phải vé số thật, không đổi ra tiền thật.";

export interface LotteryStation {
  id: string;
  name: string;
  region: LotteryRegion;
  /** Thứ quay trong tuần (0 = Chủ nhật … 6 = Thứ Bảy). */
  weekdays: number[];
  /** Giờ quay Asia/Saigon "HH:MM". */
  drawTime: string;
  digits: 5 | 6;
}

const NAM_TIME = "16:15";
const TRUNG_TIME = "17:15";
const BAC_TIME = "18:15";

export const LOTTERY_STATIONS: LotteryStation[] = [
  // Miền Nam — 21 đài, 16:15
  { id: "hcm", name: "TP. Hồ Chí Minh", region: "nam", weekdays: [1, 6], drawTime: NAM_TIME, digits: 6 },
  { id: "dong-thap", name: "Đồng Tháp", region: "nam", weekdays: [1], drawTime: NAM_TIME, digits: 6 },
  { id: "ca-mau", name: "Cà Mau", region: "nam", weekdays: [1], drawTime: NAM_TIME, digits: 6 },
  { id: "ben-tre", name: "Bến Tre", region: "nam", weekdays: [2], drawTime: NAM_TIME, digits: 6 },
  { id: "vung-tau", name: "Vũng Tàu", region: "nam", weekdays: [2], drawTime: NAM_TIME, digits: 6 },
  { id: "bac-lieu", name: "Bạc Liêu", region: "nam", weekdays: [2], drawTime: NAM_TIME, digits: 6 },
  { id: "dong-nai", name: "Đồng Nai", region: "nam", weekdays: [3], drawTime: NAM_TIME, digits: 6 },
  { id: "can-tho", name: "Cần Thơ", region: "nam", weekdays: [3], drawTime: NAM_TIME, digits: 6 },
  { id: "soc-trang", name: "Sóc Trăng", region: "nam", weekdays: [3], drawTime: NAM_TIME, digits: 6 },
  { id: "tay-ninh", name: "Tây Ninh", region: "nam", weekdays: [4], drawTime: NAM_TIME, digits: 6 },
  { id: "an-giang", name: "An Giang", region: "nam", weekdays: [4], drawTime: NAM_TIME, digits: 6 },
  { id: "binh-thuan", name: "Bình Thuận", region: "nam", weekdays: [4], drawTime: NAM_TIME, digits: 6 },
  { id: "vinh-long", name: "Vĩnh Long", region: "nam", weekdays: [5], drawTime: NAM_TIME, digits: 6 },
  { id: "binh-duong", name: "Bình Dương", region: "nam", weekdays: [5], drawTime: NAM_TIME, digits: 6 },
  { id: "tra-vinh", name: "Trà Vinh", region: "nam", weekdays: [5], drawTime: NAM_TIME, digits: 6 },
  { id: "long-an", name: "Long An", region: "nam", weekdays: [6], drawTime: NAM_TIME, digits: 6 },
  { id: "binh-phuoc", name: "Bình Phước", region: "nam", weekdays: [6], drawTime: NAM_TIME, digits: 6 },
  { id: "hau-giang", name: "Hậu Giang", region: "nam", weekdays: [6], drawTime: NAM_TIME, digits: 6 },
  { id: "tien-giang", name: "Tiền Giang", region: "nam", weekdays: [0], drawTime: NAM_TIME, digits: 6 },
  { id: "kien-giang", name: "Kiên Giang", region: "nam", weekdays: [0], drawTime: NAM_TIME, digits: 6 },
  { id: "da-lat", name: "Đà Lạt", region: "nam", weekdays: [0], drawTime: NAM_TIME, digits: 6 },
  // Miền Trung — 14 đài, 17:15
  { id: "phu-yen", name: "Phú Yên", region: "trung", weekdays: [1], drawTime: TRUNG_TIME, digits: 6 },
  { id: "hue", name: "Thừa Thiên Huế", region: "trung", weekdays: [1, 0], drawTime: TRUNG_TIME, digits: 6 },
  { id: "dak-lak", name: "Đắk Lắk", region: "trung", weekdays: [2], drawTime: TRUNG_TIME, digits: 6 },
  { id: "quang-nam", name: "Quảng Nam", region: "trung", weekdays: [2], drawTime: TRUNG_TIME, digits: 6 },
  { id: "da-nang", name: "Đà Nẵng", region: "trung", weekdays: [3, 6], drawTime: TRUNG_TIME, digits: 6 },
  { id: "khanh-hoa", name: "Khánh Hòa", region: "trung", weekdays: [3, 0], drawTime: TRUNG_TIME, digits: 6 },
  { id: "binh-dinh", name: "Bình Định", region: "trung", weekdays: [4], drawTime: TRUNG_TIME, digits: 6 },
  { id: "quang-tri", name: "Quảng Trị", region: "trung", weekdays: [4], drawTime: TRUNG_TIME, digits: 6 },
  { id: "quang-binh", name: "Quảng Bình", region: "trung", weekdays: [4], drawTime: TRUNG_TIME, digits: 6 },
  { id: "gia-lai", name: "Gia Lai", region: "trung", weekdays: [5], drawTime: TRUNG_TIME, digits: 6 },
  { id: "ninh-thuan", name: "Ninh Thuận", region: "trung", weekdays: [5], drawTime: TRUNG_TIME, digits: 6 },
  { id: "quang-ngai", name: "Quảng Ngãi", region: "trung", weekdays: [6], drawTime: TRUNG_TIME, digits: 6 },
  { id: "dak-nong", name: "Đắk Nông", region: "trung", weekdays: [6], drawTime: TRUNG_TIME, digits: 6 },
  { id: "kon-tum", name: "Kon Tum", region: "trung", weekdays: [0], drawTime: TRUNG_TIME, digits: 6 },
  // Miền Bắc — quay chung 27 giải, đài luân phiên, 18:15, vé 5 số + ký hiệu
  { id: "ha-noi", name: "Hà Nội", region: "bac", weekdays: [1, 4], drawTime: BAC_TIME, digits: 5 },
  { id: "quang-ninh", name: "Quảng Ninh", region: "bac", weekdays: [2], drawTime: BAC_TIME, digits: 5 },
  { id: "bac-ninh", name: "Bắc Ninh", region: "bac", weekdays: [3], drawTime: BAC_TIME, digits: 5 },
  { id: "hai-phong", name: "Hải Phòng", region: "bac", weekdays: [5], drawTime: BAC_TIME, digits: 5 },
  { id: "nam-dinh", name: "Nam Định", region: "bac", weekdays: [6], drawTime: BAC_TIME, digits: 5 },
  { id: "thai-binh", name: "Thái Bình", region: "bac", weekdays: [0], drawTime: BAC_TIME, digits: 5 },
];

export const stationById = (id: string) => LOTTERY_STATIONS.find((s) => s.id === id);

export const REGION_LABEL: Record<LotteryRegion, string> = {
  bac: "Miền Bắc",
  trung: "Miền Trung",
  nam: "Miền Nam",
};

/* ---------- Catalog 64 mẫu vé sưu tầm theo tỉnh/thành ---------- */
export type DesignGroup = "Miền Bắc" | "Miền Trung" | "Miền Nam" | "Miền Tây" | "Kỷ niệm quán";
export interface TicketDesign {
  id: string;
  name: string;
  group: DesignGroup;
  color: string;
  motif: string;
  /** Đài quay chơi được tương ứng (nếu tỉnh này có đài theo lịch). */
  stationId?: string;
}

const D = (
  id: string, name: string, group: DesignGroup, color: string, motif: string, stationId?: string,
): TicketDesign => ({ id, name, group, color, motif, stationId });

export const TICKET_DESIGNS: TicketDesign[] = [
  // Miền Bắc (25)
  D("ha-noi", "Hà Nội", "Miền Bắc", "#b03a2e", "🏯", "ha-noi"),
  D("ha-giang", "Hà Giang", "Miền Bắc", "#5d7a4a", "⛰️"),
  D("cao-bang", "Cao Bằng", "Miền Bắc", "#3e7a6b", "💧"),
  D("bac-kan", "Bắc Kạn", "Miền Bắc", "#4a6b8a", "🌲"),
  D("tuyen-quang", "Tuyên Quang", "Miền Bắc", "#7a5a3a", "🌿"),
  D("lao-cai", "Lào Cai", "Miền Bắc", "#6b8a5a", "🏔️"),
  D("dien-bien", "Điện Biên", "Miền Bắc", "#8a6b3a", "🌾"),
  D("lai-chau", "Lai Châu", "Miền Bắc", "#4a7a5a", "☁️"),
  D("son-la", "Sơn La", "Miền Bắc", "#a86a8a", "🌸"),
  D("yen-bai", "Yên Bái", "Miền Bắc", "#c9a13c", "🌾"),
  D("hoa-binh", "Hòa Bình", "Miền Bắc", "#3a7a8a", "🏞️"),
  D("thai-nguyen", "Thái Nguyên", "Miền Bắc", "#4a8a4a", "🍵"),
  D("lang-son", "Lạng Sơn", "Miền Bắc", "#8a4a6b", "🍑"),
  D("quang-ninh", "Quảng Ninh", "Miền Bắc", "#2e6b8a", "⛵", "quang-ninh"),
  D("bac-giang", "Bắc Giang", "Miền Bắc", "#a83a3a", "🍒"),
  D("phu-tho", "Phú Thọ", "Miền Bắc", "#7a6b3a", "🌴"),
  D("vinh-phuc", "Vĩnh Phúc", "Miền Bắc", "#5a7a8a", "🌫️"),
  D("bac-ninh", "Bắc Ninh", "Miền Bắc", "#8a3a5a", "🎵", "bac-ninh"),
  D("hai-duong", "Hải Dương", "Miền Bắc", "#6b9a5a", "🌱"),
  D("hai-phong", "Hải Phòng", "Miền Bắc", "#c23a30", "🌺", "hai-phong"),
  D("hung-yen", "Hưng Yên", "Miền Bắc", "#9a7a3a", "🍈"),
  D("thai-binh", "Thái Bình", "Miền Bắc", "#c9b13c", "🌾", "thai-binh"),
  D("ha-nam", "Hà Nam", "Miền Bắc", "#5a6b8a", "🛕"),
  D("nam-dinh", "Nam Định", "Miền Bắc", "#3a5a8a", "⛪", "nam-dinh"),
  D("ninh-binh", "Ninh Bình", "Miền Bắc", "#3e7a5a", "🛶"),
  // Miền Trung (19, gồm Tây Nguyên)
  D("thanh-hoa", "Thanh Hóa", "Miền Trung", "#8a5a3a", "🏖️"),
  D("nghe-an", "Nghệ An", "Miền Trung", "#c97a3a", "🌻"),
  D("ha-tinh", "Hà Tĩnh", "Miền Trung", "#5a8a6b", "🌊"),
  D("quang-binh", "Quảng Bình", "Miền Trung", "#3a6b7a", "🕳️", "quang-binh"),
  D("quang-tri", "Quảng Trị", "Miền Trung", "#7a4a3a", "🌉", "quang-tri"),
  D("thua-thien-hue", "Thừa Thiên Huế", "Miền Trung", "#6b3a7a", "🏯", "hue"),
  D("da-nang", "Đà Nẵng", "Miền Trung", "#2e8ab0", "🌉", "da-nang"),
  D("quang-nam", "Quảng Nam", "Miền Trung", "#c9a13c", "🏮", "quang-nam"),
  D("quang-ngai", "Quảng Ngãi", "Miền Trung", "#4a8a7a", "🧄", "quang-ngai"),
  D("binh-dinh", "Bình Định", "Miền Trung", "#b06a3a", "🥋", "binh-dinh"),
  D("phu-yen", "Phú Yên", "Miền Trung", "#3a9a8a", "🌅", "phu-yen"),
  D("khanh-hoa", "Khánh Hòa", "Miền Trung", "#2ea8c9", "🏝️", "khanh-hoa"),
  D("ninh-thuan", "Ninh Thuận", "Miền Trung", "#a83a6b", "🍇", "ninh-thuan"),
  D("binh-thuan", "Bình Thuận", "Miền Trung", "#e0a83c", "🏜️", "binh-thuan"),
  D("kon-tum", "Kon Tum", "Miền Trung", "#5a6b3a", "🌲", "kon-tum"),
  D("gia-lai", "Gia Lai", "Miền Trung", "#7a8a3a", "☕", "gia-lai"),
  D("dak-lak", "Đắk Lắk", "Miền Trung", "#8a5a2e", "🐘", "dak-lak"),
  D("dak-nong", "Đắk Nông", "Miền Trung", "#4a6b4a", "💦", "dak-nong"),
  D("lam-dong", "Lâm Đồng (Đà Lạt)", "Miền Trung", "#c96ba8", "🌸", "da-lat"),
  // Miền Nam (6)
  D("binh-phuoc", "Bình Phước", "Miền Nam", "#6b7a3a", "🌰", "binh-phuoc"),
  D("tay-ninh", "Tây Ninh", "Miền Nam", "#8a6b2e", "⛰️", "tay-ninh"),
  D("binh-duong", "Bình Dương", "Miền Nam", "#3a7ab0", "🏭", "binh-duong"),
  D("dong-nai", "Đồng Nai", "Miền Nam", "#4a9a6b", "🌳", "dong-nai"),
  D("ba-ria-vung-tau", "Bà Rịa – Vũng Tàu", "Miền Nam", "#2e9ac9", "🏖️", "vung-tau"),
  D("tp-hcm", "TP. Hồ Chí Minh", "Miền Nam", "#d94a3a", "🌆", "hcm"),
  // Miền Tây (13)
  D("long-an", "Long An", "Miền Tây", "#7ab03a", "🌾", "long-an"),
  D("tien-giang", "Tiền Giang", "Miền Tây", "#c9a13c", "🥭", "tien-giang"),
  D("ben-tre", "Bến Tre", "Miền Tây", "#4a9a5a", "🥥", "ben-tre"),
  D("tra-vinh", "Trà Vinh", "Miền Tây", "#5ab08a", "🌴", "tra-vinh"),
  D("vinh-long", "Vĩnh Long", "Miền Tây", "#a8b03a", "🍊", "vinh-long"),
  D("dong-thap", "Đồng Tháp", "Miền Tây", "#d97ab0", "🪷", "dong-thap"),
  D("an-giang", "An Giang", "Miền Tây", "#3a9a7a", "🛶", "an-giang"),
  D("kien-giang", "Kiên Giang", "Miền Tây", "#2e8a9a", "🏝️", "kien-giang"),
  D("can-tho", "Cần Thơ", "Miền Tây", "#e07a3a", "🌉", "can-tho"),
  D("hau-giang", "Hậu Giang", "Miền Tây", "#6ba83a", "🍍", "hau-giang"),
  D("soc-trang", "Sóc Trăng", "Miền Tây", "#8a5ab0", "🛕", "soc-trang"),
  D("bac-lieu", "Bạc Liêu", "Miền Tây", "#5a8ab0", "🎸", "bac-lieu"),
  D("ca-mau", "Cà Mau", "Miền Tây", "#3a7a5a", "🦀", "ca-mau"),
  // Mẫu kỷ niệm của quán — mẫu thứ 64, không phải tỉnh/thành
  D("quan-chu-ba", "Quán Chú Ba — vé kỷ niệm", "Kỷ niệm quán", "#f0a63c", "🍻"),
];

export const designById = (id: string) => TICKET_DESIGNS.find((d) => d.id === id);

/* ---------- Cơ cấu giải trong game (nghìn đồng ảo, thu nhỏ từ cơ cấu thật) ---------- */
export interface PrizeTier {
  id: string;
  name: string;
  count: number;
  /** Cách khớp số. */
  match: string;
  prizeK: number;
  odds: string;
}

export const PRIZE_TIERS_6: PrizeTier[] = [
  { id: "dac-biet", name: "Đặc biệt", count: 1, match: "Khớp đủ 6 số", prizeK: 500_000, odds: "1/1.000.000" },
  { id: "phu-dac-biet", name: "Phụ đặc biệt", count: 1, match: "Khớp 5 số cuối giải Đặc biệt", prizeK: 12_500, odds: "9/1.000.000" },
  { id: "khuyen-khich", name: "Khuyến khích", count: 1, match: "Chỉ sai 1 số ở một hàng bất kỳ so với Đặc biệt", prizeK: 1_500, odds: "≈45/1.000.000" },
  { id: "nhat", name: "Giải Nhất", count: 1, match: "Khớp 5 số cuối giải Nhất", prizeK: 7_500, odds: "10/1.000.000" },
  { id: "nhi", name: "Giải Nhì", count: 1, match: "Khớp 5 số cuối giải Nhì", prizeK: 3_750, odds: "10/1.000.000" },
  { id: "ba", name: "Giải Ba", count: 2, match: "Khớp 5 số cuối một giải Ba", prizeK: 2_500, odds: "20/1.000.000" },
  { id: "tu", name: "Giải Tư", count: 7, match: "Khớp 4 số cuối một giải Tư", prizeK: 750, odds: "≈700/1.000.000" },
  { id: "nam", name: "Giải Năm", count: 1, match: "Khớp 4 số cuối giải Năm", prizeK: 250, odds: "100/1.000.000" },
  { id: "sau", name: "Giải Sáu", count: 3, match: "Khớp 3 số cuối một giải Sáu", prizeK: 100, odds: "≈3.000/1.000.000" },
  { id: "bay", name: "Giải Bảy", count: 1, match: "Khớp 3 số cuối giải Bảy", prizeK: 50, odds: "1.000/1.000.000" },
  { id: "tam", name: "Giải Tám", count: 1, match: "Khớp 2 số cuối giải Tám", prizeK: 25, odds: "1/100" },
];

export const PRIZE_TIERS_5: PrizeTier[] = [
  { id: "dac-biet", name: "Đặc biệt", count: 1, match: "Khớp đủ 5 số và ký hiệu", prizeK: 500_000, odds: "≈1/1.000.000" },
  { id: "phu-dac-biet", name: "Phụ đặc biệt", count: 1, match: "Khớp đủ 5 số, khác ký hiệu", prizeK: 10_000, odds: "≈9/1.000.000" },
  { id: "khuyen-khich", name: "Khuyến khích", count: 1, match: "Khớp 4 số cuối giải Đặc biệt", prizeK: 100, odds: "≈1/1.000" },
  { id: "nhat", name: "Giải Nhất", count: 1, match: "Khớp đủ 5 số giải Nhất", prizeK: 5_000, odds: "1/100.000" },
  { id: "nhi", name: "Giải Nhì", count: 2, match: "Khớp đủ 5 số một giải Nhì", prizeK: 2_500, odds: "2/100.000" },
  { id: "ba", name: "Giải Ba", count: 6, match: "Khớp đủ 5 số một giải Ba", prizeK: 500, odds: "6/100.000" },
  { id: "tu", name: "Giải Tư", count: 4, match: "Khớp 4 số cuối một giải Tư", prizeK: 200, odds: "≈4/10.000" },
  { id: "nam", name: "Giải Năm", count: 6, match: "Khớp 4 số cuối một giải Năm", prizeK: 100, odds: "≈6/10.000" },
  { id: "sau", name: "Giải Sáu", count: 3, match: "Khớp 3 số cuối một giải Sáu", prizeK: 50, odds: "≈3/1.000" },
  { id: "bay", name: "Giải Bảy", count: 4, match: "Khớp 2 số cuối một giải Bảy", prizeK: 20, odds: "≈4/100" },
];

export const prizeTiersFor = (region: LotteryRegion) =>
  region === "bac" ? PRIZE_TIERS_5 : PRIZE_TIERS_6;

/* ---------- Kết quả quay + chấm vé ---------- */
export interface DrawResults {
  dacBiet: string;
  kyHieu?: string;
  nhat: string[];
  nhi: string[];
  ba: string[];
  tu: string[];
  nam: string[];
  sau: string[];
  bay: string[];
  tam?: string[];
}

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** PRNG deterministic từ seed — kết quả quay kiểm chứng lại được sau khi lộ seed. */
export function resultsFromSeed(region: LotteryRegion, seed: string): DrawResults {
  let state = hashSeed(seed) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const num = (digits: number) =>
    String(Math.floor(next() * 10 ** digits)).padStart(digits, "0");
  const list = (count: number, digits: number) =>
    Array.from({ length: count }, () => num(digits));
  if (region === "bac") {
    return {
      dacBiet: num(5),
      kyHieu: `${1 + Math.floor(next() * 9)}ĐB`,
      nhat: list(1, 5), nhi: list(2, 5), ba: list(6, 5),
      tu: list(4, 4), nam: list(6, 4), sau: list(3, 3), bay: list(4, 2),
    };
  }
  return {
    dacBiet: num(6),
    nhat: list(1, 5), nhi: list(1, 5), ba: list(2, 5),
    tu: list(7, 4), nam: list(1, 4), sau: list(3, 3), bay: list(1, 3), tam: list(1, 2),
  };
}

const suffix = (value: string, digits: number) => value.slice(-digits);

/** Chấm một vé: trả giải cao nhất trúng (một vé lĩnh một giải cao nhất). */
export function evaluateTicket(
  region: LotteryRegion,
  number: string,
  symbol: string,
  results: DrawResults,
  prizeMultiplier = 1,
): { tierId: string; tierName: string; prizeK: number } | null {
  const tiers = prizeTiersFor(region);
  const prizeOf = (id: string) => {
    const tier = tiers.find((t) => t.id === id);
    return tier
      ? { tierId: tier.id, tierName: tier.name, prizeK: Math.round(tier.prizeK * prizeMultiplier) }
      : null;
  };
  const candidates: Array<ReturnType<typeof prizeOf>> = [];
  const db = results.dacBiet;
  if (region === "bac") {
    if (number === db && symbol === (results.kyHieu ?? "")) candidates.push(prizeOf("dac-biet"));
    else if (number === db) candidates.push(prizeOf("phu-dac-biet"));
    else if (suffix(number, 4) === suffix(db, 4)) candidates.push(prizeOf("khuyen-khich"));
    if (results.nhat.includes(number)) candidates.push(prizeOf("nhat"));
    if (results.nhi.includes(number)) candidates.push(prizeOf("nhi"));
    if (results.ba.includes(number)) candidates.push(prizeOf("ba"));
    if (results.tu.some((n) => suffix(number, 4) === n)) candidates.push(prizeOf("tu"));
    if (results.nam.some((n) => suffix(number, 4) === n)) candidates.push(prizeOf("nam"));
    if (results.sau.some((n) => suffix(number, 3) === n)) candidates.push(prizeOf("sau"));
    if (results.bay.some((n) => suffix(number, 2) === n)) candidates.push(prizeOf("bay"));
  } else {
    if (number === db) candidates.push(prizeOf("dac-biet"));
    else if (suffix(number, 5) === suffix(db, 5)) candidates.push(prizeOf("phu-dac-biet"));
    else {
      let diff = 0;
      for (let i = 0; i < 6; i++) if (number[i] !== db[i]) diff++;
      if (diff === 1) candidates.push(prizeOf("khuyen-khich"));
    }
    if (results.nhat.some((n) => suffix(number, 5) === n)) candidates.push(prizeOf("nhat"));
    if (results.nhi.some((n) => suffix(number, 5) === n)) candidates.push(prizeOf("nhi"));
    if (results.ba.some((n) => suffix(number, 5) === n)) candidates.push(prizeOf("ba"));
    if (results.tu.some((n) => suffix(number, 4) === n)) candidates.push(prizeOf("tu"));
    if (results.nam.some((n) => suffix(number, 4) === n)) candidates.push(prizeOf("nam"));
    if (results.sau.some((n) => suffix(number, 3) === n)) candidates.push(prizeOf("sau"));
    if (results.bay.some((n) => suffix(number, 3) === n)) candidates.push(prizeOf("bay"));
    if ((results.tam ?? []).some((n) => suffix(number, 2) === n)) candidates.push(prizeOf("tam"));
  }
  const wins = candidates.filter((c): c is NonNullable<typeof c> => !!c);
  if (!wins.length) return null;
  return wins.sort((a, b) => b.prizeK - a.prizeK)[0] ?? null;
}

/* ---------- Lịch quay theo giờ Asia/Saigon (UTC+7, không DST) ---------- */
export interface SaigonParts {
  date: string; // YYYY-MM-DD
  weekday: number; // 0 CN … 6 T7
  minutes: number; // phút trong ngày
}

export function saigonParts(at: Date): SaigonParts {
  const shifted = new Date(at.getTime() + 7 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return {
    date: `${y}-${m}-${d}`,
    weekday: shifted.getUTCDay(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

export function addDays(date: string, days: number): string {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function weekdayOf(date: string): number {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Thời điểm quay (ISO UTC) của một đài vào một ngày. */
export function drawAtIso(station: LotteryStation, date: string): string {
  const [hh = 16, mm = 15] = station.drawTime.split(":").map(Number);
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh - 7, mm)).toISOString();
}

/** Kỳ quay sắp tới của một đài (hôm nay nếu chưa tới giờ quay, không thì ngày đài quay tiếp theo). */
export function nextDraw(station: LotteryStation, now: Date): { date: string; drawAt: string } {
  const parts = saigonParts(now);
  const [hh = 16, mm = 15] = station.drawTime.split(":").map(Number);
  for (let offset = 0; offset < 8; offset++) {
    const date = addDays(parts.date, offset);
    if (!station.weekdays.includes(weekdayOf(date))) continue;
    if (offset === 0 && parts.minutes >= hh * 60 + mm) continue;
    return { date, drawAt: drawAtIso(station, date) };
  }
  const date = addDays(parts.date, 7);
  return { date, drawAt: drawAtIso(station, date) };
}

/** Các đài quay trong một ngày (theo lịch tuần). */
export function stationsOn(date: string): LotteryStation[] {
  const weekday = weekdayOf(date);
  return LOTTERY_STATIONS.filter((s) => s.weekdays.includes(weekday));
}

export const WEEKDAY_LABEL = [
  "Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy",
];
