# CHANGELOG — Game Quán Nhậu (DEMO)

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
