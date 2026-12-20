# Reference Benchmark: `https://check.maclife.vn/`

> Tóm tắt kết quả khảo sát kỹ thuật ngày 2026-12-19 để làm chuẩn đối chiếu khi xây dựng `2nd-checker`.

## 1. Điểm mạnh đáng học hỏi từ `check.maclife.vn`
- **100% Static SPA, hoạt động offline tốt:** Lưu tiến trình vào `localStorage` để đi xem máy mất mạng vẫn dùng được.
- **Quy trình 14 bước rõ ràng, thích ứng theo form factor:** MacBook (14 bước), iMac (13 bước), Mac mini/Studio (8 bước).
- **7 công cụ Web API thuần chạy ngay trên trình duyệt:**
  1. Screen test (7 màu/chế độ + Flexgate tilt).
  2. Keyboard test (8 layout Apple + bắt double-press `<80 ms`).
  3. Trackpad test (lưới `28×14` đo độ phủ).
  4. Speaker test (stereo L/R/Both + sweep `20 Hz → 15 kHz`).
  5. Mic test (VU meter + ghi âm 5s phát lại).
  6. Camera test (live preview + nhắc kiểm tra LED xanh).
  7. Stress test (WebGL fractal shader + cảnh báo tụt FPS).
- **Cơ sở dữ liệu bệnh thường gặp theo dòng máy** (`diseases.json`) và logic chấm điểm kết luận (`Nên mua` / `Thương lượng` / `Bỏ qua`).

## 2. Giới hạn của `check.maclife.vn` mà `2nd-checker` giải quyết vượt trội hơn
1. **Không phát hiện được MDM Bypass:** Chỉ hướng dẫn copy 1 lệnh `profiles status -type enrollment` và tự đọc bằng mắt; không quét `/etc/hosts` (nơi các tool bypass MDM thường chặn `albert.apple.com`, `iprofiles.apple.com`, `mdmenrollment.apple.com`).
2. **Không tự đọc được Pin, Sạc USB-C PD, Serial, Cấu hình thực & SSD SMART:** Phải tự mở nhiều cửa sổ macOS và tải thêm `MDriveHealth` thủ công.
3. **Không hỗ trợ laptop Windows/Linux hay điện thoại:** Chặn cứng bằng `isMac`.
4. **Không có cơ chế xác thực báo cáo gửi trước (ULID/signature):** Ảnh PNG xuất ra có thể bị chỉnh sửa dễ dàng.
