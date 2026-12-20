# 2nd-checker — AI Project Memory & Core Decisions

> Tài liệu này lưu toàn bộ quyết định thiết kế đã thống nhất với chủ dự án để mọi phiên làm việc sau giữ đúng định hướng.

## 1. Tầm nhìn & Đối tượng sử dụng
- **Tên dự án:** `2nd-checker` (công cụ kiểm tra thiết bị công nghệ đã qua sử dụng / secondhand).
- **Mô hình:** Nền tảng hỗn hợp (**Hybrid**):
  - **Khách lẻ đi xem máy:** Chạy Web UI nhẹ ngay trên trình duyệt + tùy chọn copy 1 lệnh Terminal (Tier 1) để check sâu không cần cài app.
  - **Cửa hàng / thợ thu mua (Pro):** Kết nối Web UI với Local Agent / Tauri Desktop App (Tier 2 — triển khai ở pha tiếp theo) để đọc sâu 100% tự động.

## 2. Phạm vi MVP hiện tại
- **Thiết bị ưu tiên:** **MacBook** trước. Kiến trúc dữ liệu và module phải mở sẵn để gắn thêm `Windows/Linux` và `Android/iOS` ở giai đoạn 2 mà không sửa Web UI lõi.
- **Chưa làm Rust ở MVP bước 1:** Triển khai cấu trúc Web UI (`TypeScript + React + Vite + Tailwind CSS`) + chuẩn JSON Schema thống nhất + Script Tier 1 (Zsh/Bash) + 7 công cụ test tương tác trên trình duyệt + Checklist MacBook + Báo cáo trực tiếp trên màn hình.
- **Đầu ra mặc định:** Hiển thị **báo cáo trực tiếp ngay trên màn hình** (không bắt buộc xuất file ở luồng mặc định).
- **Lưu trữ:** **Local-first** (`localStorage`), không cần Backend ở MVP.

## 3. Ràng buộc kỹ thuật đã xác nhận
- **WebAssembly (WASM) không phá được browser sandbox:** Không dùng WASM để cố đọc `/etc/hosts`, MDM, SMART hay SMBIOS; mọi truy cập OS/phần cứng sâu đi qua **Tier 1 (Script)** hoặc **Tier 2 (Local Agent / Tauri)**.
- **Quyền thực thi trên macOS:** Mặc định **không yêu cầu `sudo`** (dễ thuyết phục người bán cho test). Các lệnh ưu tiên: `profiles status -type enrollment`, `/etc/hosts`, `system_profiler`, `ioreg -rw0 -c AppleSmartBattery`, `diskutil`. Có cờ tùy chọn nâng quyền cho thợ nếu cần.
- **Phân phối macOS (MVP):** Chưa cần ký số Apple Developer ID ($99/năm); Agent tương lai sẽ phân phối qua Terminal / Homebrew / USB.

## 4. 5 nhóm kiểm tra cốt lõi trên MacBook
1. **MDM & MDM Bypass:** `profiles status -type enrollment`, quét `/etc/hosts` chặn các domain Apple (`albert`, `iprofiles`, `mdmenrollment`, `deviceenrollment`, `gdmf`), kiểm tra cấu hình/LaunchDaemons bất thường.
2. **Cấu hình thực & phát hiện máy dựng:** Đối chiếu Serial, Model Identifier, Chip, RAM, SSD, Màn hình từ `system_profiler`/`ioreg` với thông tin người bán rao.
3. **Pin & SSD SMART/TBW:** Cycle Count, Design vs. Max Capacity, sức khỏe pin, và SMART/TBW ổ SSD (Tier 1 đọc cơ bản qua `system_profiler`/`ioreg`/`smartctl` nếu có; Tier 2 đọc trực tiếp NVMe SMART).
4. **Cảm biến & Sạc USB-C PD:** Công suất sạc thực tế (Watt/Voltage/Amperage), nhiệt độ/quạt (Tier 2 mở rộng SMC).
5. **7 công cụ Web tương tác:** Màn hình (7 chế độ + Flexgate), Bàn phím (layout Mac + phát hiện double-press `<80 ms`), Trackpad (lưới phủ cảm ứng), Loa (Stereo + quét 20 Hz–15 kHz), Micro (VU meter + ghi âm 5s phát lại), Camera (preview + kiểm tra đèn LED xanh), Stress GPU (WebGL fractal + theo dõi tụt FPS).

## 5. Điều hướng phân tầng đầu trang (Top Layer Menu)
- **Level 1 (Loại thiết bị):** `Máy tính` | `Laptop` | `Điện thoại`
- **Level 2 (Hệ điều hành):** `Mac` | `Win` | `Unix` | `iOS` | `Android`
  - `Máy tính` & `Laptop` mở các mục `Mac | Win | Unix`; `Điện thoại` mở các mục `iOS | Android`.
  - Lựa chọn `(Level 1, Level 2)` tự động điều chỉnh lệnh Tier 1, lọc các bước checklist phù hợp (ví dụ ẩn Trackpad/Pin với Máy tính để bàn, ẩn Trackpad/Bàn phím vật lý với Điện thoại) và hiển thị trực tiếp trên Live Report.

## 6. Quy ước thư mục
- Toàn bộ tài liệu nội bộ, đề xuất kiến trúc, roadmap và memory của AI tập trung duy nhất trong `refs/`.
- Mã nguồn Web UI nằm trong `web/` (monorepo-ready để sau này thêm `agent/` cho Rust/Tauri và `backend/` nếu cần).
