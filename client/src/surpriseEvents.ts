/**
 * Catalog 1.000 tình huống bất ngờ quanh quán: 10 nhóm × 100 tình huống.
 * Mỗi tình huống là một tổ hợp có cấu trúc (kịch bản lõi × nhân vật ×
 * biến tấu × địa điểm × mức độ × lựa chọn/kết quả), ID riêng SE-0001..SE-1000.
 * Nội dung hoàn toàn hư cấu trong game: va chạm giao thông chỉ ở mức nhẹ,
 * không thương tích nặng, không khuyến khích lái xe khi đã uống rượu bia;
 * scandal là tin đồn hư cấu, không nhắc người/thương hiệu thật.
 */

export type SurpriseCategoryId =
  | "traffic" | "argument" | "scandal" | "drunk" | "neighbor"
  | "weather" | "lost" | "romance" | "workmoney" | "positive";

export type SurpriseLocationId =
  | "table" | "sidewalk" | "intersection" | "grocery" | "vipdoor" | "market" | "street";

export type SurpriseAnimation =
  | "argue" | "traffic" | "crowd" | "help" | "celebrate" | "phone" | "search" | "weather";

export interface SurpriseEffects {
  /** Tiền quán (chủ) / ví khách (khách), nghìn đồng trong game. */
  moneyK: number;
  reputation: number;
  loyalty: number;
  civil: number;
  energy: number;
  xp: number;
  /** Giây kiên nhẫn cộng/trừ cho khách đang chờ (vai chủ quán). */
  patienceSec: number;
  /** Điểm an toàn khu phố (lưu trong nhật ký sự kiện). */
  safety: number;
  /** Điểm thân thiết khu phố (lưu trong nhật ký sự kiện). */
  relationship: number;
}

export interface SurpriseChoice {
  id: string;
  label: string;
  hint: string;
  roles: Array<"owner" | "guest">;
  outcome: string;
  effects: SurpriseEffects;
}

export interface SurpriseEvent {
  id: string;
  numericId: number;
  category: SurpriseCategoryId;
  categoryLabel: string;
  icon: string;
  title: string;
  description: string;
  locationId: SurpriseLocationId;
  locationLabel: string;
  distanceM: number;
  actors: string[];
  dialogue: Array<{ speaker: string; text: string }>;
  severity: 1 | 2 | 3 | 4 | 5;
  tone: "positive" | "neutral" | "tense";
  animation: SurpriseAnimation;
  durationSec: number;
  minLevel: number;
  regions: string[];
  times: string[];
  weathers: string[];
  safetyNote: string | null;
  choices: SurpriseChoice[];
}

const fx = (p: Partial<SurpriseEffects>): SurpriseEffects => ({
  moneyK: 0, reputation: 0, loyalty: 0, civil: 0, energy: 0, xp: 0,
  patienceSec: 0, safety: 0, relationship: 0, ...p,
});

interface Core {
  title: string;
  trigger: string;
  lineA: string;
  lineB: string;
  severity: number;
}
interface CategoryDef {
  id: SurpriseCategoryId;
  label: string;
  icon: string;
  tone: SurpriseEvent["tone"];
  animation: SurpriseAnimation;
  locations: SurpriseLocationId[];
  safetyNote: string | null;
  cores: Core[];
  actorPairs: Array<[string, string]>;
  twists: string[];
}

const LOCATIONS: Record<SurpriseLocationId, { label: string; distanceM: number }> = {
  table: { label: "Bàn trong quán", distanceM: 4 },
  sidewalk: { label: "Vỉa hè trước quán", distanceM: 9 },
  intersection: { label: "Ngã tư góc quán", distanceM: 18 },
  grocery: { label: "Tạp hoá Cô Sáu đối diện", distanceM: 14 },
  vipdoor: { label: "Cửa phòng VIP", distanceM: 7 },
  market: { label: "Chợ đầu hẻm", distanceM: 32 },
  street: { label: "Đường phố cạnh quán", distanceM: 22 },
};

const CATEGORIES: CategoryDef[] = [
  {
    id: "traffic", label: "Giao thông / va chạm nhẹ", icon: "🛵", tone: "tense",
    animation: "traffic", locations: ["intersection", "street", "sidewalk"],
    safetyNote: "Va chạm nhẹ, không ai bị thương nặng. Ưu tiên đưa xe vào lề, phân luồng và gọi hỗ trợ khi cần; ai đã uống rượu bia thì gọi xe/tài xế tỉnh táo.",
    cores: [
      { title: "Quệt gương chiếu hậu ở ngã tư", trigger: "hai xe máy đi chậm quệt nhẹ gương chiếu hậu, cả hai dừng lại giữa ngã tư", lineA: "Anh đi sát quá, gương xe em lệch rồi nè!", lineB: "Xin lỗi em, anh né ổ gà. Mình tấp vào lề xem kỹ nhé.", severity: 2 },
      { title: "Thùng hàng rơi giữa đường", trigger: "một thùng rau củ rơi khỏi xe chở hàng, lăn ra giữa làn đường trước quán", lineA: "Thùng hàng của anh rơi kìa, xe sau đang tới!", lineB: "Cảm ơn bạn, mình dừng xe nhặt ngay, nhờ mọi người ra hiệu giúp.", severity: 3 },
      { title: "Xe máy đổ nghiêng lúc dừng đèn", trigger: "một chiếc xe máy chống chân hụt, đổ nghiêng chậm rãi khi đang chờ đèn đỏ", lineA: "Xe nặng quá, mình dựng không nổi!", lineB: "Để mình phụ một tay, bạn tắt máy trước nhé.", severity: 2 },
      { title: "Xe giao hàng chắn lối vào quán", trigger: "xe giao hàng dừng chắn ngang lối vào, khách phải lách qua từng người", lineA: "Anh ơi, xe chắn hết lối khách vào quán rồi.", lineB: "Cho anh hai phút xuống hàng, anh dời xe sát lề ngay.", severity: 2 },
      { title: "Tắc đường vì xe quay đầu", trigger: "một chiếc ô tô quay đầu chậm khiến dòng xe trước quán ùn lại, còi xe vang lên", lineA: "Đường hẹp mà quay đầu kiểu này tắc hết rồi!", lineB: "Mọi người nhường nhau một chút, tôi quay xong ngay đây.", severity: 3 },
      { title: "Người đi bộ băng qua bất ngờ", trigger: "một người đi bộ bước xuống đường đúng lúc xe máy tới gần, xe phanh gấp và dừng kịp", lineA: "Trời ơi, suýt nữa thì đụng rồi!", lineB: "Xin lỗi, tôi mải nhìn điện thoại. Cảm ơn anh đã phanh kịp.", severity: 3 },
      { title: "Xe đạp chở hoa bị gió thổi nghiêng", trigger: "gió mạnh thổi nghiêng xe đạp chở hoa, mấy bó hoa rơi xuống vỉa hè", lineA: "Hoa của cô rơi hết rồi, để con nhặt phụ!", lineB: "Cảm ơn con, gió hôm nay dữ quá.", severity: 1 },
      { title: "Hai xe cùng nhường nhau rồi cùng đi", trigger: "hai xe ở ngã tư cùng nhường, rồi cùng rồ ga và phanh lại sát nhau trong gang tấc", lineA: "Anh nhường em đi trước đi!", lineB: "Thôi em đi trước, anh chờ cho chắc ăn.", severity: 2 },
      { title: "Nước đá đổ tràn ra đường", trigger: "thùng nước đá của xe giao đá bị nghiêng, đá viên tràn ra mặt đường trơn trượt", lineA: "Đá đổ đầy đường, xe qua dễ trượt lắm!", lineB: "Mình quét gọn ngay, nhờ bạn đứng ra hiệu xe chậm lại.", severity: 3 },
      { title: "Khách say định tự lái xe về", trigger: "một vị khách đã uống nhiều vẫn đòi tự lái xe máy về, bạn bè đang can ngăn", lineA: "Tao còn tỉnh, tự chạy về được!", lineB: "Không được đâu, để tao gọi xe cho mày, xe gửi lại quán mai lấy.", severity: 4 },
    ],
    actorPairs: [
      ["Anh shipper trẻ", "Chị nhân viên văn phòng"], ["Chú chở rau chợ sớm", "Anh lái xe máy"],
      ["Cô bán hoa dạo", "Bạn sinh viên"], ["Anh giao nước đá", "Chị chủ sạp trái cây"],
      ["Bác tài xế taxi", "Anh thanh niên đi xe máy"], ["Chị đi bộ qua đường", "Anh shipper công nghệ"],
      ["Chú bảo vệ khu phố", "Hai bạn trẻ đi xe máy"], ["Anh giao hàng tạp hoá", "Cô Sáu tạp hoá"],
      ["Nhóm bạn nhậu bàn bên", "Nhân viên quán"], ["Ông cụ đi xe đạp", "Chị bán hàng rong"],
    ],
    twists: [
      "đúng giờ khách vào quán đông nhất", "ngay dưới đèn giao thông vừa chuyển xanh",
      "làm mấy bàn ngoài vỉa hè quay đầu nhìn", "khiến dòng xe chậm lại cả một đoạn",
      "giữa lúc trời vừa tạnh mưa, đường còn trơn", "khi nhân viên đang bưng món ra bàn ngoài",
      "làm một chú chó giật mình chạy vòng quanh", "đúng lúc đoàn xe đạp thể thao đi ngang",
      "khiến người qua đường dừng lại xem", "ngay trước bảng hiệu quán đang sáng đèn",
    ],
  },
  {
    id: "argument", label: "Cãi nhau / hiểu lầm", icon: "🗣️", tone: "tense",
    animation: "argue", locations: ["table", "sidewalk", "grocery", "vipdoor"],
    safetyNote: "Giữ bình tĩnh, tách hai bên ra xa nhau và mời ngồi xuống nói chuyện; cần thiết thì gọi nhân viên/bảo vệ hỗ trợ.",
    cores: [
      { title: "Tranh nhau chiếc ghế trống", trigger: "hai nhóm khách cùng nhận chiếc ghế trống cuối cùng là của bàn mình", lineA: "Ghế này bàn tôi để dành từ nãy rồi!", lineB: "Tôi thấy ghế trống mới lấy, anh nói vậy sao được?", severity: 2 },
      { title: "Hiểu lầm tiền thối", trigger: "khách cho rằng nhân viên thối thiếu tiền, giọng bắt đầu lớn dần", lineA: "Tôi đưa tờ năm trăm, sao thối có nhiêu đây?", lineB: "Dạ để em kiểm tra lại hoá đơn ngay cho anh.", severity: 2 },
      { title: "Bàn bên hát karaoke quá to", trigger: "bàn bên mở loa hát lớn, bàn cạnh đó không nói chuyện được nên sang nhắc", lineA: "Hát vui thôi chứ mở to vậy ai chịu nổi!", lineB: "Xin lỗi anh, tụi em giảm âm lượng liền.", severity: 2 },
      { title: "Nhầm món của bàn khác", trigger: "nhân viên bưng nhầm món sang bàn bên, hai bàn cùng thắc mắc", lineA: "Món này tôi đâu có gọi!", lineB: "Ủa món của bàn tôi sao lại qua bên kia?", severity: 1 },
      { title: "Đậu xe chắn cửa nhà hàng xóm", trigger: "xe của khách quán đậu chắn nửa cửa nhà bên cạnh, chủ nhà ra nhắc", lineA: "Xe ai đậu chắn cửa nhà tôi vậy?", lineB: "Dạ xe của em, em dời ngay đây ạ.", severity: 2 },
      { title: "Tranh luận chuyện bóng đá", trigger: "hai bàn tranh luận đội bóng yêu thích, càng nói càng hăng", lineA: "Đội của anh đá vậy mà cũng bênh được!", lineB: "Thua thắng là chuyện thường, đừng nóng bạn ơi.", severity: 2 },
      { title: "Khách phàn nàn món ra chậm", trigger: "khách chờ món lâu nên lớn tiếng gọi nhân viên giữa quán", lineA: "Ngồi nửa tiếng rồi món đâu chưa thấy?", lineB: "Dạ bếp đang làm, em kiểm tra và báo anh ngay.", severity: 3 },
      { title: "Hiểu lầm qua tin nhắn nhóm", trigger: "một tin nhắn đùa trong nhóm bạn bị hiểu là nói xấu, hai người đối chất tại bàn", lineA: "Mày nhắn vậy là ý gì hả?", lineB: "Tao đùa thôi mà, để tao giải thích từ đầu.", severity: 2 },
      { title: "Giành nhau chỗ đậu xe", trigger: "hai người cùng nhắm một chỗ đậu xe trống trước quán", lineA: "Tôi tới trước, chỗ này của tôi!", lineB: "Anh tới trước nhưng tôi đã xi nhan vào rồi.", severity: 2 },
      { title: "Cãi nhau vì chia hoá đơn", trigger: "nhóm bạn tính tiền, một người cho rằng mình bị chia phần nhiều hơn", lineA: "Sao phần của tao lại nhiều nhất?", lineB: "Để tao tính lại từng món cho rõ ràng nè.", severity: 2 },
    ],
    actorPairs: [
      ["Anh khách bàn ngoài", "Chị khách bàn trong"], ["Nhóm bạn trẻ", "Bàn gia đình bên cạnh"],
      ["Chị khách quen", "Nhân viên phục vụ"], ["Anh thanh niên", "Chú hàng xóm cạnh quán"],
      ["Hai người bạn thân", "Bạn cùng bàn"], ["Anh cổ động viên", "Chị cổ động viên đội bạn"],
      ["Khách lần đầu ghé quán", "Linh nhân viên quán"], ["Anh shipper chờ đơn", "Chị bán tạp hoá"],
      ["Nhóm đồng nghiệp", "Bàn sinh nhật bên cạnh"], ["Chú Ba chủ quán", "Anh khách đang nóng"],
    ],
    twists: [
      "giữa lúc quán đang đông khách nhất", "làm mấy bàn xung quanh im lặng lắng nghe",
      "đúng lúc món ăn vừa được bưng ra", "khi trời bắt đầu mưa lất phất",
      "làm nhân viên phải chạy tới can ngăn", "giữa tiếng nhạc lo-fi đang phát",
      "đúng giờ cao điểm buổi tối", "làm người qua đường ngoái lại nhìn",
      "khi một bên đã uống vài ly", "ngay trước quầy tính tiền",
    ],
  },
  {
    id: "scandal", label: "Scandal / tin đồn hư cấu", icon: "📰", tone: "tense",
    animation: "phone", locations: ["table", "sidewalk", "vipdoor", "street"],
    safetyNote: "Tin đồn hư cấu trong game. Cách xử lý tốt: kiểm chứng, đính chính rõ ràng, không lan truyền thêm khi chưa rõ thật giả.",
    cores: [
      { title: "Clip viral quay nhầm quán", trigger: "một clip ngắn quay cảnh ồn ào ở quán khác bị gắn nhầm tên quán mình và lan truyền nhanh", lineA: "Quán này bị quay clip ồn ào nè mọi người!", lineB: "Khoan, bảng hiệu trong clip đâu phải quán mình.", severity: 4 },
      { title: "Đánh giá một sao vô lý", trigger: "một đánh giá một sao xuất hiện với nội dung không khớp trải nghiệm thật ở quán", lineA: "Quán bị đánh giá một sao, đọc nghe lạ lắm.", lineB: "Mình kiểm tra lại, hôm đó quán đâu có bán món này.", severity: 3 },
      { title: "Tin đồn quán sắp đóng cửa", trigger: "tin đồn quán sắp đóng cửa lan khắp khu phố, khách quen gọi điện hỏi thăm", lineA: "Nghe nói quán sắp đóng cửa hả chú?", lineB: "Không có đâu con, quán vẫn mở đều đều mà.", severity: 3 },
      { title: "Người giống người nổi tiếng ghé quán", trigger: "một vị khách có gương mặt giống người nổi tiếng khiến cả quán xì xào chụp hình", lineA: "Hình như người nổi tiếng ghé quán mình kìa!", lineB: "Mình chỉ là khách thường thôi, mọi người nhầm rồi.", severity: 2 },
      { title: "Quán đối thủ tung tin thất thiệt", trigger: "tin đồn thất thiệt về nguyên liệu của quán xuất hiện ngay sau khi quán bên cạnh khai trương", lineA: "Nghe nói nguyên liệu quán này không tươi đâu.", lineB: "Tin này từ đâu ra vậy, phải kiểm chứng chứ.", severity: 4 },
      { title: "Trang công thức bị thất lạc", trigger: "một trang sổ công thức của chú Ba bị thất lạc, cả quán lo sốt vó tìm kiếm", lineA: "Trang công thức nước chấm đâu mất rồi!", lineB: "Bình tĩnh, hôm qua mình còn để trong ngăn kéo mà.", severity: 3 },
      { title: "Ảnh cũ bị đăng lại gây hiểu lầm", trigger: "ảnh quán lúc đang sửa chữa năm ngoái bị đăng lại như thể quán đang xuống cấp", lineA: "Quán này nhìn cũ kỹ quá vậy?", lineB: "Ảnh này chụp từ năm ngoái lúc quán sửa chữa mà.", severity: 3 },
      { title: "Tranh cãi nhà cung cấp", trigger: "nhà cung cấp hải sản và quán tranh cãi về chất lượng lô hàng ngay trước cửa quán", lineA: "Lô này không đạt như đã thỏa thuận đâu anh.", lineB: "Để tôi kiểm tra lại cùng anh, mình giải quyết rõ ràng.", severity: 3 },
      { title: "Tin đồn tăng giá gấp đôi", trigger: "tin đồn quán sắp tăng giá gấp đôi khiến khách quen bàn tán xôn xao", lineA: "Nghe nói tuần sau quán tăng giá gấp đôi!", lineB: "Giá vẫn vậy thôi, ai tung tin này vậy trời.", severity: 2 },
      { title: "Livestream gây hiểu lầm", trigger: "một buổi livestream tại bàn bị cắt đoạn ngắn khiến người xem hiểu lầm không khí quán", lineA: "Đoạn clip cắt này nhìn quán ồn ào quá.", lineB: "Xem cả buổi mới thấy mọi người vui vẻ bình thường.", severity: 3 },
    ],
    actorPairs: [
      ["Khách quen lâu năm", "Nhân viên quán"], ["Bạn trẻ cầm điện thoại", "Chú Ba chủ quán"],
      ["Chị hàng xóm", "Linh nhân viên quán"], ["Anh khách bàn bên", "Nhóm bạn trẻ"],
      ["Nhà cung cấp hải sản", "Chú Ba chủ quán"], ["Cô Sáu tạp hoá", "Khách mua đồ"],
      ["Anh quản lý khu phố", "Nhân viên quán"], ["Nhóm đồng nghiệp", "Chị khách quen"],
      ["Bạn sinh viên", "Anh bảo vệ"], ["Chị bán vé số", "Khách ngồi vỉa hè"],
    ],
    twists: [
      "lan nhanh trong nhóm chat khu phố", "đúng lúc quán chuẩn bị đón đoàn khách đông",
      "làm điện thoại quán reo liên tục", "giữa buổi tối cuối tuần đông khách",
      "khiến khách mới chần chừ ngoài cửa", "làm nhân viên phải giải thích nhiều lần",
      "xuất hiện ngay sau một bài đăng khen quán", "khi chú Ba đang đi chợ chưa về",
      "làm mấy bàn trong quán bàn tán", "đúng ngày quán có chương trình khuyến mãi",
    ],
  },
  {
    id: "drunk", label: "Khách say / quậy nhẹ", icon: "🍺", tone: "tense",
    animation: "crowd", locations: ["table", "sidewalk", "vipdoor"],
    safetyNote: "Ưu tiên nước lọc, đồ ăn nhẹ, gọi bạn bè/người thân hoặc xe về; không để khách đã say tự lái xe.",
    cores: [
      { title: "Khách say hát vang giữa quán", trigger: "một vị khách đã ngà ngà say đứng dậy hát vang, cả quán quay lại nhìn", lineA: "Cho tôi hát một bài tặng cả quán!", lineB: "Anh ngồi xuống uống nước lọc đã, hát nhỏ thôi nhé.", severity: 2 },
      { title: "Khách say đòi gọi thêm liên tục", trigger: "khách đã say vẫn đòi gọi thêm bia, bạn bè can ngăn không được", lineA: "Thêm một thùng nữa đi, hôm nay vui mà!", lineB: "Đủ rồi bạn ơi, uống nước ăn chút gì đã.", severity: 3 },
      { title: "Khách say gục xuống bàn", trigger: "một vị khách gục xuống bàn ngủ, bạn bè lo lắng gọi mãi không tỉnh hẳn", lineA: "Nó ngủ gục rồi, gọi hoài không dậy.", lineB: "Để anh ấy nằm nghiêng nghỉ, mình gọi người nhà tới đón.", severity: 4 },
      { title: "Khách say làm đổ ly", trigger: "khách say vung tay làm đổ ly bia xuống bàn và sàn nhà", lineA: "Xin lỗi mọi người, tôi lỡ tay!", lineB: "Không sao, để em lau dọn và mang nước lọc cho anh.", severity: 1 },
      { title: "Khách say tranh cãi với bạn", trigger: "hai người bạn sau vài ly bắt đầu tranh cãi chuyện cũ, giọng ngày càng to", lineA: "Chuyện năm đó mày còn nhớ không?", lineB: "Thôi bỏ qua đi, hôm nay vui mà.", severity: 3 },
      { title: "Khách say đòi nhảy lên ghế", trigger: "khách say phấn khích định trèo lên ghế nhảy múa", lineA: "Nhạc hay quá, cho tôi nhảy một bài!", lineB: "Nguy hiểm lắm anh ơi, xuống đất nhảy cùng mọi người nè.", severity: 3 },
      { title: "Khách say quên đường về", trigger: "khách say không nhớ địa chỉ nhà, bạn bè cũng không ai biết rõ", lineA: "Nhà tôi ở đâu ấy nhỉ, đầu óc quay cuồng quá.", lineB: "Anh ngồi nghỉ uống nước, mình tìm số người thân trong điện thoại giúp.", severity: 3 },
      { title: "Khách say ôm loa karaoke", trigger: "khách say ôm chặt loa kẹo kéo không chịu buông mic", lineA: "Bài này nữa thôi, bài cuối cùng!", lineB: "Anh hát hay lắm, giờ nhường mic cho bàn khác nhé.", severity: 2 },
      { title: "Khách say khóc vì chuyện buồn", trigger: "một vị khách sau vài ly bỗng khóc vì chuyện công việc, bạn bè bối rối", lineA: "Tháng này tôi mệt mỏi quá mọi người ơi.", lineB: "Không sao đâu, tụi mình ở đây nghe bạn nói.", severity: 2 },
      { title: "Khách say đòi trả tiền cả quán", trigger: "khách say hào phóng đòi trả tiền cho tất cả các bàn trong quán", lineA: "Hôm nay tôi bao hết cả quán này!", lineB: "Anh vui là được rồi, mình tính tiền bàn mình thôi nhé.", severity: 2 },
    ],
    actorPairs: [
      ["Anh khách bàn trong", "Bạn cùng bàn"], ["Nhóm đồng nghiệp", "Nhân viên quán"],
      ["Chị khách quen", "Linh nhân viên quán"], ["Anh thanh niên", "Chú bảo vệ"],
      ["Nhóm bạn thân", "Bàn bên cạnh"], ["Anh khách VIP", "Nhân viên phòng VIP"],
      ["Chú khách lớn tuổi", "Con trai của chú"], ["Nhóm sinh viên", "Chị phục vụ"],
      ["Anh khách mới", "Chú Ba chủ quán"], ["Bạn nhậu lâu năm", "Nhóm bạn trẻ"],
    ],
    twists: [
      "giữa lúc quán đông nhất buổi tối", "làm cả khu vỉa hè chú ý",
      "đúng lúc nhạc đang lên cao trào", "khi bạn bè đã về gần hết",
      "làm nhân viên phải túc trực bên cạnh", "giữa tiệc sinh nhật của bàn bên",
      "đúng giờ quán sắp đóng cửa", "làm khách bàn bên vừa cười vừa lo",
      "khi trời bắt đầu đổ mưa", "ngay trước cửa phòng VIP",
    ],
  },
  {
    id: "neighbor", label: "Hàng xóm / phố phường", icon: "🏘️", tone: "neutral",
    animation: "crowd", locations: ["sidewalk", "grocery", "street", "market"],
    safetyNote: null,
    cores: [
      { title: "Hàng xóm nhắc chuyện tiếng ồn", trigger: "bác hàng xóm sang nhắc quán giảm tiếng ồn sau mười giờ tối", lineA: "Quán vui thì vui, nhưng khuya rồi giảm tiếng chút nhé.", lineB: "Dạ tụi con giảm loa và nhắc khách nói nhỏ ngay ạ.", severity: 2 },
      { title: "Chó nhà hàng xóm chạy vào quán", trigger: "chú chó nhỏ nhà bên cạnh chạy vào quán, quấn quýt xin ăn từng bàn", lineA: "Chó nhà ai lạc vào quán vậy?", lineB: "Chó nhà tôi đó, nó nghe mùi nướng là chạy sang.", severity: 1 },
      { title: "Cây trước quán đổ cành", trigger: "một cành cây trước quán gãy rơi xuống vỉa hè sau cơn gió mạnh", lineA: "Cành cây rơi chắn hết lối đi rồi!", lineB: "Mọi người tránh ra, mình dọn gọn ngay.", severity: 3 },
      { title: "Mất điện cả khu phố", trigger: "điện khu phố chập chờn rồi tắt hẳn, cả quán chìm trong ánh đèn pin", lineA: "Mất điện rồi, bếp than vẫn đỏ lửa chứ?", lineB: "Mọi người bình tĩnh, quán có đèn dự phòng đây.", severity: 3 },
      { title: "Nước tràn từ nhà bên cạnh", trigger: "ống nước nhà bên cạnh rò rỉ, nước tràn sang vỉa hè trước quán", lineA: "Nước tràn hết ra đường rồi anh ơi!", lineB: "Để tôi khóa van chính rồi gọi thợ sửa ngay.", severity: 3 },
      { title: "Hàng xóm gửi xe nhờ", trigger: "hàng xóm nhờ gửi xe trước quán vì nhà đang có khách đông", lineA: "Cho bác gửi nhờ chiếc xe trước quán một lát nhé.", lineB: "Dạ bác cứ để sát lề, con trông giúp cho.", severity: 1 },
      { title: "Trẻ con đá bóng trúng bảng hiệu", trigger: "quả bóng của mấy đứa trẻ bay trúng bảng hiệu quán, đèn chớp tắt", lineA: "Con xin lỗi chú, tụi con lỡ đá mạnh quá!", lineB: "Không sao, lần sau đá ở sân trống phía kia nhé.", severity: 1 },
      { title: "Bác tổ trưởng kiểm tra vệ sinh", trigger: "bác tổ trưởng khu phố ghé nhắc nhở vệ sinh vỉa hè quanh quán", lineA: "Quán nhớ giữ vỉa hè sạch, rác để đúng chỗ nhé.", lineB: "Dạ tụi con dọn dẹp mỗi tối, bác yên tâm ạ.", severity: 2 },
      { title: "Mèo hoang sinh con sau quán", trigger: "một con mèo hoang sinh đàn con nhỏ sau bếp quán", lineA: "Mèo mẹ sinh con sau bếp nè mọi người!", lineB: "Đừng động vào vội, để mình chuẩn bị thùng giấy và sữa.", severity: 1 },
      { title: "Hàng xóm mở tiệc mời cả phố", trigger: "nhà hàng xóm mở tiệc tân gia, mời cả khu phố và quán sang chung vui", lineA: "Tối nay nhà bác tân gia, quán sang chơi nhé!", lineB: "Dạ tụi con mang món signature qua góp vui ạ.", severity: 1 },
    ],
    actorPairs: [
      ["Bác hàng xóm", "Chú Ba chủ quán"], ["Chị chủ nhà bên cạnh", "Nhân viên quán"],
      ["Bác tổ trưởng khu phố", "Linh nhân viên quán"], ["Mấy đứa trẻ trong hẻm", "Anh bảo vệ"],
      ["Cô Sáu tạp hoá", "Chị hàng xóm"], ["Anh thợ điện khu phố", "Khách trong quán"],
      ["Bà cụ đầu hẻm", "Bạn sinh viên"], ["Anh chủ tiệm sửa xe", "Nhân viên quán"],
      ["Chị bán hàng rong", "Bác hàng xóm"], ["Nhóm thanh niên khu phố", "Chú Ba chủ quán"],
    ],
    twists: [
      "vào giờ quán bắt đầu đông khách", "làm cả khu phố xôn xao một lúc",
      "đúng lúc nhân viên đang dọn bàn", "giữa buổi tối cuối tuần",
      "khi khách quen đang ngồi kín vỉa hè", "làm mấy bàn phải dời chỗ",
      "đúng lúc trời vừa tối hẳn", "khi chú Ba đang đứng ở quầy",
      "làm người qua đường dừng lại phụ một tay", "ngay trước giờ đóng cửa",
    ],
  },
  {
    id: "weather", label: "Thời tiết / sự cố quán", icon: "🌦️", tone: "neutral",
    animation: "weather", locations: ["sidewalk", "table", "street", "market"],
    safetyNote: "Ưu tiên an toàn: che chắn đồ điện, dời khách vào chỗ khô ráo, không đứng dưới cây/bảng hiệu khi gió mạnh.",
    cores: [
      { title: "Mưa rào bất chợt", trigger: "cơn mưa rào đổ xuống bất ngờ, khách vỉa hè chạy vào trong quán tránh mưa", lineA: "Mưa lớn quá, chạy vào trong nhanh mọi người!", lineB: "Quán kéo mái che ra rồi, mọi người cứ ngồi yên nhé.", severity: 2 },
      { title: "Gió thổi bay thực đơn", trigger: "cơn gió mạnh thổi bay xấp thực đơn giấy ra khắp vỉa hè", lineA: "Thực đơn bay hết ra đường rồi!", lineB: "Mọi người phụ nhặt giúp em với ạ.", severity: 1 },
      { title: "Bếp than bốc khói nhiều", trigger: "than ẩm khiến bếp nướng bốc khói dày, khách bàn gần ho sặc sụa", lineA: "Khói nhiều quá, cay mắt quá trời!", lineB: "Dạ em đổi than khô và dời quạt hút khói ngay.", severity: 2 },
      { title: "Tủ lạnh kêu lạ giữa ca", trigger: "tủ lạnh đựng hải sản phát tiếng kêu lạ và nhiệt độ bắt đầu tăng", lineA: "Tủ lạnh kêu vậy là sắp hỏng rồi đó.", lineB: "Mình chuyển hải sản sang thùng đá và gọi thợ ngay.", severity: 3 },
      { title: "Nắng nóng khách xin thêm đá", trigger: "trời nóng hầm hập, khách các bàn cùng xin thêm đá và nước lọc", lineA: "Nóng quá, cho bàn tôi thêm đá với!", lineB: "Dạ đá và nước lọc đang mang ra ngay ạ.", severity: 1 },
      { title: "Mái che bị dột", trigger: "mái che quán bị dột đúng trên một bàn khách đang ăn", lineA: "Nước nhỏ xuống bàn tôi rồi nè!", lineB: "Xin lỗi anh, em dời bàn vào trong và che tạm ngay.", severity: 2 },
      { title: "Đèn trang trí chập chờn", trigger: "dây đèn trang trí trước quán chớp tắt liên tục như đèn sân khấu", lineA: "Đèn quán hôm nay nhảy như vũ trường vậy?", lineB: "Dây đèn bị lỏng, em kiểm tra và sửa ngay.", severity: 1 },
      { title: "Sương mù dày buổi tối", trigger: "sương mù bất ngờ dày đặc, đường phố trước quán mờ ảo khó nhìn", lineA: "Sương dày quá, chạy xe phải cẩn thận.", lineB: "Quán bật thêm đèn trước cửa cho dễ nhìn đường nhé.", severity: 2 },
      { title: "Bình gas sắp hết giữa ca", trigger: "bình gas bếp chính sắp hết đúng lúc nhiều đơn đang chờ", lineA: "Lửa yếu dần rồi, gas sắp hết!", lineB: "Chuyển sang bếp than dự phòng, mình gọi gas ngay.", severity: 3 },
      { title: "Cầu chì nhảy mất điện bếp", trigger: "cầu chì khu bếp nhảy, bếp điện tắt giữa lúc đang nấu dở", lineA: "Bếp tắt hết rồi, món đang nấu dở!", lineB: "Bình tĩnh, mình bật lại cầu chì và chuyển món sang bếp than.", severity: 3 },
    ],
    actorPairs: [
      ["Khách bàn vỉa hè", "Nhân viên quán"], ["Chú Ba chủ quán", "Anh thợ sửa điện"],
      ["Linh nhân viên quán", "Khách quen"], ["Anh đầu bếp", "Nhân viên phụ bếp"],
      ["Chị khách bàn trong", "Nhân viên phục vụ"], ["Nhóm bạn trẻ", "Chú bảo vệ"],
      ["Cô Sáu tạp hoá", "Nhân viên quán"], ["Anh giao gas", "Chú Ba chủ quán"],
      ["Bàn gia đình", "Linh nhân viên quán"], ["Anh shipper chờ đơn", "Khách trong quán"],
    ],
    twists: [
      "giữa ca tối đông khách nhất", "đúng lúc nhiều món đang trên bếp",
      "làm khách phải dời bàn liên tục", "khi nhân viên đang thiếu người",
      "giữa buổi tối cuối tuần", "làm cả quán nhốn nháo một lúc",
      "đúng giờ khách đặt tiệc đông", "khi trời vừa chuyển gió",
      "làm người qua đường ghé vào trú tạm", "ngay trước giờ cao điểm",
    ],
  },
  {
    id: "lost", label: "Mất đồ / nhặt đồ", icon: "🔎", tone: "neutral",
    animation: "search", locations: ["table", "sidewalk", "grocery", "vipdoor", "street"],
    safetyNote: null,
    cores: [
      { title: "Khách để quên điện thoại", trigger: "một chiếc điện thoại bị để quên trên bàn, màn hình sáng lên liên tục", lineA: "Ai để quên điện thoại trên bàn này vậy?", lineB: "Để quán giữ và chờ chủ nhân gọi tới nhé.", severity: 2 },
      { title: "Ví tiền rơi dưới ghế", trigger: "một chiếc ví rơi dưới ghế bàn ngoài, nhân viên nhặt được khi dọn bàn", lineA: "Có ví tiền rơi dưới ghế nè mọi người!", lineB: "Mình kiểm tra giấy tờ để tìm chủ nhân trả lại.", severity: 2 },
      { title: "Chìa khóa xe không rõ của ai", trigger: "chùm chìa khóa xe nằm trên quầy tính tiền không ai nhận", lineA: "Chìa khóa này của khách nào vậy?", lineB: "Quán thông báo trong quán, ai mất thì tới nhận nhé.", severity: 1 },
      { title: "Khách báo mất túi xách", trigger: "khách hoảng hốt báo túi xách biến mất khỏi ghế bên cạnh", lineA: "Túi của tôi đâu mất rồi!", lineB: "Chị bình tĩnh, mình kiểm tra camera và tìm quanh bàn ngay.", severity: 3 },
      { title: "Nhặt được tiền lẻ trên vỉa hè", trigger: "nhân viên nhặt được mấy tờ tiền lẻ rơi trên vỉa hè trước quán", lineA: "Tiền ai rơi trước quán vậy nè?", lineB: "Để vào hộp đồ thất lạc, ai tới hỏi thì trả lại.", severity: 1 },
      { title: "Trẻ con lạc khỏi bàn gia đình", trigger: "một bé nhỏ đi lạc khỏi bàn gia đình, đứng khóc gần quầy", lineA: "Bé ơi, ba mẹ bé ngồi bàn nào vậy?", lineB: "Mình thông báo trong quán để gia đình tới đón bé.", severity: 3 },
      { title: "Áo khoác bỏ quên sau ghế", trigger: "chiếc áo khoác đẹp bị bỏ quên sau ghế bàn VIP", lineA: "Áo này của khách phòng VIP để quên rồi.", lineB: "Quán giặt sạch, cất tủ đồ thất lạc chờ khách quay lại.", severity: 1 },
      { title: "Thẻ ngân hàng rơi ở quầy", trigger: "một thẻ ngân hàng rơi ngay quầy tính tiền", lineA: "Thẻ của ai rơi ở quầy vậy?", lineB: "Mình niêm phong cất két, chờ chủ thẻ tới nhận.", severity: 2 },
      { title: "Khách nhầm xe giống hệt nhau", trigger: "hai chiếc xe máy giống hệt nhau đậu cạnh nhau, khách mở nhầm xe", lineA: "Ủa sao chìa khóa không mở được xe mình?", lineB: "Xe của anh là chiếc bên cạnh, giống nhau quá mà.", severity: 1 },
      { title: "Đồ chơi của bé bị thất lạc", trigger: "bé con khóc vì mất con gấu bông yêu thích trong quán", lineA: "Gấu bông của con đâu rồi mẹ ơi!", lineB: "Để cô chú tìm quanh quán giúp con nhé.", severity: 1 },
    ],
    actorPairs: [
      ["Nhân viên dọn bàn", "Chú Ba chủ quán"], ["Chị khách bàn trong", "Linh nhân viên quán"],
      ["Anh bảo vệ", "Khách vừa ra về"], ["Bàn gia đình", "Nhân viên phục vụ"],
      ["Cô Sáu tạp hoá", "Khách mua đồ"], ["Anh khách VIP", "Nhân viên phòng VIP"],
      ["Bạn sinh viên", "Chị thu ngân"], ["Bác khách lớn tuổi", "Nhân viên quán"],
      ["Nhóm bạn trẻ", "Chú bảo vệ"], ["Chị khách quen", "Linh nhân viên quán"],
    ],
    twists: [
      "giữa lúc quán đang đông khách", "đúng lúc khách chuẩn bị ra về",
      "làm nhân viên phải tìm khắp quán", "khi trời vừa đổ mưa",
      "giữa tiệc sinh nhật đông người", "đúng giờ cao điểm buổi tối",
      "làm cả bàn xúm lại tìm phụ", "khi quán sắp đóng cửa",
      "ngay trước quầy tính tiền", "làm người qua đường cũng phụ tìm",
    ],
  },
  {
    id: "romance", label: "Tình cảm / ghen tuông nhẹ", icon: "💛", tone: "neutral",
    animation: "crowd", locations: ["table", "vipdoor", "sidewalk"],
    safetyNote: null,
    cores: [
      { title: "Màn cầu hôn bất ngờ", trigger: "một vị khách quỳ xuống cầu hôn bạn gái ngay giữa quán, cả quán vỗ tay", lineA: "Em đồng ý làm vợ anh nhé?", lineB: "Em đồng ý! Cả quán chứng kiến cho tụi mình nha.", severity: 1 },
      { title: "Ghen vì nhân viên phục vụ", trigger: "một vị khách ghen tuông vì bạn gái cười nói với nhân viên phục vụ", lineA: "Sao em cười với anh phục vụ hoài vậy?", lineB: "Anh ấy chỉ giới thiệu món thôi mà, anh ghen vô lý quá.", severity: 2 },
      { title: "Người yêu cũ tình cờ gặp lại", trigger: "hai người yêu cũ tình cờ ngồi hai bàn cạnh nhau, không khí ngượng ngùng", lineA: "Lâu rồi không gặp, em vẫn khỏe chứ?", lineB: "Em khỏe, quán này vẫn ngon như ngày xưa.", severity: 2 },
      { title: "Tỏ tình qua món ăn", trigger: "một bạn trẻ nhờ quán viết lời tỏ tình lên đĩa món ăn tặng người thương", lineA: "Nhờ quán viết giúp mình dòng chữ này lên đĩa nhé.", lineB: "Dạ quán chuẩn bị ngay, chúc bạn thành công!", severity: 1 },
      { title: "Cãi nhau vì xem điện thoại", trigger: "cặp đôi cãi nhau vì một người cứ xem điện thoại suốt bữa ăn", lineA: "Đi ăn với em mà anh xem điện thoại hoài!", lineB: "Xin lỗi em, anh tắt điện thoại ngay đây.", severity: 2 },
      { title: "Kỷ niệm ngày cưới tại quán", trigger: "cặp vợ chồng lớn tuổi kỷ niệm bốn mươi năm ngày cưới tại bàn quen", lineA: "Bốn mươi năm trước tụi bác cũng ăn ở quán này.", lineB: "Chúc hai bác luôn hạnh phúc, quán tặng món tráng miệng ạ.", severity: 1 },
      { title: "Hiểu lầm tin nhắn người thứ ba", trigger: "tin nhắn của đồng nghiệp bị hiểu lầm là người thứ ba, cặp đôi căng thẳng", lineA: "Tin nhắn này là sao, anh giải thích đi!", lineB: "Đồng nghiệp nhắn chuyện công việc thôi, em xem kỹ nè.", severity: 3 },
      { title: "Bạn thân giới thiệu người yêu mới", trigger: "một vị khách giới thiệu người yêu mới với nhóm bạn thân tại quán", lineA: "Giới thiệu với mọi người, đây là người yêu mình.", lineB: "Chào bạn, ngồi xuống ăn cùng tụi mình nhé!", severity: 1 },
      { title: "Giận dỗi vì quên ngày kỷ niệm", trigger: "một vị khách giận vì người yêu quên ngày kỷ niệm của hai người", lineA: "Anh quên hôm nay là ngày gì rồi đúng không?", lineB: "Anh nhớ mà, quà của em đây, đừng giận nữa nhé.", severity: 2 },
      { title: "Cặp đôi làm lành sau tranh cãi", trigger: "cặp đôi vừa tranh cãi xong bỗng làm lành, ôm nhau giữa tiếng vỗ tay của bàn bên", lineA: "Thôi mình đừng giận nhau nữa nhé.", lineB: "Ừ, ăn món này đi, món em thích nhất đó.", severity: 1 },
    ],
    actorPairs: [
      ["Cặp đôi trẻ", "Nhân viên quán"], ["Anh khách bàn trong", "Bạn gái của anh"],
      ["Chị khách quen", "Người yêu cũ"], ["Cặp vợ chồng lớn tuổi", "Chú Ba chủ quán"],
      ["Nhóm bạn thân", "Cặp đôi mới quen"], ["Anh khách VIP", "Bạn gái của anh"],
      ["Bạn sinh viên", "Người thương của bạn"], ["Chị nhân viên văn phòng", "Bạn trai của chị"],
      ["Cặp đôi bàn vỉa hè", "Linh nhân viên quán"], ["Anh thanh niên", "Nhóm bạn cùng bàn"],
    ],
    twists: [
      "giữa ánh đèn vàng ấm cúng của quán", "làm các bàn xung quanh vỗ tay chúc mừng",
      "đúng lúc món signature vừa được bưng ra", "khi nhạc lo-fi đang phát bài tình ca",
      "giữa buổi tối cuối tuần đông khách", "làm nhân viên phải chuẩn bị bất ngờ phụ",
      "đúng ngày lễ tình nhân", "khi trời mưa nhẹ ngoài vỉa hè",
      "làm cả quán xôn xao bàn tán vui vẻ", "ngay tại bàn quen sát cửa sổ",
    ],
  },
  {
    id: "workmoney", label: "Công việc / tiền bạc", icon: "💼", tone: "neutral",
    animation: "phone", locations: ["table", "market", "grocery", "street"],
    safetyNote: null,
    cores: [
      { title: "Khách nhận tin thăng chức", trigger: "một vị khách nhận điện thoại báo thăng chức, cả bàn reo hò chúc mừng", lineA: "Tôi được thăng chức rồi mọi người ơi!", lineB: "Chúc mừng anh, hôm nay quán tặng thêm món nhé!", severity: 1 },
      { title: "Khách buồn vì mất việc", trigger: "một vị khách vừa mất việc ngồi lặng lẽ một mình góc quán", lineA: "Tháng này tôi mất việc rồi, buồn quá.", lineB: "Ăn chút gì đi bạn, quán quen luôn ở đây nghe bạn nói.", severity: 2 },
      { title: "Nhà cung cấp báo tăng giá", trigger: "nhà cung cấp gọi báo giá nguyên liệu tăng, chú Ba trầm ngâm tính toán", lineA: "Giá hải sản tuần này tăng nữa rồi chú Ba.", lineB: "Để chú tính lại menu, vẫn giữ giá cho khách quen.", severity: 3 },
      { title: "Khách xin ghi sổ nợ", trigger: "khách quen xin ghi sổ nợ vì ví tiền để quên ở nhà", lineA: "Chú cho con ghi sổ hôm nay, mai con trả nhé.", lineB: "Khách quen mà, cứ ăn ngon, mai ghé trả cũng được.", severity: 1 },
      { title: "Nhân viên xin ứng lương", trigger: "nhân viên quán xin ứng lương vì việc gia đình đột xuất", lineA: "Chú cho con ứng trước một phần lương được không ạ?", lineB: "Được chứ, việc nhà quan trọng, con cứ yên tâm.", severity: 2 },
      { title: "Đối tác đề nghị mở chi nhánh", trigger: "một đối tác ghé quán đề nghị hợp tác mở chi nhánh mới", lineA: "Quán mình đông khách vậy, mở thêm chi nhánh đi chú.", lineB: "Để chú suy nghĩ kỹ, chất lượng phải giữ như quán gốc.", severity: 2 },
      { title: "Khách trúng thưởng nhỏ", trigger: "khách cào thẻ trúng thưởng nhỏ của chương trình khuyến mãi khu phố", lineA: "Tôi trúng thưởng rồi nè mọi người!", lineB: "Chúc mừng anh, hôm nay đúng là ngày may mắn.", severity: 1 },
      { title: "Shipper bị khách bom hàng", trigger: "anh shipper bị khách hủy đơn giữa chừng, đứng buồn trước quán", lineA: "Đơn này bị hủy rồi, công cốc cả buổi.", lineB: "Vào quán uống nước nghỉ chút đi anh, để quán hỗ trợ phần nào.", severity: 2 },
      { title: "Tiểu thương chợ mời hợp tác", trigger: "tiểu thương chợ đầu hẻm mời quán nhập hàng dài hạn giá tốt", lineA: "Quán nhập hàng của em dài hạn, em để giá tốt nhất.", lineB: "Để chú xem chất lượng vài buổi rồi quyết định nhé.", severity: 1 },
      { title: "Khách hỏi việc làm thêm", trigger: "một bạn sinh viên hỏi quán có tuyển nhân viên làm thêm buổi tối không", lineA: "Quán mình có tuyển phục vụ buổi tối không ạ?", lineB: "Có đó em, vào gặp chú Ba trao đổi nhé.", severity: 1 },
    ],
    actorPairs: [
      ["Anh nhân viên văn phòng", "Nhóm đồng nghiệp"], ["Chị khách quen", "Linh nhân viên quán"],
      ["Nhà cung cấp nguyên liệu", "Chú Ba chủ quán"], ["Bạn sinh viên", "Chú Ba chủ quán"],
      ["Anh shipper", "Nhân viên quán"], ["Tiểu thương chợ", "Chú Ba chủ quán"],
      ["Nhân viên phục vụ", "Chú Ba chủ quán"], ["Đối tác kinh doanh", "Chú Ba chủ quán"],
      ["Khách quen lâu năm", "Chị thu ngân"], ["Nhóm bạn trẻ khởi nghiệp", "Khách bàn bên"],
    ],
    twists: [
      "giữa ca tối đông khách", "đúng lúc quán đang tính sổ cuối ngày",
      "làm cả bàn cùng chia sẻ câu chuyện", "khi chú Ba đang đi chợ về",
      "giữa buổi tối cuối tuần", "làm nhân viên quán cùng bàn bạc",
      "đúng ngày quán đông đoàn khách đặt trước", "khi trời vừa tạnh mưa",
      "làm khách quen xung quanh góp ý kiến", "ngay tại quầy tính tiền",
    ],
  },
  {
    id: "positive", label: "Sự kiện vui / bất ngờ tốt", icon: "🎉", tone: "positive",
    animation: "celebrate", locations: ["table", "sidewalk", "vipdoor", "street"],
    safetyNote: null,
    cores: [
      { title: "Sinh nhật bất ngờ cho khách quen", trigger: "nhóm bạn bí mật tổ chức sinh nhật bất ngờ cho khách quen ngay tại bàn", lineA: "Chúc mừng sinh nhật! Bất ngờ chưa?", lineB: "Trời ơi, cảm ơn mọi người nhiều lắm!", severity: 1 },
      { title: "Đoàn khách du lịch ghé quán", trigger: "đoàn khách du lịch nước ngoài ghé quán, thích thú chụp hình món ăn Việt", lineA: "Món này ngon quá, cho tôi chụp hình nhé!", lineB: "Cảm ơn bạn, quán tặng thêm trà đá mát lạnh nè.", severity: 1 },
      { title: "Nghệ sĩ đường phố biểu diễn", trigger: "nhóm nghệ sĩ đường phố biểu diễn nhạc acoustic trước quán, khách vỗ tay theo", lineA: "Bài này tặng cả quán mình nhé!", lineB: "Hay quá, mọi người vỗ tay cổ vũ nào!", severity: 1 },
      { title: "Khách cũ quay lại sau nhiều năm", trigger: "vị khách cũ xa quê nhiều năm quay lại quán, chú Ba nhận ra ngay", lineA: "Chú Ba còn nhớ con không, mười năm rồi đó!", lineB: "Nhớ chứ, bàn quen của con vẫn ở góc kia kìa.", severity: 1 },
      { title: "Quán được khen trên mạng", trigger: "bài viết khen quán lan truyền, khách mới kéo tới đông hơn hẳn", lineA: "Quán mình được khen khắp mạng xã hội kìa!", lineB: "Cảm ơn khách quen đã ủng hộ quán bao năm nay.", severity: 1 },
      { title: "Em bé lần đầu ăn món quán", trigger: "gia đình đưa em bé lần đầu tới quán, bé thích thú với món đậu phộng rang", lineA: "Bé nhà mình mê món đậu phộng của quán luôn!", lineB: "Quán tặng bé thêm phần nhỏ mang về nhé.", severity: 1 },
      { title: "Nhóm bạn họp lớp sau mười năm", trigger: "nhóm bạn học cũ họp lớp tại quán sau mười năm xa cách", lineA: "Mười năm rồi mới gặp lại đông đủ vậy nè!", lineB: "Quán này chứng kiến bao kỷ niệm của tụi mình đó.", severity: 1 },
      { title: "Khách tặng quán bức tranh", trigger: "một họa sĩ khách quen tặng quán bức tranh vẽ góc quán vỉa hè", lineA: "Em vẽ tặng quán bức tranh này, treo ở quầy nhé.", lineB: "Đẹp quá, cảm ơn em, quán treo ngay vị trí đẹp nhất.", severity: 1 },
      { title: "Cầu vồng sau mưa trước quán", trigger: "sau cơn mưa, cầu vồng hiện rõ trên bầu trời trước quán, khách thi nhau chụp hình", lineA: "Cầu vồng đẹp quá mọi người ơi!", lineB: "Chụp hình lưu niệm với quán luôn nè!", severity: 1 },
      { title: "Khách quen giúp đỡ người lạ", trigger: "khách quen của quán giúp một người lạ sửa xe hỏng ngay trước cửa quán", lineA: "Xe anh hỏng gì vậy, để tôi xem giúp.", lineB: "Cảm ơn anh nhiều, may mà gặp người tốt như anh.", severity: 1 },
    ],
    actorPairs: [
      ["Nhóm bạn thân", "Khách quen của quán"], ["Đoàn khách du lịch", "Nhân viên quán"],
      ["Nghệ sĩ đường phố", "Khách vỉa hè"], ["Vị khách xa quê", "Chú Ba chủ quán"],
      ["Gia đình trẻ", "Linh nhân viên quán"], ["Nhóm bạn học cũ", "Nhân viên phục vụ"],
      ["Họa sĩ khách quen", "Chú Ba chủ quán"], ["Khách bàn ngoài", "Người qua đường"],
      ["Nhóm đồng nghiệp", "Chị khách quen"], ["Bàn sinh nhật", "Cả quán"],
    ],
    twists: [
      "giữa ánh đèn vàng ấm áp của quán", "làm cả khu phố vui lây",
      "đúng buổi tối cuối tuần đông khách", "khi nhạc lo-fi đang phát bài quen thuộc",
      "làm khách các bàn cùng vỗ tay", "giữa lúc món signature vừa ra lò",
      "đúng ngày quán kỷ niệm mở cửa", "khi trời vừa tạnh mưa, không khí mát lành",
      "làm nhân viên quán cười không ngớt", "ngay tại bàn quen sát vỉa hè",
    ],
  },
];

const REGIONS = ["Bắc", "Trung", "Nam", "Miền Tây"];
const TIMES = ["Chiều", "Tối sớm", "Tối đông khách", "Khuya"];
const WEATHERS = ["Trời quang", "Mưa nhẹ", "Nắng nóng", "Gió mát", "Sau cơn mưa"];

function choicesFor(cat: CategoryDef, severity: number, variant: number): SurpriseChoice[] {
  const s = severity;
  const cost = 10 + s * 10 + (variant % 3) * 5;
  const common: SurpriseChoice[] = [
    {
      id: "watch", label: "Đứng xem, không can thiệp", hint: "Quan sát từ xa, để mọi việc tự lắng",
      roles: ["owner", "guest"],
      outcome: "Bạn đứng xem từ xa. Mọi việc dần lắng xuống, không khí quán trở lại bình thường.",
      effects: fx({ patienceSec: -2 * s }),
    },
    {
      id: "ignore", label: "Bỏ qua, tiếp tục việc của mình", hint: "Không để tình huống làm gián đoạn",
      roles: ["owner", "guest"],
      outcome: "Bạn bỏ qua tình huống và tập trung vào việc của mình. Chuyện bên ngoài tự kết thúc sau ít phút.",
      effects: fx({ reputation: cat.tone === "tense" ? -1 : 0, patienceSec: -3 * s }),
    },
  ];
  const byCategory: Record<SurpriseCategoryId, SurpriseChoice[]> = {
    traffic: [
      { id: "direct", label: "Ra phân luồng, đưa xe vào lề", hint: "Giúp giao thông thông thoáng, an toàn cho mọi người", roles: ["owner", "guest"],
        outcome: "Bạn ra hiệu cho xe đi chậm, giúp đưa phương tiện vào lề và nhặt gọn đồ rơi. Đường thông thoáng trở lại, mọi người cảm ơn rối rít.",
        effects: fx({ reputation: 2, civil: 2, safety: 3, relationship: 2, xp: 12, energy: -3 }) },
      { id: "call-help", label: "Gọi bảo vệ/cảnh sát giao thông hỗ trợ", hint: "Phù hợp khi đường tắc hoặc cần phân luồng chính thức", roles: ["owner", "guest"],
        outcome: "Lực lượng hỗ trợ tới phân luồng, tình huống được xử lý gọn gàng và an toàn.",
        effects: fx({ reputation: 1, civil: 2, safety: 4, xp: 8 }) },
      { id: "water", label: "Mang nước lọc, mời vào quán nghỉ", hint: "Chăm sóc người liên quan, gọi xe/tài xế tỉnh táo nếu đã uống", roles: ["owner", "guest"],
        outcome: "Bạn mang nước lọc mời mọi người vào quán nghỉ ngơi, đồng thời gọi xe cho ai đã uống rượu bia. Không ai tự lái xe khi chưa tỉnh táo.",
        effects: fx({ reputation: 2, civil: 3, safety: 3, loyalty: 2, moneyK: -10, xp: 10 }) },
      { id: "compensate", label: "Hỗ trợ chi phí sửa chữa nhỏ", hint: `Chi khoảng ${cost}k tiền quán/ví để mọi việc êm đẹp`, roles: ["owner"],
        outcome: `Quán hỗ trợ ${cost}k chi phí sửa chữa nhỏ, hai bên bắt tay vui vẻ và đường phố trở lại bình thường.`,
        effects: fx({ moneyK: -cost, reputation: 3, relationship: 3, safety: 2, xp: 10 }) },
    ],
    argument: [
      { id: "mediate", label: "Đứng ra hòa giải", hint: "Tách hai bên, lắng nghe và tìm điểm chung", roles: ["owner", "guest"],
        outcome: "Bạn nhẹ nhàng tách hai bên, lắng nghe từng người và giúp họ hiểu lầm được gỡ bỏ. Hai bên bắt tay làm hòa.",
        effects: fx({ reputation: 2, civil: 2, relationship: 3, xp: 12, energy: -3, patienceSec: 4 }) },
      { id: "invite", label: "Mời vào bàn riêng, tặng trà đá", hint: "Hạ nhiệt bằng không gian riêng và đồ uống mát", roles: ["owner", "guest"],
        outcome: "Hai bên được mời ngồi bàn riêng với trà đá mát lạnh, câu chuyện dần dịu xuống và kết thúc êm đẹp.",
        effects: fx({ reputation: 2, civil: 1, relationship: 2, moneyK: -10, xp: 10, patienceSec: 3 }) },
      { id: "call-staff", label: "Gọi nhân viên/bảo vệ hỗ trợ", hint: "Để đội ngũ quán xử lý chuyên nghiệp", roles: ["owner", "guest"],
        outcome: "Nhân viên và bảo vệ tới hỗ trợ, tình huống được giải quyết trật tự, khách xung quanh yên tâm ăn uống tiếp.",
        effects: fx({ reputation: 1, safety: 3, xp: 8, patienceSec: 2 }) },
      { id: "compensate", label: "Tặng món/ giảm hoá đơn để xoa dịu", hint: `Chi khoảng ${cost}k để khách vui vẻ trở lại`, roles: ["owner"],
        outcome: `Quán tặng món và giảm hoá đơn ${cost}k, khách nguôi giận và còn khen quán xử lý khéo.`,
        effects: fx({ moneyK: -cost, reputation: 3, loyalty: 3, xp: 10, patienceSec: 5 }) },
    ],
    scandal: [
      { id: "investigate", label: "Kiểm chứng thông tin trước", hint: "Đối chiếu hình ảnh, thời gian, hoá đơn và camera", roles: ["owner", "guest"],
        outcome: "Bạn kiểm chứng kỹ và phát hiện thông tin sai lệch. Bằng chứng rõ ràng giúp mọi người hiểu đúng sự thật.",
        effects: fx({ reputation: 3, civil: 1, xp: 14, energy: -3 }) },
      { id: "clarify", label: "Đăng đính chính rõ ràng", hint: "Nói đúng sự thật, lịch sự, không công kích ai", roles: ["owner"],
        outcome: "Quán đăng đính chính rõ ràng kèm hình ảnh thật. Khách quen vào bênh vực, tin đồn dần lắng xuống.",
        effects: fx({ reputation: 4, loyalty: 3, xp: 14, moneyK: -10 }) },
      { id: "apologize", label: "Xin lỗi và khắc phục nếu quán có phần lỗi", hint: "Thẳng thắn nhận phần trách nhiệm của mình", roles: ["owner"],
        outcome: "Quán thẳng thắn xin lỗi phần việc chưa tốt và cam kết khắc phục. Sự chân thành khiến khách càng tin tưởng.",
        effects: fx({ reputation: 3, loyalty: 4, moneyK: -cost, xp: 12 }) },
      { id: "report", label: "Báo cáo nội dung sai sự thật", hint: "Gửi báo cáo kèm bằng chứng cho nền tảng/khu phố", roles: ["owner", "guest"],
        outcome: "Nội dung sai sự thật được báo cáo kèm bằng chứng và gỡ bỏ. Khu phố yên tâm trở lại.",
        effects: fx({ reputation: 2, safety: 2, xp: 10 }) },
    ],
    drunk: [
      { id: "water-food", label: "Mang nước lọc và đồ ăn nhẹ", hint: "Giúp khách tỉnh táo dần, dừng đồ có cồn", roles: ["owner", "guest"],
        outcome: "Khách được uống nước lọc, ăn chút đồ nhẹ và dần tỉnh táo. Bạn bè cảm ơn quán đã chăm sóc chu đáo.",
        effects: fx({ reputation: 2, civil: 3, safety: 3, loyalty: 2, moneyK: -10, xp: 12 }) },
      { id: "call-ride", label: "Gọi xe/người thân tới đón", hint: "Không để khách say tự lái xe về", roles: ["owner", "guest"],
        outcome: "Xe tới đón khách về an toàn, xe máy gửi lại quán mai lấy. Cả bàn yên tâm ra về.",
        effects: fx({ reputation: 2, civil: 3, safety: 4, xp: 12 }) },
      { id: "call-staff", label: "Gọi nhân viên/bảo vệ hỗ trợ", hint: "Giữ trật tự và an toàn cho cả quán", roles: ["owner", "guest"],
        outcome: "Nhân viên và bảo vệ hỗ trợ nhẹ nhàng, không khí quán trở lại vui vẻ trật tự.",
        effects: fx({ reputation: 1, safety: 3, xp: 8 }) },
      { id: "ask-leave", label: "Mời khách ra về lịch sự", hint: "Khi khách quậy quá mức, ưu tiên an toàn chung", roles: ["owner"],
        outcome: "Quán lịch sự mời khách ra về cùng bạn bè, gọi xe sẵn ở cửa. Khách còn lại tiếp tục bữa ăn yên bình.",
        effects: fx({ reputation: 1, safety: 3, patienceSec: 4, xp: 8 }) },
    ],
    neighbor: [
      { id: "help", label: "Sang phụ một tay", hint: "Giúp hàng xóm xử lý việc trước mắt", roles: ["owner", "guest"],
        outcome: "Bạn sang phụ hàng xóm một tay, việc xong nhanh hơn và tình làng nghĩa xóm càng thêm gắn bó.",
        effects: fx({ reputation: 2, relationship: 4, civil: 1, xp: 12, energy: -3 }) },
      { id: "invite", label: "Mời hàng xóm vào quán dùng trà", hint: "Hàn huyên và giải quyết mọi hiểu lầm", roles: ["owner", "guest"],
        outcome: "Hàng xóm vào quán dùng trà, câu chuyện được giải quyết trong không khí thân tình.",
        effects: fx({ reputation: 2, relationship: 3, loyalty: 2, moneyK: -10, xp: 10 }) },
      { id: "call-staff", label: "Gọi nhân viên/ban quản lý khu phố", hint: "Xử lý đúng quy trình khu dân cư", roles: ["owner", "guest"],
        outcome: "Ban quản lý khu phố tới hỗ trợ, mọi việc được xử lý đúng quy định và êm đẹp.",
        effects: fx({ reputation: 1, safety: 2, relationship: 1, xp: 8 }) },
      { id: "compensate", label: "Hỗ trợ chi phí khắc phục", hint: `Chi khoảng ${cost}k hỗ trợ hàng xóm`, roles: ["owner"],
        outcome: `Quán hỗ trợ ${cost}k chi phí khắc phục, hàng xóm cảm kích và hứa ủng hộ quán dài lâu.`,
        effects: fx({ moneyK: -cost, reputation: 3, relationship: 4, xp: 10 }) },
    ],
    weather: [
      { id: "fix", label: "Khắc phục ngay sự cố", hint: "Che chắn, dời bàn, sửa chữa tạm thời", roles: ["owner", "guest"],
        outcome: "Sự cố được khắc phục nhanh chóng, khách yên tâm tiếp tục bữa ăn trong không gian khô ráo, an toàn.",
        effects: fx({ reputation: 2, safety: 3, xp: 12, energy: -4, patienceSec: 4 }) },
      { id: "shelter", label: "Mời mọi người vào trú, tặng trà nóng", hint: "Chăm sóc khách và người qua đường", roles: ["owner", "guest"],
        outcome: "Mọi người vào quán trú tạm với trà nóng, không khí ấm cúng khiến ai cũng nhớ mãi quán nhỏ này.",
        effects: fx({ reputation: 3, loyalty: 3, relationship: 2, moneyK: -10, xp: 12 }) },
      { id: "call-tech", label: "Gọi thợ sửa chữa tới ngay", hint: "Xử lý triệt để, tránh sự cố lặp lại", roles: ["owner"],
        outcome: `Thợ sửa chữa tới xử lý triệt để với chi phí ${cost}k. Quán vận hành ổn định trở lại.`,
        effects: fx({ moneyK: -cost, reputation: 2, safety: 3, xp: 10 }) },
      { id: "announce", label: "Thông báo rõ cho khách", hint: "Minh bạch tình hình và thời gian khắc phục", roles: ["owner", "guest"],
        outcome: "Khách được thông báo rõ ràng nên thông cảm chờ đợi, không ai phàn nàn thêm.",
        effects: fx({ reputation: 1, patienceSec: 6, xp: 8 }) },
    ],
    lost: [
      { id: "search", label: "Cùng tìm kiếm khắp quán", hint: "Huy động nhân viên và khách xung quanh", roles: ["owner", "guest"],
        outcome: "Mọi người cùng tìm kiếm và đồ thất lạc được tìm thấy. Chủ nhân mừng rỡ cảm ơn cả quán.",
        effects: fx({ reputation: 3, relationship: 3, civil: 1, xp: 14, energy: -3 }) },
      { id: "announce", label: "Thông báo trong quán và khu phố", hint: "Loa thông báo, đăng nhóm khu phố", roles: ["owner", "guest"],
        outcome: "Thông báo lan nhanh, chủ nhân đồ thất lạc sớm liên hệ nhận lại trong niềm vui.",
        effects: fx({ reputation: 2, relationship: 2, xp: 10 }) },
      { id: "keep-safe", label: "Niêm phong cất giữ an toàn", hint: "Ghi sổ đồ thất lạc, chờ chủ nhân tới nhận", roles: ["owner"],
        outcome: "Đồ thất lạc được niêm phong, ghi sổ cẩn thận. Uy tín quán càng được khách tin tưởng.",
        effects: fx({ reputation: 3, loyalty: 2, xp: 10 }) },
      { id: "call-staff", label: "Nhờ bảo vệ/khu phố hỗ trợ", hint: "Khi nghi ngờ mất cắp hoặc trẻ lạc", roles: ["owner", "guest"],
        outcome: "Bảo vệ và khu phố hỗ trợ kiểm tra, mọi việc được giải quyết an toàn, rõ ràng.",
        effects: fx({ reputation: 2, safety: 3, xp: 10 }) },
    ],
    romance: [
      { id: "celebrate", label: "Chung vui, tặng món tráng miệng", hint: "Làm khoảnh khắc thêm đáng nhớ", roles: ["owner", "guest"],
        outcome: "Quán tặng món tráng miệng chúc mừng, cả quán vỗ tay. Khoảnh khắc đẹp được lưu lại trong nhiều bức ảnh.",
        effects: fx({ reputation: 2, loyalty: 3, relationship: 2, moneyK: -10, xp: 12 }) },
      { id: "mediate", label: "Khéo léo hòa giải", hint: "Giúp hai người bình tĩnh nói chuyện", roles: ["owner", "guest"],
        outcome: "Bạn khéo léo giúp hai người bình tĩnh lại, hiểu lầm được gỡ bỏ và bữa ăn tiếp tục vui vẻ.",
        effects: fx({ reputation: 2, relationship: 3, civil: 1, xp: 12 }) },
      { id: "private", label: "Chuyển sang bàn riêng tư", hint: "Cho cặp đôi không gian riêng", roles: ["owner"],
        outcome: "Cặp đôi được chuyển sang bàn góc riêng tư, câu chuyện của họ được tôn trọng trọn vẹn.",
        effects: fx({ reputation: 2, loyalty: 3, xp: 10 }) },
      { id: "photo", label: "Chụp hình lưu niệm giúp họ", hint: "Lưu giữ khoảnh khắc đẹp tại quán", roles: ["owner", "guest"],
        outcome: "Bức ảnh lưu niệm đẹp được chụp tại góc quán quen, cặp đôi hứa sẽ quay lại vào dịp kỷ niệm sau.",
        effects: fx({ reputation: 2, loyalty: 2, xp: 10 }) },
    ],
    workmoney: [
      { id: "support", label: "Lắng nghe và động viên", hint: "Chia sẻ, giới thiệu cơ hội nếu có thể", roles: ["owner", "guest"],
        outcome: "Câu chuyện được lắng nghe chân thành, người trong cuộc thấy nhẹ lòng và có thêm động lực.",
        effects: fx({ reputation: 2, relationship: 3, loyalty: 2, xp: 12 }) },
      { id: "celebrate", label: "Chung vui, tặng món chúc mừng", hint: "Ăn mừng tin tốt cùng mọi người", roles: ["owner", "guest"],
        outcome: "Cả bàn ăn mừng rôm rả, quán tặng thêm món chúc mừng. Niềm vui lan khắp quán.",
        effects: fx({ reputation: 2, loyalty: 3, moneyK: -10, xp: 12 }) },
      { id: "deal", label: "Bàn bạc thỏa thuận rõ ràng", hint: "Ghi chép minh bạch, hai bên cùng có lợi", roles: ["owner"],
        outcome: "Thỏa thuận được bàn bạc rõ ràng, ghi chép minh bạch. Hai bên bắt tay hợp tác lâu dài.",
        effects: fx({ reputation: 2, moneyK: cost, xp: 14, relationship: 2 }) },
      { id: "help-money", label: "Hỗ trợ một phần chi phí", hint: `Chi khoảng ${cost}k giúp người đang khó khăn`, roles: ["owner", "guest"],
        outcome: `Khoản hỗ trợ ${cost}k giúp người trong cuộc vượt qua khó khăn trước mắt. Lòng tốt được ghi nhớ mãi.`,
        effects: fx({ moneyK: -cost, reputation: 3, relationship: 4, civil: 2, xp: 12 }) },
    ],
    positive: [
      { id: "join", label: "Tham gia chung vui", hint: "Hòa mình vào không khí vui vẻ", roles: ["owner", "guest"],
        outcome: "Bạn hòa mình vào niềm vui chung, cả quán rộn ràng tiếng cười. Đây sẽ là kỷ niệm đẹp của khu phố.",
        effects: fx({ reputation: 2, loyalty: 3, relationship: 3, xp: 14, energy: 3 }) },
      { id: "gift", label: "Tặng món/đồ uống chúc mừng", hint: "Góp thêm niềm vui cho mọi người", roles: ["owner", "guest"],
        outcome: "Món tặng của quán làm niềm vui nhân đôi, khách hứa sẽ quay lại và giới thiệu bạn bè.",
        effects: fx({ reputation: 3, loyalty: 4, moneyK: -15, xp: 14 }) },
      { id: "photo", label: "Chụp hình, lưu vào album quán", hint: "Lưu giữ khoảnh khắc đẹp", roles: ["owner", "guest"],
        outcome: "Khoảnh khắc đẹp được lưu vào album quán, trở thành câu chuyện được kể lại nhiều lần sau này.",
        effects: fx({ reputation: 2, loyalty: 2, xp: 10 }) },
      { id: "invite-more", label: "Mời thêm hàng xóm cùng vui", hint: "Lan tỏa niềm vui khắp khu phố", roles: ["owner"],
        outcome: "Hàng xóm kéo tới chung vui, vỉa hè trước quán trở thành sân khấu nhỏ của cả khu phố.",
        effects: fx({ reputation: 3, relationship: 4, loyalty: 2, xp: 14, moneyK: 20 }) },
    ],
  };
  return [...byCategory[cat.id], ...common];
}

function buildCatalog(): SurpriseEvent[] {
  const events: SurpriseEvent[] = [];
  let n = 0;
  for (const cat of CATEGORIES) {
    for (let coreIdx = 0; coreIdx < 10; coreIdx++) {
      for (let twistIdx = 0; twistIdx < 10; twistIdx++) {
        n += 1;
        const core = cat.cores[coreIdx]!;
        const twist = cat.twists[twistIdx]!;
        const [actorA, actorB] = cat.actorPairs[(coreIdx + twistIdx) % 10]!;
        const locationId = cat.locations[(coreIdx * 3 + twistIdx) % cat.locations.length]!;
        const loc = LOCATIONS[locationId];
        const severity = Math.max(1, Math.min(5,
          core.severity + ((coreIdx + twistIdx) % 3 === 2 ? 1 : 0))) as SurpriseEvent["severity"];
        events.push({
          id: `SE-${String(n).padStart(4, "0")}`,
          numericId: n,
          category: cat.id,
          categoryLabel: cat.label,
          icon: cat.icon,
          title: core.title,
          description: `Tại ${loc.label.toLowerCase()}, ${core.trigger}, ${twist}. ${actorA} và ${actorB.toLowerCase()} là những người có mặt đầu tiên tại hiện trường.`,
          locationId,
          locationLabel: loc.label,
          distanceM: loc.distanceM + ((coreIdx + twistIdx) % 5),
          actors: [actorA, actorB],
          dialogue: [
            { speaker: actorA, text: core.lineA },
            { speaker: actorB, text: core.lineB },
          ],
          severity,
          tone: cat.tone,
          animation: cat.animation,
          durationSec: 45 + severity * 15,
          minLevel: 1 + ((coreIdx * 10 + twistIdx) % 5) * 5,
          regions: [REGIONS[(coreIdx + twistIdx) % 4]!, REGIONS[(coreIdx + twistIdx + 2) % 4]!],
          times: [TIMES[(coreIdx + twistIdx) % 4]!],
          weathers: [WEATHERS[(coreIdx * 2 + twistIdx) % 5]!],
          safetyNote: cat.safetyNote,
          choices: choicesFor(cat, severity, twistIdx),
        });
      }
    }
  }
  return events;
}

export const SURPRISE_EVENTS: SurpriseEvent[] = buildCatalog();

export const SURPRISE_CATALOG_STATS = {
  total: SURPRISE_EVENTS.length,
  uniqueIds: new Set(SURPRISE_EVENTS.map((e) => e.id)).size,
  uniqueDescriptions: new Set(SURPRISE_EVENTS.map((e) => e.description)).size,
  byCategory: CATEGORIES.map((c) => ({
    id: c.id, label: c.label, icon: c.icon,
    count: SURPRISE_EVENTS.filter((e) => e.category === c.id).length,
  })),
};

export interface PickOptions {
  seenIds: string[];
  category?: SurpriseCategoryId | null;
  severityCap: number;
  level: number;
  random?: () => number;
}

/** Chọn tình huống chưa gặp (tránh lặp tới khi hết pool), tôn trọng trần mức độ. */
export function pickSurpriseEvent(opts: PickOptions): SurpriseEvent {
  const rand = opts.random ?? Math.random;
  let pool = SURPRISE_EVENTS.filter((e) =>
    e.severity <= opts.severityCap
    && (!opts.category || e.category === opts.category));
  if (!pool.length) pool = SURPRISE_EVENTS;
  const seen = new Set(opts.seenIds);
  const fresh = pool.filter((e) => !seen.has(e.id));
  const candidates = fresh.length ? fresh : pool;
  // Ưu tiên nhẹ tình huống hợp level chủ quán hiện tại.
  const levelFit = candidates.filter((e) => e.minLevel <= Math.max(5, opts.level + 10));
  const finalPool = levelFit.length ? levelFit : candidates;
  return finalPool[Math.floor(rand() * finalPool.length)] ?? SURPRISE_EVENTS[0]!;
}

export function surpriseEventById(id: string): SurpriseEvent | null {
  return SURPRISE_EVENTS.find((e) => e.id === id) ?? null;
}
