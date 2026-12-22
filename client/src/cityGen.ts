/**
 * Sinh bản đồ thành phố quanh quán (bán kính hiển thị 5 km, tỉ lệ nén cho game).
 * Deterministic theo seed + miền + mật độ: cùng seed luôn ra cùng thành phố.
 * Quán nằm ở góc tây-bắc của ngã tư chính: đường ngang z∈[5.2,12.2],
 * đường dọc x∈[10.5,17.5]. Lưới đường cách nhau 26 đơn vị thế giới.
 * 1 đơn vị ≈ 14,7 m hiển thị (340 đơn vị = 5 km) — tỉ lệ nén để đi/ lái được.
 */

export type CityQuality = "low" | "medium" | "high";
export type CityDensity = "sparse" | "normal" | "dense";

export interface CitySettings {
  seed: number;
  density: CityDensity;
  quality: CityQuality;
  /** Kiểu miền hiển thị: auto = theo cảnh đang chơi. */
  regionStyle: "auto" | "bac" | "trung" | "nam" | "tay";
}

export const CITY_RADIUS = 340; // đơn vị thế giới = 5 km hiển thị
export const METERS_PER_UNIT = 5000 / CITY_RADIUS;
export const ROAD_SPACING = 26;
export const ROAD_WIDTH = 7;
export const MAIN_ROAD_Z = 8.7; // tâm đường ngang trước quán
export const CROSS_ROAD_X = 14; // tâm đường dọc bên hông quán

export function formatDistance(units: number): string {
  const m = units * METERS_PER_UNIT;
  if (m < 950) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(1).replace(".", ",")} km`;
}

/* ---------- lưu cài đặt theo tài khoản (localStorage trên máy) ---------- */
const DEFAULT_SETTINGS: CitySettings = {
  seed: 20261222, density: "normal", quality: "medium", regionStyle: "auto",
};
let storageUser = "guest";
let settings: CitySettings = { ...DEFAULT_SETTINGS };
let loadedFor = "";
const listeners = new Set<() => void>();

function storageKey() {
  return `gqn-city-${storageUser}`;
}
function loadSettings() {
  if (loadedFor === storageUser) return;
  loadedFor = storageUser;
  try {
    const raw = localStorage.getItem(storageKey());
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CitySettings>;
      settings = {
        seed: typeof parsed.seed === "number" ? parsed.seed : DEFAULT_SETTINGS.seed,
        density: parsed.density ?? DEFAULT_SETTINGS.density,
        quality: parsed.quality ?? DEFAULT_SETTINGS.quality,
        regionStyle: parsed.regionStyle ?? DEFAULT_SETTINGS.regionStyle,
      };
      return;
    }
  } catch { /* localStorage bị chặn: dùng mặc định */ }
  settings = { ...DEFAULT_SETTINGS };
}
export function setCityStorageUser(username: string | null) {
  storageUser = username || "guest";
  loadSettings();
  listeners.forEach((fn) => fn());
}
export function getCitySettings(): CitySettings {
  loadSettings();
  return settings;
}
export function updateCitySettings(patch: Partial<CitySettings>) {
  loadSettings();
  settings = { ...settings, ...patch };
  try { localStorage.setItem(storageKey(), JSON.stringify(settings)); } catch { /* bỏ qua */ }
  listeners.forEach((fn) => fn());
}
export function subscribeCitySettings(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ---------- RNG deterministic ---------- */
export function hashSeed(...parts: number[]): number {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    h ^= (p | 0) + 0x9e3779b9 + ((h << 6) >>> 0) + (h >>> 2);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
  }
  return h >>> 0;
}
export function rngFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- dữ liệu thành phố ---------- */
export type BuildingKind = "shop" | "house" | "apartment" | "office" | "park" | "parking";
export interface CityBuilding {
  x: number; z: number; w: number; d: number; h: number;
  color: string; roofColor: string; signColor: string;
  kind: BuildingKind; floors: number; litRatio: number; seed: number;
}
export interface CityPoi {
  id: string; name: string; kind: string; icon: string;
  x: number; z: number; color: string;
}

const PALETTES: Record<string, string[]> = {
  bac: ["#e8dcc0", "#d9c9a3", "#cfe0d8", "#e5cfae", "#d8b48f", "#c9d4e2", "#ead9c2", "#b7c9b0", "#e2c4b0", "#f0e6d2"],
  trung: ["#f2dfae", "#e8c98f", "#d9e4c8", "#f0d8b8", "#cfe0e2", "#eac9a0", "#f4e8c8", "#d8b8a8", "#c8d8b8", "#efe0c0"],
  nam: ["#f4e3b8", "#ffd9a0", "#cfe8d8", "#f8e8c8", "#d8e6f2", "#f2c9a8", "#e8f0d0", "#f6d8c0", "#c8e0e8", "#fdf0d0"],
  tay: ["#e8e8c0", "#d8ecc8", "#f2e2b0", "#cfe4d8", "#f6e8c8", "#d0e8e0", "#ead8a8", "#c8dcb8", "#f0e0c0", "#dcecc8"],
};
const ROOFS = ["#8a4a38", "#6b4a3a", "#7a5a44", "#5d6b74", "#93503c", "#4f5e66", "#a05a40"];
const SIGNS = ["#ff5a4a", "#ffb340", "#3ecf6e", "#3ea6ff", "#ff7ac0", "#ffd93c", "#2ee6c8", "#ff8a3c"];

export const STREET_NAMES_EW = [
  "Đường Nguyễn Huệ", "Đường Lê Lợi", "Đường Trần Hưng Đạo", "Đường Hai Bà Trưng",
  "Đường Võ Văn Tần", "Đường Cách Mạng Tháng 8", "Đường Điện Biên Phủ", "Đường Hoàng Văn Thụ",
  "Đường Phan Chu Trinh", "Đường Lý Thường Kiệt", "Đường Quang Trung", "Đường Nguyễn Trãi",
];
export const STREET_NAMES_NS = [
  "Đường Pasteur", "Đường Nam Kỳ Khởi Nghĩa", "Đường Tôn Đức Thắng", "Đường Đinh Tiên Hoàng",
  "Đường Bà Huyện Thanh Quan", "Đường Trương Định", "Đường Phạm Ngọc Thạch", "Đường Lê Duẩn",
  "Đường Nguyễn Đình Chiểu", "Đường Võ Thị Sáu", "Đường Trần Quốc Thảo", "Đường Kỳ Đồng",
];
export function streetNameEW(index: number): string {
  return STREET_NAMES_EW[((index % STREET_NAMES_EW.length) + STREET_NAMES_EW.length) % STREET_NAMES_EW.length] ?? "Đường chính";
}
export function streetNameNS(index: number): string {
  return STREET_NAMES_NS[((index % STREET_NAMES_NS.length) + STREET_NAMES_NS.length) % STREET_NAMES_NS.length] ?? "Đường dọc";
}

/** Tâm đường dọc thứ k (k=0 là đường bên hông quán). */
export function roadX(k: number): number { return CROSS_ROAD_X + k * ROAD_SPACING; }
/** Tâm đường ngang thứ k (k=0 là đường trước quán). */
export function roadZ(k: number): number { return MAIN_ROAD_Z + k * ROAD_SPACING; }

/** Đại lộ chéo cắt qua thành phố (góc phụ thuộc seed). */
export function diagonalAngle(seed: number): number {
  const r = rngFrom(hashSeed(seed, 777))();
  return (r < 0.5 ? 1 : -1) * (0.55 + r * 0.35);
}
export function distToDiagonal(seed: number, x: number, z: number): number {
  const a = diagonalAngle(seed);
  // đường thẳng qua điểm (-60, 60) hướng (cos a, sin a)
  const px = x + 60;
  const pz = z - 60;
  return Math.abs(-Math.sin(a) * px + Math.cos(a) * pz);
}

/** Kênh/sông: dải cong phía nam thành phố khi miền phù hợp. */
export function hasRiver(region: string, backdrop: string): boolean {
  return region === "tay" || backdrop === "river" || backdrop === "port" || backdrop === "sea";
}
export function riverZAt(seed: number, x: number): number {
  const phase = rngFrom(hashSeed(seed, 4242))() * Math.PI * 2;
  return 150 + Math.sin(x / 90 + phase) * 26;
}

const POI_DEFS: Array<{ name: string; kind: string; icon: string; color: string }> = [
  { name: "Chợ trung tâm", kind: "market", icon: "🛒", color: "#ffb340" },
  { name: "Công viên bờ kênh", kind: "park", icon: "🌳", color: "#3ecf6e" },
  { name: "Trường THPT Nguyễn Du", kind: "school", icon: "🏫", color: "#3ea6ff" },
  { name: "Bệnh viện đa khoa", kind: "hospital", icon: "🏥", color: "#ff5a4a" },
  { name: "Bến xe buýt", kind: "bus", icon: "🚌", color: "#ffd93c" },
  { name: "Chợ đêm ẩm thực", kind: "market", icon: "🍢", color: "#ff7ac0" },
  { name: "Sân vận động phường", kind: "stadium", icon: "⚽", color: "#2ee6c8" },
  { name: "Thư viện quận", kind: "library", icon: "📚", color: "#b48cff" },
  { name: "Bãi đỗ xe trung tâm", kind: "parking", icon: "🅿️", color: "#8a9099" },
  { name: "Cầu qua kênh", kind: "bridge", icon: "🌉", color: "#3ea6ff" },
  { name: "Phố đi bộ", kind: "walking", icon: "🚶", color: "#ffb340" },
  { name: "Trạm xăng góc phố", kind: "fuel", icon: "⛽", color: "#ff8a3c" },
];

/** POI deterministic: đặt trên các ngã tư quanh quán, xa dần theo vòng. */
export function cityPois(seed: number, region: string, backdrop: string): CityPoi[] {
  const rng = rngFrom(hashSeed(seed, 9001));
  const pois: CityPoi[] = [];
  POI_DEFS.forEach((def, i) => {
    if (def.kind === "bridge" && !hasRiver(region, backdrop)) return;
    const ring = 1 + Math.floor(i / 3);
    const angle = (i / POI_DEFS.length) * Math.PI * 2 + rng() * 0.7;
    let x = Math.cos(angle) * ring * ROAD_SPACING * (1.6 + rng() * 0.9);
    let z = Math.sin(angle) * ring * ROAD_SPACING * (1.6 + rng() * 0.9);
    if (def.kind === "bridge") {
      x = roadX(2);
      z = riverZAt(seed, x);
    } else {
      // snap vào góc block gần nhất để nằm cạnh đường
      x = roadX(Math.round((x - CROSS_ROAD_X) / ROAD_SPACING)) + ROAD_WIDTH / 2 + 3;
      z = roadZ(Math.round((z - MAIN_ROAD_Z) / ROAD_SPACING)) + ROAD_WIDTH / 2 + 3;
    }
    const dist = Math.hypot(x, z);
    if (dist > CITY_RADIUS - 30) {
      x *= (CITY_RADIUS - 40) / dist;
      z *= (CITY_RADIUS - 40) / dist;
    }
    pois.push({ id: `poi-${i}`, ...def, x, z });
  });
  return pois;
}

/**
 * Nhà trong một block (bx,bz là chỉ số block giữa các đường).
 * Block của quán (bx=-1,bz=-1 chứa gốc tọa độ) để trống cho cảnh quán chi tiết.
 */
export function blockBuildings(
  seed: number, region: string, backdrop: string, density: CityDensity,
  bx: number, bz: number,
): CityBuilding[] {
  const x0 = roadX(bx) + ROAD_WIDTH / 2;
  const x1 = roadX(bx + 1) - ROAD_WIDTH / 2;
  const z0 = roadZ(bz) + ROAD_WIDTH / 2;
  const z1 = roadZ(bz + 1) - ROAD_WIDTH / 2;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  if (Math.hypot(cx, cz) > CITY_RADIUS) return [];
  if (bx === -1 && bz === -1) return []; // lô quán
  const rng = rngFrom(hashSeed(seed, bx * 131 + 7, bz * 197 + 13));
  const palette = PALETTES[region] ?? PALETTES.nam ?? [];
  const river = hasRiver(region, backdrop);
  const out: CityBuilding[] = [];

  // công viên / bãi đỗ xe nguyên block thỉnh thoảng
  const roll = rng();
  if (roll < 0.07) {
    out.push({
      x: cx, z: cz, w: x1 - x0 - 2, d: z1 - z0 - 2, h: 0.25,
      color: "#3a6b3f", roofColor: "#2e5d33", signColor: "#3ecf6e",
      kind: "park", floors: 0, litRatio: 0, seed: hashSeed(seed, bx, bz, 5),
    });
    return out;
  }
  if (roll < 0.11) {
    out.push({
      x: cx, z: cz, w: x1 - x0 - 2, d: z1 - z0 - 2, h: 0.18,
      color: "#565b63", roofColor: "#454a52", signColor: "#ffd93c",
      kind: "parking", floors: 0, litRatio: 0, seed: hashSeed(seed, bx, bz, 6),
    });
    return out;
  }

  const cols = density === "dense" ? 4 : density === "sparse" ? 2 : 3;
  const rows = cols;
  const cellW = (x1 - x0) / cols;
  const cellD = (z1 - z0) / rows;
  const distCenter = Math.hypot(cx, cz);
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const r = rng();
      const px = x0 + cellW * (i + 0.5);
      const pz = z0 + cellD * (j + 0.5);
      if (r < (density === "sparse" ? 0.3 : 0.12)) continue; // sân trống / hẻm
      // chừa lô tạp hoá Cô Sáu ngay đối diện quán, bên kia đường ngang
      if (px > -8 && px < 8 && pz > 11 && pz < 22) continue;
      if (distToDiagonal(seed, px, pz) < 6.5) continue; // đại lộ chéo
      if (river && Math.abs(pz - riverZAt(seed, px)) < 9) continue; // kênh
      // không che mặt tiền quán: hàng nhà sát phía đông/bắc lô quán thấp thôi
      const nearQuan = Math.abs(px) < 26 && Math.abs(pz) < 26;
      const heightBase = distCenter < 60 ? 5.5 : distCenter < 150 ? 8 : 11;
      const floors = Math.max(1, Math.round(1 + rng() * (nearQuan ? 2.2 : heightBase / 2.6)));
      const kind: BuildingKind = floors >= 6 ? (rng() < 0.5 ? "apartment" : "office")
        : rng() < 0.55 ? "shop" : "house";
      out.push({
        x: px + (rng() - 0.5) * 0.7,
        z: pz + (rng() - 0.5) * 0.7,
        w: cellW * (0.72 + rng() * 0.22),
        d: cellD * (0.72 + rng() * 0.22),
        h: floors * 1.55 + 0.5,
        color: palette[Math.floor(rng() * palette.length)] ?? "#e8dcc0",
        roofColor: ROOFS[Math.floor(rng() * ROOFS.length)] ?? "#7a5a44",
        signColor: SIGNS[Math.floor(rng() * SIGNS.length)] ?? "#ffb340",
        kind, floors,
        litRatio: 0.35 + rng() * 0.5,
        seed: hashSeed(seed, bx * 31 + i, bz * 37 + j),
      });
    }
  }
  return out;
}

/** Va chạm AABB với nhà sinh ra gần điểm (x,z); trả vị trí đã đẩy ra ngoài. */
export function collideCity(
  seed: number, region: string, backdrop: string, density: CityDensity,
  x: number, z: number, radius: number,
): [number, number] {
  let cx = x;
  let cz = z;
  const bx = Math.floor((cx - CROSS_ROAD_X) / ROAD_SPACING);
  const bz = Math.floor((cz - MAIN_ROAD_Z) / ROAD_SPACING);
  for (let i = bx - 1; i <= bx + 1; i++) {
    for (let j = bz - 1; j <= bz + 1; j++) {
      if (i === -1 && j === -1) continue;
      for (const b of blockBuildings(seed, region, backdrop, density, i, j)) {
        if (b.kind === "park" || b.kind === "parking") continue;
        const hw = b.w / 2 + radius;
        const hd = b.d / 2 + radius;
        const dx = cx - b.x;
        const dz = cz - b.z;
        if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
          const pushX = hw - Math.abs(dx);
          const pushZ = hd - Math.abs(dz);
          if (pushX < pushZ) cx = b.x + Math.sign(dx || 1) * hw;
          else cz = b.z + Math.sign(dz || 1) * hd;
        }
      }
    }
  }
  return [cx, cz];
}

/** Tên quận/phường theo hướng + khoảng cách, cho bản đồ. */
export function districtName(x: number, z: number): string {
  const d = Math.hypot(x, z) * METERS_PER_UNIT;
  if (d < 600) return "Phường trung tâm — quanh quán";
  const angle = Math.atan2(z, x);
  const names = ["Khu phía đông", "Khu đông nam", "Khu phía nam", "Khu tây nam",
    "Khu phía tây", "Khu tây bắc", "Khu phía bắc", "Khu đông bắc"];
  const idx = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
  return names[idx] ?? "Khu dân cư";
}
