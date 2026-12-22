# 2ndcheck.app (`2nd-checker`)

> **Open-source, local-first secondhand device inspection toolkit** for **macOS, Windows, Linux, iOS, and Android**.
>
> Live site: **[https://2ndcheck.app](https://2ndcheck.app)** · Languages: `Tiếng Việt` · `English` · `日本語` · `한국어`

---

## Purpose

Buying or selling a used laptop, desktop PC, phone, or tablet often relies on guesswork or fragmented diagnostic tools. **`2ndcheck.app`** was built to provide a **transparent, read-only, objective inspection workflow** that anyone can run in minutes:

- **Browser-based interactive checks:** Screen dead-pixel & bleed test, keyboard & trackpad test, webcam, microphone, speaker, and battery/basic device checks directly in the browser.
- **Deep hardware & security checks (optional):** Strictly **read-only** helper scripts (`scripts/`) and a lightweight **Tauri v2 desktop app** (`client/`) to inspect real hardware specs, battery health/cycle count, storage SMART status, MDM/activation lock indicators, and suspicious `/etc/hosts` network blocks.
- **Objective report:** Compiles all results into a clear, neutral summary (`Pass` / `Fail` / `Insufficient Information`) without arbitrary pricing advice.
- **Privacy-first & auditable:** Runs locally on your device. No hardware telemetry is uploaded to any backend server.

---

## Quick Start / Basic Usage

### 1. Using the Web App (Recommended for most users)

Visit **[https://2ndcheck.app](https://2ndcheck.app)** (or run it locally):

1. **Select device type & OS** (e.g., Laptop / Desktop / Phone / Tablet → macOS, Windows, Linux, iOS, Android).
2. **Step 1 — Quick Check & Deep Scan Import:**
   - Review browser-detected info, or download and run the read-only helper script for your OS and paste the JSON output to populate deep hardware/SMART/MDM checks.
   - *(If using the Desktop App, click **Scan This Device** or **Detect USB (iOS / Android)** directly without copying/pasting JSON.)*
3. **Step 2 — Interactive Checklist:** Run the browser hardware tests (display, keyboard, trackpad, audio, mic, webcam, etc.).
4. **Step 3 — Compile Report:** Click **Compile Report** to generate a locked, objective summary of all findings.

### 2. Running the Web App Locally

```bash
cd web
npm install
npm run dev
```

Build & test:

```bash
cd web
npm run build
npm test
```

### 3. Using the Read-Only Helper Scripts

Helper scripts live in `scripts/` (and are served from `web/public/downloads/`):

| Platform | Script | Example Command |
| :--- | :--- | :--- |
| **macOS** | `2nd-checker-macos.sh` | `zsh ~/Downloads/2nd-checker-macos.sh` |
| **Linux** | `2nd-checker-linux.sh` | `bash ~/Downloads/2nd-checker-linux.sh` |
| **Windows** | `2nd-checker-windows.ps1` | `powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\2nd-checker-windows.ps1"` |
| **iOS (via USB)** | `2nd-checker-ios.sh` | `bash ~/Downloads/2nd-checker-ios.sh` |
| **Android (via USB)** | `2nd-checker-android.sh` | `bash ~/Downloads/2nd-checker-android.sh` |

> **Note:** On macOS/Linux, scripts can run without `sudo` (optional interactive `sudo` is only used if you want deeper SMART/system reads). On Windows, running PowerShell as **Administrator** is recommended for full SMART/hardware/hosts visibility. All scripts are strictly **read-only**.

### 4. Using the Desktop Client (Tauri v2)

Download prebuilt `.zip` archives for **macOS, Windows, and Linux** from **GitHub Releases**, or build locally:

```bash
cd client
npm install
npm run dev    # Run desktop app in development mode
npm run build  # Build native bundles + per-OS .zip and .sha256 in client/dist/
```

See [client/README.md](client/README.md) for OS build prerequisites and mobile USB (`libimobiledevice` / `adb`) setup.

---

## Repository Structure

```text
2nd-checker/
├── web/        # React + Vite + TypeScript + Tailwind CSS frontend (4-language i18n)
├── client/     # Tauri v2 (Rust) cross-platform desktop app & USB mobile inspector
├── scripts/    # Read-only OS & mobile helper scripts (macOS, Windows, Linux, iOS, Android)
└── refs/       # Project architecture notes & checkpoints
```

---

## Disclaimer / Miễn trừ trách nhiệm

**English:**
All diagnostic outputs, checklists, and summary reports provided by **`2ndcheck.app` (`2nd-checker`)** are **for reference purposes only**. Automated checks and browser/OS APIs cannot guarantee the detection of all hardware defects, prior repairs, replaced components, hidden software locks, or future failures. This software is provided **"as is"**, without warranty of any kind, express or implied. Users are solely responsible for verifying the physical and legal condition of any device before making a purchase or sale decision.

**Tiếng Việt:**
Mọi thông tin kiểm tra, danh sách đối chiếu và báo cáo tổng hợp do **`2ndcheck.app` (`2nd-checker`)** cung cấp **chỉ mang tính chất tham khảo**. Các công cụ kiểm tra tự động không thể đảm bảo phát hiện toàn bộ lỗi phần cứng, lịch sử sửa chữa/thay thế linh kiện, khóa phần mềm ẩn hoặc rủi ro hư hỏng phát sinh sau này. Phần mềm được cung cấp theo nguyên trạng (**"as is"**) và không đi kèm bất kỳ cam kết bảo hành nào. Người dùng tự chịu trách nhiệm xác minh thực tế trước khi đưa ra quyết định mua bán thiết bị.

---

## License

This project is licensed under the **[MIT License](LICENSE)**.
