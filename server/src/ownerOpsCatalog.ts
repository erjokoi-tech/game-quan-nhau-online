/**
 * Catalog vận hành chủ quán dùng chung client + server (thuần dữ liệu/hàm):
 * cảnh quán (view 3D + thuê mặt bằng), nâng cấp, vật liệu, hạn dùng,
 * tuân thủ (chủ nhà / trật tự / vệ sinh) và mô hình lãi–lỗ / hoà vốn.
 * Tiền tính bằng nghìn đồng trong game (k). Server tính lại giá khi mua
 * nâng cấp/đổi cảnh/sửa chữa/giấy phép nên không tin giá client gửi lên.
 */

export type SceneStyleId =
  | "hem-saigon" | "goc-nga-tu" | "ven-song" | "pho-co-hoi-an"
  | "san-vuon" | "rooftop" | "oc-ven-bien" | "nha-hang-gia-dinh"
  | "cho-dem" | "ben-xe" | "ga-tau" | "cang-ca" | "dao-nho"
  | "da-lat-suong" | "thung-lung-hoa" | "ruong-bac-thang" | "vuon-dua"
  | "nha-san-tay-bac" | "pho-di-bo" | "khu-cong-nghiep" | "truong-dai-hoc"
  | "san-van-dong" | "nha-kho-container" | "xuong-bia-thu-cong" | "ham-ruou"
  | "pho-bar-neon" | "chung-cu-cu" | "ho-sen" | "thac-nuoc" | "hang-da"
  | "rung-thong" | "lang-gom" | "cau-cang-song";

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
  /** Điểm nhấn tương tác/landmark riêng — nhận ra concept không cần đọc tên. */
  landmark: string;
  /** Âm thanh môi trường riêng của concept. */
  ambienceLabel: string;
  /** Rủi ro vận hành đặc thù của concept. */
  riskLabel: string;
  /** Vùng miền để lọc trong picker. */
  regionTag: string;
  /** Phong cách để lọc: phố xá | sông nước | thiên nhiên | sang trọng | công nghiệp | di sản. */
  styleTag: string;
}

export const TAVERN_SCENE_STYLES: TavernSceneStyle[] = [
  {
    id: "hem-saigon", name: "Hẻm Cóc Sài Gòn", icon: "🏮",
    desc: "Hẻm hẹp hai dãy nhà cao: bàn nhựa so le sát tường, dây điện và đồ phơi trên đầu, xe máy len qua giữa quán, xe bếp than đậu ngay miệng hẻm.",
    layoutLabel: "2 dãy bàn dọc hẻm hẹp", streetView: "Hẻm nhỏ, xe máy qua chậm",
    signText: "QUÁN CHÚ BA · HẺM NHẬU", tableLabel: "Bàn nhựa xanh, ghế đỏ thấp",
    kitchenLabel: "Bếp than cuối hẻm bên phải", surroundings: "Nhà phố, dây điện, sạp tạp hoá đầu hẻm",
    lightingLabel: "Dây đèn vàng ấm, sáng vừa", cameraLabel: "Từ đầu hẻm nhìn dọc vào quán",
    reqLevel: 1, relocationK: 0, cooldownDays: 0, rentKPerDay: 110, depositK: 500,
    footfallPct: 100, spendMul: 1, patiencePct: 8, tipPct: 0,
    customerMix: "Khách quen, dân văn phòng tan ca, nhóm bạn học",
    complianceSensitivity: 55, backdrop: "alley",
    facade: "#a08b62", awning: "#7d9484", sky: "#0d1526", accent: "#c98a3c",
    signBg: "#efe3c8", signFg: "#a83a32", tableColor: "#2b4f9e", chairColor: "#a83a32",
    lightColor: "#e0a05e", kitchenSide: 1, cameraPos: [0.6, 2.3, 12.8], cameraTarget: [-0.2, 1.0, -2.6],
    landmark: "Xe máy len qua giữa hai dãy bàn + xe bếp than ở miệng hẻm", ambienceLabel: "Tiếng xe máy xa, quạt trần, ly đá va nhau", riskLabel: "Hẻm hẹp: khói bếp và tiếng ồn dội vào nhà dân hai bên",
    regionTag: "Miền Nam", styleTag: "phố xá",
  },
  {
    id: "goc-nga-tu", name: "Ngã Tư Không Ngủ", icon: "🚦",
    desc: "Quán ôm trọn góc ngã tư hai mặt đường: bàn chữ L, vạch qua đường bốn phía, tháp biển LED và dòng xe không ngủ chạy quanh quán.",
    layoutLabel: "Bàn chữ L ôm góc phố", streetView: "Ngã tư, vạch qua đường, đèn tín hiệu",
    signText: "QUÁN CHÚ BA · GÓC NGÃ TƯ", tableLabel: "Bàn nhựa xanh xếp chữ L",
    kitchenLabel: "Bếp góc trong, khói bay ra mặt đường", surroundings: "Nhà phố hai mặt tiền, biển hiệu, xe cộ",
    lightingLabel: "Đèn đường + dây đèn, sáng rõ", cameraLabel: "Từ giữa ngã tư nhìn chéo vào góc quán",
    reqLevel: 5, relocationK: 900, cooldownDays: 0, rentKPerDay: 210, depositK: 1200,
    footfallPct: 128, spendMul: 1.04, patiencePct: -4, tipPct: 2,
    customerMix: "Khách vãng lai, shipper, nhóm đồng nghiệp",
    complianceSensitivity: 82, backdrop: "intersection",
    facade: "#b89a6e", awning: "#8a5a3a", sky: "#101830", accent: "#c9743a",
    signBg: "#f2e2c4", signFg: "#8a3a26", tableColor: "#2b4f9e", chairColor: "#b04a3a",
    lightColor: "#e8b06a", kitchenSide: 1, cameraPos: [13.5, 6.8, 16.5], cameraTarget: [0.2, 0.9, 0.4],
    landmark: "Tháp biển LED ở góc phố + đèn giao thông bốn phía", ambienceLabel: "Còi xe, đèn tín hiệu, hàng rong rao đêm", riskLabel: "Lấn vỉa hè hai mặt đường dễ bị nhắc nhất",
    regionTag: "Miền Nam", styleTag: "phố xá",
  },
  {
    id: "ven-song", name: "Bè Nổi Miền Tây", icon: "🛶",
    desc: "Quán nổi trên sông: các phao bàn nối nhau bằng cầu ván, bếp nhà sàn trên cọc, ghe khách cập bến, lưới cá và bể cá sống ngay cạnh bàn.",
    layoutLabel: "Một dãy bàn dài dọc bờ sông", streetView: "Bờ kè, cầu nhỏ, ghe hàng",
    signText: "QUÁN CHÚ BA · VEN SÔNG", tableLabel: "Bàn gỗ thấp, ghế đẩu tre",
    kitchenLabel: "Bếp củi bên trái gần bến nước", surroundings: "Sông, vườn cây, chợ nổi xa xa",
    lightingLabel: "Đèn lồng giấy phản chiếu mặt nước", cameraLabel: "Từ mặt sông nhìn vào bờ quán",
    reqLevel: 12, relocationK: 1600, cooldownDays: 0, rentKPerDay: 150, depositK: 900,
    footfallPct: 108, spendMul: 1.06, patiencePct: 14, tipPct: 4,
    customerMix: "Gia đình, khách du lịch sông nước, bạn bè họp mặt",
    complianceSensitivity: 38, backdrop: "river",
    facade: "#b8a678", awning: "#5a8a4a", sky: "#2c2a3e", accent: "#c9a83c",
    signBg: "#e8dcc0", signFg: "#4a5d2e", tableColor: "#7a5a38", chairColor: "#9a7a4a",
    lightColor: "#e8c88a", kitchenSide: -1, cameraPos: [-11.5, 3.4, 12.5], cameraTarget: [0.4, 0.8, -0.6],
    landmark: "Ghe khách cập bè + cầu ván nối các phao bàn", ambienceLabel: "Sóng vỗ phao, ghe máy xa, ếch nhái ven sông", riskLabel: "Mưa gió làm khách ngại qua cầu ván; hàng tươi phụ thuộc ghe chợ",
    regionTag: "Miền Tây", styleTag: "sông nước",
  },
  {
    id: "pho-co-hoi-an", name: "Phố cổ Hội An", icon: "🏯",
    desc: "Nhà cổ tường vàng mái ngói: sân trong chữ U quanh giếng trời và cây cổ thụ, mái đèn lồng phủ kín, không một chiếc xe nào lọt vào trong.",
    layoutLabel: "Sân trong chữ U quanh giếng trời", streetView: "Phố đi bộ, nhà cổ mái ngói",
    signText: "QUÁN CHÚ BA · PHỐ CỔ", tableLabel: "Bàn gỗ tối, ghế mây",
    kitchenLabel: "Bếp trong nhà cổ bên trái", surroundings: "Đèn lồng, tường vàng, mái ngói âm dương",
    lightingLabel: "Đèn lồng ấm, ánh sáng dịu", cameraLabel: "Từ phố đi bộ nhìn qua cổng đèn lồng",
    reqLevel: 20, relocationK: 2600, cooldownDays: 0, rentKPerDay: 300, depositK: 2000,
    footfallPct: 118, spendMul: 1.18, patiencePct: 6, tipPct: 8,
    customerMix: "Khách du lịch, cặp đôi, nhóm chụp hình check-in",
    complianceSensitivity: 66, backdrop: "oldtown",
    facade: "#c9a44e", awning: "#8a4a3a", sky: "#0e1a2c", accent: "#b45a3a",
    signBg: "#3a2c1e", signFg: "#e8c88a", tableColor: "#5d4630", chairColor: "#a8875a",
    lightColor: "#e8a86a", kitchenSide: -1, cameraPos: [0.4, 2.7, 15.2], cameraTarget: [0, 1.1, -2.2],
    landmark: "Sân trong có giếng trời, cây cổ thụ và mái đèn lồng", ambienceLabel: "Chuông gió, khách du lịch trò chuyện, nhạc acoustic xa", riskLabel: "Khu bảo tồn phố cổ: biển hiệu/âm lượng bị kiểm soát chặt",
    regionTag: "Miền Trung", styleTag: "di sản",
  },
  {
    id: "san-vuon", name: "Sân Vườn Nhiệt Đới", icon: "🌿",
    desc: "Khu vườn nhiệt đới thật sự: cây cổ thụ, chòi lá, lối đá uốn quanh hồ koi, sương nhẹ và đom đóm — bàn nằm trong từng khoảng trống giữa tán lá.",
    layoutLabel: "Bàn rải rác dưới tán cây, lối đi uốn", streetView: "Cổng vườn, đường làng yên tĩnh",
    signText: "QUÁN CHÚ BA · SÂN VƯỜN", tableLabel: "Bàn đá/gỗ vườn, ghế tựa",
    kitchenLabel: "Chòi bếp riêng cuối vườn bên phải", surroundings: "Cây xanh, hồ cá nhỏ, hàng rào tre",
    lightingLabel: "Đèn treo cây, sáng loang lổ dịu", cameraLabel: "Góc cao nhìn toàn cảnh vườn",
    reqLevel: 16, relocationK: 2200, cooldownDays: 0, rentKPerDay: 190, depositK: 1400,
    footfallPct: 104, spendMul: 1.1, patiencePct: 16, tipPct: 5,
    customerMix: "Gia đình ba thế hệ, tiệc sinh nhật, khách quen cuối tuần",
    complianceSensitivity: 30, backdrop: "garden",
    facade: "#9a8a66", awning: "#5d7a4a", sky: "#0d1c26", accent: "#7a9a5a",
    signBg: "#e4d8b8", signFg: "#44552e", tableColor: "#6e6250", chairColor: "#7a6a4a",
    lightColor: "#d8c88a", kitchenSide: 1, cameraPos: [10.5, 8.6, 13.5], cameraTarget: [-0.4, 0.5, -0.4],
    landmark: "Hồ cá koi, sương nhẹ và đom đóm dưới tán cây lớn", ambienceLabel: "Dế đêm, nước hồ róc rách, lá cây xào xạc", riskLabel: "Mưa là mất khách sân vườn; côn trùng và lá rụng tăng vệ sinh",
    regionTag: "Miền Nam", styleTag: "thiên nhiên",
  },
  {
    id: "rooftop", name: "Rooftop skyline", icon: "🌆",
    desc: "Sân thượng tầng cao: lan can kính và hồ vô cực nhìn xuống cả thành phố, quầy bar đảo ở giữa, pod VIP riêng và thang máy đưa khách lên.",
    layoutLabel: "Bàn cao dọc lan can + khu sofa", streetView: "Skyline thành phố, đường phố dưới thấp",
    signText: "CHÚ BA ROOFTOP", tableLabel: "Bàn cao mặt đá, ghế bar",
    kitchenLabel: "Quầy bếp mở phía trong bên trái", surroundings: "Tòa nhà cao tầng, đèn phố, gió tầng cao",
    lightingLabel: "Đèn dây + ánh phố, tông lạnh hơn", cameraLabel: "Từ lan can nhìn dọc sân thượng và skyline",
    reqLevel: 35, relocationK: 6000, cooldownDays: 0, rentKPerDay: 620, depositK: 4500,
    footfallPct: 112, spendMul: 1.32, patiencePct: -2, tipPct: 12,
    customerMix: "Dân văn phòng, khách trẻ check-in, tiệc công ty nhỏ",
    complianceSensitivity: 58, backdrop: "rooftop",
    facade: "#6e6a72", awning: "#3d434d", sky: "#0c1428", accent: "#c9a44e",
    signBg: "#23262e", signFg: "#e8c88a", tableColor: "#4a4a52", chairColor: "#33363e",
    lightColor: "#d8c8a8", kitchenSide: -1, cameraPos: [12.5, 4.6, 10.5], cameraTarget: [-2.2, 1.0, -1.2],
    landmark: "Lan can kính nhìn xuống phố, hồ vô cực và pod VIP", ambienceLabel: "Gió tầng cao, nhạc lounge, phố đêm vọng lên xa", riskLabel: "Gió/mưa tầng cao, chi phí thuê và thang máy vận chuyển hàng",
    regionTag: "Miền Nam", styleTag: "sang trọng",
  },
  {
    id: "oc-ven-bien", name: "Ốc Biển Hoàng Hôn", icon: "🐚",
    desc: "Sàn cát sát mép sóng: thuyền thúng và thuyền cá neo cạnh quán, bể hải sản sống, bếp nướng khói thơm và hoàng hôn buông dần thành đêm.",
    layoutLabel: "Hai hàng bàn hướng mặt biển", streetView: "Bãi cát, sóng, thuyền thúng",
    signText: "QUÁN ỐC CHÚ BA · VEN BIỂN", tableLabel: "Bàn nhựa trắng, ghế thấp màu cát",
    kitchenLabel: "Bếp nướng hải sản bên phải, khói thơm", surroundings: "Biển, dừa, thuyền cá, chợ hải sản",
    lightingLabel: "Đèn bão + hoàng hôn/ánh trăng", cameraLabel: "Từ bãi cát nhìn vào quán và biển sau lưng",
    reqLevel: 26, relocationK: 3800, cooldownDays: 0, rentKPerDay: 340, depositK: 2400,
    footfallPct: 122, spendMul: 1.22, patiencePct: 10, tipPct: 7,
    customerMix: "Khách du lịch biển, nhóm bạn, gia đình nghỉ mát",
    complianceSensitivity: 48, backdrop: "sea",
    facade: "#c4b294", awning: "#4a7a8a", sky: "#3a2c3e", accent: "#c97a4a",
    signBg: "#e8e0cc", signFg: "#2e5d6e", tableColor: "#d8d2c2", chairColor: "#b89a6e",
    lightColor: "#e8b88a", kitchenSide: 1, cameraPos: [-11.5, 3.6, 13.0], cameraTarget: [1.2, 0.9, -1.4],
    landmark: "Thuyền thúng, bể hải sản và mặt trời lặn dần xuống biển", ambienceLabel: "Sóng biển, hải âu xa, than nướng hải sản", riskLabel: "Thủy triều/gió biển làm hao mòn vật liệu nhanh hơn",
    regionTag: "Miền Trung", styleTag: "sông nước",
  },
  {
    id: "nha-hang-gia-dinh", name: "Biệt Thự Gia Đình", icon: "🍽️",
    desc: "Biệt thự Pháp cũ: sảnh đèn chùm, cầu thang lớn, bàn tròn khăn trắng, phòng riêng, sân trước có đài phun nước và chỗ đậu xe đưa đón.",
    layoutLabel: "Bàn tròn trong nhà + khu VIP riêng", streetView: "Mặt tiền nhà hàng, bãi đỗ xe nhỏ",
    signText: "NHÀ HÀNG CHÚ BA", tableLabel: "Bàn tròn khăn trắng, ghế đệm",
    kitchenLabel: "Bếp kính phía sau bên trái", surroundings: "Sảnh đón khách, cây cảnh, bãi xe",
    lightingLabel: "Đèn trần ấm, sáng đều", cameraLabel: "Từ sảnh nhìn vào phòng ăn",
    reqLevel: 30, relocationK: 5200, cooldownDays: 0, rentKPerDay: 520, depositK: 3800,
    footfallPct: 106, spendMul: 1.28, patiencePct: 12, tipPct: 10,
    customerMix: "Gia đình đặt tiệc, công ty liên hoan, khách VIP",
    complianceSensitivity: 44, backdrop: "villa",
    facade: "#b8a888", awning: "#6e4a3a", sky: "#101c30", accent: "#a87a3c",
    signBg: "#efe6d2", signFg: "#6e3a26", tableColor: "#e2d8c2", chairColor: "#7a4a3a",
    lightColor: "#ecd8ae", kitchenSide: -1, cameraPos: [9.5, 5.4, 14.5], cameraTarget: [-0.6, 1.2, -1.8],
    landmark: "Cầu thang lớn, đèn chùm và đài phun nước sân trước", ambienceLabel: "Nhạc nhẹ trong sảnh, tiếng ly tách, xe đưa đón khách", riskLabel: "Chi phí nhân sự/bảo trì biệt thự cao, khách kỳ vọng phục vụ chuẩn",
    regionTag: "Miền Nam", styleTag: "sang trọng",
  },
  {
    id: "cho-dem", name: "Chợ Đêm Ẩm Thực", icon: "🌙",
    desc: "Quán nằm giữa hai dãy sạp chợ đêm: cổng chào đèn màu, quầy hàng san sát, khách dạo chợ ghé ăn rồi đi tiếp.",
    layoutLabel: "Bàn dài hai dãy dọc lối chợ", streetView: "Lối đi chợ đêm, sạp hàng hai bên",
    signText: "QUÁN CHÚ BA · CHỢ ĐÊM", tableLabel: "Bàn inox dài, ghế nhựa",
    kitchenLabel: "Quầy nướng đầu lối chợ bên phải", surroundings: "Sạp đồ ăn, đồ lưu niệm, cổng chợ",
    lightingLabel: "Đèn sạp + dây đèn rực nhưng trầm", cameraLabel: "Từ cổng chợ nhìn dọc lối sạp",
    reqLevel: 2, relocationK: 500, cooldownDays: 0, rentKPerDay: 170, depositK: 800,
    footfallPct: 138, spendMul: 0.98, patiencePct: -8, tipPct: 0,
    customerMix: "Khách theo đặc thù cảnh chợ đêm ẩm thực",
    complianceSensitivity: 72, backdrop: "market",
    facade: "#8a6a4a", awning: "#7a3a3a", sky: "#141430", accent: "#c9743a",
    signBg: "#7a2630", signFg: "#f2e2c4", tableColor: "#8a9099", chairColor: "#b04a3a",
    lightColor: "#e8b06a", kitchenSide: 1, cameraPos: [0, 3.2, 14.5], cameraTarget: [0, 1, -2],
    landmark: "Cổng chào chợ đêm + hai dãy sạp đèn sáng", ambienceLabel: "Tiếng rao hàng, nhạc chợ, khách dạo đêm", riskLabel: "Chen chúc giờ cao điểm, khói nướng lan sang sạp bên",
    regionTag: "Miền Nam", styleTag: "phố xá",
  },
  {
    id: "ben-xe", name: "Bến Xe Liên Tỉnh", icon: "🚌",
    desc: "Quán dưới mái che bến xe: xe khách đậu sát bàn, bảng giờ xe nhấp nháy, khách chờ chuyến ăn vội rồi lên xe.",
    layoutLabel: "Bàn dãy dài dưới mái bến", streetView: "Sân bến xe, xe khách ra vào",
    signText: "QUÁN CHÚ BA · BẾN XE", tableLabel: "Bàn inox, ghế nhựa thấp",
    kitchenLabel: "Quầy bếp sát phòng vé bên trái", surroundings: "Xe khách, phòng vé, quầy nước",
    lightingLabel: "Đèn huỳnh quang bến + đèn xe", cameraLabel: "Từ sân bến nhìn vào mái che",
    reqLevel: 4, relocationK: 650, cooldownDays: 0, rentKPerDay: 180, depositK: 850,
    footfallPct: 132, spendMul: 0.96, patiencePct: -12, tipPct: 0,
    customerMix: "Khách theo đặc thù cảnh bến xe liên tỉnh",
    complianceSensitivity: 64, backdrop: "bus",
    facade: "#7a7d84", awning: "#3d5d6e", sky: "#101828", accent: "#c98a3c",
    signBg: "#1d4a5e", signFg: "#f2e8d2", tableColor: "#9aa2ac", chairColor: "#2b4f9e",
    lightColor: "#d8c8a8", kitchenSide: -1, cameraPos: [11, 4.5, 13], cameraTarget: [0, 1, -1],
    landmark: "Xe khách đậu sát quán + bảng giờ khởi hành", ambienceLabel: "Tiếng loa bến xe, động cơ nổ máy, còi xe", riskLabel: "Khách vội, bỏ bàn khi xe gọi; khói xe và ồn",
    regionTag: "Miền Nam", styleTag: "phố xá",
  },
  {
    id: "ga-tau", name: "Ga Tàu Đêm", icon: "🚂",
    desc: "Sân ga cổ: đường ray chạy ngang trước quán, tàu đêm lướt qua làm rung ly bia, đồng hồ ga và mái vòm sắt.",
    layoutLabel: "Bàn dọc sân ga hướng đường ray", streetView: "Sân ga, đường ray, tàu qua",
    signText: "QUÁN CHÚ BA · GA ĐÊM", tableLabel: "Bàn gỗ sân ga, ghế băng dài",
    kitchenLabel: "Bếp trong nhà ga bên phải", surroundings: "Nhà ga, cột tín hiệu, xe đẩy hàng",
    lightingLabel: "Đèn ga vàng + đèn tàu quét qua", cameraLabel: "Từ đường ray nhìn vào sân ga",
    reqLevel: 8, relocationK: 1200, cooldownDays: 0, rentKPerDay: 200, depositK: 1000,
    footfallPct: 118, spendMul: 1.0, patiencePct: -6, tipPct: 2,
    customerMix: "Khách theo đặc thù cảnh ga tàu đêm",
    complianceSensitivity: 58, backdrop: "station",
    facade: "#8a7a62", awning: "#5d4a3a", sky: "#0e1626", accent: "#b45a3a",
    signBg: "#33363e", signFg: "#e8d8ae", tableColor: "#6e5136", chairColor: "#5d4630",
    lightColor: "#e0b47a", kitchenSide: 1, cameraPos: [-12, 3.6, 12.5], cameraTarget: [1, 1, -1],
    landmark: "Đoàn tàu đêm chạy ngang trước mặt bàn", ambienceLabel: "Tiếng còi tàu, bánh sắt lăn, loa thông báo ga", riskLabel: "Tàu qua gây rung/ồn, khách giật mình; an toàn đường ray",
    regionTag: "Miền Trung", styleTag: "phố xá",
  },
  {
    id: "cang-ca", name: "Cảng Cá Rạng Sáng", icon: "⚓",
    desc: "Bến cảng cá: cần cẩu bốc thùng, thuyền cá neo dày, két đá và lưới phơi — hải sản từ thuyền lên thẳng bếp.",
    layoutLabel: "Bàn trên cầu cảng chữ T", streetView: "Cầu cảng, thuyền cá, cần cẩu",
    signText: "QUÁN CHÚ BA · CẢNG CÁ", tableLabel: "Bàn gỗ thô, ghế đẩu",
    kitchenLabel: "Bếp sát kho lạnh cảng bên trái", surroundings: "Thuyền cá, két đá, lưới, chợ cá",
    lightingLabel: "Đèn cảng + bình minh chưa lên", cameraLabel: "Từ mặt nước nhìn vào cầu cảng",
    reqLevel: 10, relocationK: 1400, cooldownDays: 0, rentKPerDay: 190, depositK: 950,
    footfallPct: 116, spendMul: 1.08, patiencePct: 4, tipPct: 4,
    customerMix: "Khách theo đặc thù cảnh cảng cá rạng sáng",
    complianceSensitivity: 46, backdrop: "port",
    facade: "#6e7a7d", awning: "#3d5d5a", sky: "#16222e", accent: "#c97a4a",
    signBg: "#24404e", signFg: "#e8e0cc", tableColor: "#7a5a38", chairColor: "#9a7a4a",
    lightColor: "#d8c88a", kitchenSide: -1, cameraPos: [12, 4, 13], cameraTarget: [-1, 1, -1],
    landmark: "Cần cẩu cảng bốc két cá + thuyền neo sát bàn", ambienceLabel: "Sóng vỗ cầu cảng, máy thuyền, tiếng chợ cá sớm", riskLabel: "Mùi tanh và đá lạnh; ghe về thất thường theo mùa cá",
    regionTag: "Miền Trung", styleTag: "sông nước",
  },
  {
    id: "dao-nho", name: "Đảo Nhỏ Giữa Biển", icon: "🏝️",
    desc: "Quán trên đảo cát nhỏ: nước bao quanh bốn phía, một cây dừa nghiêng, thuyền đưa khách cập bến, sao đầy trời.",
    layoutLabel: "Bàn vòng quanh đảo cát", streetView: "Bãi cát đảo, bến thuyền nhỏ",
    signText: "QUÁN CHÚ BA · ĐẢO NHỎ", tableLabel: "Bàn gỗ trôi, ghế thấp",
    kitchenLabel: "Bếp lều sau rặng dừa bên phải", surroundings: "Biển bốn phía, dừa, đá ngầm",
    lightingLabel: "Đèn bão + ánh sao/trăng", cameraLabel: "Từ thuyền nhìn vào đảo",
    reqLevel: 24, relocationK: 3400, cooldownDays: 0, rentKPerDay: 320, depositK: 2200,
    footfallPct: 110, spendMul: 1.24, patiencePct: 14, tipPct: 9,
    customerMix: "Khách theo đặc thù cảnh đảo nhỏ giữa biển",
    complianceSensitivity: 40, backdrop: "island",
    facade: "#c4b294", awning: "#4a7a6e", sky: "#1c2440", accent: "#c97a4a",
    signBg: "#e8e0cc", signFg: "#2e5d5e", tableColor: "#8a6b4a", chairColor: "#b89a6e",
    lightColor: "#e8c88a", kitchenSide: 1, cameraPos: [-11, 4.2, 13], cameraTarget: [0.5, 0.8, -1],
    landmark: "Đảo cát giữa biển + thuyền khách cập bến", ambienceLabel: "Sóng bốn phía, gió biển, thuyền máy xa", riskLabel: "Vận chuyển hàng bằng thuyền, thời tiết đổi nhanh",
    regionTag: "Miền Trung", styleTag: "sông nước",
  },
  {
    id: "da-lat-suong", name: "Đà Lạt Sương Mù", icon: "🌫️",
    desc: "Quán trên triền đồi thông Đà Lạt: sương trôi qua bàn, mái nhà dốc, hồ nước xa và khí lạnh làm bia thêm ngon.",
    layoutLabel: "Bàn bậc thang theo triền đồi", streetView: "Đường đồi, nhà mái dốc, hồ xa",
    signText: "QUÁN CHÚ BA · ĐÀ LẠT", tableLabel: "Bàn gỗ thông, ghế tựa",
    kitchenLabel: "Bếp lò sưởi trong nhà gỗ bên trái", surroundings: "Đồi thông, sương, biệt thự mái dốc",
    lightingLabel: "Đèn vàng xuyên sương", cameraLabel: "Từ dưới đồi nhìn lên quán sương",
    reqLevel: 14, relocationK: 1900, cooldownDays: 0, rentKPerDay: 230, depositK: 1300,
    footfallPct: 108, spendMul: 1.14, patiencePct: 12, tipPct: 6,
    customerMix: "Khách theo đặc thù cảnh đà lạt sương mù",
    complianceSensitivity: 36, backdrop: "dalat",
    facade: "#8a7a66", awning: "#5d4636", sky: "#1a2432", accent: "#a87a4a",
    signBg: "#3a2c22", signFg: "#e8d8ae", tableColor: "#6e5136", chairColor: "#7a5a3a",
    lightColor: "#e8c88a", kitchenSide: -1, cameraPos: [10.5, 3.4, 14], cameraTarget: [-0.5, 1.2, -1.5],
    landmark: "Sương mù trôi qua bàn + đồi thông sau lưng", ambienceLabel: "Gió đồi thông, chuông nhà thờ xa, sương đêm", riskLabel: "Lạnh và ẩm làm khách ngại ngồi lâu; đường đồi trơn",
    regionTag: "Tây Nguyên", styleTag: "thiên nhiên",
  },
  {
    id: "thung-lung-hoa", name: "Thung Lũng Hoa", icon: "🌸",
    desc: "Bàn giữa các luống hoa thung lũng: nhà kính trồng hoa, cối xay gió nhỏ quay chậm, ong bướm và mùi hoa đêm.",
    layoutLabel: "Bàn xen giữa luống hoa", streetView: "Luống hoa, nhà kính, lối đất",
    signText: "QUÁN CHÚ BA · THUNG LŨNG HOA", tableLabel: "Bàn gỗ trắng, ghế vườn",
    kitchenLabel: "Bếp nhà kính cuối thung lũng bên phải", surroundings: "Luống hoa, nhà kính, đồi xanh",
    lightingLabel: "Đèn vườn dịu + đèn nhà kính", cameraLabel: "Góc cao nhìn xuống thung lũng hoa",
    reqLevel: 15, relocationK: 2000, cooldownDays: 0, rentKPerDay: 220, depositK: 1250,
    footfallPct: 106, spendMul: 1.12, patiencePct: 13, tipPct: 6,
    customerMix: "Khách theo đặc thù cảnh thung lũng hoa",
    complianceSensitivity: 32, backdrop: "flowers",
    facade: "#9aa884", awning: "#7a8a5a", sky: "#1c2a34", accent: "#b47a8a",
    signBg: "#efe6d2", signFg: "#5d4636", tableColor: "#d8d2c2", chairColor: "#8a9a6e",
    lightColor: "#e8d8ae", kitchenSide: 1, cameraPos: [11, 7.5, 13.5], cameraTarget: [-0.5, 0.5, -0.5],
    landmark: "Luống hoa rực màu + cối xay gió quay", ambienceLabel: "Dế và ong đêm, gió qua luống hoa", riskLabel: "Phấn hoa/côn trùng; hoa theo mùa, mưa dập luống",
    regionTag: "Tây Nguyên", styleTag: "thiên nhiên",
  },
  {
    id: "ruong-bac-thang", name: "Ruộng Bậc Thang", icon: "🌾",
    desc: "Quán trên bờ ruộng bậc thang mùa nước đổ: mặt ruộng gương phản chiếu đèn, nhà sàn nhỏ và núi xếp lớp xa xa.",
    layoutLabel: "Bàn theo bậc ruộng hướng núi", streetView: "Ruộng bậc thang, đường bờ ruộng",
    signText: "QUÁN CHÚ BA · BẬC THANG", tableLabel: "Bàn tre, ghế tre thấp",
    kitchenLabel: "Bếp nhà sàn trên bờ ruộng bên trái", surroundings: "Ruộng nước, núi, bản làng xa",
    lightingLabel: "Đèn lồng phản chiếu mặt ruộng", cameraLabel: "Từ bậc thấp nhìn lên ruộng đèn",
    reqLevel: 18, relocationK: 2400, cooldownDays: 0, rentKPerDay: 210, depositK: 1200,
    footfallPct: 102, spendMul: 1.1, patiencePct: 15, tipPct: 7,
    customerMix: "Khách theo đặc thù cảnh ruộng bậc thang",
    complianceSensitivity: 30, backdrop: "terraces",
    facade: "#8a9a6e", awning: "#6e7a4a", sky: "#1a2a3a", accent: "#c9a44e",
    signBg: "#e4d8b8", signFg: "#44552e", tableColor: "#a8875a", chairColor: "#8a6b4a",
    lightColor: "#e8d8a8", kitchenSide: -1, cameraPos: [-11, 4.5, 13.5], cameraTarget: [0.5, 1, -1],
    landmark: "Ruộng bậc thang gương nước + đèn phản chiếu", ambienceLabel: "Ếch đồng, nước chảy bậc ruộng, gió núi", riskLabel: "Đường lên khó, hàng vận chuyển vất vả mùa mưa",
    regionTag: "Tây Bắc", styleTag: "thiên nhiên",
  },
  {
    id: "vuon-dua", name: "Vườn Dừa Miền Tây", icon: "🥥",
    desc: "Bàn dưới tán dừa ven kênh: võng đung đưa, ghe dừa qua kênh, bếp củi và tiếng lá dừa xào xạc suốt đêm.",
    layoutLabel: "Bàn rải dưới tán dừa ven kênh", streetView: "Kênh nhỏ, vườn dừa, cầu khỉ",
    signText: "QUÁN CHÚ BA · VƯỜN DỪA", tableLabel: "Bàn gỗ dừa, ghế đẩu",
    kitchenLabel: "Bếp củi sau hàng dừa bên phải", surroundings: "Kênh, dừa, ghe hàng, cầu khỉ",
    lightingLabel: "Đèn treo thân dừa", cameraLabel: "Từ kênh nhìn vào vườn dừa",
    reqLevel: 9, relocationK: 1300, cooldownDays: 0, rentKPerDay: 165, depositK: 900,
    footfallPct: 110, spendMul: 1.04, patiencePct: 14, tipPct: 4,
    customerMix: "Khách theo đặc thù cảnh vườn dừa miền tây",
    complianceSensitivity: 34, backdrop: "coconut",
    facade: "#7a8a5e", awning: "#5d7a4a", sky: "#14262e", accent: "#c9a44e",
    signBg: "#e8dcc0", signFg: "#44552e", tableColor: "#7a5a38", chairColor: "#9a7a4a",
    lightColor: "#e8d8a8", kitchenSide: 1, cameraPos: [11.5, 3.8, 13], cameraTarget: [-0.5, 0.9, -1],
    landmark: "Hàng dừa ven kênh + võng và ghe qua lại", ambienceLabel: "Lá dừa, nước kênh, ghe máy xa", riskLabel: "Muỗi và trái dừa rụng; kênh cạn mùa khô",
    regionTag: "Miền Tây", styleTag: "thiên nhiên",
  },
  {
    id: "nha-san-tay-bac", name: "Nhà Sàn Tây Bắc", icon: "🛖",
    desc: "Nhà sàn gỗ lớn trên cột: cầu thang gỗ lên sàn, bếp lửa giữa nhà, núi và bản làng chìm trong khói bếp chiều.",
    layoutLabel: "Bàn trên sàn gỗ + sân dưới sàn", streetView: "Bản làng, núi, ruộng xa",
    signText: "QUÁN CHÚ BA · NHÀ SÀN", tableLabel: "Bàn gỗ dài, ghế băng",
    kitchenLabel: "Bếp lửa giữa nhà sàn bên trái", surroundings: "Nhà sàn, núi, bản làng",
    lightingLabel: "Ánh lửa bếp + đèn dầu ấm", cameraLabel: "Từ sân bản nhìn lên nhà sàn",
    reqLevel: 17, relocationK: 2300, cooldownDays: 0, rentKPerDay: 215, depositK: 1250,
    footfallPct: 104, spendMul: 1.12, patiencePct: 13, tipPct: 7,
    customerMix: "Khách theo đặc thù cảnh nhà sàn tây bắc",
    complianceSensitivity: 38, backdrop: "stilt",
    facade: "#8a6e4e", awning: "#6e5136", sky: "#16222e", accent: "#b47a3a",
    signBg: "#3a2c1e", signFg: "#e8d8ae", tableColor: "#6e5136", chairColor: "#8a6b4a",
    lightColor: "#e8b47a", kitchenSide: -1, cameraPos: [11, 4.2, 14], cameraTarget: [-0.5, 1.4, -1.5],
    landmark: "Nhà sàn cột gỗ + bếp lửa giữa nhà", ambienceLabel: "Củi lửa nổ, gió bản, khèn xa xa", riskLabel: "Khói bếp trong nhà, sàn gỗ kêu; xa nguồn hàng",
    regionTag: "Tây Bắc", styleTag: "di sản",
  },
  {
    id: "pho-di-bo", name: "Phố Đi Bộ Cuối Tuần", icon: "🎭",
    desc: "Giữa phố đi bộ: vòng tròn nghệ sĩ đường phố, cổng LED, khách dạo bộ tấp nập — không xe cộ, chỉ người và nhạc.",
    layoutLabel: "Bàn vòng quanh sân khấu đường phố", streetView: "Phố đi bộ, sân khấu nhỏ, cổng LED",
    signText: "QUÁN CHÚ BA · PHỐ ĐI BỘ", tableLabel: "Bàn tròn nhỏ, ghế tựa",
    kitchenLabel: "Quầy bếp sau sân khấu bên phải", surroundings: "Cửa hàng, cổng LED, nghệ sĩ đường phố",
    lightingLabel: "Đèn phố + LED sân khấu", cameraLabel: "Từ đầu phố nhìn vào vòng biểu diễn",
    reqLevel: 13, relocationK: 1800, cooldownDays: 0, rentKPerDay: 260, depositK: 1500,
    footfallPct: 134, spendMul: 1.1, patiencePct: -4, tipPct: 5,
    customerMix: "Khách theo đặc thù cảnh phố đi bộ cuối tuần",
    complianceSensitivity: 66, backdrop: "walking",
    facade: "#9a8a72", awning: "#6e5a44", sky: "#121a30", accent: "#c9743a",
    signBg: "#23262e", signFg: "#f0d8a0", tableColor: "#5d4630", chairColor: "#a8875a",
    lightColor: "#e8c88a", kitchenSide: 1, cameraPos: [0, 4.2, 15], cameraTarget: [0, 1, -2],
    landmark: "Vòng tròn biểu diễn đường phố giữa quán", ambienceLabel: "Nhạc đường phố, khách dạo, tiếng vỗ tay", riskLabel: "Đông nghẹt cuối tuần, ồn; mưa là tan phố",
    regionTag: "Miền Nam", styleTag: "phố xá",
  },
  {
    id: "khu-cong-nghiep", name: "Cổng Khu Công Nghiệp Tan Ca", icon: "🏭",
    desc: "Quán trước cổng nhà máy giờ tan ca: dòng công nhân đổ ra, ống khói và container phía sau, ăn nhanh giá mềm.",
    layoutLabel: "Bàn dài dãy hướng cổng nhà máy", streetView: "Cổng nhà máy, đường công nghiệp",
    signText: "QUÁN CHÚ BA · TAN CA", tableLabel: "Bàn inox dài, ghế nhựa",
    kitchenLabel: "Bếp xe đẩy sát cổng bên trái", surroundings: "Nhà máy, container, xe đưa đón",
    lightingLabel: "Đèn cao áp khu công nghiệp", cameraLabel: "Từ cổng nhà máy nhìn ra quán",
    reqLevel: 6, relocationK: 800, cooldownDays: 0, rentKPerDay: 175, depositK: 900,
    footfallPct: 136, spendMul: 0.94, patiencePct: -10, tipPct: 0,
    customerMix: "Khách theo đặc thù cảnh cổng khu công nghiệp tan ca",
    complianceSensitivity: 60, backdrop: "factory",
    facade: "#7d8288", awning: "#4a5d66", sky: "#141c28", accent: "#c98a3c",
    signBg: "#333a40", signFg: "#f2e2c4", tableColor: "#9aa2ac", chairColor: "#2b4f9e",
    lightColor: "#d8c8a8", kitchenSide: -1, cameraPos: [12, 5, 13.5], cameraTarget: [-0.5, 1, -1],
    landmark: "Dòng công nhân tan ca đổ qua quán", ambienceLabel: "Còi tan ca, xe đưa đón, máy nhà máy xa", riskLabel: "Khách dồn một giờ rồi vắng; giá phải mềm",
    regionTag: "Miền Nam", styleTag: "công nghiệp",
  },
  {
    id: "truong-dai-hoc", name: "Cổng Trường Đại Học", icon: "🎓",
    desc: "Quán trước cổng trường: sinh viên tan học, bãi xe đạp, bảng tin và trà đá — vui, rẻ và luôn có chuyện để kể.",
    layoutLabel: "Bàn cụm nhỏ kiểu nhóm học", streetView: "Cổng trường, bãi xe, thư viện xa",
    signText: "QUÁN CHÚ BA · CỔNG TRƯỜNG", tableLabel: "Bàn nhựa màu, ghế đẩu",
    kitchenLabel: "Quầy bếp sát bãi xe bên phải", surroundings: "Cổng trường, cây phượng, bãi xe đạp",
    lightingLabel: "Đèn sân trường + dây đèn", cameraLabel: "Từ cổng trường nhìn vào quán",
    reqLevel: 7, relocationK: 900, cooldownDays: 0, rentKPerDay: 185, depositK: 950,
    footfallPct: 126, spendMul: 0.97, patiencePct: -2, tipPct: 1,
    customerMix: "Khách theo đặc thù cảnh cổng trường đại học",
    complianceSensitivity: 62, backdrop: "campus",
    facade: "#a89a7c", awning: "#5d7a5a", sky: "#12203a", accent: "#c98a3c",
    signBg: "#2e4a3a", signFg: "#f2e8d2", tableColor: "#3d7a8a", chairColor: "#b04a3a",
    lightColor: "#e8d8ae", kitchenSide: 1, cameraPos: [-11.5, 4.4, 13.5], cameraTarget: [0.5, 1, -1],
    landmark: "Cổng trường + bãi xe đạp và dòng sinh viên", ambienceLabel: "Tiếng chuông trường xa, sinh viên trò chuyện", riskLabel: "Nghỉ hè vắng khách; nhạy cảm tiếng ồn gần trường",
    regionTag: "Miền Nam", styleTag: "phố xá",
  },
  {
    id: "san-van-dong", name: "Cổng Sân Vận Động", icon: "🏟️",
    desc: "Quán nhìn thẳng vào sân vận động: khán đài vòng cung, đèn pha quét sáng, đêm có trận là quán vỡ trận theo.",
    layoutLabel: "Bàn hàng hướng khán đài", streetView: "Sân vận động, cổng soát vé",
    signText: "QUÁN CHÚ BA · SÂN BÓNG", tableLabel: "Bàn nhựa, ghế xếp",
    kitchenLabel: "Bếp sau quầy vé bên trái", surroundings: "Khán đài, đèn pha, cổng sân",
    lightingLabel: "Đèn pha sân + đèn quán", cameraLabel: "Từ cổng sân nhìn vào quán và khán đài",
    reqLevel: 21, relocationK: 3000, cooldownDays: 0, rentKPerDay: 330, depositK: 2100,
    footfallPct: 130, spendMul: 1.16, patiencePct: -6, tipPct: 6,
    customerMix: "Khách theo đặc thù cảnh cổng sân vận động",
    complianceSensitivity: 70, backdrop: "stadium",
    facade: "#8a929a", awning: "#3d5d4a", sky: "#0e1c30", accent: "#c9a44e",
    signBg: "#1d4a34", signFg: "#f2e8d2", tableColor: "#2e6e4a", chairColor: "#d8d2c2",
    lightColor: "#e8e2cc", kitchenSide: -1, cameraPos: [12.5, 5.5, 14], cameraTarget: [-1, 1.2, -2],
    landmark: "Khán đài vòng cung + đèn pha quét", ambienceLabel: "Tiếng hò reo từ sân, còi trọng tài xa", riskLabel: "Chỉ đông khi có trận; kiểm soát đám đông chặt",
    regionTag: "Miền Nam", styleTag: "phố xá",
  },
  {
    id: "nha-kho-container", name: "Nhà Kho Container", icon: "📦",
    desc: "Quán trong bãi container xếp chồng: hộp thép màu trầm thành tường, cần cẩu nhỏ, đèn công trường và vibe công nghiệp.",
    layoutLabel: "Bàn giữa các dãy container", streetView: "Bãi container, cần cẩu, xe nâng",
    signText: "QUÁN CHÚ BA · CONTAINER", tableLabel: "Bàn pallet gỗ, ghế thùng phuy",
    kitchenLabel: "Bếp trong container mở cửa bên phải", surroundings: "Container xếp chồng, cần cẩu",
    lightingLabel: "Đèn công trường + dây đèn", cameraLabel: "Từ lối bãi nhìn vào hẻm container",
    reqLevel: 11, relocationK: 1500, cooldownDays: 0, rentKPerDay: 205, depositK: 1100,
    footfallPct: 112, spendMul: 1.08, patiencePct: 2, tipPct: 4,
    customerMix: "Khách theo đặc thù cảnh nhà kho container",
    complianceSensitivity: 52, backdrop: "containers",
    facade: "#7a6a5a", awning: "#4a4a52", sky: "#141a2c", accent: "#c9743a",
    signBg: "#33363e", signFg: "#f0d8a0", tableColor: "#8a6b4a", chairColor: "#5d6e7a",
    lightColor: "#e8c88a", kitchenSide: 1, cameraPos: [11.5, 5, 13.5], cameraTarget: [-0.5, 1.2, -1.5],
    landmark: "Tường container xếp chồng + cần cẩu bãi", ambienceLabel: "Xe nâng, container va nhau xa, gió bãi", riskLabel: "Nóng bức giữa hộp thép; an toàn xe nâng",
    regionTag: "Miền Nam", styleTag: "công nghiệp",
  },
  {
    id: "xuong-bia-thu-cong", name: "Xưởng Bia Thủ Công", icon: "🍺",
    desc: "Ngồi giữa xưởng bia: bồn đồng sáng loáng, thùng gỗ sồi, vòi bia thủ công rót tại bàn — mùi mạch nha thơm nức.",
    layoutLabel: "Bàn dài giữa các bồn bia", streetView: "Xưởng bia, bồn đồng, thùng sồi",
    signText: "CHÚ BA BREWERY", tableLabel: "Bàn gỗ dài, ghế băng",
    kitchenLabel: "Bếp mở cạnh bồn ủ bên trái", surroundings: "Bồn đồng, thùng sồi, vòi bia",
    lightingLabel: "Đèn xưởng ấm, ánh đồng", cameraLabel: "Từ cửa xưởng nhìn dọc dãy bồn",
    reqLevel: 19, relocationK: 2700, cooldownDays: 0, rentKPerDay: 300, depositK: 1900,
    footfallPct: 114, spendMul: 1.26, patiencePct: 4, tipPct: 9,
    customerMix: "Khách theo đặc thù cảnh xưởng bia thủ công",
    complianceSensitivity: 50, backdrop: "brewery",
    facade: "#8a6a4e", awning: "#5d4636", sky: "#1a1c26", accent: "#c98a3c",
    signBg: "#2c2118", signFg: "#e8c88a", tableColor: "#6e5136", chairColor: "#8a6b4a",
    lightColor: "#e8c88a", kitchenSide: -1, cameraPos: [11, 4.6, 13.5], cameraTarget: [-1, 1.2, -1.5],
    landmark: "Bồn bia đồng + thùng sồi xếp hàng", ambienceLabel: "Tiếng sủi bọt ủ bia, ly chạm, máy xưởng khẽ", riskLabel: "Chi phí vận hành xưởng cao, mùi ủ bia nồng",
    regionTag: "Miền Nam", styleTag: "công nghiệp",
  },
  {
    id: "ham-ruou", name: "Hầm Rượu Đá Cổ", icon: "🍷",
    desc: "Quán trong hầm đá vòm cong: thùng rượu xếp dọc tường, nến và đèn dầu, mát lạnh quanh năm như châu Âu cổ.",
    layoutLabel: "Bàn dọc hầm vòm giữa hai dãy thùng", streetView: "Hầm đá, thùng rượu, nến",
    signText: "CHÚ BA · HẦM RƯỢU", tableLabel: "Bàn gỗ tối, ghế da",
    kitchenLabel: "Bếp cuối hầm bên phải, khói thoát ống đá", surroundings: "Vòm đá, thùng sồi, kệ chai",
    lightingLabel: "Nến + đèn dầu ấm tối", cameraLabel: "Từ miệng hầm nhìn sâu vào vòm đá",
    reqLevel: 28, relocationK: 4200, cooldownDays: 0, rentKPerDay: 430, depositK: 3000,
    footfallPct: 100, spendMul: 1.34, patiencePct: 10, tipPct: 12,
    customerMix: "Khách theo đặc thù cảnh hầm rượu đá cổ",
    complianceSensitivity: 42, backdrop: "cellar",
    facade: "#6e6258", awning: "#4a3a2e", sky: "#100e14", accent: "#a87a3c",
    signBg: "#241a14", signFg: "#e8c88a", tableColor: "#4a3520", chairColor: "#6e3a2e",
    lightColor: "#d8a86a", kitchenSide: 1, cameraPos: [0, 2.6, 14.5], cameraTarget: [0, 1.1, -3],
    landmark: "Vòm hầm đá + hai dãy thùng rượu sồi", ambienceLabel: "Tiếng giọt nước hầm, ly vang, im lặng mát lạnh", riskLabel: "Ẩm mốc và thông gió; khách kén, giá cao",
    regionTag: "Miền Trung", styleTag: "sang trọng",
  },
  {
    id: "pho-bar-neon", name: "Phố Bar Neon (21+)", icon: "🌃",
    desc: "Phố bar người lớn lịch sự: biển neon trầm hai bên, cửa bar kính, nhạc lounge và khách đêm ăn khuya sau giờ chơi.",
    layoutLabel: "Bàn vỉa hè dọc phố bar", streetView: "Phố bar, biển neon, cửa kính",
    signText: "QUÁN CHÚ BA · PHỐ ĐÊM 21+", tableLabel: "Bàn cao đen, ghế bar",
    kitchenLabel: "Bếp cuối phố bên trái", surroundings: "Bar, biển neon, khách đêm",
    lightingLabel: "Neon trầm + đèn bàn ấm", cameraLabel: "Từ đầu phố neon nhìn dọc quán",
    reqLevel: 23, relocationK: 3300, cooldownDays: 0, rentKPerDay: 380, depositK: 2600,
    footfallPct: 124, spendMul: 1.3, patiencePct: -4, tipPct: 11,
    customerMix: "Khách theo đặc thù cảnh phố bar neon (21+)",
    complianceSensitivity: 76, backdrop: "neon",
    facade: "#4a4450", awning: "#33303a", sky: "#0c1024", accent: "#b45a7a",
    signBg: "#1c1626", signFg: "#e8a8c4", tableColor: "#33363e", chairColor: "#4a3a4e",
    lightColor: "#d8a8b8", kitchenSide: -1, cameraPos: [0, 3.4, 15], cameraTarget: [0, 1.1, -2.5],
    landmark: "Hai dãy biển neon + cửa bar kính sáng", ambienceLabel: "Nhạc lounge từ bar, phố đêm rì rầm", riskLabel: "Ồn và nhạy cảm khu dân cư; kiểm tra 21+ chặt",
    regionTag: "Miền Nam", styleTag: "phố xá",
  },
  {
    id: "chung-cu-cu", name: "Sân Chung Cư Cũ", icon: "🏢",
    desc: "Quán trong sân chung cư cũ: ban công chồng ban công, đồ phơi, cây bàng giữa sân và hàng xóm là khách quen.",
    layoutLabel: "Bàn vòng quanh cây bàng sân chung cư", streetView: "Sân chung cư, ban công, cầu thang bộ",
    signText: "QUÁN CHÚ BA · SÂN CHUNG CƯ", tableLabel: "Bàn nhựa, ghế đẩu",
    kitchenLabel: "Bếp góc sân sát cầu thang bên phải", surroundings: "Chung cư cũ, ban công, đồ phơi",
    lightingLabel: "Đèn sân + ánh cửa sổ các hộ", cameraLabel: "Từ cổng sân nhìn vào cây bàng",
    reqLevel: 1, relocationK: 300, cooldownDays: 0, rentKPerDay: 155, depositK: 700,
    footfallPct: 118, spendMul: 0.99, patiencePct: 6, tipPct: 2,
    customerMix: "Khách theo đặc thù cảnh sân chung cư cũ",
    complianceSensitivity: 68, backdrop: "apartment",
    facade: "#9a8a72", awning: "#6e7a6a", sky: "#121c30", accent: "#c98a3c",
    signBg: "#efe3c8", signFg: "#7a3a2e", tableColor: "#2b4f9e", chairColor: "#a83a32",
    lightColor: "#e0b47a", kitchenSide: 1, cameraPos: [11, 6, 13.5], cameraTarget: [-0.5, 1, -1],
    landmark: "Cây bàng giữa sân + ban công đồ phơi quanh", ambienceLabel: "Tiếng tivi các hộ, trẻ con sân chung cư xa", riskLabel: "Hàng xóm nhắc ồn/khói nhanh nhất trong các cảnh",
    regionTag: "Miền Nam", styleTag: "phố xá",
  },
  {
    id: "ho-sen", name: "Hồ Sen Quê", icon: "🪷",
    desc: "Sàn gỗ trên hồ sen: lá sen và hoa nở quanh bàn, thuyền nan neo cạnh, chuồn chuồn và trăng soi mặt nước.",
    layoutLabel: "Bàn trên sàn gỗ giữa hồ sen", streetView: "Hồ sen, cầu gỗ, thuyền nan",
    signText: "QUÁN CHÚ BA · HỒ SEN", tableLabel: "Bàn tre, ghế tre",
    kitchenLabel: "Bếp chòi cuối cầu gỗ bên trái", surroundings: "Hồ sen, chòi lá, bờ tre",
    lightingLabel: "Đèn lồng sen + ánh trăng", cameraLabel: "Từ bờ hồ nhìn ra sàn sen",
    reqLevel: 12, relocationK: 1600, cooldownDays: 0, rentKPerDay: 180, depositK: 1000,
    footfallPct: 108, spendMul: 1.1, patiencePct: 14, tipPct: 5,
    customerMix: "Khách theo đặc thù cảnh hồ sen quê",
    complianceSensitivity: 34, backdrop: "lotus",
    facade: "#8a9a7a", awning: "#6e7a4a", sky: "#16263a", accent: "#c98a9a",
    signBg: "#e8e0cc", signFg: "#4a5d3a", tableColor: "#a8875a", chairColor: "#8a6b4a",
    lightColor: "#e8d8a8", kitchenSide: -1, cameraPos: [-11, 3.6, 13.5], cameraTarget: [0.5, 0.8, -1],
    landmark: "Sàn gỗ giữa hồ sen + thuyền nan", ambienceLabel: "Ếch hồ sen, nước khẽ, gió qua lá sen", riskLabel: "Muỗi và mùa sen tàn; sàn gỗ trơn khi ướt",
    regionTag: "Miền Tây", styleTag: "sông nước",
  },
  {
    id: "thac-nuoc", name: "Chân Thác Nước", icon: "💦",
    desc: "Bàn đá dưới chân thác: màn nước đổ trắng xóa sau lưng quán, hơi nước mát lạnh, cầu gỗ bắc qua hồ thác.",
    layoutLabel: "Bàn đá vòng quanh hồ thác", streetView: "Thác nước, vách đá, cầu gỗ",
    signText: "QUÁN CHÚ BA · CHÂN THÁC", tableLabel: "Bàn đá, ghế gỗ",
    kitchenLabel: "Bếp chòi sau tảng đá lớn bên phải", surroundings: "Thác, đá, rừng, hồ nước",
    lightingLabel: "Đèn chòi + ánh thác trắng", cameraLabel: "Từ cầu gỗ nhìn vào thác và quán",
    reqLevel: 22, relocationK: 3200, cooldownDays: 0, rentKPerDay: 310, depositK: 2000,
    footfallPct: 112, spendMul: 1.2, patiencePct: 12, tipPct: 8,
    customerMix: "Khách theo đặc thù cảnh chân thác nước",
    complianceSensitivity: 44, backdrop: "waterfall",
    facade: "#7a8a8a", awning: "#5d6e5a", sky: "#14222e", accent: "#7ab4c4",
    signBg: "#e8e2d2", signFg: "#2e4a4e", tableColor: "#6e6250", chairColor: "#7a6a4a",
    lightColor: "#d8e8e2", kitchenSide: 1, cameraPos: [11.5, 4.4, 13.5], cameraTarget: [-1, 1.4, -2],
    landmark: "Thác nước đổ sau lưng quán + cầu gỗ", ambienceLabel: "Tiếng thác đổ át mọi âm thanh khác", riskLabel: "Ẩm ướt, trơn trượt; mùa lũ phải đóng quán",
    regionTag: "Tây Nguyên", styleTag: "thiên nhiên",
  },
  {
    id: "hang-da", name: "Hang Đá Thiên Nhiên", icon: "🕳️",
    desc: "Quán trong hang đá vôi: thạch nhũ buông xuống, sông ngầm chảy qua, đèn dầu hắt bóng lên vòm hang kỳ ảo.",
    layoutLabel: "Bàn đá dọc sông ngầm trong hang", streetView: "Hang đá, thạch nhũ, sông ngầm",
    signText: "QUÁN CHÚ BA · HANG ĐÁ", tableLabel: "Bàn đá, ghế gỗ thấp",
    kitchenLabel: "Bếp miệng hang bên trái, khói thoát ra ngoài", surroundings: "Vòm hang, thạch nhũ, thuyền nhỏ",
    lightingLabel: "Đèn dầu + đèn hắt thạch nhũ", cameraLabel: "Từ miệng hang nhìn sâu vào trong",
    reqLevel: 27, relocationK: 4000, cooldownDays: 0, rentKPerDay: 390, depositK: 2700,
    footfallPct: 104, spendMul: 1.28, patiencePct: 10, tipPct: 10,
    customerMix: "Khách theo đặc thù cảnh hang đá thiên nhiên",
    complianceSensitivity: 46, backdrop: "cave",
    facade: "#6e665c", awning: "#4a4238", sky: "#0c0e16", accent: "#c9a44e",
    signBg: "#241e18", signFg: "#e8d8ae", tableColor: "#5d564c", chairColor: "#7a6a52",
    lightColor: "#e0b47a", kitchenSide: -1, cameraPos: [0, 3, 15], cameraTarget: [0, 1.2, -3],
    landmark: "Vòm hang thạch nhũ + sông ngầm chảy qua", ambienceLabel: "Giọt nước hang vọng, sông ngầm chảy khẽ", riskLabel: "Ẩm và tối; bảo tồn hang kiểm soát chặt",
    regionTag: "Miền Trung", styleTag: "thiên nhiên",
  },
  {
    id: "rung-thong", name: "Rừng Thông Cắm Trại", icon: "🌲",
    desc: "Quán giữa rừng thông: lều trại quanh lửa trại trung tâm, thông cao vút, khói bếp quyện mùi nhựa thông.",
    layoutLabel: "Bàn vòng quanh lửa trại", streetView: "Rừng thông, lều trại, lửa trại",
    signText: "QUÁN CHÚ BA · RỪNG THÔNG", tableLabel: "Bàn gỗ thông, ghế khúc gỗ",
    kitchenLabel: "Bếp lửa trại giữa rừng bên phải", surroundings: "Thông cao, lều, lửa trại",
    lightingLabel: "Lửa trại + đèn treo thông", cameraLabel: "Từ lối rừng nhìn vào vòng lửa trại",
    reqLevel: 16, relocationK: 2100, cooldownDays: 0, rentKPerDay: 225, depositK: 1350,
    footfallPct: 106, spendMul: 1.14, patiencePct: 13, tipPct: 6,
    customerMix: "Khách theo đặc thù cảnh rừng thông cắm trại",
    complianceSensitivity: 36, backdrop: "pine",
    facade: "#5d6e56", awning: "#4a5d44", sky: "#101e26", accent: "#c97a3a",
    signBg: "#2e3a2c", signFg: "#e8d8ae", tableColor: "#6e5136", chairColor: "#8a6b4a",
    lightColor: "#e8b47a", kitchenSide: 1, cameraPos: [11, 5, 13.5], cameraTarget: [-0.5, 1, -1],
    landmark: "Lửa trại trung tâm + lều giữa rừng thông", ambienceLabel: "Lửa nổ, gió thông, côn trùng đêm", riskLabel: "Nguy cơ cháy rừng mùa khô; lạnh về đêm",
    regionTag: "Tây Nguyên", styleTag: "thiên nhiên",
  },
  {
    id: "lang-gom", name: "Làng Nghề Gốm", icon: "🏺",
    desc: "Quán trong sân lò gốm: lò nung gạch đỏ, kệ chum vại xếp hàng, bàn xoay gốm và khói lò bảng lảng chiều quê.",
    layoutLabel: "Bàn giữa sân lò gốm", streetView: "Lò gốm, kệ chum vại, sân gạch",
    signText: "QUÁN CHÚ BA · LÀNG GỐM", tableLabel: "Bàn gỗ, ghế đẩu gốm",
    kitchenLabel: "Bếp cạnh lò nung bên trái", surroundings: "Lò gạch, chum vại, bàn xoay",
    lightingLabel: "Đèn sân lò + ánh lửa lò", cameraLabel: "Từ cổng làng nhìn vào sân lò",
    reqLevel: 20, relocationK: 2800, cooldownDays: 0, rentKPerDay: 270, depositK: 1700,
    footfallPct: 108, spendMul: 1.18, patiencePct: 11, tipPct: 7,
    customerMix: "Khách theo đặc thù cảnh làng nghề gốm",
    complianceSensitivity: 48, backdrop: "pottery",
    facade: "#a87a5e", awning: "#8a5a44", sky: "#1c2030", accent: "#b45a3a",
    signBg: "#efe3c8", signFg: "#7a3a26", tableColor: "#7a5a38", chairColor: "#9a6a4a",
    lightColor: "#e8c88a", kitchenSide: -1, cameraPos: [-11.5, 4.4, 13.5], cameraTarget: [0.5, 1.1, -1.5],
    landmark: "Lò nung gốm gạch đỏ + kệ chum vại", ambienceLabel: "Tiếng bàn xoay, lò lửa, làng quê yên ả", riskLabel: "Khói lò và bụi đất; gốm vỡ hao hụt",
    regionTag: "Miền Bắc", styleTag: "di sản",
  },
  {
    id: "cau-cang-song", name: "Cầu Cảng Sông Sài Gòn", icon: "🌉",
    desc: "Sàn quán trên cầu cảng sông lớn: tàu hàng lướt qua, cầu dây văng sáng đèn xa xa, gió sông thổi mát suốt đêm.",
    layoutLabel: "Bàn dãy dài dọc cầu cảng", streetView: "Cầu cảng, sông lớn, cầu dây văng xa",
    signText: "QUÁN CHÚ BA · CẦU CẢNG", tableLabel: "Bàn gỗ cảng, ghế tựa",
    kitchenLabel: "Bếp container cuối cầu cảng bên phải", surroundings: "Sông, tàu hàng, cần cẩu, cầu sáng đèn",
    lightingLabel: "Đèn cầu cảng + đèn cầu dây văng", cameraLabel: "Từ đầu cầu cảng nhìn dọc sông",
    reqLevel: 25, relocationK: 3600, cooldownDays: 0, rentKPerDay: 350, depositK: 2400,
    footfallPct: 120, spendMul: 1.22, patiencePct: 8, tipPct: 8,
    customerMix: "Khách theo đặc thù cảnh cầu cảng sông sài gòn",
    complianceSensitivity: 54, backdrop: "pier",
    facade: "#7a8288", awning: "#4a5d66", sky: "#12203a", accent: "#c9a44e",
    signBg: "#1d3444", signFg: "#f0d8a0", tableColor: "#6e5136", chairColor: "#5d6e7a",
    lightColor: "#e8d8ae", kitchenSide: 1, cameraPos: [-12, 4.6, 13.5], cameraTarget: [1, 1, -1.5],
    landmark: "Tàu hàng qua sông + cầu dây văng sáng đèn", ambienceLabel: "Còi tàu sông, sóng vỗ cầu cảng, gió sông", riskLabel: "Gió lớn và sóng tàu làm rung sàn quán",
    regionTag: "Miền Nam", styleTag: "sông nước",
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

/** Cảnh quán ban đầu: thuộc sở hữu vĩnh viễn ngay từ đầu, không phải mua. */
export const DEFAULT_SCENE_STYLE_ID: SceneStyleId = "hem-saigon";

export interface OwnerOpsState {
  sceneStyleId: SceneStyleId;
  /**
   * Các cảnh quán ĐÃ SỞ HỮU vĩnh viễn (gồm cảnh ban đầu). Mua lần đầu mới
   * trả phí chuyển + cọc chênh một lần; quay lại cảnh đã sở hữu thì đổi
   * ngay miễn phí, không mua lại. Chỉ thuê vận hành của cảnh đang ở mới
   * còn tính theo kỳ. Server là nguồn sự thật (saveGame không nhận danh
   * sách này từ client).
   */
  ownedSceneIds: SceneStyleId[];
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
    sceneStyleId: DEFAULT_SCENE_STYLE_ID,
    ownedSceneIds: [DEFAULT_SCENE_STYLE_ID],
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

/**
 * Danh sách cảnh đã sở hữu, di trú từ save cũ: cảnh ban đầu + cảnh đang ở
 * + mọi cảnh từng chuyển tới ghi trong sổ chi phí (capexLog) đều coi như
 * đã mua rồi, không bắt mua lại. Id lạ bị loại, trùng bị gộp.
 */
export function migrateOwnedSceneIds(
  rawOwned: unknown,
  currentId: SceneStyleId,
  capexLog: Array<{ label?: unknown }> | undefined,
): SceneStyleId[] {
  const owned = new Set<SceneStyleId>([DEFAULT_SCENE_STYLE_ID, currentId]);
  if (Array.isArray(rawOwned)) {
    for (const id of rawOwned) {
      const style = TAVERN_SCENE_STYLES.find((s) => s.id === id);
      if (style) owned.add(style.id);
    }
  }
  for (const entry of capexLog ?? []) {
    const label = typeof entry?.label === "string" ? entry.label : "";
    const match = /^(?:Chuyển cảnh quán|Mua cảnh quán lần đầu):\s*(.+)$/.exec(label);
    if (!match) continue;
    const style = TAVERN_SCENE_STYLES.find((s) => s.name === match[1]?.trim());
    if (style) owned.add(style.id);
  }
  // Giữ thứ tự catalog cho ổn định khi hiển thị/lưu.
  return TAVERN_SCENE_STYLES.filter((s) => owned.has(s.id)).map((s) => s.id);
}

/** Giá mua MỘT LẦN của cảnh chưa sở hữu: phí chuyển + cọc chênh so với cọc đang giữ. */
export function sceneFirstPurchaseK(target: TavernSceneStyle, depositHeldK: number): {
  relocationK: number; depositDeltaK: number; totalK: number;
} {
  const depositDeltaK = Math.max(0, target.depositK - depositHeldK);
  return { relocationK: target.relocationK, depositDeltaK, totalK: target.relocationK + depositDeltaK };
}

/** Chuẩn hoá ownerOps từ save cũ/thiếu trường mà không mất dữ liệu. */
export function normalizeOwnerOps(raw: unknown, day: number): OwnerOpsState {
  const base = defaultOwnerOpsState(day);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<OwnerOpsState>;
  const currentId = sceneStyleById(r.sceneStyleId).id;
  const capexLog = Array.isArray(r.capexLog) ? r.capexLog.slice(-60) : [];
  const out: OwnerOpsState = {
    ...base,
    sceneStyleId: currentId,
    ownedSceneIds: migrateOwnedSceneIds(
      r.ownedSceneIds, currentId, Array.isArray(r.capexLog) ? r.capexLog : []),
    sceneChangedDay: typeof r.sceneChangedDay === "number" ? r.sceneChangedDay : day,
    upgrades: r.upgrades && typeof r.upgrades === "object" ? r.upgrades : {},
    discounts: r.discounts && typeof r.discounts === "object" ? r.discounts : {},
    marketingKPerDay: typeof r.marketingKPerDay === "number"
      ? Math.max(0, Math.min(5000, r.marketingKPerDay)) : 0,
    ledger: Array.isArray(r.ledger) ? r.ledger.slice(-90) : [],
    capexLog,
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
