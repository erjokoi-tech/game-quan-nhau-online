import { useMemo, useState, type ReactNode } from "react";
import { DISHES, tierForLevel, type GameState } from "./gameData";
import {
  MATERIALS, PERMITS, TAVERN_SCENE_STYLES, UPGRADE_TRACKS,
  activeUpgradeLevel, complianceRisks, complianceScore, defaultOwnerOpsState, computeFinanceModel,
  expectedFineKPerDay, materialById, materialsForTrack, noiseDbEstimate, opsHash,
  rentBillK, repairCostK, sceneFirstPurchaseK, sceneStyleById, summarizeLedger, upgradeBuildDays,
  upgradeConditionPct, upgradeCostK, upgradeDailyCosts, upgradeReqLevel,
  type ComplianceEvent, type ComplianceInputs, type ComplianceKind,
  type OwnerOpsState, type SceneStyleId, type UpgradeTrackId,
} from "../../server/src/ownerOpsCatalog";
import { ingredientById, recipeForDish } from "../../server/src/marketCatalog";
import { dishExpiryList, expiryLabel, lotWarnings, menuIsStale } from "./expiry";
import {
  AlertTriangle, Building2, Calculator, CalendarClock, ClipboardCheck,
  Hammer, Landmark, LayoutGrid, ShieldCheck, Store, Timer, Wallet,
} from "lucide-react";

export type OwnerOpsTab = "expiry" | "scene" | "upgrade" | "finance" | "compliance";
export interface OwnerOpsPurchaseReq {
  kind: "scene" | "upgrade" | "repair" | "permit";
  sceneStyleId?: string;
  trackId?: string;
  materialId?: string;
  permitId?: string;
}

const fmt = (k: number) => `${Math.round(k).toLocaleString("vi-VN")}k`;
const fmtSigned = (k: number) => `${k >= 0 ? "+" : "−"}${fmt(Math.abs(k))}`;

export function complianceInputsOf(game: GameState, tables: number): ComplianceInputs {
  const lots = lotWarnings(game);
  return {
    day: game.day,
    scene: sceneStyleById(game.ownerOps?.sceneStyleId),
    tables,
    expiredCount: lots.filter((w) => w.status === "expired").length
      + dishExpiryList(game).filter((d) => d.status === "expired" && d.planned > 0).length,
    expiringTodayCount: lots.filter((w) => w.status === "today").length,
    karaokeVolumeLimit: game.ownerKaraoke?.volumeLimit ?? 80,
    karaokeCurfewHour: game.ownerKaraoke?.curfewHour ?? 23,
    speakerLevel: game.ownerKaraoke?.speakerLevel ?? 1,
  };
}

const KIND_META: Record<ComplianceKind, { title: string; speaker: string; icon: string; dialogue: string }> = {
  landlord: { title: "Chủ nhà thu tiền thuê", speaker: "Ông Sáu — chủ nhà", icon: "🏠", dialogue: "Con ơi, tới kỳ tiền nhà rồi. Mình xem hóa đơn rõ ràng rồi tính tiếp nghe." },
  sidewalk: { title: "Nhắc trật tự vỉa hè", speaker: "Chị tổ trưởng dân phố", icon: "🚶", dialogue: "Bàn ghế/biển hiệu đang lấn lối đi bộ. Quán thu vào trong vạch giúp chị nhé." },
  noise: { title: "Hàng xóm nhắc tiếng ồn", speaker: "Bác Năm — hàng xóm", icon: "🔊", dialogue: "Karaoke khuya quá, nhà bác có người già. Giảm âm lượng và ngừng sớm giúp bác." },
  smoke: { title: "Nhắc khói bếp", speaker: "Cô Tư — nhà bên", icon: "💨", dialogue: "Khói bếp than bay thẳng vào nhà cô. Quán tính cách hút khói giúp cô với." },
  hygiene: { title: "Kiểm tra vệ sinh (mô phỏng)", speaker: "Anh cán bộ vệ sinh khu phố", icon: "🧼", dialogue: "Mình kiểm tra bếp, kho và khu rửa tay theo danh sách này nhé." },
  expiry: { title: "Kiểm tra hạn thực phẩm (mô phỏng)", speaker: "Chị cán bộ an toàn thực phẩm", icon: "⏰", dialogue: "Có nguyên liệu/món quá hạn trong kho hoặc menu. Phải loại bỏ ngay, không được bán." },
  fire: { title: "Kiểm tra PCCC (mô phỏng)", speaker: "Anh tổ PCCC khu phố", icon: "🧯", dialogue: "Bình chữa cháy, lối thoát và biển báo cần đầy đủ trước khi quán đông." },
  signage: { title: "Nhắc biển hiệu", speaker: "Chị tổ trưởng dân phố", icon: "🪧", dialogue: "Biển hiệu đang che lối đi/chưa đúng vị trí. Mình chỉnh lại cho gọn nhé." },
  parking: { title: "Nhắc đỗ xe", speaker: "Anh dân phòng khu phố", icon: "🛵", dialogue: "Xe khách đỗ tràn xuống lòng đường, dễ kẹt xe ở góc quán." },
  waste: { title: "Nhắc rác & nước thải", speaker: "Cô lao công khu phố", icon: "♻️", dialogue: "Rác và nước rửa để trước quán gây mùi. Phân loại và dọn gọn giúp cô." },
};

export function buildComplianceEvent(
  game: GameState, tables: number, kind: ComplianceKind,
): ComplianceEvent {
  const ops = game.ownerOps!;
  const input = complianceInputsOf(game, tables);
  const risks = complianceRisks(ops, input);
  const meta = KIND_META[kind];
  const violations = ops.compliance.violations[kind] ?? 0;
  const severity = (violations >= 2 ? 3 : violations >= 1 ? 2 : 1) as 1 | 2 | 3;
  const risk = risks.find((r) => r.kind === kind);
  const checklist: ComplianceEvent["checklist"] = [];
  if (kind === "landlord") {
    const bill = rentBillK(ops, game.day);
    checklist.push(
      { label: `Tiền thuê 7 ngày — ${input.scene.name}`, ok: bill.overdueDays === 0, detail: fmt(bill.rentK) },
      { label: "Điện nước/phí mặt bằng kỳ này", ok: true, detail: fmt(bill.utilitiesK) },
      { label: "Phí chậm (2%/ngày quá hạn, mô phỏng)", ok: bill.lateFeeK === 0, detail: bill.lateFeeK ? fmt(bill.lateFeeK) : "Chưa quá hạn" },
      { label: "Tiền cọc đang giữ", ok: true, detail: fmt(ops.rent.depositK) },
      { label: "Quan hệ với chủ nhà", ok: ops.rent.relationship >= 50, detail: `${ops.rent.relationship}/100` },
    );
    return {
      id: `rent-${game.day}-${ops.rent.nextDueDay}`, kind, day: game.day,
      severity: bill.overdueDays >= 3 ? 3 : bill.overdueDays > 0 ? 2 : 1,
      title: meta.title, speaker: meta.speaker,
      dialogue: bill.overdueDays > 0
        ? `Quán đã quá hạn ${bill.overdueDays} ngày rồi con. Mình thanh toán hoặc hẹn rõ ngày giúp ông.`
        : meta.dialogue,
      checklist, amountK: bill.totalK, dueDay: ops.rent.nextDueDay,
    };
  }
  const okByKind: Record<string, Array<[string, boolean, string]>> = {
    sidewalk: [
      ["Lối đi bộ thông thoáng", ops.compliance.layoutMode === "inside", ops.compliance.layoutMode === "inside" ? "Bàn trong ranh giới" : "Bàn còn ra vỉa hè"],
      ["Vạch ranh giới vỉa hè", ops.compliance.boundaryOn, ops.compliance.boundaryOn ? "Đã kẻ vạch" : "Chưa kẻ vạch"],
      ["Hồ sơ sử dụng vỉa hè (mô phỏng)", !!ops.compliance.permits["via-he"], ops.compliance.permits["via-he"] ? "Đã có" : "Chưa có"],
    ],
    noise: [
      ["Âm lượng ước tính", noiseDbEstimate(ops, input) <= ops.compliance.noiseLimitDb, `${noiseDbEstimate(ops, input)} dB / giới hạn ${ops.compliance.noiseLimitDb} dB`],
      ["Giờ ngừng karaoke", input.karaokeCurfewHour <= 23, `${input.karaokeCurfewHour}h`],
      ["Cách âm", activeUpgradeLevel(ops, "sound", game.day) >= 2, `Cấp ${activeUpgradeLevel(ops, "sound", game.day)}/5`],
    ],
    hygiene: [
      ["Khu sơ chế/rửa tay", activeUpgradeLevel(ops, "hygiene", game.day) >= 2, `Cấp vệ sinh ${activeUpgradeLevel(ops, "hygiene", game.day)}/5`],
      ["Hồ sơ ATTP (mô phỏng)", !!ops.compliance.permits.attp, ops.compliance.permits.attp ? "Đã có" : "Chưa có"],
      ["Hàng quá hạn trong kho", input.expiredCount === 0, input.expiredCount ? `${input.expiredCount} mục quá hạn` : "Sạch"],
    ],
    expiry: [
      ["Nguyên liệu quá hạn", input.expiredCount === 0, input.expiredCount ? `${input.expiredCount} mục phải loại bỏ` : "Không có"],
      ["Hàng hết hạn hôm nay", input.expiringTodayCount === 0, `${input.expiringTodayCount} lô hết hạn hôm nay`],
      ["Kho lạnh", activeUpgradeLevel(ops, "cold", game.day) >= 2, `Cấp ${activeUpgradeLevel(ops, "cold", game.day)}/5`],
    ],
    fire: [
      ["Thiết bị PCCC (mô phỏng)", activeUpgradeLevel(ops, "safety", game.day) >= 2, `Cấp an toàn ${activeUpgradeLevel(ops, "safety", game.day)}/5`],
      ["Hồ sơ PCCC (mô phỏng)", !!ops.compliance.permits.pccc, ops.compliance.permits.pccc ? "Đã có" : "Chưa có"],
      ["Lối thoát thông thoáng", ops.compliance.layoutMode !== "sidewalk", ops.compliance.layoutMode],
    ],
  };
  const rows = okByKind[kind] ?? [
    ["Hiện trạng quán", (risk?.riskPct ?? 50) < 45, risk?.reason ?? ""],
    ["Nâng cấp liên quan", activeUpgradeLevel(ops, kind === "smoke" ? "kitchen" : kind === "signage" ? "facade" : "hygiene", game.day) >= 2, "Xem tab Nâng cấp"],
    ["Số lần bị nhắc trước", violations === 0, `${violations} lần`],
  ];
  for (const [label, ok, detail] of rows) checklist.push({ label, ok, detail });
  const fine = Math.round((risk?.fineK ?? 300) * (severity === 1 ? 0.5 : severity === 2 ? 1 : 1.8));
  return {
    id: `${kind}-${game.day}-${violations}`, kind, day: game.day, severity,
    title: meta.title, speaker: meta.speaker, dialogue: meta.dialogue,
    checklist, amountK: fine, dueDay: game.day + 2,
  };
}

/** Sự kiện đến hạn tự nhiên: tiền nhà trước, sau đó rủi ro cao nhất (có cooldown). */
export function dueComplianceEvent(game: GameState, tables: number): ComplianceEvent | null {
  const ops = game.ownerOps;
  if (!ops || ops.pendingEvent) return null;
  const installmentDue = ops.rent.installments.some((i) => i.dueDay <= game.day);
  if (game.day >= ops.rent.nextDueDay || installmentDue) {
    return buildComplianceEvent(game, tables, "landlord");
  }
  if (game.day - ops.compliance.lastEventDay < 3) return null;
  const input = complianceInputsOf(game, tables);
  const risks = complianceRisks(ops, input).filter((r) => r.riskPct >= 42);
  for (const risk of risks) {
    const roll = opsHash(`${game.day}|${ops.sceneStyleId}|${risk.kind}`) % 100;
    if (roll < risk.riskPct) return buildComplianceEvent(game, tables, risk.kind);
  }
  return null;
}

export function complianceEventVisual(event: ComplianceEvent) {
  const meta = KIND_META[event.kind];
  return {
    key: event.id,
    animation: "argue" as const,
    locationId: event.kind === "landlord" ? "table" as const
      : event.kind === "noise" || event.kind === "sidewalk" ? "sidewalk" as const
      : "street" as const,
    icon: meta.icon,
    severity: event.severity + 1,
    tone: "tense" as const,
    speaker: event.speaker,
    dialogueText: event.dialogue,
    escalated: event.severity >= 3,
  };
}

export function OwnerOpsPanel({ game, level, tables, initialTab, mutate, onPurchase, onOpenMarket, onPreviewScene, onMeetNpc, errandReady, onStartErrand }: {
  game: GameState;
  level: number;
  tables: number;
  initialTab: OwnerOpsTab;
  mutate: (fn: (g: GameState, msgs: string[]) => void) => void;
  onPurchase: (req: OwnerOpsPurchaseReq) => Promise<{ ok: boolean; error: string | null; receipt: string[] }>;
  onOpenMarket: () => void;
  onPreviewScene: (styleId: SceneStyleId) => void;
  onMeetNpc: () => void;
  /** Đã đi gặp NPC tương ứng hôm nay chưa (không xử lý giấy tờ từ xa). */
  errandReady: (kind: string) => boolean;
  onStartErrand: (kind: string, label: string) => void;
}) {
  const ops = game.ownerOps ?? defaultOwnerOpsState(game.day);
  const [tab, setTab] = useState<OwnerOpsTab>(initialTab);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [scenePick, setScenePick] = useState<SceneStyleId>(ops.sceneStyleId);
  const [trackPick, setTrackPick] = useState<UpgradeTrackId>("facade");
  const [materialPick, setMaterialPick] = useState<string>("");
  const scene = sceneStyleById(ops.sceneStyleId);
  const input = useMemo(() => complianceInputsOf(game, tables), [game, tables]);
  const lots = lotWarnings(game);
  const dishes = dishExpiryList(game);
  const stale = menuIsStale(game);

  const buy = async (req: OwnerOpsPurchaseReq, label: string) => {
    // Đổi nhà ngay: cảnh quán chuyển tức thì, không phải đi gặp chủ nhà trước.
    const errandKind = req.kind === "upgrade" || req.kind === "repair" ? "material"
      : req.kind === "permit" ? "authority" : null;
    if (errandKind && !errandReady(errandKind)) {
      onStartErrand(errandKind,
        errandKind === "material" ? "Gặp người bán vật liệu / thợ thi công"
          : errandKind === "authority" ? "Tới tổ dân phố làm giấy tờ"
            : "Gặp chủ nhà bàn chuyện mặt bằng");
      return;
    }
    setBusy(label);
    setNotice("");
    try {
      const r = await onPurchase(req);
      setNotice(r.ok ? (r.receipt.join(" · ") || "Đã xong.") : (r.error ?? "Không thực hiện được."));
    } finally {
      setBusy("");
    }
  };

  const tabs: Array<[OwnerOpsTab, string, typeof Timer]> = [
    ["expiry", "Hạn dùng", Timer],
    ["scene", "Cảnh quán", LayoutGrid],
    ["upgrade", "Nâng cấp", Hammer],
    ["finance", "Lãi lỗ · hoà vốn", Calculator],
    ["compliance", "Chủ nhà · tuân thủ", ShieldCheck],
  ];

  return (
    <section className="px-panel mt-2 p-3" aria-label="Vận hành quán của chủ quán">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-1.5 text-base font-extrabold">
          <Store size={18} className="text-amber-400" /> Vận hành quán
        </h3>
        <span className="rounded-full bg-black/40 px-2 py-0.5 text-[11px] font-bold">
          {scene.icon} {scene.name} · thuê {fmt(scene.rentKPerDay)}/ngày
        </span>
        <span className="rounded-full bg-black/40 px-2 py-0.5 text-[11px] font-bold">
          Tiền quán {fmt(game.money)}
        </span>
        {ops.compliance.closedUntilDay >= game.day && (
          <span className="rounded-full bg-red-800 px-2 py-0.5 text-[11px] font-black text-red-50">
            Tạm đóng tới hết ngày {ops.compliance.closedUntilDay}
          </span>
        )}
      </div>
      <div className="mt-2 flex gap-1 overflow-x-auto pb-1" role="tablist" aria-label="Mục vận hành quán">
        {tabs.map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id}
            aria-label={label} onClick={() => setTab(id)}
            className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-extrabold ${
              tab === id ? "bg-amber-600 text-[#2a1a05]" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"}`}>
            <Icon size={13} /> {label}
            {id === "expiry" && lots.some((w) => w.status !== "soon") && (
              <span className="rounded-full bg-red-600 px-1 text-[10px] text-white">
                {lots.filter((w) => w.status !== "soon").length}
              </span>
            )}
            {id === "compliance" && ops.pendingEvent && (
              <span className="rounded-full bg-red-600 px-1 text-[10px] text-white">!</span>
            )}
          </button>
        ))}
      </div>
      {notice && (
        <p role="status" className="mt-2 rounded-xl bg-black/45 px-3 py-2 text-xs font-bold text-amber-100 ring-1 ring-amber-100/20">
          {notice}
        </p>
      )}

      {tab === "expiry" && (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-[var(--dim)]">
            Sắp xếp theo hạn gần nhất. Hàng <b className="text-red-300">đã quá hạn không nấu/bán được</b> —
            bỏ lô cũ, gỡ món khỏi menu hoặc mua tươi. Hàng hết hạn hôm nay nên bán ưu tiên/giảm giá.
            Khách chỉ thấy “hết món”, không thấy chi tiết quá hạn.
          </p>
          {stale && (
            <div className="rounded-xl border border-red-300/40 bg-red-950/50 p-2.5 text-xs font-bold text-red-100">
              ⚠️ Thực đơn ngày {game.market?.planDay} đã quá hạn (hôm nay ngày {game.day}).
              <button type="button" className="px-btn ml-2 bg-red-700 px-2.5 py-1 text-[11px] text-white"
                aria-label="Bỏ thực đơn quá hạn và lên menu mới"
                onClick={() => mutate((g, msgs) => {
                  if (g.market) {
                    g.market.lastMenuPlan = { ...g.market.menuPlan };
                    g.market.menuPlan = {};
                    g.market.planDay = g.day;
                  }
                  msgs.push("Đã bỏ thực đơn quá hạn. Lên menu mới ở Đi chợ nhé.");
                })}>
                Bỏ menu cũ, lên menu mới
              </button>
              <button type="button" className="px-btn ml-1.5 bg-black/50 px-2.5 py-1 text-[11px] text-amber-50"
                onClick={onOpenMarket}>Đi chợ</button>
            </div>
          )}
          <h4 className="text-xs font-black uppercase tracking-wide text-amber-300">Lô nguyên liệu sắp/đã hết hạn</h4>
          {lots.length === 0 && <p className="text-xs text-[var(--dim)]">Kho không có lô nào hết hạn trong 1 ngày tới. Tốt!</p>}
          <ul className="space-y-1.5">
            {lots.map((w) => (
              <li key={w.lot.id} className={`flex flex-wrap items-center gap-2 rounded-xl px-2.5 py-2 text-xs ring-1 ${
                w.status === "expired" ? "bg-red-950/60 ring-red-300/40"
                : w.status === "today" ? "bg-amber-950/60 ring-amber-300/40" : "bg-black/35 ring-amber-100/15"}`}>
                <span className="font-extrabold">{w.icon} {w.ingredientName}</span>
                <span>{w.lot.qty} {w.unit} · giá trị {fmt(w.valueK)}</span>
                <span className={`rounded-full px-2 py-0.5 font-black ${w.status === "expired" ? "bg-red-600 text-white" : "bg-amber-600 text-[#2a1a05]"}`}>
                  {expiryLabel(w.daysLeft)}
                </span>
                {w.status === "expired" && (
                  <button type="button" aria-label={`Bỏ lô ${w.ingredientName} đã quá hạn`}
                    className="px-btn ml-auto bg-red-700 px-2.5 py-1 text-[11px] text-white"
                    onClick={() => mutate((g, msgs) => {
                      if (!g.market) return;
                      const lot = g.market.inventory.find((l) => l.id === w.lot.id);
                      if (lot) g.ingredients = Math.max(0, g.ingredients - lot.qty);
                      g.market.inventory = g.market.inventory.filter((l) => l.id !== w.lot.id);
                      msgs.push(`Đã bỏ lô ${w.ingredientName} quá hạn (${fmt(w.valueK)} hao hụt). Mua tươi ở chợ để bán tiếp.`);
                    })}>
                    Bỏ lô quá hạn
                  </button>
                )}
                {w.status === "today" && (
                  <span className="ml-auto text-[11px] font-bold text-amber-200">Nấu/bán hôm nay, mai là lãng phí</span>
                )}
              </li>
            ))}
          </ul>
          <h4 className="pt-1 text-xs font-black uppercase tracking-wide text-amber-300">Món trong menu hôm nay theo hạn</h4>
          <ul className="space-y-1.5">
            {dishes.filter((d) => d.planned > 0 || d.status === "expired" || d.status === "today").slice(0, 14).map((d) => {
              const discount = ops.discounts[d.dishId]?.day === game.day ? ops.discounts[d.dishId]!.pct : 0;
              return (
                <li key={d.dishId} className="rounded-xl bg-black/35 px-2.5 py-2 text-xs ring-1 ring-amber-100/15">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold">{DISHES.find((x) => x.id === d.dishId)?.icon} {d.dishName}</span>
                    {d.planned > 0 && <span className="rounded-full bg-black/50 px-2 py-0.5 font-bold">menu {d.planned} phần</span>}
                    <span className={`rounded-full px-2 py-0.5 font-black ${
                      d.status === "expired" || d.status === "out" ? "bg-red-600 text-white"
                      : d.status === "today" ? "bg-amber-600 text-[#2a1a05]" : "bg-emerald-700 text-emerald-50"}`}>
                      {d.status === "expired" ? "Quá hạn — không bán" : d.status === "today" ? "Hết hạn hôm nay"
                        : d.status === "soon" ? "Hết hạn ngày mai" : d.status === "out" ? "Hết nguyên liệu" : "Còn tươi"}
                    </span>
                    {discount > 0 && <span className="rounded-full bg-emerald-600 px-2 py-0.5 font-black text-emerald-950">Giảm {discount}% hôm nay</span>}
                  </div>
                  <p className="mt-1 text-[var(--dim)]">{d.detail}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(d.status === "today" || d.status === "soon") && [10, 20, 30].map((pct) => (
                      <button key={pct} type="button" aria-label={`Giảm giá ${d.dishName} ${pct}% hôm nay để bán trước khi hết hạn`}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${discount === pct ? "bg-emerald-500 text-emerald-950" : "bg-black/50 text-amber-50 ring-1 ring-amber-100/25"}`}
                        onClick={() => mutate((g, msgs) => {
                          if (!g.ownerOps) return;
                          g.ownerOps.discounts[d.dishId] = { pct, day: g.day };
                          msgs.push(`${d.dishName} giảm ${pct}% hôm nay để bán trước khi hết hạn.`);
                        })}>
                        Giảm {pct}%
                      </button>
                    ))}
                    {d.planned > 0 && (
                      <button type="button" aria-label={`Gỡ ${d.dishName} khỏi menu hôm nay`}
                        className="rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-extrabold text-red-200 ring-1 ring-red-200/30"
                        onClick={() => mutate((g, msgs) => {
                          if (g.market) delete g.market.menuPlan[d.dishId];
                          msgs.push(`Đã gỡ ${d.dishName} khỏi menu hôm nay. Khách sẽ thấy món này hết/hôm nay không bán.`);
                        })}>
                        Gỡ khỏi menu
                      </button>
                    )}
                    {(d.status === "expired" || d.status === "out") && (
                      <button type="button" className="rounded-full bg-amber-600 px-2.5 py-1 text-[11px] font-extrabold text-[#2a1a05]"
                        aria-label={`Đi chợ mua nguyên liệu tươi thay cho ${d.dishName}`} onClick={onOpenMarket}>
                        Mua tươi thay thế
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {dishes.every((d) => d.planned === 0) && (
            <p className="text-xs text-[var(--dim)]">Chưa lên menu hôm nay — vào Đi chợ để chọn món, hệ thống sẽ cảnh báo hạn theo từng món.</p>
          )}
        </div>
      )}

      {tab === "scene" && (
        <SceneTab game={game} level={level} ops={ops} pick={scenePick} setPick={setScenePick}
          busy={busy} onBuy={(id) => void buy({ kind: "scene", sceneStyleId: id }, "scene")}
          onPreview={onPreviewScene} />
      )}

      {tab === "upgrade" && (
        <UpgradeTab game={game} level={level} ops={ops} trackPick={trackPick} setTrackPick={setTrackPick}
          materialPick={materialPick} setMaterialPick={setMaterialPick} busy={busy}
          onBuy={(trackId, materialId) => void buy({ kind: "upgrade", trackId, materialId }, "upgrade")}
          onRepair={(trackId) => void buy({ kind: "repair", trackId }, "repair")} />
      )}

      {tab === "finance" && (
        <FinanceTab game={game} level={level} tables={tables} ops={ops} mutate={mutate} />
      )}

      {tab === "compliance" && (
        <ComplianceTab game={game} tables={tables} ops={ops} input={input} mutate={mutate}
          busy={busy} onMeetNpc={onMeetNpc} setTab={setTab}
          errandReady={errandReady} onStartErrand={onStartErrand}
          onBuyPermit={(permitId) => void buy({ kind: "permit", permitId }, "permit")} />
      )}
    </section>
  );
}

/** Silhouette riêng từng concept — nhận ra quán không cần đọc tên. */
function ConceptSilhouette({ styleId }: { styleId: SceneStyleId }) {
  const common = "absolute inset-0 h-full w-full";
  switch (styleId) {
    case "hem-saigon": return (
      <svg viewBox="0 0 320 112" className={common} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <rect width="320" height="112" fill="#1c2a44" />
        <polygon points="0,0 118,0 138,112 0,112" fill="#6e5f4a" />
        <polygon points="320,0 202,0 182,112 320,112" fill="#5d6e66" />
        <polygon points="118,0 202,0 182,112 138,112" fill="#2c2620" />
        {[18, 46, 74].map((y) => <g key={y}><rect x="52" y={y} width="26" height="16" fill="#e0a05e" opacity="0.85" /><rect x="242" y={y + 8} width="26" height="16" fill="#e0a05e" opacity="0.7" /></g>)}
        <path d="M70 8 Q160 34 250 6 M60 26 Q160 52 260 24" stroke="#101216" strokeWidth="2.4" fill="none" />
        {[92, 128, 160, 192, 228].map((x, i) => <circle key={x} cx={x} cy={22 + Math.sin(i) * 5} r="3.4" fill="#f0b45e" />)}
        <rect x="112" y="82" width="30" height="12" fill="#2b4f9e" /><rect x="180" y="88" width="30" height="12" fill="#2b4f9e" />
        <circle cx="160" cy="96" r="7" fill="#c9a44e" /><rect x="150" y="98" width="20" height="8" rx="3" fill="#3d434d" />
      </svg>);
    case "goc-nga-tu": return (
      <svg viewBox="0 0 320 112" className={common} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <rect width="320" height="112" fill="#24304e" />
        <rect x="0" y="72" width="320" height="40" fill="#33373f" />
        <polygon points="196,112 320,112 320,40 252,72" fill="#2c3038" />
        <rect x="18" y="26" width="150" height="52" fill="#a88a5e" />
        <rect x="18" y="18" width="150" height="12" fill="#7a2630" />
        {[34, 66, 98, 130].map((x) => <rect key={x} x={x} y="42" width="20" height="24" fill="#e0a05e" opacity="0.85" />)}
        <rect x="232" y="8" width="7" height="72" fill="#3d434d" />
        <rect x="206" y="6" width="60" height="15" rx="3" fill="#7a2630" />
        <rect x="212" y="25" width="48" height="13" rx="3" fill="#1d4a5e" />
        <rect x="218" y="42" width="36" height="12" rx="3" fill="#5d4630" />
        {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={30 + i * 34} y="92" width="20" height="6" fill="#e8e2d2" opacity="0.85" transform={`skewX(-24)`} />)}
        <circle cx="282" cy="66" r="6" fill="#c93a2a" /><circle cx="282" cy="80" r="6" fill="#3d8b5f" />
      </svg>);
    case "ven-song": return (
      <svg viewBox="0 0 320 112" className={common} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <defs><linearGradient id="raftSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2c2a44" /><stop offset="1" stopColor="#c97a4a" /></linearGradient></defs>
        <rect width="320" height="112" fill="url(#raftSky)" />
        <circle cx="52" cy="52" r="17" fill="#e8a85e" />
        <rect y="66" width="320" height="46" fill="#24404e" />
        {[78, 88, 98].map((y, i) => <path key={y} d={`M0 ${y} Q80 ${y - 5} 160 ${y} T320 ${y}`} stroke="#e09a52" strokeWidth="2" fill="none" opacity={0.55 - i * 0.13} />)}
        {[62, 128, 194, 252].map((x) => <g key={x}><ellipse cx={x} cy="82" rx="30" ry="8" fill="#6e5136" /><rect x={x - 13} y="66" width="26" height="9" fill="#7a5a38" /></g>)}
        <path d="M88 80 L104 80 M154 80 L170 80 M220 80 L226 80" stroke="#8a6b4a" strokeWidth="5" />
        <polygon points="18,66 58,66 38,44" fill="#8a7a4a" /><rect x="24" y="66" width="28" height="14" fill="#6e5136" />
        <path d="M238 98 L292 98 L280 108 L250 108 Z" fill="#5d4630" /><circle cx="282" cy="88" r="4" fill="#e8c88a" />
        {[96, 160, 224].map((x) => <circle key={x} cx={x} cy="52" r="5" fill="#e8a85e" />)}
      </svg>);
    case "pho-co-hoi-an": return (
      <svg viewBox="0 0 320 112" className={common} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <rect width="320" height="112" fill="#27404e" />
        <rect x="26" y="34" width="268" height="66" fill="#b8934a" />
        <polygon points="14,36 306,36 272,14 48,14" fill="#5d4a3a" />
        <polygon points="52,14 268,14 240,2 80,2" fill="#4a3a2e" />
        {[52, 104, 196, 248].map((x) => <rect key={x} x={x} y="58" width="24" height="42" fill="#4a3520" />)}
        <rect x="140" y="58" width="40" height="42" fill="#3a2c1e" />
        <path d="M20 44 Q160 66 300 44 M20 60 Q160 82 300 60" stroke="#2c2620" strokeWidth="1.8" fill="none" />
        {[52, 92, 132, 172, 212, 252].map((x, i) => <ellipse key={x} cx={x} cy={54 + (i % 2) * 13} rx="8" ry="10" fill={["#b45a3a", "#c9a44e", "#7d9484", "#a85a6e"][i % 4]} />)}
        <rect y="100" width="320" height="12" fill="#6e6250" />
        <circle cx="160" cy="96" r="11" fill="#35543a" /><rect x="157" y="96" width="6" height="12" fill="#4a3a28" />
      </svg>);
    case "san-vuon": return (
      <svg viewBox="0 0 320 112" className={common} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <rect width="320" height="112" fill="#1e3a34" />
        <rect y="76" width="320" height="36" fill="#2e4630" />
        {([[44, 34, 40], [128, 24, 48], [218, 30, 44], [292, 40, 34]] as const).map(([x, y, r], i) => (
          <g key={i}><rect x={x - 4} y={y + 14} width="8" height="58" fill="#4a3a28" /><circle cx={x} cy={y} r={r * 0.62} fill={i % 2 ? "#355c3a" : "#2e5234"} /><circle cx={x - r * 0.45} cy={y + 12} r={r * 0.42} fill="#2a4a30" /><circle cx={x + r * 0.45} cy={y + 10} r={r * 0.44} fill="#3d6640" /></g>
        ))}
        <polygon points="78,86 122,86 100,62" fill="#8a7a4a" /><polygon points="206,88 252,88 229,64" fill="#8a7a4a" />
        <ellipse cx="160" cy="100" rx="46" ry="10" fill="#244a4a" />
        <ellipse cx="146" cy="100" rx="9" ry="3" fill="#c9743a" /><ellipse cx="178" cy="103" rx="8" ry="3" fill="#d8cbb2" />
        {[70, 112, 158, 202, 246, 286].map((x, i) => <circle key={x} cx={x} cy={58 + (i % 3) * 12} r="2.6" fill="#d8e88a" />)}
      </svg>);
    case "rooftop": return (
      <svg viewBox="0 0 320 112" className={common} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <defs><linearGradient id="roofSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1c2044" /><stop offset="1" stopColor="#8a5a6e" /></linearGradient></defs>
        <rect width="320" height="112" fill="url(#roofSky)" />
        {([[8, 34, 34], [48, 22, 46], [92, 42, 30], [228, 28, 42], [272, 40, 34]] as const).map(([x, y, w], i) => (
          <g key={i}><rect x={x} y={y} width={w} height={112 - y} fill="#232c3d" />
            {[0, 1, 2, 3].map((r) => [0, 1].map((c) => <rect key={`${r}-${c}`} x={x + 6 + c * (w / 2)} y={y + 8 + r * 14} width="7" height="5" fill="#ffd9a0" opacity="0.8" />))}</g>
        ))}
        <polygon points="38,112 282,112 252,74 68,74" fill="#3d3a40" />
        <rect x="66" y="70" width="188" height="7" fill="#7ab4c4" opacity="0.75" />
        <rect x="118" y="44" width="84" height="28" fill="#33363e" />
        {[128, 146, 164, 182].map((x) => <rect key={x} x={x} y="50" width="8" height="16" fill="#c9a44e" opacity="0.85" />)}
        <path d="M84 74 a18 18 0 0 1 36 0 Z" fill="#8ab4c4" opacity="0.4" />
        <path d="M212 74 a18 18 0 0 1 36 0 Z" fill="#8ab4c4" opacity="0.4" />
        <circle cx="160" cy="34" r="4" fill="#e8c88a" />
      </svg>);
    case "oc-ven-bien": return (
      <svg viewBox="0 0 320 112" className={common} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <defs><linearGradient id="seaSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3a2c4e" /><stop offset="1" stopColor="#e09a52" /></linearGradient></defs>
        <rect width="320" height="112" fill="url(#seaSky)" />
        <circle cx="58" cy="54" r="21" fill="#e89a52" />
        <rect y="70" width="320" height="24" fill="#2c4a5e" />
        {[76, 84, 91].map((y, i) => <path key={y} d={`M0 ${y} Q80 ${y - 4} 160 ${y} T320 ${y}`} stroke="#e8e2d2" strokeWidth="2.2" fill="none" opacity={0.65 - i * 0.16} />)}
        <rect y="94" width="320" height="18" fill="#b8a27c" />
        <polygon points="196,70 306,70 282,48 220,48" fill="#8a7a4a" />
        <rect x="214" y="70" width="74" height="26" fill="#a89372" />
        <path d="M104 88 L152 88 L140 98 L116 98 Z" fill="#3d6e7a" /><rect x="124" y="72" width="5" height="17" fill="#4a3a28" /><circle cx="126" cy="69" r="4" fill="#e8c88a" />
        <path d="M168 96 q14 -12 28 0 q-4 9 -14 9 q-10 0 -14 -9" fill="#8a6b4a" />
        <path d="M36 96 Q44 66 62 56 M62 56 q-16 -8 -26 2 M62 56 q2 -16 16 -18 M62 56 q16 -6 24 6" stroke="#355c3a" strokeWidth="5" fill="none" strokeLinecap="round" />
      </svg>);
    case "nha-hang-gia-dinh": return (
      <svg viewBox="0 0 320 112" className={common} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <rect width="320" height="112" fill="#2c3a52" />
        <rect x="52" y="30" width="216" height="66" fill="#c9b896" />
        <polygon points="42,32 278,32 244,10 76,10" fill="#5d4a44" />
        {[92, 140, 188].map((x) => <g key={x}><rect x={x} y="14" width="18" height="16" fill="#e8e0cc" /><rect x={x + 4} y="17" width="10" height="10" fill="#d89a52" /></g>)}
        {[72, 112, 192, 232].map((x) => <path key={x} d={`M${x} 88 v-26 a10 10 0 0 1 20 0 v26 Z`} fill="#d89a52" opacity="0.9" />)}
        <rect x="146" y="56" width="28" height="40" fill="#2c2118" />
        <circle cx="160" cy="66" r="7" fill="#ffd9a0" />
        {[104, 128, 192, 216].map((x) => <rect key={x} x={x} y="56" width="7" height="40" fill="#e8e0cc" />)}
        <rect y="96" width="320" height="16" fill="#6e6656" />
        <polygon points="148,96 172,96 178,112 142,112" fill="#7a2630" />
        <ellipse cx="160" cy="104" rx="30" ry="6" fill="#3d6e7a" />
        <path d="M160 104 q-3 -16 0 -24 q3 8 0 24" stroke="#cfe4ec" strokeWidth="3" fill="none" />
        <polygon points="30,96 48,96 39,66" fill="#35543a" /><polygon points="272,96 290,96 281,66" fill="#35543a" />
      </svg>);
    default: return <NewConceptSilhouette styleId={styleId} />;
  }
}

/** Silhouette riêng cho 25 concept mở rộng — hình khối theo landmark từng cảnh. */
function NewConceptSilhouette({ styleId }: { styleId: SceneStyleId }) {
  const s = sceneStyleById(styleId);
  const common = "absolute inset-0 h-full w-full";
  const sky = s.sky; const acc = s.accent; const fac = s.facade;
  const ground = <rect y="88" width="320" height="24" fill="#3a342c" />;
  const lights = [52, 104, 160, 216, 268].map((x, i) => <circle key={x} cx={x} cy={30 + (i % 2) * 7} r="3.2" fill="#f0b45e" />);
  const shapes: Record<string, ReactNode> = {
    market: (<>{[28, 96, 196, 264].map((x, i) => <g key={x}><polygon points={`${x},52 ${x + 52},52 ${x + 44},38 ${x + 8},38`} fill={["#7a3a3a", "#3d5d6e", "#6e5a2e", "#4a5d3a"][i]} /><rect x={x + 6} y="52" width="40" height="36" fill={fac} /></g>)}<rect x="118" y="12" width="84" height="15" rx="4" fill="#7a2630" /></>),
    bus: (<><rect x="18" y="20" width="284" height="9" fill="#6e7a80" /><rect x="86" y="46" width="172" height="44" rx="9" fill="#7d9484" /><rect x="96" y="54" width="152" height="17" fill="#22303c" /><circle cx="122" cy="94" r="11" fill="#1c1e22" /><circle cx="222" cy="94" r="11" fill="#1c1e22" /><rect x="96" y="78" width="152" height="7" fill="#c9a44e" /></>),
    station: (<><rect x="42" y="26" width="236" height="50" fill={fac} /><polygon points="30,28 290,28 252,8 68,8" fill="#5d4a3a" /><circle cx="160" cy="42" r="13" fill="#e8e0cc" /><rect x="0" y="92" width="320" height="6" fill="#8a9099" /><rect x="196" y="66" width="104" height="26" rx="5" fill="#3d5d6e" />{[210, 232, 254, 276].map((x) => <rect key={x} x={x} y="72" width="13" height="11" fill="#ffd9a0" />)}</>),
    port: (<><rect y="76" width="320" height="36" fill="#1e3644" /><rect x="52" y="10" width="9" height="74" fill="#8a6a3a" /><rect x="52" y="10" width="118" height="8" fill="#8a6a3a" /><path d="M150 18 L150 52" stroke="#2c2620" strokeWidth="3" /><rect x="132" y="52" width="36" height="22" fill="#9aa2ac" /><path d="M196 88 L292 88 L272 104 L216 104 Z" fill="#3d6e7a" /><rect x="236" y="62" width="6" height="27" fill="#4a3a28" /></>),
    island: (<><rect y="72" width="320" height="40" fill="#1e3a4e" /><ellipse cx="160" cy="90" rx="118" ry="17" fill="#b8a27c" /><path d="M238 88 Q246 52 268 42 M268 42 q-20 -10 -34 2 M268 42 q4 -18 20 -20 M268 42 q18 -6 28 8" stroke="#355c3a" strokeWidth="6" fill="none" strokeLinecap="round" /><polygon points="58,88 74,88 66,34" fill="#d8d2c2" /><rect x="59" y="54" width="14" height="10" fill="#a83a32" /><circle cx="66" cy="30" r="6" fill="#ffe8b8" /></>),
    dalat: (<>{[36, 92, 238, 292].map((x, i) => <g key={x}><polygon points={`${x - 24},88 ${x + 24},88 ${x},${18 + i * 7}`} fill="#2e4a34" /></g>)}<rect x="122" y="52" width="76" height="38" fill="#c9b896" /><polygon points="112,54 208,54 182,32 138,32" fill="#6e4a3a" /><ellipse cx="92" cy="76" rx="72" ry="11" fill="#cfd8dc" opacity="0.35" /><ellipse cx="232" cy="62" rx="66" ry="10" fill="#cfd8dc" opacity="0.3" /></>),
    flowers: (<>{[0, 1, 2, 3].map((r) => <g key={r}><rect x="8" y={62 + r * 12} width="304" height="8" fill="#4a3a2c" />{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => <circle key={i} cx={26 + i * 30} cy={64 + r * 12} r="5" fill={["#b47a8a", "#c9a44e", "#a85a6e", "#d8cbb2"][((i + r) % 4)]} />)}</g>)}<rect x="252" y="26" width="10" height="42" fill="#c9b896" /><path d="M257 30 L257 6 M257 30 L281 42 M257 30 L257 54 M257 30 L233 42" stroke="#e8e0cc" strokeWidth="7" /></>),
    terraces: (<>{[0, 1, 2, 3, 4].map((i) => <g key={i}><rect x={i * 17} y={88 - i * 16} width={320 - i * 34} height="15" fill={i % 2 ? "#5d7046" : "#33505e"} /></g>)}<circle cx="160" cy="26" r="12" fill="#e8c88a" /></>),
    coconut: (<><rect y="86" width="320" height="26" fill="#22403c" />{[58, 128, 206, 276].map((x) => <path key={x} d={`M${x} 90 Q${x + 6} 48 ${x + 22} 36 M${x + 22} 36 q-20 -10 -34 2 M${x + 22} 36 q4 -18 20 -20 M${x + 22} 36 q18 -6 28 8`} stroke="#3d6640" strokeWidth="6" fill="none" strokeLinecap="round" />)}<path d="M118 98 L196 98 L182 108 L132 108 Z" fill="#5d4630" /></>),
    stilt: (<><rect x="62" y="34" width="196" height="42" fill="#8a6e4e" /><polygon points="48,36 272,36 226,8 94,8" fill="#6e5136" />{[84, 136, 188, 232].map((x) => <rect key={x} x={x} y="76" width="9" height="30" fill="#5d4630" />)}{[102, 152, 202].map((x) => <rect key={x} x={x} y="46" width="22" height="22" fill="#ffb45e" />)}</>),
    walking: (<><rect x="8" y="18" width="72" height="76" fill={fac} /><rect x="240" y="18" width="72" height="76" fill="#8a7d8a" /><rect x="92" y="10" width="136" height="17" rx="5" fill="#23262e" /><ellipse cx="160" cy="94" rx="54" ry="11" fill="#6e4a3a" /><circle cx="160" cy="66" r="9" fill="#e0a878" /><rect x="150" y="75" width="20" height="20" fill="#b45a3a" /></>),
    factory: (<><rect x="26" y="48" width="268" height="46" fill="#8a929a" /><rect x="58" y="8" width="20" height="52" fill="#9a8a7c" /><rect x="242" y="8" width="20" height="52" fill="#9a8a7c" /><rect x="58" y="8" width="20" height="11" fill="#b45a3a" /><rect x="242" y="8" width="20" height="11" fill="#b45a3a" /><rect x="112" y="34" width="96" height="16" fill="#333a40" />{[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={92 + i * 28} cy="102" r="6" fill={["#3d6e8a", "#8a5a6e", "#6e7a4a"][i % 3]} />)}</>),
    campus: (<><rect x="38" y="30" width="244" height="56" fill="#c2b294" /><polygon points="28,32 292,32 250,10 70,10" fill="#7a4a3a" /><rect x="112" y="44" width="96" height="16" fill="#2e4a3a" />{[70, 110, 190, 230].map((x) => <rect key={x} x={x} y="66" width="20" height="20" fill="#e0a05e" />)}<circle cx="44" cy="66" r="17" fill="#8a5a4a" /><circle cx="282" cy="66" r="17" fill="#7a6a3a" /></>),
    stadium: (<>{[0, 1, 2, 3].map((i) => <rect key={i} x={18 + i * 13} y={76 - i * 15} width={284 - i * 26} height="14" fill={i % 2 ? "#7d8a94" : "#8a929a"} />)}<rect x="106" y="6" width="108" height="16" rx="4" fill="#1d4a34" /><circle cx="34" cy="26" r="8" fill="#fff2cc" /><circle cx="288" cy="26" r="8" fill="#fff2cc" /></>),
    containers: (<>{[["#8a4a3a", 22, 58], ["#3d5d6e", 22, 30], ["#5d6e4a", 196, 58], ["#8a6a3a", 196, 30], ["#6e4a5e", 109, 72]].map(([c, x, y], i) => <rect key={i} x={x as number} y={y as number} width="102" height="27" fill={c as string} />)}<rect x="36" y="8" width="248" height="8" fill="#c9a44e" /><rect x="142" y="16" width="36" height="24" fill="#7a4a3a" /></>),
    brewery: (<>{[52, 118, 184].map((x) => <g key={x}><rect x={x} y="34" width="46" height="54" rx="8" fill="#b47a44" /><polygon points={`${x},88 ${x + 46},88 ${x + 23},104`} fill="#9a683c" /><circle cx={x + 23} cy="52" r="7" fill="#e8e0cc" /></g>)}<ellipse cx="272" cy="76" rx="24" ry="27" fill="#7a5a38" /><ellipse cx="272" cy="50" rx="24" ry="7" fill="#8a6b4a" /></>),
    cellar: (<><path d="M26 112 L26 58 A134 58 0 0 1 294 58 L294 112 L252 112 L252 62 A92 42 0 0 0 68 62 L68 112 Z" fill="#6e6258" />{[84, 122, 198, 236].map((x) => <ellipse key={x} cx={x} cy="86" rx="17" ry="22" fill="#5d4630" />)}<circle cx="160" cy="44" r="9" fill="#ffc478" /></>),
    neon: (<><rect x="6" y="10" width="78" height="92" fill="#4a4450" /><rect x="236" y="10" width="78" height="92" fill="#443e4e" />{[26, 54, 82].map((y, i) => <rect key={y} x="72" y={y} width="13" height="24" fill={["#c45a8a", "#4a9ab4", "#c9a44e"][i]} />)}{[26, 54, 82].map((y, i) => <rect key={y} x="235" y={y} width="13" height="24" fill={["#7a6ec4", "#4ab48a", "#c47a4a"][i]} />)}<polygon points="96,112 224,112 196,58 124,58" fill="#33303a" /></>),
    apartment: (<><rect x="34" y="8" width="252" height="86" fill="#a89a82" />{[0, 1, 2].map((r) => [0, 1, 2, 3, 4].map((c) => <rect key={`${r}-${c}`} x={54 + c * 48} y={20 + r * 25} width="28" height="17" fill={(r + c) % 3 ? "#e0a05e" : "#5d6e7a"} />))}<circle cx="160" cy="88" r="21" fill="#3d6640" /><rect x="156" y="96" width="8" height="16" fill="#4a3a28" /></>),
    lotus: (<><rect y="58" width="320" height="54" fill="#24424a" /><rect x="62" y="66" width="196" height="12" fill="#8a6b4a" />{[36, 84, 238, 288, 128, 196].map((x, i) => <ellipse key={x} cx={x} cy={92 + (i % 2) * 10} rx="21" ry="7" fill="#3d6e44" />)}{[92, 160, 228].map((x) => <circle key={x} cx={x} cy="58" r="8" fill="#d89ab4" />)}</>),
    waterfall: (<><rect x="18" y="4" width="284" height="72" fill="#5d665e" /><rect x="136" y="8" width="48" height="76" fill="#cfe4ec" opacity="0.85" /><rect y="82" width="320" height="30" fill="#2c4e5a" /><ellipse cx="160" cy="88" rx="52" ry="9" fill="#e8f0ee" /><polygon points="30,84 62,84 46,38" fill="#2e4a34" /><polygon points="262,84 294,84 278,38" fill="#2e4a34" /></>),
    cave: (<><path d="M0 112 L0 20 Q160 -34 320 20 L320 112 L258 112 Q258 34 160 30 Q62 34 62 112 Z" fill="#5d564c" />{[92, 132, 188, 228].map((x, i) => <polygon key={x} points={`${x - 11},34 ${x + 11},34 ${x},${66 + i * 7}`} fill="#7a7264" />)}<rect x="196" y="86" width="62" height="26" fill="#1e3a44" /><circle cx="112" cy="82" r="7" fill="#ffb45e" /></>),
    pine: (<>{[38, 92, 238, 292].map((x) => <polygon key={x} points={`${x - 26},96 ${x + 26},96 ${x},12`} fill="#2e4a34" />)}<polygon points="160,58 182,96 138,96" fill="#e07a2e" /><polygon points="160,72 174,96 146,96" fill="#f0b45e" /><polygon points="66,96 102,96 84,68" fill="#b47a3a" /><polygon points="222,96 258,96 240,68" fill="#4a6e7a" /></>),
    pottery: (<><path d="M52 96 L66 34 L112 34 L126 96 Z" fill="#9a5f44" /><rect x="80" y="10" width="18" height="28" fill="#8a5240" /><circle cx="89" cy="78" r="13" fill="#e07a2e" />{[176, 216, 256].map((x) => <g key={x}><path d={`M${x} 96 L${x + 5} 62 L${x + 29} 62 L${x + 34} 96 Z`} fill="#a87a5e" /><rect x={x + 8} y="52" width="18" height="12" fill="#8a9a94" /></g>)}</>),
    pier: (<><rect y="78" width="320" height="34" fill="#1e3648" /><rect x="0" y="70" width="320" height="11" fill="#6e6258" /><rect x="196" y="52" width="104" height="22" fill="#4a5d6e" />{[208, 234, 260].map((x, i) => <rect key={x} x={x} y="34" width="22" height="18" fill={["#8a4a3a", "#3d5d6e", "#5d6e4a"][i]} />)}<path d="M28 74 L88 12 L148 74 M88 12 L52 74 M88 12 L124 74" stroke="#c9d4dc" strokeWidth="4" fill="none" /></>),
  };
  return (
    <svg viewBox="0 0 320 112" className={common} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      <rect width="320" height="112" fill={sky} />
      {shapes[s.backdrop] ?? (<><rect x="70" y="34" width="180" height="58" fill={fac} /><polygon points="56,36 264,36 224,12 96,12" fill={acc} /></>)}
      {ground}
      {lights}
    </svg>
  );
}

function ScenePreview({ styleId }: { styleId: SceneStyleId }) {
  const s = sceneStyleById(styleId);
  return (
    <div className="relative h-40 overflow-hidden rounded-xl bg-[#14100c] ring-1 ring-amber-100/25 sm:h-44"
      role="img" aria-label={`Xem trước concept ${s.name}: ${s.landmark}. ${s.layoutLabel}, ${s.lightingLabel}`}>
      <ConceptSilhouette styleId={styleId} />
      <div className="absolute left-1/2 top-2 -translate-x-1/2 whitespace-nowrap rounded-md px-3 py-1 text-center text-[11px] font-black tracking-wide shadow"
        style={{ background: s.signBg, color: s.signFg }}>
        {s.signText}
      </div>
      <div className="absolute bottom-1.5 left-2 max-w-[72%] rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-amber-50">
        ★ {s.landmark}
      </div>
      <div className="absolute bottom-1.5 right-2 hidden rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-amber-50 sm:block">
        {s.layoutLabel}
      </div>
    </div>
  );
}

function SceneTab({ game, level, ops, pick, setPick, busy, onBuy, onPreview }: {
  game: GameState; level: number; ops: OwnerOpsState;
  pick: SceneStyleId; setPick: (id: SceneStyleId) => void;
  busy: string; onBuy: (id: SceneStyleId) => void; onPreview: (id: SceneStyleId) => void;
}) {
  const s = sceneStyleById(pick);
  const current = ops.sceneStyleId === pick;
  // Sở hữu vĩnh viễn: đã mua (kể cả cảnh ban đầu) thì quay lại miễn phí.
  const ownedIds = ops.ownedSceneIds ?? [ops.sceneStyleId];
  const owned = ownedIds.includes(s.id);
  const locked = !owned && level < s.reqLevel;
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("Tất cả vùng");
  const [styleTag, setStyleTag] = useState("Tất cả phong cách");
  const [sort, setSort] = useState("level");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [onlyUnlocked, setOnlyUnlocked] = useState(false);
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("gqn-scene-favorites") ?? "[]") as string[]; }
    catch { return []; }
  });
  const [recent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("gqn-scene-recent") ?? "[]") as string[]; }
    catch { return []; }
  });
  const regions = useMemo(
    () => ["Tất cả vùng", ...Array.from(new Set(TAVERN_SCENE_STYLES.map((x) => x.regionTag)))], []);
  const styleTags = useMemo(
    () => ["Tất cả phong cách", ...Array.from(new Set(TAVERN_SCENE_STYLES.map((x) => x.styleTag)))], []);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = TAVERN_SCENE_STYLES.filter((x) =>
      (region === "Tất cả vùng" || x.regionTag === region)
      && (styleTag === "Tất cả phong cách" || x.styleTag === styleTag)
      && (!onlyUnlocked || level >= x.reqLevel || ownedIds.includes(x.id))
      && (!onlyOwned || ownedIds.includes(x.id))
      && (!q || `${x.name} ${x.landmark} ${x.regionTag} ${x.styleTag}`.toLowerCase().includes(q)));
    const sorted = [...list];
    if (sort === "rent") sorted.sort((a, b) => a.rentKPerDay - b.rentKPerDay);
    else if (sort === "footfall") sorted.sort((a, b) => b.footfallPct - a.footfallPct);
    else if (sort === "spend") sorted.sort((a, b) => b.spendMul - a.spendMul);
    else if (sort === "favorite") sorted.sort((a, b) =>
      Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)) || a.reqLevel - b.reqLevel);
    else sorted.sort((a, b) => a.reqLevel - b.reqLevel);
    return sorted;
  }, [query, region, styleTag, onlyUnlocked, onlyOwned, sort, level, favorites, ownedIds]);
  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem("gqn-scene-favorites", JSON.stringify(next)); } catch { /* bỏ qua */ }
      return next;
    });
  };
  const price = sceneFirstPurchaseK(s, ops.rent.depositK);
  const depositDelta = price.depositDeltaK;
  // Đã sở hữu: đổi ngay 0k. Chưa sở hữu: mua lần đầu một lần duy nhất.
  const switchCost = owned ? 0 : price.totalK;
  const afford = game.money >= switchCost;
  const stateLabel = (style: (typeof TAVERN_SCENE_STYLES)[number]) =>
    ops.sceneStyleId === style.id ? "Đang ở"
      : ownedIds.includes(style.id) ? "Đã sở hữu – đổi ngay miễn phí"
        : level < style.reqLevel ? `Chưa đủ cấp (Lv${style.reqLevel})`
          : `Chưa sở hữu – mua lần đầu ${fmt(sceneFirstPurchaseK(style, ops.rent.depositK).totalK)}`;
  const choose = (id: SceneStyleId) => { setPick(id); setConfirming(false); };
  const recentStyles = recent
    .map((id) => TAVERN_SCENE_STYLES.find((x) => x.id === id))
    .filter((x): x is (typeof TAVERN_SCENE_STYLES)[number] => !!x && x.id !== ops.sceneStyleId)
    .slice(0, 4);
  return (
    <div className="mt-2 space-y-2">
      <p className="text-xs text-[var(--dim)]">
        <b>{TAVERN_SCENE_STYLES.length} concept</b> — mỗi cảnh là một thế giới 3D riêng: kiến trúc, mặt bằng bàn,
        bếp/lối phục vụ, môi trường, landmark động, âm thanh và camera mở đầu khác hẳn nhau.
        Cảnh <b>đã mua là sở hữu vĩnh viễn</b> (kể cả cảnh ban đầu): quay lại <b>đổi ngay miễn phí</b>,
        không mua lại, không cọc/phí chuyển. Cảnh chưa sở hữu chỉ trả giá mua lần đầu một lần.
        Tiền <b>thuê vận hành theo kỳ</b> của cảnh đang ở vẫn tính riêng. Tiến trình/kho/nhân viên/nâng cấp giữ nguyên.
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm cảnh quán theo tên hoặc điểm nhấn" placeholder="Tìm cảnh… (vd: thác, ga tàu, neon)"
          className="min-w-40 flex-1 rounded-xl bg-black/40 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/20 placeholder:text-amber-100/40" />
        <select value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Lọc theo vùng miền"
          className="rounded-xl bg-black/40 px-2 py-2 text-xs font-bold text-amber-50 ring-1 ring-amber-100/20">
          {regions.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select value={styleTag} onChange={(e) => setStyleTag(e.target.value)} aria-label="Lọc theo phong cách"
          className="rounded-xl bg-black/40 px-2 py-2 text-xs font-bold text-amber-50 ring-1 ring-amber-100/20">
          {styleTags.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sắp xếp cảnh quán"
          className="rounded-xl bg-black/40 px-2 py-2 text-xs font-bold text-amber-50 ring-1 ring-amber-100/20">
          <option value="level">Cấp mở khóa</option>
          <option value="rent">Thuê rẻ nhất</option>
          <option value="footfall">Đông khách nhất</option>
          <option value="spend">Chi tiêu cao nhất</option>
          <option value="favorite">Yêu thích trước</option>
        </select>
        <button type="button" aria-pressed={onlyUnlocked} onClick={() => setOnlyUnlocked((v) => !v)}
          className={`px-btn px-2.5 py-2 text-xs ${onlyUnlocked ? "bg-amber-600 text-[#2a1a05]" : "bg-black/40 text-amber-50 ring-1 ring-amber-100/20"}`}>
          Đã mở khóa
        </button>
        <button type="button" aria-pressed={onlyOwned} onClick={() => setOnlyOwned((v) => !v)}
          className={`px-btn px-2.5 py-2 text-xs ${onlyOwned ? "bg-emerald-600 text-white" : "bg-black/40 text-amber-50 ring-1 ring-amber-100/20"}`}>
          Đã sở hữu ({ownedIds.length})
        </button>
        <button type="button" aria-label={view === "grid" ? "Xem dạng danh sách" : "Xem dạng lưới"}
          onClick={() => setView((v) => (v === "grid" ? "list" : "grid"))}
          className="px-btn bg-black/40 px-2.5 py-2 text-xs text-amber-50 ring-1 ring-amber-100/20">
          {view === "grid" ? "☰ Danh sách" : "▦ Lưới"}
        </button>
      </div>
      {recentStyles.length > 0 && (
        <p className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-amber-100/75">
          Gần đây:
          {recentStyles.map((x) => (
            <button key={x.id} type="button" onClick={() => choose(x.id)}
              className="rounded-full bg-black/40 px-2 py-1 ring-1 ring-amber-100/20">
              {x.icon} {x.name}
            </button>
          ))}
        </p>
      )}
      <p className="text-[11px] font-bold text-amber-100/70" role="status">
        Hiện {shown.length}/{TAVERN_SCENE_STYLES.length} cảnh · đã sở hữu {ownedIds.length} cảnh · quán đang ở {sceneStyleById(ops.sceneStyleId).name}
      </p>
      <div className={view === "grid" ? "grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-4" : "grid max-h-72 gap-1.5 overflow-y-auto pr-0.5"}
        role="group" aria-label="Chọn cảnh quán">
        {shown.map((style) => (
          <div key={style.id} className={`relative rounded-xl ring-1 ${pick === style.id ? "bg-amber-600 text-[#2a1a05] ring-amber-200" : "bg-black/40 text-amber-50 ring-amber-100/20"}`}>
            <button type="button" aria-pressed={pick === style.id}
              aria-label={`${style.name}, ${stateLabel(style)}, thuê vận hành ${fmt(style.rentKPerDay)} mỗi ngày, khách ${style.footfallPct} phần trăm`}
              onClick={() => choose(style.id)}
              className={`w-full px-2 py-2 text-left ${view === "list" ? "flex items-center gap-3" : ""}`}>
              <span className="block text-xs font-extrabold">{style.icon} {style.name}</span>
              <span className={`block text-[10px] font-extrabold ${ownedIds.includes(style.id) ? "text-emerald-300" : "opacity-90"}`}>
                {ops.sceneStyleId === style.id ? "🏠 Đang ở"
                  : ownedIds.includes(style.id) ? "✅ Đã sở hữu – đổi ngay miễn phí"
                    : level < style.reqLevel ? `🔒 Chưa đủ cấp (Lv${style.reqLevel})`
                      : `Chưa sở hữu – mua lần đầu ${fmt(sceneFirstPurchaseK(style, ops.rent.depositK).totalK)}`}
              </span>
              <span className="block text-[10px] font-bold opacity-80">
                Lv{style.reqLevel} · thuê vận hành {fmt(style.rentKPerDay)}/ngày · {style.regionTag}
              </span>
              <span className="block text-[10px] opacity-75">
                Khách {style.footfallPct}% · chi tiêu ×{style.spendMul} · rủi ro {style.complianceSensitivity}/100
              </span>
              {view === "list" && <span className="block text-[10px] opacity-75">★ {style.landmark}</span>}
            </button>
            <button type="button"
              aria-label={favorites.includes(style.id) ? `Bỏ yêu thích ${style.name}` : `Yêu thích ${style.name}`}
              aria-pressed={favorites.includes(style.id)}
              onClick={() => toggleFavorite(style.id)}
              className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/35 text-[11px]">
              {favorites.includes(style.id) ? "★" : "☆"}
            </button>
          </div>
        ))}
        {shown.length === 0 && (
          <p className="col-span-full rounded-xl bg-black/35 p-3 text-center text-xs text-amber-100/75">
            Không có cảnh nào khớp bộ lọc — thử xóa từ khóa hoặc chọn vùng khác.
          </p>
        )}
      </div>
      <div className="grid items-start gap-1.5 sm:grid-cols-[1.25fr_1fr]">
        <ScenePreview styleId={pick} />
        <p className="rounded-xl bg-black/35 p-2.5 text-xs leading-relaxed ring-1 ring-amber-100/15"><b>{s.icon} {s.name}.</b> {s.desc}</p>
      </div>
      <div className="text-xs">
        <ul className="grid gap-x-4 gap-y-1 rounded-xl bg-black/35 p-2.5 ring-1 ring-amber-100/15 sm:grid-cols-2">
          <li>🧭 Bố cục: {s.layoutLabel} · {s.tableLabel}</li>
          <li>🛣️ Mặt đường: {s.streetView} · {s.surroundings}</li>
          <li>🔥 Bếp: {s.kitchenLabel} · 💡 {s.lightingLabel}</li>
          <li>★ Điểm nhấn: {s.landmark}</li>
          <li>🔊 Âm thanh: {s.ambienceLabel}</li>
          <li>⚠️ Rủi ro riêng: {s.riskLabel}</li>
          <li>🎥 Camera: {s.cameraLabel}</li>
          <li>👥 Khách: {s.customerMix} (kiên nhẫn {s.patiencePct >= 0 ? "+" : ""}{s.patiencePct}%, boa {s.tipPct >= 0 ? "+" : ""}{s.tipPct}%)</li>
          <li>{current
            ? "🏠 Đang ở cảnh này — đã sở hữu, không phải mua lại."
            : owned
              ? "✅ Đã sở hữu vĩnh viễn — đổi về ngay miễn phí 0k, không cọc, không phí chuyển."
              : `🛒 Chưa sở hữu — mua lần đầu ${fmt(price.totalK)} (phí chuyển ${fmt(price.relocationK)} + cọc chênh ${fmt(depositDelta)}), trả một lần rồi sở hữu vĩnh viễn.`}</li>
          <li>💸 Thuê vận hành khi đang ở: {fmt(s.rentKPerDay)}/ngày (kỳ 7 ngày {fmt(s.rentKPerDay * 7)}) — tiền thuê theo kỳ, tách riêng với tiền mua cảnh.</li>
          <li>📍 {s.regionTag} · {s.styleTag} · độ nhạy tuân thủ {s.complianceSensitivity}/100</li>
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className="px-btn bg-sky-700 px-3 py-2 text-xs text-white"
          aria-label={`Xem cảnh ${s.name} trong 3D trước khi chọn`} onClick={() => onPreview(pick)}>
          👀 Xem cảnh này trong 3D
        </button>
        {current ? (
          <span className="rounded-xl bg-emerald-700/40 px-3 py-2 text-xs font-extrabold text-emerald-100">🏠 Đang ở — cảnh này đã sở hữu, không tính phí</span>
        ) : locked ? (
          <span className="rounded-xl bg-black/40 px-3 py-2 text-xs font-extrabold text-amber-100/80 ring-1 ring-amber-100/20">
            🔒 Chưa đủ cấp: {s.name} mở ở Lv{s.reqLevel} (quán đang Lv{level}) — vẫn xem thử 3D được
          </span>
        ) : !afford ? (
          <span className="rounded-xl bg-red-950/60 px-3 py-2 text-xs font-extrabold text-red-100 ring-1 ring-red-300/30">
            Chưa đủ tiền mua lần đầu: cần {fmt(switchCost)} (phí chuyển {fmt(price.relocationK)} + cọc chênh {fmt(depositDelta)}), tiền quán {fmt(game.money)}
          </span>
        ) : confirming ? (
          <>
            <span className="rounded-xl bg-amber-600/25 px-3 py-2 text-xs font-extrabold text-amber-50 ring-1 ring-amber-200/40">
              {owned
                ? <>Đổi ngay về {s.name} miễn phí 0k (đã sở hữu, không mua lại)? Thuê vận hành {fmt(s.rentKPerDay)}/ngày tính theo kỳ như thường, áp dụng tức thì.</>
                : <>Mua lần đầu {s.name} với {fmt(switchCost)} (phí chuyển {fmt(price.relocationK)} + cọc chênh {fmt(depositDelta)}) rồi đổi ngay? Sau này quay lại miễn phí. Thuê vận hành {fmt(s.rentKPerDay)}/ngày tính riêng theo kỳ.</>}
            </span>
            <button type="button" disabled={busy === "scene"}
              aria-label={`Xác nhận đổi nhà ngay sang ${s.name}`}
              className="px-btn bg-emerald-600 px-3 py-2 text-xs text-white"
              onClick={() => {
                try {
                  const prev = JSON.parse(localStorage.getItem("gqn-scene-recent") ?? "[]") as string[];
                  localStorage.setItem("gqn-scene-recent",
                    JSON.stringify([s.id, ...prev.filter((x) => x !== s.id)].slice(0, 6)));
                } catch { /* bỏ qua */ }
                setConfirming(false);
                onBuy(pick);
              }}>
              ✅ Xác nhận đổi ngay
            </button>
            <button type="button" className="px-btn bg-black/40 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/20"
              onClick={() => setConfirming(false)}>
              Để sau
            </button>
          </>
        ) : (
          <button type="button" disabled={busy === "scene"}
            aria-label={owned
              ? `Đổi ngay sang ${s.name} miễn phí vì đã sở hữu`
              : `Mua lần đầu ${s.name} giá ${fmt(switchCost)} và đổi ngay`}
            className={`px-btn px-3 py-2 text-xs ${owned ? "bg-emerald-600 text-white" : "bg-amber-600 text-[#2a1a05]"}`}
            onClick={() => setConfirming(true)}>
            {owned ? "✅ Đã sở hữu – đổi ngay miễn phí" : `🏠 Mua lần đầu & đổi ngay (${fmt(switchCost)})`}
          </button>
        )}
      </div>
    </div>
  );
}

function UpgradeTab({ game, level, ops, trackPick, setTrackPick, materialPick, setMaterialPick, busy, onBuy, onRepair }: {
  game: GameState; level: number; ops: OwnerOpsState;
  trackPick: UpgradeTrackId; setTrackPick: (id: UpgradeTrackId) => void;
  materialPick: string; setMaterialPick: (id: string) => void;
  busy: string;
  onBuy: (trackId: UpgradeTrackId, materialId: string) => void;
  onRepair: (trackId: UpgradeTrackId) => void;
}) {
  const track = UPGRADE_TRACKS.find((t) => t.id === trackPick) ?? UPGRADE_TRACKS[0]!;
  const state = ops.upgrades[track.id];
  const curLevel = state?.level ?? 0;
  const nextLevel = curLevel + 1;
  const mats = materialsForTrack(track.id);
  const material = mats.find((m) => m.id === materialPick) ?? mats[0] ?? MATERIALS[0]!;
  const cost = nextLevel <= track.maxLevel ? upgradeCostK(track, nextLevel, material) : 0;
  const req = upgradeReqLevel(track, nextLevel);
  const daily = upgradeDailyCosts(ops, game.day);
  return (
    <div className="mt-2 space-y-2">
      <p className="text-xs text-[var(--dim)]">
        Nâng cấp hiện rõ trong 3D và tính vào lãi lỗ (bảo trì + khấu hao theo vật liệu).
        Đã đầu tư {fmt(daily.investedK)} · bảo trì {fmt(daily.maintenanceK)}/ngày · khấu hao {fmt(daily.depreciationK)}/ngày.
        Máy chủ kiểm tra tiền/cấp trước khi thi công.
      </p>
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5" role="group" aria-label="Chọn hạng mục nâng cấp">
        {UPGRADE_TRACKS.map((t) => {
          const u = ops.upgrades[t.id];
          const active = activeUpgradeLevel(ops, t.id, game.day);
          const pending = u && game.day < u.readyDay;
          return (
            <button key={t.id} type="button" aria-pressed={trackPick === t.id}
              aria-label={`${t.name}, cấp ${u?.level ?? 0} trên 5${pending ? `, đang thi công tới ngày ${u.readyDay}` : ""}`}
              onClick={() => { setTrackPick(t.id); setMaterialPick(""); }}
              className={`rounded-xl px-2 py-2 text-left ring-1 ${trackPick === t.id ? "bg-amber-600 text-[#2a1a05] ring-amber-200" : "bg-black/40 text-amber-50 ring-amber-100/20"}`}>
              <span className="block text-[11px] font-extrabold leading-tight">{t.icon} {t.name}</span>
              <span className="mt-0.5 block text-[10px] font-bold opacity-80">
                {"●".repeat(active)}{"○".repeat(5 - active)} {pending ? `· xong ngày ${u.readyDay}` : u ? `· ${materialById(u.materialId).name}` : "· chưa làm"}
              </span>
            </button>
          );
        })}
      </div>
      <div className="rounded-xl bg-black/35 p-2.5 text-xs ring-1 ring-amber-100/15">
        <p><b>{track.icon} {track.name} — cấp {curLevel}/5.</b> {track.desc}</p>
        <p className="mt-1 text-[var(--dim)]">Hiệu quả: {track.effectPerLevel}. Hình 3D: {track.visualPerLevel}.</p>
        {state && (
          <p className="mt-1 font-bold">
            Vật liệu hiện tại: {materialById(state.materialId).icon} {materialById(state.materialId).name}
            {" "}· tình trạng {upgradeConditionPct(state, game.day)}%
            {upgradeConditionPct(state, game.day) < 40 && <span className="text-red-300"> — sắp hỏng, nên sửa/thay</span>}
            {" "}· đã đầu tư {fmt(state.investedK)}
            {game.day < state.readyDay && <span className="text-amber-300"> · đang thi công, xong ngày {state.readyDay}</span>}
          </p>
        )}
      </div>
      {curLevel < track.maxLevel ? (
        <>
          <h4 className="text-xs font-black uppercase tracking-wide text-amber-300">
            Chọn vật liệu cho cấp {nextLevel} (xem trước rồi mới mua)
          </h4>
          <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-4" role="group" aria-label="Chọn vật liệu nâng cấp">
            {mats.map((m) => {
              const mCost = upgradeCostK(track, nextLevel, m);
              return (
                <button key={m.id} type="button" aria-pressed={material.id === m.id}
                  aria-label={`Vật liệu ${m.name}, giá ${fmt(mCost)}, bền ${m.durabilityDays} ngày, thẩm mỹ ${m.aesthetics} trên 100`}
                  onClick={() => setMaterialPick(m.id)}
                  className={`rounded-xl px-2.5 py-2 text-left ring-1 ${material.id === m.id ? "bg-amber-600 text-[#2a1a05] ring-amber-200" : "bg-black/40 text-amber-50 ring-amber-100/20"}`}>
                  <span className="flex items-center gap-1.5 text-xs font-extrabold">
                    <span className="h-3.5 w-3.5 rounded-full ring-1 ring-black/30" style={{ background: m.color }} aria-hidden="true" />
                    {m.icon} {m.name} · {fmt(mCost)}
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-snug opacity-85">
                    Bền {m.durabilityDays} ngày · bảo trì {m.maintenancePctPerDay}%/ngày · thẩm mỹ {m.aesthetics}/100 · uy tín +{m.reputation}
                  </span>
                  <span className="block text-[10px] opacity-75">{m.segment}. {m.desc}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-black/45 p-2.5 text-xs ring-1 ring-amber-100/20">
            <span className="font-extrabold">
              Xem trước: {track.name} cấp {nextLevel} bằng {material.name} — {fmt(cost)}
              {" "}· thi công {upgradeBuildDays(nextLevel)} ngày · cần Lv{req}
              {" "}· bảo trì thêm ~{fmt(cost * material.maintenancePctPerDay / 100)}/ngày
              {" "}· khấu hao ~{fmt(cost / material.durabilityDays)}/ngày
            </span>
            <button type="button" disabled={level < req || game.money < cost || busy === "upgrade"}
              aria-label={level < req ? `Nâng cấp ${track.name} cấp ${nextLevel} cần Level ${req}` : game.money < cost ? `Chưa đủ tiền nâng cấp ${track.name}` : `Mua nâng cấp ${track.name} cấp ${nextLevel} bằng ${material.name}, ${fmt(cost)}`}
              className="px-btn ml-auto bg-amber-600 px-3 py-2 text-xs text-[#2a1a05]"
              onClick={() => onBuy(track.id, material.id)}>
              {level < req ? `Cần Lv${req}` : game.money < cost ? `Thiếu ${fmt(cost - game.money)}` : `Thi công cấp ${nextLevel} · ${fmt(cost)}`}
            </button>
          </div>
        </>
      ) : (
        <p className="rounded-xl bg-emerald-700/30 p-2.5 text-xs font-extrabold text-emerald-100">
          {track.name} đã đạt cấp tối đa 5/5.
        </p>
      )}
      {state && upgradeConditionPct(state, game.day) < 85 && (
        <button type="button" disabled={busy === "repair"}
          aria-label={`Sửa chữa ${track.name}, tình trạng ${upgradeConditionPct(state, game.day)} phần trăm, giá ${fmt(repairCostK(state, game.day))}`}
          className="px-btn bg-sky-700 px-3 py-2 text-xs text-white" onClick={() => onRepair(track.id)}>
          🔧 Sửa chữa {track.name} ({upgradeConditionPct(state, game.day)}%) · {fmt(repairCostK(state, game.day))}
        </button>
      )}
    </div>
  );
}

export function financeBaseInputs(game: GameState, level: number, tables: number) {
  const ops = game.ownerOps!;
  const scene = sceneStyleById(ops.sceneStyleId);
  const tier = tierForLevel(level);
  const plan = game.market && game.market.planDay === game.day ? game.market.menuPlan : {};
  const planned = Object.entries(plan).filter(([, n]) => n > 0);
  const dishPool = planned.length
    ? planned.map(([id, n]) => ({ dish: DISHES.find((d) => d.id === id)!, weight: n })).filter((x) => x.dish)
    : DISHES.filter((d) => d.reqLevel <= level).map((dish) => ({ dish, weight: 1 }));
  const totalWeight = dishPool.reduce((s, x) => s + x.weight, 0) || 1;
  const avgPriceK = dishPool.reduce((s, x) => {
    const discount = ops.discounts[x.dish.id]?.day === game.day ? ops.discounts[x.dish.id]!.pct : 0;
    return s + x.weight * x.dish.price * tier.priceMul * scene.spendMul * (1 - discount / 100);
  }, 0) / totalWeight;
  const avgIngredientCostK = dishPool.reduce((s, x) => {
    const cost = recipeForDish(x.dish.id).reduce((sum, line) =>
      sum + line.qty * (ingredientById(line.ingredientId)?.basePriceK ?? 5), 0);
    return s + x.weight * cost;
  }, 0) / totalWeight;
  const facadeLv = activeUpgradeLevel(ops, "facade", game.day);
  const spaceLv = activeUpgradeLevel(ops, "space", game.day);
  const marketingBoost = Math.min(35, ops.marketingKPerDay / 40);
  const expectedCustomers = Math.max(2, Math.round(
    tables * 2.1 * (scene.footfallPct / 100)
    * (0.72 + game.reputation / 180)
    * (1 + facadeLv * 0.03 + spaceLv * 0.04 + marketingBoost / 100),
  ));
  const staffCount = tier.staff + activeUpgradeLevel(ops, "staff", game.day);
  const laborK = Math.round((60 + staffCount * 115) * Math.sqrt(tier.priceMul));
  const utilitiesK = Math.round((28 + tables * 5
    + activeUpgradeLevel(ops, "kitchen", game.day) * 7
    + activeUpgradeLevel(ops, "cold", game.day) * 8
    + activeUpgradeLevel(ops, "sound", game.day) * 4) * (scene.rentKPerDay / 160));
  const daily = upgradeDailyCosts(ops, game.day);
  const input = complianceInputsOf(game, tables);
  return {
    scene, tier, avgPriceK, avgIngredientCostK, expectedCustomers, staffCount,
    plannedPortions: planned.reduce((s, [, n]) => s + n, 0),
    fixed: {
      rentK: scene.rentKPerDay,
      laborK,
      utilitiesK,
      maintenanceK: daily.maintenanceK,
      depreciationK: daily.depreciationK,
      marketingK: ops.marketingKPerDay,
      expectedFinesK: expectedFineKPerDay(ops, input),
    },
  };
}

function FinanceTab({ game, level, tables, ops, mutate }: {
  game: GameState; level: number; tables: number; ops: OwnerOpsState;
  mutate: (fn: (g: GameState, msgs: string[]) => void) => void;
}) {
  const base = useMemo(() => financeBaseInputs(game, level, tables), [game, level, tables]);
  const [pricePct, setPricePct] = useState(100);
  const [customers, setCustomers] = useState<number | null>(null);
  const [ingredientPct, setIngredientPct] = useState(100);
  const [rentPct, setRentPct] = useState(100);
  const [capexK, setCapexK] = useState(0);
  const customersNow = customers ?? base.expectedCustomers;
  const model = computeFinanceModel({
    avgPriceK: base.avgPriceK * pricePct / 100,
    avgIngredientCostK: base.avgIngredientCostK * ingredientPct / 100,
    customersPerDay: customersNow,
    dishesPerCustomer: 1.6,
    fixed: {
      ...base.fixed,
      rentK: Math.round(base.fixed.rentK * rentPct / 100),
      depreciationK: base.fixed.depreciationK + Math.round(capexK / 180),
      maintenanceK: base.fixed.maintenanceK + Math.round(capexK * 0.0005),
    },
    feesTaxPct: 4,
    consumablesPct: 3,
  });
  const last = ops.ledger[ops.ledger.length - 1];
  const week = summarizeLedger(ops.ledger, 7);
  const month = summarizeLedger(ops.ledger, 30);
  const bill = rentBillK(ops, game.day);
  const maxAbsNet = Math.max(100, ...ops.ledger.slice(-14).map((r) => Math.abs(r.netK)));
  const slider = (
    label: string, value: number, min: number, max: number, step: number,
    onChange: (v: number) => void, suffix: string,
  ) => (
    <label className="block text-[11px] font-bold">
      {label}: <span className="text-amber-300">{value.toLocaleString("vi-VN")}{suffix}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))} className="mt-0.5 w-full accent-amber-500" />
    </label>
  );
  return (
    <div className="mt-2 space-y-2">
      {(model.forecastNetK < 0 || week.lossStreak >= 2) && (
        <p className="flex items-start gap-1.5 rounded-xl border border-red-300/40 bg-red-950/55 p-2.5 text-xs font-bold text-red-100">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          {week.lossStreak >= 2
            ? `Quán lỗ ${week.lossStreak} ngày liên tiếp. Kiểm tra giá bán, lượng khách, chi nguyên liệu và tiền thuê bên dưới.`
            : `Dự báo hôm nay dưới hoà vốn ${fmt(Math.abs(model.forecastNetK))}. Cần thêm khách, tăng giá trị món hoặc giảm chi phí cố định.`}
        </p>
      )}
      <div className="grid grid-cols-2 gap-1.5 text-xs sm:grid-cols-4">
        {[
          ["Giá bán TB/món", fmt(base.avgPriceK)],
          ["Vốn nguyên liệu TB", fmt(base.avgIngredientCostK)],
          ["Đóng góp/món", fmt(model.contributionPerDishK)],
          ["Biên đóng góp", `${model.contributionMarginPct}%`],
          ["Hoà vốn", model.viable ? `${model.breakevenDishes} món/ngày` : "Không hoà vốn"],
          ["Khách cần/ngày", model.viable ? `${model.breakevenCustomers} khách` : "—"],
          ["Doanh thu hoà vốn", model.viable ? fmt(model.breakevenRevenueK) : "—"],
          ["Dự báo lãi/ngày", fmtSigned(model.forecastNetK)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-black/40 px-2.5 py-2 ring-1 ring-amber-100/15">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-[var(--dim)]">{label}</span>
            <span className="block text-sm font-black text-amber-100">{value}</span>
          </div>
        ))}
      </div>
      <div aria-label="Tiến độ dự báo so với hoà vốn">
        <div className="flex justify-between text-[11px] font-bold">
          <span>Dự báo {model.forecastDishes} món · {customersNow} khách · doanh thu {fmt(model.forecastRevenueK)}</span>
          <span>{model.viable ? `${Math.min(999, Math.round(model.forecastDishes / model.breakevenDishes * 100))}% hoà vốn` : ""}</span>
        </div>
        <div className="mt-1 h-3 overflow-hidden rounded-full bg-black/55 ring-1 ring-amber-100/20">
          <div className={`h-full rounded-full ${model.forecastNetK >= 0 ? "bg-emerald-500" : "bg-red-500"}`}
            style={{ width: `${model.viable ? Math.min(100, model.forecastDishes / model.breakevenDishes * 100) : 0}%` }} />
        </div>
        <p className="mt-1 text-[11px] text-[var(--dim)]">
          Công thức: đóng góp/món = giá bán − nguyên liệu − phí/thuế mô phỏng 4% − vật tư 3%.
          Món hoà vốn = chi phí cố định {fmt(model.fixedTotalK)}/ngày ÷ đóng góp/món.
          Giá/vốn lấy từ menu hôm nay{base.plannedPortions ? ` (${base.plannedPortions} phần)` : " (chưa lên menu: dùng món đã mở)"},
          cảnh {base.scene.name}, {tables} bàn, {base.staffCount} nhân viên + chủ quán.
        </p>
      </div>

      <div className="grid gap-2 rounded-xl bg-black/35 p-2.5 ring-1 ring-amber-100/15 sm:grid-cols-2">
        <h4 className="text-xs font-black uppercase tracking-wide text-amber-300 sm:col-span-2">
          Kịch bản dự báo (kéo để thử)
        </h4>
        {slider("Giá bán so với hiện tại", pricePct, 70, 150, 5, setPricePct, "%")}
        {slider("Khách mỗi ngày", customersNow, 2, Math.max(20, base.expectedCustomers * 3), 1, setCustomers, " khách")}
        {slider("Chi phí nguyên liệu", ingredientPct, 60, 180, 5, setIngredientPct, "%")}
        {slider("Tiền thuê mặt bằng", rentPct, 50, 200, 5, setRentPct, "%")}
        {slider("Đầu tư nâng cấp thêm (khấu hao 180 ngày)", capexK, 0, 30000, 500, setCapexK, "k")}
        <label className="block text-[11px] font-bold">
          Ngân sách marketing/ngày: <span className="text-amber-300">{fmt(ops.marketingKPerDay)}</span>
          <input type="range" min={0} max={1000} step={25} value={ops.marketingKPerDay}
            aria-label="Ngân sách marketing mỗi ngày"
            onChange={(e) => mutate((g) => { if (g.ownerOps) g.ownerOps.marketingKPerDay = Number(e.target.value); })}
            className="mt-0.5 w-full accent-amber-500" />
          <span className="font-semibold text-[var(--dim)]">Tăng khách kỳ vọng, trừ thẳng vào chi phí cố định cuối ngày.</span>
        </label>
      </div>

      <div className="overflow-x-auto rounded-xl bg-black/35 ring-1 ring-amber-100/15">
        <table className="w-full min-w-[430px] text-center text-[11px]" aria-label="Bảng nhạy cảm lãi theo giá bán và lượng khách">
          <caption className="px-2 py-1.5 text-left text-xs font-black text-amber-300">
            Nhạy cảm: lãi/ngày theo giá bán (hàng) × khách (cột)
          </caption>
          <thead>
            <tr className="text-[var(--dim)]">
              <th className="px-2 py-1">Giá \ Khách</th>
              {[-30, -15, 0, 15, 30].map((d) => <th key={d} className="px-2 py-1">{d > 0 ? "+" : ""}{d}%</th>)}
            </tr>
          </thead>
          <tbody>
            {[-20, -10, 0, 10, 20].map((dp) => (
              <tr key={dp} className="border-t border-amber-100/10">
                <th className="px-2 py-1">{dp > 0 ? "+" : ""}{dp}%</th>
                {[-30, -15, 0, 15, 30].map((dc) => {
                  const m = computeFinanceModel({
                    avgPriceK: base.avgPriceK * (100 + dp) / 100,
                    avgIngredientCostK: base.avgIngredientCostK,
                    customersPerDay: Math.max(1, Math.round(base.expectedCustomers * (100 + dc) / 100)),
                    dishesPerCustomer: 1.6, fixed: base.fixed, feesTaxPct: 4, consumablesPct: 3,
                  });
                  return (
                    <td key={dc} className={`px-2 py-1 font-bold ${m.forecastNetK >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                      {fmtSigned(m.forecastNetK)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-1.5 text-xs sm:grid-cols-3">
        {[
          [`7 ngày qua (${week.count} ngày có sổ)`, week],
          [`30 ngày qua (${month.count} ngày có sổ)`, month],
        ].map(([label, s]) => {
          const sum = s as typeof week;
          return (
            <div key={label as string} className="rounded-xl bg-black/40 p-2.5 ring-1 ring-amber-100/15">
              <span className="block font-black">{label as string}</span>
              <span className="block text-[var(--dim)]">
                Doanh thu {fmt(sum.revenueK)} · lãi ròng <b className={sum.netK >= 0 ? "text-emerald-300" : "text-red-300"}>{fmtSigned(sum.netK)}</b>
                {" "}· biên {sum.marginPct}% · dòng tiền {fmtSigned(sum.cashFlowK)} · TB {fmtSigned(sum.avgNetK)}/ngày
              </span>
            </div>
          );
        })}
        <div className="rounded-xl bg-black/40 p-2.5 ring-1 ring-amber-100/15">
          <span className="flex items-center gap-1 font-black"><CalendarClock size={14} /> Lịch tiền nhà</span>
          <span className="block text-[var(--dim)]">
            Kỳ tới ngày {ops.rent.nextDueDay} ({ops.rent.nextDueDay - game.day >= 0 ? `còn ${ops.rent.nextDueDay - game.day} ngày` : `quá hạn ${game.day - ops.rent.nextDueDay} ngày`})
            {" "}· hoá đơn dự kiến {fmt(bill.totalK)} · cọc {fmt(ops.rent.depositK)}
            {ops.rent.installments.length > 0 && ` · còn ${ops.rent.installments.length} đợt trả góp`}
          </span>
        </div>
      </div>

      {last ? (
        <div className="rounded-xl bg-black/35 p-2.5 text-xs ring-1 ring-amber-100/15">
          <h4 className="font-black text-amber-300">Sổ lãi lỗ ngày {last.day} (số thật của ca tối)</h4>
          <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
            {[
              ["Doanh thu món", last.revenueDishK], ["Doanh thu đồ uống", last.revenueDrinkK],
              ["Tiền boa", last.tipsK], ["VIP/karaoke", last.vipKaraokeK], ["Chi nhánh", last.branchK],
              ["Giá vốn nguyên liệu (COGS)", -last.cogsK], ["Mua gấp", -last.emergencyK],
              ["Hao hụt hết hạn", -last.wasteK], ["Nhân công", -last.laborK],
              ["Thuê mặt bằng (trích trước)", -last.rentAccruedK], ["Điện nước", -last.utilitiesK],
              ["Bảo trì", -last.maintenanceK], ["Khấu hao", -last.depreciationK],
              ["Marketing", -last.marketingK], ["Phí/thuế mô phỏng", -last.feesTaxK],
              ["Phạt tuân thủ", -last.finesK],
            ].map(([label, value]) => (
              <div key={label as string} className="flex justify-between gap-2">
                <dt className="text-[var(--dim)]">{label as string}</dt>
                <dd className="font-bold">{fmtSigned(value as number)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-2 border-t border-amber-100/20 pt-1">
              <dt className="font-black">Lãi ròng</dt>
              <dd className={`font-black ${last.netK >= 0 ? "text-emerald-300" : "text-red-300"}`}>{fmtSigned(last.netK)}</dd>
            </div>
            <div className="flex justify-between gap-2 border-t border-amber-100/20 pt-1">
              <dt className="font-black">Dòng tiền</dt>
              <dd className="font-black">{fmtSigned(last.cashFlowK)}</dd>
            </div>
            <div className="flex justify-between gap-2 border-t border-amber-100/20 pt-1">
              <dt className="text-[var(--dim)]">Phục vụ / bỏ về</dt>
              <dd className="font-bold">{last.served} / {last.lost}</dd>
            </div>
          </dl>
          <p className="mt-1 text-[11px] text-[var(--dim)]">
            Dòng tiền = lãi ròng + khấu hao − đầu tư trong ngày − tiền nhà đã trả + thuê trích trước.
            Tiền chợ đã trả lúc mua nên không trừ hai lần; COGS là giá vốn của món đã bán.
          </p>
          <div className="mt-2 flex h-16 items-end gap-1" role="img"
            aria-label={`Biểu đồ lãi ròng ${Math.min(14, ops.ledger.length)} ngày gần nhất`}>
            {ops.ledger.slice(-14).map((r) => (
              <span key={r.day} title={`Ngày ${r.day}: ${fmtSigned(r.netK)}`}
                className={`min-w-2 flex-1 rounded-t ${r.netK >= 0 ? "bg-emerald-500/80" : "bg-red-500/80"}`}
                style={{ height: `${Math.max(8, Math.abs(r.netK) / maxAbsNet * 100)}%` }} />
            ))}
          </div>
        </div>
      ) : (
        <p className="rounded-xl bg-black/35 p-2.5 text-xs text-[var(--dim)] ring-1 ring-amber-100/15">
          Chưa có sổ ngày nào — mở quán buổi tối một ca, hệ thống sẽ ghi doanh thu theo món/đồ uống,
          giá vốn theo lô nguyên liệu, hao hụt, nhân công, thuê, điện nước, bảo trì/khấu hao và lãi ròng thật của ca đó.
        </p>
      )}
      <p className="text-[11px] text-[var(--dim)]">
        Chi phí cố định dự báo: thuê {fmt(base.fixed.rentK)} · nhân công {fmt(base.fixed.laborK)} ·
        điện nước {fmt(base.fixed.utilitiesK)} · bảo trì {fmt(base.fixed.maintenanceK)} ·
        khấu hao {fmt(base.fixed.depreciationK)} · marketing {fmt(base.fixed.marketingK)} ·
        phạt kỳ vọng {fmt(base.fixed.expectedFinesK)}/ngày (từ rủi ro tuân thủ).
      </p>
    </div>
  );
}

function ComplianceTab({ game, tables, ops, input, mutate, busy, onMeetNpc, setTab, onBuyPermit, errandReady, onStartErrand }: {
  game: GameState; tables: number; ops: OwnerOpsState;
  input: ComplianceInputs;
  mutate: (fn: (g: GameState, msgs: string[]) => void) => void;
  busy: string; onMeetNpc: () => void; setTab: (t: OwnerOpsTab) => void;
  onBuyPermit: (permitId: string) => void;
  errandReady: (kind: string) => boolean;
  onStartErrand: (kind: string, label: string) => void;
}) {
  const risks = complianceRisks(ops, input);
  const score = complianceScore(ops, input);
  const noise = noiseDbEstimate(ops, input);
  const bill = rentBillK(ops, game.day);
  const event = ops.pendingEvent;
  const totalViolations = Object.values(ops.compliance.violations).reduce((s, n) => s + (n ?? 0), 0);
  const licenseRisk = Math.min(95, totalViolations * 9 + Math.max(0, 60 - score));

  const resolve = (
    outcome: string, amountK: number,
    apply: (g: GameState, msgs: string[]) => void,
    violation = false,
  ) => {
    // Khắc phục tại chỗ làm ngay; giấy tờ/thương lượng/phạt phải đi gặp NPC.
    const onSite = outcome.startsWith("Đã khắc phục ngay");
    const kind = event?.kind === "landlord" ? "landlord"
      : event?.kind === "noise" ? "neighbor" : "authority";
    if (!onSite && !errandReady(kind)) {
      onStartErrand(kind, event ? `Gặp ${event.speaker} xử lý: ${event.title}` : "Đi gặp NPC xử lý việc");
      return;
    }
    mutate((g, msgs) => {
      const o = g.ownerOps!;
      const ev = o.pendingEvent;
      if (!ev) return;
      apply(g, msgs);
      if (violation) o.compliance.violations[ev.kind] = (o.compliance.violations[ev.kind] ?? 0) + 1;
      o.compliance.history = [
        { day: g.day, kind: ev.kind, label: ev.title, outcome, amountK },
        ...o.compliance.history,
      ].slice(0, 40);
      o.compliance.lastEventDay = g.day;
      o.pendingEvent = null;
      msgs.push(outcome);
    });
  };

  const payRent = (amount: number, label: string) => {
    if (game.money < amount) {
      mutate((_g, msgs) => msgs.push(`Tiền quán còn ${fmt(game.money)}, chưa đủ ${fmt(amount)} để ${label}. Thử xin trả góp/gia hạn.`));
      return;
    }
    resolve(`${label}: đã trả ${fmt(amount)}. Chủ nhà yên tâm, quan hệ tốt hơn.`, amount, (g) => {
      const o = g.ownerOps!;
      g.money -= amount;
      o.rent.lastPaidDay = g.day;
      o.rent.nextDueDay = Math.max(o.rent.nextDueDay, g.day) + 7;
      o.rent.promiseDay = null;
      o.rent.relationship = Math.min(100, o.rent.relationship + 6);
      o.capexLog = [...o.capexLog, { day: g.day, amountK: amount, label: `Trả tiền nhà ${fmt(amount)}` }].slice(-60);
    });
  };

  return (
    <div className="mt-2 space-y-2">
      <div className="grid grid-cols-2 gap-1.5 text-xs sm:grid-cols-4">
        <div className="rounded-xl bg-black/40 px-2.5 py-2 ring-1 ring-amber-100/15">
          <span className="block text-[10px] font-bold uppercase text-[var(--dim)]">Điểm tuân thủ</span>
          <span className={`block text-lg font-black ${score >= 75 ? "text-emerald-300" : score >= 55 ? "text-amber-300" : "text-red-300"}`}>{score}/100</span>
        </div>
        <div className="rounded-xl bg-black/40 px-2.5 py-2 ring-1 ring-amber-100/15">
          <span className="block text-[10px] font-bold uppercase text-[var(--dim)]">Tiếng ồn ước tính</span>
          <span className="block text-lg font-black">{noise} dB</span>
          <span className="text-[10px] text-[var(--dim)]">giới hạn tự đặt {ops.compliance.noiseLimitDb} dB</span>
        </div>
        <div className="rounded-xl bg-black/40 px-2.5 py-2 ring-1 ring-amber-100/15">
          <span className="block text-[10px] font-bold uppercase text-[var(--dim)]">Tiền nhà kỳ tới</span>
          <span className="block text-sm font-black">Ngày {ops.rent.nextDueDay} · {fmt(bill.totalK)}</span>
          <span className="text-[10px] text-[var(--dim)]">
            {bill.overdueDays > 0 ? `quá hạn ${bill.overdueDays} ngày, phí chậm ${fmt(bill.lateFeeK)}` : `còn ${ops.rent.nextDueDay - game.day} ngày`} · quan hệ {ops.rent.relationship}/100
          </span>
        </div>
        <div className="rounded-xl bg-black/40 px-2.5 py-2 ring-1 ring-amber-100/15">
          <span className="block text-[10px] font-bold uppercase text-[var(--dim)]">Rủi ro giấy phép</span>
          <span className={`block text-lg font-black ${licenseRisk >= 50 ? "text-red-300" : "text-amber-200"}`}>{licenseRisk}%</span>
          <span className="text-[10px] text-[var(--dim)]">{totalViolations} lần vi phạm đã ghi</span>
        </div>
      </div>

      {event ? (
        <div className="rounded-xl border border-amber-300/40 bg-amber-950/45 p-3 text-xs" role="alertdialog" aria-label={event.title}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-black">{KIND_META[event.kind].icon} {event.title}</span>
            <span className={`rounded-full px-2 py-0.5 font-black ${event.severity >= 3 ? "bg-red-600 text-white" : "bg-amber-600 text-[#2a1a05]"}`}>
              {event.severity === 1 ? "Nhắc nhở" : event.severity === 2 ? "Cảnh cáo + phạt" : "Nghiêm trọng"}
            </span>
            <button type="button" className="px-btn ml-auto bg-sky-700 px-2.5 py-1.5 text-[11px] text-white"
              aria-label={`Gặp ${event.speaker} trong cảnh 3D`} onClick={onMeetNpc}>
              👀 Gặp NPC trong 3D
            </button>
          </div>
          <p className="mt-1.5"><b>{event.speaker}:</b> “{event.dialogue}”</p>
          {!errandReady(event.kind === "landlord" ? "landlord" : event.kind === "noise" ? "neighbor" : "authority") && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-black/45 px-2.5 py-2">
              <span className="font-bold text-amber-200">
                🧭 Việc này phải rời quán đi gặp {event.speaker} trao đổi trực tiếp mới xử lý giấy tờ/thương lượng được. Khắc phục tại chỗ vẫn làm ngay.
              </span>
              <button type="button" className="px-btn bg-amber-500 px-3 py-1.5 text-[11px] text-[#2a1a05]"
                aria-label={`Đi gặp ${event.speaker} để xử lý sự kiện`}
                onClick={() => onStartErrand(
                  event.kind === "landlord" ? "landlord" : event.kind === "noise" ? "neighbor" : "authority",
                  `Gặp ${event.speaker} xử lý: ${event.title}`)}>
                Đi gặp NPC theo ★
              </button>
            </div>
          )}
          <ul className="mt-2 space-y-1">
            {event.checklist.map((row) => (
              <li key={row.label} className="flex flex-wrap justify-between gap-2 rounded-lg bg-black/40 px-2.5 py-1.5">
                <span>{row.ok ? "✅" : "❌"} {row.label}</span>
                <span className="font-bold text-[var(--dim)]">{row.detail}</span>
              </li>
            ))}
          </ul>
          {event.kind === "landlord" ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" className="px-btn bg-emerald-600 px-3 py-2 text-xs text-emerald-950"
                aria-label={`Trả tiền nhà ngay ${fmt(event.amountK)}`} onClick={() => payRent(event.amountK, "Trả tiền nhà")}>
                💸 Trả ngay {fmt(event.amountK)}
              </button>
              <button type="button" className="px-btn bg-black/50 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/25"
                aria-label="Xin chủ nhà trả góp 3 đợt"
                onClick={() => resolve("Chủ nhà đồng ý trả góp 3 đợt trong 6 ngày. Nhớ trả đúng hẹn để giữ quan hệ.", 0, (g) => {
                  const o = g.ownerOps!;
                  const each = Math.ceil(event.amountK / 3);
                  o.rent.installments = [2, 4, 6].map((d) => ({ dueDay: g.day + d, amountK: each }));
                  o.rent.nextDueDay = g.day + 7;
                  o.rent.relationship = Math.max(0, o.rent.relationship - 4);
                })}>
                Xin trả góp 3 đợt
              </button>
              <button type="button" className="px-btn bg-black/50 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/25"
                aria-label="Hẹn chủ nhà 3 ngày nữa trả"
                onClick={() => resolve("Đã hẹn rõ ngày trả sau 3 ngày. Quá hẹn nữa sẽ tăng phí chậm và rủi ro bị lấy lại mặt bằng.", 0, (g) => {
                  const o = g.ownerOps!;
                  o.rent.promiseDay = g.day + 3;
                  o.rent.nextDueDay = g.day + 3;
                  o.rent.relationship = Math.max(0, o.rent.relationship - 6);
                })}>
                Hẹn 3 ngày nữa
              </button>
              <button type="button" className="px-btn bg-black/50 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/25"
                aria-label="Đối chiếu lại điện nước và phí chậm với chủ nhà"
                onClick={() => {
                  const success = ops.rent.relationship >= 55;
                  const reduced = success ? Math.max(0, event.amountK - Math.round(bill.utilitiesK * 0.5) - bill.lateFeeK) : event.amountK;
                  if (game.money < reduced) {
                    mutate((_g, msgs) => msgs.push(`Đối chiếu xong còn ${fmt(reduced)} nhưng tiền quán chưa đủ. Xin trả góp nhé.`));
                    return;
                  }
                  resolve(success
                    ? `Đối chiếu hoá đơn: chủ nhà giảm một phần điện nước và bỏ phí chậm, còn ${fmt(reduced)} đã thanh toán.`
                    : `Đối chiếu xong hoá đơn vẫn đúng ${fmt(reduced)}, đã thanh toán.`, reduced, (g) => {
                    const o = g.ownerOps!;
                    g.money -= reduced;
                    o.rent.lastPaidDay = g.day;
                    o.rent.nextDueDay = Math.max(o.rent.nextDueDay, g.day) + 7;
                    o.rent.relationship = Math.min(100, o.rent.relationship + (success ? 2 : -2));
                  });
                }}>
                Đối chiếu hoá đơn
              </button>
              <button type="button" className="px-btn bg-black/50 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/25"
                aria-label="Xem cảnh quán khác rẻ hơn để chuyển mặt bằng"
                onClick={() => setTab("scene")}>
                Chuyển mặt bằng rẻ hơn
              </button>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" className="px-btn bg-emerald-600 px-3 py-2 text-xs text-emerald-950"
                aria-label="Khắc phục ngay theo yêu cầu kiểm tra"
                onClick={() => resolve("Đã khắc phục ngay: thu bàn vào ranh giới, giảm âm lượng, dọn vệ sinh và bỏ hàng quá hạn. Được ghi nhận hợp tác tốt.", 0, (g) => {
                  const o = g.ownerOps!;
                  if (event.kind === "sidewalk" || event.kind === "parking" || event.kind === "signage") {
                    o.compliance.layoutMode = "inside";
                    o.compliance.boundaryOn = true;
                  }
                  if (event.kind === "noise") {
                    o.compliance.noiseLimitDb = Math.min(o.compliance.noiseLimitDb, 65);
                    o.compliance.closingHour = Math.min(o.compliance.closingHour, 22);
                    if (g.ownerKaraoke) {
                      g.ownerKaraoke.volumeLimit = Math.min(g.ownerKaraoke.volumeLimit, 60);
                      g.ownerKaraoke.curfewHour = Math.min(g.ownerKaraoke.curfewHour, 22);
                    }
                  }
                  if (event.kind === "expiry" || event.kind === "hygiene") {
                    if (g.market) {
                      const removed = g.market.inventory.filter((l) => l.expiresDay < g.day);
                      g.ingredients = Math.max(0, g.ingredients - removed.reduce((s, l) => s + l.qty, 0));
                      g.market.inventory = g.market.inventory.filter((l) => l.expiresDay >= g.day);
                      for (const d of dishExpiryList(g).filter((x) => x.status === "expired")) {
                        delete g.market.menuPlan[d.dishId];
                      }
                    }
                  }
                  g.reputation = Math.min(100, g.reputation + 2);
                })}>
                ✅ Khắc phục ngay
              </button>
              <button type="button" className="px-btn bg-black/50 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/25"
                aria-label="Xin thêm 2 ngày để khắc phục"
                onClick={() => resolve("Được gia hạn 2 ngày để khắc phục. Chưa khắc phục sẽ bị nhắc lại nặng hơn.", 0, (g) => {
                  g.ownerOps!.compliance.lastEventDay = g.day;
                }, true)}>
                Xin thêm 2 ngày
              </button>
              <button type="button" className="px-btn bg-black/50 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/25"
                aria-label="Mở nâng cấp để sửa triệt để"
                onClick={() => setTab("upgrade")}>
                Nâng cấp/sửa triệt để
              </button>
              <button type="button" className="px-btn bg-red-700 px-3 py-2 text-xs text-white"
                aria-label={`Nộp phạt mô phỏng ${fmt(event.amountK)}`}
                onClick={() => {
                  if (game.money < event.amountK) {
                    mutate((_g, msgs) => msgs.push(`Chưa đủ ${fmt(event.amountK)} nộp phạt. Khắc phục ngay vẫn là cách rẻ nhất.`));
                    return;
                  }
                  resolve(`Đã nộp phạt mô phỏng ${fmt(event.amountK)} và ghi vào sổ lãi lỗ. Lần sau mức phạt sẽ cao hơn.`, event.amountK, (g) => {
                    g.money -= event.amountK;
                    g.reputation = Math.max(0, g.reputation - 3);
                    g.ownerOps!.capexLog = [...g.ownerOps!.capexLog,
                      { day: g.day, amountK: event.amountK, label: `Phạt tuân thủ ${event.title}` }].slice(-60);
                    if (event.severity >= 3) g.ownerOps!.compliance.closedUntilDay = g.day + 1;
                  }, true);
                }}>
                Nộp phạt {fmt(event.amountK)}
              </button>
              <button type="button" className="px-btn bg-black/50 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/25"
                aria-label="Khiếu nại kèm bằng chứng tuân thủ"
                onClick={() => {
                  const okCount = event.checklist.filter((r) => r.ok).length;
                  const success = okCount >= Math.ceil(event.checklist.length / 2) && score >= 55;
                  resolve(success
                    ? "Khiếu nại được chấp nhận nhờ bằng chứng tuân thủ: chỉ nhắc nhở, không phạt."
                    : `Khiếu nại chưa đủ căn cứ: vẫn phải khắc phục và nộp ${fmt(event.amountK)}.`, success ? 0 : event.amountK, (g) => {
                    if (!success) {
                      g.money -= event.amountK;
                      g.reputation = Math.max(0, g.reputation - 2);
                      g.ownerOps!.capexLog = [...g.ownerOps!.capexLog,
                        { day: g.day, amountK: event.amountK, label: `Phạt tuân thủ ${event.title}` }].slice(-60);
                    } else {
                      g.reputation = Math.min(100, g.reputation + 1);
                    }
                  }, !success);
                }}>
                Khiếu nại có bằng chứng
              </button>
            </div>
          )}
          <p className="mt-1.5 text-[11px] text-[var(--dim)]">
            Không có lựa chọn hối lộ. Cách bền nhất là khắc phục thật: bố cục trong ranh giới,
            âm lượng/giờ đóng cửa hợp lý, vệ sinh/PCCC và bỏ hàng quá hạn.
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-black/35 p-2.5 text-xs ring-1 ring-amber-100/15">
          <span className="font-bold">Chưa có đoàn kiểm tra/chủ nhà tới. Rủi ro cao nhất hiện tại: {risks[0]?.label} ({risks[0]?.riskPct}%).</span>
          <button type="button" className="px-btn ml-auto bg-sky-700 px-3 py-2 text-xs text-white"
            aria-label="Xin kiểm tra thử để biết điểm yếu tuân thủ"
            onClick={() => mutate((g, msgs) => {
              const kind = risks[0]?.kind ?? "sidewalk";
              g.ownerOps!.pendingEvent = buildComplianceEvent(g, tables, kind);
              msgs.push("Đã mời kiểm tra thử — NPC sẽ tới quán, xử lý theo danh sách kiểm tra nhé.");
            })}>
            <ClipboardCheck size={14} className="mr-1 inline" /> Xin kiểm tra thử
          </button>
          <button type="button" className="px-btn bg-black/50 px-3 py-2 text-xs text-amber-50 ring-1 ring-amber-100/25"
            aria-label="Trả tiền nhà sớm cho kỳ tới"
            onClick={() => {
              if (game.money < bill.totalK) {
                mutate((_g, msgs) => msgs.push(`Tiền quán chưa đủ ${fmt(bill.totalK)} để trả sớm tiền nhà.`));
                return;
              }
              mutate((g, msgs) => {
                const o = g.ownerOps!;
                g.money -= bill.totalK;
                o.rent.lastPaidDay = g.day;
                o.rent.nextDueDay += 7;
                o.rent.relationship = Math.min(100, o.rent.relationship + 5);
                msgs.push(`Đã trả sớm tiền nhà ${fmt(bill.totalK)}. Kỳ tới ngày ${o.rent.nextDueDay}.`);
              });
            }}>
            <Landmark size={14} className="mr-1 inline" /> Trả tiền nhà sớm {fmt(bill.totalK)}
          </button>
        </div>
      )}

      <div className="grid gap-2 lg:grid-cols-2">
        <div className="rounded-xl bg-black/35 p-2.5 text-xs ring-1 ring-amber-100/15">
          <h4 className="font-black text-amber-300">Phòng ngừa: bố cục & âm thanh</h4>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Bố cục bàn so với vỉa hè">
            {([["inside", "Thu vào trong"], ["mixed", "Một phần vỉa hè"], ["sidewalk", "Tràn vỉa hè"]] as const).map(([mode, label]) => (
              <button key={mode} type="button" aria-pressed={ops.compliance.layoutMode === mode}
                aria-label={`Bố cục bàn: ${label}`}
                onClick={() => mutate((g, msgs) => {
                  g.ownerOps!.compliance.layoutMode = mode;
                  msgs.push(mode === "inside"
                    ? "Đã thu bàn vào trong ranh giới — ít khách vãng lai hơn chút nhưng an toàn trật tự."
                    : mode === "sidewalk" ? "Bàn tràn vỉa hè: đông hơn nhưng rủi ro bị nhắc rất cao."
                    : "Bố cục một phần vỉa hè trong vạch cho phép.");
                })}
                className={`rounded-full px-2.5 py-1.5 font-extrabold ${ops.compliance.layoutMode === mode ? "bg-amber-600 text-[#2a1a05]" : "bg-black/50 text-amber-50 ring-1 ring-amber-100/25"}`}>
                {label}
              </button>
            ))}
            <label className="flex cursor-pointer items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1.5 font-extrabold ring-1 ring-amber-100/25">
              <input type="checkbox" className="h-4 w-4" checked={ops.compliance.boundaryOn}
                aria-label="Hiện vạch ranh giới vỉa hè trong 3D"
                onChange={(e) => mutate((g) => { g.ownerOps!.compliance.boundaryOn = e.target.checked; })} />
              Vạch ranh giới 3D
            </label>
          </div>
          <label className="mt-2 block font-bold">
            Giới hạn tiếng ồn tự đặt: {ops.compliance.noiseLimitDb} dB (hiện ước tính {noise} dB)
            <input type="range" min={55} max={85} step={1} value={ops.compliance.noiseLimitDb}
              aria-label="Giới hạn tiếng ồn tự đặt theo decibel"
              onChange={(e) => mutate((g) => { g.ownerOps!.compliance.noiseLimitDb = Number(e.target.value); })}
              className="mt-0.5 w-full accent-amber-500" />
          </label>
          <label className="block font-bold">
            Giờ ngừng karaoke/đóng cửa yên tĩnh
            <select aria-label="Giờ ngừng karaoke" value={ops.compliance.closingHour}
              onChange={(e) => mutate((g, msgs) => {
                const hour = Number(e.target.value);
                g.ownerOps!.compliance.closingHour = hour;
                if (g.ownerKaraoke) g.ownerKaraoke.curfewHour = hour;
                msgs.push(`Karaoke ngừng sau ${hour}h, hàng xóm yên tâm hơn.`);
              })}
              className="mt-1 w-full rounded-xl bg-black/50 px-2.5 py-2 text-amber-50">
              {[21, 22, 23, 24].map((h) => <option key={h} value={h}>{h === 24 ? "24h (rủi ro cao)" : `${h}h`}</option>)}
            </select>
          </label>
          <ul className="mt-2 space-y-1">
            {risks.slice(0, 5).map((r) => (
              <li key={r.kind} className="flex flex-wrap justify-between gap-2 rounded-lg bg-black/40 px-2 py-1.5">
                <span className="font-bold">{r.label}</span>
                <span className={r.riskPct >= 55 ? "font-black text-red-300" : "font-bold text-amber-200"}>
                  rủi ro {r.riskPct}% · phạt ~{fmt(r.fineK)}
                </span>
                <span className="w-full text-[11px] text-[var(--dim)]">{r.reason}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-[var(--dim)]">
            Phạt kỳ vọng {fmt(expectedFineKPerDay(ops, input))}/ngày đã đưa vào chi phí cố định hoà vốn.
          </p>
        </div>

        <div className="rounded-xl bg-black/35 p-2.5 text-xs ring-1 ring-amber-100/15">
          <h4 className="flex items-center gap-1 font-black text-amber-300"><Building2 size={14} /> Giấy tờ / hồ sơ (mô phỏng)</h4>
          <ul className="mt-1.5 space-y-1.5">
            {PERMITS.map((permit) => {
              const done = !!ops.compliance.permits[permit.id];
              return (
                <li key={permit.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-black/40 px-2.5 py-2">
                  <span className="min-w-40 flex-1">
                    <b>{done ? "✅" : "⬜"} {permit.name}</b>
                    <span className="block text-[11px] text-[var(--dim)]">{permit.desc}</span>
                  </span>
                  {done ? <span className="font-extrabold text-emerald-300">Đã có</span> : (
                    <button type="button" disabled={busy === "permit" || game.money < permit.costK}
                      aria-label={`Làm hồ sơ ${permit.name}, ${fmt(permit.costK)}`}
                      className="px-btn bg-amber-600 px-2.5 py-1.5 text-[11px] text-[#2a1a05]"
                      onClick={() => onBuyPermit(permit.id)}>
                      Làm hồ sơ {fmt(permit.costK)}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <h4 className="mt-3 flex items-center gap-1 font-black text-amber-300"><Wallet size={14} /> Lịch sử tuân thủ</h4>
          {ops.compliance.history.length === 0
            ? <p className="mt-1 text-[var(--dim)]">Chưa có sự kiện nào. Chủ nhà tới theo kỳ 7 ngày; kiểm tra xuất hiện theo rủi ro, không spam.</p>
            : (
              <ul className="mt-1 space-y-1">
                {ops.compliance.history.slice(0, 6).map((h, i) => (
                  <li key={`${h.day}-${i}`} className="rounded-lg bg-black/40 px-2.5 py-1.5">
                    <b>Ngày {h.day} · {h.label}</b>{h.amountK ? ` · ${fmt(h.amountK)}` : ""}
                    <span className="block text-[11px] text-[var(--dim)]">{h.outcome}</span>
                  </li>
                ))}
              </ul>
            )}
        </div>
      </div>
    </div>
  );
}
