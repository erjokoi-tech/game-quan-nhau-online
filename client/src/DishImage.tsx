import dishesSheet from "./assets/dishes.webp";
import { DISHES } from "./gameData";

/** Ảnh món ăn thật từ sprite sheet 3x3 (món vùng miền dùng ô hình gần nhất). */
const DISH_SPRITE: Record<string, [number, number]> = {
  peanut: [0, 0], tea: [1, 0], beer: [2, 0], water: [1, 0], soda: [1, 0],
  squid: [0, 1], tofu: [1, 1], snail: [2, 1],
  chicken: [0, 2], hotpot: [1, 2], beef: [2, 2],
  "lau-mam": [1, 2], "ga-dalat": [0, 2], "hai-san": [0, 1], "bun-bo": [1, 2],
  "bia-hoi-hn": [2, 0], "nem-chua": [0, 0], "lau-phu-quoc": [1, 2],
  "muc-mot-nang": [0, 1], "oc-huong": [2, 1], signature: [2, 2],
};

/** Biểu tượng riêng từng món để món dùng chung ô hình vẫn nhận ra ngay. */
const DISH_BADGE: Record<string, string> = {
  water: "💧", soda: "🥤",
  ...Object.fromEntries(DISHES.map((d) => [d.id, d.icon])),
};

export function DishImage({ dishId, className = "", badge = false }: {
  dishId: string; className?: string; badge?: boolean;
}) {
  const [col, row] = DISH_SPRITE[dishId] ?? [0, 0];
  return (
    <span aria-hidden="true" className={`relative block shrink-0 overflow-hidden bg-cover ${className}`}
      style={{
        backgroundImage: `url(${dishesSheet})`,
        backgroundSize: "300% 300%",
        backgroundPosition: `${col * 50}% ${row * 50}%`,
      }}>
      {badge && (
        <span className="absolute bottom-1 right-1 grid h-6 w-6 place-items-center rounded-full bg-black/65 text-[13px] leading-none ring-1 ring-amber-100/40">
          {DISH_BADGE[dishId] ?? "🍽️"}
        </span>
      )}
    </span>
  );
}
