# 2nd-checker

Công cụ kiểm tra thiết bị công nghệ đã qua sử dụng (MVP tập trung MacBook, kiến trúc mở cho Windows/Linux/Android/iOS).

## Cấu trúc thư mục

- `refs/` — Toàn bộ tài liệu kiến trúc, bộ nhớ dự án AI, đề xuất nội bộ và roadmap.
- `scripts/` — Tier 1 zero-install scripts (chạy không cần `sudo` trên macOS để xuất JSON phần cứng).
- `web/` — Ứng dụng Web UI (React + Vite + TypeScript + Tailwind CSS), hoạt động local-first, xuất báo cáo trực tiếp trên màn hình.

## Chạy nhanh Web UI

```bash
cd web
npm install
npm run dev
```
