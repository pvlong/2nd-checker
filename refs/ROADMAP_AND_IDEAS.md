# 2nd-checker — Roadmap & Internal Proposals

## Phase 1 (Hiện tại — MVP Web UI + Tier 1 Script)
- [x] Chốt kiến trúc 3 tầng & đổi tên workspace sang `2nd-checker`.
- [ ] Hoàn thiện Web UI (React + Vite + TS + Tailwind) với 4 khu vực chính:
  1. **Nhận diện & Nhập Deep Check:** Tự động nhận diện trình duyệt (Tier 0) + copy 1 lệnh Terminal macOS (Tier 1) dán JSON vào để tự động điền MDM/Hosts/Cấu hình/Pin/Sạc PD/SSD.
  2. **7 Công cụ Test tương tác:** Màn hình, Bàn phím (double-press `<80 ms`), Trackpad, Loa, Micro, Camera, Stress GPU.
  3. **Checklist MacBook + Bệnh thường gặp:** Đánh dấu Đạt / Cảnh báo / Lỗi theo từng bước, lưu cục bộ qua `localStorage`.
  4. **Báo cáo trực tiếp trên màn hình (Live Report):** Hiển thị kết luận (Nên mua / Thương lượng / Bỏ qua), cảnh báo rủi ro nổi bật (MDM bypass, pin, SSD, lệch phần cứng) ngay trên giao diện mà không cần tải file.

## Phase 1.5 — Rust Local Agent & Tauri Desktop Pro
- Xây dựng `agent/` bằng Rust (`checker-core`):
  - Đọc trực tiếp NVMe SMART / TBW không phụ thuộc `smartctl` bên ngoài.
  - Đọc cảm biến nhiệt độ CPU/GPU, tốc độ quạt RPM qua SMC/IOKit.
  - Chạy localhost WebSocket bridge (`127.0.0.1`) với session token để Web UI tự kết nối.
  - Đóng gói Tauri v2 cho thợ/cửa hàng.

## Phase 2 — Seller Pre-Check Export & ULID Anti-Tampering (Ý tưởng mở rộng đã chốt)
- **Bài toán:** Bên bán chạy tool kiểm tra trước ở nhà và gửi report cho bên mua xem trước khi hẹn gặp. Nếu chỉ xuất JSON/PNG thường, bên bán có thể sửa tay `MDM: No` hoặc `Cycle Count: 50`.
- **Giải pháp đề xuất:**
  1. Mỗi lần xuất báo cáo gửi khách sinh một **ULID** (26 ký tự, có nhúng timestamp chuẩn millisecond, chống đoán).
  2. Khi chạy qua Agent/Backend: tính chữ ký mật mã (Ed25519 hoặc HMAC-SHA256) lên `canonical(payload) + ULID + agentVersion`.
  3. **Validation phía người mua:** Người mua nhập mã ULID hoặc tải file `.2ndreport.json` lên Web UI để xác thực:
     - Định dạng & thời gian tạo ULID có hợp lệ / quá cũ không (tránh dùng report cũ từ nhiều tháng trước).
     - Chữ ký/hash khớp 100% với nội dung report (phát hiện ngay nếu bị chỉnh sửa dù chỉ 1 ký tự).
     - Khi có Backend: đối chiếu ULID trên server để cấp badge **"Verified Report"** kèm link/QR công khai.

## Phase 3 — Multi-Platform & Paid API Hooks
- **Backend Hooks:**
  - Lưu lịch sử kiểm định theo kho máy của cửa hàng.
  - Tích hợp API tra Serial / Find My / MDM / GSX bên thứ ba (tính credit theo lượt cho thợ).
- **Collectors mở rộng:** Windows (Autopilot/BIOS/Battery/SMART), Linux, Android (ADB), iOS (`libimobiledevice`).
