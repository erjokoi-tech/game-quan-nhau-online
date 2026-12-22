import { DISHES, type GameState } from "./gameData";
import {
  dishPortionsFromStock, ingredientById, recipeForDish, stockByIngredient,
  type MarketLot,
} from "../../server/src/marketCatalog";

export interface LotWarning {
  lot: MarketLot;
  ingredientName: string;
  icon: string;
  unit: string;
  daysLeft: number; // <0 đã quá hạn, 0 hết hạn hôm nay (ngày dùng cuối), 1 ngày mai
  status: "expired" | "today" | "soon";
  valueK: number;
}

export interface DishExpiry {
  dishId: string;
  dishName: string;
  planned: number;
  freshPortions: number;
  status: "expired" | "today" | "soon" | "ok" | "out";
  detail: string;
  soonestDaysLeft: number | null;
}

export function lotWarnings(game: GameState): LotWarning[] {
  const lots = game.market?.inventory ?? [];
  return lots
    .filter((lot) => lot.qty > 0)
    .map((lot) => {
      const ing = ingredientById(lot.ingredientId);
      const daysLeft = lot.expiresDay - game.day;
      return {
        lot,
        ingredientName: ing?.name ?? lot.ingredientId,
        icon: ing?.icon ?? "📦",
        unit: ing?.unit ?? "đv",
        daysLeft,
        status: (daysLeft < 0 ? "expired" : daysLeft === 0 ? "today" : "soon") as LotWarning["status"],
        valueK: Math.round(lot.qty * lot.unitCostK),
      };
    })
    .filter((w) => w.daysLeft <= 1)
    .sort((a, b) => a.daysLeft - b.daysLeft || b.valueK - a.valueK);
}

export function menuIsStale(game: GameState): boolean {
  const market = game.market;
  return !!market && market.planDay < game.day
    && Object.keys(market.menuPlan).length > 0;
}

export function dishExpiryList(game: GameState): DishExpiry[] {
  const market = game.market;
  const plan = market && market.planDay === game.day ? market.menuPlan : {};
  const lots = market?.inventory ?? [];
  const stock = stockByIngredient(lots, game.day);
  const dishIds = Object.keys(plan).length
    ? Object.keys(plan)
    : DISHES.map((d) => d.id);
  const out: DishExpiry[] = [];
  for (const dishId of dishIds) {
    const dish = DISHES.find((d) => d.id === dishId);
    if (!dish) continue;
    const recipe = recipeForDish(dishId);
    const ingredientIds = new Set<string>();
    for (const line of recipe) {
      ingredientIds.add(line.ingredientId);
      const sub = ingredientById(line.ingredientId)?.substituteId;
      if (sub) ingredientIds.add(sub);
    }
    const related = lots.filter((lot) => lot.qty > 0 && ingredientIds.has(lot.ingredientId));
    const freshPortions = dishPortionsFromStock(dishId, stock);
    const expiredLots = related.filter((lot) => lot.expiresDay < game.day);
    const todayLots = related.filter((lot) => lot.expiresDay === game.day);
    const soonLots = related.filter((lot) => lot.expiresDay === game.day + 1);
    const soonest = related.length
      ? Math.min(...related.map((lot) => lot.expiresDay - game.day)) : null;
    let status: DishExpiry["status"];
    let detail: string;
    if (freshPortions <= 0 && expiredLots.length > 0) {
      status = "expired";
      detail = `Nguyên liệu đã quá hạn (${expiredLots.map((l) => ingredientById(l.ingredientId)?.name ?? l.ingredientId).join(", ")}) — không nấu/bán được, bỏ lô cũ và mua tươi.`;
    } else if (freshPortions <= 0) {
      status = "out";
      detail = "Hết nguyên liệu tươi — mua thêm ở chợ hoặc gỡ khỏi menu hôm nay.";
    } else if (todayLots.length > 0) {
      status = "today";
      detail = `Còn nấu được ${freshPortions} phần nhưng nguyên liệu hết hạn hôm nay — bán ưu tiên/giảm giá trước khi bỏ.`;
    } else if (soonLots.length > 0) {
      status = "soon";
      detail = `Nguyên liệu hết hạn ngày mai — còn nấu được ${freshPortions} phần, đừng mua thêm món này.`;
    } else {
      status = "ok";
      detail = `Còn nấu được khoảng ${freshPortions} phần từ kho tươi.`;
    }
    out.push({
      dishId, dishName: dish.name, planned: plan[dishId] ?? 0,
      freshPortions, status, detail, soonestDaysLeft: soonest,
    });
  }
  const rank = { expired: 0, today: 1, out: 2, soon: 3, ok: 4 } as const;
  return out.sort((a, b) => rank[a.status] - rank[b.status]
    || (a.soonestDaysLeft ?? 99) - (b.soonestDaysLeft ?? 99));
}

/** Số cảnh báo hiện badge: lô quá hạn/hôm nay + món quá hạn/hôm nay + menu cũ. */
export function expiryBadgeCount(game: GameState): number {
  const lots = lotWarnings(game).filter((w) => w.status !== "soon").length;
  const dishes = dishExpiryList(game)
    .filter((d) => d.planned > 0 && (d.status === "expired" || d.status === "today")).length;
  return lots + dishes + (menuIsStale(game) ? 1 : 0);
}

export function expiryLabel(daysLeft: number): string {
  if (daysLeft < 0) return `đã quá hạn ${-daysLeft} ngày`;
  if (daysLeft === 0) return "hết hạn hôm nay (ngày dùng cuối)";
  if (daysLeft === 1) return "hết hạn ngày mai";
  return `còn ${daysLeft} ngày`;
}
