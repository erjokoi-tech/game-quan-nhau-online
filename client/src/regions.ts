/**
 * Hệ thống map: 4 miền × 50 cảnh = 200 cảnh, dữ liệu module hóa.
 * Mỗi cảnh có tên địa điểm riêng, level mở khóa, không khí/thời tiết,
 * món đặc sản, hương vị sự kiện và tham số hình 3D (bảng màu, phông nền,
 * đạo cụ, biển hiệu, ánh sáng) để cảnh 3D thay đổi rõ khi chọn.
 */
export type RegionId = "bac" | "trung" | "nam" | "tay";
export type BackdropType =
  | "oldtown" | "river" | "sea" | "mountain" | "market"
  | "garden" | "port" | "highland" | "island" | "city";

export interface Region {
  id: RegionId;
  name: string;
  tagline: string;
  specialtyDishIds: string[];
  specialtyNames: string[];
  backdrops: BackdropType[];
  palettes: Array<{ facade: string; awning: string; sky: string; accent: string }>;
  places: string[];
}

export interface Scene {
  id: string;
  regionId: RegionId;
  index: number;
  name: string;
  place: string;
  unlockLevel: number;
  ambience: string;
  weather: string;
  timeOfDay: string;
  specialtyDishId: string;
  specialtyName: string;
  eventFlavor: string;
  questHook: string;
  questXp: number;
  questMoney: number;
  backdrop: BackdropType;
  palette: { facade: string; awning: string; sky: string; accent: string };
  signText: string;
}

const AMBIENCES = [
  "đông vui, tiếng cụng ly rộn ràng", "ấm cúng, khách quen ngồi lâu",
  "nhộn nhịp chợ đêm", "yên bình, gió mát hiu hiu",
  "sôi động, nhạc loa kẹo kéo xa xa", "lãng mạn dưới dây đèn vàng",
  "dân dã, mùi khói bếp than", "tấp nập người qua lại",
];
const WEATHERS = [
  "trời trong, gió nhẹ", "mưa rào bất chợt, gạch ướt loáng",
  "se lạnh, hơi sương mỏng", "nắng chiều vàng rực",
  "ẩm ướt sau cơn mưa", "gió sông mát rượi",
  "trời quang, sao rõ", "hơi nóng còn vương mặt đường",
];
const TIMES = ["chập tối", "đêm xuống", "khuya muộn", "hoàng hôn", "đêm trăng"];
const EVENTS = [
  "Khách quen kể chuyện xưa, xin thêm đĩa đậu phộng",
  "Nhóm bạn trẻ chụp hình check-in dưới dây đèn",
  "Bác xe ôm ghé ăn vội rồi chạy cuốc đêm",
  "Bàn bên tổ chức sinh nhật nhỏ, mời cả quán nâng ly trà đá",
  "Khách du lịch hỏi món đặc sản nhất của vùng",
  "Mưa bất chợt, khách trú lại gọi thêm món nóng",
  "Nghệ sĩ đường phố ghé hát một bài rồi đi",
  "Gia đình ba thế hệ ngồi chung một bàn lớn",
];

export const REGIONS: Region[] = [
  {
    id: "bac", name: "Miền Bắc", tagline: "Phố cổ, bia hơi, se lạnh và khách quen lâu năm",
    specialtyDishIds: ["bia-hoi-hn", "nem-chua", "tofu", "peanut", "chicken"],
    specialtyNames: ["Bia hơi Hà Nội", "Nem chua rán", "Đậu hũ chiên sả", "Đậu phộng rang", "Cánh gà nướng"],
    backdrops: ["oldtown", "city", "mountain", "sea", "market", "river"],
    palettes: [
      { facade: "#c9b18c", awning: "#7d9484", sky: "#0d1526", accent: "#c93a2a" },
      { facade: "#b8a888", awning: "#5d7a8a", sky: "#101a2e", accent: "#d98a2b" },
      { facade: "#d4c2a0", awning: "#8a6b4a", sky: "#0c1424", accent: "#3e7a5a" },
      { facade: "#a89a80", awning: "#6b7a6e", sky: "#121c30", accent: "#b44a3a" },
    ],
    places: [
      "Phố cổ Hà Nội", "Bia hơi Tạ Hiện", "Hồ Gươm", "Chợ Đồng Xuân", "Phố Hàng Buồm",
      "Cầu Long Biên", "Hồ Tây", "Làng gốm Bát Tràng", "Chợ Hà Đông", "Phố ẩm thực Ngọc Lâm",
      "Cảng Hải Phòng", "Chợ Cát Bi", "Đồ Sơn", "Vịnh Hạ Long", "Bãi Cháy",
      "Tuần Châu", "Thị trấn Sa Pa", "Bản Cát Cát", "Chân núi Fansipan", "Phố cổ Đồng Văn",
      "Cao nguyên đá Hà Giang", "Chợ Đông Kinh Lạng Sơn", "Mẫu Sơn", "Bắc Ninh quan họ", "Chợ Ninh Hiệp",
      "Phố Hiến Hưng Yên", "Hải Dương bánh đậu xanh", "Chợ Bo Thái Bình", "Phố cổ Nam Định", "Tràng An Ninh Bình",
      "Tam Cốc", "Bìa rừng Cúc Phương", "Móng Cái Quảng Ninh", "Trà Cổ", "Yên Tử",
      "Vải thiều Lục Ngạn", "Đồi chè Thái Nguyên", "Thành nhà Mạc Tuyên Quang", "Đền Hùng Phú Thọ", "Tam Đảo Vĩnh Phúc",
      "Mai Châu Hòa Bình", "Mộc Châu Sơn La", "Mường Thanh Điện Biên", "Tam Đường Lai Châu", "Chợ Cốc Lếu Lào Cai",
      "Hồ Ba Bể Bắc Kạn", "Thác Bản Giốc Cao Bằng", "Đồng Đăng Lạng Sơn", "Đảo Hà Nam Quảng Yên", "Đảo Cát Bà",
    ],
  },
  {
    id: "trung", name: "Miền Trung", tagline: "Biển xanh, phố cổ đèn lồng, món cay nồng và gió Lào",
    specialtyDishIds: ["hai-san", "bun-bo", "snail", "ga-dalat", "squid"],
    specialtyNames: ["Hải sản Đà Nẵng", "Bún bò Huế", "Ốc xào me", "Gà nướng Đà Lạt", "Khô mực nướng"],
    backdrops: ["sea", "oldtown", "river", "highland", "island", "market"],
    palettes: [
      { facade: "#d8c49a", awning: "#b45a3a", sky: "#0e1a2c", accent: "#e07a2b" },
      { facade: "#c4b294", awning: "#4a7a8a", sky: "#0d1828", accent: "#c93a2a" },
      { facade: "#e0cda6", awning: "#7a9a5a", sky: "#101e30", accent: "#d94a6b" },
      { facade: "#bfae8e", awning: "#9a6b8a", sky: "#0c1626", accent: "#3ea6a0" },
    ],
    places: [
      "Sông Hương Huế", "Chợ Đông Ba", "Đại Nội Huế", "Đường Lăng Tự Đức", "Cầu Rồng Đà Nẵng",
      "Bãi biển Mỹ Khê", "Chợ Hàn Đà Nẵng", "Bán đảo Sơn Trà", "Phố cổ Hội An", "Chợ Hội An",
      "Bến Cù Lao Chàm", "Thánh địa Mỹ Sơn", "Tam Kỳ Quảng Nam", "Đảo Lý Sơn", "Biển Quy Nhơn",
      "Eo Gió Bình Định", "Gành Đá Đĩa Phú Yên", "Tuy Hòa", "Biển Trần Phú Nha Trang", "Chợ Đầm Nha Trang",
      "Hòn Chồng", "Cam Ranh", "Tháp Chàm Phan Rang", "Mũi Né Phan Thiết", "Đồi cát bay",
      "Chợ đêm Đà Lạt", "Hồ Xuân Hương", "Chân núi Langbiang", "Đồi trà Bảo Lộc", "Buôn Ma Thuột cà phê",
      "Hồ Lắk Đắk Lắk", "Biển Hồ Pleiku", "Cầu treo Kon Tum", "Phong Nha Quảng Bình", "Biển Nhật Lệ Đồng Hới",
      "Cửa Tùng Quảng Trị", "Thiên Cầm Hà Tĩnh", "Cửa Lò Nghệ An", "Chợ Vinh", "Điện Bàn Quảng Nam",
      "Cầu Hai Thừa Thiên", "Chân núi Bà Nà", "Vĩ Dạ Huế", "Sa Huỳnh Quảng Ngãi", "An Nhơn Bình Định",
      "Dốc Lết Khánh Hòa", "Vịnh Vĩnh Hy", "La Gi Bình Thuận", "Di Linh Lâm Đồng", "Sầm Sơn Thanh Hóa",
    ],
  },
  {
    id: "nam", name: "Miền Nam", tagline: "Sài Gòn không ngủ, hẻm ẩm thực và bàn nhựa vỉa hè",
    specialtyDishIds: ["squid", "snail", "hotpot", "beef", "beer"],
    specialtyNames: ["Khô mực nướng", "Ốc xào me", "Lẩu Thái mini", "Bò nướng lá lốt", "Bia hơi"],
    backdrops: ["city", "market", "river", "sea", "garden", "port"],
    palettes: [
      { facade: "#a08b62", awning: "#7d9484", sky: "#0d1526", accent: "#f0a63c" },
      { facade: "#b89a6e", awning: "#c9743a", sky: "#101830", accent: "#3ecf6e" },
      { facade: "#9a8a70", awning: "#4a6b8a", sky: "#0c1428", accent: "#ff7a59" },
      { facade: "#c2a878", awning: "#8a4a5a", sky: "#0e1a2e", accent: "#ffd97a" },
    ],
    places: [
      "Chợ Bến Thành Sài Gòn", "Phố đi bộ Nguyễn Huệ", "Chợ Bình Tây Chợ Lớn", "Hẻm ẩm thực Quận 4", "Bờ kè Hoàng Sa",
      "Thảo Điền", "Phú Mỹ Hưng", "Chợ Bà Chiểu", "Chợ Hạnh Thông Gò Vấp", "Chợ Thủ Đức",
      "Thủ Dầu Một Bình Dương", "Lái Thiêu", "Dĩ An", "Biên Hòa Đồng Nai", "Long Thành",
      "Bãi Sau Vũng Tàu", "Bãi Trước Vũng Tàu", "Hồ Tràm", "Bến Côn Đảo", "Chân núi Bà Đen Tây Ninh",
      "Chợ Long Hoa", "Đồng Xoài Bình Phước", "Lộc Ninh", "Hồ Trị An", "Chợ Bà Rịa",
      "Phú Mỹ Bà Rịa", "Nhơn Trạch", "Vùng địa đạo Củ Chi", "Chợ Hóc Môn", "Biển Cần Giờ",
      "Nhà Bè", "Chợ Đệm Bình Chánh", "Chợ Tân Phú", "Cầu Ánh Sáng Quận 7", "Bến phà Quận 2",
      "Vùng Suối Tiên Thủ Đức", "Ga Sài Gòn", "Chợ Tân Định", "Phố Bùi Viện", "Hồ Con Rùa",
      "Công viên Lê Văn Tám", "Chợ Phạm Văn Hai", "Hàng Xanh Bình Thạnh", "Phan Xích Long Phú Nhuận", "Chợ Hòa Hưng Quận 10",
      "Phố thuốc Hải Thượng Lãn Ông", "Vùng Đầm Sen Quận 11", "Gò Dầu Tây Ninh", "Trảng Bàng", "Hồ Dầu Tiếng",
    ],
  },
  {
    id: "tay", name: "Miền Tây", tagline: "Sông nước, chợ nổi, vườn cây và lẩu mắm đậm đà",
    specialtyDishIds: ["lau-mam", "lau-phu-quoc", "snail", "chicken", "tea"],
    specialtyNames: ["Lẩu mắm Cần Thơ", "Lẩu hải sản Phú Quốc", "Ốc xào me", "Cánh gà nướng", "Trà đá"],
    backdrops: ["river", "garden", "island", "sea", "market", "port"],
    palettes: [
      { facade: "#b8a678", awning: "#5a8a4a", sky: "#0d1a24", accent: "#f0c93c" },
      { facade: "#a89868", awning: "#3e7a6e", sky: "#0c1826", accent: "#ff9a3c" },
      { facade: "#c8b488", awning: "#8a7a3a", sky: "#0e1c2a", accent: "#3ecf8a" },
      { facade: "#9a8c66", awning: "#6e5a8a", sky: "#0d1628", accent: "#ffd97a" },
    ],
    places: [
      "Bến Ninh Kiều Cần Thơ", "Chợ nổi Cái Răng", "Chợ Cần Thơ", "Vườn Phong Điền", "Bến tàu Mỹ Tho",
      "Chợ Mỹ Tho", "Cù lao Thới Sơn", "Chợ Bến Tre", "Cồn Phụng", "Mỏ Cày Bến Tre",
      "Ao Bà Om Trà Vinh", "Cầu Kè Trà Vinh", "Chợ Vĩnh Long", "Cù lao An Bình", "Làng hoa Sa Đéc",
      "Cao Lãnh Đồng Tháp", "Hồng Ngự", "Chợ Châu Đốc", "Chân núi Sam", "Tịnh Biên An Giang",
      "Chợ Long Xuyên", "Bến tàu Rạch Giá", "Biển Hà Tiên", "Dương Đông Phú Quốc", "Bãi Sao Phú Quốc",
      "Cảng An Thới", "Bến Hòn Thơm", "Kiên Lương", "Chợ Cà Mau", "Đất Mũi Cà Mau",
      "Năm Căn", "Rừng U Minh", "Chợ Bạc Liêu", "Vùng nhà công tử Bạc Liêu", "Chợ Sóc Trăng",
      "Mỹ Xuyên Sóc Trăng", "Vị Thanh Hậu Giang", "Chợ nổi Ngã Bảy", "Tân An Long An", "Bến Lức Long An",
      "Đức Hòa Long An", "Gò Công Tiền Giang", "Chợ nổi Cái Bè", "Châu Thành Bến Tre", "Giồng Trôm",
      "Biển Ba Tri", "Thạnh Phú Bến Tre", "Hòn Đất Kiên Giang", "U Minh Thượng", "Trần Văn Thời Cà Mau",
    ],
  },
];

function buildScenes(region: Region): Scene[] {
  return region.places.map((place, i) => {
    const specialtyIdx = i % region.specialtyDishIds.length;
    return {
      id: `${region.id}-${i + 1}`,
      regionId: region.id,
      index: i,
      name: `Quán Chú Ba — ${place}`,
      place,
      unlockLevel: i < 3 ? 1 : Math.min(99, 1 + Math.round(i * 1.95)),
      ambience: AMBIENCES[(i * 3 + region.id.length) % AMBIENCES.length] ?? AMBIENCES[0]!,
      weather: WEATHERS[(i * 5 + 1) % WEATHERS.length] ?? WEATHERS[0]!,
      timeOfDay: TIMES[i % TIMES.length] ?? TIMES[0]!,
      specialtyDishId: region.specialtyDishIds[specialtyIdx] ?? "squid",
      specialtyName: region.specialtyNames[specialtyIdx] ?? "Món đặc sản",
      eventFlavor: EVENTS[(i * 7 + 2) % EVENTS.length] ?? EVENTS[0]!,
      questHook: `Phục vụ khách tại ${place}, giới thiệu món ${region.specialtyNames[specialtyIdx] ?? "đặc sản"}`,
      questXp: 40 + i * 6,
      questMoney: 120 + i * 35,
      backdrop: region.backdrops[i % region.backdrops.length] ?? "city",
      palette: region.palettes[i % region.palettes.length] ?? region.palettes[0]!,
      signText: place,
    };
  });
}

export const SCENES: Scene[] = REGIONS.flatMap(buildScenes);
export const DEFAULT_REGION_ID: RegionId = "nam";
export const DEFAULT_SCENE_ID = "nam-4"; // Hẻm ẩm thực Quận 4 — quán gốc của chú Ba

export function sceneById(id: string | undefined): Scene {
  return SCENES.find((s) => s.id === id) ?? SCENES.find((s) => s.id === DEFAULT_SCENE_ID) ?? SCENES[0]!;
}
export function scenesByRegion(regionId: RegionId): Scene[] {
  return SCENES.filter((s) => s.regionId === regionId);
}
export function regionById(id: string | undefined): Region {
  return REGIONS.find((r) => r.id === id) ?? REGIONS[2]!;
}
