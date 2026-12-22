# CHANGELOG — Game Quán Nhậu (DEMO)

## 2026-12-22 — Cảnh đã mua là sở hữu vĩnh viễn, không mua lại
- Thêm `ownedSceneIds` vào tiến trình chủ quán, server giữ quyền: cảnh ban
  đầu (Hẻm Cóc Sài Gòn) sở hữu sẵn; cảnh chưa sở hữu chỉ trả giá mua lần
  đầu (phí chuyển + cọc chênh) một lần; quay lại bất kỳ cảnh đã sở hữu nào
  cũng **đổi ngay miễn phí 0k**, không cọc/phí chuyển, không chờ ngày.
- Di trú save cũ: cảnh đang ở + mọi cảnh từng chuyển tới trong sổ chi phí
  được ghi nhận đã sở hữu, không bắt mua lại. `saveGame` không nhận danh
  sách sở hữu từ client (không tự thêm cảnh, không xóa được cảnh đã mua);
  gửi trùng/xác nhận hai lần không trừ tiền hai lần.
- Tiền thuê vận hành theo kỳ 7 ngày của cảnh đang ở vẫn tính riêng và kỳ
  thuê không còn reset khi đổi cảnh (tránh né tiền nhà bằng đổi qua lại).
- Picker hiện trạng thái *Đang ở / Đã sở hữu – đổi ngay miễn phí / Chưa sở
  hữu – mua lần đầu (giá) / Chưa đủ cấp*, lọc riêng cảnh đã sở hữu, tách
  rõ tiền mua một lần với thuê vận hành.

## 2026-12-22 — 33 cảnh quán + đổi nhà ngay
- Mở rộng từ 8 lên **33 concept** (thêm chợ đêm, bến xe, ga tàu, cảng cá,
  đảo nhỏ, Đà Lạt sương, thung lũng hoa, ruộng bậc thang, vườn dừa, nhà
  sàn Tây Bắc, phố đi bộ, khu công nghiệp tan ca, cổng đại học, sân vận
  động, nhà kho container, xưởng bia thủ công, hầm rượu, phố bar neon 21+,
  sân chung cư cũ, hồ sen, chân thác, hang đá, rừng thông, làng gốm, cầu
  cảng sông). Mỗi cảnh có kiến trúc/mặt bằng bàn/bếp/landmark động/âm thanh/
  camera/silhouette riêng; tàu chạy ngang ga, cần cẩu cảng/container, thác
  đổ, sương Đà Lạt, cối xay gió thung lũng hoa, neon nhấp nháy, tàu hàng
  qua cầu cảng…
- **Đổi nhà ngay**: bỏ hoàn toàn thời gian chờ chuyển cảnh ở cả client và
  server. Đủ cấp + đủ tiền là bấm "Đổi nhà ngay" → xác nhận chi phí →
  áp dụng tức thì; khóa cấp/thiếu tiền hiện rõ lý do, vẫn xem thử 3D được.
- Picker cảnh: tìm kiếm, lọc vùng miền/phong cách, sắp xếp cấp/thuê/khách/
  chi tiêu/yêu thích, lưới/danh sách, yêu thích + gần đây, so sánh thuê/
  khách/chi tiêu/rủi ro ngay trên thẻ.

## 2026-12-22 — Làm lại 8 concept quán: 8 thế giới 3D riêng
- Mỗi concept dựng lại kiến trúc/mặt bằng bàn/bếp/lối vào/môi trường/ánh
  sáng/camera mở màn riêng, không còn đổi màu/đạo cụ trên cùng một mặt tiền:
  Hẻm Cóc Sài Gòn (xe máy len giữa hai dãy bàn, dây điện/đồ phơi, xe bếp
  than miệng hẻm), Ngã Tư Không Ngủ (quán ôm góc phố, tháp biển LED, đèn
  giao thông hai mặt), Bè Nổi Miền Tây (phao bàn nối cầu ván, ghe khách cập
  bè, bếp nhà sàn, bể cá sống), Phố Cổ Hội An (sân trong nhà cổ, mái đèn
  lồng, giếng trời/cây cổ thụ, thuyền đèn trên sông), Sân Vườn Nhiệt Đới
  (hồ koi, chòi lá, sương + đom đóm), Rooftop Skyline (lan can kính, hồ vô
  cực, pod VIP, skyline vòng quanh, trực thăng bay ngang), Ốc Biển Hoàng
  Hôn (cát/biển/sóng vỗ, thuyền thúng, hải đăng xa, mặt trời lặn dần),
  Biệt Thự Gia Đình (mặt tiền Pháp cổ, đèn chùm, đài phun nước, thảm đỏ,
  bãi xe đưa đón).
- Bàn ghế riêng từng concept (nhựa thấp, gỗ tròn trên bè, gỗ/mây Hội An,
  đá vườn, bàn cao bar rooftop, nhựa trắng bãi biển, bàn tròn khăn trắng
  biệt thự); bếp/grill/nhân viên/khách ngồi bám mặt bằng concept.
- Camera bay vào góc mở đầu riêng từng concept; xem thử 3D đứng ở lối vào
  concept với bàn có khách; thumbnail silhouette riêng + điểm nhấn/âm
  thanh/rủi ro riêng trong tab Cảnh quán.
- Âm thanh môi trường riêng từng concept (xe máy hẻm, còi ngã tư, ếch/nước
  bè nổi, chuông gió Hội An, dế sân vườn, gió rooftop, hải âu biển, ly tách
  biệt thự) khi bật nhạc/hiệu ứng.
- Giảm tải 3D: concept ngoài phố không dựng giao thông/nhà phố/chunk thành
  phố quanh quán (chỉ stream khi đi xa), đạo cụ concept không đổ bóng,
  cache texture biển hiệu.

## 2026-12-22 — Vận hành chủ quán + đóng gói demo
- Cảnh báo hạn dùng menu/món/lô nguyên liệu (HUD, Vận hành, chợ, ca tối);
  món quá hạn không nấu/bán, giảm giá trước hạn, gỡ menu, bỏ lô, mua tươi.
- 8 cảnh quán chọn được với view 3D riêng (bố cục/biển/bếp/đèn/camera),
  thuê/lượng khách/chi tiêu khác nhau, preview trước khi chuyển.
- 9 nhánh nâng cấp × 8 vật liệu: giá, độ bền, bảo trì, thẩm mỹ, thi công
  theo ngày, sửa chữa, hiện hình trong 3D; server kiểm tra tiền/cấp.
- Dashboard lãi lỗ + bài toán hoà vốn từ số thật của save/ca tối, slider
  kịch bản, bảng nhạy cảm, sổ ngày/tuần/tháng, lịch tiền nhà.
- Chủ nhà thu tiền nhà; kiểm tra vỉa hè/tiếng ồn/vệ sinh/PCCC theo trạng
  thái thật; điểm tuân thủ, vạch ranh giới, không có cơ chế hối lộ.
- Bỏ khối "Khay đã chín" khỏi panel phải ca tối (panel = Thực đơn bán);
  món đang cầm chỉ hiện chip nhỏ; món chín để quá 45 giây hết hạn phục vụ.
- Đi làm/xử lý giấy tờ phải rời quán đi theo marker tới NPC trao đổi trực
  tiếp; làm xong quay lại báo cáo mới nhận công. Khắc phục tại chỗ làm ngay.
- Đóng gói demo GitHub: README, hướng dẫn người chơi/Admin, .env.example,
  .gitignore, script đóng gói. Không kèm tài khoản test/dữ liệu riêng.

## Giới hạn demo (trung thực)
- Chưa deploy hosting công khai, chưa chứng minh 10.000 concurrent.
- Không thanh toán tiền thật; vé số là mô phỏng trong game.
- Email khôi phục mật khẩu chưa gửi thật.
- Cần Muse runtime SDK để chạy nguyên trạng; port độc lập xem hướng dẫn Admin.
