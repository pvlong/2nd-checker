# 2nd-checker — System Architecture & Unified Schema

## 1. Kiến trúc 3 tầng (3-Tier Hybrid Architecture)

Tất cả các nguồn thu thập dữ liệu đều chuẩn hóa về **một JSON Schema duy nhất (`InspectionPayload`)** để Web UI xử lý, chấm điểm rủi ro và hiển thị báo cáo đồng nhất:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         web/ (React + Vite + TS)                        │
│  [Tier 0 Passive] + [Tier 1 JSON Import] + [7 Web Tools] + [Live Report]│
└───────────────▲─────────────────────────▲───────────────────────▲───────┘
                │                         │                       │
         Tier 0 (Web)            Tier 1 (Zsh Script)      Tier 2 (Future Rust)
         Browser APIs            Copy-paste / pbcopy      Localhost WS / Tauri
         (WebGL, Screen,         (No install, no sudo)    ┌──────────────────┐
          Concurrency)                                    │ collectors/      │
                                                          │ • macos (P1.5)   │
                                                          │ • windows (P2)   │
                                                          │ • linux (P2)     │
                                                          │ • android (P2)   │
                                                          │ • ios (P2)       │
                                                          └──────────────────┘
```

## 2. Cấu trúc Monorepo dự kiến

```
2nd-checker/
├── refs/                     # Toàn bộ tài liệu nội bộ, memory AI, kiến trúc, roadmap
│   ├── MEMORY.md
│   ├── ARCHITECTURE.md
│   ├── ROADMAP_AND_IDEAS.md
│   └── MACLIFE_BENCHMARK.md
├── scripts/                  # Tier 1 zero-install inspection scripts
│   └── macos-check.sh        # Script không cần sudo xuất InspectionPayload JSON
├── web/                      # MVP Web UI (React + Vite + TypeScript + Tailwind)
│   └── src/
│       ├── types/            # Unified InspectionPayload & Checklist types
│       ├── data/             # MacBook models, known diseases, keyboard layouts
│       ├── lib/              # Passive detection, Tier 1 JSON parser, verdict engine
│       ├── components/       # UI layout, Tier 1 importer, Live on-screen report
│       └── tools/            # 7 interactive browser diagnostic tools
└── agent/                    # (Phase 1.5/2 — Chưa triển khai) Rust core + Tauri
```

## 3. Unified Inspection Schema (`InspectionPayload v1`)

- `schemaVersion`: `'1.0'`
- `source`: `'browser-passive' | 'macos-script' | 'local-agent'`
- `platform`: `'macos' | 'windows' | 'linux' | 'android' | 'ios'`
- `collectedAt`: ISO-8601 timestamp
- `device`: `{ modelName, modelIdentifier, serialNumber, chipOrCpu, ramGb, storageGb, osVersion, gpuRenderer, screenPhysical }`
- `security`: `{ depEnrolled, mdmEnrolled, hostsAppleBlocked, blockedDomains[], sipEnabled, findMyHint }`
- `battery`: `{ cycleCount, maxCapacityPct, designCapacityMah, maxCapacityMah, condition, isCharging, chargerWatts }`
- `storage`: `{ mediaName, capacityGb, smartStatus, percentageUsed, tbwTb }`
- `warnings`: Danh sách cờ cảnh báo tự động suy luận (MDM bypass, pin chai, SSD wear cao, lệch phần cứng).

## 4. Lộ trình mở rộng đa nền tảng (Phase 2)
- **Windows:** `Get-CimInstance Win32_ComputerSystemProduct`, `dsregcmd /status`, `manage-bde -status`, `powercfg /batteryreport`, NVMe SMART qua Win32 IOCTL.
- **Linux:** `/sys/class/dmi/id/*`, `upower`, `mokutil --sb-state`, `nvme smart-log`.
- **Android (qua Host USB):** `adb` protocol (trong Rust Agent hoặc WebUSB `ya-webadb`).
- **iOS (qua Host USB):** `libimobiledevice` / `usbmuxd` trong Rust Agent (ổn định hơn WebUSB).
