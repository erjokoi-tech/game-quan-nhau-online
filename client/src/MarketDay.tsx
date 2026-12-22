import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays, ChefHat, Coins, Footprints, Leaf, Moon, Package,
  Refrigerator, Search, ShoppingBasket, Sparkles, Store, Trash2, Truck, Zap,
} from "lucide-react";
import { DISHES, tierForLevel, type GameState } from "./gameData";
import { DishImage } from "./DishImage";
import { dishExpiryList, expiryLabel, lotWarnings, menuIsStale } from "./expiry";
import { api } from "./api";
import { sfx } from "./audio";
import {
  INGREDIENTS, MARKET_STALLS, PREP_TASKS, QUALITY_META,
  basketCapacity, bulkDiscountPct, dishPortionsFromStock, ingredientById,
  marketForecast, marketOffer, marketRand, maxBargainDiscount,
  recipeForDish, requiredIngredients, stallById, stallsForIngredient,
  stockByIngredient, supplierDiscountPct, transportMeta,
  type MarketQuality, type MarketTransport,
} from "../../server/src/marketCatalog";

const fmtMoney = (k: number) => `${Math.round(k).toLocaleString("vi-VN")}k`;

export interface MarketCartLine {
  ingredientId: string;
  stallId: string;
  quality: MarketQuality;
  qty: number;
}

interface MarketDayProps {
  game: GameState;
  level: number;
  scenePlace: string;
  regionId: string;
  sceneWeather: string;
  specialtyDishId: string;
  tables: number;
  token: string;
  vipTier: string;
  mutate: (fn: (g: GameState, msgs: string[]) => void) => void;
  setToasts: (msgs: string[]) => void;
  onPurchase: (
    plan: Record<string, number>,
    lines: MarketCartLine[],
    transport: MarketTransport,
  ) => Promise<{ ok: boolean; error: string | null; receipt: string[]; totalK: number }>;
  onSavePlan: (plan: Record<string, number>) => void;
  onOpenShift: (plan: Record<string, number>) => void;
  onWalkMarket: () => void;
}

type PresetId = "tietkiem" | "canbang" | "dongkhach" | "cuoituan" | "tiec";
const PRESETS: Array<{ id: PresetId; label: string; desc: string }> = [
  { id: "tietkiem", label: "Tiết kiệm", desc: "Món vốn thấp, ít tồn kho" },
  { id: "canbang", label: "Cân bằng", desc: "Đủ lai rai, nướng, lẩu, đồ uống" },
  { id: "dongkhach", label: "Đông khách", desc: "Nhiều phần, ưu tiên món ra nhanh" },
  { id: "cuoituan", label: "Cuối tuần", desc: "Tăng đồ uống và món nhậu nhóm" },
  { id: "tiec", label: "Tiệc / VIP", desc: "Ít món nhưng giá trị cao" },
];

function buildPreset(
  preset: PresetId,
  level: number,
  specialtyDishId: string,
  expectedCustomers: number,
  day: number,
): Record<string, number> {
  const unlocked = DISHES.filter((d) => d.reqLevel <= level);
  const factor = preset === "tietkiem" ? 0.62
    : preset === "dongkhach" ? 1.28
    : preset === "cuoituan" ? 1.45
    : preset === "tiec" ? 0.78 : 0.92;
  const totalPortions = Math.max(6, Math.round(expectedCustomers * factor));
  const dishCount = Math.min(unlocked.length, preset === "tietkiem" ? 5 : preset === "tiec" ? 6 : 8);
  const scored = unlocked.map((dish) => {
    let score = marketRand(`preset:${day}:${dish.id}`) * 2;
    if (dish.id === specialtyDishId) score += 3;
    if (dish.drink) score += preset === "cuoituan" || preset === "dongkhach" ? 2.2 : 1.2;
    if (preset === "tietkiem") score += Math.max(0, 2.4 - dish.price / 90);
    if (preset === "tiec") score += dish.price / 130;
    if (preset === "dongkhach") score += Math.max(0, 2 - dish.cookSec / 6);
    if (preset === "canbang") score += 1;
    return { dish, score };
  }).sort((a, b) => b.score - a.score).slice(0, dishCount);
  const scoreSum = scored.reduce((sum, x) => sum + x.score, 0) || 1;
  const plan: Record<string, number> = {};
  let assigned = 0;
  scored.forEach((x, idx) => {
    const portions = idx === scored.length - 1
      ? Math.max(1, totalPortions - assigned)
      : Math.max(1, Math.round(totalPortions * x.score / scoreSum));
    plan[x.dish.id] = portions;
    assigned += portions;
  });
  return plan;
}

export function MarketDay(props: MarketDayProps) {
  const { game, level } = props;
  const tier = tierForLevel(level);
  const market = game.market;
  const forecast = useMemo(() => marketForecast({
    day: game.day,
    regionId: props.regionId,
    sceneWeather: props.sceneWeather,
    level,
    reputation: game.reputation,
    tables: props.tables,
  }), [game.day, game.reputation, level, props.regionId, props.sceneWeather, props.tables]);

  const [tab, setTab] = useState<"menu" | "market" | "kho">("menu");
  const [plan, setPlan] = useState<Record<string, number>>(() => {
    if (market && market.planDay === game.day && Object.keys(market.menuPlan).length) {
      return { ...market.menuPlan };
    }
    return buildPreset("canbang", level, props.specialtyDishId, forecast.expectedCustomers, game.day);
  });
  const [planDirty, setPlanDirty] = useState(
    !(market && market.planDay === game.day && Object.keys(market.menuPlan).length),
  );
  const [cart, setCart] = useState<MarketCartLine[]>([]);
  const [transport, setTransport] = useState<MarketTransport>("tucho");
  const [selectedStall, setSelectedStall] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [qualityByIngredient, setQualityByIngredient] = useState<Record<string, MarketQuality>>({});
  const [qtyByIngredient, setQtyByIngredient] = useState<Record<string, number>>({});
  const [offerByIngredient, setOfferByIngredient] = useState<Record<string, string>>({});
  const [sellerLine, setSellerLine] = useState<string>("");
  const [receipt, setReceipt] = useState<string[]>([]);
  const [buying, setBuying] = useState(false);
  const [adminSettings, setAdminSettings] = useState({ priceMultiplier: 1, event: "" });

  useEffect(() => {
    let cancelled = false;
    api.getMarketSettings({ token: props.token })
      .then((r) => { if (!cancelled && r.ok) setAdminSettings(r.settings); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [props.token]);

  const quoteCtx = useMemo(() => ({
    day: game.day,
    regionId: props.regionId,
    level,
    tierPriceMul: tier.priceMul,
    adminMultiplier: adminSettings.priceMultiplier,
    adminEvent: adminSettings.event,
    supplierRep: market?.supplierRep ?? {},
    bargainDiscount: market && market.bargainDay === game.day ? market.bargainDiscount : {},
    hometown: game.character.hometown,
    hasBargainBook: game.owned.includes("bargain-book"),
  }), [adminSettings, game.character.hometown, game.day, game.owned, level, market, props.regionId, tier.priceMul]);

  const lots = useMemo(
    () => (market?.inventory ?? []).filter((lot) => lot.qty > 0 && lot.expiresDay >= game.day),
    [game.day, market?.inventory],
  );
  const stock = useMemo(() => stockByIngredient(lots, game.day), [game.day, lots]);
  const stockQty = lots.reduce((sum, lot) => sum + lot.qty, 0);
  const reserve = Math.max(0, game.ingredients - stockQty);
  const required = useMemo(() => requiredIngredients(plan), [plan]);
  const shortages = useMemo(() => Object.entries(required)
    .map(([ingredientId, need]) => ({
      ingredientId,
      need,
      have: stock[ingredientId] ?? 0,
      missing: Math.max(0, need - (stock[ingredientId] ?? 0)),
    }))
    .filter((x) => x.missing > 0)
    .sort((a, b) => b.missing - a.missing), [required, stock]);

  const sellPrice = (dishId: string) => {
    const dish = DISHES.find((d) => d.id === dishId);
    return dish ? Math.round(dish.price * tier.priceMul) : 0;
  };
  const expectedRevenue = Object.entries(plan)
    .reduce((sum, [dishId, portions]) => sum + sellPrice(dishId) * portions, 0);
  const cheapestOffer = (ingredientId: string, qty: number, quality: MarketQuality = "tuoi") => {
    const offers = stallsForIngredient(ingredientId, level)
      .map((stall) => marketOffer(
        ingredientId, stall.id, quoteCtx, quality,
        market && market.boughtDay === game.day
          ? market.boughtToday[`${stall.id}:${ingredientId}`] ?? 0 : 0,
      ))
      .filter((offer): offer is NonNullable<typeof offer> => !!offer && offer.stock > 0)
      .filter((offer) => offer.stallId !== "daumoi" || qty >= 10)
      .sort((a, b) => a.unitPriceK - b.unitPriceK);
    return offers[0] ?? null;
  };
  const shortageCost = shortages.reduce((sum, line) => {
    const offer = cheapestOffer(line.ingredientId, line.missing);
    return sum + (offer ? offer.unitPriceK * line.missing : 0);
  }, 0);
  const cartQty = cart.reduce((sum, line) => sum + line.qty, 0);
  const cartSubtotal = cart.reduce((sum, line) => {
    const offer = marketOffer(
      line.ingredientId, line.stallId, quoteCtx, line.quality,
      market && market.boughtDay === game.day
        ? market.boughtToday[`${line.stallId}:${line.ingredientId}`] ?? 0 : 0,
    );
    return sum + (offer ? offer.unitPriceK * line.qty : 0);
  }, 0);
  const allWholesale = cart.length > 0 && cart.every((line) => line.stallId === "daumoi");
  const bulkPct = bulkDiscountPct(cartQty, allWholesale);
  const bulkDiscount = Math.round(cartSubtotal * bulkPct / 100);
  const tMeta = transportMeta(transport);
  let fee = Math.round(tMeta.feeK + cartSubtotal * tMeta.feePct / 100);
  if (transport === "giaotan") {
    if (props.vipTier === "kimcuong") fee = 0;
    else if (props.vipTier === "vang") fee = Math.round(fee * 0.5);
    else if (props.vipTier === "dong" || props.vipTier === "bac") fee = Math.round(fee * 0.75);
  }
  const cartTotal = cartSubtotal - bulkDiscount + fee;
  const capacity = basketCapacity(level, game.owned, transport);
  const fridgeCap = 220 + level * 4
    + (game.owned.includes("mini-fridge") ? 80 : 0)
    + (game.owned.includes("beer-fridge") ? 60 : 0)
    + (game.owned.includes("cold-truck") ? 300 : 0);

  const setPortions = (dishId: string, portions: number) => {
    setPlan((prev) => {
      const next = { ...prev };
      if (portions <= 0) delete next[dishId];
      else next[dishId] = Math.min(200, portions);
      return next;
    });
    setPlanDirty(true);
  };
  const applyPreset = (preset: PresetId) => {
    setPlan(buildPreset(preset, level, props.specialtyDishId, forecast.expectedCustomers, game.day));
    setPlanDirty(true);
    sfx("click");
  };
  const savePlan = () => {
    props.onSavePlan(plan);
    setPlanDirty(false);
    props.setToasts([`Đã lưu menu ngày ${game.day}: ${Object.values(plan).reduce((a, b) => a + b, 0)} phần dự kiến.`]);
    sfx("bell");
  };
  const addToCart = (line: MarketCartLine) => {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.ingredientId === line.ingredientId
        && x.stallId === line.stallId && x.quality === line.quality);
      if (idx < 0) return [...prev, line];
      return prev.map((x, i) => i === idx ? { ...x, qty: x.qty + line.qty } : x);
    });
  };
  const autoCartFromShortage = (useSubstitute = false) => {
    const lines: MarketCartLine[] = [];
    for (const shortage of shortages) {
      let ingredientId = shortage.ingredientId;
      const ing = ingredientById(ingredientId);
      if (useSubstitute && ing?.substituteId) ingredientId = ing.substituteId;
      const offer = cheapestOffer(ingredientId, shortage.missing);
      if (!offer) continue;
      lines.push({
        ingredientId,
        stallId: offer.stallId,
        quality: "tuoi",
        qty: Math.min(shortage.missing, offer.stock),
      });
    }
    if (!lines.length) {
      props.setToasts(["Kho đã đủ cho menu hôm nay, không cần mua thêm."]);
      return;
    }
    setCart(lines);
    setTab("market");
    props.setToasts([`Đã tạo giỏ đi chợ từ danh sách thiếu: ${lines.length} mặt hàng, chọn sạp rẻ nhất còn hàng.`]);
    sfx("coin");
  };

  const bargain = (stallId: string, approach: "than" | "nhieu" | "sogia") => {
    const stall = stallById(stallId);
    if (!stall) return;
    const attempts = market && market.bargainDay === game.day
      ? market.bargainAttempts[stallId] ?? 0 : 0;
    if (attempts >= 3) {
      setSellerLine(`${stall.seller}: “Thôi con, giá này là hết cỡ rồi. Mai ghé sớm cô/chú giữ hàng ngon.”`);
      return;
    }
    const rep = market?.supplierRep[stallId] ?? 0;
    const chance = 0.42 + rep / 220
      + (game.character.hometown === "mienbac" ? 0.1 : 0)
      + (game.owned.includes("bargain-book") ? 0.12 : 0)
      + (approach === "nhieu" && cartQty >= 35 ? 0.18 : 0)
      + (approach === "than" ? 0.05 : 0)
      - attempts * 0.12;
    const roll = marketRand(`bargain:${game.day}:${stallId}:${attempts}:${approach}:${game.character.name}`);
    const maxDiscount = maxBargainDiscount({
      stallId, supplierRep: market?.supplierRep ?? {},
      hometown: game.character.hometown,
      hasBargainBook: game.owned.includes("bargain-book"),
    });
    const won = roll < chance;
    const discount = won
      ? Math.min(maxDiscount, (market?.bargainDiscount[stallId] ?? 0) + (approach === "sogia" ? 5 : 4))
      : (market?.bargainDiscount[stallId] ?? 0);
    props.mutate((g) => {
      if (!g.market) return;
      if (g.market.bargainDay !== g.day) {
        g.market.bargainDay = g.day;
        g.market.bargainAttempts = {};
        g.market.bargainDiscount = {};
      }
      g.market.bargainAttempts[stallId] = (g.market.bargainAttempts[stallId] ?? 0) + 1;
      if (won) g.market.bargainDiscount[stallId] = discount;
      g.market.supplierRep[stallId] = Math.min(100, (g.market.supplierRep[stallId] ?? 0) + (won ? 1 : 0));
    });
    setSellerLine(won
      ? `${stall.seller}: “Thôi được, khách quen của quán thì bớt ${discount}% hôm nay. Lấy hàng tươi nè con!”`
      : `${stall.seller}: “Giá chợ sáng nay vậy rồi con, bớt nữa là lỗ. Con lấy thêm ít nữa thì tính khác.”`);
    sfx(won ? "coin" : "click");
  };

  const purchase = async () => {
    if (!cart.length || buying) return;
    setBuying(true);
    setReceipt([]);
    try {
      const result = await props.onPurchase(plan, cart, transport);
      if (result.ok) {
        setReceipt(result.receipt);
        setCart([]);
        setPlanDirty(false);
        setTab("kho");
        sfx("coin");
      } else {
        props.setToasts([result.error ?? "Chưa thanh toán được giỏ chợ."]);
        sfx("error");
      }
    } finally {
      setBuying(false);
    }
  };

  const prepDone = market && market.prepDay === game.day ? market.prepDone : [];
  const doPrep = (taskId: string) => {
    const task = PREP_TASKS.find((t) => t.id === taskId);
    if (!task || prepDone.includes(taskId)) return;
    if (game.energy < task.energy) {
      props.setToasts([`Sơ chế “${task.name}” cần ${task.energy} năng lượng.`]);
      sfx("error");
      return;
    }
    props.mutate((g, msgs) => {
      if (!g.market) return;
      if (g.market.prepDay !== g.day) {
        g.market.prepDay = g.day;
        g.market.prepDone = [];
      }
      g.energy -= task.energy;
      g.market.prepDone.push(taskId);
      msgs.push(`Đã sơ chế: ${task.name}. Ca tối nấu nhanh +${task.cookBonus}%, chất lượng +${task.qualityBonus}.`);
    });
    sfx("cook");
  };

  const unlockedDishes = DISHES.filter((d) => d.reqLevel <= level);
  const visibleIngredients = INGREDIENTS.filter((ing) => {
    const stalls = stallsForIngredient(ing.id, level);
    if (selectedStall !== "all" && !stalls.some((s) => s.id === selectedStall)) return false;
    const q = search.trim().toLowerCase();
    return !q || ing.name.toLowerCase().includes(q) || ing.category.toLowerCase().includes(q);
  });

  const expiryLots = lotWarnings(game);
  const expiryDishes = dishExpiryList(game).filter((d) => d.status !== "ok");
  const staleMenu = menuIsStale(game);
  return (
    <section aria-label="Đi chợ và menu quán trong ngày" className="space-y-3">
      {(expiryLots.length > 0 || staleMenu) && (
        <div role="alert" className="rounded-2xl border border-red-400/40 bg-red-950/50 p-3 text-sm">
          <b className="text-red-200">⚠ Cảnh báo hạn dùng{staleMenu ? " · menu cũ đã quá hạn" : ""}</b>
          <ul className="mt-1 space-y-0.5 text-xs text-red-100/90">
            {expiryLots.slice(0, 5).map((w) => (
              <li key={w.lot.id}>
                {w.icon} {w.ingredientName} ×{w.lot.qty} — {expiryLabel(w.daysLeft)} (trị giá {fmtMoney(w.valueK)})
                {w.status === "expired" ? " · không nấu/bán được, bỏ lô và mua tươi thay thế" : " · ưu tiên nấu/bán hôm nay, đừng mua thêm hàng hạn ngắn"}
              </li>
            ))}
            {expiryDishes.slice(0, 3).map((d) => (
              <li key={d.dishId}>{d.dishName}: {d.detail}</li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-red-100/70">
            Sắp xếp theo hạn gần nhất. Món quá hạn khách chỉ thấy “hết món”; giảm giá trước hạn hoặc gỡ khỏi menu trong Vận hành → Hạn dùng.
          </p>
        </div>
      )}
      <div className="overflow-hidden rounded-2xl border border-amber-100/20 bg-[#20170f]">
        <div className="bg-gradient-to-r from-emerald-950 via-[#2b2016] to-amber-950 px-3 py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-black text-amber-50">
                <ShoppingBasket className="text-emerald-300" size={22} />
                Đi chợ cho menu ngày {game.day}
              </h2>
              <p className="mt-0.5 text-xs font-semibold text-amber-100/75">
                {forecast.weekdayLabel} · {props.scenePlace} · sáng lên menu → đi chợ → sơ chế → tối mở quán
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={props.onWalkMarket}
                aria-label="Đi bộ hoặc lái xe tới chợ trong free-roam 3D"
                className="px-btn flex items-center gap-1.5 bg-sky-700 px-3 py-2 text-xs text-white">
                <Footprints size={15} /> Đi chợ 3D
              </button>
              <button type="button" onClick={() => props.onOpenShift(plan)}
                aria-label="Lưu menu hôm nay và mở quán ca tối"
                className="px-btn flex items-center gap-1.5 bg-amber-500 px-3 py-2 text-xs text-[#2a1a05]">
                <Moon size={15} /> Mở quán tối nay
              </button>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-xl bg-black/35 p-2.5">
              <span className="text-amber-100/65">Dự báo khách</span>
              <b className="block text-base text-amber-50">~{forecast.expectedCustomers} khách</b>
              <span>{forecast.weatherIcon} {forecast.weather}</span>
            </div>
            <div className="rounded-xl bg-black/35 p-2.5">
              <span className="text-amber-100/65">Sự kiện</span>
              <b className="block leading-snug text-amber-50">{forecast.event}</b>
              <span>{adminSettings.event ? "Sự kiện Admin" : forecast.priceNote}</span>
            </div>
            <div className="rounded-xl bg-black/35 p-2.5">
              <span className="text-amber-100/65">Tiền quán / năng lượng</span>
              <b className="block text-base text-amber-300">{fmtMoney(game.money)} · {game.energy}/100</b>
              <span>Chi chợ hôm nay {fmtMoney(market?.boughtDay === game.day ? market.spendTodayK : 0)}</span>
            </div>
            <div className="rounded-xl bg-black/35 p-2.5">
              <span className="text-amber-100/65">Kho hiện tại</span>
              <b className="block text-base text-emerald-300">{stockQty} đơn vị</b>
              <span>+ {reserve} dự phòng cũ · tủ {stockQty}/{fridgeCap}</span>
            </div>
          </div>
          {adminSettings.priceMultiplier !== 1 && (
            <p className="mt-2 rounded-lg bg-purple-950/70 px-2.5 py-1.5 text-xs font-bold text-purple-100">
              Admin đang đặt hệ số giá chợ x{adminSettings.priceMultiplier.toFixed(2)} cho toàn game.
            </p>
          )}
        </div>
        <div className="flex gap-1.5 px-3 py-2" role="tablist" aria-label="Các bước đi chợ trong ngày">
          {([
            ["menu", ChefHat, "1 · Menu hôm nay"],
            ["market", Store, "2 · Đi chợ"],
            ["kho", Refrigerator, "3 · Kho & sơ chế"],
          ] as const).map(([id, Icon, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id}
              aria-label={label} onClick={() => setTab(id)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-black sm:text-sm ${
                tab === id ? "bg-amber-500 text-[#2a1a05]" : "bg-black/40 text-amber-50 ring-1 ring-amber-100/20"}`}>
              <Icon size={16} /> {label}
              {id === "market" && cartQty > 0 && (
                <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] text-emerald-950">{cartQty}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {tab === "menu" && (
        <div className="space-y-3">
          <div className="px-panel p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="mr-1 flex items-center gap-1.5 font-black text-amber-200">
                <CalendarDays size={17} /> Chọn món bán hôm nay
              </h3>
              {PRESETS.map((preset) => (
                <button key={preset.id} type="button" title={preset.desc}
                  aria-label={`Áp dụng menu mẫu ${preset.label}: ${preset.desc}`}
                  onClick={() => applyPreset(preset.id)}
                  className="rounded-full bg-black/45 px-2.5 py-1.5 text-xs font-extrabold text-amber-50 ring-1 ring-amber-100/25">
                  {preset.label}
                </button>
              ))}
              <button type="button"
                aria-label="Sao chép menu ngày hôm qua"
                disabled={!market || !Object.keys(market.lastMenuPlan).length}
                onClick={() => {
                  if (!market) return;
                  setPlan({ ...market.lastMenuPlan });
                  setPlanDirty(true);
                }}
                className="rounded-full bg-sky-700 px-2.5 py-1.5 text-xs font-extrabold text-white disabled:opacity-40">
                Sao chép hôm qua
              </button>
              <label className="ml-auto flex cursor-pointer items-center gap-2 rounded-full bg-black/40 px-2.5 py-1.5 text-xs font-bold">
                <input type="checkbox" checked={!!market?.standingOrder}
                  aria-label="Bật đơn hàng thường xuyên với các sạp quen"
                  onChange={(e) => props.mutate((g, msgs) => {
                    if (g.market) g.market.standingOrder = e.target.checked;
                    msgs.push(e.target.checked
                      ? "Đã bật đơn thường xuyên: mỗi sáng tạo giỏ thiếu bằng một chạm, sạp quen giữ hàng."
                      : "Đã tắt đơn hàng thường xuyên.");
                  })}
                  className="h-4 w-4 accent-emerald-500" />
                Đơn thường xuyên
              </label>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {unlockedDishes.map((dish) => {
                const portions = plan[dish.id] ?? 0;
                const canCook = dishPortionsFromStock(dish.id, stock);
                const recipe = recipeForDish(dish.id)
                  .map((line) => `${ingredientById(line.ingredientId)?.name ?? line.ingredientId} ×${line.qty}`)
                  .join(" · ");
                return (
                  <article key={dish.id}
                    className={`flex gap-2.5 rounded-2xl p-2.5 ring-1 ${
                      portions > 0 ? "bg-emerald-950/55 ring-emerald-300/45" : "bg-black/30 ring-amber-100/15"}`}>
                    <DishImage dishId={dish.id} className="h-16 w-16 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <b className="text-sm text-amber-50">{dish.name}</b>
                        {dish.id === props.specialtyDishId && (
                          <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-black text-[#2a1a05]">ĐẶC SẢN</span>
                        )}
                        <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-black ${
                          canCook > 0 ? "bg-emerald-500 text-emerald-950" : "bg-red-700 text-white"}`}>
                          {canCook > 0 ? `KHO NẤU ĐƯỢC ${canCook}` : "HẾT NGUYÊN LIỆU"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-amber-100/70">
                        Bán {fmtMoney(sellPrice(dish.id))}/phần · {recipe}
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button type="button" aria-label={`Giảm phần ${dish.name}`}
                          onClick={() => setPortions(dish.id, portions - 1)}
                          className="grid h-9 w-9 place-items-center rounded-lg bg-black/55 text-lg font-black text-amber-50">−</button>
                        <label className="flex items-center gap-1 text-xs font-bold">
                          <input type="number" min={0} max={200} value={portions}
                            aria-label={`Số phần ${dish.name} dự kiến bán hôm nay`}
                            onChange={(e) => setPortions(dish.id, Number(e.target.value) || 0)}
                            className="w-16 rounded-lg bg-black/55 px-2 py-2 text-center text-sm font-black text-amber-50" />
                          phần
                        </label>
                        <button type="button" aria-label={`Tăng phần ${dish.name}`}
                          onClick={() => setPortions(dish.id, portions + 1)}
                          className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-500 text-lg font-black text-emerald-950">+</button>
                        {portions > 0 && (
                          <span className="ml-auto text-xs font-black text-amber-300">
                            {fmtMoney(sellPrice(dish.id) * portions)}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          <div className="px-panel p-3">
            <h3 className="flex items-center gap-2 font-black text-emerald-200">
              <Leaf size={17} /> Danh sách nguyên liệu cho menu
            </h3>
            <div className="mt-2 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
              <div className="rounded-xl bg-black/35 p-2.5">
                <span className="text-amber-100/65">Tổng phần</span>
                <b className="block text-lg">{Object.values(plan).reduce((a, b) => a + b, 0)}</b>
              </div>
              <div className="rounded-xl bg-black/35 p-2.5">
                <span className="text-amber-100/65">Doanh thu dự kiến</span>
                <b className="block text-lg text-amber-300">{fmtMoney(expectedRevenue)}</b>
              </div>
              <div className="rounded-xl bg-black/35 p-2.5">
                <span className="text-amber-100/65">Chi chợ còn thiếu</span>
                <b className="block text-lg text-sky-300">{fmtMoney(shortageCost)}</b>
              </div>
              <div className="rounded-xl bg-black/35 p-2.5">
                <span className="text-amber-100/65">Lãi gộp dự kiến</span>
                <b className={`block text-lg ${expectedRevenue - shortageCost >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                  {fmtMoney(expectedRevenue - shortageCost)}
                </b>
              </div>
            </div>
            {Object.keys(required).length === 0 ? (
              <p className="mt-2 text-sm text-amber-100/75">Chưa chọn món nào. Chọn preset hoặc tăng số phần ở từng món.</p>
            ) : (
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {Object.entries(required).sort((a, b) => b[1] - a[1]).map(([ingredientId, need]) => {
                  const ing = ingredientById(ingredientId);
                  const have = stock[ingredientId] ?? 0;
                  const missing = Math.max(0, need - have);
                  return (
                    <li key={ingredientId} className="flex items-center gap-2 rounded-xl bg-black/30 px-2.5 py-2 text-sm">
                      <span className="text-xl" aria-hidden="true">{ing?.icon}</span>
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{ing?.name}</b>
                        <span className="text-[11px] text-amber-100/65">
                          Cần {need} {ing?.unit} · kho {have}
                          {ing?.substituteId ? ` · thay bằng ${ingredientById(ing.substituteId)?.name}` : ""}
                        </span>
                      </span>
                      <span className={`rounded-full px-2 py-1 text-[11px] font-black ${
                        missing ? "bg-red-700 text-white" : "bg-emerald-500 text-emerald-950"}`}>
                        {missing ? `Thiếu ${missing}` : "Đủ"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={savePlan} disabled={!planDirty}
                aria-label="Lưu menu quán hôm nay"
                className="px-btn bg-sky-700 px-4 py-2.5 text-sm text-white disabled:opacity-40">
                {planDirty ? "Lưu menu hôm nay" : "✓ Menu đã lưu"}
              </button>
              <button type="button" onClick={() => autoCartFromShortage(false)}
                aria-label="Tự tạo danh sách mua từ nguyên liệu còn thiếu"
                className="px-btn flex items-center gap-1.5 bg-emerald-500 px-4 py-2.5 text-sm text-emerald-950">
                <Sparkles size={16} /> Tạo giỏ từ phần thiếu
              </button>
              <button type="button" onClick={() => autoCartFromShortage(true)}
                aria-label="Tạo giỏ mua bằng nguyên liệu thay thế khi có thể"
                className="px-btn bg-[#3a2c1e] px-4 py-2.5 text-sm text-amber-50">
                Dùng nguyên liệu thay thế
              </button>
              <button type="button" onClick={() => setTab("market")}
                aria-label="Sang bước đi chợ chọn sạp"
                className="px-btn bg-amber-500 px-4 py-2.5 text-sm text-[#2a1a05]">
                Đi chợ →
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "market" && (
        <div className="space-y-3">
          <div className="px-panel p-3">
            <h3 className="font-black text-amber-200">Chợ đầu hẻm — chọn sạp, chào người bán, so giá</h3>
            <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
              {MARKET_STALLS.filter((stall) => !stall.reqLevel || level >= stall.reqLevel).map((stall) => {
                const rep = market?.supplierRep[stall.id] ?? 0;
                const discount = market && market.bargainDay === game.day
                  ? market.bargainDiscount[stall.id] ?? 0 : 0;
                return (
                  <article key={stall.id}
                    className={`rounded-2xl p-2.5 ring-1 ${
                      selectedStall === stall.id ? "bg-amber-500/20 ring-amber-300" : "bg-black/30 ring-amber-100/15"}`}>
                    <button type="button" aria-pressed={selectedStall === stall.id}
                      aria-label={`Xem hàng tại ${stall.name}, ${stall.category}`}
                      onClick={() => {
                        setSelectedStall(selectedStall === stall.id ? "all" : stall.id);
                        setSellerLine(`${stall.seller}: “${stall.greeting}”`);
                      }}
                      className="w-full text-left">
                      <span className="flex items-center gap-2">
                        <span className="anim-floaty grid h-11 w-11 shrink-0 place-items-center rounded-full text-2xl ring-2"
                          style={{ background: `${stall.color}33`, ["--tw-ring-color" as string]: stall.color }}
                          aria-hidden="true">{stall.icon}</span>
                        <span className="min-w-0">
                          <b className="block truncate text-sm">{stall.name}</b>
                          <span className="block text-[11px] text-amber-100/65">
                            {stall.category} · thân {rep}/100
                            {supplierDiscountPct(rep) ? ` · giảm quen ${supplierDiscountPct(rep)}%` : ""}
                            {discount ? ` · mặc cả -${discount}%` : ""}
                          </span>
                        </span>
                      </span>
                    </button>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {([
                        ["than", "Chào hỏi thân tình"],
                        ["nhieu", "Mua nhiều bớt nhé"],
                        ["sogia", "So giá sạp khác"],
                      ] as const).map(([approach, label]) => (
                        <button key={approach} type="button"
                          aria-label={`Mặc cả với ${stall.seller}: ${label}`}
                          onClick={() => bargain(stall.id, approach)}
                          className="rounded-full bg-black/50 px-2 py-1 text-[10px] font-extrabold text-amber-100 ring-1 ring-amber-100/20">
                          {label}
                        </button>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
            {level < 10 && (
              <p className="mt-2 text-xs font-semibold text-amber-100/65">
                🔒 Chợ đầu mối bán sỉ mở ở Lv10. Người chơi miễn phí vẫn mua đủ mọi nguyên liệu cốt lõi ở các sạp thường.
              </p>
            )}
            {sellerLine && (
              <p role="status" className="anim-pop mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-[#2a1a05]">
                {sellerLine}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="flex min-w-52 flex-1 items-center gap-2 rounded-xl border border-amber-100/25 bg-black/35 px-3 py-2">
                <Search size={15} className="text-amber-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)}
                  aria-label="Tìm nguyên liệu ở chợ" placeholder="Tìm ốc, gà, rau, bia…"
                  className="w-full bg-transparent text-sm text-amber-50 outline-none placeholder:text-amber-100/40" />
              </label>
              <button type="button" aria-pressed={selectedStall === "all"}
                aria-label="Xem nguyên liệu ở mọi sạp"
                onClick={() => setSelectedStall("all")}
                className={`rounded-xl px-3 py-2 text-xs font-black ${
                  selectedStall === "all" ? "bg-amber-500 text-[#2a1a05]" : "bg-black/45 text-amber-50"}`}>
                Mọi sạp
              </button>
              <button type="button" onClick={() => autoCartFromShortage(false)}
                aria-label="Điền giỏ hàng từ danh sách nguyên liệu thiếu"
                className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-emerald-950">
                Điền giỏ theo menu
              </button>
            </div>
          </div>

          <div className="grid gap-2 md:grid-cols-2">
            {visibleIngredients.map((ing) => {
              const quality = qualityByIngredient[ing.id] ?? "tuoi";
              const offers = stallsForIngredient(ing.id, level)
                .map((stall) => marketOffer(
                  ing.id, stall.id, quoteCtx, quality,
                  market && market.boughtDay === game.day
                    ? market.boughtToday[`${stall.id}:${ing.id}`] ?? 0 : 0,
                ))
                .filter((offer): offer is NonNullable<typeof offer> => !!offer);
              const chosenStallId = offerByIngredient[ing.id]
                ?? [...offers].sort((a, b) => a.unitPriceK - b.unitPriceK)[0]?.stallId
                ?? ing.stallId;
              const chosen = offers.find((offer) => offer.stallId === chosenStallId) ?? offers[0];
              const shortage = shortages.find((x) => x.ingredientId === ing.id);
              const qty = qtyByIngredient[ing.id] ?? Math.max(1, shortage?.missing ?? 5);
              return (
                <article key={ing.id} className="px-panel p-3">
                  <div className="flex gap-2.5">
                    <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-500/30 to-emerald-500/20 text-4xl ring-1 ring-amber-100/25"
                      role="img" aria-label={`Hình nguyên liệu ${ing.name}`}>{ing.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <b>{ing.name}</b>
                        {ing.rare && <span className="rounded-full bg-purple-600 px-1.5 py-0.5 text-[9px] font-black text-white">HIẾM</span>}
                        {shortage && (
                          <span className="rounded-full bg-red-700 px-1.5 py-0.5 text-[9px] font-black text-white">
                            MENU THIẾU {shortage.missing}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] leading-snug text-amber-100/70">
                        {ing.origin} · hạn {ing.shelfDays} ngày · kho {stock[ing.id] ?? 0} {ing.unit}
                        {ing.substituteId ? ` · thay thế: ${ingredientById(ing.substituteId)?.name}` : ""}
                      </p>
                      {chosen && (
                        <p className="mt-1 text-sm font-black text-amber-300">
                          {fmtMoney(chosen.unitPriceK)}/{ing.unit}
                          <span className={chosen.trendPct > 0 ? "text-red-300" : "text-emerald-300"}>
                            {" "}{chosen.trendPct > 0 ? "▲" : chosen.trendPct < 0 ? "▼" : "■"} {Math.abs(chosen.trendPct)}% hôm qua
                          </span>
                          <span className="text-xs font-bold text-amber-100/70">
                            {" "}· tươi {chosen.freshness}/100 · còn {chosen.stock}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`So sánh sạp bán ${ing.name}`}>
                    {offers.map((offer) => {
                      const stall = stallById(offer.stallId);
                      return (
                        <button key={offer.stallId} type="button" aria-pressed={chosenStallId === offer.stallId}
                          aria-label={`Chọn ${stall?.name} bán ${ing.name} giá ${offer.unitPriceK}k, còn ${offer.stock}, độ tươi ${offer.freshness}`}
                          onClick={() => {
                            setOfferByIngredient((prev) => ({ ...prev, [ing.id]: offer.stallId }));
                            if (stall) setSellerLine(`${stall.seller}: “${stall.greeting}”`);
                          }}
                          className={`rounded-full px-2 py-1.5 text-[11px] font-extrabold ${
                            chosenStallId === offer.stallId
                              ? "bg-amber-500 text-[#2a1a05]" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
                          {stall?.seller}: {offer.unitPriceK}k · còn {offer.stock} · tươi {offer.freshness}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="flex rounded-full bg-black/45 p-0.5" role="group" aria-label={`Chất lượng ${ing.name}`}>
                      {(Object.keys(QUALITY_META) as MarketQuality[]).map((q) => (
                        <button key={q} type="button" aria-pressed={quality === q}
                          aria-label={`Chọn chất lượng ${QUALITY_META[q].label} cho ${ing.name}`}
                          onClick={() => setQualityByIngredient((prev) => ({ ...prev, [ing.id]: q }))}
                          className={`rounded-full px-2 py-1 text-[11px] font-black ${
                            quality === q ? "bg-emerald-500 text-emerald-950" : "text-amber-50"}`}>
                          {QUALITY_META[q].label}
                        </button>
                      ))}
                    </span>
                    <label className="ml-auto flex items-center gap-1 text-xs font-bold">
                      SL
                      <input type="number" min={1} max={500} value={qty}
                        aria-label={`Số lượng ${ing.name} muốn mua`}
                        onChange={(e) => setQtyByIngredient((prev) => ({
                          ...prev, [ing.id]: Math.max(1, Math.min(500, Number(e.target.value) || 1)),
                        }))}
                        className="w-16 rounded-lg bg-black/55 px-2 py-2 text-center font-black text-amber-50" />
                      {ing.unit}
                    </label>
                    <button type="button" disabled={!chosen || chosen.stock <= 0}
                      aria-label={`Thêm ${qty} ${ing.unit} ${ing.name} vào giỏ chợ`}
                      onClick={() => {
                        if (!chosen) return;
                        addToCart({
                          ingredientId: ing.id,
                          stallId: chosen.stallId,
                          quality,
                          qty: Math.min(qty, chosen.stock),
                        });
                        sfx("click");
                      }}
                      className="px-btn bg-emerald-500 px-3 py-2 text-xs text-emerald-950 disabled:opacity-40">
                      + Vào giỏ
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="px-panel sticky bottom-2 z-20 p-3 shadow-2xl" aria-label="Giỏ đi chợ">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex items-center gap-2 font-black text-amber-200">
                <ShoppingBasket size={18} /> Giỏ chợ {cartQty}/{capacity} đơn vị
              </h3>
              <span className="text-xs font-bold text-amber-100/70">
                Tạm tính {fmtMoney(cartSubtotal)}
                {bulkDiscount ? ` · giảm sỉ ${bulkPct}% -${fmtMoney(bulkDiscount)}` : ""}
                {fee ? ` · phí chở/giao ${fmtMoney(fee)}` : ""}
              </span>
              <b className={`ml-auto text-lg ${cartTotal > game.money ? "text-red-300" : "text-emerald-300"}`}>
                {fmtMoney(cartTotal)}
              </b>
            </div>
            {cart.length === 0 ? (
              <p className="mt-2 text-sm text-amber-100/75">
                Giỏ trống. Bấm “Điền giỏ theo menu” hoặc thêm từng nguyên liệu ở các sạp phía trên.
              </p>
            ) : (
              <ul className="mt-2 max-h-44 space-y-1.5 overflow-y-auto">
                {cart.map((line, idx) => {
                  const ing = ingredientById(line.ingredientId);
                  const stall = stallById(line.stallId);
                  const offer = marketOffer(line.ingredientId, line.stallId, quoteCtx, line.quality);
                  return (
                    <li key={`${line.stallId}-${line.ingredientId}-${line.quality}`}
                      className="flex items-center gap-2 rounded-xl bg-black/35 px-2.5 py-2 text-sm">
                      <span aria-hidden="true">{ing?.icon}</span>
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{ing?.name} ×{line.qty} {ing?.unit}</b>
                        <span className="text-[11px] text-amber-100/65">
                          {stall?.name} · {QUALITY_META[line.quality].label} · {offer?.unitPriceK ?? 0}k/{ing?.unit}
                        </span>
                      </span>
                      <b>{fmtMoney((offer?.unitPriceK ?? 0) * line.qty)}</b>
                      <button type="button" aria-label={`Xóa ${ing?.name} khỏi giỏ chợ`}
                        onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                        className="grid h-9 w-9 place-items-center rounded-lg bg-red-950 text-red-200">
                        <Trash2 size={15} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-3 grid gap-2 sm:grid-cols-3" role="group" aria-label="Cách chở nguyên liệu về quán">
              {(["tucho", "xemay", "giaotan"] as MarketTransport[]).map((mode) => {
                const meta = transportMeta(mode);
                return (
                  <button key={mode} type="button" aria-pressed={transport === mode}
                    aria-label={`Chọn ${meta.label}: ${meta.desc}`}
                    onClick={() => setTransport(mode)}
                    className={`rounded-xl px-3 py-2.5 text-left text-xs font-bold ring-1 ${
                      transport === mode ? "bg-amber-500 text-[#2a1a05] ring-amber-200" : "bg-black/40 text-amber-50 ring-amber-100/20"}`}>
                    <b className="flex items-center gap-1.5 text-sm">
                      {mode === "giaotan" ? <Truck size={15} /> : <ShoppingBasket size={15} />}
                      {meta.label}
                    </b>
                    {meta.desc} · {meta.energy ? `${meta.energy} năng lượng` : "0 năng lượng"}
                    {mode === "giaotan" && props.vipTier !== "free" ? " · VIP giảm phí giao" : ""}
                  </button>
                );
              })}
            </div>
            {cartQty > capacity && (
              <p role="alert" className="mt-2 rounded-lg bg-red-950/70 px-2.5 py-1.5 text-xs font-bold text-red-200">
                Giỏ vượt sức chứa {capacity} đơn vị. Bớt hàng, đi xe máy hoặc chọn giao tận quán.
              </p>
            )}
            {cartTotal > game.money && cart.length > 0 && (
              <p role="alert" className="mt-2 rounded-lg bg-red-950/70 px-2.5 py-1.5 text-xs font-bold text-red-200">
                Tiền quán còn {fmtMoney(game.money)}, chưa đủ trả giỏ {fmtMoney(cartTotal)}.
              </p>
            )}
            <button type="button" disabled={!cart.length || buying || cartQty > capacity}
              aria-label={`Thanh toán giỏ chợ ${fmtMoney(cartTotal)} bằng Tiền quán`}
              onClick={() => void purchase()}
              className="px-btn mt-3 flex w-full items-center justify-center gap-2 bg-emerald-500 px-4 py-3.5 text-base text-emerald-950 disabled:opacity-40">
              <Coins size={19} />
              {buying ? "Đang thanh toán với các sạp…" : `Thanh toán ${fmtMoney(cartTotal)} · nhập kho`}
            </button>
            <p className="mt-1.5 text-center text-[11px] font-semibold text-amber-100/60">
              Máy chủ tính lại giá/tồn sạp/sức chứa trước khi trừ Tiền quán.
            </p>
          </div>
        </div>
      )}

      {tab === "kho" && (
        <div className="space-y-3">
          {receipt.length > 0 && (
            <div className="rounded-2xl border border-emerald-300/40 bg-emerald-950/70 p-3" role="status" aria-label="Hóa đơn đi chợ">
              <h3 className="font-black text-emerald-200">🧾 Hóa đơn đi chợ — đã nhập kho</h3>
              <ul className="mt-1.5 space-y-0.5 text-sm text-emerald-50">
                {receipt.map((line, i) => <li key={i}>• {line}</li>)}
              </ul>
            </div>
          )}
          <div className="px-panel p-3">
            <h3 className="flex items-center gap-2 font-black text-sky-200">
              <Refrigerator size={18} /> Kho nguyên liệu theo lô & hạn dùng
            </h3>
            <p className="mt-1 text-xs font-semibold text-amber-100/70">
              Tủ/kho {stockQty}/{fridgeCap} đơn vị · dự phòng cũ {reserve} đơn vị dùng thay khi thiếu một ít.
              Lô hết hạn cuối ngày sẽ hỏng và tính vào lãng phí.
            </p>
            {lots.length === 0 ? (
              <p className="mt-2 rounded-xl bg-black/30 p-3 text-sm text-amber-100/80">
                Kho cụ thể đang trống. Sang bước Đi chợ mua theo menu, hoặc ca tối vẫn dùng {reserve} nguyên liệu dự phòng cũ.
              </p>
            ) : (
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {[...lots].sort((a, b) => a.expiresDay - b.expiresDay).map((lot) => {
                  const ing = ingredientById(lot.ingredientId);
                  const stall = stallById(lot.stallId);
                  const daysLeft = lot.expiresDay - game.day;
                  return (
                    <li key={lot.id} className="flex items-center gap-2 rounded-xl bg-black/30 px-2.5 py-2 text-sm">
                      <span className="text-2xl" aria-hidden="true">{ing?.icon}</span>
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{ing?.name} ×{lot.qty} {ing?.unit}</b>
                        <span className="text-[11px] text-amber-100/65">
                          {QUALITY_META[lot.quality].label} · chất lượng {lot.qualityScore}/100 · vốn {lot.unitCostK}k/{ing?.unit}
                          <br />Mua ngày {lot.boughtDay} ở {stall?.seller ?? "chợ"} · {ing?.storage === "lanh" ? "tủ lạnh" : ing?.storage === "dong" ? "ngăn đông" : ing?.storage === "kho" ? "kho khô" : "để tươi"}
                        </span>
                      </span>
                      <span className={`rounded-full px-2 py-1 text-[11px] font-black ${
                        daysLeft <= 0 ? "bg-red-700 text-white" : daysLeft === 1 ? "bg-amber-500 text-[#2a1a05]" : "bg-emerald-500 text-emerald-950"}`}>
                        {daysLeft <= 0 ? "Dùng hôm nay" : `Còn ${daysLeft + 1} ngày`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {unlockedDishes.filter((dish) => (plan[dish.id] ?? 0) > 0).map((dish) => {
                const canCook = dishPortionsFromStock(dish.id, stock);
                return (
                  <div key={dish.id} className="flex items-center gap-2 rounded-xl bg-black/30 px-2.5 py-2 text-sm">
                    <DishImage dishId={dish.id} className="h-10 w-10 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate">{dish.name}</b>
                      <span className="text-[11px] text-amber-100/65">Menu dự kiến {plan[dish.id]} phần</span>
                    </span>
                    <span className={`rounded-full px-2 py-1 text-[11px] font-black ${
                      canCook >= (plan[dish.id] ?? 0) ? "bg-emerald-500 text-emerald-950" : "bg-amber-500 text-[#2a1a05]"}`}>
                      Nấu được {canCook}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="px-panel p-3">
            <h3 className="flex items-center gap-2 font-black text-amber-200">
              <ChefHat size={18} /> Sơ chế trước ca tối
            </h3>
            <p className="mt-1 text-xs font-semibold text-amber-100/70">
              Sơ chế tốn năng lượng ban ngày, đổi lấy nấu nhanh và món ngon hơn buổi tối.
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {PREP_TASKS.map((task) => {
                const done = prepDone.includes(task.id);
                return (
                  <button key={task.id} type="button" disabled={done}
                    aria-label={done ? `Đã sơ chế ${task.name}` : `Sơ chế ${task.name}, tốn ${task.energy} năng lượng`}
                    onClick={() => doPrep(task.id)}
                    className={`rounded-2xl p-3 text-left ring-1 ${
                      done ? "bg-emerald-950/70 ring-emerald-300/50" : "bg-black/35 ring-amber-100/20"}`}>
                    <b className="flex items-center gap-2">
                      <span className="text-2xl" aria-hidden="true">{task.icon}</span>
                      {task.name} {done ? "✓" : ""}
                    </b>
                    <span className="mt-1 block text-xs leading-snug text-amber-100/75">{task.desc}</span>
                    <span className="mt-1.5 flex items-center gap-1 text-xs font-black text-amber-300">
                      <Zap size={13} /> {task.energy} năng lượng · nấu +{task.cookBonus}% · chất lượng +{task.qualityBonus}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {market?.lastReport && (
            <div className="px-panel p-3" aria-label="Tổng kết tồn kho và lãi lỗ ngày trước">
              <h3 className="flex items-center gap-2 font-black text-amber-200">
                <Package size={18} /> Tổng kết ngày {market.lastReport.day}
              </h3>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div className="rounded-xl bg-black/35 p-2.5">
                  <dt className="text-amber-100/65">Doanh thu + boa</dt>
                  <dd className="text-lg font-black text-amber-300">
                    {fmtMoney(market.lastReport.revenueK + market.lastReport.tipsK)}
                  </dd>
                </div>
                <div className="rounded-xl bg-black/35 p-2.5">
                  <dt className="text-amber-100/65">Chi đi chợ</dt>
                  <dd className="text-lg font-black text-sky-300">{fmtMoney(market.lastReport.marketSpendK)}</dd>
                </div>
                <div className="rounded-xl bg-black/35 p-2.5">
                  <dt className="text-amber-100/65">Lãng phí hết hạn</dt>
                  <dd className="text-lg font-black text-red-300">
                    {market.lastReport.wasteQty} đv · {fmtMoney(market.lastReport.wasteCostK)}
                  </dd>
                </div>
                <div className="rounded-xl bg-black/35 p-2.5">
                  <dt className="text-amber-100/65">Mang sang hôm nay</dt>
                  <dd className="text-lg font-black text-emerald-300">{market.lastReport.carriedQty} đơn vị</dd>
                </div>
              </dl>
              <p className="mt-2 text-sm font-semibold text-amber-100/85">
                Phục vụ {market.lastReport.served} món, {market.lastReport.lost} khách bỏ về.
                {market.lastReport.soldOutDishIds.length
                  ? ` Món hết nguyên liệu: ${market.lastReport.soldOutDishIds.map((id) => DISHES.find((d) => d.id === id)?.name ?? id).join(", ")}.`
                  : " Không món nào trong menu bị hết nguyên liệu."}
              </p>
              <p className="mt-1 rounded-xl bg-emerald-950/60 px-3 py-2 text-sm font-bold text-emerald-100">
                Gợi ý hôm nay: {market.lastReport.suggestion}
              </p>
            </div>
          )}

          <button type="button" onClick={() => props.onOpenShift(plan)}
            aria-label="Lưu menu và mở quán ca tối với kho nguyên liệu hiện tại"
            className="px-btn flex w-full items-center justify-center gap-2 bg-amber-500 px-4 py-3.5 text-base text-[#2a1a05]">
            <Moon size={19} /> Chuẩn bị xong — mở quán tối nay
          </button>
        </div>
      )}
    </section>
  );
}
