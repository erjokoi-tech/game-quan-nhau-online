import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, setFailureNoticeText } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import {
  CUSTOMER_LINES, CUSTOMER_NAMES, DISHES, HOMETOWNS, ITEMS, MAX_LEVEL, QUESTS, RARITY_COLOR,
  OWNER_ROADMAP, TIERS, UNIFORM_THEMES, VIP_PLANS, VIP_THEMES, VIP_TIERS, XP_LEVELS,
  baseStoves, defaultCustomerStats, guestTitle, levelFromXp, levelSpeedBonus,
  normalizeGameState, tierForLevel, tierIndexForLevel, vipPlanOf, xpMultiplier,
  type Character, type GameState, type Item, type StatKey, type VipPlanId
} from "./gameData";
import {
  DEFAULT_SCENE_ID, REGIONS, sceneById, scenesByRegion, type RegionId, type Scene,
} from "./regions";
import { isAudioRunning, resumeAudio, setConceptAmbience, setMusicOn, setSfxOn, sfx, startMusic } from "./audio";
import { CameraDock, RoamHud, Tavern3D, createRoamState, type CameraPreset, type RoamState, type SceneVisual, type TableOverlay } from "./Tavern3D";
import { DishImage } from "./DishImage";
import { cityPois, getCitySettings, setCityStorageUser } from "./cityGen";
import { CustomerMode, type GuestPanelId } from "./CustomerMode";
import { MarketDay, type MarketCartLine } from "./MarketDay";
import {
  PREP_TASKS, defaultOwnerMarketState, dishPortionsFromStock, ingredientById, marketOffer,
  missingForDish, recipeForDish, stockByIngredient,
  type MarketLot, type MarketTransport,
} from "../../server/src/marketCatalog";
import { SocialTable } from "./SocialTable";
import {
  OwnerOpsPanel, complianceEventVisual, dueComplianceEvent,
  financeBaseInputs, type OwnerOpsPurchaseReq, type OwnerOpsTab,
} from "./OwnerOpsPanel";
import { expiryBadgeCount, menuIsStale } from "./expiry";
import {
  activeUpgradeLevel, computeFinanceModel, defaultOwnerOpsState, materialById, sceneStyleById,
  type DailyFinance, type SceneStyleId,
} from "../../server/src/ownerOpsCatalog";
import { GlobalMusicBar, OwnerMusicDock } from "./MusicPlayer";
import { AdminPanel } from "./AdminPanel";
import { AdminNotificationBell } from "./AdminNotifications";
import { FullscreenButton } from "./FullscreenButton";
import { formatEffects, useSurpriseEvents } from "./SurpriseEventLayer";
import { useHudChrome } from "./HudChrome";
import tavernNight from "./assets/tavern-night.webp";
import streetDay from "./assets/street-day.webp";
import {
  Backpack, Beer, Bike, BookOpen, Building2, CalendarDays, Camera, CarTaxiFront, ChefHat, Coins,
  CookingPot, Crown, Droplets, Fan, Flame, Flashlight, Footprints, GlassWater, ImagePlus,
  Compass, Heart, Lamp, Leaf, Lightbulb, Lock, LockOpen, Map as MapIcon, MapPin, Mic, Moon, Music, NotebookPen, Package, Pause, Phone, Play, Settings2, X,
  Refrigerator, Search, Shirt, ShoppingBasket, Sparkles, Speaker, Star, Store, Sun,
  Shield, Table2, Target, Trash2, Trophy, User, Users, Volume2, VolumeX, Wallet, Zap, type LucideIcon
} from "lucide-react";

const FIELDS = actionFields<typeof Actions>();
const TOKEN_KEY = "gqn-token"; // token phiên NHỚ đăng nhập (localStorage, 30 ngày)
const SESSION_TOKEN_KEY = "gqn-session-token"; // token phiên ngắn (sessionStorage, đóng trình duyệt là mất)
const REMEMBERED_USER_KEY = "gqn-remembered-username"; // chỉ tên đăng nhập, KHÔNG bao giờ lưu mật khẩu
function readStoredToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(SESSION_TOKEN_KEY); }
  catch { return null; }
}
function storeAuthToken(token: string, username: string, remember: boolean) {
  try {
    if (remember) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(REMEMBERED_USER_KEY, username);
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } else {
      sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REMEMBERED_USER_KEY);
    }
  } catch { /* bỏ qua */ }
}
function clearStoredAuth(forgetUsername = true) {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    if (forgetUsername) localStorage.removeItem(REMEMBERED_USER_KEY);
  } catch { /* bỏ qua */ }
}

function initialState(character: Character): GameState {
  return {
    character, day: 1, energy: 100, money: 800, xp: 0, reputation: 10, civil: 0,
    ingredients: 24, owned: ["apron", "charcoal-stove"], equipped: ["apron", "charcoal-stove"],
    questsDone: [], flags: {}, dayFlags: [],
    stats: { served: 0, earned: 0, shifts: 0, lost: 0 },
    log: ["Ngày 1: Về phụ quán chú Ba ở hẻm ẩm thực Quận 4. Hành trình từ quán cóc đến chuỗi nhà hàng bắt đầu."],
    storySeen: false, chapterDone: false,
    mode: "owner", customer: defaultCustomerStats(), empireDone: false,
    regionId: "nam", sceneId: DEFAULT_SCENE_ID, visitedScenes: [DEFAULT_SCENE_ID],
    customSceneName: "", customSceneActive: false,
    market: defaultOwnerMarketState(1),
    ownerOps: defaultOwnerOpsState(1),
  };
}

function bonusOf(g: GameState): Record<StatKey, number> {
  const b: Record<StatKey, number> = { speed: 0, patience: 0, tip: 0, rep: 0, atmosphere: 0, hygiene: 0, civil: 0, cook: 0, customers: 0 };
  for (const id of g.equipped) {
    const item = ITEMS.find((i) => i.id === id);
    if (!item) continue;
    (Object.keys(item.stats) as StatKey[]).forEach((k) => { b[k] += item.stats[k] ?? 0; });
  }
  if (g.character.hometown === "saigon") b.patience += 5;
  if (g.character.hometown === "mientay") b.cook += 5;
  const staff = tierForLevel(levelFromXp(g.xp)).staff;
  b.cook += staff * 3;
  b.patience += staff * 2;
  b.speed += staff * 2;
  if (g.ownerOps) {
    const day = g.day;
    b.cook += activeUpgradeLevel(g.ownerOps, "kitchen", day) * 3;
    b.speed += activeUpgradeLevel(g.ownerOps, "staff", day) * 4;
    b.patience += activeUpgradeLevel(g.ownerOps, "tables", day) * 4
      + sceneStyleById(g.ownerOps.sceneStyleId).patiencePct;
    b.customers += activeUpgradeLevel(g.ownerOps, "facade", day) * 3
      + activeUpgradeLevel(g.ownerOps, "space", day) * 4;
    b.atmosphere += activeUpgradeLevel(g.ownerOps, "sound", day) * 2
      + activeUpgradeLevel(g.ownerOps, "space", day) * 2;
    b.hygiene += activeUpgradeLevel(g.ownerOps, "hygiene", day) * 5;
    b.rep += activeUpgradeLevel(g.ownerOps, "facade", day);
    b.tip += sceneStyleById(g.ownerOps.sceneStyleId).tipPct;
    for (const u of Object.values(g.ownerOps.upgrades)) {
      if (u) b.rep += materialById(u.materialId).reputation;
    }
  }
  return b;
}
function tableCount(g: GameState): number {
  const tier = tierForLevel(levelFromXp(g.xp));
  const itemTables = g.equipped.reduce((n, id) => n + (ITEMS.find((i) => i.id === id)?.extraTables ?? 0), 0);
  const upgradeTables = g.ownerOps
    ? Math.floor(activeUpgradeLevel(g.ownerOps, "tables", g.day) / 3)
      + Math.floor(activeUpgradeLevel(g.ownerOps, "space", g.day) / 3)
    : 0;
  return Math.min(8, 4 + tier.extraTables + itemTables + upgradeTables);
}
const fmtMoney = (k: number) => `${k.toLocaleString("vi-VN")}k`;
const itemById = (id: string) => ITEMS.find((i) => i.id === id);
const dishPrice = (price: number, level: number) => Math.round(price * tierForLevel(level).priceMul);
/** VIP do máy chủ quyết định (admin cấp); client không tự suy ra từ level/uy tín. */
function isVip(_g: GameState, serverVip = false): boolean {
  return serverVip;
}

function grantItem(g: GameState, id: string, msgs: string[]) {
  if (g.owned.includes(id)) return;
  g.owned.push(id);
  if (!g.equipped.includes(id)) g.equipped.push(id);
  const item = itemById(id);
  if (item) msgs.push(`Nhận vật phẩm: ${item.name} (${item.rarity})`);
}

/** Cộng XP, thưởng tiền mỗi level, cột mốc 10 level có câu chuyện + thưởng lớn. */
function addXp(g: GameState, amount: number, msgs: string[]) {
  const before = levelFromXp(g.xp);
  g.xp += amount;
  const after = levelFromXp(g.xp);
  for (let lv = before + 1; lv <= after; lv++) {
    const reward = Math.round(70 * Math.pow(lv, 1.35));
    g.money += reward;
    msgs.push(`Lên Level ${lv}! Thưởng ${fmtMoney(reward)}.`);
    sfx("levelup");
    if (lv % 10 === 0 || lv === MAX_LEVEL) {
      const tier = tierForLevel(lv);
      const milestoneBonus = Math.round(1200 * Math.pow(tierIndexForLevel(lv) + 1, 1.6));
      g.money += milestoneBonus;
      msgs.push(`Cột mốc Lv${lv}: ${tier.name}. Thưởng thêm ${fmtMoney(milestoneBonus)}. ${tier.story}`);
      g.log.unshift(`Lv${lv} — ${tier.name}: ${tier.story}`);
      if (lv === 20) grantItem(g, "garden-umbrella", msgs);
      if (lv === 40) grantItem(g, "aquarium", msgs);
      if (lv === 60) grantItem(g, "pos-system", msgs);
      if (lv === 80) grantItem(g, "cold-truck", msgs);
      if (lv === MAX_LEVEL) {
        grantItem(g, "empire-sign", msgs);
        g.empireDone = true;
        msgs.push("HUYỀN THOẠI LV99: Đế chế quán nhậu Chú Ba hoàn thành. Từ bàn nhựa vỉa hè đến chuỗi nhà hàng toàn quốc — mà hồn quán vẫn còn nguyên.");
      }
    }
  }
}

function checkQuests(g: GameState, msgs: string[]) {
  const done = (id: string) => g.questsDone.includes(id);
  const complete = (id: string, apply: () => void) => {
    if (done(id)) return;
    g.questsDone.push(id);
    const q = QUESTS.find((x) => x.id === id);
    msgs.push(`Nhiệm vụ xong: ${q?.title ?? id} — thưởng ${q?.reward ?? ""}`);
    apply();
    sfx("bell");
  };
  const level = levelFromXp(g.xp);
  if (g.stats.served >= 5) complete("q1", () => addXp(g, 60, msgs));
  if (g.flags.boughtIngredients) complete("q2", () => addXp(g, 40, msgs));
  if (g.flags.metLinh) complete("q3", () => grantItem(g, "order-book", msgs));
  if (g.flags.metTuan) complete("q4", () => grantItem(g, "flashlight", msgs));
  if (g.reputation >= 30) complete("q5", () => { g.money += 120; });
  if (g.flags.baTamTaught) complete("q6", () => addXp(g, 150, msgs));
  if (g.owned.includes("string-lights")) complete("q7", () => undefined);
  if (g.civil >= 5) complete("q8", () => grantItem(g, "water-tank", msgs));
  if (g.flags.metKhang) complete("q9", () => addXp(g, 200, msgs));
  if (level >= 10 && g.stats.served >= 120) {
    complete("q10", () => {
      grantItem(g, "recipe-page", msgs);
      grantItem(g, "japan-knife", msgs);
      g.chapterDone = true;
      msgs.push("Hoàn thành Chương 1! Trang công thức nước chấm đã tìm thấy. Hành trình lên chuỗi nhà hàng bắt đầu.");
    });
  }
  const milestoneQuests: Array<[number, string]> = [
    [10, "q11"], [20, "q12"], [30, "q13"], [40, "q14"], [50, "q15"],
    [60, "q16"], [70, "q17"], [80, "q18"], [90, "q19"], [99, "q20"],
  ];
  for (const [lv, qid] of milestoneQuests) {
    if (level >= lv) {
      complete(qid, () => {
        g.money += Math.round(800 * Math.pow(lv / 10, 1.7));
        if (lv === 99) g.empireDone = true;
      });
    }
  }
  if ((g.customer?.visits ?? 0) >= 5) complete("q21", () => addXp(g, 300, msgs));
  if (g.civil >= 50) complete("q22", () => addXp(g, 500, msgs));
}

/* ---------- Nhân vật & bối cảnh (bán chân thực) ---------- */
const HAIR_COLORS = ["#201612", "#4a2c14", "#8a5a2b", "#2b4a8a"];
const SKIN_COLORS = ["#f2c79b", "#e0a878", "#b97a4e"];
const OUTFIT_COLORS = ["#1e7fd9", "#e5484d", "#2f9e5f", "#ffb340"];
export function CharacterAvatar({ character, size = 72 }: { character: Character; size?: number }) {
  const hair = HAIR_COLORS[character.hair] ?? HAIR_COLORS[0];
  const skin = SKIN_COLORS[character.skin] ?? SKIN_COLORS[0];
  const outfit = OUTFIT_COLORS[character.outfit] ?? OUTFIT_COLORS[0];
  const longHair = character.gender === "nu";
  return (
    <svg width={size} height={size * 1.5} viewBox="0 0 100 150" role="img" aria-label={`Nhân vật ${character.name}`}>
      <ellipse cx="50" cy="145" rx="26" ry="4" fill="rgba(0,0,0,.35)" />
      {longHair && <path d="M28 22 Q24 66 30 84 L70 84 Q76 66 72 22 Q50 8 28 22Z" fill={hair} />}
      <path d="M38 96 L36 136 L46 136 L48 104 L52 104 L54 136 L64 136 L62 96Z" fill="#333c4d" />
      <path d="M34 136 h14 v6 h-16 q-2-4 2-6Z" fill="#2a2420" />
      <path d="M52 136 h14 q4 2 2 6 h-16Z" fill="#2a2420" />
      <path d="M30 58 Q20 78 24 98" stroke={outfit} strokeWidth="11" fill="none" strokeLinecap="round" />
      <path d="M70 58 Q80 78 76 98" stroke={outfit} strokeWidth="11" fill="none" strokeLinecap="round" />
      <circle cx="24" cy="100" r="5.5" fill={skin} />
      <circle cx="76" cy="100" r="5.5" fill={skin} />
      <path d="M32 52 Q50 44 68 52 L64 100 Q50 104 36 100Z" fill={outfit} />
      <path d="M40 58 L60 58 L62 102 Q50 105 38 102Z" fill="#e8dcc4" />
      <path d="M40 58 L60 58 L60.6 66 L39.4 66Z" fill="#c9b18c" />
      <rect x="44" y="84" width="12" height="9" rx="1.5" fill="none" stroke="#b39a72" strokeWidth="1.6" />
      <rect x="45" y="40" width="10" height="12" rx="3" fill={skin} />
      <ellipse cx="33" cy="30" rx="3.4" ry="5" fill={skin} />
      <ellipse cx="67" cy="30" rx="3.4" ry="5" fill={skin} />
      <ellipse cx="50" cy="29" rx="16.5" ry="19" fill={skin} />
      <path d="M33.5 28 Q32 8 50 8 Q68 8 66.5 28 Q64 16 54 15 Q42 14 36 20 Q34 24 33.5 28Z" fill={hair} />
      {longHair && <path d="M33 24 Q30 48 34 62 L40 62 Q36 42 38 26Z" fill={hair} />}
      {longHair && <path d="M67 24 Q70 48 66 62 L60 62 Q64 42 62 26Z" fill={hair} />}
      <path d="M40 28.5 q3.4-2 6.8-.4" stroke={hair} strokeWidth="1.7" fill="none" strokeLinecap="round" />
      <path d="M53.2 28.1 q3.4-1.6 6.8.4" stroke={hair} strokeWidth="1.7" fill="none" strokeLinecap="round" />
      <ellipse cx="43.5" cy="32.5" rx="1.9" ry="2.4" fill="#241a14" />
      <ellipse cx="56.5" cy="32.5" rx="1.9" ry="2.4" fill="#241a14" />
      <path d="M50 34 q1.6 4-.6 5.6" stroke="rgba(120,70,45,.55)" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      <path d="M45.5 43.5 q4.5 3 9 0" stroke="#9c5a4a" strokeWidth="2" fill="none" strokeLinecap="round" />
      <ellipse cx="39" cy="40" rx="3.6" ry="2" fill="rgba(220,130,100,.28)" />
      <ellipse cx="61" cy="40" rx="3.6" ry="2" fill="rgba(220,130,100,.28)" />
    </svg>
  );
}

function TavernScene({ character, compact = false, day = false, scene, fill = false }: {
  character?: Character; compact?: boolean; day?: boolean; scene?: Scene; fill?: boolean;
}) {
  return (
    <div className={`relative overflow-hidden ${fill ? "absolute inset-0 h-full" : compact ? "h-44 sm:h-52" : "h-64 sm:h-80"}`}>
      <img src={day ? streetDay : tavernNight}
        alt={day ? "Khu phố Việt Nam ban ngày với sạp chợ và bàn ghế nhựa vỉa hè"
          : "Quán nhậu vỉa hè về đêm: bàn nhựa xanh, ghế đỏ, bếp than bốc khói, xe máy và dây đèn vàng"}
        className="absolute inset-0 h-full w-full object-cover [filter:saturate(.74)_contrast(.97)_sepia(.08)]" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/10" aria-hidden="true" />
      <div className="absolute bottom-3 left-3 max-w-[78%] rounded-lg bg-black/50 px-3 py-1.5 backdrop-blur-sm">
        <div className="text-sm font-black tracking-wide text-amber-100">
          QUÁN CHÚ BA{scene ? ` — ${scene.place}` : ""}
        </div>
        <div className="text-[11px] font-medium text-amber-100/80">
          {scene
            ? `${scene.ambience} · ${scene.weather} · đặc sản: ${scene.specialtyName}`
            : day ? "Khu phố ban ngày · đi chợ, gặp gỡ, chuẩn bị mở quán" : "Ốc · lẩu · đồ nướng vỉa hè · đêm Sài Gòn"}
        </div>
      </div>
      {character && (
        <div className="anim-floaty absolute bottom-1 right-3 drop-shadow-[0_6px_10px_rgba(0,0,0,.55)]">
          <CharacterAvatar character={character} size={compact ? 52 : 68} />
        </div>
      )}
    </div>
  );
}

function SpeakerAvatar({ speaker, character }: { speaker: string; character: Character }) {
  if (speaker === character.name) return <CharacterAvatar character={character} size={44} />;
  const presets: Record<string, Character> = {
    "Chú Ba": { name: "Chú Ba", gender: "nam", hair: 0, skin: 1, outfit: 3, hometown: "saigon" },
    "Bà Tám": { name: "Bà Tám", gender: "nu", hair: 2, skin: 1, outfit: 1, hometown: "saigon" },
    "Linh": { name: "Linh", gender: "nu", hair: 0, skin: 0, outfit: 2, hometown: "saigon" },
    "Tuấn": { name: "Tuấn", gender: "nam", hair: 0, skin: 1, outfit: 0, hometown: "saigon" },
    "Khang": { name: "Khang", gender: "nam", hair: 0, skin: 0, outfit: 0, hometown: "saigon" },
  };
  const preset = presets[speaker];
  if (preset) return <CharacterAvatar character={preset} size={44} />;
  return (
    <span className="flex h-16 w-11 items-center justify-center rounded-xl bg-black/35 text-amber-200" aria-hidden="true">
      <BookOpen size={22} />
    </span>
  );
}

const ITEM_ICONS: Record<string, LucideIcon> = {
  apron: Shirt, "blue-table": Table2, "red-chair": Table2, "ice-box": Package,
  "charcoal-stove": Flame, "old-fan": Fan, "kitchen-knife": ChefHat, "order-book": NotebookPen,
  flashlight: Flashlight, "clean-towel": Sparkles, shoes: Footprints, "iron-pan": CookingPot,
  "mini-fridge": Refrigerator, "string-lights": Lightbulb, "bluetooth-speaker": Speaker,
  "water-tank": GlassWater, "steel-cart": ShoppingBasket, "hand-menu": BookOpen,
  "japan-knife": ChefHat, "gas-stove": Flame, "karaoke-speaker": Music,
  "beer-fridge": Refrigerator, "bargain-book": NotebookPen, "old-photo": Camera,
  "copper-pot": CookingPot, "neon-sign": Lightbulb, "delivery-bike": Bike,
  "grandpa-knives": ChefHat, "recipe-page": BookOpen, "first-table": Trophy,
  "garden-umbrella": Lamp, "aquarium": Droplets, "regional-recipe": BookOpen,
  "vip-room": Crown, "pos-system": Wallet, "branch-sign": Store,
  "cold-truck": Package, "master-chef": ChefHat, "national-brand": Star,
  "central-kitchen": Building2, "franchise-kit": Users, "empire-sign": Crown,
};

function sceneVisual(
  scene: Scene, photoUrls: Array<string | null>, customActive: boolean,
  game?: GameState, previewStyleId?: SceneStyleId | null,
): SceneVisual {
  const ops = game?.ownerOps;
  const style = sceneStyleById(previewStyleId ?? ops?.sceneStyleId);
  const upgradeLevels: Partial<Record<string, number>> = {};
  if (ops && game) {
    for (const trackId of ["facade", "tables", "kitchen", "cold", "sound", "hygiene", "staff", "space", "safety"] as const) {
      upgradeLevels[trackId] = activeUpgradeLevel(ops, trackId, game.day);
    }
  }
  const tablesMat = ops?.upgrades.tables ? materialById(ops.upgrades.tables.materialId) : null;
  return {
    regionId: scene.regionId,
    facade: style.facade,
    awning: style.awning,
    sky: style.sky,
    accent: style.accent,
    backdrop: style.backdrop,
    photoUrls: customActive ? photoUrls : [],
    styleId: style.id,
    signText: style.signText,
    signBg: style.signBg,
    signFg: style.signFg,
    tableColor: tablesMat && ops!.upgrades.tables!.level > 0 ? tablesMat.color : style.tableColor,
    chairColor: style.chairColor,
    lightColor: style.lightColor,
    kitchenSide: style.kitchenSide,
    cameraPos: style.cameraPos,
    cameraTarget: style.cameraTarget,
    layoutMode: ops?.compliance.layoutMode ?? "mixed",
    boundaryOn: ops?.compliance.boundaryOn ?? true,
    upgradeLevels,
  };
}

/* ---------- Ca phục vụ ban đêm 3D (tính giờ) ---------- */
interface Customer {
  name: string; line: string; dishId: string; patience: number; maxPatience: number;
  seed: number; stage: "order" | "request"; request: "water" | "ride" | null; requestTime: number;
}
interface TableState { id: number; customer: Customer | null; floatText: string | null; }
interface Cooking { uid: number; dishId: string; remain: number; total: number; qualityScore: number; costK: number; }
interface TrayItem { uid: number; dishId: string; qualityScore: number; costK: number; readyAtLeft: number; }
export interface ShiftResult {
  revenue: number; tips: number; served: number; lost: number; xp: number;
  civil: number; repDelta: number; ingredientsLeft: number; stars: number;
  inventoryLeft: MarketLot[];
  reserveLeft: number;
  soldOutDishIds: string[];
  marketSpendK: number;
  revenueDishK: number;
  revenueDrinkK: number;
  cogsK: number;
  emergencyK: number;
  discounts: Record<string, { pct: number; day: number }>;
  removedDishIds: string[];
}

const DISH_CATEGORY: Record<string, string> = {
  squid: "Đồ nướng", chicken: "Đồ nướng", beef: "Đồ nướng", "ga-dalat": "Đồ nướng",
  "muc-mot-nang": "Đồ nướng", signature: "Signature",
  snail: "Ốc xào", tofu: "Món xào", "oc-huong": "Ốc xào", "hai-san": "Hải sản",
  peanut: "Lai rai", "nem-chua": "Lai rai",
  hotpot: "Lẩu", "lau-mam": "Lẩu", "lau-phu-quoc": "Lẩu", "bun-bo": "Món nước",
  beer: "Đồ uống", tea: "Đồ uống", "bia-hoi-hn": "Đồ uống",
};
let uidCounter = 1;
function spawnCustomer(
  level: number, patienceBonus: number, specialtyDishId: string,
  allowedDishIds?: string[],
): Customer {
  const unlocked = DISHES.filter((d) => d.reqLevel <= level);
  const planned = allowedDishIds?.length
    ? unlocked.filter((d) => allowedDishIds.includes(d.id))
    : unlocked;
  const available = planned.length ? planned : unlocked;
  const specialty = available.find((d) => d.id === specialtyDishId);
  const dish = (specialty && Math.random() < 0.35)
    ? specialty
    : available[Math.floor(Math.random() * available.length)] ?? DISHES[0]!;
  const maxPatience = (30 - Math.min(10, level * 0.12)) * (1 + patienceBonus / 100) * (0.85 + Math.random() * 0.4);
  return {
    name: CUSTOMER_NAMES[Math.floor(Math.random() * CUSTOMER_NAMES.length)] ?? "Khách quen",
    line: CUSTOMER_LINES[Math.floor(Math.random() * CUSTOMER_LINES.length)] ?? "",
    dishId: dish.id, patience: maxPatience, maxPatience,
    seed: Math.floor(Math.random() * 100), stage: "order", request: null, requestTime: 0,
  };
}

function NightShift({ game, scene, photoUrls, vipTier, vipCapacity, onFinish }: {
  game: GameState;
  scene: Scene;
  photoUrls: Array<string | null>;
  vipTier: VipPlanId;
  vipCapacity: number;
  onFinish: (r: ShiftResult) => void;
}) {
  const level = levelFromXp(game.xp);
  const tier = tierForLevel(level);
  const bonus = useMemo(() => bonusOf(game), [game]);
  const plan = vipPlanOf(vipTier);
  const levelBonus = levelSpeedBonus(level);
  const marketState = game.market;
  const todayMenuPlan = marketState && marketState.planDay === game.day ? marketState.menuPlan : {};
  const plannedDishIds = Object.entries(todayMenuPlan)
    .filter(([, portions]) => portions > 0).map(([dishId]) => dishId);
  const prepTasksDone = marketState && marketState.prepDay === game.day ? marketState.prepDone : [];
  const prepCookBonus = PREP_TASKS
    .filter((task) => prepTasksDone.includes(task.id))
    .reduce((sum, task) => sum + task.cookBonus, 0);
  const prepQualityBonus = PREP_TASKS
    .filter((task) => prepTasksDone.includes(task.id))
    .reduce((sum, task) => sum + task.qualityBonus, 0);
  const cookReduction = Math.min(60, levelBonus + bonus.cook + plan.cook + prepCookBonus);
  const serveBonus = Math.min(80, levelBonus + bonus.speed + plan.serve);
  const patienceBonus = bonus.patience + plan.patience;
  const effectiveCookSec = (dish: (typeof DISHES)[number]) =>
    Math.max(0.25, dish.cookSec * (1 - cookReduction / 100));
  const tablesTotal = tableCount(game);
  const ops = game.ownerOps;
  const sceneStyle = sceneStyleById(ops?.sceneStyleId);
  const menuStale = menuIsStale(game);
  const [discounts, setDiscounts] = useState<Record<string, { pct: number; day: number }>>(
    () => ({ ...(ops?.discounts ?? {}) }));
  const [removedDishIds, setRemovedDishIds] = useState<string[]>([]);
  const discountOf = (dishId: string) =>
    discounts[dishId]?.day === game.day ? discounts[dishId]!.pct : 0;
  const duration = 75 + Math.min(45, level);
  const [timeLeft, setTimeLeft] = useState(duration);
  const [tables, setTables] = useState<TableState[]>(() =>
    Array.from({ length: tablesTotal }, (_, i) => ({
      id: i, floatText: null,
      customer: i < Math.min(3, tablesTotal)
        ? spawnCustomer(level, patienceBonus, scene.specialtyDishId, plannedDishIds) : null,
    })));
  const [cooking, setCooking] = useState<Cooking[]>([]);
  const [tray, setTray] = useState<TrayItem[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  // Giữ cả lô quá hạn trong state để cảnh báo/chặn bán; stockByIngredient và
  // consumeForDish chỉ dùng lô còn hạn, lô quá hạn thành hao hụt cuối ngày.
  const [inventory, setInventory] = useState<MarketLot[]>(() =>
    (marketState?.inventory ?? [])
      .filter((lot) => lot.qty > 0)
      .map((lot) => ({ ...lot })));
  const initialStockQty = inventory
    .filter((lot) => lot.expiresDay >= game.day)
    .reduce((sum, lot) => sum + lot.qty, 0);
  const [reserve, setReserve] = useState(() => Math.max(0, game.ingredients - initialStockQty));
  const [ingredients, setIngredients] = useState(game.ingredients);
  const [soldOutDishIds, setSoldOutDishIds] = useState<string[]>([]);
  const [servedByDish, setServedByDish] = useState<Record<string, number>>({});
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [stats, setStats] = useState({ revenue: 0, tips: 0, served: 0, lost: 0, xp: 0, civil: 0, repDelta: 0, revenueDishK: 0, revenueDrinkK: 0, cogsK: 0, emergencyK: 0 });
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [panel, setPanel] = useState<null | "kitchen" | "bag" | "help">(null);
  const [sheetMode, setSheetMode] = useState<"peek" | "half" | "full">(() => {
    try { const v = localStorage.getItem("owner-kitchen-sheet-v2"); return v === "peek" || v === "full" ? v : "half"; } catch { return "half"; }
  });
  const [bonusDetailsOpen, setBonusDetailsOpen] = useState(false);
  const [menuScope, setMenuScope] = useState<"needed" | "all">("needed");
  const [focusedTable, setFocusedTable] = useState<number | null>(null);
  const [queueCollapsed, setQueueCollapsed] = useState(false);
  const [, setMusicFrameOpen] = useState(false);
  // Rail đơn gọn bên trái: món mới hiện toast ~2,6s rồi ẩn xuống icon + dòng nhỏ.
  const [expandedOrderTable, setExpandedOrderTable] = useState<number | null>(null);
  const [orderToast, setOrderToast] = useState<{ tableId: number; dishId: string; customerName: string } | null>(null);
  const [railSettingsOpen, setRailSettingsOpen] = useState(false);
  const [railHidden, setRailHidden] = useState(false);
  const [railActivity, setRailActivity] = useState(0);
  const [railPrefs, setRailPrefs] = useState<{ size: "small" | "medium"; autoHideSec: number }>(() => {
    try {
      const raw = localStorage.getItem("owner-order-rail");
      if (raw) {
        const parsed = JSON.parse(raw) as { size?: string; autoHideSec?: number };
        return {
          size: parsed.size === "medium" ? "medium" : "small",
          autoHideSec: [0, 5, 10].includes(parsed.autoHideSec ?? 0) ? (parsed.autoHideSec ?? 0) : 0,
        };
      }
    } catch { /* bỏ qua */ }
    return { size: "small", autoHideSec: 0 };
  });
  const saveRailPrefs = (next: { size: "small" | "medium"; autoHideSec: number }) => {
    setRailPrefs(next);
    try { localStorage.setItem("owner-order-rail", JSON.stringify(next)); } catch { /* bỏ qua */ }
  };
  const [lastServed, setLastServed] = useState<{ tableId: number; dishName: string } | null>(null);
  // Bảng bếp/khay: mặc định gọn, neo sát thanh menu bên phải (cách một khe
  // nhỏ, không che icon/nhạc/badge đơn), vừa một màn hình và ĐÃ KHÓA để chuột không kéo
  // nhầm to/nhỏ/dời chỗ. Chỉ khi người chơi bấm mở khóa mới kéo/chỉnh được;
  // bố cục tùy chỉnh sau đó mới được nhớ (khóa v2 — bỏ bố cục cũ quá to).
  type KitchenDock = "default" | "float" | "left" | "right" | "top" | "bottom" | "center";
  interface KitchenLayout {
    x: number; y: number; w: number; h: number;
    dock: KitchenDock; trayRatio: number; minimized: boolean; locked: boolean;
  }
  const kitchenOrientation = () =>
    typeof window !== "undefined" && window.innerHeight > window.innerWidth
      ? "portrait" : "landscape";
  const kitchenStorageKey = (orientation = kitchenOrientation()) =>
    `owner-kitchen-layout-v2-${orientation}`;
  const defaultKitchenLayout = (): KitchenLayout => kitchenOrientation() === "portrait"
    ? { x: 6, y: 96, w: 320, h: 500, dock: "default", trayRatio: 0.22, minimized: false, locked: true }
    : { x: 180, y: 96, w: 400, h: 500, dock: "default", trayRatio: 0.22, minimized: false, locked: true };
  const parseKitchenLayout = (raw: string | null): KitchenLayout => {
    const fallback = defaultKitchenLayout();
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw) as Partial<KitchenLayout>;
      const docks: KitchenDock[] = ["default", "float", "left", "right", "top", "bottom", "center"];
      return {
        x: Math.max(0, Math.min(1600, parsed.x ?? fallback.x)),
        y: Math.max(0, Math.min(1200, parsed.y ?? fallback.y)),
        w: Math.max(280, Math.min(920, parsed.w ?? fallback.w)),
        h: Math.max(320, Math.min(820, parsed.h ?? fallback.h)),
        dock: parsed.dock && docks.includes(parsed.dock) ? parsed.dock : fallback.dock,
        trayRatio: Math.max(0.14, Math.min(0.6, parsed.trayRatio ?? fallback.trayRatio)),
        minimized: !!parsed.minimized,
        locked: parsed.locked !== false,
      };
    } catch { return fallback; }
  };
  const [kitchenLayout, setKitchenLayout] = useState<KitchenLayout>(() => {
    try { return parseKitchenLayout(localStorage.getItem(kitchenStorageKey())); }
    catch { return defaultKitchenLayout(); }
  });
  const kitchenLayoutRef = useRef(kitchenLayout);
  kitchenLayoutRef.current = kitchenLayout;
  const kitchenContainerRef = useRef<HTMLDivElement>(null);
  const kitchenPanelRef = useRef<HTMLDivElement>(null);
  const saveKitchenLayout = useCallback((next: KitchenLayout) => {
    setKitchenLayout(next);
    kitchenLayoutRef.current = next;
    try {
      localStorage.setItem(
        kitchenStorageKey(window.innerHeight > window.innerWidth ? "portrait" : "landscape"),
        JSON.stringify(next),
      );
    } catch { /* bỏ qua */ }
  }, []);
  // Xoay máy: nạp bố cục đã nhớ cho hướng mới (dọc = bottom sheet, ngang = panel bên).
  useEffect(() => {
    let lastOrientation = kitchenOrientation();
    const onResize = () => {
      const nextOrientation = kitchenOrientation();
      if (nextOrientation === lastOrientation) return;
      lastOrientation = nextOrientation;
      try {
        setKitchenLayout(parseKitchenLayout(localStorage.getItem(kitchenStorageKey(nextOrientation))));
      } catch { setKitchenLayout(defaultKitchenLayout()); }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const clampKitchen = useCallback((next: KitchenLayout): KitchenLayout => {
    const container = kitchenContainerRef.current;
    const cw = container?.clientWidth ?? window.innerWidth;
    const ch = container?.clientHeight ?? window.innerHeight;
    // Chừa dock dọc bên phải (màn ≥640px), HUD trên và dock dưới.
    const rightReserve = cw >= 640 ? 58 : 6;
    const w = Math.max(280, Math.min(next.w, Math.max(280, cw - rightReserve - 6)));
    const h = Math.max(320, Math.min(next.h, Math.max(320, ch - 116)));
    return {
      ...next, w, h,
      x: Math.max(4, Math.min(next.x, Math.max(4, cw - w - rightReserve))),
      y: Math.max(48, Math.min(next.y, Math.max(48, ch - h - 64))),
    };
  }, []);
  type KitchenDragMode =
    | "move" | "divider" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
  const resizeDragRef = useRef<{
    mode: KitchenDragMode;
    startX: number; startY: number;
    startLayout: KitchenLayout;
  } | null>(null);
  const pinchRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; layout: KitchenLayout } | null>(null);
  const panelRectInContainer = () => {
    const panelEl = kitchenPanelRef.current;
    const container = kitchenContainerRef.current;
    if (!panelEl || !container) return null;
    const pr = panelEl.getBoundingClientRect();
    const cr = container.getBoundingClientRect();
    return { x: pr.left - cr.left, y: pr.top - cr.top, w: pr.width, h: pr.height };
  };
  const startResize = (mode: KitchenDragMode) => (e: ReactPointerEvent) => {
    // Đã khóa: chuột/chạm không dời, không kéo to-nhỏ, không chụm phóng thu.
    if (kitchenLayoutRef.current.locked) { e.stopPropagation(); return; }
    const rect = panelRectInContainer();
    const base = rect
      ? { ...kitchenLayoutRef.current, x: rect.x, y: rect.y, w: rect.w, h: rect.h }
      : kitchenLayoutRef.current;
    resizeDragRef.current = {
      mode, startX: e.clientX, startY: e.clientY, startLayout: base,
    };
    if (mode === "move") {
      pinchRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current.size === 2) {
        const pts = [...pinchRef.current.values()];
        pinchStartRef.current = {
          dist: Math.hypot((pts[0]?.x ?? 0) - (pts[1]?.x ?? 0), (pts[0]?.y ?? 0) - (pts[1]?.y ?? 0)),
          layout: base,
        };
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
  };
  const moveResize = (e: ReactPointerEvent) => {
    if (kitchenLayoutRef.current.locked) return;
    // Chụm hai ngón trên thanh tiêu đề: phóng/thu khung bếp.
    if (pinchRef.current.has(e.pointerId)) {
      pinchRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current.size === 2 && pinchStartRef.current) {
        const pts = [...pinchRef.current.values()];
        const dist = Math.hypot(
          (pts[0]?.x ?? 0) - (pts[1]?.x ?? 0),
          (pts[0]?.y ?? 0) - (pts[1]?.y ?? 0),
        );
        const ratio = Math.max(0.55, Math.min(1.9, dist / Math.max(40, pinchStartRef.current.dist)));
        const base = pinchStartRef.current.layout;
        const w = base.w * ratio;
        const h = base.h * ratio;
        setKitchenLayout(clampKitchen({
          ...base, dock: "float", w, h,
          x: base.x + (base.w - w) / 2,
          y: base.y + (base.h - h) / 2,
        }));
        return;
      }
    }
    const drag = resizeDragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const base = drag.startLayout;
    if (drag.mode === "divider") {
      const ratio = Math.max(0.14, Math.min(0.6, base.trayRatio + dy / Math.max(200, base.h)));
      setKitchenLayout((prev) => ({ ...prev, trayRatio: ratio }));
      return;
    }
    if (drag.mode === "move") {
      setKitchenLayout(clampKitchen({ ...base, dock: "float", x: base.x + dx, y: base.y + dy }));
      return;
    }
    const next = { ...base, dock: "float" as KitchenDock };
    if (drag.mode.includes("e")) next.w = base.w + dx;
    if (drag.mode.includes("s")) next.h = base.h + dy;
    if (drag.mode.includes("w")) { next.w = base.w - dx; next.x = base.x + dx; }
    if (drag.mode.includes("n")) { next.h = base.h - dy; next.y = base.y + dy; }
    // Kẹp kích thước tối thiểu mà không nhảy vị trí khi kéo cạnh trái/trên.
    if (next.w < 280) { if (drag.mode.includes("w")) next.x -= 280 - next.w; next.w = 280; }
    if (next.h < 320) { if (drag.mode.includes("n")) next.y -= 320 - next.h; next.h = 320; }
    setKitchenLayout(clampKitchen(next));
  };
  const endResize = (e?: ReactPointerEvent) => {
    if (e) pinchRef.current.delete(e.pointerId);
    if (pinchRef.current.size < 2) pinchStartRef.current = null;
    const drag = resizeDragRef.current;
    if (drag) {
      let next = clampKitchen(kitchenLayoutRef.current);
      // Thả gần mép thì tự neo (snap) vào vị trí đó.
      if (drag.mode === "move") {
        const container = kitchenContainerRef.current;
        const cw = container?.clientWidth ?? window.innerWidth;
        const ch = container?.clientHeight ?? window.innerHeight;
        if (next.y <= 58) next = { ...next, dock: "top" };
        else if (next.y + next.h >= ch - 76) next = { ...next, dock: "bottom" };
        else if (next.x <= 14) next = { ...next, dock: "left" };
        else if (next.x + next.w >= cw - (cw >= 640 ? 66 : 14)) next = { ...next, dock: "right" };
      }
      saveKitchenLayout(next);
    }
    resizeDragRef.current = null;
  };
  // Vị trí/kích thước thật nằm ở theme.css (.gqn-kitchen-*): mặc định neo
  // sát thanh menu phải, luôn chừa dock phải + dock dưới, vừa một màn hình.
  const kitchenPanelStyle = (): CSSProperties => ({
    ["--kw" as string]: `${kitchenLayout.w}px`,
    ["--kh" as string]: `${kitchenLayout.h}px`,
    ...(kitchenLayout.dock === "float"
      ? { left: kitchenLayout.x, top: kitchenLayout.y }
      : {}),
  });
  const kitchenDockClass = `gqn-kitchen-panel gqn-kitchen-${kitchenLayout.dock}`;
  const [orderFlash, setOrderFlash] = useState(false);
  const [alertSound, setAlertSound] = useState(() => {
    try { return localStorage.getItem("owner-order-alert-sound") !== "0"; } catch { return true; }
  });
  const [autoServe, setAutoServe] = useState(() => {
    try { return localStorage.getItem("owner-auto-serve") === "1"; } catch { return false; }
  });
  const knownOrdersRef = useRef<Set<string> | null>(null);
  const orderToastTimerRef = useRef<number | null>(null);
  const urgentNotifiedRef = useRef<Set<string>>(new Set());
  const autoServeAtRef = useRef(0);
  const musicOpenRef = useRef(false);
  const [menuSearch, setMenuSearch] = useState("");
  const [menuCategory, setMenuCategory] = useState("Tất cả");
  const [highlightDishId, setHighlightDishId] = useState<string | null>(null);
  const [menuCollapsed, setMenuCollapsed] = useState(() => {
    try { return localStorage.getItem("owner-menu-collapsed-v2") === "1"; } catch { return false; }
  });
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("free");
  const [roam, setRoam] = useState(false);
  const [roamSky, setRoamSky] = useState<"night" | "dusk" | "day">("night");
  const roamStateRef = useRef<RoamState>(createRoamState());
  const [, setRoamTick] = useState(0);
  useEffect(() => {
    if (!roam) return;
    const iv = window.setInterval(() => setRoamTick((t) => t + 1), 220);
    return () => window.clearInterval(iv);
  }, [roam]);
  const [resetNonce] = useState(0);
  const [eventMsg, setEventMsg] = useState(
    `Khách bắt đầu vào ${scene.place}. Kéo để xoay camera quanh quán, bấm món ở bếp để nấu!`,
  );
  // 1.000 tình huống bất ngờ quanh quán: tự xuất hiện ngẫu nhiên trong ca tối,
  // lựa chọn của chủ quán đổi doanh thu/uy tín/văn minh/XP/kiên nhẫn khách.
  const surprise = useSurpriseEvents({
    role: "owner",
    level,
    enabled: !paused && !ended,
    onEffect: (fx, event, choice) => {
      setStats((st) => ({
        ...st,
        revenue: st.revenue + fx.moneyK + Math.max(0, fx.loyalty) * 3,
        repDelta: st.repDelta + fx.reputation,
        civil: st.civil + fx.civil,
        xp: st.xp + fx.xp,
      }));
      if (fx.patienceSec) {
        setTables((prev) => prev.map((tb) => tb.customer && tb.customer.stage === "order"
          ? { ...tb, customer: { ...tb.customer, patience: Math.max(1, Math.min(tb.customer.maxPatience + 12, tb.customer.patience + fx.patienceSec)) } }
          : tb));
      }
      setEventMsg(`${event.icon} ${event.title} — ${choice.label}. ${choice.outcome} (${formatEffects(fx)})`);
    },
  });
  useEffect(() => { window.scrollTo({ top: 0 }); }, []);
  const spawnTimer = useRef(4);
  const stateRef = useRef({ paused, ended, timeLeft });
  stateRef.current = { paused, ended, timeLeft };
  const availabilityRef = useRef({ inventory, reserve, tray, cooking, tables, servedByDish, removedDishIds });
  availabilityRef.current = { inventory, reserve, tray, cooking, tables, servedByDish, removedDishIds };
  /** Món khách mới được gọi: trong menu hôm nay, chưa hết phần dự kiến và còn nấu được. */
  const availableDishIdsForSpawn = useCallback(() => {
    const snap = availabilityRef.current;
    const stockNow = stockByIngredient(snap.inventory, game.day);
    const candidates = (plannedDishIds.length
      ? plannedDishIds
      : DISHES.filter((d) => d.reqLevel <= level).map((d) => d.id))
      .filter((id) => !snap.removedDishIds.includes(id));
    const available = candidates.filter((dishId) => {
      const planned = todayMenuPlan[dishId] ?? 0;
      if (planned > 0) {
        const committed = (snap.servedByDish[dishId] ?? 0)
          + snap.tray.filter((t) => t.dishId === dishId).length
          + snap.cooking.filter((c) => c.dishId === dishId).length
          + snap.tables.filter((tb) => tb.customer?.stage === "order" && tb.customer.dishId === dishId).length;
        if (committed >= planned) return false;
      }
      if (snap.tray.some((t) => t.dishId === dishId) || snap.cooking.some((c) => c.dishId === dishId)) return true;
      if (dishPortionsFromStock(dishId, stockNow) > 0) return true;
      const missingUnits = missingForDish(dishId, stockNow)
        .reduce((sum, line) => sum + line.missing, 0);
      return missingUnits > 0 && snap.reserve >= missingUnits;
    });
    // Khách không bao giờ gọi món quá hạn/hết nguyên liệu tươi.
    return available;
    // todayMenuPlan/plannedDishIds cố định trong ca
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.day, level]);

  const finish = useCallback(() => {
    setEnded(true);
    sfx("bell");
  }, []);

  useEffect(() => {
    const iv = window.setInterval(() => {
      const s = stateRef.current;
      if (s.paused || s.ended) return;
      const dt = 0.2;
      setTimeLeft((t) => {
        const next = t - dt;
        if (next <= 0) { window.setTimeout(finish, 0); return 0; }
        return next;
      });
      setCooking((prev) => {
        const ready = prev.filter((c) => c.remain - dt <= 0);
        if (ready.length) {
          setTray((tr) => [...tr, ...ready.map((c) => ({
            uid: c.uid, dishId: c.dishId, qualityScore: c.qualityScore,
            costK: c.costK, readyAtLeft: s.timeLeft,
          }))]);
          setSelected((cur) => cur ?? ready[0]?.uid ?? null);
          const readyDish = DISHES.find((d) => d.id === ready[0]?.dishId);
          if (readyDish) {
            setEventMsg(`${readyDish.name} đã chín trên khay và được cầm sẵn — bấm vào bàn khách đang gọi món này để phục vụ!`);
          }
          sfx("bell");
        }
        return prev.filter((c) => c.remain - dt > 0).map((c) => ({ ...c, remain: c.remain - dt }));
      });
      spawnTimer.current -= dt;
      setTables((prev) => {
        let next = prev.map((tb) => {
          if (!tb.customer) return tb;
          const c = { ...tb.customer };
          if (c.stage === "order") {
            c.patience -= dt;
            if (c.patience <= 0) {
              setStats((st) => ({ ...st, lost: st.lost + 1, repDelta: st.repDelta - 2 }));
              setCombo(0);
              setEventMsg(`${c.name} chờ lâu quá nên bỏ về… Uy tín -2`);
              sfx("error");
              return { ...tb, customer: null, floatText: "Bỏ về" };
            }
          } else {
            c.requestTime -= dt;
            if (c.requestTime <= 0) return { ...tb, customer: null, floatText: null };
          }
          return { ...tb, customer: c };
        });
        if (spawnTimer.current <= 0 && s.timeLeft > 8) {
          spawnTimer.current = Math.max(2.2, 8 - level * 0.06 - bonus.customers * 0.05)
            / ((sceneStyle.footfallPct / 100) * (ops?.compliance.layoutMode === "sidewalk" ? 1.12 : ops?.compliance.layoutMode === "inside" ? 0.9 : 1))
            * (0.7 + Math.random() * 0.6);
          const emptyIdx = next.findIndex((tb) => !tb.customer);
          if (emptyIdx >= 0 && availableDishIdsForSpawn().length > 0) {
            next = next.map((tb, i) => i === emptyIdx
              ? {
                  ...tb,
                  customer: spawnCustomer(
                    level, patienceBonus, scene.specialtyDishId, availableDishIdsForSpawn(),
                  ),
                  floatText: null,
                }
              : tb);
          }
        }
        return next;
      });
    }, 200);
    return () => window.clearInterval(iv);
  }, [availableDishIdsForSpawn, bonus.customers, patienceBonus, finish, level, scene.specialtyDishId]);

  // Khay theo hạng VIP do máy chủ xác nhận: miễn phí cố định 3 phần ở mọi cấp.
  const traySlots = vipCapacity;
  const stoveSlots = baseStoves(level) + plan.extraStoves + (ops && activeUpgradeLevel(ops, "kitchen", game.day) >= 3 ? 1 : 0);
  const stockNow = stockByIngredient(inventory, game.day);
  const dishCost = (dish: (typeof DISHES)[number]) =>
    recipeForDish(dish.id).reduce((sum, line) => sum + line.qty, 0) || dish.ingredient;
  const missingText = (dishId: string, stock = stockNow) =>
    missingForDish(dishId, stock)
      .map((line) => `${ingredientById(line.ingredientId)?.name ?? line.ingredientId} thiếu ${line.missing} ${ingredientById(line.ingredientId)?.unit ?? ""}`)
      .join(", ");
  /**
   * Trừ nguyên liệu theo lô sắp hết hạn trước; thiếu thì dùng nguyên liệu thay
   * thế, cuối cùng mới dùng kho dự phòng cũ. Trả chất lượng món từ độ tươi lô.
   */
  const consumeForDish = (
    dishId: string,
    lotsIn: MarketLot[],
    reserveIn: number,
  ): { lots: MarketLot[]; reserve: number; qualityScore: number; usedUnits: number; costK: number } | null => {
    const recipe = recipeForDish(dishId).map((line) => ({ ...line }));
    if (!recipe.length) return { lots: lotsIn, reserve: reserveIn, qualityScore: 75, usedUnits: 0, costK: 0 };
    // Quê Miền Trung tiết kiệm nguyên liệu: bớt 1 đơn vị rau/gia vị nếu có.
    if (game.character.hometown === "mientrung") {
      const saveLine = [...recipe].reverse().find((line) =>
        ["rau-thom", "rau-song", "sa-ot", "gia-vi-lau"].includes(line.ingredientId) && line.qty > 0);
      if (saveLine) saveLine.qty = Math.max(0, saveLine.qty - 1);
    }
    const lots = lotsIn.map((lot) => ({ ...lot }))
      .sort((a, b) => a.expiresDay - b.expiresDay || a.boughtDay - b.boughtDay);
    let reserveLeft = reserveIn;
    let costK = 0;
    let qualitySum = 0;
    let qualityUnits = 0;
    let usedUnits = 0;
    for (const line of recipe) {
      let need = line.qty;
      const ing = ingredientById(line.ingredientId);
      const candidateIds = [line.ingredientId, ...(ing?.substituteId ? [ing.substituteId] : [])];
      for (const candidateId of candidateIds) {
        for (const lot of lots) {
          if (need <= 0) break;
          if (lot.ingredientId !== candidateId || lot.qty <= 0) continue;
          if (lot.expiresDay < game.day) continue; // quá hạn: tuyệt đối không nấu
          const take = Math.min(need, lot.qty);
          lot.qty -= take;
          costK += take * lot.unitCostK;
          need -= take;
          usedUnits += take;
          qualitySum += take * (lot.qualityScore - (candidateId === line.ingredientId ? 0 : 8));
          qualityUnits += take;
        }
        if (need <= 0) break;
      }
      if (need > 0) {
        if (reserveLeft < need) return null;
        reserveLeft -= need;
        costK += need * (ing?.basePriceK ?? 5);
        usedUnits += need;
        qualitySum += need * 58;
        qualityUnits += need;
      }
    }
    const qualityScore = Math.max(35, Math.min(99, Math.round(
      (qualityUnits ? qualitySum / qualityUnits : 75) + prepQualityBonus,
    )));
    return {
      lots: lots.filter((lot) => lot.qty > 0),
      reserve: reserveLeft,
      qualityScore,
      usedUnits,
      costK: Math.round(costK),
    };
  };
  const canCookDish = (dishId: string, lots = inventory, reserveQty = reserve) =>
    consumeForDish(dishId, lots, reserveQty) !== null;
  /** Trạng thái hạn của món theo lô hiện tại trong ca. */
  const dishExpiryOf = (dishId: string) => {
    const ingredientIds = new Set<string>();
    for (const line of recipeForDish(dishId)) {
      ingredientIds.add(line.ingredientId);
      const sub = ingredientById(line.ingredientId)?.substituteId;
      if (sub) ingredientIds.add(sub);
    }
    const related = inventory.filter((lot) => lot.qty > 0 && ingredientIds.has(lot.ingredientId));
    const freshPortions = dishPortionsFromStock(dishId, stockNow);
    if (freshPortions <= 0 && related.some((lot) => lot.expiresDay < game.day)) return "expired" as const;
    if (related.some((lot) => lot.expiresDay === game.day)) return "today" as const;
    if (related.some((lot) => lot.expiresDay === game.day + 1)) return "soon" as const;
    return "ok" as const;
  };
  const cookDish = (dishId: string) => {
    if (ended || paused) return;
    const dish = DISHES.find((d) => d.id === dishId);
    if (!dish) return;
    if (dish.reqLevel > level) { setEventMsg(`${dish.name} mở ở Level ${dish.reqLevel} — lên cấp quán để bán món này.`); sfx("error"); return; }
    if (removedDishIds.includes(dishId)) {
      setEventMsg(`${dish.name} đã gỡ khỏi menu hôm nay — khách thấy món này không bán hôm nay.`);
      sfx("error"); return;
    }
    if (dishExpiryOf(dishId) === "expired") {
      setEventMsg(`⛔ ${dish.name} đã quá hạn nguyên liệu — không nấu/bán được. Bỏ lô cũ, mua tươi thay thế hoặc gỡ món khỏi menu.`);
      sfx("error"); return;
    }
    if (cooking.length + tray.length >= traySlots) {
      setEventMsg(plan.id === "free"
        ? `Khay miễn phí đầy ${traySlots}/3 phần — phục vụ bớt món chín. VIP Đồng mở khay 4–5, Bạc 5–6, Vàng 6–8, Kim Cương 8–10 phần.`
        : `Khay ${plan.name} đang đầy ${traySlots} phần! Phục vụ hoặc bỏ bớt món đã chín trước.`);
      sfx("error"); return;
    }
    if (cooking.length >= stoveSlots) {
      setEventMsg(`Bếp đang bận ${cooking.length}/${stoveSlots} bếp — chờ món chín hoặc lên cấp/VIP để thêm bếp.`);
      sfx("error"); return;
    }
    const consumed = consumeForDish(dishId, inventory, reserve);
    if (!consumed) {
      setSoldOutDishIds((prev) => prev.includes(dishId) ? prev : [...prev, dishId]);
      setEventMsg(`Hết nguyên liệu cho ${dish.name}: ${missingText(dishId) || "kho không đủ"}. Bấm “Mua gấp đúng phần thiếu” trong thực đơn hoặc đổi món cho khách.`);
      sfx("error");
      return;
    }
    setInventory(consumed.lots);
    setReserve(consumed.reserve);
    setIngredients((n) => Math.max(0, n - consumed.usedUnits));
    const cookSec = effectiveCookSec(dish);
    setCooking((prev) => [...prev, {
      uid: uidCounter++, dishId, remain: cookSec, total: cookSec,
      qualityScore: consumed.qualityScore, costK: consumed.costK,
    }]);
    setHighlightDishId(dishId);
    setEventMsg(`Đang nấu ${dish.name} (${cookSec.toFixed(1)}s, chất lượng nguyên liệu ${consumed.qualityScore}/100) — chín sẽ hiện chip nhỏ để bưng ra bàn.`);
    sfx("cook");
  };

  const trayAgeSec = (t: TrayItem) => Math.max(0, t.readyAtLeft - timeLeft);
  const trayExpired = (t: TrayItem) => trayAgeSec(t) > 45;
  const clickTable = (tableId: number) => {
    if (ended || paused) return;
    const tb = tables.find((t) => t.id === tableId);
    if (!tb?.customer) return;
    const c = tb.customer;
    if (c.stage === "request") {
      const civilGain = 1 + (bonus.civil >= 10 ? 1 : 0);
      const tip = Math.round(15 * tier.priceMul);
      setStats((st) => ({ ...st, civil: st.civil + civilGain, tips: st.tips + tip, repDelta: st.repDelta + 1 }));
      setTables((prev) => prev.map((t) => t.id === tableId
        ? { ...t, customer: null, floatText: c.request === "water" ? "+văn minh" : "Gọi xe về +văn minh" } : t));
      setEventMsg(c.request === "water"
        ? `${c.name}: “Cảm ơn con, uống nước lọc tỉnh hẳn.” +${civilGain} nhậu văn minh, boa ${fmtMoney(tip)}`
        : `Đã gọi xe cho ${c.name} về nhà an toàn. +${civilGain} nhậu văn minh, boa ${fmtMoney(tip)}`);
      sfx("serve");
      return;
    }
    let trayItem = tray.find((t) => t.uid === selected);
    if (!trayItem || trayItem.dishId !== c.dishId || trayExpired(trayItem)) {
      const matching = tray.find((t) => t.dishId === c.dishId && !trayExpired(t))
        ?? tray.find((t) => t.dishId === c.dishId);
      if (matching) {
        trayItem = matching;
        setSelected(matching.uid);
      }
    }
    if (!trayItem) {
      const wanted = DISHES.find((d) => d.id === c.dishId);
      const cookingIt = cooking.some((x) => x.dishId === c.dishId);
      setPanel("kitchen");
      setSheetMode("half");
      setMenuScope("needed");
      setFocusedTable(tableId);
      setMenuCollapsed(false);
      setMenuCategory("Tất cả");
      setMenuSearch("");
      setHighlightDishId(c.dishId);
      setEventMsg(cookingIt
        ? `${wanted?.name} của ${c.name} đang nấu trên bếp — chín lên khay rồi bấm lại vào bàn để phục vụ.`
        : `Bàn ${tableId + 1} (${c.name}) gọi ${wanted?.name}. Món đã sáng trong THỰC ĐƠN BÁN bên dưới — bấm “Nấu / Thêm vào khay”, chín rồi bấm lại vào bàn.`);
      sfx("click");
      return;
    }
    if (trayItem.dishId !== c.dishId) {
      setCombo(0);
      const wanted = DISHES.find((d) => d.id === c.dishId);
      setEventMsg(`Giao sai món! ${c.name} gọi ${wanted?.name}. Mất combo!`);
      sfx("error");
      return;
    }
    const dish = DISHES.find((d) => d.id === c.dishId) ?? DISHES[0]!;
    if (trayExpired(trayItem)) {
      setEventMsg(`⛔ ${dish.name} trên khay đã để quá 45 giây, hết hạn phục vụ — bỏ món này và nấu phần tươi mới.`);
      sfx("error");
      return;
    }
    const price = Math.round(dishPrice(dish.price, level)
      * (dish.id === scene.specialtyDishId ? 1.1 : 1)
      * sceneStyle.spendMul * (1 - discountOf(dish.id) / 100));
    const patienceRatio = c.patience / c.maxPatience;
    const newCombo = combo + 1;
    const qualityMul = 0.82 + trayItem.qualityScore / 250;
    const tip = Math.round(price * 0.12 * (patienceRatio > 0.45 ? 1.6 : 0.7) * qualityMul
      * (1 + (bonus.tip + plan.tip + bonus.atmosphere) / 100) * (1 + newCombo * 0.06 + bonus.speed / 200));
    const xpGain = Math.round((Math.max(4, Math.round(dish.price / 9)) + Math.min(10, newCombo)) * xpMultiplier(level));
    setCombo(newCombo);
    setBestCombo((b) => Math.max(b, newCombo));
    setTray((prev) => prev.filter((t) => t.uid !== trayItem.uid));
    setSelected(null);
    const wantsRequest = Math.random() < 0.34;
    setStats((st) => ({
      ...st, revenue: st.revenue + price, tips: st.tips + tip,
      revenueDishK: st.revenueDishK + (dish.drink ? 0 : price),
      revenueDrinkK: st.revenueDrinkK + (dish.drink ? price : 0),
      cogsK: st.cogsK + trayItem.costK,
      served: st.served + 1, xp: st.xp + xpGain,
      repDelta: st.repDelta + (patienceRatio > 0.5 ? 1 : 0)
        + (trayItem.qualityScore >= 88 ? 1 : trayItem.qualityScore < 55 ? -1 : 0),
    }));
    setServedByDish((prev) => ({ ...prev, [dish.id]: (prev[dish.id] ?? 0) + 1 }));
    setTables((prev) => prev.map((t) => {
      if (t.id !== tableId) return t;
      if (wantsRequest) {
        return {
          ...t, floatText: `+${fmtMoney(price + tip)}`,
          customer: { ...c, stage: "request" as const, request: Math.random() < 0.5 ? "water" as const : "ride" as const, requestTime: 12 },
        };
      }
      return { ...t, customer: null, floatText: `+${fmtMoney(price + tip)}` };
    }));
    setLastServed({ tableId, dishName: dish.name });
    window.setTimeout(() => setLastServed((cur) => cur?.tableId === tableId ? null : cur), 7000);
    setEventMsg(`Phục vụ ${dish.name} cho ${c.name}: +${fmtMoney(price)}, boa ${fmtMoney(tip)} · chất lượng ${trayItem.qualityScore}/100${newCombo >= 3 ? ` — COMBO x${newCombo}!` : ""}`);
    sfx("coin");
  };

  const orderStatusOf = (dishId: string) => {
    if (tray.some((t) => t.dishId === dishId && !trayExpired(t))) return "ready" as const;
    if (cooking.some((c) => c.dishId === dishId)) return "cooking" as const;
    return "waiting" as const;
  };
  const focusOrder = (tableId: number) => {
    const tb = tables.find((t) => t.id === tableId);
    if (!tb?.customer) return;
    setFocusedTable(tableId);
    if (tb.customer.stage === "request") {
      setPanel(null);
      setEventMsg(`Bàn ${tableId + 1}: ${tb.customer.name} cần ${tb.customer.request === "water" ? "nước lọc" : "gọi xe về"} — bấm Phục vụ ngay hoặc chạm bong bóng trên bàn.`);
      return;
    }
    setHighlightDishId(tb.customer.dishId);
    const ready = tray.find((t) => t.dishId === tb.customer!.dishId && !trayExpired(t));
    if (ready) {
      setSelected(ready.uid);
      setPanel(null);
      setEventMsg(`Có sẵn ${DISHES.find((d) => d.id === ready.dishId)?.name} trên khay — bàn ${tableId + 1} đang sáng xanh, bấm Phục vụ ngay.`);
    } else {
      setPanel("kitchen");
      setSheetMode("half");
      setMenuScope("needed");
      setMenuCollapsed(false);
      setMenuCategory("Tất cả");
      setMenuSearch("");
      setEventMsg(cooking.some((c) => c.dishId === tb.customer!.dishId)
        ? `Bàn ${tableId + 1} đang chờ món nấu xong. Khay/bếp ở dưới, hàng đợi đơn vẫn hiện phía trên.`
        : `Đã làm sáng món của bàn ${tableId + 1} trong mục Món khách đang gọi — bấm Nấu món này.`);
    }
    sfx("click");
  };
  const cookAllNeeded = () => {
    const orders = tables.filter((t) => t.customer?.stage === "order")
      .sort((a, b) => (a.customer!.patience / a.customer!.maxPatience) - (b.customer!.patience / b.customer!.maxPatience));
    let slots = Math.min(traySlots - tray.length - cooking.length, stoveSlots - cooking.length);
    let lots = inventory;
    let reserveLeft = reserve;
    let usedUnits = 0;
    const additions: Cooking[] = [];
    const covered = new Map<string, number>();
    for (const item of [...tray.filter((t) => !trayExpired(t)), ...cooking]) covered.set(item.dishId, (covered.get(item.dishId) ?? 0) + 1);
    for (const tb of orders) {
      const dishId = tb.customer!.dishId;
      const need = orders.filter((o) => o.customer!.dishId === dishId).length;
      if ((covered.get(dishId) ?? 0) >= need || slots <= 0) continue;
      if (removedDishIds.includes(dishId) || dishExpiryOf(dishId) === "expired") continue;
      const dish = DISHES.find((d) => d.id === dishId);
      if (!dish || dish.reqLevel > level) continue;
      const consumed = consumeForDish(dishId, lots, reserveLeft);
      if (!consumed) {
        setSoldOutDishIds((prev) => prev.includes(dishId) ? prev : [...prev, dishId]);
        continue;
      }
      lots = consumed.lots;
      reserveLeft = consumed.reserve;
      usedUnits += consumed.usedUnits;
      slots -= 1;
      covered.set(dishId, (covered.get(dishId) ?? 0) + 1);
      const cookSec = effectiveCookSec(dish);
      additions.push({
        uid: uidCounter++, dishId, remain: cookSec, total: cookSec,
        qualityScore: consumed.qualityScore, costK: consumed.costK,
      });
    }
    if (!additions.length) {
      setEventMsg(slots <= 0 ? "Bếp/khay đã đầy — phục vụ món chín trước rồi nấu tiếp." : "Chưa nấu thêm được: món khách gọi đã có trên bếp/khay hoặc đang thiếu nguyên liệu cụ thể. Xem phần thiếu trong thực đơn.");
      sfx("error");
      return;
    }
    setInventory(lots);
    setReserve(reserveLeft);
    setIngredients((n) => Math.max(0, n - usedUnits));
    setCooking((prev) => [...prev, ...additions]);
    setHighlightDishId(additions[0]?.dishId ?? null);
    setEventMsg(`Đã cho ${additions.length} món khách đang gọi lên bếp theo thứ tự gấp nhất, trừ đúng nguyên liệu theo lô.`);
    sfx("cook");
  };
  const buyEmergencyIngredients = () => {
    const cost = Math.round(180 * tier.priceMul);
    setReserve((n) => n + 10);
    setIngredients((n) => n + 10);
    setStats((st) => ({ ...st, emergencyK: st.emergencyK + cost }));
    setEventMsg(`Tuấn chạy mua gấp 10 đơn vị dự phòng từ tạp hoá gần quán: -${fmtMoney(cost)} tính vào chi phí mua gấp của ca.`);
    sfx("coin");
  };
  /** Mua/giao gấp đúng nguyên liệu còn thiếu cho 1 phần, giá cao hơn đi chợ sáng. */
  const buyEmergencyForDish = (dishId: string) => {
    const dish = DISHES.find((d) => d.id === dishId);
    if (!dish) return;
    const missing = missingForDish(dishId, stockNow);
    if (!missing.length) {
      setEventMsg(`${dish.name} đã đủ nguyên liệu trong kho, bấm nấu luôn nhé.`);
      return;
    }
    let totalCost = 0;
    let totalQty = 0;
    const newLots: MarketLot[] = [];
    for (const line of missing) {
      const ing = ingredientById(line.ingredientId);
      if (!ing) continue;
      const offer = marketOffer(line.ingredientId, ing.stallId, {
        day: game.day, regionId: scene.regionId, level, tierPriceMul: tier.priceMul,
        adminMultiplier: 1, adminEvent: "",
        supplierRep: marketState?.supplierRep ?? {},
        bargainDiscount: {},
        hometown: game.character.hometown,
        hasBargainBook: game.owned.includes("bargain-book"),
      }, "tuoi");
      const unitCost = Math.max(1, Math.round((offer?.unitPriceK ?? ing.basePriceK) * 1.8));
      totalCost += unitCost * line.missing;
      totalQty += line.missing;
      newLots.push({
        id: `emergency-${game.day}-${line.ingredientId}-${uidCounter++}`,
        ingredientId: line.ingredientId,
        qty: line.missing,
        unitCostK: unitCost,
        quality: "tuoi",
        qualityScore: 76,
        boughtDay: game.day,
        expiresDay: game.day + Math.max(1, ing.shelfDays) - 1,
        stallId: ing.stallId,
      });
    }
    setInventory((prev) => [...prev, ...newLots]);
    setIngredients((n) => n + totalQty);
    setStats((st) => ({ ...st, emergencyK: st.emergencyK + totalCost }));
    setSoldOutDishIds((prev) => prev.filter((id) => id !== dishId));
    setEventMsg(`Đã giao gấp phần thiếu cho ${dish.name} (${missingText(dishId)}): -${fmtMoney(totalCost)} tính vào chi phí mua gấp của ca, giá cao hơn đi chợ sáng. Bấm nấu ngay nhé.`);
    sfx("coin");
  };

  // Mở khung nhạc phía trên thì hàng đợi thu thành thanh badge, đóng nhạc mở lại.
  useEffect(() => {
    const onMusicOpen = () => { musicOpenRef.current = true; setMusicFrameOpen(true); setQueueCollapsed(true); };
    const onMusicClosed = () => { musicOpenRef.current = false; setMusicFrameOpen(false); setQueueCollapsed(false); };
    window.addEventListener("gqn-music-frame-open", onMusicOpen);
    window.addEventListener("gqn-music-closed", onMusicClosed);
    return () => {
      window.removeEventListener("gqn-music-frame-open", onMusicOpen);
      window.removeEventListener("gqn-music-closed", onMusicClosed);
    };
  }, []);

  // Cảnh báo đơn mới / sắp hết kiên nhẫn (âm thanh tắt được, hình luôn nháy).
  useEffect(() => {
    const orders = tables.filter((t) => t.customer?.stage === "order");
    const keys = new Set(orders.map((t) => `${t.id}:${t.customer!.seed}:${t.customer!.dishId}`));
    if (knownOrdersRef.current === null) { knownOrdersRef.current = keys; return; }
    const fresh = [...keys].filter((k) => !knownOrdersRef.current!.has(k));
    knownOrdersRef.current = keys;
    if (fresh.length && !paused && !ended) {
      setOrderFlash(true);
      if (!musicOpenRef.current) { setQueueCollapsed(false); setRailHidden(false); }
      if (alertSound) sfx("bell");
      window.setTimeout(() => setOrderFlash(false), 1800);
      // Hiện món mới thoáng qua rồi tự ẩn xuống rail icon bên trái.
      const freshTable = orders.find((t) => fresh.includes(`${t.id}:${t.customer!.seed}:${t.customer!.dishId}`));
      if (freshTable?.customer) {
        setOrderToast({
          tableId: freshTable.id,
          dishId: freshTable.customer.dishId,
          customerName: freshTable.customer.name,
        });
        if (orderToastTimerRef.current) window.clearTimeout(orderToastTimerRef.current);
        orderToastTimerRef.current = window.setTimeout(() => setOrderToast(null), 2600);
      }
    }
    for (const tb of orders) {
      const key = `${tb.id}:${tb.customer!.seed}:${tb.customer!.dishId}`;
      if (tb.customer!.patience / tb.customer!.maxPatience < 0.25 && !urgentNotifiedRef.current.has(key)) {
        urgentNotifiedRef.current.add(key);
        setOrderFlash(true);
        if (!musicOpenRef.current) { setQueueCollapsed(false); setRailHidden(false); }
        if (alertSound) sfx("error");
        window.setTimeout(() => setOrderFlash(false), 1800);
      }
    }
  }, [alertSound, ended, paused, tables]);

  // Rail đơn tự ẩn thành tay nắm mép trái sau thời gian không tương tác
  // (nếu người chơi bật); đơn gấp/món đã chín luôn giữ rail hiện.
  useEffect(() => {
    if (!railPrefs.autoHideSec || queueCollapsed || railHidden || expandedOrderTable !== null) return;
    const hasUrgentOrReady = tables.some((t) => t.customer?.stage === "order"
      && (t.customer.patience / t.customer.maxPatience < 0.25
        || tray.some((x) => x.dishId === t.customer!.dishId)));
    if (hasUrgentOrReady || !tables.some((t) => t.customer)) return;
    const timer = window.setTimeout(() => setRailHidden(true), railPrefs.autoHideSec * 1000);
    return () => window.clearTimeout(timer);
  }, [railPrefs.autoHideSec, queueCollapsed, railHidden, expandedOrderTable, railActivity, tables, tray]);

  // Nhân viên tự bưng món chín: miễn phí/Đồng cơ bản (chậm), Bạc trở lên đầy đủ;
  // Vàng/Kim Cương ưu tiên đơn khẩn nhất; tốc độ theo cấp + vật phẩm + VIP (trần +80%).
  useEffect(() => {
    if (!autoServe || paused || ended || roam) return;
    const ready = tables.filter((tb) => tb.customer?.stage === "order"
      && tray.some((t) => t.dishId === tb.customer!.dishId && !trayExpired(t)));
    const target = (plan.id === "vang" || plan.id === "kimcuong")
      ? [...ready].sort((a, b) =>
          (a.customer!.patience / a.customer!.maxPatience)
          - (b.customer!.patience / b.customer!.maxPatience))[0]
      : ready[0];
    const baseMs = plan.id === "bac" || plan.id === "vang" || plan.id === "kimcuong" ? 2600 : 6000;
    const intervalMs = baseMs / (1 + serveBonus / 100);
    if (!target || Date.now() - autoServeAtRef.current < intervalMs) return;
    autoServeAtRef.current = Date.now();
    const timer = window.setTimeout(() => clickTable(target.id), 650);
    return () => window.clearTimeout(timer);
    // clickTable đọc state hiện tại của ca
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoServe, ended, paused, roam, tables, tray, plan.id, serveBonus]);

  // VIP Kim Cương: tự nấu món khách gọi còn thiếu khi khay/bếp còn chỗ.
  const autoCookAtRef = useRef(0);
  useEffect(() => {
    if (plan.id !== "kimcuong" || paused || ended || roam) return;
    const hasOrder = tables.some((tb) => tb.customer?.stage === "order");
    if (!hasOrder || Date.now() - autoCookAtRef.current < 3000) return;
    autoCookAtRef.current = Date.now();
    cookAllNeeded();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id, paused, ended, roam, tables, tray, cooking]);

  // Combo hết hạn sau 12 giây không phục vụ (VIP Bạc/Vàng +10%, Kim Cương +15%).
  useEffect(() => {
    if (combo <= 0 || paused || ended) return;
    const timer = window.setTimeout(() => setCombo(0), 12000 * (1 + plan.combo / 100));
    return () => window.clearTimeout(timer);
  }, [combo, paused, ended, plan.combo]);

  const stars = stats.served >= tablesTotal * 2.4 && stats.lost <= 1 ? 3
    : stats.served >= tablesTotal * 1.6 && stats.lost <= 3 ? 2
      : stats.served >= 4 ? 1 : 0;
  const mins = Math.floor(timeLeft / 60);
  const secs = Math.floor(timeLeft % 60);
  const selectedDishId = tray.find((t) => t.uid === selected)?.dishId;

  if (ended) {
    return (
      <div className="mx-auto max-w-lg px-4 py-8">
        <div className="px-panel anim-pop p-6 text-center">
          <div className="font-pixel text-sm text-amber-400">Tổng kết ca tối</div>
          <p className="mt-1 text-sm text-[var(--dim)]">{scene.place} · {tier.name}</p>
          <div className="mt-3 flex justify-center gap-1" aria-label={`${stars} sao`}>
            {[1, 2, 3].map((v) => (
              <Star key={v} size={34} className={v <= stars ? "fill-amber-400 text-amber-400" : "text-amber-100/25"} />
            ))}
          </div>
          <dl className="mx-auto mt-5 grid max-w-sm grid-cols-2 gap-3 text-left text-sm">
            <div className="rounded-xl bg-black/30 p-3"><dt className="text-[var(--dim)]">Doanh thu món</dt><dd className="text-lg font-bold">{fmtMoney(stats.revenue)}</dd></div>
            <div className="rounded-xl bg-black/30 p-3"><dt className="text-[var(--dim)]">Tiền boa</dt><dd className="text-lg font-bold text-amber-400">{fmtMoney(stats.tips)}</dd></div>
            <div className="rounded-xl bg-black/30 p-3"><dt className="text-[var(--dim)]">Khách hài lòng</dt><dd className="text-lg font-bold">{stats.served} món</dd></div>
            <div className="rounded-xl bg-black/30 p-3"><dt className="text-[var(--dim)]">Khách bỏ về</dt><dd className="text-lg font-bold text-red-300">{stats.lost}</dd></div>
            <div className="rounded-xl bg-black/30 p-3"><dt className="text-[var(--dim)]">Kinh nghiệm</dt><dd className="text-lg font-bold text-emerald-400">+{stats.xp} XP</dd></div>
            <div className="rounded-xl bg-black/30 p-3"><dt className="text-[var(--dim)]">Nhậu văn minh</dt><dd className="text-lg font-bold text-sky-300">+{stats.civil}</dd></div>
          </dl>
          <p className="mt-4 text-sm text-[var(--dim)]">
            Combo cao nhất x{bestCombo}. Kho còn {inventory.reduce((sum, lot) => sum + lot.qty, 0)} đơn vị
            + {reserve} dự phòng; chi chợ hôm nay {fmtMoney(marketState?.boughtDay === game.day ? marketState.spendTodayK : 0)}.
            {soldOutDishIds.length
              ? ` Món từng hết nguyên liệu: ${soldOutDishIds.map((id) => DISHES.find((d) => d.id === id)?.name ?? id).join(", ")}.`
              : " Không món nào bị hết nguyên liệu."}
            {" "}{stars >= 2 ? "Chú Ba gật gù: “Quán mình còn cứu được, con à.”" : "Chú Ba vỗ vai: “Ngày mai làm lại, đừng nản.”"}
          </p>
          <button type="button" className="px-btn mt-5 flex w-full items-center justify-center gap-2 bg-amber-600 px-4 py-3 text-[#2a1a05]"
            onClick={() => onFinish({
              ...stats,
              ingredientsLeft: ingredients,
              stars,
              inventoryLeft: inventory,
              reserveLeft: reserve,
              soldOutDishIds,
              marketSpendK: marketState?.boughtDay === game.day ? marketState.spendTodayK : 0,
              discounts,
              removedDishIds,
            })}>
            <Moon size={18} /> Về nhà nghỉ — sang ngày {game.day + 1}
          </button>
        </div>
      </div>
    );
  }

  const overlays: TableOverlay[] = tables.map((tb) => {
    const c = tb.customer;
    const dish = c ? DISHES.find((d) => d.id === c.dishId) : null;
    const ratio = c ? Math.max(0, c.patience / c.maxPatience) : 0;
    return {
      id: tb.id,
      ariaLabel: c ? (c.stage === "request"
        ? `Bàn ${tb.id + 1}: ${c.name} cần ${c.request === "water" ? "nước lọc" : "gọi xe về"}`
        : `Bàn ${tb.id + 1}: ${c.name} gọi ${dish?.name ?? ""}`) : `Bàn ${tb.id + 1} trống`,
      highlight: !!c && ((c.stage === "order" && (selectedDishId === c.dishId || tray.some((t) => t.dishId === c.dishId && !trayExpired(t)))) || focusedTable === tb.id),
      urgent: !!c && c.stage === "order" && ratio < 0.25,
      attention: !c ? null : c.stage === "request" ? "request" as const
        : ratio < 0.25 ? "urgent" as const
        : tray.some((t) => t.dishId === c.dishId && !trayExpired(t)) ? "ready" as const : "order" as const,
      content: c ? (
        <span className="block w-36">
          {tb.floatText && <span className="coin-up block text-center text-[11px] font-extrabold text-amber-300">{tb.floatText}</span>}
          {c.stage === "request" ? (
            <span className="flex items-center gap-1.5 text-xs font-bold text-sky-200">
              {c.request === "water" ? <GlassWater size={15} /> : <CarTaxiFront size={15} />}
              {c.request === "water" ? "Cho ly nước lọc…" : "Gọi xe về giúp nhé!"}
            </span>
          ) : (
            <>
              <span className="flex items-center gap-1.5">
                <DishImage dishId={c.dishId} className="h-10 w-10 shrink-0 rounded-lg ring-1 ring-amber-100/40" />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-extrabold text-amber-50">{dish?.name}</span>
                  <span className="block truncate text-[10px] font-bold text-amber-100/75">
                    Bàn {tb.id + 1} · {c.name} · còn {Math.max(0, Math.ceil(c.patience))}s
                  </span>
                  <span className={`mt-0.5 inline-block rounded-full px-1.5 py-0.5 text-[9px] font-black ${
                    tray.some((t) => t.dishId === c.dishId && !trayExpired(t)) ? "bg-emerald-400 text-emerald-950"
                    : cooking.some((x) => x.dishId === c.dishId) ? "bg-sky-400 text-sky-950"
                    : ratio < 0.25 ? "bg-red-500 text-white" : "bg-amber-400 text-amber-950"}`}>
                    {tray.some((t) => t.dishId === c.dishId && !trayExpired(t)) ? "✓ CÓ TRÊN KHAY"
                      : cooking.some((x) => x.dishId === c.dishId) ? "🔥 ĐANG NẤU"
                      : ratio < 0.25 ? "⚠ SẮP BỎ VỀ" : "🛎 KHÁCH GỌI MÓN"}
                  </span>
                </span>
              </span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-black/55">
                <span className="block h-full transition-all"
                  style={{ width: `${ratio * 100}%`, background: ratio > 0.5 ? "#3ecf6e" : ratio > 0.25 ? "#ffb340" : "#e5484d" }} />
              </span>
            </>
          )}
        </span>
      ) : (
        <span className="block px-0.5 text-center text-[10px] font-bold text-amber-100/70">
          {tb.floatText ?? `Bàn ${tb.id + 1}`}
        </span>
      ),
    };
  });

  const MENU_CATEGORIES = ["Tất cả", "Lai rai", "Đồ uống", "Món xào", "Ốc & hải sản", "Lẩu", "Nướng", "Đặc sản vùng"];
  const dishCategoryOf = (dishId: string) => {
    const raw = DISH_CATEGORY[dishId] ?? "Món nhậu";
    if (raw === "Ốc xào" || raw === "Hải sản") return "Ốc & hải sản";
    if (raw === "Đồ nướng") return "Nướng";
    if (raw === "Món nước" || raw === "Signature") return "Đặc sản vùng";
    return raw;
  };
  const orderedDishIds = new Set(
    tables.filter((t) => t.customer?.stage === "order").map((t) => t.customer!.dishId));
  const orderQueue = tables.filter((t) => t.customer)
    .sort((a, b) => {
      const ar = a.customer!.stage === "request" ? -1 : a.customer!.patience / a.customer!.maxPatience;
      const br = b.customer!.stage === "request" ? -1 : b.customer!.patience / b.customer!.maxPatience;
      return ar - br;
    });
  const urgentOrders = orderQueue.filter((t) => t.customer!.stage === "order"
    && t.customer!.patience / t.customer!.maxPatience < 0.25).length;
  const kitchenDishes = DISHES.filter((d) =>
    (menuScope === "all" || orderedDishIds.has(d.id) || highlightDishId === d.id)
    && (menuCategory === "Tất cả" || dishCategoryOf(d.id) === menuCategory
      || (menuCategory === "Đặc sản vùng" && d.id === scene.specialtyDishId))
    && d.name.toLowerCase().includes(menuSearch.trim().toLowerCase()))
    .sort((a, b) => Number(orderedDishIds.has(b.id)) - Number(orderedDishIds.has(a.id)));

  const dockBtn = (id: typeof panel, Icon: LucideIcon, label: string, badge?: string) => (
    <button key={label} type="button" aria-pressed={panel === id} aria-label={label} title={label}
      onClick={() => setPanel(panel === id ? null : id)}
      className={`relative flex h-10 w-10 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl text-[9px] font-extrabold shadow-lg backdrop-blur-sm ${
        panel === id ? "bg-amber-600 text-[#2a1a05]" : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"
      }`}>
      <Icon size={21} />
      {label}
      {badge && (
        <span className="absolute -right-1 -top-1 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-emerald-950 shadow">{badge}</span>
      )}
    </button>
  );

  return (
    <div className="mx-auto max-w-[1400px] px-1.5 pb-3 sm:px-3">
      <div ref={kitchenContainerRef} className="relative min-h-[420px] overflow-hidden rounded-2xl border border-amber-100/20 shadow-2xl" style={{ height: "var(--gqn-scene-h, calc(100dvh - 110px))" }}>
        <Tavern3D
          tables={tables.map((tb) => ({
            id: tb.id,
            customer: tb.customer ? { seed: tb.customer.seed, stage: tb.customer.stage } : null,
          }))}
          overlays={overlays}
          character={game.character}
          tierIndex={tierIndexForLevel(level)}
          tierName={`${tier.short} · ${scene.signText}`}
          visual={roam && roamSky !== "night"
            ? {
                ...sceneVisual(scene, photoUrls, !!game.customSceneActive, game),
                sky: roamSky === "day" ? "#8fc3e8" : "#c97a52",
              }
            : sceneVisual(scene, photoUrls, !!game.customSceneActive, game)}
          resetNonce={resetNonce}
          cameraPreset={cameraPreset}
          roam={roam}
          roamState={roamStateRef.current}
          objectivePos={roam ? [5.55, -0.15] : null}
          uniformTheme={game.ownerSettings?.uniformTheme ?? "classic"}
          streetEvent={surprise.visual}
          onTableClick={clickTable}
        />
        {surprise.layer}
        <div className="absolute inset-x-0 top-0 z-20 h-1.5 bg-black/50" role="progressbar" aria-label="Thời gian còn lại của ca" aria-valuenow={Math.round(timeLeft)} aria-valuemax={duration}>
          <div className="h-full bg-amber-600 transition-all" style={{ width: `${(timeLeft / duration) * 100}%` }} />
        </div>
        <div className="absolute left-2 top-3 z-20 flex max-w-[calc(100%-84px)] flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-black/60 px-2 py-1 text-[11px] font-extrabold text-amber-50 backdrop-blur-sm">
            🌙 {scene.place} · Ngày {game.day}
          </span>
          <span className="rounded-full bg-black/60 px-2 py-1 text-[11px] font-extrabold backdrop-blur-sm">
            Lv{level} {tier.short} · {game.xp + stats.xp} XP
          </span>
          <span className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[11px] font-extrabold backdrop-blur-sm">
            <Coins size={14} className="text-amber-400" /> {fmtMoney(stats.revenue + stats.tips)}
          </span>
          <span className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[11px] font-extrabold backdrop-blur-sm">
            <Star size={14} className="text-amber-300" /> {Math.max(0, game.reputation + stats.repDelta)}
          </span>
          <span className="rounded-full bg-black/60 px-2 py-1 text-[11px] font-extrabold backdrop-blur-sm">Combo x{combo}</span>
          <span className={`rounded-full px-2.5 py-1.5 text-xs font-extrabold backdrop-blur-sm ${timeLeft < 15 ? "bg-red-950/85 text-red-200 ring-1 ring-red-400/50" : "bg-black/60"}`}>
            ⏱ {mins}:{String(secs).padStart(2, "0")}
          </span>
          <span className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[11px] font-extrabold backdrop-blur-sm">
            <Leaf size={14} className="text-emerald-400" /> {ingredients}
          </span>
          <span className="hidden rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-bold backdrop-blur-sm sm:block">
            Đã phục vụ {stats.served} · {stats.lost} bỏ về
          </span>
          {(() => {
            const expiredLots = inventory.filter((lot) => lot.qty > 0 && lot.expiresDay < game.day).length;
            const todayLots = inventory.filter((lot) => lot.qty > 0 && lot.expiresDay === game.day).length;
            if (!expiredLots && !todayLots && !menuStale) return null;
            return (
              <button type="button" onClick={() => { setPanel("kitchen"); setMenuScope("all"); setMenuCollapsed(false); }}
                aria-label="Cảnh báo hạn dùng: mở thực đơn để xử lý món quá hạn"
                className={`rounded-full px-2 py-1 text-[11px] font-black backdrop-blur-sm ${expiredLots || menuStale ? "bg-red-950/90 text-red-200 ring-1 ring-red-400/60" : "bg-amber-950/90 text-amber-200 ring-1 ring-amber-400/50"}`}>
                ⚠ {menuStale ? "Menu đã quá hạn · " : ""}{expiredLots ? `${expiredLots} lô quá hạn · ` : ""}{todayLots ? `${todayLots} lô hết hạn hôm nay` : ""}
              </button>
            );
          })()}
          {(() => {
            const base = financeBaseInputs(game, level, tablesTotal);
            const model = computeFinanceModel({
              avgPriceK: base.avgPriceK, avgIngredientCostK: base.avgIngredientCostK,
              customersPerDay: base.expectedCustomers, dishesPerCustomer: 1.6,
              fixed: base.fixed, feesTaxPct: 4, consumablesPct: 3,
            });
            const pct = model.breakevenRevenueK > 0
              ? Math.min(100, Math.round((stats.revenue + stats.tips) / model.breakevenRevenueK * 100)) : 100;
            return (
              <span className="rounded-full bg-black/60 px-2 py-1 text-[11px] font-extrabold backdrop-blur-sm"
                title={`Hoà vốn hôm nay cần ${fmtMoney(model.breakevenRevenueK)} doanh thu (${model.breakevenDishes} món / ${model.breakevenCustomers} khách)`}>
                Hoà vốn {pct}% · cần {fmtMoney(model.breakevenRevenueK)}
                <span className="ml-1 inline-block h-1.5 w-14 overflow-hidden rounded-full bg-white/20 align-middle">
                  <span className={`block h-full ${pct >= 100 ? "bg-emerald-400" : "bg-amber-400"}`} style={{ width: `${pct}%` }} />
                </span>
              </span>
            );
          })()}
        </div>

        {/* RAIL ĐƠN GỌN BÊN TRÁI — món mới hiện toast thoáng qua rồi ẩn
            xuống icon + dòng chữ nhỏ; không che cảnh giữa/khay phải/dock. */}
        {orderToast && (
          <button type="button"
            aria-label={`Đơn mới bàn ${orderToast.tableId + 1}: ${DISHES.find((d) => d.id === orderToast.dishId)?.name}. Chạm để xem đơn`}
            onClick={() => {
              setExpandedOrderTable(orderToast.tableId);
              setQueueCollapsed(false); setRailHidden(false);
              focusOrder(orderToast.tableId);
              setOrderToast(null);
            }}
            className="anim-pop absolute left-2 top-[52px] z-[60] flex w-[204px] items-center gap-2 rounded-xl border border-amber-300/70 bg-[#171208]/96 px-2 py-1.5 text-left shadow-2xl backdrop-blur-md sm:top-[52px]">
            <DishImage dishId={orderToast.dishId} className="h-8 w-8 shrink-0 rounded-md ring-1 ring-amber-100/40" />
            <span className="min-w-0">
              <span className="block truncate text-xs font-black text-amber-50">
                🆕 Bàn {orderToast.tableId + 1} gọi {DISHES.find((d) => d.id === orderToast.dishId)?.name}
              </span>
              <span className="block truncate text-[10px] font-bold text-amber-100/70">
                {orderToast.customerName} · sắp ẩn xuống rail đơn bên trái
              </span>
            </span>
          </button>
        )}
        {(queueCollapsed || railHidden || orderQueue.length === 0) ? (
          <button type="button"
            aria-label={orderQueue.length ? `Mở rail đơn khách bên trái, đang có ${orderQueue.length} đơn${urgentOrders ? `, ${urgentOrders} đơn gấp` : ""}` : "Rail đơn khách bên trái, chưa có đơn"}
            title="Đơn khách đang gọi"
            onClick={() => { setQueueCollapsed(false); setRailHidden(false); setRailActivity((v) => v + 1); }}
            className={`absolute left-2 top-[96px] z-50 flex items-center gap-1 rounded-full border px-2 py-1.5 text-[11px] font-black shadow-xl backdrop-blur-md sm:top-[52px] ${
              urgentOrders ? "anim-pulse border-red-400 bg-red-950/92 text-red-100"
              : orderQueue.length ? "border-amber-100/35 bg-[#171208]/94 text-amber-100"
              : "border-amber-100/20 bg-black/55 text-amber-100/60"}`}>
            🛎 Đơn {orderQueue.length}
            {urgentOrders > 0 && <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[9px] font-black text-white">{urgentOrders} gấp</span>}
            <span aria-hidden="true">»</span>
          </button>
        ) : (
        <section aria-label="Đơn khách đang gọi"
          onPointerDown={(e) => { e.stopPropagation(); setRailActivity((v) => v + 1); }}
          className={`absolute left-2 top-[96px] z-50 flex max-h-[calc(100%-212px)] flex-col rounded-xl border bg-[#171208]/94 shadow-2xl backdrop-blur-md transition-all sm:top-[52px] sm:max-h-[calc(100%-176px)] ${
            railPrefs.size === "medium" ? "w-[184px]" : "w-[148px] sm:w-[160px]"} ${
            orderFlash ? "border-amber-300 ring-2 ring-amber-500/45" : urgentOrders ? "border-red-400/70" : "border-amber-100/25"}`}>
          <div className="flex shrink-0 items-center gap-1 px-1.5 py-1">
            <h2 className="flex min-w-0 items-center gap-1 text-[10px] font-black uppercase tracking-wide text-amber-200">
              🛎 Đơn {orderQueue.length}
              {urgentOrders > 0 && <span className="anim-pulse rounded-full bg-red-600 px-1.5 py-0.5 text-[9px] font-black text-white">{urgentOrders} gấp</span>}
            </h2>
            <span className="ml-auto flex items-center gap-0.5">
              <button type="button" onClick={cookAllNeeded} disabled={!orderQueue.some((t) => t.customer?.stage === "order")}
                aria-label="Nấu tất cả món khách đang gọi còn thiếu"
                title="Nấu món còn thiếu"
                className="grid h-6 w-6 place-items-center rounded-full bg-emerald-600 text-[11px] font-black text-emerald-50 disabled:opacity-40">
                🔥
              </button>
              <button type="button" aria-pressed={alertSound}
                aria-label={alertSound ? "Tắt tiếng báo đơn mới" : "Bật tiếng báo đơn mới"}
                title={alertSound ? "Tắt tiếng báo đơn" : "Bật tiếng báo đơn"}
                onClick={() => {
                  const next = !alertSound; setAlertSound(next);
                  try { localStorage.setItem("owner-order-alert-sound", next ? "1" : "0"); } catch { /* bỏ qua */ }
                }}
                className="grid h-6 w-6 place-items-center rounded-full bg-black/55 text-amber-50 ring-1 ring-amber-100/25">
                {alertSound ? <Volume2 size={13} /> : <VolumeX size={13} />}
              </button>
              <button type="button" aria-expanded={railSettingsOpen}
                aria-label="Cài đặt rail đơn: kích thước và tự ẩn"
                title="Cài đặt rail đơn"
                onClick={() => setRailSettingsOpen((v) => !v)}
                className="grid h-6 w-6 place-items-center rounded-full bg-black/55 text-amber-50 ring-1 ring-amber-100/25">
                <Settings2 size={13} />
              </button>
              <button type="button" aria-expanded={!queueCollapsed}
                aria-label="Thu gọn rail đơn khách thành tay nắm bên trái"
                title="Thu gọn rail đơn"
                onClick={() => setQueueCollapsed(true)}
                className="grid h-6 w-6 place-items-center rounded-full bg-black/55 text-[12px] font-black text-amber-50 ring-1 ring-amber-100/25">
                «
              </button>
            </span>
          </div>
          {railSettingsOpen && (
            <div className="mx-1.5 mb-1 flex shrink-0 flex-wrap items-center gap-1 rounded-lg bg-black/40 px-1.5 py-1 text-[10px] font-bold text-amber-100/85 ring-1 ring-amber-100/15"
              role="group" aria-label="Cài đặt rail đơn">
              <span>Kích thước:</span>
              {(["small", "medium"] as const).map((size) => (
                <button key={size} type="button" aria-pressed={railPrefs.size === size}
                  aria-label={`Rail đơn ${size === "small" ? "nhỏ" : "vừa"}`}
                  onClick={() => saveRailPrefs({ ...railPrefs, size })}
                  className={`rounded-full px-2 py-0.5 font-black ${railPrefs.size === size ? "bg-amber-600 text-[#2a1a05]" : "bg-black/55 text-amber-50 ring-1 ring-amber-100/25"}`}>
                  {size === "small" ? "Nhỏ" : "Vừa"}
                </button>
              ))}
              <button type="button"
                aria-label={`Tự ẩn rail đơn: ${railPrefs.autoHideSec ? `sau ${railPrefs.autoHideSec} giây` : "đang tắt"}. Chạm để đổi`}
                onClick={() => saveRailPrefs({
                  ...railPrefs,
                  autoHideSec: railPrefs.autoHideSec === 0 ? 5 : railPrefs.autoHideSec === 5 ? 10 : 0,
                })}
                className="rounded-full bg-black/55 px-2 py-0.5 font-black text-amber-50 ring-1 ring-amber-100/25">
                Tự ẩn: {railPrefs.autoHideSec ? `${railPrefs.autoHideSec}s` : "Tắt"}
              </button>
            </div>
          )}
          <div className="min-h-0 space-y-0.5 overflow-y-auto px-1 pb-1">
            {orderQueue.map((tb) => {
              const c = tb.customer!;
              const dish = DISHES.find((d) => d.id === c.dishId);
              const ratio = Math.max(0, c.patience / c.maxPatience);
              const age = Math.max(0, Math.round(c.maxPatience - c.patience));
              const status = c.stage === "request" ? "request" : orderStatusOf(c.dishId);
              const cookingItem = cooking.find((x) => x.dishId === c.dishId);
              const sameDishOrders = orderQueue.filter((o) => o.customer?.stage === "order" && o.customer.dishId === c.dishId).length;
              const expanded = expandedOrderTable === tb.id;
              const urgent = c.stage === "order" && ratio < 0.25;
              const statusIcon = status === "ready" ? "✓" : status === "cooking" ? "🔥" : status === "request" ? "🆘" : age < 5 ? "🆕" : "⏳";
              const statusText = status === "ready" ? "Đã chín trên khay"
                : status === "cooking" ? `Đang nấu · còn ${Math.ceil(cookingItem?.remain ?? 0)}s`
                : status === "request" ? "Cần hỗ trợ"
                : age < 5 ? "Mới gọi" : "Đang chờ nấu";
              return (
                <div key={`${tb.id}-${c.seed}-${c.dishId}-${c.stage}`}
                  className={`rounded-lg border ${
                    status === "ready" ? "border-emerald-300/80 bg-emerald-950/80"
                    : urgent ? "anim-pulse border-red-400/80 bg-red-950/75"
                    : focusedTable === tb.id ? "border-sky-300/70 bg-sky-950/75"
                    : "border-amber-100/18 bg-black/45"}`}>
                  <button type="button" aria-expanded={expanded}
                    onClick={() => {
                      setExpandedOrderTable(expanded ? null : tb.id);
                      focusOrder(tb.id);
                    }}
                    aria-label={`Đơn bàn ${tb.id + 1}: ${c.stage === "request" ? (c.request === "water" ? "xin nước lọc" : "gọi xe về") : dish?.name}, ${statusText}${urgent ? ", sắp hết kiên nhẫn" : ""}. Chạm để ${expanded ? "thu gọn" : "xem chi tiết và thao tác"}`}
                    title={`Bàn ${tb.id + 1} · ${c.stage === "request" ? (c.request === "water" ? "Xin nước lọc" : "Gọi xe về") : dish?.name} · ${statusText}`}
                    className="flex w-full items-center gap-1 px-1 py-0.5 text-left">
                    {c.stage === "order"
                      ? <DishImage dishId={c.dishId} className="h-6 w-6 shrink-0 rounded ring-1 ring-amber-100/35" />
                      : <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-sky-900 text-sky-100">{c.request === "water" ? <GlassWater size={14} /> : <CarTaxiFront size={14} />}</span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-black leading-tight text-amber-50">
                        B{tb.id + 1} · {c.stage === "request" ? (c.request === "water" ? "Nước lọc" : "Gọi xe") : dish?.name}
                        {sameDishOrders > 1 && c.stage === "order" ? ` ×${sameDishOrders}` : ""}
                      </span>
                      {c.stage === "order" && (
                        <span className="mt-0.5 block h-[3px] overflow-hidden rounded-full bg-black/60">
                          <span className="block h-full transition-all" style={{ width: `${ratio * 100}%`, background: ratio > 0.5 ? "#3ecf6e" : ratio > 0.25 ? "#ffb340" : "#e5484d" }} />
                        </span>
                      )}
                    </span>
                    <span aria-hidden="true" className={`shrink-0 text-[11px] font-black ${status === "ready" ? "text-emerald-300" : urgent ? "text-red-300" : "text-amber-100/80"}`}>
                      {statusIcon}
                    </span>
                  </button>
                  {expanded && (
                    <div className="px-1.5 pb-1.5">
                      <p className="truncate text-[10px] font-bold text-amber-100/75"
                        title={`${c.name} · gọi ${age}s trước${c.stage === "order" ? ` · còn ${Math.ceil(c.patience)}s kiên nhẫn` : ""}${sameDishOrders > 1 && c.stage === "order" ? ` · ${sameDishOrders} bàn cùng món` : ""} · ${statusText}`}>
                        {c.name} · {age}s{c.stage === "order" ? ` · còn ${Math.ceil(c.patience)}s` : ""} · {statusText}
                      </p>
                      {status === "ready" || status === "request" ? (
                        <button type="button" onClick={() => clickTable(tb.id)}
                          aria-label={`Phục vụ ngay bàn ${tb.id + 1}`}
                          className="mt-1 w-full rounded-lg bg-emerald-600 px-2 py-1.5 text-[11px] font-black text-emerald-950 shadow">
                          ✓ Phục vụ ngay
                        </button>
                      ) : status === "cooking" ? (
                        <button type="button" onClick={() => focusOrder(tb.id)}
                          aria-label={`Xem bếp đang nấu món bàn ${tb.id + 1}`}
                          className="mt-1 w-full rounded-lg bg-sky-700 px-2 py-1.5 text-[11px] font-black text-white">
                          🔥 Xem bếp ({Math.ceil(cookingItem?.remain ?? 0)}s)
                        </button>
                      ) : (
                        <button type="button" onClick={() => { setFocusedTable(tb.id); cookDish(c.dishId); }}
                          aria-label={`Nấu món này cho bàn ${tb.id + 1}: ${dish?.name}`}
                          className="mt-1 w-full rounded-lg bg-amber-600 px-2 py-1.5 text-[11px] font-black text-[#2a1a05] shadow">
                          🔥 Nấu món này
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {orderQueue.length > 6 && (
              <p className="px-1 text-center text-[9px] font-bold text-amber-100/55">
                {orderQueue.length} đơn · cuộn rail để xem hết, gấp nhất ở trên
              </p>
            )}
            {lastServed && (
              <p role="status" className="truncate rounded-md bg-emerald-600/20 px-1.5 py-1 text-[10px] font-black text-emerald-200 ring-1 ring-emerald-300/40"
                title={`Đã phục vụ Bàn ${lastServed.tableId + 1} · ${lastServed.dishName}`}>
                ✓ B{lastServed.tableId + 1} · {lastServed.dishName}
              </p>
            )}
          </div>
        </section>
        )}

        {!panel && (
          <>
            <p role="status" className="pointer-events-none absolute bottom-[118px] left-2 z-10 max-w-[calc(100%-92px)] rounded-xl bg-black/65 px-3 py-2 text-xs font-semibold text-amber-100 backdrop-blur-sm sm:bottom-16 sm:max-w-[560px] sm:text-sm">
              {paused ? "Đang tạm dừng — khách chờ mình chút nhé." : eventMsg}
            </p>
                    {(selectedDishId || cooking.length > 0 || tray.some((t) => trayExpired(t))) && (
          <div className="absolute bottom-20 left-2 z-30 flex max-w-[70%] flex-wrap items-center gap-1.5">
            {selectedDishId && (
              <span className="flex items-center gap-1 rounded-full bg-emerald-600/95 py-1 pl-1 pr-2 text-[11px] font-black text-emerald-950 shadow-lg">
                <DishImage dishId={selectedDishId} className="h-5 w-5 rounded-full" />
                Đang cầm {DISHES.find((d) => d.id === selectedDishId)?.name} — bấm bàn khách
              </span>
            )}
            {cooking.length > 0 && (
              <span className="rounded-full bg-black/70 px-2 py-1 text-[11px] font-extrabold text-amber-100 backdrop-blur-sm">
                🔥 Đang nấu {cooking.length} · bếp {cooking.length}/{stoveSlots}
              </span>
            )}
            {tray.filter((t) => trayExpired(t)).map((t) => (
              <button key={t.uid} type="button"
                aria-label={`Bỏ món ${DISHES.find((d) => d.id === t.dishId)?.name} đã quá hạn trên khay`}
                onClick={() => {
                  setTray((prev) => prev.filter((x) => x.uid !== t.uid));
                  if (selected === t.uid) setSelected(null);
                  setStats((st) => ({ ...st, cogsK: st.cogsK + t.costK }));
                  setEventMsg(`Đã bỏ ${DISHES.find((d) => d.id === t.dishId)?.name} quá hạn trên khay (hao hụt ${fmtMoney(t.costK)}).`);
                }}
                className="rounded-full bg-red-950/95 px-2 py-1 text-[11px] font-black text-red-200 ring-1 ring-red-400/60">
                ⛔ {DISHES.find((d) => d.id === t.dishId)?.name} quá hạn — bỏ
              </button>
            ))}
          </div>
        )}
<div className="absolute bottom-[64px] left-2 z-20 flex max-w-[calc(100%-92px)] items-center gap-1.5 overflow-x-auto rounded-2xl border border-emerald-200/30 bg-[#101a10]/92 px-2 py-1.5 shadow-xl backdrop-blur-md sm:bottom-3 sm:max-w-[640px]"
              role="region" aria-label="Khay món thu gọn">
              <button type="button" onClick={() => setPanel("kitchen")}
                aria-label="Mở thực đơn bán"
                className="shrink-0 rounded-lg bg-emerald-600 px-2 py-1.5 text-[11px] font-black text-emerald-950">
                🧺 Khay {tray.length + cooking.length}/{traySlots}
              </button>
              {cooking.map((c) => (
                <span key={c.uid} className="flex shrink-0 items-center gap-1 rounded-lg bg-sky-950 px-1.5 py-1 text-[11px] font-bold text-sky-100 ring-1 ring-sky-300/35">
                  <DishImage dishId={c.dishId} className="h-6 w-6 rounded" />
                  🔥 {Math.ceil(c.remain)}s
                </span>
              ))}
              {tray.map((t) => (
                <button key={t.uid} type="button" aria-pressed={selected === t.uid}
                  aria-label={`Cầm món ${DISHES.find((d) => d.id === t.dishId)?.name} trên khay`}
                  onClick={() => { setSelected(selected === t.uid ? null : t.uid); sfx("click"); }}
                  className={`flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-extrabold ring-1 ${
                    selected === t.uid ? "bg-emerald-400 text-emerald-950 ring-emerald-200" : "bg-amber-50 text-[#2a1a05] ring-amber-200"}`}>
                  <DishImage dishId={t.dishId} className="h-6 w-6 rounded" />
                  ✓ {DISHES.find((d) => d.id === t.dishId)?.name}
                </button>
              ))}
              {tray.length === 0 && cooking.length === 0 && (
                <span className="shrink-0 text-[11px] font-bold text-amber-100/70">Khay trống — bấm “Nấu món này” ở đơn khách phía trên</span>
              )}
            </div>
          </>
        )}
        <nav className="absolute inset-x-1 bottom-1 z-20 flex gap-1.5 overflow-x-auto pb-safe sm:inset-x-auto sm:bottom-auto sm:right-2 sm:top-1/2 sm:-translate-y-1/2 sm:flex-col sm:overflow-visible" aria-label="Chức năng ca tối">
          {dockBtn("kitchen", ChefHat, "Thực đơn", orderQueue.length ? `${orderQueue.length} đơn` : tray.length + cooking.length ? `${tray.length + cooking.length}` : undefined)}
          <button type="button" aria-label="Mở nhạc quán" title="Mở nhạc quán: lo-fi / YouTube"
            onClick={() => window.dispatchEvent(new CustomEvent("gqn-open-music"))}
            className="relative flex h-10 w-10 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl bg-red-700 text-[9px] font-extrabold text-white shadow-lg ring-1 ring-red-200/40">
            <Music size={21} />
            Nhạc
          </button>
          {surprise.dockButton}
          {dockBtn("help", BookOpen, "Cách chơi")}
          {dockBtn("bag", Backpack, "Túi đồ", `${game.equipped.length}`)}
          <button type="button" aria-pressed={roam} aria-label="Đi dạo quanh quán" title="Đi dạo quanh quán (tạm dừng ca)"
            onClick={() => { const next = !roam; setRoam(next); setPaused(next); if (next) setPanel(null); }}
            className={`flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-2xl text-[9px] font-extrabold shadow-lg backdrop-blur-sm ${roam ? "bg-emerald-600 text-emerald-950" : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"}`}>
            <Footprints size={21} />
            Đi dạo
          </button>
          <CameraDock preset={cameraPreset} onChange={setCameraPreset} />
          <FullscreenButton compact />
          <button type="button" aria-label={paused ? "Tiếp tục phục vụ" : "Tạm dừng"} title={paused ? "Tiếp tục" : "Tạm dừng"}
            onClick={() => setPaused((pp) => !pp)}
            className="flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-2xl bg-black/60 text-[9px] font-extrabold text-amber-50 shadow-lg ring-1 ring-amber-100/25 backdrop-blur-sm">
            {paused ? <Play size={21} /> : <Pause size={21} />}
            {paused ? "Tiếp tục" : "Tạm dừng"}
          </button>
          <button type="button" aria-label="Đóng quán sớm" title="Đóng quán sớm" onClick={finish}
            className="flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-2xl bg-red-950/85 text-[9px] font-extrabold text-red-100 shadow-lg ring-1 ring-red-300/40 backdrop-blur-sm">
            <Moon size={21} />
            Đóng quán
          </button>
        </nav>
        {roam && (
          <RoamHud
            state={roamStateRef.current}
            targetLabel={roamStateRef.current.riding ? "Xuống xe"
              : roamStateRef.current.targetId === "bike" ? "Lên xe máy"
              : roamStateRef.current.targetId === "chuba" ? "Chào chú Ba"
              : roamStateRef.current.targetId === "taphoa" ? "Tạp hoá đối diện — khách mua đồ ở đây"
              : roamStateRef.current.targetId ? "Về phục vụ bàn này" : null}
            objectiveLabel="Dạo quanh quán, chào chú Ba ở bếp"
            objectivePos={[5.55, -0.15]}
            onAction={() => {
              const st = roamStateRef.current;
              if (st.riding) { st.riding = false; st.x = st.bikeX + 0.8; st.z = st.bikeZ + 0.4; return; }
              if (st.targetId === "bike") { st.riding = true; return; }
              if (st.targetId === "taphoa") {
                setEventMsg("Tạp hoá Cô Sáu đối diện là nơi khách mua đồ dùng cá nhân. Chủ quán nhập nguyên liệu ở chợ ban ngày, không mua ở đây.");
                return;
              }
              setRoam(false); setPaused(false); setPanel("kitchen");
            }}
            onExit={() => { setRoam(false); setPaused(false); }}
            skyMode={roamSky}
            onCycleSky={() => setRoamSky((m) => (m === "night" ? "dusk" : m === "dusk" ? "day" : "night"))}
            regionId={scene.regionId}
            backdrop={scene.backdrop}
          />
        )}
        {paused && !roam && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/35">
            <button type="button" className="px-btn bg-amber-600 px-5 py-3 text-[#2a1a05]" onClick={() => setPaused(false)}>
              Tiếp tục phục vụ
            </button>
          </div>
        )}
        {panel === "kitchen" && kitchenLayout.minimized && (
          <div className="anim-pop absolute bottom-[68px] left-2 z-40 flex items-center gap-2 rounded-full border border-amber-100/30 bg-[#171208]/97 py-1.5 pl-3 pr-1.5 shadow-2xl backdrop-blur-md sm:bottom-3"
            role="region" aria-label="Bảng bếp đang thu nhỏ">
            <span className="text-xs font-black text-amber-100">
              🍳 Thực đơn · đang nấu/chín {tray.length + cooking.length}/{traySlots}
              {orderQueue.length ? ` · ${orderQueue.length} đơn` : ""}
            </span>
            <button type="button" aria-label="Mở lại bảng bếp và khay"
              onClick={() => saveKitchenLayout({ ...kitchenLayout, minimized: false })}
              className="rounded-full bg-amber-600 px-3 py-2 text-xs font-black text-[#2a1a05]">
              Mở bếp
            </button>
            <button type="button" aria-label="Đóng bảng bếp thu nhỏ"
              onClick={() => setPanel(null)}
              className="grid h-9 w-9 place-items-center rounded-full bg-black/55 text-amber-50 ring-1 ring-amber-100/25">
              <X size={16} />
            </button>
          </div>
        )}
        {panel && !(panel === "kitchen" && kitchenLayout.minimized) && (
          <div ref={panel === "kitchen" ? kitchenPanelRef : undefined}
            data-kitchen-panel={panel === "kitchen" ? "true" : undefined}
            className={`anim-pop absolute z-40 rounded-2xl border border-amber-100/25 bg-[#171208]/97 shadow-2xl backdrop-blur-md ${
              panel === "kitchen"
                ? `flex flex-col overflow-hidden ${kitchenDockClass}`
                : "inset-x-2 bottom-[68px] max-h-[52%] overflow-y-auto sm:inset-x-auto sm:bottom-3 sm:left-3 sm:w-[min(720px,calc(100%-96px))]"}`}
            style={panel === "kitchen" ? kitchenPanelStyle() : undefined}
            data-kitchen-locked={panel === "kitchen" ? String(kitchenLayout.locked) : undefined}
            onPointerDown={(e) => e.stopPropagation()}
            role="region" aria-label="Bảng bếp và khay món">
            {panel === "kitchen" && !kitchenLayout.locked && (<>
              {([
                ["n", "Kéo cạnh trên để chỉnh chiều cao bảng bếp", "inset-x-14 top-0 h-4 cursor-ns-resize"],
                ["s", "Kéo cạnh dưới để chỉnh chiều cao bảng bếp", "inset-x-14 bottom-0 h-4 cursor-ns-resize"],
                ["w", "Kéo cạnh trái để chỉnh chiều rộng bảng bếp", "inset-y-14 left-0 w-4 cursor-ew-resize"],
                ["e", "Kéo cạnh phải để chỉnh chiều rộng bảng bếp", "inset-y-14 right-0 w-4 cursor-ew-resize"],
                ["nw", "Kéo góc trên trái để chỉnh cả rộng và cao bảng bếp", "left-0 top-0 h-8 w-8 cursor-nwse-resize"],
                ["ne", "Kéo góc trên phải để chỉnh cả rộng và cao bảng bếp", "right-0 top-0 h-8 w-8 cursor-nesw-resize"],
                ["sw", "Kéo góc dưới trái để chỉnh cả rộng và cao bảng bếp", "bottom-0 left-0 h-8 w-8 cursor-nesw-resize"],
                ["se", "Kéo góc dưới phải để chỉnh cả rộng và cao bảng bếp", "bottom-0 right-0 h-8 w-8 cursor-nwse-resize"],
              ] as const).map(([mode, label, cls]) => (
                <button key={mode} type="button" aria-label={label} title={label}
                  onPointerDown={startResize(mode)} onPointerMove={moveResize}
                  onPointerUp={endResize} onPointerCancel={endResize}
                  className={`absolute z-30 touch-none bg-transparent ${cls}`}>
                  {mode.length === 2 && (
                    <span aria-hidden="true" className="grid h-full w-full place-items-center text-xs font-black text-amber-200/80">⤢</span>
                  )}
                  {mode === "n" && <span className="mx-auto mt-1 block h-1.5 w-16 rounded-full bg-amber-200/70" />}
                  {mode === "s" && <span className="mx-auto mt-2 block h-1.5 w-16 rounded-full bg-amber-200/50" />}
                </button>
              ))}
            </>)}
            <div className="sticky top-0 z-10 shrink-0 bg-[#171208]/95 px-2.5 pb-1 pt-2">
             <div className="flex items-center gap-1.5">
              <span className={`min-w-0 flex-1 truncate text-[11px] font-extrabold uppercase tracking-wide text-amber-300 ${panel === "kitchen" && !kitchenLayout.locked ? "cursor-grab touch-none select-none active:cursor-grabbing" : "select-none"}`}
                role={panel === "kitchen" && !kitchenLayout.locked ? "button" : undefined}
                aria-label={panel === "kitchen" ? (kitchenLayout.locked ? "Bảng bếp đang khóa, không kéo dời hay kéo to nhỏ được" : "Kéo để di chuyển bảng bếp tới vị trí khác, thả gần mép để tự neo, chụm hai ngón để phóng thu") : undefined}
                title={panel === "kitchen" ? (kitchenLayout.locked ? "Đang khóa — bấm Mở khóa nếu muốn kéo dời/kéo to nhỏ" : "Kéo để dời bảng bếp · thả gần mép để neo · chụm 2 ngón phóng/thu") : undefined}
                onPointerDown={panel === "kitchen" && !kitchenLayout.locked ? startResize("move") : undefined}
                onPointerMove={panel === "kitchen" && !kitchenLayout.locked ? moveResize : undefined}
                onPointerUp={panel === "kitchen" && !kitchenLayout.locked ? endResize : undefined}
                onPointerCancel={panel === "kitchen" && !kitchenLayout.locked ? endResize : undefined}>
                {panel === "kitchen" ? "🍳 Thực đơn bán" : panel === "help" ? "Cách chơi ca tối" : "Túi đồ đang trang bị"}
              </span>
              {panel === "kitchen" && (<>
                <button type="button" aria-pressed={kitchenLayout.locked}
                  aria-label={kitchenLayout.locked ? "Mở khóa bảng bếp để kéo dời và kéo to nhỏ" : "Khóa bảng bếp, tránh kéo nhầm to nhỏ"}
                  title={kitchenLayout.locked ? "Đang khóa: chuột không kéo dời/kéo to nhỏ được. Bấm để mở khóa chỉnh bố cục." : "Đang mở khóa: kéo tiêu đề dời chỗ, kéo cạnh/góc to nhỏ. Bấm để khóa lại."}
                  onClick={() => saveKitchenLayout({ ...kitchenLayout, locked: !kitchenLayout.locked })}
                  className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-black ring-1 ${
                    kitchenLayout.locked
                      ? "bg-emerald-600 text-emerald-950 ring-emerald-200"
                      : "bg-amber-600 text-[#2a1a05] ring-amber-200"}`}>
                  {kitchenLayout.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                  {kitchenLayout.locked ? "Đã khóa" : "Đang mở"}
                </button>
                <button type="button" aria-label="Thu nhỏ bảng bếp thành thanh badge"
                  title="Thu nhỏ bảng bếp"
                  onClick={() => saveKitchenLayout({ ...kitchenLayout, minimized: true })}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/50 text-base font-black text-amber-50 ring-1 ring-amber-100/25">
                  −
                </button>
              </>)}
              <button type="button" aria-label="Đóng bảng" onClick={() => setPanel(null)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25">
                <X size={16} />
              </button>
             </div>
             {panel === "kitchen" && !kitchenLayout.locked && (
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl bg-black/35 px-2 py-1.5 text-[10px] font-bold text-amber-100/85 ring-1 ring-amber-100/15"
                role="group" aria-label="Chỉnh bố cục bảng bếp khi đang mở khóa">
                <span className="flex items-center gap-1" role="group" aria-label="Kích thước bảng bếp">
                  {([["peek", "Gọn"], ["half", "Vừa"], ["full", "To"]] as const).map(([mode, label]) => (
                    <button key={mode} type="button" aria-pressed={sheetMode === mode}
                      aria-label={`Bảng bếp ${label.toLowerCase()}`}
                      onClick={() => {
                        setSheetMode(mode);
                        const portrait = kitchenOrientation() === "portrait";
                        const size = mode === "peek"
                          ? (portrait ? { w: 300, h: 400 } : { w: 360, h: 400 })
                          : mode === "full"
                            ? (portrait ? { w: 400, h: 580 } : { w: 560, h: 580 })
                            : (portrait ? { w: 320, h: 500 } : { w: 400, h: 500 });
                        saveKitchenLayout(clampKitchen({ ...kitchenLayout, ...size, minimized: false }));
                        try { localStorage.setItem("owner-kitchen-sheet-v2", mode); } catch { /* bỏ qua */ }
                      }}
                      className={`rounded-full px-2 py-1 font-black ${
                        sheetMode === mode ? "bg-amber-600 text-[#2a1a05]" : "bg-black/50 text-amber-50 ring-1 ring-amber-100/25"}`}>
                      {label}
                    </button>
                  ))}
                </span>
                <span className="flex flex-wrap items-center gap-1" role="group" aria-label="Neo bảng bếp vào vị trí">
                  {([
                    ["default", "Mặc định"], ["left", "← Trái"], ["right", "Phải →"], ["top", "↑ Trên"],
                    ["bottom", "↓ Dưới"], ["center", "◎ Giữa"], ["float", "✋ Tự do"],
                  ] as const).map(([dock, label]) => (
                    <button key={dock} type="button" aria-pressed={kitchenLayout.dock === dock}
                      aria-label={dock === "default" ? "Đưa bảng bếp về vị trí mặc định gọn sát thanh menu bên phải" : dock === "float" ? "Bảng bếp tự do, kéo tiêu đề để dời" : `Neo bảng bếp ${label.replace(/[^A-Za-zÀ-ỹ ]/g, "").trim().toLowerCase()}`}
                      onClick={() => saveKitchenLayout(clampKitchen({
                        ...kitchenLayout, dock, minimized: false,
                        ...(dock === "default" ? { w: defaultKitchenLayout().w, h: defaultKitchenLayout().h } : {}),
                      }))}
                      className={`rounded-full px-2 py-1 ring-1 ${
                        kitchenLayout.dock === dock
                          ? "bg-amber-600 text-[#2a1a05] ring-amber-200"
                          : "bg-black/50 text-amber-50 ring-amber-100/25"}`}>
                      {label}
                    </button>
                  ))}
                </span>
                <label className="flex items-center gap-1">
                  Rộng
                  <input type="range" min={280} max={880} step={10} value={Math.round(kitchenLayout.w)}
                    aria-label="Chỉnh chiều rộng bảng bếp"
                    onChange={(e) => saveKitchenLayout(clampKitchen({ ...kitchenLayout, w: Number(e.target.value) }))}
                    className="w-14 accent-amber-500" />
                </label>
                <label className="flex items-center gap-1">
                  Cao
                  <input type="range" min={320} max={760} step={10} value={Math.round(kitchenLayout.h)}
                    aria-label="Chỉnh chiều cao bảng bếp"
                    onChange={(e) => saveKitchenLayout(clampKitchen({ ...kitchenLayout, h: Number(e.target.value) }))}
                    className="w-14 accent-amber-500" />
                </label>
                <button type="button" aria-label="Đặt lại mặc định và khóa bảng bếp"
                  onClick={() => {
                    setSheetMode("half");
                    try { localStorage.setItem("owner-kitchen-sheet-v2", "half"); } catch { /* bỏ qua */ }
                    saveKitchenLayout(defaultKitchenLayout());
                  }}
                  className="rounded-full bg-black/50 px-2 py-1 ring-1 ring-amber-100/25">
                  Đặt lại mặc định
                </button>
                <span className="text-amber-100/55">Kéo tiêu đề dời · kéo cạnh/góc to nhỏ · xong bấm Khóa</span>
              </div>
             )}
            </div>
            <div className={panel === "kitchen" ? "flex min-h-0 flex-1 flex-col gap-1.5 px-2 pb-2" : "space-y-3 px-3 pb-8"}>
              {panel === "kitchen" && (<>
          <section className="flex shrink-0 items-center gap-x-2 overflow-hidden whitespace-nowrap rounded-xl border border-sky-200/25 bg-sky-950/55 px-2 py-1 text-[10px] font-bold text-sky-50" aria-label="Nhân viên đang làm gì"
            title={`Linh: ${tray.length ? `đang bưng ${tray.length} món chín ra bàn khớp` : cooking.length ? "đang chờ bếp ra món, ghi đơn mới" : orderQueue.length ? "đang ghi đơn, chờ chủ quán nấu" : "đứng quầy chờ khách"} · Tuấn: ${ingredients < 6 ? "sẵn sàng chạy mua nguyên liệu gấp" : "phụ dọn bàn, tiếp đá/nước"} · Chú Ba: ${cooking.length ? `canh ${cooking.length} món trên bếp` : "canh bếp than, nhắc khách uống nước"}`}>
            <span className="min-w-0 truncate">🙋‍♀️ <b>Linh:</b> {tray.length ? `bưng ${tray.length} món chín` : cooking.length ? "chờ bếp ra món" : orderQueue.length ? "ghi đơn mới" : "đứng quầy"}</span>
            <span className="hidden min-w-0 truncate min-[480px]:inline">🛵 <b>Tuấn:</b> {ingredients < 6 ? "chạy mua gấp" : "dọn bàn, tiếp đá"}</span>
            <span className="hidden min-w-0 truncate min-[620px]:inline">👴 <b>Chú Ba:</b> {cooking.length ? `canh ${cooking.length} món` : "canh bếp than"}</span>
            <label className="ml-auto flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-black/45 px-2 py-1 ring-1 ring-sky-200/30">
              <input type="checkbox" checked={autoServe} aria-label="Nhân viên tự bưng món chín tới bàn khớp"
                onChange={(e) => {
                  setAutoServe(e.target.checked);
                  try { localStorage.setItem("owner-auto-serve", e.target.checked ? "1" : "0"); } catch { /* bỏ qua */ }
                }}
                className="h-3.5 w-3.5 accent-emerald-500" />
              Tự bưng
            </label>
          </section>
          <button type="button" aria-expanded={bonusDetailsOpen}
            aria-label="Xem chi tiết bonus tốc độ nấu và phục vụ"
            title={`Cấp Lv${level} +${levelBonus}% · vật phẩm/nhân viên nấu +${bonus.cook}% · ${plan.name} nấu +${plan.cook}% → giảm thời gian nấu ${Math.round(cookReduction)}% (trần 60%) · phục vụ +${Math.round(serveBonus)}% (trần 80%)${prepCookBonus ? ` · sơ chế sáng nay nấu +${prepCookBonus}%, chất lượng +${prepQualityBonus}` : ""}`}
            onClick={() => setBonusDetailsOpen((v) => !v)}
            className="shrink-0 truncate rounded-lg bg-black/30 px-2 py-1 text-left text-[10px] font-semibold text-amber-100/80">
            ⚡ Nấu nhanh −{Math.round(cookReduction)}% · phục vụ +{Math.round(serveBonus)}% · Lv{level} · {plan.name}
            {bonusDetailsOpen
              ? ` — cấp +${levelBonus}% · đồ/nhân viên +${bonus.cook}% · VIP nấu +${plan.cook}% (trần nấu 60%, phục vụ 80%)${prepCookBonus ? ` · sơ chế +${prepCookBonus}% nấu, +${prepQualityBonus} chất lượng` : ""}`
              : " · chạm xem chi tiết"}
          </button>
          {/* THỰC ĐƠN BÁN — luôn hiện gọn dưới khay, danh sách cuộn trong khung */}
          {(
          <section className={`px-panel flex min-h-0 flex-col p-2 ${menuCollapsed ? "shrink-0" : "flex-1"}`} aria-label="Thực đơn bán của chủ quán">
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <h3 className="flex items-center gap-1 text-xs font-black uppercase tracking-wide text-amber-300">
                <ChefHat size={14} /> Thực đơn bán
              </h3>
              <span className="rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-extrabold text-amber-100">
                🌿 Kho {inventory.reduce((sum, lot) => sum + lot.qty, 0)} đv + dự phòng {reserve}
                {plannedDishIds.length ? ` · menu hôm nay ${plannedDishIds.length} món` : " · chưa lên menu hôm nay"}
              </span>
              <span className="flex rounded-full bg-black/50 p-0.5 ring-1 ring-amber-100/20" role="group" aria-label="Phạm vi thực đơn">
                <button type="button" aria-pressed={menuScope === "needed"} onClick={() => setMenuScope("needed")}
                  className={`rounded-full px-2 py-1 text-[10px] font-black ${menuScope === "needed" ? "bg-amber-600 text-[#2a1a05]" : "text-amber-50"}`}>
                  Món khách gọi ({orderedDishIds.size})
                </button>
                <button type="button" aria-pressed={menuScope === "all"} onClick={() => setMenuScope("all")}
                  className={`rounded-full px-2 py-1 text-[10px] font-black ${menuScope === "all" ? "bg-amber-600 text-[#2a1a05]" : "text-amber-50"}`}>
                  Toàn bộ thực đơn
                </button>
              </span>
              {ingredients < 8 && (
                <button type="button" onClick={buyEmergencyIngredients}
                  aria-label="Mua gấp 10 nguyên liệu từ tạp hoá gần quán"
                  className="rounded-full bg-sky-600 px-2 py-1 text-[10px] font-black text-white">
                  Mua gấp +10 · {fmtMoney(Math.round(180 * tier.priceMul))}
                </button>
              )}
              <button type="button" aria-expanded={!menuCollapsed}
                aria-label={menuCollapsed ? "Mở thực đơn bán" : "Thu gọn thực đơn bán"}
                onClick={() => {
                  const next = !menuCollapsed;
                  setMenuCollapsed(next);
                  try { localStorage.setItem("owner-menu-collapsed-v2", next ? "1" : "0"); } catch { /* bỏ qua */ }
                }}
                className="ml-auto rounded-lg bg-black/45 px-2 py-1 text-[10px] font-bold text-amber-50 ring-1 ring-amber-100/25">
                {menuCollapsed ? "Mở thực đơn" : "Thu gọn"}
              </button>
            </div>
            {!menuCollapsed && (<div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
              <div className="mt-1.5 flex items-center gap-1.5">
                <label className="flex min-w-28 flex-1 items-center gap-1.5 rounded-lg border border-amber-100/25 bg-black/35 px-2 py-1">
                  <Search size={13} className="shrink-0 text-amber-400" />
                  <input value={menuSearch} aria-label="Tìm món trong thực đơn bán"
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Tìm món…"
                    className="w-full bg-transparent text-xs text-amber-50 outline-none placeholder:text-amber-100/40" />
                </label>
                <div className="flex max-w-[58%] gap-1 overflow-x-auto pb-0.5" role="group" aria-label="Lọc thực đơn theo nhóm món">
                  {MENU_CATEGORIES.map((cat) => (
                    <button key={cat} type="button" aria-pressed={menuCategory === cat}
                      onClick={() => setMenuCategory(cat)}
                      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-extrabold ${
                        menuCategory === cat ? "bg-amber-600 text-[#2a1a05]" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-1.5 grid gap-1.5 pb-1" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${kitchenLayout.w < 430 ? 118 : kitchenLayout.w < 650 ? 136 : 150}px, 1fr))` }} aria-label="Danh sách món bán">
                {kitchenDishes.map((dish) => {
                  const locked = dish.reqLevel > level;
                  const cost = dishCost(dish);
                  const sellPrice = dishPrice(dish.price, level);
                  const profit = sellPrice - Math.round(cost * 12 * tier.priceMul);
                  const canCookQty = dishPortionsFromStock(dish.id, stockNow);
                  const missing = missingForDish(dish.id, stockNow);
                  const missingUnits = missing.reduce((sum, line) => sum + line.missing, 0);
                  const shortage = !canCookDish(dish.id);
                  const plannedPortions = todayMenuPlan[dish.id] ?? 0;
                  const committedPortions = (servedByDish[dish.id] ?? 0)
                    + tray.filter((t) => t.dishId === dish.id).length
                    + cooking.filter((c) => c.dishId === dish.id).length;
                  const recipeText = recipeForDish(dish.id)
                    .map((line) => `${ingredientById(line.ingredientId)?.name ?? line.ingredientId} ×${line.qty}`)
                    .join(" · ");
                  const trayFull = cooking.length + tray.length >= traySlots;
                  const reason = locked
                    ? `🔒 Chưa mở khóa — cần Lv${dish.reqLevel} (bạn Lv${level})`
                    : shortage
                      ? `🌿 Hết nguyên liệu: ${missingText(dish.id)} (dự phòng còn ${reserve})`
                      : trayFull
                        ? `🧺 Khay/bếp đầy ${traySlots} ô — phục vụ bớt món chín`
                        : null;
                  const isOrdered = orderedDishIds.has(dish.id);
                  const expiryState = dishExpiryOf(dish.id);
                  const dishDiscount = discountOf(dish.id);
                  const isRemoved = removedDishIds.includes(dish.id);
                  const isHighlight = highlightDishId === dish.id;
                  return (
                    <article key={dish.id}
                      title={`${dish.name} · bán ${fmtMoney(sellPrice)} · vốn chợ ~${fmtMoney(Math.round(cost * 9 * tier.priceMul))} · lãi ~${fmtMoney(profit)} · ${recipeText || `${cost} nguyên liệu`}`}
                      className={`overflow-hidden rounded-xl bg-[#2b2016] text-left text-amber-50 ${
                        isHighlight ? "ring-4 ring-emerald-400" : isOrdered ? "ring-2 ring-amber-400" : "ring-1 ring-amber-100/15"}`}>
                      {locked ? (
                        <span className="flex h-9 items-center justify-center bg-black/45 text-amber-100/60"><Lock size={15} /></span>
                      ) : (
                        <DishImage dishId={dish.id} className="h-9 w-full" />
                      )}
                      <span className="block px-2 py-1.5">
                        <span className="flex flex-wrap items-center gap-1 text-[9px] font-black uppercase tracking-wide text-amber-400">
                          {dishCategoryOf(dish.id)}{dish.id === scene.specialtyDishId ? " · đặc sản" : ""}
                          {isOrdered && (
                            <span className="rounded-full bg-amber-600 px-1.5 py-0.5 text-[9px] font-black text-[#2a1a05]">
                              KHÁCH ĐANG GỌI
                            </span>
                          )}
                          {dish.fastServe && (
                            <span className="rounded-full bg-sky-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                              ⚡ NHANH ×3
                            </span>
                          )}
                          {expiryState === "expired" && (
                            <span className="rounded-full bg-red-700 px-1.5 py-0.5 text-[9px] font-black text-white">⛔ QUÁ HẠN — KHÔNG BÁN</span>
                          )}
                          {expiryState === "today" && (
                            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-black text-[#2a1a05]">HẾT HẠN HÔM NAY</span>
                          )}
                          {expiryState === "soon" && (
                            <span className="rounded-full bg-zinc-600 px-1.5 py-0.5 text-[9px] font-black text-white">HẾT HẠN NGÀY MAI</span>
                          )}
                          {dishDiscount > 0 && (
                            <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-emerald-950">GIẢM {dishDiscount}% HÔM NAY</span>
                          )}
                          {isRemoved && (
                            <span className="rounded-full bg-zinc-700 px-1.5 py-0.5 text-[9px] font-black text-zinc-100">ĐÃ GỠ KHỎI MENU</span>
                          )}
                        </span>
                        <span className="block truncate text-xs font-extrabold leading-tight">{dish.name}</span>
                        <span className="mt-0.5 block text-[10px] leading-snug text-amber-100/75">
                          {fmtMoney(sellPrice)} · {dish.fastServe ? "chuẩn bị" : "nấu"} {effectiveCookSec(dish).toFixed(1)}s{dish.fastServe ? " ×3" : ""}
                          <br />Kho {canCookQty} phần{missingUnits && !shortage ? ` +dự phòng ${missingUnits}` : ""}
                          {plannedPortions ? ` · menu ${committedPortions}/${plannedPortions}` : " · ngoài menu"}
                          {locked ? ` · mở Lv${dish.reqLevel}` : ""}
                        </span>
                        {reason && (
                          <span className="mt-1 block rounded-md bg-red-950/60 px-1.5 py-0.5 text-[10px] font-bold leading-snug text-red-200">
                            {reason}
                          </span>
                        )}
                        <button type="button"
                          aria-label={reason ?? `Nấu ${dish.name}, thêm vào khay, giá bán ${fmtMoney(sellPrice)}`}
                          aria-disabled={!!reason}
                          onClick={() => cookDish(dish.id)}
                          className={`px-btn mt-1.5 w-full px-2 py-1.5 text-xs ${
                            reason ? "bg-zinc-700 text-zinc-200" : "bg-emerald-600 text-emerald-950"}`}>
                          {locked ? `🔒 Mở ở Lv${dish.reqLevel}`
                            : expiryState === "expired" ? "⛔ Quá hạn — không nấu"
                            : isRemoved ? "Đã gỡ khỏi menu"
                            : shortage ? "🌿 Hết nguyên liệu"
                            : trayFull ? "🧺 Khay đang đầy"
                            : isOrdered ? "🔥 Nấu món khách gọi" : "🔥 Nấu / Thêm vào khay"}
                        </button>
                        {(expiryState === "today" || expiryState === "soon") && !locked && dishDiscount === 0 && (
                          <button type="button"
                            aria-label={`Giảm giá 20% hôm nay cho ${dish.name} để bán trước khi hết hạn`}
                            onClick={() => {
                              setDiscounts((prev) => ({ ...prev, [dish.id]: { pct: 20, day: game.day } }));
                              setEventMsg(`Đã giảm 20% ${dish.name} hôm nay để bán trước hạn — khách thấy “giảm hôm nay”.`);
                            }}
                            className="px-btn mt-1 w-full bg-amber-500 px-2 py-1 text-[10px] text-[#2a1a05]">
                            Giảm 20% bán trước hạn
                          </button>
                        )}
                        {(expiryState === "expired" || isRemoved) && !locked && (
                          <button type="button"
                            aria-label={isRemoved ? `Đưa ${dish.name} trở lại menu hôm nay` : `Gỡ ${dish.name} khỏi menu hôm nay`}
                            onClick={() => {
                              setRemovedDishIds((prev) => isRemoved
                                ? prev.filter((id) => id !== dish.id)
                                : [...prev, dish.id]);
                              setEventMsg(isRemoved
                                ? `${dish.name} đã trở lại menu hôm nay.`
                                : `Đã gỡ ${dish.name} khỏi menu — khách chỉ thấy món không bán hôm nay.`);
                            }}
                            className="px-btn mt-1 w-full bg-zinc-700 px-2 py-1 text-[10px] text-zinc-100">
                            {isRemoved ? "Đưa lại vào menu" : "Gỡ khỏi menu hôm nay"}
                          </button>
                        )}
                        {shortage && !locked && (
                          <button type="button"
                            aria-label={`Mua gấp đúng phần nguyên liệu thiếu cho ${dish.name}: ${missingText(dish.id)}`}
                            onClick={() => buyEmergencyForDish(dish.id)}
                            className="px-btn mt-1 w-full bg-sky-600 px-2 py-1 text-[10px] text-white">
                            🛵 Mua gấp đúng phần thiếu (giá cao hơn chợ sáng)
                          </button>
                        )}
                      </span>
                    </article>
                  );
                })}
              </div>
              {kitchenDishes.length === 0 && (
                <p className="rounded-lg bg-black/30 p-2 text-xs text-[var(--dim)]">
                  {menuScope === "needed" && orderedDishIds.size === 0
                    ? "Chưa có khách gọi món. Chuyển sang “Toàn bộ thực đơn” để nấu sẵn."
                    : "Không có món nào khớp tìm kiếm/lọc. Xóa từ khóa hoặc chọn nhóm “Tất cả”."}
                </p>
              )}
            </div>)}
          </section>
          )}
          <div className="shrink-0 truncate rounded-lg border border-amber-100/15 bg-black/30 px-2 py-1 text-[11px]"
            title={QUESTS.find((q) => !game.questsDone.includes(q.id)) ? `${QUESTS.find((q) => !game.questsDone.includes(q.id))?.title} — ${QUESTS.find((q) => !game.questsDone.includes(q.id))?.desc}` : "Đã xong hết nhiệm vụ hiện có!"}>
            <span className="font-bold text-amber-300">Nhiệm vụ: </span>
            {QUESTS.find((q) => !game.questsDone.includes(q.id))
              ? `${QUESTS.find((q) => !game.questsDone.includes(q.id))?.title} — ${QUESTS.find((q) => !game.questsDone.includes(q.id))?.desc}`
              : "Đã xong hết nhiệm vụ hiện có!"}
          </div>
              </>)}
          {panel === "help" && (
            <div className="px-panel anim-pop p-3 text-sm leading-relaxed">
              <b>Cách chơi:</b> kéo để xoay camera, cuộn/chụm để zoom. Bấm món ở bếp để nấu, món chín lên khay,
              bấm chọn món rồi bấm đúng bàn/bong bóng order (bàn khớp món sẽ sáng xanh).
              Phục vụ nhanh liên tiếp để tăng combo và tiền boa. Khách xin nước lọc/gọi xe thì bấm vào bàn để +điểm nhậu văn minh.
              Thanh kiên nhẫn chuyển đỏ là khách sắp bỏ về!
            </div>
          )}
          {panel === "bag" && (
            <div className="px-panel anim-pop p-3 text-sm">
              <b>Đang trang bị ({game.equipped.length}):</b>{" "}
              {game.equipped.map((id) => itemById(id)).filter(Boolean).map((i) => i?.name).join(" · ") || "Chưa có vật phẩm nào."}
            </div>
          )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Hội thoại cốt truyện ---------- */
interface Dialogue { speaker: string; text: string; }
function storyLines(name: string): Dialogue[] {
  return [
    { speaker: "Sài Gòn, chiều mưa", text: `${name} ôm thùng đồ cá nhân rời công ty. 27 tuổi, vừa bị cắt giảm nhân sự, tiền thuê nhà còn nợ hai tháng.` },
    { speaker: "Tin nhắn của chú Ba", text: "“Tối nay qua quán phụ chú một bữa. Nhân viên nghỉ hết rồi.”" },
    { speaker: "Chú Ba", text: `“${name} đó hả con? Lại đây, mặc tạp dề vào. Mất việc không đáng sợ. Đáng sợ là mình tự coi mình hết giá trị.”` },
    { speaker: name, text: "“Chú… quán mình sao vắng vậy? Bàn ghế cũ, tủ lạnh kêu rè rè…”" },
    { speaker: "Chú Ba", text: "“Chủ mặt bằng báo rồi: 90 ngày nữa phải trả quán. Chuỗi nhà hàng của thằng Khang muốn thuê lại chỗ này.”" },
    { speaker: name, text: "“Khang? Bạn thân cũ của con… Không. Con sẽ ở lại phụ chú. Từ quán cóc này, mình đi lên thành chuỗi nhà hàng cho họ xem.”" },
    { speaker: "Chú Ba", text: "“Được! Nhưng nhớ: quán nhậu là nơi người ta tìm bữa ăn ngon và bạn hiền. Nhắc khách uống nước, gọi xe về. Lớn cỡ nào cũng giữ cái tâm, nghe con.”" },
    { speaker: "Hành trình Lv1–99", text: "Ban ngày đi chợ, gặp bà Tám, Linh, Tuấn, chọn cảnh khắp 4 miền. Ban đêm mở quán 3D phục vụ khách. Lên Lv99 để thành đế chế chuỗi nhà hàng, hoặc đổi vai làm khách nhậu ghé quán." },
  ];
}

interface LocationDef {
  id: string; name: string; icon: LucideIcon; desc: string; energy: number; reqLevel?: number;
}
const LOCATIONS: LocationDef[] = [
  { id: "market", name: "Chợ đầu hẻm", icon: ShoppingBasket, desc: "Mua nguyên liệu, mặc cả với tiểu thương", energy: 10 },
  { id: "batam", name: "Nhà bà Tám", icon: User, desc: "Bậc thầy nước chấm, giữ bí mật cuốn sổ công thức", energy: 25 },
  { id: "linh", name: "Gặp Linh", icon: Wallet, desc: "Kế toán kiêm quản lý, giữ sổ nợ của quán", energy: 20 },
  { id: "tuan", name: "Gặp Tuấn", icon: Bike, desc: "Shipper ruột, rành mọi ngóc ngách", energy: 20 },
  { id: "khang", name: "Văn phòng Khang", icon: Building2, desc: "Bạn thân cũ, nay là giám đốc chuỗi đối thủ", energy: 20 },
  { id: "region-trip", name: "Đi vùng mới học món", icon: MapPin, desc: "Học món đặc sản vùng miền, nhận XP lớn", energy: 35, reqLevel: 30 },
  { id: "branch", name: "Quản lý chi nhánh", icon: Store, desc: "Thu tiền chi nhánh, kiểm tra vận hành chuỗi", energy: 15, reqLevel: 60 },
  { id: "central", name: "Bếp trung tâm", icon: ChefHat, desc: "Chuẩn hóa công thức, đào tạo bếp trưởng", energy: 25, reqLevel: 90 },
  { id: "tavern", name: "Chuẩn bị quán", icon: Sparkles, desc: "Dọn dẹp, sơ chế, hồi sức trước ca tối", energy: 0 },
];

export function App() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [username, setUsername] = useState<string | null>(null);
  // Mở lại game: xoay token phiên đã nhớ trước khi tải save (token cũ hủy ngay).
  const [sessionChecked, setSessionChecked] = useState(() => !readStoredToken());
  useEffect(() => {
    const stored = readStoredToken();
    if (!stored) { setSessionChecked(true); return; }
    let cancelled = false;
    api.resumeSession({ token: stored })
      .then((r) => {
        if (cancelled) return;
        if (r.ok && r.token && r.username) {
          storeAuthToken(r.token, r.username, r.remember);
          setToken(r.token);
          setUsername(r.username);
          setRole(r.role);
          setServerVip(r.vip);
          setVipPlanState({ tier: r.vipTier, until: r.vipUntil, capacity: r.vipTrayCapacity });
        } else {
          // Hết hạn/bị khóa/bị thu hồi: bỏ token, giữ tên để điền sẵn đăng nhập lại.
          clearStoredAuth(false);
          setToken(null);
        }
      })
      .catch(() => { /* lỗi mạng: giữ token cũ, getSave sẽ quyết định */ })
      .finally(() => { if (!cancelled) setSessionChecked(true); });
    return () => { cancelled = true; };
    // chỉ chạy một lần khi mở game
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setCityStorageUser(username); }, [username]);
  const [game, setGame] = useState<GameState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<"map" | "items" | "quests" | "profile">("map");
  const [ownerPanel, setOwnerPanel] = useState<null | "scenes" | "adventure" | "log" | "manage" | "market" | "ops">(null);
  const [opsTab, setOpsTab] = useState<OwnerOpsTab>("expiry");
  const [opsNonce, setOpsNonce] = useState(0);
  const [previewStyleId, setPreviewStyleId] = useState<SceneStyleId | null>(null);
  const [previewMountReady, setPreviewMountReady] = useState(true);
  const [errand, setErrand] = useState<null | {
    kind: string; label: string; npc: string; place: string;
    x: number; z: number; stage: "travel" | "dialogue";
  }>(null);
  const [errandReadyKeys, setErrandReadyKeys] = useState<Set<string>>(new Set());
  const [, setErrandTick] = useState(0);
  const [meetNpc, setMeetNpc] = useState(false);
  const openOps = (tab: OwnerOpsTab) => {
    setOpsTab(tab); setOpsNonce((n) => n + 1);
    setTab("map"); setOwnerPanel("ops");
  };
  /** Chủ quán xem trước nội thất phòng VIP (chỉ xem/quản lý, không có nút của khách). */
  const [ownerVipPreview, setOwnerVipPreview] = useState<string | null>(null);
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [guestProfileOpen, setGuestProfileOpen] = useState(false);
  const [guestPanelRequest, setGuestPanelRequest] = useState<{ panel: GuestPanelId; nonce: number } | null>(null);
  const [shiftActive, setShiftActive] = useState(false);
  /** Chủ quán đi bộ/lái xe ban ngày tới chợ trung tâm để mua nguyên liệu. */
  const [ownerDayRoam, setOwnerDayRoam] = useState(false);
  const [ownerRoamSky, setOwnerRoamSky] = useState<"day" | "dusk" | "night">("day");
  const [nearMarket, setNearMarket] = useState(false);
  const ownerRoamRef = useRef<RoamState>(createRoamState());
  const [toasts, setToasts] = useState<string[]>([]);
  const [dialogue, setDialogue] = useState<{ title: string; lines: Dialogue[]; idx: number } | null>(null);
  const [saveStatus, setSaveStatus] = useState("Chưa lưu");
  const [music, setMusic] = useState(true);
  // âm thanh môi trường theo concept quán đang dùng/xem thử
  const ambienceStyleId = previewStyleId ?? game?.ownerOps?.sceneStyleId ?? null;
  useEffect(() => {
    if (game && music) setConceptAmbience(ambienceStyleId);
    else setConceptAmbience(null);
  }, [ambienceStyleId, game, music]);
  const [musicPanelOpen, setMusicPanelOpen] = useState(false);
  const [musicSource, setMusicSource] = useState<"builtin" | "youtube">("builtin");
  const [globalMusic, setGlobalMusic] = useState<{ active: boolean; source: "off" | "builtin" | "youtube" }>({
    active: false, source: "off",
  });
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [rarityFilter, setRarityFilter] = useState<string>("Tất cả");
  const [confirmReset, setConfirmReset] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<Array<string | null>>([null, null, null]);
  const [role, setRole] = useState<"user" | "admin" | null>(null);
  const [serverVip, setServerVip] = useState(false);
  const [vipPlanState, setVipPlanState] = useState<{ tier: VipPlanId; until: string | null; capacity: number }>(
    { tier: "free", until: null, capacity: 3 });
  const [announcement, setAnnouncement] = useState("");
  const [maintenance, setMaintenance] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  // HUD gọn + tự động ẩn thanh trên/dưới (nhớ theo vai + hướng màn hình).
  const hud = useHudChrome(game?.mode ?? "owner", {
    keepVisible: lobbyOpen || guestProfileOpen || showAdmin || maintenance
      || !!announcement || musicPanelOpen,
  });
  const [adminFocusUser, setAdminFocusUser] = useState<{ username: string; nonce: number } | null>(null);
  const saveTimer = useRef<number | null>(null);
  const saveVersionRef = useRef(0);
  /** Số dư máy chủ đã biết (tiền quán/ví khách) để đồng bộ delta khi Admin nạp tiền/vé số. */
  const serverBalancesRef = useRef<{ owner: number; guest: number } | null>(null);
  const seenPlayerNotifsRef = useRef<Set<number>>(new Set());
  const [lotteryWon, setLotteryWon] = useState(0);
  const gameRef = useRef<GameState | null>(null);
  gameRef.current = game;

  const handleMusicSourceChange = useCallback((source: "builtin" | "youtube") => {
    setMusicSource(source);
    if (source === "youtube") setMusicOn(false);
    else if (music && !globalMusic.active) setMusicOn(true);
  }, [globalMusic.active, music]);

  const handleGlobalMusicState = useCallback((active: boolean, source: "off" | "builtin" | "youtube") => {
    setGlobalMusic((prev) => (prev.active === active && prev.source === source ? prev : { active, source }));
  }, []);

  // Nhạc toàn game của Admin đè nhạc quán; tắt đi thì nhạc quán/lo-fi tự phát lại.
  useEffect(() => {
    if (globalMusic.active && globalMusic.source === "youtube") {
      setMusicOn(false);
    } else if (!globalMusic.active && music && musicSource === "builtin") {
      setMusicOn(true);
    }
  }, [globalMusic.active, globalMusic.source, music, musicSource]);

  useEffect(() => {
    setFailureNoticeText((_e, message) => `Có lỗi xảy ra: ${message}`);
  }, []);

  // Lần chạm đầu tiên vào game: mở khóa AudioContext để nhạc lo-fi nghe được ngay,
  // thay vì im lặng vì trình duyệt treo tiếng khi tải lại trang.
  const musicRef = useRef(music);
  musicRef.current = music;
  const musicSourceRef = useRef(musicSource);
  musicSourceRef.current = musicSource;
  const globalActiveRef = useRef(globalMusic.active);
  globalActiveRef.current = globalMusic.active;
  useEffect(() => {
    const unlock = () => {
      if (musicRef.current && musicSourceRef.current === "builtin" && !globalActiveRef.current) {
        setMusicOn(true);
        void resumeAudio();
      }
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const toggleMusic = useCallback(() => {
    if (!music) {
      setMusic(true);
      if (musicSource === "builtin" && !globalMusic.active) {
        setMusicOn(true);
        void resumeAudio();
      }
      return;
    }
    // Nhạc đang "bật" nhưng trình duyệt treo tiếng: chạm loa là mở tiếng, không phải tắt.
    if (musicSource === "builtin" && !globalMusic.active && !isAudioRunning()) {
      setMusicOn(true);
      void resumeAudio().then((running) => {
        setToasts([running
          ? "Đã bật nhạc lo-fi đêm Sài Gòn. Chạm loa lần nữa để tắt."
          : "Trình duyệt vẫn chặn tiếng. Hãy chạm lại nút loa hoặc nút Phát trong bảng Nhạc."]);
      });
      return;
    }
    setMusic(false);
    setMusicOn(false);
  }, [globalMusic.active, music, musicSource]);

  const saveQuery = useQuery({
    queryKey: ["save", token],
    queryFn: () => api.getSave({ token: token ?? "" }),
    enabled: !!token && !loaded && sessionChecked,
  });

  useEffect(() => {
    if (!token) { setLoaded(true); return; }
    if (saveQuery.data) {
      if (!saveQuery.data.ok) {
        clearStoredAuth(false);
        setToken(null);
      } else {
        setUsername(saveQuery.data.username);
        setRole(saveQuery.data.role);
        setServerVip(saveQuery.data.vip);
        setVipPlanState({ tier: saveQuery.data.vipTier, until: saveQuery.data.vipUntil, capacity: saveQuery.data.vipTrayCapacity });
        setAnnouncement(saveQuery.data.announcement);
        setMaintenance(saveQuery.data.maintenanceMode);
        saveVersionRef.current = saveQuery.data.saveVersion;
        if (saveQuery.data.stateJson) {
          try {
            const parsed = JSON.parse(saveQuery.data.stateJson) as { state?: GameState } | GameState;
            const state = ("state" in parsed && parsed.state ? parsed.state : parsed) as GameState;
            const normalized = normalizeGameState(state);
            serverBalancesRef.current = {
              owner: normalized.money,
              guest: normalized.customer?.wallet ?? 600,
            };
            setGame(normalized);
          } catch { setGame(null); }
        }
      }
      setLoaded(true);
    } else if (saveQuery.isError) {
      setLoaded(true);
    }
  }, [saveQuery.data, saveQuery.isError, token]);

  // ảnh VIP của tài khoản
  useEffect(() => {
    if (!token || !game) return;
    let cancelled = false;
    api.getVipPhotos({ token })
      .then((r) => { if (!cancelled && r.ok) setPhotoUrls(r.urls); })
      .catch(() => { /* chưa có ảnh VIP */ });
    return () => { cancelled = true; };
    // chỉ tải một lần khi vào game
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, !!game]);

  // heartbeat giữ phiên online (mỗi 60 giây, nhẹ cho server)
  useEffect(() => {
    if (!token) return;
    const beat = () => {
      void api.heartbeat({ token }).then((r) => {
        if (r.ok) {
          setAnnouncement(r.announcement);
          setMaintenance(r.maintenanceMode);
          if (r.role) setRole(r.role);
          setServerVip(r.vip);
          setVipPlanState({ tier: r.vipTier, until: r.vipUntil, capacity: r.vipTrayCapacity });
        }
      }).catch(() => undefined);
    };
    beat();
    const iv = window.setInterval(beat, 60_000);
    return () => window.clearInterval(iv);
  }, [token]);

  const persistRef = useRef<(state: GameState, attempt?: number) => Promise<boolean>>(
    async () => false);
  const persist = useCallback(async (state: GameState, attempt = 0): Promise<boolean> => {
    if (!token) return false;
    setSaveStatus("Đang lưu…");
    const envelope = JSON.stringify({ v: 2, savedAt: new Date().toISOString(), state });
    const captured = { owner: state.money, guest: state.customer?.wallet ?? 600 };
    try {
      const r = await api.saveGame({
        token, stateJson: envelope, baseVersion: saveVersionRef.current,
      });
      if (r.ok) {
        saveVersionRef.current = r.saveVersion;
        serverBalancesRef.current = captured;
        setSaveStatus(`Đã lưu lúc ${new Date().toLocaleTimeString("vi-VN")} (bản ${r.saveVersion})`);
        return true;
      }
      if (r.conflict) {
        if (attempt >= 2) {
          setSaveStatus("Xung đột bản lưu liên tiếp — hãy tải lại trang để đồng bộ");
          return false;
        }
        // Máy chủ đã đổi số dư (Admin nạp tiền/vé số/chợ): đồng bộ delta rồi
        // lưu lại tối đa 2 lần, không ghi đè khoản nạp và không mất thay đổi local.
        const sync = await api.syncWallet({ token });
        if (!sync.ok) {
          setSaveStatus("Xung đột bản lưu — hãy tải lại trang để đồng bộ");
          return false;
        }
        const known = serverBalancesRef.current;
        let draft = state;
        if (known) {
          draft = structuredClone(state) as GameState;
          draft.money += sync.ownerMoneyK - known.owner;
          if (draft.customer) draft.customer.wallet += sync.guestWalletK - known.guest;
          setGame(draft);
          gameRef.current = draft;
        }
        saveVersionRef.current = sync.saveVersion;
        serverBalancesRef.current = { owner: sync.ownerMoneyK, guest: sync.guestWalletK };
        setSaveStatus("Đã đồng bộ số dư từ máy chủ, đang lưu lại…");
        return persistRef.current(draft, attempt + 1);
      }
      setSaveStatus(`Lưu thất bại: ${r.error ?? "lỗi không rõ"}`);
      return false;
    } catch {
      setSaveStatus("Lưu thất bại — kiểm tra kết nối");
      return false;
    }
  }, [token]);
  persistRef.current = persist;

  // Đồng bộ ví/thông báo: Admin nạp tiền, vé số trúng hiện ngay trong game.
  useEffect(() => {
    if (!token || !game) return;
    let cancelled = false;
    const sync = () => {
      void api.syncWallet({ token }).then((r) => {
        if (cancelled || !r.ok) return;
        setLotteryWon(r.lotteryWonUnclaimed);
        const fresh = r.notifications.filter((n) => !seenPlayerNotifsRef.current.has(n.id));
        if (fresh.length) {
          fresh.forEach((n) => seenPlayerNotifsRef.current.add(n.id));
          setToasts((t) => [...fresh.map((n) => `${n.title}${n.body ? ` — ${n.body}` : ""}`), ...t].slice(0, 5));
          void api.ackPlayerNotifications({ token, ids: fresh.map((n) => n.id) }).catch(() => undefined);
        }
        const known = serverBalancesRef.current;
        if (known && r.saveVersion !== saveVersionRef.current) {
          const deltaOwner = r.ownerMoneyK - known.owner;
          const deltaGuest = r.guestWalletK - known.guest;
          saveVersionRef.current = r.saveVersion;
          serverBalancesRef.current = { owner: r.ownerMoneyK, guest: r.guestWalletK };
          const current = gameRef.current;
          if (current && (deltaOwner !== 0 || deltaGuest !== 0)) {
            const draft = structuredClone(current) as GameState;
            draft.money += deltaOwner;
            if (draft.customer) draft.customer.wallet += deltaGuest;
            setGame(draft);
            gameRef.current = draft;
            if (saveTimer.current) window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(() => persistRef.current(draft), 4000);
          }
        } else if (!known) {
          serverBalancesRef.current = { owner: r.ownerMoneyK, guest: r.guestWalletK };
          if (saveVersionRef.current === 0) saveVersionRef.current = r.saveVersion;
        }
      }).catch(() => undefined);
    };
    sync();
    const iv = window.setInterval(sync, 20_000);
    return () => { cancelled = true; window.clearInterval(iv); };
    // chỉ chạy theo token + đã có game
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, !!game]);

  const applyGame = useCallback((next: GameState, msgs: string[] = []) => {
    setGame(next);
    if (msgs.length) {
      setToasts((t) => [...msgs, ...t].slice(0, 5));
      window.setTimeout(() => setToasts((t) => t.slice(0, Math.max(0, t.length - msgs.length))), 7000);
    }
    // autosave gom theo đợt: chờ 4 giây yên tĩnh mới ghi, không ghi mỗi cú bấm
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => persist(next), 4000);
  }, [persist]);

  // lưu ngay khi rời trang / ẩn tab
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden" && gameRef.current) persist(gameRef.current);
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, [persist]);

  const mutate = useCallback((fn: (g: GameState, msgs: string[]) => void) => {
    const current = gameRef.current;
    if (!current) return;
    const draft = structuredClone(current) as GameState;
    const msgs: string[] = [];
    fn(draft, msgs);
    checkQuests(draft, msgs);
    applyGame(draft, msgs);
  }, [applyGame]);

  const cleanMenuPlan = (plan: Record<string, number>) =>
    Object.fromEntries(Object.entries(plan)
      .map(([id, portions]) => [id, Math.max(0, Math.min(500, Math.round(portions || 0)))] as const)
      .filter(([, portions]) => portions > 0));
  const withMarketPlan = (draft: GameState, plan: Record<string, number>) => {
    if (!draft.market) draft.market = defaultOwnerMarketState(draft.day);
    if (draft.market.planDay !== draft.day
      && Object.keys(draft.market.menuPlan).length) {
      draft.market.lastMenuPlan = { ...draft.market.menuPlan };
    }
    draft.market.planDay = draft.day;
    draft.market.menuPlan = cleanMenuPlan(plan);
  };
  const saveMarketPlan = useCallback((plan: Record<string, number>, message?: string) => {
    mutate((g, msgs) => {
      withMarketPlan(g, plan);
      if (message) msgs.push(message);
    });
    // withMarketPlan chỉ dùng dữ liệu đầu vào, không phụ thuộc render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mutate]);
  const purchaseMarket = useCallback(async (
    plan: Record<string, number>,
    lines: MarketCartLine[],
    transport: MarketTransport,
  ) => {
    const current = gameRef.current;
    if (!token || !current) {
      return { ok: false, error: "Phiên đăng nhập đã hết hạn.", receipt: [] as string[], totalK: 0 };
    }
    // Lưu menu + mọi thay đổi local trước, để máy chủ thanh toán trên bản mới nhất.
    const draft = structuredClone(current) as GameState;
    withMarketPlan(draft, plan);
    setGame(draft);
    gameRef.current = draft;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    const saved = await persist(draft);
    if (!saved) {
      return {
        ok: false,
        error: "Chưa lưu được menu lên máy chủ nên chưa thanh toán. Kiểm tra kết nối rồi bấm lại, giỏ vẫn được giữ.",
        receipt: [] as string[], totalK: 0,
      };
    }
    try {
      const r = await api.buyMarketIngredients({
        token, baseVersion: saveVersionRef.current, transport, lines,
      });
      if (!r.ok || !r.stateJson) {
        if (r.saveVersion > 0) saveVersionRef.current = r.saveVersion;
        return { ok: false, error: r.error ?? "Thanh toán chợ thất bại.", receipt: r.receipt, totalK: 0 };
      }
      const parsed = JSON.parse(r.stateJson) as { state?: unknown };
      const next = normalizeGameState(
        (parsed.state ?? parsed) as GameState,
      );
      setGame(next);
      gameRef.current = next;
      saveVersionRef.current = r.saveVersion;
      serverBalancesRef.current = {
        owner: next.money, guest: next.customer?.wallet ?? 600,
      };
      setSaveStatus(`Đã lưu lúc ${new Date().toLocaleTimeString("vi-VN")} (bản ${r.saveVersion})`);
      sfx("coin");
      return { ok: true, error: null, receipt: r.receipt, totalK: r.totalK };
    } catch {
      return {
        ok: false,
        error: "Không gọi được máy chủ thanh toán chợ. Giỏ vẫn được giữ, hãy thử lại.",
        receipt: [] as string[], totalK: 0,
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persist, token]);
  const purchaseOwnerOps = useCallback(async (req: OwnerOpsPurchaseReq) => {
    const current = gameRef.current;
    if (!token || !current) return { ok: false, error: "Phiên đăng nhập đã hết hạn.", receipt: [] as string[] };
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    const saved = await persist(current);
    if (!saved) {
      return { ok: false, error: "Chưa lưu được trạng thái lên máy chủ nên chưa thanh toán. Kiểm tra kết nối rồi thử lại.", receipt: [] as string[] };
    }
    try {
      const r = await api.ownerOpsPurchase({
        token, baseVersion: saveVersionRef.current, kind: req.kind,
        sceneStyleId: req.sceneStyleId, trackId: req.trackId,
        materialId: req.materialId, permitId: req.permitId,
      });
      if (!r.ok || !r.stateJson) {
        if (r.saveVersion > 0) saveVersionRef.current = r.saveVersion;
        return { ok: false, error: r.error ?? "Thanh toán thất bại.", receipt: r.receipt };
      }
      const parsed = JSON.parse(r.stateJson) as { state?: unknown };
      const next = normalizeGameState((parsed.state ?? parsed) as GameState);
      setGame(next);
      gameRef.current = next;
      saveVersionRef.current = r.saveVersion;
      serverBalancesRef.current = { owner: next.money, guest: next.customer?.wallet ?? 600 };
      setSaveStatus(`Đã lưu lúc ${new Date().toLocaleTimeString("vi-VN")} (bản ${r.saveVersion})`);
      sfx("coin");
      return { ok: true, error: null, receipt: r.receipt };
    } catch {
      return { ok: false, error: "Không gọi được máy chủ thanh toán. Hãy thử lại.", receipt: [] as string[] };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persist, token]);
  const startErrand = useCallback((kind: string, label: string) => {
    const spots: Record<string, { npc: string; place: string; x: number; z: number }> = {
      landlord: { npc: "Ông Tư chủ nhà", place: "nhà chủ nhà cuối phố", x: 28, z: -18 },
      authority: { npc: "Chị Lan tổ dân phố", place: "văn phòng tổ dân phố", x: -30, z: -14 },
      neighbor: { npc: "Bà Sáu hàng xóm", place: "nhà hàng xóm đối diện", x: 24, z: 16 },
      material: { npc: "Anh Dũng vật liệu", place: "cửa hàng vật liệu / xưởng thi công", x: -26, z: 18 },
      supplier: { npc: "Cô Bảy nhà cung cấp", place: "kho nguyên liệu chợ đầu mối", x: 34, z: 10 },
    };
    const spot = spots[kind] ?? spots.authority!;
    setErrand({ kind, label, ...spot, stage: "travel" });
    setOwnerPanel(null);
    setPreviewStyleId(null);
    setMeetNpc(false);
    setOwnerRoamSky("day");
    ownerRoamRef.current.waypoint = { x: spot.x, z: spot.z, label: `${spot.npc} · ${spot.place}` };
    setOwnerDayRoam(true);
    setToasts([`🧭 Mục tiêu: rời quán đi theo ★ tới ${spot.place} gặp ${spot.npc}. Không xử lý việc này khi ngồi ở quán.`]);
    sfx("click");
  }, []);
  useEffect(() => {
    if (!errand || errand.stage !== "travel") return;
    const iv = window.setInterval(() => {
      setErrandTick((t) => t + 1);
      const st = ownerRoamRef.current;
      if (Math.hypot(st.x - errand.x, st.z - errand.z) <= 3.2) {
        setErrand((cur) => (cur ? { ...cur, stage: "dialogue" } : cur));
        sfx("bell");
      }
    }, 250);
    return () => window.clearInterval(iv);
  }, [errand]);
  const openShiftWithPlan = useCallback((plan: Record<string, number>) => {
    saveMarketPlan(plan, "Đã chốt menu hôm nay — mở quán buổi tối!");
    setOwnerPanel(null);
    setOwnerDayRoam(false);
    sfx("bell");
    if (music && musicSource === "builtin") startMusic();
    window.setTimeout(() => setShiftActive(true), 60);
  }, [music, musicSource, saveMarketPlan]);
  const marketPoiFor = useCallback(() => {
    const current = gameRef.current;
    if (!current) return null;
    const currentScene = sceneById(current.sceneId);
    const settings = getCitySettings();
    const region = settings.regionStyle === "auto"
      ? currentScene.regionId : settings.regionStyle;
    return cityPois(settings.seed, region, currentScene.backdrop)
      .find((poi) => poi.kind === "market") ?? null;
  }, []);
  const walkToMarket = useCallback(() => {
    const poi = marketPoiFor();
    if (poi) {
      ownerRoamRef.current.waypoint = { x: poi.x, z: poi.z, label: poi.name };
    }
    setOwnerPanel(null);
    setTab("map");
    setOwnerRoamSky("day");
    setNearMarket(false);
    setOwnerDayRoam(true);
    setToasts([poi
      ? `Đi theo ★ tới ${poi.name} để vào chợ, hoặc mở nhanh nút Đi chợ ở dock.`
      : "Đi dạo quanh quán rồi mở nhanh nút Đi chợ ở dock."]);
  }, [marketPoiFor]);
  const opsEventCheckedDay = useRef(0);
  useEffect(() => {
    if (!game || (game.mode ?? "owner") !== "owner" || !game.ownerOps) return;
    if (game.ownerOps.pendingEvent || opsEventCheckedDay.current === game.day) return;
    opsEventCheckedDay.current = game.day;
    const event = dueComplianceEvent(game, tableCount(game));
    if (event) {
      mutate((g, msgs) => {
        if (!g.ownerOps || g.ownerOps.pendingEvent) return;
        g.ownerOps.pendingEvent = event;
        g.ownerOps.compliance.lastEventDay = g.day;
        msgs.push(event.kind === "landlord"
          ? "🏠 Chủ nhà đã tới quán thu tiền nhà — mở Vận hành → Chủ nhà · tuân thủ."
          : `📋 Có đoàn kiểm tra/hàng xóm tới quán (${event.title}) — mở Vận hành → Chủ nhà · tuân thủ.`);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.day, game?.mode]);
  useEffect(() => {
    if (!ownerDayRoam) return;
    const check = () => {
      const poi = marketPoiFor();
      if (!poi) { setNearMarket(false); return; }
      const st = ownerRoamRef.current;
      setNearMarket(Math.hypot(st.x - poi.x, st.z - poi.z) <= 10);
    };
    check();
    const iv = window.setInterval(check, 300);
    return () => window.clearInterval(iv);
  }, [marketPoiFor, ownerDayRoam]);

  const onAuth = (newToken: string, name: string, remember = true) => {
    storeAuthToken(newToken, name, remember);
    setToken(newToken);
    setUsername(name);
    setLoaded(false);
    setGame(null);
    saveVersionRef.current = 0;
    serverBalancesRef.current = null;
    seenPlayerNotifsRef.current = new Set();
    setLotteryWon(0);
    startMusic();
    void queryClient.invalidateQueries({ queryKey: ["save"] });
  };

  const logout = async () => {
    if (gameRef.current) persist(gameRef.current);
    if (token) { try { await api.logout({ token }); } catch { /* vẫn đăng xuất local */ } }
    // Đăng xuất = hủy phiên trên máy chủ + quên tài khoản trên thiết bị này.
    clearStoredAuth(true);
    setToken(null); setUsername(null); setGame(null); setShiftActive(false);
    setRole(null); setServerVip(false); setShowAdmin(false);
    setPhotoUrls([null, null, null]);
  };

  const globalMusicBar = (placement: "game" | "admin" = "game") => token ? (
    <GlobalMusicBar
      token={token}
      masterEnabled={music}
      onEnableMaster={() => setMusic(true)}
      onStateChange={handleGlobalMusicState}
      placement={placement}
    />
  ) : null;

  const openAdminUser = (focusUsername: string) => {
    setAdminFocusUser({ username: focusUsername, nonce: Date.now() });
    setShowAdmin(true);
  };
  const adminBell = (floating = false) => (token && role === "admin" ? (
    <AdminNotificationBell token={token} onOpenUser={openAdminUser} floating={floating} />
  ) : null);

  if (!loaded) {
    return <div className="flex min-h-screen items-center justify-center text-[var(--dim)]">Đang mở quán…</div>;
  }
  if (!token) return <AuthScreen onAuth={onAuth} />;
  if (showAdmin && role === "admin") {
    return (
      <div className="min-h-screen bg-[var(--bg)] pb-44 text-[var(--text)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <AdminPanel token={token} username={username} onClose={() => setShowAdmin(false)}
          focusUser={adminFocusUser} />
        {adminBell(true)}
        {globalMusicBar("admin")}
      </div>
    );
  }
  if (!game) {
    return (
      <>
      <CharacterCreation
        onCreate={(character) => {
          const state = initialState(character);
          applyGame(state, [`Chào ${character.name}! Câu chuyện bắt đầu trong cơn mưa Sài Gòn…`]);
          startMusic();
        }}
        onLogout={() => void logout()}
        onOpenAdmin={role === "admin" ? () => setShowAdmin(true) : undefined}
      />
      {adminBell(true)}
      {globalMusicBar()}
      </>
    );
  }
  if (!game.storySeen) {
    return (
      <>
      <StoryScreen
        name={game.character.name}
        character={game.character}
        onDone={() => mutate((g) => { g.storySeen = true; })}
        onOpenAdmin={role === "admin" ? () => setShowAdmin(true) : undefined}
      />
      {adminBell(true)}
      {globalMusicBar()}
      </>
    );
  }

  const level = levelFromXp(game.xp);
  const tier = tierForLevel(level);
  const scene = sceneById(game.sceneId);

  const ownerMusicDock = (
    <OwnerMusicDock
      token={token}
      masterEnabled={music}
      panelOpen={musicPanelOpen}
      setPanelOpen={setMusicPanelOpen}
      contextLabel={(game.mode ?? "owner") === "owner" ? "Nhạc quán" : (game.mode ?? "owner") === "social" ? "Nhạc của bạn · bàn 8 ghế" : "Nhạc của bạn"}
      onSourceChange={handleMusicSourceChange}
      globalOverride={globalMusic.active}
      onEnableMaster={() => setMusic(true)}
      onDisableMaster={() => { setMusic(false); setMusicOn(false); }}
    />
  );

  if (shiftActive) {
    return (
      <>
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <NightShift
          game={game}
          scene={scene}
          photoUrls={photoUrls}
          vipTier={vipPlanState.tier}
          vipCapacity={vipPlanState.capacity}
          onFinish={(r) => {
            setShiftActive(false);
            mutate((g, msgs) => {
              g.money += r.revenue + r.tips;
              g.reputation = Math.max(0, Math.min(100, g.reputation + r.repDelta));
              g.civil += r.civil;
              // Cuối ngày: lô hết hạn thành lãng phí, lô còn hạn mang sang mai.
              if (!g.market) g.market = defaultOwnerMarketState(g.day);
              const carriedLots = r.inventoryLeft.filter((lot) => lot.expiresDay > g.day);
              const wastedLots = r.inventoryLeft.filter((lot) => lot.expiresDay <= g.day);
              const wasteQty = wastedLots.reduce((sum, lot) => sum + lot.qty, 0);
              const wasteCostK = wastedLots.reduce(
                (sum, lot) => sum + lot.qty * lot.unitCostK, 0);
              const carriedQty = carriedLots.reduce((sum, lot) => sum + lot.qty, 0);
              const todayPlan = g.market.planDay === g.day ? { ...g.market.menuPlan } : {};
              for (const id of r.removedDishIds) delete todayPlan[id];
              if (g.ownerOps) {
                g.ownerOps.discounts = { ...g.ownerOps.discounts, ...r.discounts };
              }
              g.market.inventory = carriedLots;
              g.ingredients = carriedQty + r.reserveLeft;
              g.market.lastMenuPlan = todayPlan;
              g.market.menuPlan = {};
              g.market.planDay = g.day + 1;
              g.market.boughtToday = {};
              g.market.boughtDay = g.day + 1;
              g.market.spendTodayK = 0;
              g.market.bargainDay = g.day + 1;
              g.market.bargainAttempts = {};
              g.market.bargainDiscount = {};
              g.market.prepDay = g.day + 1;
              g.market.prepDone = [];
              const profitK = r.revenue + r.tips - r.marketSpendK;
              const suggestion = r.soldOutDishIds.length
                ? `Món ${r.soldOutDishIds.map((id) => DISHES.find((d) => d.id === id)?.name ?? id).join(", ")} hết nguyên liệu: mai tăng phần món này hoặc mua thêm nguyên liệu thay thế.`
                : wasteQty >= 18
                  ? "Lãng phí hàng tươi khá cao: mai chọn preset Tiết kiệm/Cân bằng và mua ít hàng hạn ngắn hơn."
                  : r.lost >= 4
                    ? "Nhiều khách bỏ về: mai tăng phần món ra nhanh, sơ chế kỹ hơn và cân nhắc preset Đông khách."
                    : profitK > 0
                      ? "Ngày có lãi và kho ổn: giữ preset này, cuối tuần có thể tăng đồ uống/món nhóm."
                      : "Chưa có lãi sau chi chợ: mai giảm phần món vốn cao, mặc cả và tận dụng kho mang sang.";
              g.market.lastReport = {
                day: g.day,
                revenueK: r.revenue,
                tipsK: r.tips,
                marketSpendK: r.marketSpendK,
                wasteQty,
                wasteCostK,
                carriedQty,
                served: r.served,
                lost: r.lost,
                soldOutDishIds: r.soldOutDishIds,
                suggestion,
              };
              if (wasteQty > 0) {
                msgs.push(`Cuối ngày bỏ ${wasteQty} đơn vị hết hạn (hao ${fmtMoney(wasteCostK)}), mang sang mai ${carriedQty} đơn vị còn hạn.`);
              } else {
                msgs.push(`Kho sạch lãng phí, mang sang mai ${carriedQty} đơn vị còn hạn.`);
              }
              // Sổ lãi lỗ thật của ngày: số từ ca tối + mô hình chi phí cố định.
              const branchIncomeK = tierForLevel(levelFromXp(g.xp)).branchIncome;
              if (g.ownerOps) {
                const inputs = financeBaseInputs(g, levelFromXp(g.xp), tableCount(g));
                const model = computeFinanceModel({
                  avgPriceK: inputs.avgPriceK, avgIngredientCostK: inputs.avgIngredientCostK,
                  customersPerDay: inputs.expectedCustomers, dishesPerCustomer: 1.6,
                  fixed: inputs.fixed, feesTaxPct: 4, consumablesPct: 3,
                });
                const revenueK = r.revenue + r.tips + branchIncomeK;
                const feesK = Math.round(revenueK * 0.04);
                const capexToday = g.ownerOps.capexLog.filter((c) => c.day === g.day);
                const finesK = capexToday.filter((c) => c.label.startsWith("Phạt tuân thủ"))
                  .reduce((sum, c) => sum + c.amountK, 0);
                const rentPaidK = capexToday.filter((c) => c.label.startsWith("Trả tiền nhà") || c.label.startsWith("Trả góp"))
                  .reduce((sum, c) => sum + c.amountK, 0);
                const capexK = capexToday
                  .filter((c) => !c.label.startsWith("Phạt tuân thủ")
                    && !c.label.startsWith("Trả tiền nhà") && !c.label.startsWith("Trả góp"))
                  .reduce((sum, c) => sum + c.amountK, 0);
                const netK = revenueK - r.cogsK - r.emergencyK - wasteCostK
                  - inputs.fixed.laborK - inputs.fixed.rentK - inputs.fixed.utilitiesK
                  - inputs.fixed.maintenanceK - inputs.fixed.depreciationK - inputs.fixed.marketingK
                  - feesK - finesK;
                const cashFlowK = revenueK - r.emergencyK - inputs.fixed.laborK
                  - inputs.fixed.utilitiesK - inputs.fixed.maintenanceK - inputs.fixed.marketingK
                  - feesK - finesK - capexK - rentPaidK;
                const entry: DailyFinance = {
                  day: g.day,
                  sceneStyleId: g.ownerOps.sceneStyleId,
                  revenueDishK: r.revenueDishK, revenueDrinkK: r.revenueDrinkK,
                  tipsK: r.tips, vipKaraokeK: 0, branchK: branchIncomeK,
                  cogsK: r.cogsK, emergencyK: r.emergencyK, wasteK: wasteCostK,
                  laborK: inputs.fixed.laborK, rentAccruedK: inputs.fixed.rentK, rentPaidK,
                  utilitiesK: inputs.fixed.utilitiesK, maintenanceK: inputs.fixed.maintenanceK,
                  depreciationK: inputs.fixed.depreciationK, marketingK: inputs.fixed.marketingK,
                  feesTaxK: feesK, finesK, capexK,
                  netK, cashFlowK,
                  served: r.served, lost: r.lost,
                };
                g.ownerOps.ledger = [...g.ownerOps.ledger.filter((e) => e.day !== g.day), entry].slice(-90);
                // Trừ chi vận hành tiền mặt (thuê trích trước, trả theo kỳ chủ nhà;
                // COGS đã trả khi đi chợ; khấu hao phi tiền mặt).
                g.money -= r.emergencyK + inputs.fixed.laborK + inputs.fixed.utilitiesK
                  + inputs.fixed.maintenanceK + inputs.fixed.marketingK + feesK;
                msgs.push(netK >= 0
                  ? `📒 Lãi ròng ngày ${g.day}: +${fmtMoney(netK)} (doanh thu ${fmtMoney(revenueK)}, hoà vốn cần ${fmtMoney(model.breakevenRevenueK)}).`
                  : `📒 Lỗ ròng ngày ${g.day}: ${fmtMoney(netK)} — chưa đạt hoà vốn ${fmtMoney(model.breakevenRevenueK)}. Mở Vận hành → Lãi lỗ để xem nguyên nhân.`);
                if (g.money < 0) {
                  msgs.push(`⚠ Tiền quán âm ${fmtMoney(g.money)}: dòng tiền căng, cân nhắc giảm chi phí hoặc xin chủ nhà trả góp.`);
                }
              }
              g.stats.served += r.served;
              g.stats.lost += r.lost;
              g.stats.earned += r.revenue + r.tips;
              g.stats.shifts += 1;
              addXp(g, r.xp, msgs);
              if (branchIncomeK > 0) {
                g.money += branchIncomeK;
                msgs.push(`Thu nhập chi nhánh qua đêm: +${fmtMoney(branchIncomeK)}.`);
              }
              g.log.unshift(`Ngày ${g.day} tại ${scene.place}: ca tối ${r.stars} sao, thu ${fmtMoney(r.revenue + r.tips)}, phục vụ ${r.served} món.`);
              g.day += 1;
              g.energy = 100;
              g.dayFlags = [];
              msgs.push(`Ngày ${g.day} bắt đầu tại ${scene.place}. Lv${levelFromXp(g.xp)} — ${tierForLevel(levelFromXp(g.xp)).name}.`);
              if (g.ownerOps) {
                const rent = g.ownerOps.rent;
                const overdue = g.day - rent.nextDueDay;
                if (overdue >= 4 && !rent.promiseDay && rent.installments.length === 0) {
                  rent.missedCount += 1;
                  rent.relationship = Math.max(0, rent.relationship - 5);
                  if (overdue >= 7) {
                    g.ownerOps.compliance.closedUntilDay = Math.max(
                      g.ownerOps.compliance.closedUntilDay, g.day + 1);
                    msgs.push("⛔ Tiền nhà quá hạn quá lâu: chủ nhà yêu cầu tạm đóng cửa tới khi thanh toán hoặc thỏa thuận lại.");
                  } else {
                    msgs.push(`⚠ Tiền nhà đã quá hạn ${overdue} ngày — quan hệ chủ nhà giảm, nguy cơ bị yêu cầu trả mặt bằng.`);
                  }
                }
                if (!g.ownerOps.pendingEvent) {
                  const event = dueComplianceEvent(g, tableCount(g));
                  if (event) {
                    g.ownerOps.pendingEvent = event;
                    g.ownerOps.compliance.lastEventDay = g.day;
                    msgs.push(event.kind === "landlord"
                      ? "🏠 Chủ nhà đã tới quán thu tiền nhà — mở Vận hành → Chủ nhà · tuân thủ để gặp và xử lý."
                      : `📋 Có đoàn kiểm tra/hàng xóm tới quán (${event.title}) — mở Vận hành → Chủ nhà · tuân thủ để xử lý.`);
                  }
                }
                const dueIn = rent.nextDueDay - g.day;
                if (dueIn >= 0 && dueIn <= 2) {
                  msgs.push(`🏠 Tiền nhà đến hạn ${dueIn === 0 ? "hôm nay" : `sau ${dueIn} ngày`} (ngày ${rent.nextDueDay}).`);
                }
              }
            });
          }}
        />
      </div>
      {ownerMusicDock}
      {globalMusicBar()}
      </>
    );
  }

  const xpNow = game.xp - (XP_LEVELS[level - 1] ?? 0);
  const xpNeed = level >= MAX_LEVEL ? 1 : (XP_LEVELS[level] ?? 1) - (XP_LEVELS[level - 1] ?? 0);
  const bonus = bonusOf(game);
  const nextQuest = QUESTS.find((q) => !game.questsDone.includes(q.id));
  const mode = game.mode ?? "owner";

  const doLocation = (id: string) => {
    const loc = LOCATIONS.find((l) => l.id === id);
    if (!loc) return;
    if (loc.reqLevel && level < loc.reqLevel) {
      setToasts([`${loc.name} mở ở Level ${loc.reqLevel}.`]); sfx("error"); return;
    }
    if (id === "market") {
      sfx("click");
      setTab("map");
      setOwnerPanel("market");
      return;
    }
    if (game.energy < loc.energy) { setToasts(["Hết năng lượng rồi! Mở quán buổi tối hoặc chuẩn bị quán để hồi sức."]); sfx("error"); return; }
    if (id !== "market" && game.dayFlags.includes(id)) {
      setToasts([`Hôm nay đã ghé ${loc.name} rồi, mai quay lại nhé.`]); return;
    }
    sfx("click");
    if (id === "batam") {
      const canTeach = level >= 5 && !game.flags.baTamTaught;
      setDialogue({
        title: "Nhà bà Tám", idx: 0,
        lines: canTeach ? [
          { speaker: "Bà Tám", text: "“Nước chấm của ông nội con không nằm ở công thức, mà ở cái tâm. Nếm thử coi…”" },
          { speaker: game.character.name, text: "“Chua, cay, mặn, ngọt… giống hệt vị quán hồi con còn nhỏ!”" },
          { speaker: "Bà Tám", text: "“Trang công thức thất lạc là thật đó con. Nhưng trước hết, hãy làm cho quán sống lại đã.” (+150 XP)" },
        ] : [
          { speaker: "Bà Tám", text: level < 5 ? "“Con mới phụ quán, cứ học phục vụ khách cho thạo đã. Lên Level 5 rồi bà chỉ nước chấm nguyên bản.”" : "“Quán đông hơn rồi đó. Giữ cái tâm như vậy nghe con.”" },
          { speaker: game.character.name, text: "“Dạ, con cảm ơn bà. Con sẽ ghé thường xuyên.” (+3 uy tín)" },
        ],
      });
      mutate((g, msgs) => {
        g.energy -= loc.energy; g.dayFlags.push(id);
        if (canTeach) { g.flags.baTamTaught = true; addXp(g, 150, msgs); }
        else g.reputation = Math.min(100, g.reputation + 3);
      });
      return;
    }
    if (id === "linh") {
      const first = !game.flags.metLinh;
      const lights = level >= 7 && !game.owned.includes("string-lights");
      setDialogue({
        title: "Gặp Linh", idx: 0,
        lines: first ? [
          { speaker: "Linh", text: "“Sổ nợ đây: tiền mặt bằng, tiền điện, tiền hàng… Nhưng doanh thu đang nhích lên. Cậu không đến nỗi tệ đâu.”" },
          { speaker: "Linh", text: "“Cầm sổ ghi order này, ghi cho rõ ràng đừng giao sai món nữa. Tớ tin quán này cứu được.” (Nhận Sổ ghi order)" },
        ] : lights ? [
          { speaker: "Linh", text: "“Quán lên hạng rồi, trang trí chút đi. Tớ mua dây đèn vàng nè, treo lên là khách chụp hình liền!” (Nhận Dây đèn vàng)" },
        ] : [
          { speaker: "Linh", text: `“Số liệu ở ${scene.place} ổn. Cứ giữ uy tín và điểm văn minh, khách quen sẽ tự quay lại.” (+2 uy tín)` },
        ],
      });
      mutate((g, msgs) => {
        g.energy -= loc.energy; g.dayFlags.push(id);
        g.flags.metLinh = true;
        if (lights) grantItem(g, "string-lights", msgs);
        else if (!first) g.reputation = Math.min(100, g.reputation + 2);
      });
      return;
    }
    if (id === "tuan") {
      const first = !game.flags.metTuan;
      const deliveryPay = Math.round(150 * tier.priceMul);
      setDialogue({
        title: "Gặp Tuấn", idx: 0,
        lines: first ? [
          { speaker: "Tuấn", text: "“Ê, nghe nói mày về phụ quán chú Ba hả? Cầm đèn pin này, quán hay mất điện lắm. Cần giao hàng cứ hú tao.” (Nhận Đèn pin)" },
        ] : [
          { speaker: "Tuấn", text: `“Có đơn giao gần ${scene.place}, phụ tao một chuyến không? Chia tiền xăng nè.” (+${fmtMoney(deliveryPay)})` },
        ],
      });
      mutate((g) => {
        g.energy -= loc.energy; g.dayFlags.push(id);
        g.flags.metTuan = true;
        if (!first) g.money += deliveryPay;
      });
      if (!first) sfx("coin");
      return;
    }
    if (id === "khang") {
      const first = !game.flags.metKhang;
      setDialogue({
        title: "Văn phòng Khang", idx: 0,
        lines: first ? [
          { speaker: "Khang", text: "“Lâu rồi không gặp. Nghe nói cậu về phụ quán chú Ba. Mặt bằng đó đẹp, chuỗi của tớ trả giá cao. Bán đi, cậu đỡ khổ.”" },
          { speaker: game.character.name, text: "“Quán đó là cả đời của chú Ba, Khang à. Tớ không bán. Từ quán cóc này, tớ sẽ đi lên thành chuỗi của riêng mình.” (+10 uy tín, +200 XP)" },
          { speaker: "Khang", text: "“…Được. Tớ sẽ chờ. Nhưng thị trường không chờ ai đâu.”" },
        ] : [
          { speaker: "Khang", text: `“Quán cậu ở ${scene.place} đông hơn rồi đấy. Đừng chủ quan.” (+2 uy tín)` },
        ],
      });
      mutate((g, msgs) => {
        g.energy -= loc.energy; g.dayFlags.push(id);
        g.flags.metKhang = true;
        g.reputation = Math.min(100, g.reputation + (first ? 10 : 2));
        if (first) addXp(g, 200, msgs);
      });
      return;
    }
    if (id === "region-trip") {
      mutate((g, msgs) => {
        g.energy -= loc.energy; g.dayFlags.push(id);
        g.ingredients += 12;
        addXp(g, Math.round(220 * xpMultiplier(level)), msgs);
        msgs.push(`Đi vùng mới học món ${scene.specialtyName}: +12 nguyên liệu đặc sản, kinh nghiệm vùng miền tăng mạnh.`);
        if (level >= 38) grantItem(g, "regional-recipe", msgs);
      });
      return;
    }
    if (id === "branch") {
      const income = Math.round(tier.branchIncome * 1.6);
      mutate((g, msgs) => {
        g.energy -= loc.energy; g.dayFlags.push(id);
        g.money += income;
        g.reputation = Math.min(100, g.reputation + 2);
        msgs.push(`Kiểm tra chi nhánh: thu ${fmtMoney(income)}, vận hành ổn định, nhân viên được khen thưởng.`);
        if (level >= 64) grantItem(g, "branch-sign", msgs);
      });
      sfx("coin");
      return;
    }
    if (id === "central") {
      mutate((g, msgs) => {
        g.energy -= loc.energy; g.dayFlags.push(id);
        addXp(g, Math.round(420 * xpMultiplier(level)), msgs);
        msgs.push("Bếp trung tâm chuẩn hóa công thức cho toàn chuỗi. Chất lượng đồng đều, hồn quán vẫn giữ.");
        if (level >= 96) grantItem(g, "franchise-kit", msgs);
      });
      return;
    }
    // tavern prep
    mutate((g, msgs) => {
      if (g.dayFlags.includes("tavern")) { msgs.push("Hôm nay đã chuẩn bị quán rồi."); return; }
      g.dayFlags.push("tavern");
      g.energy = Math.min(100, g.energy + 30);
      addXp(g, Math.round(15 * xpMultiplier(level)), msgs);
      msgs.push("Quán sạch bong, bếp than đỏ lửa. +30 năng lượng.");
    });
  };

  return (
    <>
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]"
      style={{
        paddingBottom: hud.hiddenBottom ? 10 : hud.bottomHeight + 12,
        ["--gqn-scene-h" as string]: hud.sceneHeight,
      }}>
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <header className="sticky top-0 z-30 border-b border-amber-100/15 bg-[#1a140f]/95 pt-safe backdrop-blur"
        style={hud.topStyle} aria-hidden={hud.hiddenTop || undefined}>
        <div className="mx-auto flex max-w-[1400px] flex-nowrap items-center gap-x-2 gap-y-0 overflow-x-auto px-2 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-center gap-2">
            <CharacterAvatar character={game.character} size={hud.settings.size === "large" ? 34 : hud.settings.size === "medium" ? 28 : 23} />
            <div className="leading-tight">
              <div className="whitespace-nowrap text-xs font-extrabold leading-none">
                {game.character.name} <span className="text-amber-400">Lv{level}</span>
                <span className="ml-1.5 rounded-full bg-amber-600/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">{tier.short}</span>
                {isVip(game, serverVip) && <span className="ml-1 rounded-full bg-yellow-400 px-2 py-0.5 text-[10px] font-black text-yellow-950">{vipPlanOf(vipPlanState.tier).name}</span>}
              </div>
              <div className="mt-0.5 h-1 w-24 overflow-hidden rounded-full bg-black/55" role="progressbar" aria-label="Kinh nghiệm" aria-valuenow={xpNow} aria-valuemax={xpNeed}>
                <div className="h-full bg-emerald-600" style={{ width: `${level >= MAX_LEVEL ? 100 : Math.min(100, (xpNow / xpNeed) * 100)}%` }} />
              </div>
              <div className="hidden whitespace-nowrap text-[9px] leading-tight text-[var(--dim)] xl:block">
                {level >= MAX_LEVEL ? "LV99 HUYỀN THOẠI" : `${xpNow.toLocaleString("vi-VN")}/${xpNeed.toLocaleString("vi-VN")} XP · ${scene.place}`}
              </div>
            </div>
          </div>
          {mode === "owner" ? (<>
            <HudStat icon={<Coins size={15} className="text-amber-400" />} label={`Tiền quán ${fmtMoney(game.money)}`} />
            <HudStat icon={<CalendarDays size={15} />} hideMobile label={`Ngày ${game.day}`} />
            <HudStat icon={<Zap size={15} className="text-yellow-300" />} label={`${game.energy}/100`} />
            <HudStat icon={<Star size={15} className="text-amber-300" />} label={`Uy tín ${game.reputation}`} />
            <HudStat icon={<Droplets size={15} className="text-sky-300" />} hideMobile label={`Văn minh ${game.civil}`} />
            <HudStat icon={<Leaf size={15} className="text-emerald-400" />} hideMobile label={`Nguyên liệu ${game.ingredients}`} />
          </>) : (<>
            <HudStat icon={<Wallet size={15} className="text-amber-400" />} label={`Ví khách ${fmtMoney(game.customer?.wallet ?? 0)}`} />
            <HudStat icon={<Heart size={15} className="text-pink-400" />} label={`${game.customer?.loyalty ?? 0} loyalty`} />
            <HudStat icon={<Crown size={15} className="text-yellow-300" />} hideMobile label={guestTitle(game.customer?.loyalty ?? 0)} />
            <HudStat icon={<Droplets size={15} className="text-sky-300" />} hideMobile label={`Văn minh ${game.civil}`} />
          </>)}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
            <span className="flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-amber-600 px-2 text-[11px] font-extrabold text-[#2a1a05]" aria-label={`Đang chơi vai ${mode === "owner" ? "chủ quán" : mode === "social" ? "khách bàn 8 ghế" : "khách nhậu"}`}>
              {mode === "owner" ? <Store size={14} /> : mode === "social" ? <Users size={14} /> : <Beer size={14} />}
              {mode === "owner" ? "Chủ quán" : mode === "social" ? "Bàn 8 ghế" : "Khách nhậu"}
            </span>
            <button type="button" onClick={() => setLobbyOpen(true)}
              aria-label="Ra sảnh đổi vai" title="Đổi vai tại sảnh (có xác nhận)"
              className="px-btn h-8 whitespace-nowrap bg-[#3a2c1e] px-2 text-[11px] font-extrabold text-amber-50">
              Sảnh đổi vai
            </button>
            <FullscreenButton />
            {hud.settingsButton}
            {role === "admin" && (
              <>
                {adminBell()}
                <button type="button" aria-label="Mở bảng điều khiển admin" title="Bảng điều khiển admin"
                  onClick={() => setShowAdmin(true)}
                  className="flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-purple-600 px-2 text-[11px] font-extrabold text-white shadow">
                  <Shield size={14} /> Admin
                </button>
              </>
            )}

          </div>
        </div>
      </header>

      {(announcement || maintenance) && (
        <div className="mx-auto max-w-6xl px-3 pt-2">
          {maintenance && (
            <p role="alert" className="rounded-xl bg-red-950/70 px-3 py-2 text-sm font-bold text-red-200 ring-1 ring-red-400/40">
              Quán đang bảo trì theo cài đặt admin. Tiến trình của bạn vẫn được lưu an toàn.
            </p>
          )}
          {announcement && (
            <p role="status" className="mt-1.5 rounded-xl bg-amber-600/20 px-3 py-2 text-sm font-bold text-amber-100 ring-1 ring-amber-300/35">
              Thông báo: {announcement}
            </p>
          )}
        </div>
      )}

      {toasts.length > 0 && (
        <div className="pointer-events-none fixed inset-x-3 top-2 z-50 mx-auto max-w-xl space-y-1" role="status">
          {toasts.map((t, i) => (
            <div key={`${t}-${i}`} className="anim-pop rounded-xl border border-amber-200/40 bg-amber-100 px-3 py-2 text-sm font-semibold text-[#2a1a05] shadow">{t}</div>
          ))}
        </div>
      )}

      {mode === "social" ? (
        <SocialTable
          token={token}
          game={game}
          mutate={mutate}
          addXp={addXp}
          onExit={() => setLobbyOpen(true)}
        />
      ) : mode === "customer" ? (
        <CustomerMode
          game={game}
          mutate={mutate}
          sceneName={scene.place}
          visual={sceneVisual(scene, photoUrls, !!game.customSceneActive, game)}
          specialtyDishId={scene.specialtyDishId}
          addXp={addXp}
          onExitToOwner={() => setLobbyOpen(true)}
          onOpenSocial={() => mutate((g, msgs) => { g.mode = "social"; msgs.push("Bàn 8 ghế: mở bàn lấy mã mời hoặc nhập mã bạn bè gửi."); })}
          panelRequest={guestPanelRequest}
          uniformTheme={game.ownerSettings?.uniformTheme ?? "classic"}
          token={token}
          lotteryBadge={lotteryWon}
          onServerBalance={(deltaGuestK, guestWalletK, saveVersion, message) => {
            const known = serverBalancesRef.current;
            if (known && guestWalletK !== null) {
              serverBalancesRef.current = { owner: known.owner, guest: guestWalletK };
            }
            if (saveVersion > 0) saveVersionRef.current = saveVersion;
            const current = gameRef.current;
            if (!current) return;
            const draft = structuredClone(current) as GameState;
            if (draft.customer) draft.customer.wallet += deltaGuestK;
            applyGame(draft, [message]);
          }}
        />
      ) : (
        <main className="mx-auto max-w-[1400px] px-1.5 pt-2 sm:px-3">
          <div className="relative min-h-[420px] overflow-hidden rounded-2xl border border-amber-100/20 shadow-2xl" style={{ height: "var(--gqn-scene-h, calc(100dvh - 110px))" }}>
            {ownerVipPreview ? (
              <Tavern3D
                tables={previewStyleId
                  ? Array.from({ length: 8 }, (_, i) => ({
                      id: i,
                      customer: i % 2 === 0 ? { seed: 7 + i * 5, stage: "order" as const } : null,
                    }))
                  : []}
                overlays={[]}
                character={game.character}
                tierIndex={tierIndexForLevel(level)}
                tierName={`${tier.short} · Phòng VIP`}
                visual={sceneVisual(scene, photoUrls, !!game.customSceneActive, game)}
                resetNonce={0}
                cameraPreset="free"
                uniformTheme={game.ownerSettings?.uniformTheme ?? "classic"}
                vipTier="VIP Sang"
                vipThemeId={ownerVipPreview}
                vipThemeName={VIP_THEMES.find((t) => t.id === ownerVipPreview)?.name ?? ""}
                vipServerStyle="nu"
                vipServerColor={VIP_THEMES.find((t) => t.id === ownerVipPreview)?.serverColor}
                onTableClick={() => {}}
              />
            ) : ownerDayRoam && previewStyleId && !previewMountReady ? (
              <div className="grid h-full place-items-center bg-[#14100c] p-6 text-center" role="status">
                <div>
                  <p className="text-4xl" aria-hidden="true">{sceneStyleById(previewStyleId).icon}</p>
                  <p className="mt-2 text-base font-black text-amber-50">
                    Đang dựng cảnh {sceneStyleById(previewStyleId).name}…
                  </p>
                  <p className="mt-1 text-xs font-semibold text-amber-100/70">
                    {sceneStyleById(previewStyleId).landmark}
                  </p>
                </div>
              </div>
            ) : ownerDayRoam ? (
              <Tavern3D
                tables={[]}
                overlays={[]}
                character={game.character}
                tierIndex={tierIndexForLevel(level)}
                tierName={`${tier.short} · Đi chợ ban ngày`}
                visual={{
                  ...sceneVisual(scene, photoUrls, !!game.customSceneActive, game, previewStyleId),
                  sky: ownerRoamSky === "day" ? sceneStyleById(previewStyleId ?? game.ownerOps?.sceneStyleId).sky
                    : ownerRoamSky === "dusk" ? "#c97a52" : scene.palette.sky,
                }}
                streetEvent={meetNpc && game.ownerOps?.pendingEvent
                  ? complianceEventVisual(game.ownerOps.pendingEvent) : null}
                resetNonce={0}
                cameraPreset="free"
                uniformTheme={game.ownerSettings?.uniformTheme ?? "classic"}
                roam
                roamState={ownerRoamRef.current}
                objectivePos={errand
                  ? [errand.x, errand.z] as [number, number]
                  : (() => {
                    const poi = marketPoiFor();
                    return poi ? [poi.x, poi.z] as [number, number] : null;
                  })()}
                onTableClick={() => {}}
              />
            ) : (
              <TavernScene character={game.character} day scene={scene} fill />
            )}
            {ownerDayRoam && (
              <RoamHud
                state={ownerRoamRef.current}
                targetLabel={nearMarket ? "Vào chợ mua nguyên liệu"
                  : ownerRoamRef.current.riding ? "Xuống xe"
                  : ownerRoamRef.current.targetId === "bike" ? "Lên xe máy đi chợ"
                  : ownerRoamRef.current.targetId === "taphoa"
                    ? "Tạp hoá Cô Sáu — đồ cá nhân của khách"
                  : ownerRoamRef.current.targetId === "chuba" ? "Chào chú Ba" : null}
                objectiveLabel="Đi theo ★ tới chợ trung tâm mua nguyên liệu cho menu hôm nay"
                objectivePos={(() => {
                  const poi = marketPoiFor();
                  return poi ? [poi.x, poi.z] as [number, number] : null;
                })()}
                onAction={() => {
                  const st = ownerRoamRef.current;
                  if (nearMarket) {
                    setOwnerDayRoam(false);
                    setOwnerPanel("market");
                    return;
                  }
                  if (st.riding) { st.riding = false; st.x = st.bikeX + 0.8; st.z = st.bikeZ + 0.4; return; }
                  if (st.targetId === "bike") { st.riding = true; return; }
                  if (st.targetId === "taphoa") {
                    setToasts(["Tạp hoá Cô Sáu bán đồ cá nhân cho khách. Chủ quán nhập nguyên liệu ở chợ trung tâm."]);
                    return;
                  }
                  if (st.targetId === "chuba") {
                    setToasts(["Chú Ba: “Đi chợ nhớ chọn rau tươi, cá còn quẫy nghe con. Thiếu gì cứ mặc cả khéo là cô Bảy bớt cho.”"]);
                  }
                }}
                onExit={() => { setOwnerDayRoam(false); setPreviewStyleId(null); setMeetNpc(false); }}
                exitLabel="Về quán"
                hideObjective={!!previewStyleId}
                skyMode={ownerRoamSky}
                onCycleSky={() => setOwnerRoamSky((m) => (m === "day" ? "dusk" : m === "dusk" ? "night" : "day"))}
                regionId={scene.regionId}
                backdrop={scene.backdrop}
              />
            )}
            {ownerDayRoam && nearMarket && (
              <button type="button"
                aria-label="Vào chợ mua nguyên liệu cho menu hôm nay"
                onClick={() => { setOwnerDayRoam(false); setOwnerPanel("market"); }}
                className="px-btn anim-pop absolute bottom-24 left-1/2 z-30 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 bg-emerald-600 px-5 py-3 text-sm text-white shadow-2xl">
                <ShoppingBasket size={19} /> Vào chợ mua nguyên liệu
              </button>
            )}
            {ownerDayRoam && (previewStyleId || meetNpc) && (
              <div className="absolute bottom-24 left-1/2 z-30 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5">
                <span className="rounded-full bg-black/75 px-3 py-2 text-xs font-extrabold text-amber-50">
                  {previewStyleId
                    ? `👀 Đang xem thử cảnh ${sceneStyleById(previewStyleId).name} — chưa đổi quán thật`
                    : `🤝 Đang gặp ${game.ownerOps?.pendingEvent?.speaker ?? "NPC"} tại quán`}
                </span>
                <button type="button"
                  onClick={() => {
                    const wasPreview = !!previewStyleId;
                    setPreviewStyleId(null); setMeetNpc(false); setOwnerDayRoam(false);
                    openOps(wasPreview ? "scene" : "compliance");
                  }}
                  className="px-btn bg-amber-600 px-3 py-2 text-xs text-[#2a1a05] shadow-xl">
                  {previewStyleId ? "Quay lại chọn cảnh" : "Quay lại xử lý sự kiện"}
                </button>
              </div>
            )}
            {ownerDayRoam && errand && errand.stage === "travel" && (
              <div className="absolute bottom-24 left-1/2 z-30 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5">
                <span className="rounded-full bg-black/75 px-3 py-2 text-xs font-extrabold text-amber-50">
                  🧭 {errand.label} · {errand.place} · còn khoảng{" "}
                  {Math.round(Math.hypot(ownerRoamRef.current.x - errand.x, ownerRoamRef.current.z - errand.z))} m
                </span>
                <button type="button" onClick={() => { setErrand(null); setToasts(["Đã huỷ mục tiêu đi gặp NPC. Việc vẫn chưa được xử lý."]); }}
                  className="px-btn bg-red-800 px-3 py-2 text-xs text-white shadow-xl">
                  Huỷ mục tiêu
                </button>
              </div>
            )}
            {errand?.stage === "dialogue" && (
              <div className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-md rounded-2xl border border-amber-100/30 bg-[#1d150d]/97 p-4 shadow-2xl"
                role="dialog" aria-modal="true" aria-label={`Trao đổi với ${errand.npc}`}>
                <b className="text-amber-300">🧑 {errand.npc} · {errand.place}</b>
                <p className="mt-1 text-sm leading-relaxed">
                  “Chủ quán tới tận nơi rồi à? Việc “{errand.label}” mình trao đổi trực tiếp cho rõ:
                  giấy tờ, chi phí và hẹn hò đều chốt tại đây, xong quay về quán xử lý tiếp trên sổ.”
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button type="button" className="px-btn bg-emerald-500 px-4 py-2.5 text-sm text-emerald-950"
                    onClick={() => {
                      setErrandReadyKeys((prev) => new Set(prev).add(`${errand.kind}-${game.day}`));
                      const kind = errand.kind;
                      setErrand(null);
                      setOwnerDayRoam(false);
                      openOps(kind === "material" ? "upgrade" : kind === "supplier" ? "expiry" : "compliance");
                      setToasts([`✅ Đã trao đổi trực tiếp với ${errand.npc}. Giờ xử lý tiếp trong Vận hành.`]);
                    }}>
                    Trao đổi xong — về quán xử lý
                  </button>
                  <button type="button" className="px-btn bg-black/50 px-3 py-2.5 text-sm text-amber-50 ring-1 ring-amber-100/25"
                    onClick={() => { setErrand(null); setOwnerDayRoam(false); setToasts(["Đã về quán, chưa chốt việc với NPC."]); }}>
                    Để sau
                  </button>
                </div>
              </div>
            )}
            {ownerVipPreview && (
              <div className="absolute bottom-16 left-1/2 z-30 flex w-max max-w-[calc(100%-92px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5"
                role="group" aria-label="Xem trước nội thất VIP của chủ quán">
                <span className="rounded-full bg-black/70 px-3 py-2 text-xs font-extrabold text-yellow-100">
                  👑 Nội thất VIP · {VIP_THEMES.find((t) => t.id === ownerVipPreview)?.name} · nhân viên {game.ownerSettings?.vipStaffName ?? "Ngọc Anh"}
                </span>
                {VIP_THEMES.map((theme) => (
                  <button key={theme.id} type="button" aria-pressed={ownerVipPreview === theme.id}
                    aria-label={`Xem nội thất bối cảnh ${theme.name}`}
                    onClick={() => setOwnerVipPreview(theme.id)}
                    className={`rounded-full px-2.5 py-1.5 text-[11px] font-extrabold shadow ${ownerVipPreview === theme.id ? "bg-yellow-500 text-yellow-950" : "bg-black/65 text-amber-50 ring-1 ring-amber-100/25"}`}>
                    {theme.icon} {theme.name}
                  </button>
                ))}
                <button type="button" onClick={() => setOwnerVipPreview(null)}
                  className="px-btn bg-red-800 px-3 py-2 text-xs text-white shadow-xl">
                  Đóng xem nội thất
                </button>
              </div>
            )}
            <div className="absolute left-2 top-2 z-20 flex max-w-[calc(100%-84px)] flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-2 py-1 text-[11px] font-extrabold text-amber-50 backdrop-blur-sm">
                <Sun size={14} className="text-amber-400" /> Ban ngày · {scene.place}
              </span>
              {nextQuest && (
                <span className="hidden items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-semibold backdrop-blur-sm md:flex">
                  <Target size={13} className="text-amber-400" /> {nextQuest.title}
                </span>
              )}
              <span className="rounded-full bg-black/60 px-2.5 py-1.5 text-xs font-bold backdrop-blur-sm">
                {tableCount(game)} bàn · {tier.staff} nhân viên · giá x{tier.priceMul.toFixed(2)}
              </span>
              <span className="rounded-full bg-black/60 px-2 py-1 text-[11px] font-extrabold text-amber-100 backdrop-blur-sm">
                {sceneStyleById(game.ownerOps?.sceneStyleId).icon} {sceneStyleById(game.ownerOps?.sceneStyleId).name}
                {" · thuê "}{fmtMoney(sceneStyleById(game.ownerOps?.sceneStyleId).rentKPerDay)}/ngày
              </span>
              {expiryBadgeCount(game) > 0 && (
                <button type="button" onClick={() => openOps("expiry")}
                  aria-label={`Cảnh báo hạn dùng: ${expiryBadgeCount(game)} mục cần xử lý`}
                  className="rounded-full bg-red-950/90 px-2 py-1 text-[11px] font-black text-red-200 ring-1 ring-red-400/60 backdrop-blur-sm">
                  ⚠ Hạn dùng ({expiryBadgeCount(game)})
                </button>
              )}
              {game.ownerOps?.pendingEvent && (
                <button type="button" onClick={() => openOps("compliance")}
                  aria-label={`Sự kiện đang chờ xử lý: ${game.ownerOps.pendingEvent.title}`}
                  className="rounded-full bg-amber-950/90 px-2 py-1 text-[11px] font-black text-amber-200 ring-1 ring-amber-400/60 backdrop-blur-sm">
                  📋 {game.ownerOps.pendingEvent.title}
                </button>
              )}
              {game.ownerOps && game.ownerOps.rent.nextDueDay - game.day <= 2 && !game.ownerOps.pendingEvent && (
                <button type="button" onClick={() => openOps("finance")}
                  aria-label="Tiền nhà sắp đến hạn: mở lịch tài chính"
                  className="rounded-full bg-black/70 px-2 py-1 text-[11px] font-black text-amber-200 ring-1 ring-amber-400/40 backdrop-blur-sm">
                  🏠 Tiền nhà {game.ownerOps.rent.nextDueDay <= game.day ? "đã đến hạn" : `còn ${game.ownerOps.rent.nextDueDay - game.day} ngày`}
                </button>
              )}
            </div>
            <nav className="absolute inset-x-1 bottom-1 z-20 flex gap-1.5 overflow-x-auto pb-safe sm:inset-x-auto sm:bottom-auto sm:right-2 sm:top-1/2 sm:-translate-y-1/2 sm:flex-col sm:overflow-visible" aria-label="Chức năng ban ngày">
              {([
                ["market", ShoppingBasket, "Đi chợ"],
                ["scenes", MapIcon, "Cảnh"],
                ["adventure", Compass, "Phiêu lưu"],
                ["manage", Settings2, "Quản lý"],
                ["log", BookOpen, "Nhật ký"],
              ] as const).map(([id, Icon, label]) => (
                <button key={id} type="button" aria-pressed={ownerPanel === id && tab === "map"} aria-label={label} title={label}
                  onClick={() => { setTab("map"); setOwnerPanel(ownerPanel === id ? null : id); }}
                  className={`flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-2xl text-[9px] font-extrabold shadow-lg backdrop-blur-sm ${
                    ownerPanel === id && tab === "map" ? "bg-amber-600 text-[#2a1a05]" : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"
                  }`}>
                  <Icon size={21} />
                  {label}
                </button>
              ))}
              <button type="button" aria-pressed={ownerPanel === "ops"} aria-label="Vận hành quán: hạn dùng, cảnh quán, nâng cấp, lãi lỗ, chủ nhà và tuân thủ" title="Vận hành quán"
                onClick={() => openOps(opsTab)}
                className={`relative flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-2xl text-[9px] font-extrabold shadow-lg backdrop-blur-sm ${
                  ownerPanel === "ops" ? "bg-amber-600 text-[#2a1a05]" : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"
                }`}>
                <Store size={21} />
                Vận hành
                {(expiryBadgeCount(game) + (game.ownerOps?.pendingEvent ? 1 : 0)) > 0 && (
                  <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[9px] font-black text-white shadow">
                    {expiryBadgeCount(game) + (game.ownerOps?.pendingEvent ? 1 : 0)}
                  </span>
                )}
              </button>
              <button type="button" aria-pressed={musicPanelOpen} aria-label="Nhạc YouTube của chủ quán" title="Nhạc YouTube của chủ quán"
                onClick={() => window.dispatchEvent(new CustomEvent("gqn-open-music"))}
                className={`flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-2xl text-[9px] font-extrabold shadow-lg backdrop-blur-sm ${
                  musicPanelOpen || musicSource === "youtube"
                    ? "bg-red-600 text-white"
                    : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"
                }`}>
                <Music size={21} />
                Nhạc
              </button>
            </nav>
            <button type="button"
              className="px-btn absolute bottom-[72px] left-1/2 z-20 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 items-center justify-center gap-2 bg-amber-600 px-5 py-3.5 text-base text-[#2a1a05] shadow-2xl sm:bottom-3 sm:max-w-[calc(100%-92px)] sm:text-lg"
              onClick={() => {
                if (game.ownerOps && game.ownerOps.compliance.closedUntilDay >= game.day) {
                  setToasts([`Quán đang tạm đóng cửa tới hết ngày ${game.ownerOps.compliance.closedUntilDay}. Xử lý sự kiện chủ nhà/kiểm tra trong Vận hành để mở lại sớm.`]);
                  openOps("compliance");
                  sfx("error");
                  return;
                }
                sfx("bell"); if (music && musicSource === "builtin") startMusic(); setShiftActive(true);
              }}>
              <Moon size={22} /> {game.ownerOps && game.ownerOps.compliance.closedUntilDay >= game.day
                ? `Tạm đóng cửa tới hết ngày ${game.ownerOps.compliance.closedUntilDay}`
                : "Mở quán buổi tối — 3D xoay camera"}
            </button>
            <p className="pointer-events-none absolute bottom-[140px] left-1/2 z-10 w-max max-w-[calc(100%-24px)] -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 text-center text-[11px] font-semibold text-amber-100/90 backdrop-blur-sm sm:bottom-16 sm:max-w-[calc(100%-92px)]">
              {(() => {
                const market = game.market;
                const plan = market && market.planDay === game.day ? market.menuPlan : {};
                const portions = Object.values(plan).reduce((sum, n) => sum + n, 0);
                const stockQty = (market?.inventory ?? []).reduce((sum, lot) => sum + lot.qty, 0);
                return portions
                  ? `Menu hôm nay ${Object.keys(plan).length} món · ${portions} phần · kho ${stockQty} đv + dự phòng ${Math.max(0, game.ingredients - stockQty)}`
                  : `Chưa lên menu hôm nay · kho ${stockQty} đv — bấm Đi chợ để lên menu & mua nguyên liệu`;
              })()}
            </p>
            {(ownerPanel || tab !== "map") && (
              <div className={`anim-pop absolute inset-x-1 bottom-[68px] z-30 overflow-y-auto rounded-2xl border border-amber-100/25 bg-[#171208]/95 shadow-2xl backdrop-blur-md sm:inset-x-auto sm:left-3 sm:bottom-[104px] ${
                ownerPanel === "market" || ownerPanel === "ops"
                  ? "max-h-[86%] sm:max-h-[82%] sm:w-[min(980px,calc(100%-96px))]"
                  : "max-h-[72%] sm:max-h-[62%] sm:w-[min(680px,calc(100%-96px))]"}`}
                role="region" aria-label="Bảng chức năng chủ quán">
                <div className="sticky top-0 z-10 flex items-center justify-between bg-[#171208]/95 px-3 py-2">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-amber-300">
                    {tab === "items" ? "Vật phẩm" : tab === "quests" ? "Nhiệm vụ & cột mốc" : tab === "profile" ? "Hồ sơ · VIP · cài đặt"
                      : ownerPanel === "market" ? "Đi chợ nguyên liệu cho menu hôm nay"
                      : ownerPanel === "scenes" ? "Chọn miền & cảnh (200 cảnh)" : ownerPanel === "adventure" ? "Phiêu lưu & chuẩn bị ban ngày"
                      : ownerPanel === "ops" ? "Vận hành: hạn dùng · cảnh quán · nâng cấp · lãi lỗ · chủ nhà/tuân thủ"
                      : ownerPanel === "manage" ? "Quản lý quán: loa karaoke · phòng VIP · đồng phục · yêu cầu khách" : "Nhật ký quán"}
                  </span>
                  <button type="button" aria-label="Đóng bảng"
                    onClick={() => { setOwnerPanel(null); setTab("map"); }}
                    className="grid h-9 w-9 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25">
                    <X size={17} />
                  </button>
                </div>
                <div className="space-y-3 px-3 pb-3">
              {tab === "map" && ownerPanel === "log" && game.empireDone && (
                <div className="px-panel mt-3 border-yellow-400/60 p-4 text-center">
                  <Crown className="mx-auto text-yellow-400" size={30} />
                  <div className="font-pixel mt-1 text-sm text-yellow-300">Huyền thoại Lv99 — Đế chế Quán Chú Ba</div>
                  <p className="mt-1 text-sm text-amber-100/85">
                    Từ chiếc bàn nhựa đầu tiên đến chuỗi nhà hàng toàn quốc. Quán gốc vẫn giữ một góc vỉa hè cho khách quen,
                    và lời nhắc muôn thuở: đã uống rượu bia thì gọi xe về.
                  </p>
                </div>
              )}
              {tab === "map" && ownerPanel === "log" && game.chapterDone && !game.empireDone && (
                <div className="px-panel mt-3 p-3 text-sm">
                  <b className="text-amber-300">Chương 1 hoàn thành.</b> Trang công thức nước chấm đã tìm thấy —
                  hành trình Lv{level} → 99: {tier.name}. Cột mốc tiếp theo ở Lv{Math.min(99, (Math.floor(level / 10) + 1) * 10)}.
                </div>
              )}

              {tab === "map" && ownerPanel === "market" && token && (
                <MarketDay
                  game={game}
                  level={level}
                  scenePlace={scene.place}
                  regionId={scene.regionId}
                  sceneWeather={scene.weather}
                  specialtyDishId={scene.specialtyDishId}
                  tables={tableCount(game)}
                  token={token}
                  vipTier={vipPlanState.tier}
                  mutate={mutate}
                  setToasts={setToasts}
                  onPurchase={purchaseMarket}
                  onSavePlan={(plan) => saveMarketPlan(plan, "Đã lưu menu hôm nay. Sang tab Đi chợ để mua phần còn thiếu.")}
                  onOpenShift={openShiftWithPlan}
                  onWalkMarket={walkToMarket}
                />
              )}

              {tab === "map" && ownerPanel === "ops" && (
                <OwnerOpsPanel
                  key={opsNonce}
                  game={game}
                  level={level}
                  tables={tableCount(game)}
                  initialTab={opsTab}
                  mutate={mutate}
                  onPurchase={purchaseOwnerOps}
                  onOpenMarket={() => setOwnerPanel("market")}
                  onPreviewScene={(styleId) => {
                    const entrances: Record<string, [number, number, number]> = {
                      "hem-saigon": [0, 5.6, 7.2], "goc-nga-tu": [5.5, 5.8, 8.5],
                      "ven-song": [0, 5.7, 8.5], "pho-co-hoi-an": [0, 5.2, 9],
                      "san-vuon": [0, 7.8, 9.5], "rooftop": [0, 0.4, 11.5],
                      "oc-ven-bien": [0, 5.4, 9], "nha-hang-gia-dinh": [2.8, 4.6, 9.5],
                      "cho-dem": [0, 5.8, 9], "ga-tau": [0, 2.2, 10.5], "ham-ruou": [0, 5.6, 9.5],
                      "hang-da": [0, 5.8, 10], "pho-bar-neon": [0, 5.6, 9.5], "dao-nho": [0, 5.2, 10],
                      "ho-sen": [0, 5.4, 10], "cau-cang-song": [-4.5, 2.4, 10.5],
                    };
                    const [ex, ez, dist] = entrances[styleId] ?? [0, 4.0, 9.5];
                    ownerRoamRef.current.x = ex;
                    ownerRoamRef.current.z = ez;
                    ownerRoamRef.current.camYaw = 0;
                    ownerRoamRef.current.camPitch = 0.52;
                    ownerRoamRef.current.camDist = dist;
                    ownerRoamRef.current.riding = false;
                    setPreviewStyleId(styleId);
                    setMeetNpc(false);
                    setOwnerPanel(null);
                    setOwnerRoamSky("day");
                    setPreviewMountReady(false);
                    setOwnerDayRoam(true);
                    window.setTimeout(() => setPreviewMountReady(true), 80);
                  }}
                  errandReady={(kind) => errandReadyKeys.has(`${kind}-${game.day}`)}
                  onStartErrand={startErrand}
                  onMeetNpc={() => {
                    setMeetNpc(true);
                    setPreviewStyleId(null);
                    setOwnerPanel(null);
                    setOwnerRoamSky("day");
                    setOwnerDayRoam(true);
                  }}
                />
              )}
              {tab === "map" && ownerPanel === "scenes" && (
              <RegionPicker
                game={game}
                level={level}
                onTravel={(target) => {
                  const sameRegion = target.regionId === game.regionId;
                  const cost = sameRegion ? 5 : 15;
                  if (game.energy < cost) {
                    setToasts([`Đi tới ${target.place} cần ${cost} năng lượng. Chuẩn bị quán để hồi sức trước nhé.`]);
                    sfx("error");
                    return;
                  }
                  mutate((g, msgs) => {
                    g.energy -= cost;
                    g.regionId = target.regionId;
                    g.sceneId = target.id;
                    g.customSceneActive = false;
                    if (!g.visitedScenes) g.visitedScenes = [];
                    if (!g.visitedScenes.includes(target.id)) {
                      g.visitedScenes.push(target.id);
                      addXp(g, Math.round(30 * xpMultiplier(level)), msgs);
                      msgs.push(`Lần đầu ghé ${target.place}: ${target.ambience}. Đặc sản ${target.specialtyName} đang chờ khách.`);
                    } else {
                      msgs.push(`Đã tới ${target.place}. ${target.eventFlavor}.`);
                    }
                    g.log.unshift(`Ngày ${g.day}: chuyển quán tới ${target.place}.`);
                  });
                  sfx("bell");
                }}
                onSceneQuest={(target) => {
                  const flag = `scene-quest-${target.id}`;
                  if (game.dayFlags.includes(flag)) {
                    setToasts(["Nhiệm vụ cảnh này hôm nay đã làm rồi, mai quay lại nhé."]);
                    return;
                  }
                  if (game.energy < 15) { setToasts(["Cần 15 năng lượng để làm nhiệm vụ cảnh."]); sfx("error"); return; }
                  mutate((g, msgs) => {
                    g.energy -= 15;
                    g.dayFlags.push(flag);
                    g.money += target.questMoney;
                    addXp(g, Math.round(target.questXp * xpMultiplier(level)), msgs);
                    msgs.push(`${target.questHook}: +${fmtMoney(target.questMoney)} và XP. Khách khen món ${target.specialtyName} nức nở.`);
                  });
                  sfx("coin");
                }}
              />
              )}

              {tab === "map" && ownerPanel === "adventure" && (<>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h2 className="flex items-center gap-2 text-lg font-extrabold">
                  <Sun size={20} className="text-amber-400" /> Ban ngày — phiêu lưu & chuẩn bị
                </h2>
                {nextQuest && (
                  <span className="flex items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1 text-xs font-semibold">
                    <Target size={13} className="text-amber-400" /> {nextQuest.title}: {nextQuest.desc}
                  </span>
                )}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-3">
                {LOCATIONS.map((loc) => {
                  const visited = loc.id !== "market" && game.dayFlags.includes(loc.id);
                  const locked = !!loc.reqLevel && level < loc.reqLevel;
                  const Icon = loc.icon;
                  return (
                    <button key={loc.id} type="button" disabled={visited}
                      aria-label={`${loc.name}: ${loc.desc}${loc.energy ? `, tốn ${loc.energy} năng lượng` : ""}${locked ? `, mở ở Level ${loc.reqLevel}` : ""}`}
                      onClick={() => doLocation(loc.id)}
                      className="px-btn bg-[#2b2016] p-3 text-left text-amber-50">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-600/15 text-amber-400">
                        {locked ? <Lock size={20} /> : <Icon size={20} />}
                      </span>
                      <span className="mt-1.5 block font-bold leading-tight">{loc.name}</span>
                      <span className="block text-xs text-[var(--dim)]">{loc.desc}</span>
                      <span className="mt-1 block text-xs font-bold text-amber-400">
                        {locked ? `Mở ở Lv${loc.reqLevel}` : visited ? "Đã ghé hôm nay" : loc.id === "market" ? "Lên menu & đi chợ nguyên liệu" : loc.energy ? `${loc.energy} năng lượng` : "Hồi 30 năng lượng"}
                      </span>
                    </button>
                  );
                })}
              </div>
              </>)}
              {tab === "map" && ownerPanel === "log" && (
              <section className="px-panel mt-4 p-4" aria-label="Nhật ký quán">
                <h3 className="flex items-center gap-2 font-bold"><BookOpen size={17} className="text-amber-400" /> Nhật ký quán</h3>
                <ul className="mt-2 space-y-1 text-sm text-[var(--dim)]">
                  {game.log.slice(0, 8).map((line, i) => <li key={i}>• {line}</li>)}
                </ul>
              </section>
              )}


              {tab === "map" && ownerPanel === "manage" && (
              <section className="px-panel mt-2 p-4" aria-label="Quản lý quán">
                <h3 className="flex items-center gap-2 font-extrabold"><Settings2 size={18} className="text-amber-400" /> Quản lý quán (chỉ chủ quán)</h3>
                <p className="mt-1 text-xs text-[var(--dim)]">
                  Tổng quan khách quen: {game.customer?.loyalty ?? 0} loyalty · {game.customer?.visits ?? 0} lượt ghé vai khách ·
                  chi tiêu khách {fmtMoney(game.customer?.spent ?? 0)} · yêu cầu chờ {(game.guestRequests ?? []).filter((r) => r.status === "pending").length}.
                  Khách chỉ thấy giá/quy định, không sửa được các mục dưới đây.
                </p>
                <button type="button"
                  aria-label="Vào xem nội thất phòng VIP"
                  onClick={() => { setOwnerVipPreview("skyline"); setOwnerPanel(null); }}
                  className="px-btn mt-2 bg-yellow-500 px-4 py-2.5 text-sm text-yellow-950">
                  👑 Vào xem nội thất phòng VIP
                </button>

                <h4 className="mt-4 flex items-center gap-1.5 text-sm font-extrabold text-fuchsia-300"><Mic size={16} /> Loa karaoke của quán</h4>
                <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                  <label className="font-bold">Loa quán
                    <select aria-label="Cấp loa karaoke của quán" value={game.ownerKaraoke?.speakerLevel ?? 1}
                      onChange={(e) => mutate((g) => { if (g.ownerKaraoke) g.ownerKaraoke.speakerLevel = Number(e.target.value); })}
                      className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-amber-50">
                      <option value={0}>Chưa có loa</option>
                      <option value={1}>Loa kẹo kéo thường</option>
                      <option value={2}>Loa kẹo kéo lớn</option>
                      <option value={3}>Dàn loa LED sự kiện</option>
                    </select>
                  </label>
                  <label className="font-bold">Giá thuê loa / bài (k)
                    <input type="number" min={0} max={200} aria-label="Giá thuê loa karaoke mỗi bài"
                      value={game.ownerKaraoke?.rentalPrice ?? 30}
                      onChange={(e) => mutate((g) => { if (g.ownerKaraoke) g.ownerKaraoke.rentalPrice = Math.max(0, Math.min(200, Number(e.target.value) || 0)); })}
                      className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-amber-50" />
                  </label>
                  <label className="font-bold">Giới hạn âm lượng %
                    <input type="number" min={30} max={100} aria-label="Giới hạn âm lượng karaoke"
                      value={game.ownerKaraoke?.volumeLimit ?? 80}
                      onChange={(e) => mutate((g) => { if (g.ownerKaraoke) g.ownerKaraoke.volumeLimit = Math.max(30, Math.min(100, Number(e.target.value) || 80)); })}
                      className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-amber-50" />
                  </label>
                  <label className="font-bold">Ngừng karaoke sau giờ
                    <select aria-label="Giờ ngừng karaoke" value={game.ownerKaraoke?.curfewHour ?? 23}
                      onChange={(e) => mutate((g) => { if (g.ownerKaraoke) g.ownerKaraoke.curfewHour = Number(e.target.value); })}
                      className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-amber-50">
                      {[21, 22, 23, 24].map((h) => <option key={h} value={h}>{h === 24 ? "Không giới hạn sớm" : `${h}h`}</option>)}
                    </select>
                  </label>
                </div>
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm font-bold">
                  <input type="checkbox" className="h-5 w-5" checked={game.ownerKaraoke?.enabled ?? true}
                    aria-label="Bật karaoke cho khách"
                    onChange={(e) => mutate((g) => { if (g.ownerKaraoke) g.ownerKaraoke.enabled = e.target.checked; })} />
                  Cho khách hát karaoke (loa quán / loa riêng / phòng VIP)
                </label>
                {(game.ownerKaraoke?.speakerLevel ?? 1) < 3 && (
                  <button type="button" className="px-btn mt-2 bg-fuchsia-700 px-3 py-2 text-sm text-white"
                    onClick={() => {
                      const cost = ((game.ownerKaraoke?.speakerLevel ?? 1) + 1) * 900;
                      if (game.money < cost) { setToasts([`Nâng cấp loa cần ${fmtMoney(cost)} tiền quán.`]); sfx("error"); return; }
                      mutate((g, msgs) => {
                        g.money -= cost;
                        if (g.ownerKaraoke) g.ownerKaraoke.speakerLevel += 1;
                        msgs.push(`Đã nâng cấp loa karaoke của quán lên cấp ${g.ownerKaraoke?.speakerLevel}. Khách hát hay hơn, quán đông vui hơn.`);
                      });
                      sfx("coin");
                    }}>
                    Nâng cấp loa ({fmtMoney(((game.ownerKaraoke?.speakerLevel ?? 1) + 1) * 900)})
                  </button>
                )}

                <h4 className="mt-5 flex items-center gap-1.5 text-sm font-extrabold text-yellow-300"><Crown size={16} /> Phòng VIP riêng tư</h4>
                <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                  <label className="font-bold">Hệ số giá phòng
                    <select aria-label="Hệ số giá phòng VIP" value={game.ownerSettings?.vipFeeMul ?? 1}
                      onChange={(e) => mutate((g) => { if (g.ownerSettings) g.ownerSettings.vipFeeMul = Number(e.target.value); })}
                      className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-amber-50">
                      <option value={0.7}>Giảm giá 30%</option>
                      <option value={1}>Giá niêm yết</option>
                      <option value={1.3}>Cao điểm +30%</option>
                      <option value={1.6}>Lễ tết +60%</option>
                    </select>
                  </label>
                  <label className="font-bold">Chi tiêu món tối thiểu (k)
                    <input type="number" min={0} max={3000} step={50} aria-label="Chi tiêu tối thiểu phòng VIP"
                      value={game.ownerSettings?.vipMinSpend ?? 300}
                      onChange={(e) => mutate((g) => { if (g.ownerSettings) g.ownerSettings.vipMinSpend = Math.max(0, Math.min(3000, Number(e.target.value) || 0)); })}
                      className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-amber-50" />
                  </label>
                  <label className="font-bold">Nhân viên VIP riêng
                    <input aria-label="Tên nhân viên phục vụ VIP riêng" maxLength={24}
                      value={game.ownerSettings?.vipStaffName ?? "Ngọc Anh"}
                      onChange={(e) => mutate((g) => { if (g.ownerSettings) g.ownerSettings.vipStaffName = e.target.value; })}
                      className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-amber-50" />
                  </label>
                  <label className="flex cursor-pointer items-end gap-2 pb-2 font-bold">
                    <input type="checkbox" className="h-5 w-5" checked={game.ownerSettings?.vipEnabled ?? true}
                      aria-label="Mở phòng VIP cho khách đặt"
                      onChange={(e) => mutate((g) => { if (g.ownerSettings) g.ownerSettings.vipEnabled = e.target.checked; })} />
                    Mở phòng VIP
                  </label>
                </div>
                <p className="mt-1 text-[11px] text-amber-100/65">
                  {VIP_TIERS.map((t) => `${t.name} ${fmtMoney(Math.round(t.fee * (game.ownerSettings?.vipFeeMul ?? 1)))}`).join(" · ")}
                </p>
                <div className="mt-3">
                  <div className="text-sm font-bold">Bối cảnh phòng VIP đang mở cho khách</div>
                  <p className="mt-0.5 text-[11px] text-amber-100/65">
                    Khách chọn bối cảnh + hạng phòng + setup; chủ quán quyết định bối cảnh nào mở.
                    Bối cảnh sang mở theo loyalty khách quen.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {VIP_THEMES.map((theme) => {
                      const enabled = !game.ownerSettings?.vipThemesEnabled
                        || game.ownerSettings.vipThemesEnabled.includes(theme.id);
                      return (
                        <button key={theme.id} type="button" aria-pressed={enabled}
                          aria-label={`${enabled ? "Đóng" : "Mở"} bối cảnh VIP ${theme.name}`}
                          onClick={() => mutate((g, msgs) => {
                            if (!g.ownerSettings) return;
                            const cur = g.ownerSettings.vipThemesEnabled ?? VIP_THEMES.map((t) => t.id);
                            g.ownerSettings.vipThemesEnabled = enabled
                              ? cur.filter((id) => id !== theme.id)
                              : [...cur, theme.id];
                            msgs.push(`${enabled ? "Đã đóng" : "Đã mở"} bối cảnh VIP ${theme.name}.`);
                          })}
                          className={`rounded-full px-2.5 py-1.5 text-[11px] font-extrabold ${enabled ? "bg-yellow-500 text-yellow-950" : "bg-black/45 text-amber-100/60"}`}>
                          {theme.icon} {theme.name} {enabled ? "✓" : "✕"}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 text-sm font-bold">Xem trước nội thất phòng VIP (chủ quán)</div>
                  <p className="mt-0.5 text-[11px] text-amber-100/65">
                    Bước vào trong phòng xem sofa/bàn/TV karaoke/loa/minibar/góc chụp ảnh và nhân viên riêng.
                    Chủ quán chỉ xem + quản lý giá/bối cảnh/nhân viên, không gọi món/hát như khách.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {VIP_THEMES.map((theme) => (
                      <button key={theme.id} type="button"
                        aria-label={`Xem nội thất phòng VIP bối cảnh ${theme.name}`}
                        onClick={() => { setOwnerVipPreview(theme.id); setOwnerPanel(null); }}
                        className="px-btn bg-sky-700 px-2.5 py-1.5 text-[11px] text-white">
                        👀 {theme.icon} {theme.name}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 text-sm font-bold">Phong cách nhân viên VIP cho khách chọn</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {([["nu", "👩 Nữ glamorous — đầm ôm, eo thon, cao gót"], ["nam", "👨 Nam lịch lãm — vest đen vàng"]] as const).map(([style, label]) => {
                      const enabled = (game.ownerSettings?.vipServerStyles ?? ["nu", "nam"]).includes(style);
                      return (
                        <button key={style} type="button" aria-pressed={enabled}
                          aria-label={`${enabled ? "Tắt" : "Bật"} phục vụ VIP ${label}`}
                          onClick={() => mutate((g, msgs) => {
                            if (!g.ownerSettings) return;
                            const cur = g.ownerSettings.vipServerStyles ?? ["nu", "nam"];
                            const next = enabled ? cur.filter((x) => x !== style) : [...cur, style];
                            if (next.length === 0) { msgs.push("Phải giữ ít nhất một phong cách phục vụ VIP."); return; }
                            g.ownerSettings.vipServerStyles = next;
                            msgs.push(`${enabled ? "Đã tắt" : "Đã bật"} phục vụ VIP: ${label}.`);
                          })}
                          className={`rounded-full px-3 py-1.5 text-[11px] font-extrabold ${enabled ? "bg-pink-600 text-white" : "bg-black/45 text-amber-100/60"}`}>
                          {label} {enabled ? "✓" : "✕"}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <label className="mt-2 block text-sm font-bold">Quy định tiếng ồn
                  <input aria-label="Quy định tiếng ồn của quán" maxLength={90}
                    value={game.ownerSettings?.noiseRule ?? ""}
                    onChange={(e) => mutate((g) => { if (g.ownerSettings) g.ownerSettings.noiseRule = e.target.value; })}
                    className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-amber-50" />
                </label>

                <h4 className="mt-5 flex items-center gap-1.5 text-sm font-extrabold text-pink-300"><Shirt size={16} /> Đồng phục nhân viên (21+, gợi cảm vừa phải)</h4>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {UNIFORM_THEMES.map((theme) => (
                    <button key={theme.id} type="button" aria-pressed={game.ownerSettings?.uniformTheme === theme.id}
                      aria-label={`Chọn đồng phục ${theme.name}`}
                      onClick={() => mutate((g, msgs) => {
                        if (g.ownerSettings) g.ownerSettings.uniformTheme = theme.id;
                        msgs.push(`Nhân viên đổi đồng phục: ${theme.name}.`);
                      })}
                      className={`px-btn px-2.5 py-2 text-left text-sm ${game.ownerSettings?.uniformTheme === theme.id ? "bg-pink-600 text-white" : "bg-[#2b2016] text-amber-50"}`}>
                      <span className="block font-bold">{theme.name}</span>
                      <span className="block text-[11px] opacity-75">{theme.desc}</span>
                    </button>
                  ))}
                </div>

                <h4 className="mt-5 text-sm font-extrabold text-pink-300">🎟️ Cô Tư bán vé số quanh quán</h4>
                <p className="mt-1 text-xs leading-relaxed text-amber-100/75">
                  Cô Tư là NPC phố bán vé số mô phỏng cho vai khách (chủ quán không mua vé ở màn hình này).
                  Bạn quyết định cô có được vào bán trong quán hay chỉ đứng vỉa hè/tạp hoá/ngã tư,
                  và mức hoa hồng/phí chỗ cô gửi lại quán.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm font-bold">
                    <input type="checkbox" className="h-5 w-5"
                      checked={game.ownerSettings?.lotterySellerAllowed ?? true}
                      aria-label="Cho cô Tư vào bán vé số trong quán"
                      onChange={(e) => mutate((g, msgs) => {
                        if (g.ownerSettings) g.ownerSettings.lotterySellerAllowed = e.target.checked;
                        msgs.push(e.target.checked
                          ? "Đã cho cô Tư vào bán vé số trong quán."
                          : "Cô Tư chỉ bán ở vỉa hè, tạp hoá và ngã tư.");
                      })} />
                    Cho cô vào bán trong quán
                  </label>
                  <label className="flex items-center gap-2 text-sm font-bold">Hoa hồng/phí chỗ
                    <input type="number" min={0} max={30} step={1} aria-label="Hoa hồng cô Tư gửi quán, phần trăm"
                      value={game.ownerSettings?.lotteryCommissionPct ?? 5}
                      onChange={(e) => mutate((g) => {
                        if (g.ownerSettings) g.ownerSettings.lotteryCommissionPct = Math.max(0, Math.min(30, Number(e.target.value) || 0));
                      })}
                      className="w-20 rounded-xl bg-black/50 px-2.5 py-2 text-amber-50" /> %
                  </label>
                </div>

                <h4 className="mt-5 text-sm font-extrabold text-emerald-300">Thị trường lao động khu phố (tổng hợp)</h4>
                <p className="mt-1 text-xs leading-relaxed text-amber-100/75">
                  Khách hết tiền có thể đi làm việc nhanh/theo ca/kỹ năng quanh khu phố để kiếm tiền nhậu,
                  ghi sổ nợ quán không lãi hoặc vay bạn bè. Chủ quán chỉ xem tổng hợp ở đây và tuyển nhân viên
                  qua hệ thống quản lý của quán — bảng việc, ví và nợ của khách nằm riêng ở vai khách.
                  Khu phố đang có việc nhanh, việc theo ca và việc kỹ năng mở mỗi ngày;
                  khách quen đi làm sẽ quay lại quán chi tiêu đều hơn. Số liệu việc làm,
                  ví và sổ nợ của từng khách không hiện ở màn hình chủ quán.
                </p>

                <h4 className="mt-5 text-sm font-extrabold text-sky-300">Yêu cầu từ khách (boa · đánh giá · quà · bài hát · đặt bàn/VIP)</h4>
                {(game.guestRequests ?? []).length === 0 && (
                  <p className="mt-1 text-xs text-amber-100/65">Chưa có yêu cầu nào. Khách gửi từ màn hình vai khách sẽ hiện ở đây.</p>
                )}
                <ul className="mt-2 space-y-2">
                  {[...(game.guestRequests ?? [])].reverse().slice(0, 8).map((req) => (
                    <li key={req.id} className="rounded-xl bg-black/30 p-2.5 text-sm ring-1 ring-amber-100/15">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span><b>Ngày {req.day}</b> · {req.text}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${req.status === "pending" ? "bg-amber-600 text-[#2a1a05]" : "bg-emerald-600 text-white"}`}>
                          {req.status === "pending" ? "Chờ phản hồi" : "Đã phản hồi"}
                        </span>
                      </div>
                      {req.response && <p className="mt-1 text-xs text-emerald-200">Chủ quán: {req.response}</p>}
                      {req.status === "pending" && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {([
                            ["Tặng món kỷ niệm", "Quán tặng bạn món kỷ niệm, cảm ơn khách quen!"],
                            ["Tặng coupon 20k", "Quán gửi coupon giảm 20k cho lần ghé sau."],
                            ["Xin lỗi + giảm giá", "Quán xin lỗi và giảm giá lần sau, mong bạn thông cảm."],
                            ["Đã ghi nhận", "Quán đã ghi nhận, cảm ơn bạn nhiều!"],
                          ] as const).map(([label, response]) => (
                            <button key={label} type="button" className="px-btn bg-sky-700 px-2.5 py-1.5 text-xs text-white"
                              aria-label={`${label} cho yêu cầu ngày ${req.day}`}
                              onClick={() => mutate((g, msgs) => {
                                const target = (g.guestRequests ?? []).find((r) => r.id === req.id);
                                if (target) { target.status = "done"; target.response = response; }
                                if (g.customer) {
                                  if (label.includes("coupon")) g.customer.bag["g-coupon"] = (g.customer.bag["g-coupon"] ?? 0) + 1;
                                  if (label.includes("món kỷ niệm")) g.customer.bag["g-stamp"] = (g.customer.bag["g-stamp"] ?? 0) + 1;
                                  g.customer.loyalty += 5;
                                }
                                g.reputation = Math.min(100, g.reputation + 1);
                                msgs.push(`Đã phản hồi khách: ${response}`);
                              })}>
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
              )}

          {tab === "items" && (
            <ItemsTab game={game} level={level} filter={rarityFilter} setFilter={setRarityFilter}
              onBuy={(item) => {
                if (game.money < (item.price ?? 0)) { setToasts([`Chưa đủ tiền mua ${item.name}.`]); sfx("error"); return; }
                mutate((g, msgs) => { g.money -= item.price ?? 0; grantItem(g, item.id, msgs); });
                sfx("coin");
              }}
              onToggleEquip={(item) => mutate((g) => {
                g.equipped = g.equipped.includes(item.id)
                  ? g.equipped.filter((x) => x !== item.id)
                  : [...g.equipped, item.id];
              })}
            />
          )}

          {tab === "quests" && (
            <QuestsTab game={game} level={level} bonus={bonus} />
          )}

          {tab === "profile" && (
            <ProfileTab
              game={game}
              username={username}
              level={level}
              saveStatus={saveStatus}
              music={music}
              musicSource={musicSource}
              onOpenMusic={() => setMusicPanelOpen(true)}
              sfxEnabled={sfxEnabled}
              token={token}
              serverVip={serverVip}
              vipTier={vipPlanState.tier}
              vipUntil={vipPlanState.until}
              vipCapacity={vipPlanState.capacity}
              onTrayCapacity={async (capacity: number) => {
                if (!token) return;
                const r = await api.setVipTrayCapacity({ token, capacity });
                if (r.ok) {
                  setVipPlanState((prev) => ({ ...prev, tier: r.vipTier, capacity: r.vipTrayCapacity }));
                  setToasts([`Đã chọn khay ${r.vipTrayCapacity} phần. Món đang trên khay giữ nguyên.`]);
                } else {
                  setToasts([r.error ?? "Không đổi được sức chứa khay."]);
                }
              }}
              role={role}
              onOpenAdmin={role === "admin" ? () => setShowAdmin(true) : undefined}
              photoUrls={photoUrls}
              setPhotoUrls={setPhotoUrls}
              mutate={mutate}
              setToasts={setToasts}
              onToggleMusic={toggleMusic}
              onToggleSfx={() => { const next = !sfxEnabled; setSfxEnabled(next); setSfxOn(next); }}
              onSaveNow={() => persist(game)}
              onLogout={() => void logout()}
              confirmReset={confirmReset}
              setConfirmReset={setConfirmReset}
              onReset={async () => {
                if (token) { try { await api.resetGame({ token }); } catch { /* vẫn reset local */ } }
                saveVersionRef.current = 0;
                setConfirmReset(false); setGame(null); setTab("map");
              }}
            />
          )}
                </div>
              </div>
            )}
          </div>
        </main>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-amber-100/15 bg-[#1a140f]/97 pb-safe backdrop-blur"
        style={hud.bottomStyle} aria-hidden={hud.hiddenBottom || undefined}
        aria-label={mode === "owner" ? "Điều hướng chủ quán" : "Điều hướng khách nhậu"}>
        {mode === "owner" ? (
          <div className="mx-auto grid max-w-6xl grid-cols-4">
            {([
              ["map", MapIcon, "Quán của tôi"],
              ["items", Backpack, "Vật phẩm quán"],
              ["quests", Target, "Nhiệm vụ quán"],
              ["profile", User, "Hồ sơ chủ quán"],
            ] as const).map(([id, Icon, label]) => (
              <button key={id} type="button" aria-pressed={tab === id} aria-label={label}
                onClick={() => { setTab(id); sfx("click"); }}
                className={`flex flex-col items-center justify-center gap-0 py-1 text-[9px] font-bold leading-tight ${tab === id ? "bg-amber-600 text-[#2a1a05]" : "text-[var(--dim)]"}`} style={{ minHeight: hud.bottomHeight }}>
                <Icon size={17} />{label}
              </button>
            ))}
          </div>
        ) : (
          <div className="mx-auto grid max-w-6xl grid-cols-5">
            {([
              ["menu", Beer, "Bàn của tôi"],
              ["bag", Backpack, "Túi đồ khách"],
              ["shop", ShoppingBasket, "Tạp hoá"],
              ["buddies", Phone, "Gọi bạn nhậu"],
            ] as const).map(([panelId, Icon, label]) => (
              <button key={panelId} type="button" aria-label={label}
                onClick={() => {
                  if (mode !== "customer") mutate((g) => { g.mode = "customer"; });
                  setGuestPanelRequest({ panel: panelId, nonce: Date.now() });
                  sfx("click");
                }}
                className="flex flex-col items-center justify-center gap-0 py-1 text-[9px] font-bold leading-tight text-[var(--dim)]" style={{ minHeight: hud.bottomHeight }}>
                <Icon size={17} />{label}
              </button>
            ))}
            <button type="button" aria-label="Hồ sơ khách quen" onClick={() => setGuestProfileOpen(true)}
              className="flex flex-col items-center justify-center gap-0 py-1 text-[9px] font-bold leading-tight text-[var(--dim)]" style={{ minHeight: hud.bottomHeight }}>
              <User size={17} />Hồ sơ khách
            </button>
          </div>
        )}
      </nav>
      {hud.edgeHandles}

      {lobbyOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 pb-safe sm:items-center"
          role="dialog" aria-modal="true" aria-label="Sảnh đổi vai chơi">
          <div className="px-panel anim-pop w-full max-w-lg p-5">
            <h2 className="text-lg font-black">Sảnh đổi vai</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              Mỗi vai có màn hình, túi đồ, ví tiền và nhiệm vụ riêng — không lẫn chức năng của vai kia.
              Đang chơi: <b className="text-amber-300">{mode === "owner" ? "Chủ quán" : mode === "social" ? "Khách bàn 8 ghế" : "Khách nhậu"}</b>.
            </p>
            <div className="mt-4 grid gap-2">
              <button type="button" disabled={mode === "owner"}
                className="px-btn flex items-center gap-3 bg-[#2b2016] px-4 py-3 text-left text-amber-50"
                onClick={() => {
                  mutate((g, msgs) => { g.mode = "owner"; msgs.push("Bạn vào vai chủ quán: quản lý quán, phục vụ, vật phẩm quán, loa/VIP/đồng phục."); });
                  setTab("map"); setLobbyOpen(false); sfx("bell");
                }}>
                <Store size={24} className="text-amber-400" />
                <span>
                  <span className="block font-extrabold">Chủ quán {mode === "owner" ? "(đang chơi)" : ""}</span>
                  <span className="block text-xs text-amber-100/70">Tiền quán {fmtMoney(game.money)} · phục vụ ca tối · vật phẩm & nhiệm vụ quán · quản lý loa/VIP/đồng phục</span>
                </span>
              </button>
              <button type="button"
                className="px-btn flex items-center gap-3 bg-[#241a10] px-4 py-2.5 text-left text-amber-50 ring-1 ring-amber-100/20"
                aria-label="Chọn cảnh quán cho vai chủ quán"
                onClick={() => {
                  if (mode !== "owner") {
                    mutate((g, msgs) => { g.mode = "owner"; msgs.push("Bạn vào vai chủ quán để chọn cảnh quán."); });
                  }
                  setLobbyOpen(false);
                  openOps("scene");
                  sfx("click");
                }}>
                <MapIcon size={22} className="text-amber-400" />
                <span>
                  <span className="block font-extrabold">Chọn cảnh quán (chủ quán)</span>
                  <span className="block text-xs text-amber-100/70">
                    Đang ở: {sceneStyleById(game.ownerOps?.sceneStyleId).name} · thuê vận hành {fmtMoney(sceneStyleById(game.ownerOps?.sceneStyleId).rentKPerDay)}/ngày · đã sở hữu {game.ownerOps?.ownedSceneIds?.length ?? 1}/33 cảnh (quay lại miễn phí)
                  </span>
                </span>
              </button>
              <button type="button" disabled={mode === "customer"}
                className="px-btn flex items-center gap-3 bg-[#2b2016] px-4 py-3 text-left text-amber-50"
                onClick={() => {
                  mutate((g, msgs) => { g.mode = "customer"; msgs.push("Bạn vào vai khách nhậu: ví khách, túi đồ khách, tạp hoá đối diện, gọi bạn tới, karaoke, phòng VIP."); });
                  setLobbyOpen(false); sfx("bell");
                }}>
                <Beer size={24} className="text-amber-400" />
                <span>
                  <span className="block font-extrabold">Khách nhậu {mode === "customer" ? "(đang chơi)" : ""}</span>
                  <span className="block text-xs text-amber-100/70">Ví khách {fmtMoney(game.customer?.wallet ?? 0)} · {game.customer?.loyalty ?? 0} loyalty · {guestTitle(game.customer?.loyalty ?? 0)}</span>
                </span>
              </button>
              <button type="button" disabled={mode === "social"}
                className="px-btn flex items-center gap-3 bg-[#2b2016] px-4 py-3 text-left text-amber-50"
                onClick={() => {
                  mutate((g, msgs) => { g.mode = "social"; msgs.push("Bàn 8 ghế: mời người chơi thật bằng mã bàn."); });
                  setLobbyOpen(false); sfx("bell");
                }}>
                <Users size={24} className="text-amber-400" />
                <span>
                  <span className="block font-extrabold">Bàn 8 ghế (người chơi thật) {mode === "social" ? "(đang chơi)" : ""}</span>
                  <span className="block text-xs text-amber-100/70">Mở bàn lấy mã mời, chọn ghế, chat, DÔ, gọi món đồng bộ</span>
                </span>
              </button>
            </div>
            <button type="button" className="px-btn mt-4 w-full bg-amber-600 px-4 py-3 text-[#2a1a05]" onClick={() => setLobbyOpen(false)}>
              Ở lại vai hiện tại
            </button>
          </div>
        </div>
      )}

      {guestProfileOpen && mode !== "owner" && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 pb-safe sm:items-center"
          role="dialog" aria-modal="true" aria-label="Hồ sơ khách quen">
          <div className="px-panel anim-pop max-h-[88dvh] w-full max-w-lg overflow-y-auto p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-black">Hồ sơ khách quen</h2>
                <p className="text-sm text-[var(--dim)]">
                  {game.character.name} · {guestTitle(game.customer?.loyalty ?? 0)} · {game.customer?.visits ?? 0} lượt ghé ·
                  chi tiêu {fmtMoney(game.customer?.spent ?? 0)}
                </p>
              </div>
              <button type="button" aria-label="Đóng hồ sơ khách" onClick={() => setGuestProfileOpen(false)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25">
                <X size={17} />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
              <div className="rounded-xl bg-black/30 p-2.5"><b className="block text-amber-300">{fmtMoney(game.customer?.wallet ?? 0)}</b>Ví khách</div>
              <div className="rounded-xl bg-black/30 p-2.5"><b className="block text-pink-300">{game.customer?.loyalty ?? 0}</b>Loyalty</div>
              <div className="rounded-xl bg-black/30 p-2.5"><b className="block text-sky-300">{Object.values(game.customer?.bag ?? {}).reduce((a, b) => a + b, 0)}</b>Đồ trong túi</div>
            </div>
            <h3 className="mt-4 text-sm font-extrabold text-amber-300">Chuyển tiền giữa hai ví (tại sảnh)</h3>
            <p className="mt-0.5 text-xs text-[var(--dim)]">Tiền quán {fmtMoney(game.money)} · ví khách {fmtMoney(game.customer?.wallet ?? 0)}. Hai ví tách riêng khi chơi từng vai.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[100, 300].map((amount) => (
                <button key={`in-${amount}`} type="button" className="px-btn bg-emerald-700 px-3 py-2 text-sm text-white"
                  aria-label={`Nạp ${amount}k từ tiền quán vào ví khách`}
                  onClick={() => {
                    if (game.money < amount) { setToasts([`Tiền quán chưa đủ ${fmtMoney(amount)}.`]); return; }
                    mutate((g, msgs) => {
                      g.money -= amount;
                      if (g.customer) {
                        g.customer.wallet += amount;
                        g.customer.walletHistory.unshift(`Ngày ${g.day}: Nạp ví khách +${fmtMoney(amount)} từ tiền quán`);
                      }
                      msgs.push(`Đã nạp ${fmtMoney(amount)} vào ví khách.`);
                    });
                    sfx("coin");
                  }}>
                  Nạp ví khách +{fmtMoney(amount)}
                </button>
              ))}
              {[100, 300].map((amount) => (
                <button key={`out-${amount}`} type="button" className="px-btn bg-[#3a2c1e] px-3 py-2 text-sm text-amber-50"
                  aria-label={`Chuyển ${amount}k từ ví khách về tiền quán`}
                  onClick={() => {
                    if ((game.customer?.wallet ?? 0) < amount) { setToasts([`Ví khách chưa đủ ${fmtMoney(amount)}.`]); return; }
                    mutate((g, msgs) => {
                      g.money += amount;
                      if (g.customer) {
                        g.customer.wallet -= amount;
                        g.customer.walletHistory.unshift(`Ngày ${g.day}: Chuyển về tiền quán -${fmtMoney(amount)}`);
                      }
                      msgs.push(`Đã chuyển ${fmtMoney(amount)} về tiền quán.`);
                    });
                    sfx("coin");
                  }}>
                  Về tiền quán {fmtMoney(amount)}
                </button>
              ))}
            </div>
            <label className="mt-4 block text-sm font-bold">Sinh nhật của bạn (ngày trong lịch game 1–30)
              <input type="number" min={0} max={30} aria-label="Ngày sinh nhật trong lịch game"
                value={game.customer?.birthdayDay ?? 0}
                onChange={(e) => mutate((g) => {
                  if (g.customer) g.customer.birthdayDay = Math.max(0, Math.min(30, Number(e.target.value) || 0));
                })}
                className="mt-1 w-28 rounded-xl bg-black/50 px-2.5 py-2 text-amber-50" />
              <span className="ml-2 text-xs font-semibold text-amber-100/65">Đúng ngày sinh nhật, quán tặng bánh mini.</span>
            </label>
            <h3 className="mt-4 text-sm font-extrabold text-amber-300">Bộ sưu tập khách quen</h3>
            <p className="mt-1 text-xs leading-relaxed text-amber-100/80">
              Công thức kỷ niệm: {(game.customer?.recipes ?? []).join(" · ") || "chưa có — gọi món để học dần"}.
              <br />Ảnh nhóm: {(game.customer?.photos ?? []).slice(0, 4).join(" · ") || "chưa có — mua máy ảnh ở tạp hoá, chụp cùng bạn nhậu"}.
            </p>
            {(game.customer?.walletHistory.length ?? 0) > 0 && (
              <>
                <h3 className="mt-4 text-sm font-extrabold text-amber-300">Lịch sử ví khách</h3>
                <ul className="mt-1 space-y-0.5 text-[11px] text-amber-100/75">
                  {game.customer?.walletHistory.slice(0, 8).map((line, i) => <li key={i}>• {line}</li>)}
                </ul>
              </>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="px-btn bg-amber-600 px-4 py-2.5 text-sm text-[#2a1a05]"
                onClick={() => { setGuestProfileOpen(false); setLobbyOpen(true); }}>
                Ra sảnh đổi vai
              </button>
              <button type="button" className="px-btn bg-red-900 px-4 py-2.5 text-sm text-red-100" onClick={() => void logout()}>
                Đăng xuất
              </button>
            </div>
          </div>
        </div>
      )}

      {dialogue && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/65 p-3 pb-safe" role="dialog" aria-modal="true" aria-label={dialogue.title}>
          <div className="px-panel anim-pop w-full max-w-2xl p-4">
            <div className="font-pixel text-[11px] text-amber-400">{dialogue.title}</div>
            <div className="mt-2 flex items-start gap-3">
              <SpeakerAvatar speaker={dialogue.lines[dialogue.idx]?.speaker ?? ""} character={game.character} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold text-sky-300">{dialogue.lines[dialogue.idx]?.speaker}</div>
                <p className="mt-1 min-h-14 text-base leading-relaxed">{dialogue.lines[dialogue.idx]?.text}</p>
              </div>
            </div>
            <button type="button" className="px-btn mt-3 w-full bg-amber-600 px-4 py-3 text-[#2a1a05]"
              onClick={() => {
                sfx("click");
                if (dialogue.idx + 1 < dialogue.lines.length) setDialogue({ ...dialogue, idx: dialogue.idx + 1 });
                else setDialogue(null);
              }}>
              {dialogue.idx + 1 < dialogue.lines.length ? "Tiếp" : "Đóng"}
            </button>
          </div>
        </div>
      )}
    </div>
    {ownerMusicDock}
    {globalMusicBar()}
    </>
  );
}

function HudStat({ icon, label, hideMobile = false }: { icon: React.ReactNode; label: string; hideMobile?: boolean }) {
  return (
    <span title={label} className={`${hideMobile ? "hidden lg:flex" : "flex"} h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-black/35 px-1.5 text-[11px] font-bold`}>
      {icon} {label}
    </span>
  );
}

/* ---------- Chọn miền & cảnh (4 miền × 50 cảnh) ---------- */
function RegionPicker({ game, level, onTravel, onSceneQuest }: {
  game: GameState;
  level: number;
  onTravel: (scene: Scene) => void;
  onSceneQuest: (scene: Scene) => void;
}) {
  const [regionId, setRegionId] = useState<RegionId>((game.regionId as RegionId) ?? "nam");
  const [query, setQuery] = useState("");
  const [onlyUnlocked, setOnlyUnlocked] = useState(false);
  const [pending, setPending] = useState<Scene | null>(null);
  const current = sceneById(game.sceneId);
  const visited = new Set(game.visitedScenes ?? []);
  const regionScenes = scenesByRegion(regionId);
  const shown = regionScenes.filter((s) => {
    if (onlyUnlocked && s.unlockLevel > level) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return s.place.toLowerCase().includes(q) || s.specialtyName.toLowerCase().includes(q);
  });
  const region = REGIONS.find((r) => r.id === regionId) ?? REGIONS[2]!;

  return (
    <section className="px-panel mt-3 p-4" aria-label="Chọn miền và cảnh quán">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-lg font-extrabold">
          <MapIcon size={20} className="text-amber-400" /> Map quán — 4 miền, 200 cảnh
        </h2>
        <span className="rounded-full bg-black/35 px-2.5 py-1 text-xs font-bold">
          Đang ở: {current.place} · đã ghé {visited.size}/200 cảnh
        </span>
        {game.customSceneActive && (
          <span className="rounded-full bg-yellow-400 px-2.5 py-1 text-xs font-black text-yellow-950">
            Cảnh VIP: {game.customSceneName || "Ảnh quán của bạn"}
          </span>
        )}
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1.5" role="group" aria-label="Chọn miền">
        {REGIONS.map((r) => {
          const scenes = scenesByRegion(r.id);
          const unlocked = scenes.filter((s) => s.unlockLevel <= level).length;
          const seen = scenes.filter((s) => visited.has(s.id)).length;
          return (
            <button key={r.id} type="button" aria-pressed={regionId === r.id}
              onClick={() => { setRegionId(r.id); setPending(null); }}
              className={`px-btn px-2 py-2 text-center ${regionId === r.id ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>
              <span className="block text-sm font-extrabold">{r.name}</span>
              <span className="block text-[10px] font-semibold opacity-80">50 cảnh · mở {unlocked} · đã ghé {seen}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-[var(--dim)]">{region.tagline}. Mỗi cảnh đổi bảng màu, phông nền 3D, món đặc sản và sự kiện riêng.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="flex min-w-52 flex-1 items-center gap-2 rounded-xl border border-amber-100/20 bg-black/35 px-3 py-2">
          <Search size={16} className="shrink-0 text-amber-100/60" />
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            aria-label="Tìm cảnh theo địa điểm hoặc món đặc sản"
            placeholder="Tìm cảnh: Hội An, chợ nổi, lẩu mắm…"
            className="w-full bg-transparent text-sm text-amber-50 outline-none placeholder:text-amber-100/40" />
        </label>
        <button type="button" aria-pressed={onlyUnlocked} onClick={() => setOnlyUnlocked((v) => !v)}
          className={`px-btn px-3 py-2 text-sm ${onlyUnlocked ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>
          Chỉ cảnh đã mở
        </button>
      </div>

      {pending && (
        <div className="anim-pop mt-3 rounded-xl border border-amber-300/40 bg-amber-600/10 p-3">
          <div className="flex flex-wrap items-start gap-3">
            <DishImage dishId={pending.specialtyDishId} className="h-16 w-20 rounded-lg" />
            <div className="min-w-52 flex-1">
              <div className="font-extrabold">{pending.name}</div>
              <p className="text-sm text-[var(--dim)]">
                {pending.timeOfDay} · {pending.ambience} · {pending.weather}. Đặc sản: <b className="text-amber-300">{pending.specialtyName}</b>.
                {" "}{pending.eventFlavor}.
              </p>
              <p className="mt-1 text-xs text-[var(--dim)]">
                Nhiệm vụ cảnh: {pending.questHook} — thưởng {fmtMoney(pending.questMoney)} + {pending.questXp} XP (mỗi ngày một lần, 15 năng lượng).
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {pending.id === current.id && !game.customSceneActive ? (
              <span className="rounded-lg bg-emerald-600/25 px-3 py-2 text-sm font-bold text-emerald-300">Bạn đang ở cảnh này</span>
            ) : (
              <button type="button" className="px-btn flex items-center gap-2 bg-amber-600 px-4 py-2.5 text-sm text-[#2a1a05]"
                onClick={() => { onTravel(pending); setPending(null); }}>
                <MapPin size={16} /> Di chuyển tới đây ({pending.regionId === game.regionId ? 5 : 15} năng lượng)
              </button>
            )}
            <button type="button" className="px-btn bg-[#3a2c1e] px-4 py-2.5 text-sm text-amber-50"
              disabled={pending.id !== current.id}
              onClick={() => onSceneQuest(pending)}>
              {pending.id === current.id ? "Làm nhiệm vụ cảnh" : "Tới cảnh này để làm nhiệm vụ"}
            </button>
            <button type="button" className="px-btn bg-black/35 px-4 py-2.5 text-sm text-amber-100/80"
              onClick={() => setPending(null)}>
              Đóng
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 grid max-h-96 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4" role="list" aria-label={`Danh sách cảnh ${region.name}`}>
        {shown.map((s) => {
          const locked = s.unlockLevel > level;
          const isCurrent = s.id === current.id;
          return (
            <button key={s.id} type="button" role="listitem" disabled={locked}
              aria-label={locked ? `${s.place}, mở ở Level ${s.unlockLevel}` : `${s.place}, đặc sản ${s.specialtyName}${isCurrent ? ", đang ở đây" : ""}`}
              onClick={() => setPending(s)}
              className={`px-btn overflow-hidden text-left ${isCurrent ? "bg-amber-600 text-[#2a1a05]" : "bg-[#2b2016] text-amber-50"}`}>
              <span className="relative block">
                <DishImage dishId={s.specialtyDishId} className="h-14 w-full" />
                <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-black text-amber-100">
                  #{s.index + 1}
                </span>
                {locked && (
                  <span className="absolute inset-0 flex items-center justify-center gap-1 bg-black/60 text-xs font-bold text-amber-100">
                    <Lock size={14} /> Lv{s.unlockLevel}
                  </span>
                )}
                {visited.has(s.id) && !locked && (
                  <span className="absolute right-1.5 top-1.5 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-black text-white">Đã ghé</span>
                )}
              </span>
              <span className="block px-2 py-1.5">
                <span className="block truncate text-xs font-bold leading-tight">{s.place}</span>
                <span className={`block truncate text-[10px] ${isCurrent ? "text-[#2a1a05]/70" : "text-amber-100/55"}`}>
                  {s.specialtyName} · {s.timeOfDay}
                </span>
              </span>
            </button>
          );
        })}
        {shown.length === 0 && (
          <p className="col-span-full py-6 text-center text-sm text-[var(--dim)]">
            Không tìm thấy cảnh phù hợp. Thử từ khóa khác hoặc tắt lọc “chỉ cảnh đã mở”.
          </p>
        )}
      </div>
    </section>
  );
}

/* ---------- Vật phẩm ---------- */
function ItemsTab({ game, level, filter, setFilter, onBuy, onToggleEquip }: {
  game: GameState; level: number; filter: string; setFilter: (f: string) => void;
  onBuy: (item: Item) => void; onToggleEquip: (item: Item) => void;
}) {
  const rarities = ["Tất cả", "Thường", "Khá", "Hiếm", "Anh hùng", "Huyền thoại"];
  const shown = ITEMS.filter((i) => filter === "Tất cả" || i.rarity === filter);
  return (
    <section aria-label="Kho vật phẩm">
      <h2 className="flex items-center gap-2 text-lg font-extrabold">
        <Backpack size={20} className="text-amber-400" /> Vật phẩm từ quán cóc đến đế chế
      </h2>
      <p className="mt-1 text-sm text-[var(--dim)]">
        Đã sở hữu {game.owned.length}/{ITEMS.length} · đang trang bị {game.equipped.length} · tiền {fmtMoney(game.money)}.
        Vật phẩm cấp cao mở theo hành trình Lv1–99.
      </p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Lọc theo độ hiếm">
        {rarities.map((r) => (
          <button key={r} type="button" aria-pressed={filter === r} onClick={() => setFilter(r)}
            className={`px-btn px-3 py-1.5 text-sm ${filter === r ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>
            {r}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((item) => {
          const owned = game.owned.includes(item.id);
          const equipped = game.equipped.includes(item.id);
          const locked = item.reqLevel > level;
          const Icon = ITEM_ICONS[item.id] ?? Package;
          return (
            <article key={item.id} className="px-panel p-3" style={{ borderColor: RARITY_COLOR[item.rarity] }}>
              <div className="flex items-start gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-black/35 text-amber-300" aria-hidden="true">
                  <Icon size={24} />
                </span>
                <div className="min-w-0">
                  <h3 className="font-bold leading-tight">{item.name}</h3>
                  <p className="text-xs font-bold" style={{ color: RARITY_COLOR[item.rarity] }}>
                    {item.rarity} · Lv{item.reqLevel}
                  </p>
                  <p className="text-sm text-emerald-400">{item.effect}</p>
                  <p className="text-xs text-[var(--dim)]">Nguồn: {item.source}</p>
                </div>
              </div>
              <div className="mt-2">
                {owned ? (
                  <button type="button" aria-pressed={equipped} onClick={() => onToggleEquip(item)}
                    className={`px-btn w-full px-3 py-2 text-sm ${equipped ? "bg-emerald-600 text-white" : "bg-[#3a2c1e] text-amber-50"}`}>
                    {equipped ? "Đang trang bị (bấm để tháo)" : "Trang bị"}
                  </button>
                ) : item.price !== null && !locked ? (
                  <button type="button" onClick={() => onBuy(item)} disabled={game.money < item.price}
                    className="px-btn w-full bg-amber-600 px-3 py-2 text-sm text-[#2a1a05]">
                    Mua {fmtMoney(item.price)}{game.money < item.price ? " (chưa đủ tiền)" : ""}
                  </button>
                ) : (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl bg-black/30 px-3 py-2 text-center text-sm text-[var(--dim)]">
                    {locked ? <><Lock size={14} /> Mở ở Level {item.reqLevel}</> : item.source}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- Nhiệm vụ + lộ trình Lv99 ---------- */
function QuestsTab({ game, level, bonus }: {
  game: GameState; level: number; bonus: Record<StatKey, number>;
}) {
  const nextQuest = QUESTS.find((q) => !game.questsDone.includes(q.id));
  const currentTierIdx = tierIndexForLevel(level);
  return (
    <section aria-label="Nhiệm vụ và lộ trình">
      <h2 className="flex items-center gap-2 text-lg font-extrabold">
        <Target size={20} className="text-amber-400" /> Lộ trình quán cóc → chuỗi nhà hàng (Lv1–99)
      </h2>
      <p className="mt-1 text-sm text-[var(--dim)]">
        Đang ở Lv{level} — {tierForLevel(level).name}. Đã xong {game.questsDone.length}/{QUESTS.length} nhiệm vụ ·
        phục vụ tổng {game.stats.served} món · {game.stats.shifts} ca tối · ghé quán vai khách {game.customer?.visits ?? 0} lượt.
      </p>
      <ol className="mt-3 space-y-2">
        {TIERS.map((tier, i) => {
          const isCurrent = i === currentTierIdx;
          const passed = level > tier.maxLevel;
          const progress = isCurrent
            ? Math.min(100, ((level - tier.minLevel + 1) / (tier.maxLevel - tier.minLevel + 1)) * 100)
            : passed ? 100 : 0;
          return (
            <li key={tier.name}
              className={`px-panel p-3 ${isCurrent ? "outline outline-2 outline-amber-400" : ""} ${!passed && !isCurrent ? "opacity-65" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl font-black ${isCurrent ? "bg-amber-600 text-[#2a1a05]" : "bg-black/35 text-amber-200"}`}>
                  {i + 1}
                </span>
                <div className="min-w-52 flex-1">
                  <div className="font-extrabold">
                    Lv{tier.minLevel}–{tier.maxLevel}: {tier.name}
                    {isCurrent && <span className="ml-2 rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-black text-[#2a1a05]">ĐANG Ở ĐÂY</span>}
                    {passed && <span className="ml-2 text-xs font-bold text-emerald-400">Đã qua</span>}
                  </div>
                  <div className="text-sm text-[var(--dim)]">{tier.desc}</div>
                  <div className="mt-0.5 text-xs text-amber-100/70">
                    Bàn +{tier.extraTables} · nhân viên {tier.staff} · giá x{tier.priceMul.toFixed(2)}
                    {tier.branchIncome > 0 ? ` · thu nhập chi nhánh ${fmtMoney(tier.branchIncome)}/đêm` : ""}
                  </div>
                </div>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/45">
                <div className="h-full bg-amber-600 transition-all" style={{ width: `${progress}%` }} />
              </div>
              {(isCurrent || passed) && <p className="mt-2 text-sm italic text-amber-100/80">{tier.story}</p>}
            </li>
          );
        })}
      </ol>

      <h3 className="mt-5 text-base font-extrabold">Nhiệm vụ</h3>
      <ol className="mt-2 space-y-2">
        {QUESTS.map((q, i) => {
          const done = game.questsDone.includes(q.id);
          const isNext = nextQuest?.id === q.id;
          return (
            <li key={q.id} className={`px-panel flex gap-3 p-3 ${done ? "opacity-70" : ""} ${isNext ? "outline outline-2 outline-amber-400" : ""}`}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${done ? "bg-emerald-600/30 text-emerald-300" : isNext ? "bg-amber-600 text-[#2a1a05]" : "bg-black/35 text-amber-100/60"}`}>
                {done ? <Sparkles size={16} /> : isNext ? <Target size={16} /> : <Lock size={15} />}
              </span>
              <div>
                <div className="font-bold">{i + 1}. {q.title} {isNext && <span className="text-xs text-amber-400">(đang làm)</span>}</div>
                <div className="text-sm text-[var(--dim)]">{q.desc}</div>
                <div className="text-xs font-semibold text-emerald-400">Thưởng: {q.reward}</div>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="px-panel mt-4 p-4 text-sm">
        <h3 className="font-bold">Chỉ số trang bị + nhân viên hiện tại</h3>
        <p className="mt-1 text-[var(--dim)]">
          Tốc độ +{bonus.speed}% · Nấu +{bonus.cook}% · Kiên nhẫn +{bonus.patience}% · Boa +{bonus.tip}% ·
          Không khí +{bonus.atmosphere}% · Uy tín +{bonus.rep}% · Văn minh +{bonus.civil}% · Khách +{bonus.customers}%
        </p>
      </div>
    </section>
  );
}

/* ---------- Hồ sơ, VIP ảnh cảnh, vận hành ---------- */
function fileToCompressedBase64(file: File): Promise<{ dataBase64: string; contentType: "image/jpeg" }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxSide = 1280;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) { reject(new Error("Không xử lý được ảnh")); return; }
      ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      resolve({ dataBase64: dataUrl.split(",")[1] ?? "", contentType: "image/jpeg" });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Ảnh hỏng hoặc không đọc được")); };
    img.src = url;
  });
}

function ProfileTab(props: {
  game: GameState; username: string | null; level: number; saveStatus: string;
  music: boolean; musicSource: "builtin" | "youtube"; onOpenMusic: () => void;
  sfxEnabled: boolean; token: string | null;
  serverVip: boolean; role: "user" | "admin" | null; onOpenAdmin?: () => void;
  vipTier: VipPlanId; vipUntil: string | null; vipCapacity: number;
  onTrayCapacity: (capacity: number) => void;
  photoUrls: Array<string | null>; setPhotoUrls: (urls: Array<string | null>) => void;
  mutate: (fn: (g: GameState, msgs: string[]) => void) => void;
  setToasts: (msgs: string[]) => void;
  onToggleMusic: () => void; onToggleSfx: () => void; onSaveNow: () => void;
  onLogout: () => void; confirmReset: boolean; setConfirmReset: (v: boolean) => void;
  onReset: () => void;
}) {
  const { game, level } = props;
  const vip = isVip(game, props.serverVip);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [securityNotice, setSecurityNotice] = useState("");
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [sceneName, setSceneName] = useState(game.customSceneName ?? "");
  const statusQuery = useQuery({
    queryKey: ["community-status"],
    queryFn: () => api.getCommunityStatus({}),
    refetchInterval: 60_000,
  });
  const slotLabels = ["Trái", "Giữa", "Phải"];

  const onPickPhoto = async (slot: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      props.setToasts(["Chỉ nhận ảnh JPG, PNG hoặc WebP."]);
      return;
    }
    if (file.size > 12_000_000) {
      props.setToasts(["Ảnh gốc quá lớn (tối đa 12MB). Chọn ảnh nhỏ hơn nhé."]);
      return;
    }
    if (!consent) {
      props.setToasts(["Hãy tick xác nhận bạn có quyền dùng ảnh trước khi tải lên."]);
      return;
    }
    if (!props.token) return;
    setUploadingSlot(slot);
    try {
      const { dataBase64, contentType } = await fileToCompressedBase64(file);
      const r = await api.saveVipPhoto({ token: props.token, slot, dataBase64, contentType });
      if (r.ok && r.url) {
        const next = [...props.photoUrls];
        next[slot] = r.url;
        props.setPhotoUrls(next);
        props.setToasts([`Đã lưu ảnh cảnh VIP vị trí ${slotLabels[slot]}. Ảnh riêng tư theo tài khoản của bạn.`]);
        sfx("coin");
      } else {
        props.setToasts([r.error ?? "Tải ảnh thất bại."]);
      }
    } catch (err) {
      props.setToasts([err instanceof Error ? err.message : "Không xử lý được ảnh."]);
    } finally {
      setUploadingSlot(null);
    }
  };

  const movePhoto = async (slot: number, dir: -1 | 1) => {
    const target = slot + dir;
    if (target < 0 || target > 2 || !props.token) return;
    // đổi vị trí bằng cách tải lại bytes qua URL hiện tại
    const urls = [...props.photoUrls];
    const a = urls[slot] ?? null;
    const b = urls[target] ?? null;
    if (!a && !b) return;
    setUploadingSlot(slot);
    try {
      const swap = async (url: string | null, dest: number) => {
        if (!url) {
          await api.deleteVipPhoto({ token: props.token ?? "", slot: dest });
          return null;
        }
        const blob = await (await fetch(url)).blob();
        const file = new File([blob], "photo.jpg", { type: blob.type || "image/jpeg" });
        const { dataBase64, contentType } = await fileToCompressedBase64(file);
        const r = await api.saveVipPhoto({ token: props.token ?? "", slot: dest, dataBase64, contentType });
        return r.url;
      };
      const newTarget = await swap(a, target);
      const newSlot = await swap(b, slot);
      urls[slot] = newSlot;
      urls[target] = newTarget;
      props.setPhotoUrls(urls);
      props.setToasts(["Đã đổi vị trí ảnh cảnh VIP."]);
    } catch {
      props.setToasts(["Không đổi được vị trí ảnh, thử lại nhé."]);
    } finally {
      setUploadingSlot(null);
    }
  };

  const deletePhoto = async (slot: number) => {
    if (!props.token) return;
    try {
      await api.deleteVipPhoto({ token: props.token, slot });
      const next = [...props.photoUrls];
      next[slot] = null;
      props.setPhotoUrls(next);
      props.setToasts([`Đã xóa ảnh vị trí ${slotLabels[slot]}.`]);
    } catch {
      props.setToasts(["Xóa ảnh thất bại."]);
    }
  };

  const status = statusQuery.data;

  return (
    <section className="space-y-3" aria-label="Hồ sơ và cài đặt">
      <div className="px-panel p-4">
        <div className="flex flex-wrap items-center gap-4">
          <CharacterAvatar character={game.character} size={56} />
          <div>
            <h2 className="flex items-center gap-2 text-xl font-extrabold">
              {game.character.name}
              {vip && <span className="rounded-full bg-yellow-400 px-2 py-0.5 text-[11px] font-black text-yellow-950">VIP</span>}
            </h2>
            <p className="text-sm text-[var(--dim)]">
              {game.character.gender === "nam" ? "Nam" : "Nữ"} · 27 tuổi · quê {HOMETOWNS.find((h) => h.id === game.character.hometown)?.name}
            </p>
            <p className="text-sm text-[var(--dim)]">
              Tài khoản: {props.username} · Level {level}/99 · {tierForLevel(level).name} · Ngày {game.day}
            </p>
            <p className="text-xs text-[var(--dim)]">{props.saveStatus}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button type="button" className="px-btn flex items-center justify-center gap-2 bg-[#3a2c1e] px-3 py-2.5 text-amber-50" onClick={props.onToggleMusic}>
            <Music size={17} /> Nhạc quán ({props.musicSource === "youtube" ? "YouTube" : "lo-fi có sẵn"}): {props.music ? "Bật" : "Tắt"}
          </button>
          <button type="button" className="px-btn flex items-center justify-center gap-2 bg-red-600 px-3 py-2.5 text-white" onClick={props.onOpenMusic}>
            <Music size={17} /> Chọn playlist nhạc YouTube cho quán
          </button>
          <button type="button" className="px-btn flex items-center justify-center gap-2 bg-[#3a2c1e] px-3 py-2.5 text-amber-50" onClick={props.onToggleSfx}>
            <Volume2 size={17} /> Hiệu ứng âm thanh: {props.sfxEnabled ? "Bật" : "Tắt"}
          </button>
          <button type="button" className="px-btn bg-emerald-700 px-3 py-2.5 text-white" onClick={props.onSaveNow}>
            Lưu tiến trình ngay
          </button>
          <button type="button" className="px-btn bg-[#5b3a29] px-3 py-2.5 text-amber-50" onClick={props.onLogout}>
            Đăng xuất
          </button>
        </div>
      </div>

      {(() => {
        const plan = vipPlanOf(props.vipTier);
        const band = OWNER_ROADMAP.find((b) => level >= b.minLevel && level <= b.maxLevel) ?? OWNER_ROADMAP[0]!;
        const nextBand = OWNER_ROADMAP[OWNER_ROADMAP.indexOf(band) + 1];
        const itemBonus = bonusOf(game);
        const cookTotal = Math.min(60, levelSpeedBonus(level) + itemBonus.cook + plan.cook);
        const serveTotal = Math.min(80, levelSpeedBonus(level) + itemBonus.speed + plan.serve);
        const daysLeft = props.vipUntil
          ? Math.max(0, Math.ceil((new Date(props.vipUntil).getTime() - Date.now()) / 86400000))
          : null;
        return (
          <div className="px-panel p-4" aria-label="Cấp chủ quán và VIP">
            <h3 className="flex items-center gap-2 font-extrabold">
              <Crown size={18} className="text-amber-400" /> Cấp chủ quán &amp; VIP
            </h3>
            <p className="mt-1 text-sm text-[var(--dim)]">
              Lv{level}/99 · {band.name} ({band.tables}) · bonus tốc độ nền +{levelSpeedBonus(level)}%
              {nextBand ? ` · mốc tiếp theo Lv${nextBand.minLevel} ${nextBand.name} (tới +${nextBand.maxBonus}%)` : " · đã đạt huyền thoại Lv99"}
              . Miễn phí vẫn lên được Lv99, mở mọi món/bản đồ/phòng VIP/cốt truyện.
            </p>
            <p className="mt-1 text-sm font-semibold text-amber-100/85">
              Hạng hiện tại: {plan.name}
              {plan.id !== "free" && (daysLeft !== null ? ` · còn ${daysLeft} ngày` : " · không hạn")}
              {" "}· khay {props.vipCapacity} phần · bếp {baseStoves(level) + plan.extraStoves}
            </p>
            <p className="mt-1 text-xs text-amber-100/70">
              ⚡ Giảm thời gian nấu {Math.round(cookTotal)}% (cấp +{levelSpeedBonus(level)}% · vật phẩm/nhân viên +{itemBonus.cook}% · {plan.name} +{plan.cook}%, trần 60%)
              {" "}· phục vụ +{Math.round(serveTotal)}% (trần 80%) · kiên nhẫn +{itemBonus.patience + plan.patience}% · boa +{itemBonus.tip + plan.tip}%
            </p>
            <div className="mt-3">
              <div className="text-sm font-bold">Chọn sức chứa khay ({plan.name}: {plan.trayChoices.join(" hoặc ")} phần)</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Chọn sức chứa khay">
                {[3, 4, 5, 6, 8, 10].map((cap) => {
                  const allowed = plan.trayChoices.includes(cap);
                  return (
                    <button key={cap} type="button" disabled={!allowed}
                      aria-pressed={props.vipCapacity === cap}
                      aria-label={allowed ? `Chọn khay ${cap} phần` : `Khay ${cap} phần — cần hạng VIP cao hơn`}
                      onClick={() => props.onTrayCapacity(cap)}
                      className={`rounded-full px-3 py-2 text-xs font-black ${
                        props.vipCapacity === cap
                          ? "bg-amber-600 text-[#2a1a05]"
                          : allowed
                            ? "bg-black/50 text-amber-50 ring-1 ring-amber-100/30"
                            : "bg-black/30 text-amber-100/35 ring-1 ring-amber-100/10"}`}>
                      {allowed ? `${cap} phần` : `🔒 ${cap}`}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-xs text-[var(--dim)]">
                Đổi sức chứa không xóa món đang trên khay. VIP hết hạn/hạ hạng: khay về mức cho phép
                (miễn phí 3 phần), món cũ vẫn giữ, chỉ không thêm món mới khi đang vượt sức chứa.
              </p>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {VIP_PLANS.map((p) => (
                <div key={p.id}
                  className={`rounded-2xl bg-black/30 p-3 ${p.id === plan.id ? "ring-2 ring-amber-400" : "ring-1 ring-amber-100/15"}`}>
                  <div className="flex items-center gap-2 font-extrabold">
                    {p.name}
                    {p.id === plan.id && <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-black text-[#2a1a05]">ĐANG DÙNG</span>}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-amber-100/75">{p.perks}</p>
                </div>
              ))}
            </div>
            <details className="mt-3 rounded-2xl bg-black/30 ring-1 ring-amber-100/15">
              <summary className="cursor-pointer px-3 py-2.5 text-sm font-extrabold">Lộ trình cấp chủ quán Lv1–99</summary>
              <ol className="space-y-1.5 px-3 pb-3 text-xs">
                {OWNER_ROADMAP.map((b) => (
                  <li key={b.minLevel} className={b === band ? "font-black text-amber-300" : "text-amber-100/75"}>
                    Lv{b.minLevel}–{b.maxLevel} {b.name} · {b.tables} · {b.unlocks} · bonus tới +{b.maxBonus}%
                    {b === band ? " ← đang ở đây" : ""}
                  </li>
                ))}
              </ol>
            </details>
            <p className="mt-2 text-xs text-[var(--dim)]">
              VIP hiện do Admin cấp/nạp trong game, chưa thanh toán tiền thật. Muốn nâng hạng, liên hệ Admin của quán.
            </p>
          </div>
        );
      })()}

      {props.role === "admin" && props.onOpenAdmin && (
        <button type="button" onClick={props.onOpenAdmin}
          className="px-btn flex w-full items-center justify-center gap-2 bg-purple-600 px-4 py-3.5 text-white">
          <Shield size={19} /> Mở bảng điều khiển admin
        </button>
      )}

      <div className="px-panel p-4" aria-label="Bảo mật tài khoản">
        <h3 className="flex items-center gap-2 font-extrabold">
          <Lock size={18} className="text-amber-400" /> Bảo mật tài khoản
        </h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Nhớ đăng nhập giữ phiên 30 ngày trên thiết bị này (không lưu mật khẩu).
          Đăng xuất hoặc bấm "Quên tài khoản trên thiết bị này" sẽ hủy phiên và xóa tên đã nhớ.
          Đổi mật khẩu định kỳ và tạo mã khôi phục để tự đặt lại mật khẩu khi quên.
          Mã khôi phục hiện một lần, dùng một lần, hạn 180 ngày — hãy lưu ở nơi an toàn.
          Tài khoản test cũ chưa có mã thì tạo tại đây sau khi đăng nhập.
        </p>
        {securityNotice && (
          <p role="status" className="mt-2 rounded-xl bg-black/40 px-3 py-2 text-sm font-semibold text-amber-100">{securityNotice}</p>
        )}
        {recoveryCode && (
          <div className="anim-pop mt-2 rounded-2xl border border-emerald-300/40 bg-emerald-950/50 p-3">
            <div className="text-sm font-bold text-emerald-100">
              Mã khôi phục mới của bạn (chỉ hiện lần này, mã cũ đã bị hủy):
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="rounded-xl bg-black/60 px-4 py-2.5 font-mono text-lg font-black tracking-widest text-emerald-200">
                {recoveryCode}
              </code>
              <button type="button" aria-label="Sao chép mã khôi phục"
                onClick={() => void navigator.clipboard?.writeText(recoveryCode)
                  .then(() => setSecurityNotice("Đã sao chép mã khôi phục. Lưu mã ở nơi an toàn nhé."))
                  .catch(() => setSecurityNotice("Không sao chép tự động được, hãy ghi lại mã thủ công."))}
                className="px-btn bg-emerald-600 px-3 py-2.5 text-sm text-white">
                Sao chép mã
              </button>
              <button type="button" onClick={() => setRecoveryCode(null)}
                className="px-btn bg-[#3a2c1e] px-3 py-2.5 text-sm text-amber-50">
                Tôi đã lưu mã
              </button>
            </div>
          </div>
        )}
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <div>
            <label htmlFor="profile-current-password" className="text-sm font-bold">Mật khẩu hiện tại</label>
            <input id="profile-current-password" {...FIELDS.changePassword.currentPassword} type="password" autoComplete="current-password"
              value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
          </div>
          <div>
            <label htmlFor="profile-new-password" className="text-sm font-bold">Mật khẩu mới</label>
            <input id="profile-new-password" {...FIELDS.changePassword.newPassword} type="password" autoComplete="new-password"
              value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Ít nhất 6 ký tự"
              className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
          </div>
          <div>
            <label htmlFor="profile-confirm-password" className="text-sm font-bold">Nhập lại mật khẩu mới</label>
            <input id="profile-confirm-password" type="password" autoComplete="new-password"
              value={confirmNewPassword} onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50" />
          </div>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button type="button" disabled={securityBusy}
            className="px-btn bg-amber-600 px-4 py-3 text-[#2a1a05]"
            onClick={() => void (async () => {
              if (!props.token) return;
              if (!currentPassword) { setSecurityNotice("Nhập mật khẩu hiện tại trước nhé."); return; }
              if (newPassword.length < 6) { setSecurityNotice("Mật khẩu mới cần ít nhất 6 ký tự."); return; }
              if (newPassword !== confirmNewPassword) { setSecurityNotice("Mật khẩu mới nhập lại chưa khớp."); return; }
              setSecurityBusy(true);
              try {
                const r = await api.changePassword({ token: props.token, currentPassword, newPassword });
                setSecurityNotice(r.ok
                  ? "Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất."
                  : (r.error ?? "Chưa đổi được mật khẩu."));
                if (r.ok) { setCurrentPassword(""); setNewPassword(""); setConfirmNewPassword(""); }
              } catch { setSecurityNotice("Có lỗi khi đổi mật khẩu."); }
              finally { setSecurityBusy(false); }
            })()}>
            Đổi mật khẩu
          </button>
          <button type="button" disabled={securityBusy}
            className="px-btn bg-sky-700 px-4 py-3 text-white"
            onClick={() => void (async () => {
              if (!props.token) return;
              if (!currentPassword) { setSecurityNotice("Nhập mật khẩu hiện tại để tạo mã khôi phục nhé."); return; }
              setSecurityBusy(true);
              try {
                const r = await api.generateRecoveryCode({ token: props.token, currentPassword });
                if (r.ok && r.recoveryCode) {
                  setRecoveryCode(r.recoveryCode);
                  setSecurityNotice("Đã tạo mã khôi phục mới. Hãy lưu mã ngay, mã sẽ không hiện lại.");
                } else setSecurityNotice(r.error ?? "Chưa tạo được mã khôi phục.");
              } catch { setSecurityNotice("Có lỗi khi tạo mã khôi phục."); }
              finally { setSecurityBusy(false); }
            })()}>
            Tạo mã khôi phục mới
          </button>
        </div>
        <button type="button"
          aria-label="Quên tài khoản trên thiết bị này và đăng xuất"
          onClick={props.onLogout}
          className="px-btn mt-2 w-full bg-red-900 px-4 py-3 text-red-100">
          Quên tài khoản trên thiết bị này (đăng xuất)
        </button>
      </div>

      <div className="px-panel p-4" aria-label="Cảnh VIP bằng ảnh quán">
        <h3 className="flex items-center gap-2 font-extrabold">
          <Crown size={19} className="text-yellow-400" /> Cảnh VIP — 3 tấm hình quán của bạn
        </h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {vip
            ? "Bạn đang có VIP: tải tối đa 3 ảnh quán (trái/giữa/phải) làm phông cảnh 3D. Ảnh nén tự động, lưu riêng theo tài khoản, không chia sẻ công khai."
            : "VIP do quản trị viên cấp và máy chủ xác nhận. Đạt Lv20 hoặc uy tín 60 là mốc đẹp để liên hệ admin xét cấp VIP; người chơi không tự bật VIP được."}
        </p>
        {vip && (
          <>
            <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-xl bg-black/30 px-3 py-2.5 text-sm">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                Tôi xác nhận đây là ảnh tôi có quyền sử dụng, không chứa nội dung vi phạm pháp luật/thuần phong mỹ tục.
                Ảnh chỉ dùng làm cảnh riêng trong game của tôi ở bản test local.
              </span>
            </label>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[0, 1, 2].map((slot) => {
                const url = props.photoUrls[slot];
                return (
                  <div key={slot} className="rounded-xl border border-amber-100/20 bg-black/30 p-2">
                    <div className="mb-1.5 text-center text-xs font-extrabold text-amber-300">
                      Panel {slotLabels[slot]}
                    </div>
                    {url ? (
                      <img src={url} alt={`Ảnh cảnh VIP vị trí ${slotLabels[slot]}`}
                        className="h-24 w-full rounded-lg object-cover" />
                    ) : (
                      <div className="flex h-24 items-center justify-center rounded-lg bg-black/40 text-amber-100/40">
                        <ImagePlus size={26} />
                      </div>
                    )}
                    <label className={`px-btn mt-2 flex cursor-pointer items-center justify-center gap-1 px-2 py-2 text-xs ${consent ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-100/60"}`}>
                      <ImagePlus size={14} />
                      {uploadingSlot === slot ? "Đang tải…" : url ? "Thay ảnh" : "Tải ảnh"}
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
                        aria-label={`Tải ảnh cảnh VIP vị trí ${slotLabels[slot]}`}
                        onChange={(e) => void onPickPhoto(slot, e)} />
                    </label>
                    {url && (
                      <div className="mt-1.5 grid grid-cols-3 gap-1">
                        <button type="button" aria-label={`Chuyển ảnh ${slotLabels[slot]} sang trái`}
                          disabled={slot === 0} onClick={() => void movePhoto(slot, -1)}
                          className="rounded-lg bg-black/40 py-1.5 text-xs font-bold disabled:opacity-35">←</button>
                        <button type="button" aria-label={`Xóa ảnh ${slotLabels[slot]}`}
                          onClick={() => void deletePhoto(slot)}
                          className="flex items-center justify-center rounded-lg bg-red-900/60 py-1.5 text-xs font-bold text-red-200">
                          <Trash2 size={13} />
                        </button>
                        <button type="button" aria-label={`Chuyển ảnh ${slotLabels[slot]} sang phải`}
                          disabled={slot === 2} onClick={() => void movePhoto(slot, 1)}
                          className="rounded-lg bg-black/40 py-1.5 text-xs font-bold disabled:opacity-35">→</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="flex min-w-52 flex-1 items-center gap-2 rounded-xl border border-amber-100/20 bg-black/35 px-3 py-2">
                <span className="text-sm font-bold">Tên cảnh</span>
                <input value={sceneName} maxLength={40} onChange={(e) => setSceneName(e.target.value)}
                  aria-label="Tên cảnh VIP tùy chỉnh"
                  placeholder="vd: Quán nhà mình ở quê"
                  className="w-full bg-transparent text-sm text-amber-50 outline-none placeholder:text-amber-100/40" />
              </label>
              <button type="button" disabled={!props.photoUrls.some(Boolean)}
                className="px-btn bg-yellow-400 px-4 py-2.5 text-sm font-black text-yellow-950"
                onClick={() => props.mutate((g, msgs) => {
                  g.customSceneName = sceneName.trim() || "Ảnh quán của bạn";
                  g.customSceneActive = true;
                  msgs.push(`Đã áp dụng cảnh VIP “${g.customSceneName}” vào quán 3D. Vào ca tối hoặc vai khách để xem.`);
                })}>
                Áp dụng cảnh VIP
              </button>
              {game.customSceneActive && (
                <button type="button" className="px-btn bg-[#3a2c1e] px-4 py-2.5 text-sm text-amber-50"
                  onClick={() => props.mutate((g, msgs) => {
                    g.customSceneActive = false;
                    msgs.push("Đã quay về cảnh vùng miền có sẵn.");
                  })}>
                  Về cảnh có sẵn
                </button>
              )}
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">
              Ảnh được nén còn tối đa 1280px phía trình duyệt trước khi lưu theo tài khoản.
              Nếu ảnh hỏng, panel trống nhưng camera và gameplay vẫn bình thường.
            </p>
          </>
        )}
      </div>

      <div className="px-panel p-4" aria-label="Vận hành cộng đồng">
        <h3 className="flex items-center gap-2 font-extrabold">
          <Users size={18} className="text-amber-400" /> Cộng đồng & vận hành (test local)
        </h3>
        {status ? (
          <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div className="rounded-xl bg-black/30 p-3">
              <dt className="text-[var(--dim)]">Tài khoản</dt>
              <dd className="font-extrabold">{status.registered.toLocaleString("vi-VN")} / {status.maxAccounts.toLocaleString("vi-VN")}</dd>
            </div>
            <div className="rounded-xl bg-black/30 p-3">
              <dt className="text-[var(--dim)]">Đang online</dt>
              <dd className="font-extrabold">{status.activeSessions.toLocaleString("vi-VN")} / {status.maxConcurrent.toLocaleString("vi-VN")}</dd>
            </div>
            <div className="rounded-xl bg-black/30 p-3">
              <dt className="text-[var(--dim)]">Danh sách chờ</dt>
              <dd className="font-extrabold">{status.waitlist.toLocaleString("vi-VN")}</dd>
            </div>
            <div className="rounded-xl bg-black/30 p-3">
              <dt className="text-[var(--dim)]">Đăng ký</dt>
              <dd className="font-extrabold">{status.registrationOpen ? "Đang mở" : "Đã đầy"}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-2 text-sm text-[var(--dim)]">Đang tải số liệu cộng đồng…</p>
        )}
        <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
          Bản hiện tại là test local/private, chưa deploy hosting công khai. Nền tảng đã chuẩn bị:
          giới hạn 10.000 tài khoản và 10.000 phiên đồng thời với hàng chờ, phiên hết hạn 30 ngày,
          autosave gom theo đợt, save có phiên bản và kiểm tra phía server.
          Kế hoạch hosting miễn phí nằm trong tài liệu HOSTING.md của dự án.
        </p>
      </div>

      <div className="px-panel p-4">
        {!props.confirmReset ? (
          <button type="button" className="px-btn flex items-center gap-2 bg-red-900 px-3 py-2.5 text-white"
            onClick={() => props.setConfirmReset(true)}>
            <Trash2 size={16} /> Chơi lại từ đầu (xóa tiến trình)
          </button>
        ) : (
          <div className="anim-pop rounded-xl bg-red-950/50 p-3">
            <p className="text-sm font-semibold">Xóa toàn bộ tiến trình của {game.character.name}? Tài khoản và ảnh VIP vẫn giữ nguyên.</p>
            <div className="mt-2 flex gap-2">
              <button type="button" className="px-btn bg-red-600 px-3 py-2 text-white" onClick={props.onReset}>
                Xóa thật, chơi lại
              </button>
              <button type="button" className="px-btn bg-[#3a2c1e] px-3 py-2 text-amber-50"
                onClick={() => props.setConfirmReset(false)}>
                Hủy
              </button>
            </div>
          </div>
        )}
        <p className="mt-4 text-xs text-[var(--dim)]">
          Bản test local · Chỉ dành cho người từ 21 tuổi · Uống có trách nhiệm: đã uống rượu bia thì không lái xe.
        </p>
      </div>
    </section>
  );
}

/* ---------- Đăng ký / đăng nhập / quên mật khẩu ---------- */
function AuthScreen({ onAuth }: { onAuth: (token: string, username: string, remember?: boolean) => void }) {
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [rememberedUser, setRememberedUser] = useState<string | null>(() => {
    try { return localStorage.getItem(REMEMBERED_USER_KEY); } catch { return null; }
  });
  const [remember, setRemember] = useState(true);
  const [username, setUsername] = useState(() => {
    try { return localStorage.getItem(REMEMBERED_USER_KEY) ?? ""; } catch { return ""; }
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dob, setDob] = useState("");
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [googlePending, setGooglePending] = useState<{ credential: string; email: string } | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingAuth, setPendingAuth] = useState<{ token: string; username: string; recoveryCode: string; remember: boolean } | null>(null);
  const [savedCode, setSavedCode] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState("");
  const [forgotCode, setForgotCode] = useState("");
  const [forgotPassword, setForgotPassword] = useState("");
  const [forgotConfirm, setForgotConfirm] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);
  const statusQuery = useQuery({
    queryKey: ["community-status"],
    queryFn: () => api.getCommunityStatus({}),
  });
  const authConfigQuery = useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api.getAuthConfig({}),
    staleTime: 5 * 60_000,
  });
  const captchaQuery = useQuery({
    queryKey: ["register-captcha"],
    queryFn: () => api.getRegisterCaptcha({}),
    enabled: mode === "register" || !!googlePending,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
  const refreshCaptcha = useCallback(() => {
    setCaptchaAnswer("");
    void captchaQuery.refetch();
  }, [captchaQuery]);
  const handleGoogleCredential = useCallback(async (credential: string) => {
    setError("");
    setNotice("");
    setGoogleBusy(true);
    try {
      const r = await api.authWithGoogle({ credential, remember });
      if (r.ok && r.token && r.username) {
        sfx("levelup");
        onAuth(r.token, r.username, r.remember);
      } else if (r.needsProfile && r.googleEmail) {
        setGooglePending({ credential, email: r.googleEmail });
        if (r.suggestedUsername) setUsername(r.suggestedUsername);
        setDisclaimerAccepted(false);
        setCaptchaAnswer("");
        setNotice(`Đã xác minh Gmail ${r.googleEmail}. Hoàn tất ngày sinh (21+), mã CAPTCHA và miễn trừ trách nhiệm để tạo tài khoản.`);
        void captchaQuery.refetch();
      } else {
        setError(r.error ?? "Chưa đăng nhập được bằng Google (Gmail).");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không kết nối được tới máy chủ khi đăng nhập Google.");
    } finally {
      setGoogleBusy(false);
    }
  }, [captchaQuery, onAuth, remember]);
  const googleCallbackRef = useRef(handleGoogleCredential);
  googleCallbackRef.current = handleGoogleCredential;
  const googleClientId = authConfigQuery.data?.googleClientId ?? null;
  useEffect(() => {
    if (!googleClientId || pendingAuth || googlePending || mode === "forgot") return;
    const mountEl = googleBtnRef.current;
    if (!mountEl) return;
    let cancelled = false;
    type GoogleAccounts = {
      accounts?: {
        id?: {
          initialize: (cfg: { client_id: string; callback: (res: { credential?: string }) => void }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
    const render = () => {
      const g = (window as unknown as { google?: GoogleAccounts }).google;
      if (cancelled || !g?.accounts?.id || !googleBtnRef.current) return;
      googleBtnRef.current.innerHTML = "";
      g.accounts.id.initialize({
        client_id: googleClientId,
        callback: (res) => {
          if (res.credential) void googleCallbackRef.current(res.credential);
        },
      });
      g.accounts.id.renderButton(googleBtnRef.current, {
        theme: "filled_black",
        size: "large",
        shape: "pill",
        text: mode === "register" ? "signup_with" : "signin_with",
        width: 320,
        locale: "vi",
      });
    };
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    if ((window as unknown as { google?: GoogleAccounts }).google?.accounts?.id) {
      render();
    } else if (existing) {
      existing.addEventListener("load", render);
      return () => { cancelled = true; existing.removeEventListener("load", render); };
    } else {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = render;
      document.head.appendChild(script);
      return () => { cancelled = true; };
    }
    return () => { cancelled = true; };
  }, [googleClientId, googlePending, mode, pendingAuth]);
  const auth = useMutation({
    mutationFn: async () => mode === "register"
      ? await api.register({
          username: username.trim(),
          email: email.trim(),
          password,
          dob,
          remember,
          disclaimerAccepted,
          captchaToken: captchaQuery.data?.token ?? "",
          captchaAnswer: captchaAnswer.trim(),
        })
      : await api.login({ username: username.trim(), password, remember }),
    onSuccess: (r) => {
      if (r.ok && r.token && r.username) {
        sfx("levelup");
        if (r.recoveryCode) {
          // Hiện mã khôi phục một lần trước khi vào game.
          setPendingAuth({ token: r.token, username: r.username, recoveryCode: r.recoveryCode, remember: r.remember });
          setSavedCode(false);
        } else onAuth(r.token, r.username, r.remember);
      } else if (r.recoveryCode) {
        setError(`${r.error ?? "Chưa vào được quán."} Mã khôi phục của tài khoản mới: ${r.recoveryCode} — hãy lưu lại ngay.`);
      } else {
        setError(r.error ?? "Không đăng nhập được, thử lại nhé.");
        if (mode === "register") refreshCaptcha();
      }
    },
    onError: (e) => {
      setError(e instanceof Error ? e.message : "Có lỗi xảy ra, thử lại nhé.");
      if (mode === "register") refreshCaptcha();
    },
  });
  const submit = () => {
    setError("");
    setNotice("");
    if (mode === "login") {
      if (!username.trim() || !password) { setError("Nhập tên đăng nhập/Gmail và mật khẩu nhé."); return; }
      auth.mutate();
      return;
    }
    if (!username.trim() || !password) { setError("Nhập tên đăng nhập và mật khẩu nhé."); return; }
    if (!email.trim()) { setError("Nhập Gmail hoặc email nhé."); return; }
    if (!dob) { setError("Chọn ngày sinh để xác nhận đủ 21 tuổi."); return; }
    if (password.length < 6) { setError("Mật khẩu cần ít nhất 6 ký tự."); return; }
    if (!captchaQuery.data?.token) { setError("Mã CAPTCHA đang tải, chờ chút rồi thử lại nhé."); return; }
    if (!captchaAnswer.trim()) { setError("Nhập 5 ký tự trong ảnh CAPTCHA để xác nhận không phải bot."); return; }
    if (!disclaimerAccepted) { setError("Bạn cần tích đồng ý với Tuyên bố miễn trừ trách nhiệm trước khi đăng ký."); return; }
    auth.mutate();
  };
  const submitGoogleRegister = async () => {
    if (!googlePending) return;
    setError("");
    setNotice("");
    if (!username.trim() || username.trim().length < 3) { setError("Tên đăng nhập cần từ 3 ký tự trở lên."); return; }
    if (!dob) { setError("Chọn ngày sinh để xác nhận đủ 21 tuổi."); return; }
    if (!captchaQuery.data?.token) { setError("Mã CAPTCHA đang tải, chờ chút rồi thử lại nhé."); return; }
    if (!captchaAnswer.trim()) { setError("Nhập 5 ký tự trong ảnh CAPTCHA để xác nhận không phải bot."); return; }
    if (!disclaimerAccepted) { setError("Bạn cần tích đồng ý với Tuyên bố miễn trừ trách nhiệm trước khi đăng ký."); return; }
    setGoogleBusy(true);
    try {
      const r = await api.authWithGoogle({
        credential: googlePending.credential,
        username: username.trim(),
        dob,
        remember,
        disclaimerAccepted,
        captchaToken: captchaQuery.data.token,
        captchaAnswer: captchaAnswer.trim(),
      });
      if (r.ok && r.token && r.username) {
        sfx("levelup");
        setGooglePending(null);
        if (r.recoveryCode) {
          setPendingAuth({ token: r.token, username: r.username, recoveryCode: r.recoveryCode, remember: r.remember });
          setSavedCode(false);
        } else onAuth(r.token, r.username, r.remember);
      } else {
        setError(r.error ?? "Chưa hoàn tất được đăng ký bằng Gmail.");
        refreshCaptcha();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi xảy ra, thử lại nhé.");
      refreshCaptcha();
    } finally {
      setGoogleBusy(false);
    }
  };
  const captchaBlock = (
    <div className="rounded-xl border border-amber-100/20 bg-black/30 p-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="auth-captcha" className="text-sm font-bold">Xác minh CAPTCHA</label>
        <button type="button" onClick={refreshCaptcha} disabled={captchaQuery.isFetching}
          className="rounded-lg bg-[#3a2c1e] px-2.5 py-1 text-xs font-bold text-amber-100 ring-1 ring-amber-100/20 disabled:opacity-50">
          {captchaQuery.isFetching ? "Đang tải…" : "↻ Đổi mã"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {captchaQuery.data?.imageDataUrl ? (
          <img
            src={captchaQuery.data.imageDataUrl}
            alt="Mã xác nhận CAPTCHA"
            className="h-[58px] w-[190px] shrink-0 select-none rounded-lg border border-amber-200/30 bg-[#140f0a]"
            draggable={false}
          />
        ) : (
          <div className="grid h-[58px] w-[190px] shrink-0 place-items-center rounded-lg border border-amber-100/20 bg-[#140f0a] text-xs font-semibold text-[var(--dim)]">
            {captchaQuery.isError ? "Lỗi tải mã" : "Đang tạo mã…"}
          </div>
        )}
        <input
          id="auth-captcha"
          type="text"
          autoComplete="off"
          maxLength={10}
          value={captchaAnswer}
          onChange={(e) => setCaptchaAnswer(e.target.value.toUpperCase())}
          placeholder="Nhập 5 ký tự"
          aria-label="Nhập mã CAPTCHA"
          className="min-w-[120px] flex-1 rounded-xl border border-amber-100/25 bg-black/45 px-3 py-2.5 font-mono text-base font-black uppercase tracking-widest text-amber-100 placeholder:font-sans placeholder:text-xs placeholder:font-semibold placeholder:tracking-normal"
        />
      </div>
    </div>
  );
  const disclaimerBlock = (
    <div className="rounded-xl border border-red-800/60 bg-red-950/25 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-red-200">
        Tuyên bố miễn trừ trách nhiệm
      </div>
      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-amber-100/80">
        <li><b>Giới hạn 21+:</b> Chỉ dành cho người từ đủ 21 tuổi trở lên; người chơi tự chịu trách nhiệm về thông tin ngày sinh khai báo.</li>
        <li><b>Trò chơi mô phỏng:</b> Tiền quán, ví khách, đồ uống và vé số đều là <b>ảo để giải trí</b> — không có giá trị quy đổi tiền thật, không cá cược ăn tiền thật.</li>
        <li><b>Uống có trách nhiệm:</b> Nội dung quán nhậu chỉ mang tính giải trí; ngoài đời tuyệt đối <b>không lái xe sau khi uống rượu bia</b>.</li>
        <li><b>Bảo mật & dữ liệu:</b> Người chơi tự bảo mật mật khẩu và mã khôi phục. Phiên bản thử nghiệm có thể thay đổi/bảo trì mà không chịu trách nhiệm bồi thường tổn thất ngoài game.</li>
      </ul>
      <label className="mt-2.5 flex cursor-pointer items-start gap-2 rounded-lg bg-black/35 px-2.5 py-2 text-xs font-bold text-amber-50">
        <input
          type="checkbox"
          checked={disclaimerAccepted}
          aria-label="Tôi đã đọc và đồng ý với Tuyên bố miễn trừ trách nhiệm"
          onChange={(e) => setDisclaimerAccepted(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-amber-600"
        />
        <span>Tôi đã đọc, đồng ý với Tuyên bố miễn trừ trách nhiệm và xác nhận mình đủ 21 tuổi.</span>
      </label>
    </div>
  );
  const submitForgotCode = async () => {
    setError("");
    setNotice("");
    if (!forgotIdentifier.trim()) { setError("Nhập tên đăng nhập hoặc email nhé."); return; }
    if (!forgotCode.trim()) { setError("Nhập mã khôi phục (hoặc mã admin cấp) nhé."); return; }
    if (forgotPassword.length < 6) { setError("Mật khẩu mới cần ít nhất 6 ký tự."); return; }
    if (forgotPassword !== forgotConfirm) { setError("Mật khẩu mới nhập lại chưa khớp."); return; }
    setForgotBusy(true);
    try {
      const r = await api.resetPasswordWithCode({
        identifier: forgotIdentifier.trim(), code: forgotCode.trim(), newPassword: forgotPassword,
      });
      if (r.ok) {
        setNotice("Đã đặt lại mật khẩu thành công. Mọi phiên đăng nhập cũ đã bị đăng xuất — đăng nhập bằng mật khẩu mới nhé.");
        setMode("login");
        setUsername(forgotIdentifier.trim());
        setPassword("");
        setForgotCode(""); setForgotPassword(""); setForgotConfirm("");
        sfx("levelup");
      } else setError(r.error ?? "Chưa đặt lại được mật khẩu.");
    } catch {
      setError("Có lỗi xảy ra, thử lại nhé.");
    } finally {
      setForgotBusy(false);
    }
  };
  const submitForgotRequest = async () => {
    setError("");
    setNotice("");
    if (!forgotIdentifier.trim()) { setError("Nhập tên đăng nhập hoặc email để gửi yêu cầu nhé."); return; }
    setForgotBusy(true);
    try {
      const r = await api.requestPasswordReset({ identifier: forgotIdentifier.trim() });
      setNotice(r.message + " Quản trị viên sẽ cấp mã đặt lại và chuyển riêng cho bạn; bản test local không gửi email tự động.");
    } catch {
      setError("Có lỗi xảy ra, thử lại nhé.");
    } finally {
      setForgotBusy(false);
    }
  };
  const status = statusQuery.data;
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <TavernScene />
      <main className="mx-auto max-w-md px-4 pb-10 pt-5">
        <div className="text-center">
          <h1 className="font-pixel text-xl leading-relaxed text-amber-200/90 sm:text-2xl">Game Quán Nhậu</h1>
          <p className="mt-2 text-sm text-[var(--dim)]">
            Từ quán cóc vỉa hè đến chuỗi nhà hàng Lv99 · 4 miền, 200 cảnh · chủ quán, khách nhậu & bàn 8 ghế cùng bạn bè
          </p>
          <span className="mt-2 inline-block rounded-full border border-red-800 px-3 py-0.5 text-xs font-extrabold text-red-200/85">
            21+ · CHỈ DÀNH CHO NGƯỜI TỪ 21 TUỔI
          </span>
          {status?.maintenanceMode && (
            <p role="alert" className="mt-3 rounded-xl bg-red-950/70 px-3 py-2 text-sm font-bold text-red-200 ring-1 ring-red-400/40">
              Quán đang bảo trì. Bạn quay lại sau ít phút nhé (admin vẫn đăng nhập được).
            </p>
          )}
          {status?.announcement && (
            <p role="status" className="mt-2 rounded-xl bg-amber-600/20 px-3 py-2 text-sm font-bold text-amber-100 ring-1 ring-amber-300/35">
              Thông báo: {status.announcement}
            </p>
          )}
          {status && (
            <p className="mt-2 text-xs font-semibold text-amber-100/70">
              {status.registrationOpen
                ? `Cộng đồng test local: ${status.registered.toLocaleString("vi-VN")}/${status.maxAccounts.toLocaleString("vi-VN")} tài khoản · ${status.activeSessions.toLocaleString("vi-VN")} đang online`
                : `Đăng ký mới đang tạm đóng hoặc đã đầy ${status.maxAccounts.toLocaleString("vi-VN")} suất — danh sách chờ ${status.waitlist.toLocaleString("vi-VN")} người`}
            </p>
          )}
        </div>

        {pendingAuth ? (
          <div className="px-panel anim-pop mt-5 p-5" role="dialog" aria-label="Mã khôi phục tài khoản mới">
            <h2 className="text-lg font-black text-emerald-300">Lưu mã khôi phục của bạn</h2>
            <p className="mt-1 text-sm leading-relaxed text-amber-100/85">
              Đây là mã dùng để tự đặt lại mật khẩu khi quên. Mã chỉ hiện <b>một lần này</b>,
              dùng một lần và có hạn 180 ngày. Máy chủ chỉ lưu bản mã hóa của mã.
            </p>
            <code className="mt-3 block rounded-2xl bg-black/60 px-4 py-3.5 text-center font-mono text-xl font-black tracking-widest text-emerald-200">
              {pendingAuth.recoveryCode}
            </code>
            <button type="button" aria-label="Sao chép mã khôi phục"
              onClick={() => void navigator.clipboard?.writeText(pendingAuth.recoveryCode)
                .then(() => setNotice("Đã sao chép mã khôi phục."))
                .catch(() => setError("Không sao chép tự động được, hãy ghi lại mã thủ công."))}
              className="px-btn mt-3 w-full bg-sky-700 px-4 py-3 text-white">
              Sao chép mã khôi phục
            </button>
            {notice && <p role="status" className="mt-2 text-sm font-semibold text-emerald-200">{notice}</p>}
            {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-300">{error}</p>}
            <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-xl bg-black/30 px-3 py-2.5 text-sm font-semibold">
              <input type="checkbox" checked={savedCode} onChange={(e) => setSavedCode(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0" />
              Tôi đã lưu mã khôi phục ở nơi an toàn
            </label>
            <button type="button" disabled={!savedCode}
              onClick={() => onAuth(pendingAuth.token, pendingAuth.username, pendingAuth.remember)}
              className="px-btn mt-3 w-full bg-amber-600 px-4 py-3 text-[#2a1a05]">
              Vào quán
            </button>
          </div>
        ) : googlePending ? (
          <form className="px-panel anim-pop mt-5 space-y-3 p-5"
            onSubmit={(e) => { e.preventDefault(); void submitGoogleRegister(); }}>
            <h2 className="text-lg font-black text-amber-200">Hoàn tất đăng ký bằng Gmail</h2>
            <p className="rounded-xl bg-emerald-950/50 px-3 py-2 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/30">
              Gmail đã xác minh: {googlePending.email}
            </p>
            <div>
              <label htmlFor="google-username" className="text-sm font-bold">Tên đăng nhập</label>
              <input id="google-username" {...FIELDS.register.username} autoComplete="username"
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div>
              <label htmlFor="google-dob" className="text-sm font-bold">Ngày sinh (xác nhận 21+)</label>
              <input id="google-dob" type="date" required
                className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                value={dob} onChange={(e) => setDob(e.target.value)} />
            </div>
            {captchaBlock}
            {disclaimerBlock}
            {notice && <p role="status" className="rounded-xl bg-emerald-950/60 px-3 py-2 text-sm font-semibold text-emerald-200">{notice}</p>}
            {error && <p role="alert" className="rounded-xl bg-red-950/60 px-3 py-2 text-sm font-semibold text-red-200">{error}</p>}
            <button type="submit" disabled={googleBusy} className="px-btn w-full bg-amber-600 px-4 py-3 text-[#2a1a05]">
              {googleBusy ? "Đang tạo tài khoản…" : "Hoàn tất đăng ký bằng Gmail"}
            </button>
            <button type="button" onClick={() => { setGooglePending(null); setError(""); setNotice(""); }}
              className="px-btn w-full bg-[#3a2c1e] px-4 py-2.5 text-sm text-amber-50">
              Quay lại
            </button>
          </form>
        ) : (
          <div className="px-panel mt-5 p-5">
            {rememberedUser && mode === "login" && (
              <div className="mb-3 flex items-center gap-3 rounded-2xl bg-black/35 px-3 py-2.5 ring-1 ring-amber-100/20"
                role="region" aria-label={`Tài khoản đã nhớ trên thiết bị này: ${rememberedUser}`}>
                <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-600 text-base font-black uppercase text-[#2a1a05]">
                  {rememberedUser.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-amber-50">{rememberedUser}</span>
                  <span className="block text-[11px] font-semibold text-amber-100/65">Đã nhớ trên thiết bị này — nhập mật khẩu để tiếp tục</span>
                </span>
                <button type="button"
                  aria-label={`Tiếp tục với tài khoản ${rememberedUser}`}
                  onClick={() => {
                    setUsername(rememberedUser);
                    setRemember(true);
                    document.getElementById("auth-password")?.focus();
                  }}
                  className="px-btn shrink-0 bg-amber-600 px-3 py-2 text-xs text-[#2a1a05]">
                  Tiếp tục
                </button>
                <button type="button"
                  aria-label="Dùng tài khoản khác, quên tài khoản đã nhớ trên thiết bị này"
                  onClick={() => {
                    clearStoredAuth(true);
                    setRememberedUser(null);
                    setUsername("");
                    setPassword("");
                    setNotice("Đã quên tài khoản trên thiết bị này.");
                  }}
                  className="shrink-0 rounded-full bg-black/50 px-2.5 py-2 text-[11px] font-bold text-amber-50 ring-1 ring-amber-100/25">
                  Tài khoản khác
                </button>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Chọn đăng ký, đăng nhập hoặc quên mật khẩu">
              <button type="button" aria-pressed={mode === "register"} onClick={() => { setMode("register"); setError(""); setNotice(""); }}
                className={`px-btn px-2 py-2.5 text-sm ${mode === "register" ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>Đăng ký</button>
              <button type="button" aria-pressed={mode === "login"} onClick={() => { setMode("login"); setError(""); setNotice(""); }}
                className={`px-btn px-2 py-2.5 text-sm ${mode === "login" ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>Đăng nhập</button>
              <button type="button" aria-pressed={mode === "forgot"} onClick={() => { setMode("forgot"); setError(""); setNotice(""); }}
                className={`px-btn px-2 py-2.5 text-sm ${mode === "forgot" ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>Quên mật khẩu?</button>
            </div>
            {notice && (
              <p role="status" className="mt-3 rounded-xl bg-emerald-950/60 px-3 py-2 text-sm font-semibold text-emerald-200">{notice}</p>
            )}
            {mode === "forgot" ? (
              <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); void submitForgotCode(); }}>
                <p className="text-sm leading-relaxed text-[var(--dim)]">
                  Nhập tên đăng nhập/email cùng <b>mã khôi phục</b> bạn đã lưu khi đăng ký
                  (hoặc mã admin cấp) để đặt mật khẩu mới. Không còn mã? Gửi yêu cầu tới admin ở nút bên dưới.
                </p>
                <div>
                  <label htmlFor="forgot-identifier" className="text-sm font-bold">Tên đăng nhập hoặc email</label>
                  <input id="forgot-identifier" {...FIELDS.resetPasswordWithCode.identifier} autoComplete="username"
                    className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                    placeholder="vd: chuquan_sg hoặc ban@example.com"
                    value={forgotIdentifier} onChange={(e) => setForgotIdentifier(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="forgot-code" className="text-sm font-bold">Mã khôi phục / mã admin cấp</label>
                  <input id="forgot-code" {...FIELDS.resetPasswordWithCode.code} autoComplete="one-time-code"
                    className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 font-mono font-bold uppercase tracking-widest text-amber-50"
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                    value={forgotCode} onChange={(e) => setForgotCode(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="forgot-password" className="text-sm font-bold">Mật khẩu mới</label>
                  <input id="forgot-password" {...FIELDS.resetPasswordWithCode.newPassword} type="password" autoComplete="new-password"
                    className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                    placeholder="Ít nhất 6 ký tự"
                    value={forgotPassword} onChange={(e) => setForgotPassword(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="forgot-confirm" className="text-sm font-bold">Nhập lại mật khẩu mới</label>
                  <input id="forgot-confirm" type="password" autoComplete="new-password"
                    className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                    value={forgotConfirm} onChange={(e) => setForgotConfirm(e.target.value)} />
                </div>
                {error && <p role="alert" className="rounded-xl bg-red-950/60 px-3 py-2 text-sm font-semibold text-red-200">{error}</p>}
                <button type="submit" disabled={forgotBusy} className="px-btn w-full bg-amber-600 px-4 py-3 text-[#2a1a05]">
                  {forgotBusy ? "Đang xử lý…" : "Đặt lại mật khẩu bằng mã"}
                </button>
                <button type="button" disabled={forgotBusy} onClick={() => void submitForgotRequest()}
                  className="px-btn w-full bg-sky-800 px-4 py-3 text-white">
                  Không còn mã — gửi yêu cầu tới admin
                </button>
                <p className="text-xs leading-relaxed text-[var(--dim)]">
                  Bản test local không gửi email tự động. Admin sẽ xem yêu cầu trong bảng điều khiển,
                  cấp mã dùng một lần hạn 24 giờ và chuyển riêng cho bạn.
                </p>
              </form>
            ) : (
              <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
                {googleClientId && (
                  <div className="space-y-2 pb-1">
                    <div ref={googleBtnRef} className="flex min-h-[42px] justify-center" />
                    {googleBusy && <p className="text-center text-xs font-semibold text-amber-200">Đang xác minh tài khoản Google (Gmail)…</p>}
                    <div className="flex items-center gap-2 text-[11px] font-bold uppercase text-[var(--dim)]">
                      <span className="h-px flex-1 bg-amber-100/15" />
                      hoặc dùng {mode === "register" ? "form đăng ký" : "tên đăng nhập / Gmail"}
                      <span className="h-px flex-1 bg-amber-100/15" />
                    </div>
                  </div>
                )}
                <div>
                  <label htmlFor="auth-username" className="text-sm font-bold">
                    {mode === "register" ? "Tên đăng nhập" : "Tên đăng nhập hoặc Gmail"}
                  </label>
                  <input
                    id="auth-username"
                    {...(mode === "register" ? FIELDS.register.username : FIELDS.login.username)}
                    autoComplete="username"
                    className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                    placeholder={mode === "register" ? "vd: chuquan_sg" : "vd: chuquan_sg hoặc tenban@gmail.com"}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>
                {mode === "register" && (
                  <div>
                    <label htmlFor="auth-email" className="text-sm font-bold">Gmail / Email</label>
                    <input id="auth-email" {...FIELDS.register.email} type="email" autoComplete="email"
                      className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                      placeholder="tenban@gmail.com"
                      value={email}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEmail(val);
                      }} />
                    {email.includes("@gmail.com") && !username.trim() && (
                      <button
                        type="button"
                        onClick={() => setUsername(email.split("@")[0]?.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 24) ?? "")}
                        className="mt-1 text-xs font-bold text-sky-300 underline"
                      >
                        Dùng tên trước @gmail.com làm tên đăng nhập
                      </button>
                    )}
                  </div>
                )}
                <div>
                  <label htmlFor="auth-password" className="text-sm font-bold">Mật khẩu</label>
                  <input id="auth-password" {...FIELDS.register.password} type="password"
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                    placeholder="Ít nhất 6 ký tự" value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
                {mode === "login" && (
                  <button type="button" onClick={() => { setMode("forgot"); setForgotIdentifier(username); setError(""); setNotice(""); }}
                    className="text-sm font-bold text-sky-300 underline">
                    Quên mật khẩu?
                  </button>
                )}
                {mode === "register" && (
                  <>
                    <div>
                      <label htmlFor="auth-dob" className="text-sm font-bold">Ngày sinh (xác nhận 21+)</label>
                      <input id="auth-dob" type="date" required
                        className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                        value={dob} onChange={(e) => setDob(e.target.value)} />
                      <p className="mt-1 text-xs text-[var(--dim)]">
                        Chưa đủ 21 tuổi sẽ không đăng ký được. Sau khi tạo tài khoản, bạn nhận mã khôi phục hiện một lần để lưu lại.
                      </p>
                    </div>
                    {captchaBlock}
                    {disclaimerBlock}
                  </>
                )}
                <label className="flex cursor-pointer items-start gap-2 rounded-xl bg-black/30 px-3 py-2.5 text-sm font-semibold">
                  <input type="checkbox" checked={remember}
                    aria-label="Nhớ đăng nhập trên thiết bị này"
                    onChange={(e) => {
                      setRemember(e.target.checked);
                      if (!e.target.checked) {
                        // Bỏ chọn = quên ngay tên tài khoản đã nhớ trên máy này.
                        clearStoredAuth(true);
                        setRememberedUser(null);
                      }
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-amber-600" />
                  <span>
                    Nhớ đăng nhập trên thiết bị này
                    <span className="block text-xs font-semibold text-[var(--dim)]">
                      {remember
                        ? "Giữ phiên 30 ngày, lần sau mở game vào thẳng, không phải nhập lại mật khẩu. Game không lưu mật khẩu của bạn — trình duyệt/quản lý mật khẩu có thể hỏi lưu riêng."
                        : "Chỉ giữ phiên ngắn 12 giờ trong tab này; đóng trình duyệt sẽ phải đăng nhập lại và không nhớ tên tài khoản."}
                    </span>
                  </span>
                </label>
                {error && <p role="alert" className="rounded-xl bg-red-950/60 px-3 py-2 text-sm font-semibold text-red-200">{error}</p>}
                <button type="submit" disabled={auth.isPending} className="px-btn w-full bg-amber-600 px-4 py-3 text-[#2a1a05]">
                  {auth.isPending ? "Đang xử lý…" : mode === "register" ? "Tạo tài khoản & nhận mã khôi phục" : "Đăng nhập & mở quán"}
                </button>
              </form>
            )}
          </div>
        )}
        <p className="mt-4 text-center text-xs leading-relaxed text-[var(--dim)]">
          Bản test local/private, chưa mở hosting công khai · Tiến trình lưu theo tài khoản ·
          Uống có trách nhiệm — đã uống rượu bia thì không lái xe.
        </p>
      </main>
    </div>
  );
}

/* ---------- Tạo nhân vật ---------- */
function CharacterCreation({ onCreate, onLogout, onOpenAdmin }: { onCreate: (c: Character) => void; onLogout: () => void; onOpenAdmin?: () => void }) {
  const [hero, setHero] = useState("");
  const [gender, setGender] = useState<"nam" | "nu">("nam");
  const [hair, setHair] = useState(0);
  const [skin, setSkin] = useState(0);
  const [outfit, setOutfit] = useState(0);
  const [hometown, setHometown] = useState<string>("saigon");
  const [error, setError] = useState("");
  const preview: Character = { name: hero || "Bạn", gender, hair, skin, outfit, hometown };
  const swatches = (colors: string[], value: number, set: (n: number) => void, label: string) => (
    <div>
      <div className="text-sm font-bold">{label}</div>
      <div className="mt-1 flex gap-2" role="group" aria-label={label}>
        {colors.map((c, i) => (
          <button key={c} type="button" aria-label={`${label} ${i + 1}`} aria-pressed={value === i}
            onClick={() => set(i)}
            className={`h-9 w-9 rounded-xl border-4 ${value === i ? "border-amber-400" : "border-black/50"}`}
            style={{ background: c }} />
        ))}
      </div>
    </div>
  );
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <TavernScene character={preview} compact />
      <main className="mx-auto max-w-2xl px-4 pb-10 pt-5">
        <h1 className="font-pixel text-base text-amber-400">Tạo nhân vật</h1>
        <p className="mt-2 text-sm text-[var(--dim)]">
          27 tuổi, vừa mất việc văn phòng, về phụ quán chú Ba. Nam hay nữ đều mạnh như nhau —
          chỉ khác ngoại hình và vài câu thoại. Hành trình Lv1 quán cóc đến Lv99 đế chế chuỗi nhà hàng.
        </p>
        <div className="px-panel mt-4 p-5">
          <div className="flex flex-wrap gap-5">
            <div className="flex flex-col items-center rounded-2xl bg-black/30 px-4 py-3">
              <CharacterAvatar character={preview} size={72} />
              <div className="mt-1 max-w-28 truncate text-sm font-extrabold">{hero || "Tên của bạn"}</div>
              <div className="text-xs text-[var(--dim)]">{gender === "nam" ? "Nam" : "Nữ"} · 27 tuổi</div>
            </div>
            <div className="min-w-56 flex-1 space-y-4">
              <div>
                <label htmlFor="hero-input" className="text-sm font-bold">Tên nhân vật</label>
                <input id="hero-input"
                  className="mt-1 w-full rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2.5 text-amber-50"
                  placeholder="Tự đặt tên của bạn" value={hero} onChange={(e) => setHero(e.target.value)} />
              </div>
              <div>
                <div className="text-sm font-bold">Giới tính</div>
                <div className="mt-1 grid grid-cols-2 gap-2" role="group" aria-label="Chọn giới tính">
                  <button type="button" aria-pressed={gender === "nam"} onClick={() => setGender("nam")}
                    className={`px-btn px-3 py-2.5 ${gender === "nam" ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>Nam</button>
                  <button type="button" aria-pressed={gender === "nu"} onClick={() => setGender("nu")}
                    className={`px-btn px-3 py-2.5 ${gender === "nu" ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>Nữ</button>
                </div>
              </div>
              {swatches(HAIR_COLORS, hair, setHair, "Màu tóc")}
              {swatches(SKIN_COLORS, skin, setSkin, "Màu da")}
              {swatches(OUTFIT_COLORS, outfit, setOutfit, "Màu áo")}
            </div>
          </div>
          <div className="mt-5">
            <div className="text-sm font-bold">Quê quán (kỹ năng khởi đầu)</div>
            <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Chọn quê quán">
              {HOMETOWNS.map((h) => (
                <button key={h.id} type="button" aria-pressed={hometown === h.id} onClick={() => setHometown(h.id)}
                  className={`px-btn px-3 py-2.5 text-left ${hometown === h.id ? "bg-amber-600 text-[#2a1a05]" : "bg-[#3a2c1e] text-amber-50"}`}>
                  <span className="block font-bold">{h.name}</span>
                  <span className="block text-xs opacity-80">{h.trait}</span>
                </button>
              ))}
            </div>
          </div>
          {error && <p role="alert" className="mt-3 rounded-xl bg-red-950/60 px-3 py-2 text-sm font-semibold text-red-200">{error}</p>}
          <button type="button" className="px-btn mt-5 w-full bg-amber-600 px-4 py-3 text-[#2a1a05]"
            onClick={() => {
              if (!hero.trim()) { setError("Đặt tên cho nhân vật trước nhé."); return; }
              onCreate({ name: hero.trim(), gender, hair, skin, outfit, hometown });
            }}>
            Bắt đầu câu chuyện
          </button>
          {onOpenAdmin && (
            <button type="button" onClick={onOpenAdmin}
              className="px-btn mt-3 flex w-full items-center justify-center gap-2 bg-purple-600 px-4 py-3 text-white">
              <Shield size={18} /> Mở bảng điều khiển admin
            </button>
          )}
          <button type="button" className="mt-3 w-full text-sm text-[var(--dim)] underline" onClick={onLogout}>
            Đăng xuất
          </button>
        </div>
      </main>
    </div>
  );
}

/* ---------- Mở đầu cốt truyện ---------- */
function StoryScreen({ name, character, onDone, onOpenAdmin }: { name: string; character: Character; onDone: () => void; onOpenAdmin?: () => void }) {
  const lines = storyLines(name);
  const [idx, setIdx] = useState(0);
  const line = lines[idx] ?? lines[0]!;
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <TavernScene character={character} />
      <main className="mx-auto max-w-2xl px-4 pb-10 pt-5">
        <div className="px-panel p-5" role="dialog" aria-label="Cốt truyện mở đầu">
          <div className="flex items-start gap-3">
            <SpeakerAvatar speaker={line.speaker} character={character} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-sky-300">{line.speaker}</span>
                <span className="ml-auto text-xs text-[var(--dim)]">{idx + 1}/{lines.length}</span>
              </div>
              <p className="mt-2 min-h-20 text-base leading-relaxed">{line.text}</p>
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" className="px-btn flex-1 bg-amber-600 px-4 py-3 text-[#2a1a05]"
              onClick={() => { sfx("click"); if (idx + 1 < lines.length) setIdx(idx + 1); else onDone(); }}>
              {idx + 1 < lines.length ? "Tiếp" : "Vào quán phụ chú Ba!"}
            </button>
            {idx + 1 < lines.length && (
              <button type="button" className="px-btn bg-[#3a2c1e] px-4 py-3 text-amber-50" onClick={onDone}>
                Bỏ qua
              </button>
            )}
            {onOpenAdmin && (
              <button type="button" onClick={onOpenAdmin} aria-label="Mở bảng điều khiển admin"
                className="px-btn flex items-center gap-1.5 bg-purple-600 px-4 py-3 text-white">
                <Shield size={16} /> Admin
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
