/**
 * Catalog vận hành chủ quán dùng chung client + server (thuần dữ liệu/hàm):
 * cảnh quán (view 3D + thuê mặt bằng), nâng cấp, vật liệu, hạn dùng,
 * tuân thủ (chủ nhà / trật tự / vệ sinh) và mô hình lãi–lỗ / hoà vốn.
 * Tiền tính bằng nghìn đồng trong game (k). Server tính lại giá khi mua
 * nâng cấp/đổi cảnh/sửa chữa/giấy phép nên không tin giá client gửi lên.
 */

export type SceneStyleId =
  | "hem-saigon" | "goc-nga-tu" | "ven-song" | "pho-co-hoi-an"
  | "san-vuon" | "rooftop" | "oc-ven-bien" | "nha-hang-gia-dinh";

export interface TavernSceneStyle {
  id: SceneStyleId;
  name: string;
  icon: string;
  desc: string;
  layoutLabel: string;
  streetView: string;
  signText: string;
  tableLabel: string;
  kitchenLabel: string;
  surroundings: string;
  lightingLabel: string;
  cameraLabel: string;
  reqLevel: number;
  relocationK: number;
  cooldownDays: number;
  /** Thuê mặt bằng quy đổi mỗi ngày (thu theo kỳ 7 ngày). */
  rentKPerDay: number;
  depositK: number;
  /** % lượng khách so với hẻm Sài Gòn. */
  footfallPct: number;
  /** Hệ số chi tiêu trung bình của phân khúc khách. */
  spendMul: number;
  patiencePct: number;
  tipPct: number;
  customerMix: string;
  /** Độ nhạy tiếng ồn/khói/vỉa hè 0..100 — càng cao càng dễ bị nhắc. */
  complianceSensitivity: number;
  backdrop: string;
  facade: string;
  awning: string;
  sky: string;
  accent: string;
  signBg: string;
  signFg: string;
  tableColor: string;
  chairColor: string;
  lightColor: string;
  kitchenSide: -1 | 1;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
}

export const TAVERN_SCENE_STYLES: TavernSceneStyle[] = [
  {
    id: "hem-saigon", name: "Hẻm Sài Gòn", icon: "🏮",
    desc: "Quán gốc trong hẻm ẩm thực: bàn nhựa sát tường, bếp than cuối hẻm, khách quen là chính.",
    layoutLabel: "2 dãy bàn dọc hẻm hẹp", streetView: "Hẻm nhỏ, xe máy qua chậm",
    signText: "QUÁN CHÚ BA · HẺM NHẬU", tableLabel: "Bàn nhựa xanh, ghế đỏ thấp",
    kitchenLabel: "Bếp than cuối hẻm bên phải", surroundings: "Nhà phố, dây điện, sạp tạp hoá đầu hẻm",
    lightingLabel: "Dây đèn vàng ấm, sáng vừa", cameraLabel: "Từ đầu hẻm nhìn dọc vào quán",
    reqLevel: 1, relocationK: 0, cooldownDays: 2, rentKPerDay: 110, depositK: 500,
    footfallPct: 100, spendMul: 1, patiencePct: 8, tipPct: 0,
    customerMix: "Khách quen, dân văn phòng tan ca, nhóm bạn học",
    complianceSensitivity: 55, backdrop: "city",
    facade: "#a08b62", awning: "#7d9484", sky: "#0d1526", accent: "#c98a3c",
    signBg: "#efe3c8", signFg: "#a83a32", tableColor: "#2b4f9e", chairColor: "#a83a32",
    lightColor: "#e0a05e", kitchenSide: 1, cameraPos: [7.4, 4.6, 13.2], cameraTarget: [0.2, 0.8, 0.4],
  },
  {
    id: "goc-nga-tu", name: "Góc ngã tư", icon: "🚦",
    desc: "Mặt tiền hai mặt đường, đèn giao thông và dòng xe qua lại — đông khách vãng lai nhất phố.",
    layoutLabel: "Bàn chữ L ôm góc phố", streetView: "Ngã tư, vạch qua đường, đèn tín hiệu",
    signText: "QUÁN CHÚ BA · GÓC NGÃ TƯ", tableLabel: "Bàn nhựa xanh xếp chữ L",
    kitchenLabel: "Bếp góc trong, khói bay ra mặt đường", surroundings: "Nhà phố hai mặt tiền, biển hiệu, xe cộ",
    lightingLabel: "Đèn đường + dây đèn, sáng rõ", cameraLabel: "Từ giữa ngã tư nhìn chéo vào góc quán",
    reqLevel: 5, relocationK: 900, cooldownDays: 3, rentKPerDay: 210, depositK: 1200,
    footfallPct: 128, spendMul: 1.04, patiencePct: -4, tipPct: 2,
    customerMix: "Khách vãng lai, shipper, nhóm đồng nghiệp",
    complianceSensitivity: 82, backdrop: "city",
    facade: "#b89a6e", awning: "#8a5a3a", sky: "#101830", accent: "#c9743a",
    signBg: "#f2e2c4", signFg: "#8a3a26", tableColor: "#2b4f9e", chairColor: "#b04a3a",
    lightColor: "#e8b06a", kitchenSide: 1, cameraPos: [10.5, 5.8, 15.5], cameraTarget: [0.4, 0.8, 0.6],
  },
  {
    id: "ven-song", name: "Ven sông Miền Tây", icon: "🛶",
    desc: "Sàn gỗ ven sông, ghe xuồng qua lại, gió mát và khách ngồi lâu lai rai lẩu mắm.",
    layoutLabel: "Một dãy bàn dài dọc bờ sông", streetView: "Bờ kè, cầu nhỏ, ghe hàng",
    signText: "QUÁN CHÚ BA · VEN SÔNG", tableLabel: "Bàn gỗ thấp, ghế đẩu tre",
    kitchenLabel: "Bếp củi bên trái gần bến nước", surroundings: "Sông, vườn cây, chợ nổi xa xa",
    lightingLabel: "Đèn lồng giấy phản chiếu mặt nước", cameraLabel: "Từ mặt sông nhìn vào bờ quán",
    reqLevel: 12, relocationK: 1600, cooldownDays: 3, rentKPerDay: 150, depositK: 900,
    footfallPct: 108, spendMul: 1.06, patiencePct: 14, tipPct: 4,
    customerMix: "Gia đình, khách du lịch sông nước, bạn bè họp mặt",
    complianceSensitivity: 38, backdrop: "river",
    facade: "#b8a678", awning: "#5a8a4a", sky: "#0d1a24", accent: "#c9a83c",
    signBg: "#e8dcc0", signFg: "#4a5d2e", tableColor: "#7a5a38", chairColor: "#9a7a4a",
    lightColor: "#e8c88a", kitchenSide: -1, cameraPos: [-8.8, 4.2, 13.8], cameraTarget: [0, 0.8, 0.2],
  },
  {
    id: "pho-co-hoi-an", name: "Phố cổ Hội An", icon: "🏯",
    desc: "Tường vàng phố cổ, đèn lồng nhiều màu trầm, khách du lịch chụp hình và gọi đặc sản.",
    layoutLabel: "Sân trong chữ U quanh giếng trời", streetView: "Phố đi bộ, nhà cổ mái ngói",
    signText: "QUÁN CHÚ BA · PHỐ CỔ", tableLabel: "Bàn gỗ tối, ghế mây",
    kitchenLabel: "Bếp trong nhà cổ bên trái", surroundings: "Đèn lồng, tường vàng, mái ngói âm dương",
    lightingLabel: "Đèn lồng ấm, ánh sáng dịu", cameraLabel: "Từ phố đi bộ nhìn qua cổng đèn lồng",
    reqLevel: 20, relocationK: 2600, cooldownDays: 4, rentKPerDay: 300, depositK: 2000,
    footfallPct: 118, spendMul: 1.18, patiencePct: 6, tipPct: 8,
    customerMix: "Khách du lịch, cặp đôi, nhóm chụp hình check-in",
    complianceSensitivity: 66, backdrop: "oldtown",
    facade: "#c9a44e", awning: "#8a4a3a", sky: "#0e1a2c", accent: "#b45a3a",
    signBg: "#3a2c1e", signFg: "#e8c88a", tableColor: "#5d4630", chairColor: "#a8875a",
    lightColor: "#e8a86a", kitchenSide: -1, cameraPos: [6.8, 4.4, 14.8], cameraTarget: [0.2, 0.9, -0.4],
  },
  {
    id: "san-vuon", name: "Sân vườn", icon: "🌿",
    desc: "Vườn cây mát, dù che và bàn rải rác dưới tán lá — hợp gia đình và tiệc nhỏ cuối tuần.",
    layoutLabel: "Bàn rải rác dưới tán cây, lối đi uốn", streetView: "Cổng vườn, đường làng yên tĩnh",
    signText: "QUÁN CHÚ BA · SÂN VƯỜN", tableLabel: "Bàn đá/gỗ vườn, ghế tựa",
    kitchenLabel: "Chòi bếp riêng cuối vườn bên phải", surroundings: "Cây xanh, hồ cá nhỏ, hàng rào tre",
    lightingLabel: "Đèn treo cây, sáng loang lổ dịu", cameraLabel: "Góc cao nhìn toàn cảnh vườn",
    reqLevel: 16, relocationK: 2200, cooldownDays: 3, rentKPerDay: 190, depositK: 1400,
    footfallPct: 104, spendMul: 1.1, patiencePct: 16, tipPct: 5,
    customerMix: "Gia đình ba thế hệ, tiệc sinh nhật, khách quen cuối tuần",
    complianceSensitivity: 30, backdrop: "garden",
    facade: "#9a8a66", awning: "#5d7a4a", sky: "#0d1c26", accent: "#7a9a5a",
    signBg: "#e4d8b8", signFg: "#44552e", tableColor: "#6e6250", chairColor: "#7a6a4a",
    lightColor: "#d8c88a", kitchenSide: 1, cameraPos: [9.6, 7.2, 14.2], cameraTarget: [0, 0.6, 0.4],
  },
  {
    id: "rooftop", name: "Rooftop skyline", icon: "🌆",
    desc: "Sân thượng nhìn xuống phố đêm, lan can kính, khách trẻ và dân văn phòng chi tiêu cao.",
    layoutLabel: "Bàn cao dọc lan can + khu sofa", streetView: "Skyline thành phố, đường phố dưới thấp",
    signText: "CHÚ BA ROOFTOP", tableLabel: "Bàn cao mặt đá, ghế bar",
    kitchenLabel: "Quầy bếp mở phía trong bên trái", surroundings: "Tòa nhà cao tầng, đèn phố, gió tầng cao",
    lightingLabel: "Đèn dây + ánh phố, tông lạnh hơn", cameraLabel: "Từ lan can nhìn dọc sân thượng và skyline",
    reqLevel: 35, relocationK: 6000, cooldownDays: 5, rentKPerDay: 620, depositK: 4500,
    footfallPct: 112, spendMul: 1.32, patiencePct: -2, tipPct: 12,
    customerMix: "Dân văn phòng, khách trẻ check-in, tiệc công ty nhỏ",
    complianceSensitivity: 58, backdrop: "city",
    facade: "#6e6a72", awning: "#3d434d", sky: "#0c1428", accent: "#c9a44e",
    signBg: "#23262e", signFg: "#e8c88a", tableColor: "#4a4a52", chairColor: "#33363e",
    lightColor: "#d8c8a8", kitchenSide: -1, cameraPos: [11.5, 6.4, 12.6], cameraTarget: [0.2, 0.9, -0.6],
  },
  {
    id: "oc-ven-bien", name: "Quán ốc ven biển", icon: "🐚",
    desc: "Bàn trên cát sát sóng, dù biển và hải sản tươi — đông nhất lúc hoàng hôn và cuối tuần.",
    layoutLabel: "Hai hàng bàn hướng mặt biển", streetView: "Bãi cát, sóng, thuyền thúng",
    signText: "QUÁN ỐC CHÚ BA · VEN BIỂN", tableLabel: "Bàn nhựa trắng, ghế thấp màu cát",
    kitchenLabel: "Bếp nướng hải sản bên phải, khói thơm", surroundings: "Biển, dừa, thuyền cá, chợ hải sản",
    lightingLabel: "Đèn bão + hoàng hôn/ánh trăng", cameraLabel: "Từ bãi cát nhìn vào quán và biển sau lưng",
    reqLevel: 26, relocationK: 3800, cooldownDays: 4, rentKPerDay: 340, depositK: 2400,
    footfallPct: 122, spendMul: 1.22, patiencePct: 10, tipPct: 7,
    customerMix: "Khách du lịch biển, nhóm bạn, gia đình nghỉ mát",
    complianceSensitivity: 48, backdrop: "sea",
    facade: "#c4b294", awning: "#4a7a8a", sky: "#0d1828", accent: "#c97a4a",
    signBg: "#e8e0cc", signFg: "#2e5d6e", tableColor: "#d8d2c2", chairColor: "#b89a6e",
    lightColor: "#e8b88a", kitchenSide: 1, cameraPos: [-9.8, 4.8, 14.6], cameraTarget: [0.4, 0.8, 0],
  },
  {
    id: "nha-hang-gia-dinh", name: "Nhà hàng gia đình", icon: "🍽️",
    desc: "Không gian trong nhà lịch sự, bàn tròn gia đình, bếp kính và khu VIP — khách đặt tiệc.",
    layoutLabel: "Bàn tròn trong nhà + khu VIP riêng", streetView: "Mặt tiền nhà hàng, bãi đỗ xe nhỏ",
    signText: "NHÀ HÀNG CHÚ BA", tableLabel: "Bàn tròn khăn trắng, ghế đệm",
    kitchenLabel: "Bếp kính phía sau bên trái", surroundings: "Sảnh đón khách, cây cảnh, bãi xe",
    lightingLabel: "Đèn trần ấm, sáng đều", cameraLabel: "Từ sảnh nhìn vào phòng ăn",
    reqLevel: 30, relocationK: 5200, cooldownDays: 5, rentKPerDay: 520, depositK: 3800,
    footfallPct: 106, spendMul: 1.28, patiencePct: 12, tipPct: 10,
    customerMix: "Gia đình đặt tiệc, công ty liên hoan, khách VIP",
    complianceSensitivity: 44, backdrop: "market",
    facade: "#b8a888", awning: "#6e4a3a", sky: "#101c30", accent: "#a87a3c",
    signBg: "#efe6d2", signFg: "#6e3a26", tableColor: "#e2d8c2", chairColor: "#7a4a3a",
    lightColor: "#ecd8ae", kitchenSide: -1, cameraPos: [8.2, 5.2, 15.2], cameraTarget: [0.2, 0.9, -0.4],
  },
];

export const sceneStyleById = (id: string | null | undefined): TavernSceneStyle =>
  TAVERN_SCENE_STYLES.find((s) => s.id === id) ?? TAVERN_SCENE_STYLES[0]!;

/* ---------------- Nâng cấp + vật liệu ---------------- */

export type UpgradeTrackId =
  | "facade" | "tables" | "kitchen" | "cold" | "sound"
  | "hygiene" | "staff" | "space" | "safety";

export interface UpgradeTrack {
  id: UpgradeTrackId;
  name: string;
  icon: string;
  desc: string;
  reqLevel: number;
  baseCostK: number;
  maxLevel: number;
  effectPerLevel: string;
  visualPerLevel: string;
}

export const UPGRADE_TRACKS: UpgradeTrack[] = [
  { id: "facade", name: "Mặt tiền & biển hiệu", icon: "🪧", desc: "Biển sáng rõ, mái che và mặt tiền sạch đẹp kéo khách vãng lai.", reqLevel: 1, baseCostK: 700, maxLevel: 5, effectPerLevel: "+3% khách vãng lai, +1 uy tín/cấp", visualPerLevel: "Biển lớn/sáng dần, thêm đèn viền và chậu cây" },
  { id: "tables", name: "Bàn ghế", icon: "🪑", desc: "Bàn ghế chắc, ngồi lâu không mỏi, xếp gọn đúng ranh giới.", reqLevel: 1, baseCostK: 550, maxLevel: 5, effectPerLevel: "+4% kiên nhẫn khách; cấp 3/5 thêm sức chứa bàn", visualPerLevel: "Đổi màu/chất bàn ghế, thêm ô dù và đệm" },
  { id: "kitchen", name: "Bếp & dụng cụ nấu", icon: "🔥", desc: "Bếp mạnh, hút khói và dao thớt chuẩn — ra món nhanh, ít khói sang hàng xóm.", reqLevel: 2, baseCostK: 900, maxLevel: 5, effectPerLevel: "Nấu nhanh +3%/cấp; cấp 3 thêm 1 bếp", visualPerLevel: "Bếp lớn dần, ống hút khói, quầy inox" },
  { id: "cold", name: "Kho lạnh & bảo quản", icon: "🧊", desc: "Tủ lạnh/tủ đông giữ hàng tươi lâu hơn, giảm hao hụt hết hạn.", reqLevel: 3, baseCostK: 850, maxLevel: 5, effectPerLevel: "Hàng lạnh/đông +1 ngày hạn mỗi 2 cấp, kho chứa lớn hơn", visualPerLevel: "Tủ lạnh, thùng đá và kệ kho hiện rõ" },
  { id: "sound", name: "Âm thanh & cách âm", icon: "🔊", desc: "Loa hay nhưng kiểm soát âm lượng, tấm cách âm giảm phiền hàng xóm.", reqLevel: 6, baseCostK: 800, maxLevel: 5, effectPerLevel: "Karaoke hay hơn, tiếng ồn ra ngoài −6%/cấp", visualPerLevel: "Loa, đèn sân khấu nhỏ, tấm tiêu âm" },
  { id: "hygiene", name: "Vệ sinh & nước sạch", icon: "🧼", desc: "Bồn rửa, nước sạch, thùng rác phân loại, khu sơ chế đạt chuẩn.", reqLevel: 2, baseCostK: 650, maxLevel: 5, effectPerLevel: "+chất lượng món, giảm rủi ro kiểm tra vệ sinh", visualPerLevel: "Bồn rửa inox, thùng rác màu, biển rửa tay" },
  { id: "staff", name: "Nhân viên & đào tạo", icon: "🙋", desc: "Thêm người phục vụ, đồng phục và đào tạo đón khách/xử lý phàn nàn.", reqLevel: 8, baseCostK: 1000, maxLevel: 5, effectPerLevel: "Phục vụ +4%/cấp (lương tăng theo)", visualPerLevel: "Thêm nhân viên đứng quầy/bưng món" },
  { id: "space", name: "Không gian & phòng VIP", icon: "👑", desc: "Mở rộng chỗ ngồi, khu riêng tư và góc chụp hình.", reqLevel: 14, baseCostK: 1800, maxLevel: 5, effectPerLevel: "+4% khách, tăng doanh thu VIP/tiệc", visualPerLevel: "Khu VIP, phông chụp hình, cây xanh" },
  { id: "safety", name: "An ninh & PCCC (mô phỏng)", icon: "🧯", desc: "Bình chữa cháy, lối thoát, đèn khẩn cấp, camera và biển an toàn.", reqLevel: 4, baseCostK: 600, maxLevel: 5, effectPerLevel: "Giảm rủi ro phạt/đóng cửa vì an toàn", visualPerLevel: "Bình chữa cháy đỏ, đèn EXIT, camera" },
];

export const upgradeTrackById = (id: string): UpgradeTrack | undefined =>
  UPGRADE_TRACKS.find((t) => t.id === id);

export interface MaterialDef {
  id: string;
  name: string;
  icon: string;
  tracks: UpgradeTrackId[] | "all";
  costMul: number;
  durabilityDays: number;
  /** Bảo trì % giá trị đầu tư mỗi ngày. */
  maintenancePctPerDay: number;
  aesthetics: number; // 0..100
  reputation: number;
  segment: string;
  color: string;
  desc: string;
}

export const MATERIALS: MaterialDef[] = [
  { id: "nhua", name: "Nhựa", icon: "🪑", tracks: ["tables", "facade", "space"], costMul: 0.7, durabilityDays: 45, maintenancePctPerDay: 0.10, aesthetics: 45, reputation: 0, segment: "Bình dân, vỉa hè", color: "#2b4f9e", desc: "Rẻ, nhẹ, dễ thay; nhanh bạc màu, hao mòn cao." },
  { id: "go", name: "Gỗ tự nhiên", icon: "🪵", tracks: ["tables", "facade", "space", "kitchen"], costMul: 1.25, durabilityDays: 160, maintenancePctPerDay: 0.05, aesthetics: 78, reputation: 3, segment: "Gia đình, ấm cúng", color: "#7a5a38", desc: "Ấm và bền, cần lau dầu định kỳ, hợp sân vườn/phố cổ." },
  { id: "inox", name: "Inox", icon: "✨", tracks: ["kitchen", "cold", "hygiene", "tables"], costMul: 1.35, durabilityDays: 240, maintenancePctPerDay: 0.03, aesthetics: 70, reputation: 3, segment: "Chuyên nghiệp, sạch", color: "#9aa2ac", desc: "Dễ vệ sinh, chống gỉ, chuẩn bếp/kho lạnh." },
  { id: "da", name: "Đá / gạch", icon: "🪨", tracks: ["tables", "facade", "space", "hygiene"], costMul: 1.5, durabilityDays: 320, maintenancePctPerDay: 0.02, aesthetics: 82, reputation: 4, segment: "Sang, bền vững", color: "#8a8578", desc: "Nặng và đắt lúc đầu, gần như không hỏng, mát tay." },
  { id: "tre-may", name: "Tre / mây", icon: "🎋", tracks: ["tables", "facade", "space", "sound"], costMul: 0.9, durabilityDays: 90, maintenancePctPerDay: 0.07, aesthetics: 74, reputation: 2, segment: "Dân dã, du lịch", color: "#b89a5e", desc: "Nhẹ, đẹp kiểu quê; sợ ẩm mốc, phải thay sớm hơn gỗ." },
  { id: "kinh", name: "Kính", icon: "🪟", tracks: ["facade", "space", "cold", "kitchen"], costMul: 1.45, durabilityDays: 200, maintenancePctPerDay: 0.04, aesthetics: 86, reputation: 4, segment: "Hiện đại, rooftop", color: "#7a9aa8", desc: "Sáng và sang, lau chùi thường xuyên, vỡ là tốn kém." },
  { id: "neon-led", name: "Neon / LED", icon: "💡", tracks: ["facade", "sound", "space", "safety"], costMul: 1.15, durabilityDays: 120, maintenancePctPerDay: 0.06, aesthetics: 80, reputation: 2, segment: "Trẻ, check-in", color: "#c9743a", desc: "Bắt mắt ban đêm; dùng tiết chế để không chói/lấn vỉa hè." },
  { id: "thep-son", name: "Thép sơn tĩnh điện", icon: "🔩", tracks: "all", costMul: 1.1, durabilityDays: 210, maintenancePctPerDay: 0.035, aesthetics: 66, reputation: 2, segment: "Bền, thực dụng", color: "#4a5560", desc: "Chắc, chịu mưa nắng, màu trầm ít lộ bẩn." },
];

export const materialById = (id: string | null | undefined): MaterialDef =>
  MATERIALS.find((m) => m.id === id) ?? MATERIALS[MATERIALS.length - 1]!;

export const materialsForTrack = (trackId: UpgradeTrackId): MaterialDef[] =>
  MATERIALS.filter((m) => m.tracks === "all" || m.tracks.includes(trackId));

export function upgradeCostK(track: UpgradeTrack, nextLevel: number, material: MaterialDef): number {
  return Math.round(track.baseCostK * Math.pow(1.85, nextLevel - 1) * material.costMul / 10) * 10;
}
export function upgradeReqLevel(track: UpgradeTrack, nextLevel: number): number {
  return track.reqLevel + (nextLevel - 1) * 7;
}
export function upgradeBuildDays(nextLevel: number): number {
  return nextLevel <= 1 ? 0 : nextLevel <= 3 ? 1 : 2;
}

/* ---------------- Trạng thái vận hành lưu trong save ---------------- */

export interface UpgradeState {
  level: number;
  materialId: string;
  installedDay: number;
  readyDay: number;
  investedK: number;
  conditionDay: number;
}

export interface DailyFinance {
  day: number;
  sceneStyleId: string;
  revenueDishK: number;
  revenueDrinkK: number;
  tipsK: number;
  vipKaraokeK: number;
  branchK: number;
  cogsK: number;
  emergencyK: number;
  wasteK: number;
  laborK: number;
  rentAccruedK: number;
  rentPaidK: number;
  utilitiesK: number;
  maintenanceK: number;
  depreciationK: number;
  marketingK: number;
  feesTaxK: number;
  finesK: number;
  capexK: number;
  netK: number;
  cashFlowK: number;
  served: number;
  lost: number;
}

export type ComplianceKind =
  | "landlord" | "sidewalk" | "noise" | "smoke" | "hygiene"
  | "expiry" | "fire" | "signage" | "parking" | "waste";

export interface ComplianceEvent {
  id: string;
  kind: ComplianceKind;
  day: number;
  severity: 1 | 2 | 3;
  title: string;
  speaker: string;
  dialogue: string;
  checklist: Array<{ label: string; ok: boolean; detail: string }>;
  /** Tiền thuê đến hạn (landlord) hoặc mức phạt mô phỏng nếu không khắc phục. */
  amountK: number;
  dueDay: number;
}

export interface OwnerOpsState {
  sceneStyleId: SceneStyleId;
  sceneChangedDay: number;
  upgrades: Partial<Record<UpgradeTrackId, UpgradeState>>;
  discounts: Record<string, { pct: number; day: number }>;
  marketingKPerDay: number;
  ledger: DailyFinance[];
  capexLog: Array<{ day: number; amountK: number; label: string }>;
  rent: {
    nextDueDay: number;
    lastPaidDay: number;
    depositK: number;
    relationship: number; // 0..100 với chủ nhà
    installments: Array<{ dueDay: number; amountK: number }>;
    promiseDay: number | null;
    missedCount: number;
  };
  compliance: {
    violations: Partial<Record<ComplianceKind, number>>;
    history: Array<{ day: number; kind: ComplianceKind; label: string; outcome: string; amountK: number }>;
    layoutMode: "inside" | "mixed" | "sidewalk";
    boundaryOn: boolean;
    noiseLimitDb: number;
    closingHour: number;
    permits: Record<string, boolean>;
    closedUntilDay: number;
    lastEventDay: number;
  };
  pendingEvent: ComplianceEvent | null;
}

export const PERMITS: Array<{ id: string; name: string; costK: number; desc: string }> = [
  { id: "dkkd", name: "Đăng ký kinh doanh (mô phỏng)", costK: 500, desc: "Hồ sơ cơ bản của quán." },
  { id: "attp", name: "Vệ sinh an toàn thực phẩm (mô phỏng)", costK: 700, desc: "Tập huấn + kiểm tra bếp/kho." },
  { id: "pccc", name: "Phòng cháy chữa cháy (mô phỏng)", costK: 650, desc: "Bình chữa cháy, lối thoát, biển báo." },
  { id: "bien-hieu", name: "Biển hiệu đúng quy định (mô phỏng)", costK: 350, desc: "Kích thước/vị trí biển không lấn lối đi." },
  { id: "via-he", name: "Sử dụng một phần vỉa hè (mô phỏng)", costK: 900, desc: "Chỉ trong vạch ranh giới được phép." },
];

export function defaultOwnerOpsState(day = 1): OwnerOpsState {
  return {
    sceneStyleId: "hem-saigon",
    sceneChangedDay: day,
    upgrades: {},
    discounts: {},
    marketingKPerDay: 0,
    ledger: [],
    capexLog: [],
    rent: {
      nextDueDay: day + 7, lastPaidDay: day, depositK: 500,
      relationship: 70, installments: [], promiseDay: null, missedCount: 0,
    },
    compliance: {
      violations: {}, history: [], layoutMode: "mixed", boundaryOn: true,
      noiseLimitDb: 70, closingHour: 23, permits: {}, closedUntilDay: 0, lastEventDay: 0,
    },
    pendingEvent: null,
  };
}

/** Chuẩn hoá ownerOps từ save cũ/thiếu trường mà không mất dữ liệu. */
export function normalizeOwnerOps(raw: unknown, day: number): OwnerOpsState {
  const base = defaultOwnerOpsState(day);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<OwnerOpsState>;
  const out: OwnerOpsState = {
    ...base,
    sceneStyleId: sceneStyleById(r.sceneStyleId).id,
    sceneChangedDay: typeof r.sceneChangedDay === "number" ? r.sceneChangedDay : day,
    upgrades: r.upgrades && typeof r.upgrades === "object" ? r.upgrades : {},
    discounts: r.discounts && typeof r.discounts === "object" ? r.discounts : {},
    marketingKPerDay: typeof r.marketingKPerDay === "number"
      ? Math.max(0, Math.min(5000, r.marketingKPerDay)) : 0,
    ledger: Array.isArray(r.ledger) ? r.ledger.slice(-90) : [],
    capexLog: Array.isArray(r.capexLog) ? r.capexLog.slice(-60) : [],
    rent: { ...base.rent, ...(r.rent && typeof r.rent === "object" ? r.rent : {}) },
    compliance: {
      ...base.compliance,
      ...(r.compliance && typeof r.compliance === "object" ? r.compliance : {}),
      violations: r.compliance?.violations && typeof r.compliance.violations === "object"
        ? r.compliance.violations : {},
      history: Array.isArray(r.compliance?.history) ? r.compliance.history.slice(-40) : [],
      permits: r.compliance?.permits && typeof r.compliance.permits === "object"
        ? r.compliance.permits : {},
    },
    pendingEvent: r.pendingEvent && typeof r.pendingEvent === "object" ? r.pendingEvent : null,
  };
  if (!Array.isArray(out.rent.installments)) out.rent.installments = [];
  return out;
}

export function activeUpgradeLevel(ops: OwnerOpsState, trackId: UpgradeTrackId, day: number): number {
  const u = ops.upgrades[trackId];
  if (!u || day < u.readyDay) return 0;
  return Math.max(0, Math.min(5, u.level));
}

export function upgradeConditionPct(u: UpgradeState, day: number): number {
  const mat = materialById(u.materialId);
  const age = Math.max(0, day - (u.conditionDay || u.installedDay));
  return Math.max(5, Math.round(100 - (age / mat.durabilityDays) * 100));
}

export function repairCostK(u: UpgradeState, day: number): number {
  const wear = 100 - upgradeConditionPct(u, day);
  return Math.max(50, Math.round(u.investedK * 0.18 * (wear / 100) / 10) * 10);
}

/** Bảo trì + khấu hao mỗi ngày từ các nâng cấp đã đầu tư (theo vật liệu). */
export function upgradeDailyCosts(ops: OwnerOpsState, day: number): {
  maintenanceK: number; depreciationK: number; investedK: number;
} {
  let maintenanceK = 0, depreciationK = 0, investedK = 0;
  for (const track of UPGRADE_TRACKS) {
    const u = ops.upgrades[track.id];
    if (!u || u.level <= 0) continue;
    const mat = materialById(u.materialId);
    investedK += u.investedK;
    maintenanceK += u.investedK * mat.maintenancePctPerDay / 100;
    depreciationK += u.investedK / mat.durabilityDays;
    void day;
  }
  return {
    maintenanceK: Math.round(maintenanceK),
    depreciationK: Math.round(depreciationK),
    investedK,
  };
}

/* ---------------- Tuân thủ: điểm, rủi ro, tiếng ồn ---------------- */

export interface ComplianceInputs {
  day: number;
  scene: TavernSceneStyle;
  tables: number;
  expiredCount: number;
  expiringTodayCount: number;
  karaokeVolumeLimit: number; // % trong ownerKaraoke
  karaokeCurfewHour: number;
  speakerLevel: number;
}

export function noiseDbEstimate(ops: OwnerOpsState, input: ComplianceInputs): number {
  const soundLv = activeUpgradeLevel(ops, "sound", input.day);
  const base = 52 + input.speakerLevel * 5 + (input.karaokeVolumeLimit - 50) * 0.22
    + Math.max(0, input.tables - 4) * 1.2;
  const insulation = soundLv * 2.4;
  const sceneEcho = input.scene.id === "hem-saigon" ? 4 : input.scene.id === "rooftop" ? -3 : 0;
  return Math.round(Math.max(40, Math.min(95, base - insulation + sceneEcho)));
}

export interface ComplianceRisk {
  kind: Exclude<ComplianceKind, "landlord">;
  label: string;
  riskPct: number; // xác suất bị nhắc trong kỳ tới (mô phỏng)
  fineK: number;
  reason: string;
}

export function complianceRisks(ops: OwnerOpsState, input: ComplianceInputs): ComplianceRisk[] {
  const c = ops.compliance;
  const sens = input.scene.complianceSensitivity / 100;
  const hygieneLv = activeUpgradeLevel(ops, "hygiene", input.day);
  const safetyLv = activeUpgradeLevel(ops, "safety", input.day);
  const kitchenLv = activeUpgradeLevel(ops, "kitchen", input.day);
  const facadeLv = activeUpgradeLevel(ops, "facade", input.day);
  const noise = noiseDbEstimate(ops, input);
  const layoutRisk = c.layoutMode === "sidewalk" ? 62 : c.layoutMode === "mixed" ? 30 : 8;
  const boundaryAdj = c.boundaryOn ? -10 : 8;
  const permitAdj = (id: string) => (c.permits[id] ? -18 : 6);
  const clamp = (v: number) => Math.max(2, Math.min(92, Math.round(v)));
  const fineBase = 250 + input.tables * 40;
  const risks: ComplianceRisk[] = [
    { kind: "sidewalk", label: "Lấn vỉa hè / lối đi", riskPct: clamp((layoutRisk + boundaryAdj + permitAdj("via-he")) * (0.6 + sens)), fineK: fineBase, reason: c.layoutMode === "inside" ? "Bàn đã thu vào trong ranh giới" : "Bàn/biển còn ra phía vỉa hè" },
    { kind: "noise", label: "Tiếng ồn / karaoke khuya", riskPct: clamp((noise - c.noiseLimitDb) * 4 + (input.karaokeCurfewHour >= 24 ? 22 : input.karaokeCurfewHour >= 23 ? 8 : -6) + sens * 14), fineK: Math.round(fineBase * 0.8), reason: `Ước tính ${noise} dB, giới hạn tự đặt ${c.noiseLimitDb} dB, ngừng karaoke ${input.karaokeCurfewHour}h` },
    { kind: "smoke", label: "Khói / mùi bếp", riskPct: clamp(34 - kitchenLv * 7 + sens * 18), fineK: Math.round(fineBase * 0.6), reason: kitchenLv >= 3 ? "Đã có hút khói tốt" : "Bếp than khói bay sang nhà bên" },
    { kind: "hygiene", label: "Vệ sinh bếp / kho", riskPct: clamp(36 - hygieneLv * 8 + permitAdj("attp")), fineK: fineBase, reason: hygieneLv >= 3 ? "Khu sơ chế/rửa tay đạt chuẩn" : "Cần nâng cấp vệ sinh + hồ sơ ATTP" },
    { kind: "expiry", label: "Thực phẩm quá hạn", riskPct: clamp(input.expiredCount * 22 + input.expiringTodayCount * 6 - hygieneLv * 4), fineK: Math.round(fineBase * 1.2), reason: input.expiredCount ? `${input.expiredCount} lô/món đã quá hạn còn trong kho/menu` : "Không có hàng quá hạn" },
    { kind: "fire", label: "An toàn PCCC", riskPct: clamp(30 - safetyLv * 7 + permitAdj("pccc")), fineK: Math.round(fineBase * 1.1), reason: safetyLv >= 3 ? "Bình chữa cháy/lối thoát đầy đủ" : "Thiếu thiết bị PCCC mô phỏng" },
    { kind: "signage", label: "Biển hiệu", riskPct: clamp(24 - facadeLv * 4 + permitAdj("bien-hieu") + sens * 10), fineK: Math.round(fineBase * 0.5), reason: c.permits["bien-hieu"] ? "Biển đúng vị trí" : "Biển chưa có hồ sơ/vị trí chưa chuẩn" },
    { kind: "parking", label: "Đỗ xe / giao thông", riskPct: clamp(18 + sens * 26 - (c.layoutMode === "inside" ? 8 : 0)), fineK: Math.round(fineBase * 0.6), reason: "Xe khách còn đỗ tràn xuống lòng đường" },
    { kind: "waste", label: "Rác / nước thải", riskPct: clamp(28 - hygieneLv * 6 + sens * 8), fineK: Math.round(fineBase * 0.7), reason: hygieneLv >= 2 ? "Đã phân loại rác" : "Rác/nước rửa còn để trước quán" },
  ];
  return risks.sort((a, b) => b.riskPct - a.riskPct);
}

export function complianceScore(ops: OwnerOpsState, input: ComplianceInputs): number {
  const risks = complianceRisks(ops, input);
  const avg = risks.reduce((s, r) => s + r.riskPct, 0) / risks.length;
  const permitsDone = PERMITS.filter((p) => ops.compliance.permits[p.id]).length;
  const repeatPenalty = Object.values(ops.compliance.violations)
    .reduce((s, n) => s + Math.min(12, (n ?? 0) * 3), 0);
  return Math.max(5, Math.min(100, Math.round(100 - avg * 0.75 + permitsDone * 2 - repeatPenalty)));
}

/** Chi phí phạt kỳ vọng mỗi ngày để đưa vào hoà vốn (mô phỏng, minh bạch). */
export function expectedFineKPerDay(ops: OwnerOpsState, input: ComplianceInputs): number {
  const risks = complianceRisks(ops, input);
  // Mỗi rủi ro xét theo kỳ ~7 ngày; quy về ngày.
  return Math.round(risks.reduce((s, r) => s + (r.riskPct / 100) * r.fineK, 0) / 7);
}

export function rentBillK(ops: OwnerOpsState, day: number): {
  rentK: number; utilitiesK: number; lateFeeK: number; totalK: number; overdueDays: number;
} {
  const scene = sceneStyleById(ops.sceneStyleId);
  const rentK = scene.rentKPerDay * 7;
  const utilitiesK = Math.round(scene.rentKPerDay * 0.55);
  const overdueDays = Math.max(0, day - ops.rent.nextDueDay);
  const lateFeeK = overdueDays > 0 ? Math.round(rentK * 0.02 * overdueDays) : 0;
  return { rentK, utilitiesK, lateFeeK, totalK: rentK + utilitiesK + lateFeeK, overdueDays };
}

/* ---------------- Mô hình lãi–lỗ / hoà vốn ---------------- */

export interface FinanceInputs {
  avgPriceK: number;
  avgIngredientCostK: number;
  customersPerDay: number;
  dishesPerCustomer: number;
  fixed: {
    rentK: number; laborK: number; utilitiesK: number; maintenanceK: number;
    depreciationK: number; marketingK: number; expectedFinesK: number;
  };
  /** Phí + thuế mô phỏng theo % doanh thu. */
  feesTaxPct: number;
  /** Vật tư tiêu hao (đá, giấy, gas...) theo % giá bán. */
  consumablesPct: number;
}

export interface FinanceModel {
  fixedTotalK: number;
  variablePerDishK: number;
  contributionPerDishK: number;
  contributionMarginPct: number;
  breakevenDishes: number;
  breakevenCustomers: number;
  breakevenRevenueK: number;
  forecastDishes: number;
  forecastRevenueK: number;
  forecastNetK: number;
  forecastMarginPct: number;
  viable: boolean;
}

export function computeFinanceModel(input: FinanceInputs): FinanceModel {
  const fixedTotalK = Object.values(input.fixed).reduce((s, v) => s + v, 0);
  const variablePerDishK = input.avgIngredientCostK
    + input.avgPriceK * (input.feesTaxPct + input.consumablesPct) / 100;
  const contributionPerDishK = input.avgPriceK - variablePerDishK;
  const viable = contributionPerDishK > 0;
  const breakevenDishes = viable ? Math.ceil(fixedTotalK / contributionPerDishK) : Number.POSITIVE_INFINITY;
  const dishesPerCustomer = Math.max(0.2, input.dishesPerCustomer);
  const breakevenCustomers = viable ? Math.ceil(breakevenDishes / dishesPerCustomer) : Number.POSITIVE_INFINITY;
  const forecastDishes = Math.round(input.customersPerDay * dishesPerCustomer);
  const forecastRevenueK = Math.round(forecastDishes * input.avgPriceK);
  const forecastNetK = Math.round(forecastDishes * contributionPerDishK - fixedTotalK);
  return {
    fixedTotalK: Math.round(fixedTotalK),
    variablePerDishK: Math.round(variablePerDishK * 10) / 10,
    contributionPerDishK: Math.round(contributionPerDishK * 10) / 10,
    contributionMarginPct: input.avgPriceK > 0
      ? Math.round((contributionPerDishK / input.avgPriceK) * 1000) / 10 : 0,
    breakevenDishes,
    breakevenCustomers,
    breakevenRevenueK: viable ? Math.round(breakevenDishes * input.avgPriceK) : Number.POSITIVE_INFINITY,
    forecastDishes,
    forecastRevenueK,
    forecastNetK,
    forecastMarginPct: forecastRevenueK > 0
      ? Math.round((forecastNetK / forecastRevenueK) * 1000) / 10 : 0,
    viable,
  };
}

export function summarizeLedger(ledger: DailyFinance[], days: number): {
  count: number; revenueK: number; netK: number; cashFlowK: number;
  avgNetK: number; marginPct: number; lossStreak: number;
} {
  const rows = ledger.slice(-days);
  const revenueK = rows.reduce((s, r) => s
    + r.revenueDishK + r.revenueDrinkK + r.tipsK + r.vipKaraokeK + r.branchK, 0);
  const netK = rows.reduce((s, r) => s + r.netK, 0);
  let lossStreak = 0;
  for (let i = ledger.length - 1; i >= 0; i--) {
    if ((ledger[i]?.netK ?? 0) < 0) lossStreak++;
    else break;
  }
  return {
    count: rows.length,
    revenueK,
    netK,
    cashFlowK: rows.reduce((s, r) => s + r.cashFlowK, 0),
    avgNetK: rows.length ? Math.round(netK / rows.length) : 0,
    marginPct: revenueK > 0 ? Math.round((netK / revenueK) * 1000) / 10 : 0,
    lossStreak,
  };
}

/** Hash xác định để sự kiện tuân thủ không spam mà vẫn đổi theo ngày/cảnh. */
export function opsHash(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
