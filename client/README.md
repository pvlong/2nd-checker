# 2ndcheck.app Desktop Client (Tauri v2)

Lightweight, cross-platform desktop hardware & mobile USB inspector for **`2ndcheck.app`**, built with **Tauri v2 (Rust backend)** and reusing the **`../web/`** React/Vite frontend directly.

## Architecture

- **Frontend:** Directly reuses `../web/` (`devUrl: http://localhost:5173`, `frontendDist: ../../web/dist`) with a zero-dependency IPC bridge in `web/src/lib/desktopBridge.ts` (`window.__TAURI_INTERNALS__.invoke`).
- **Backend (`src-tauri/src/`):**
  - `schema.rs` — Strongly-typed `InspectionPayload` (`schemaVersion: "1.0"`, `source: "local-agent"`) matching `web/src/types/inspection.ts`.
  - `collectors/local_os.rs` — Native OS collectors for **macOS** (`system_profiler`, `profiles`, `csrutil`, `diskutil`), **Windows** (CIM/WMI, `Get-PhysicalDisk`, `dsregcmd`), and **Linux** (`/sys/class/dmi`, `/sys/class/power_supply`, `udisksctl`, MDM heuristics).
  - `collectors/hosts.rs` — Cross-platform `/etc/hosts` & Windows `hosts` suspicious MDM-block audit.
  - `collectors/mobile_usb.rs` — Mobile USB inspection for **iOS (Lightning / USB-C via `idevice_id` / `ideviceinfo` / `usbmuxd`)** and **Android (USB-C via `adb`)**.

## Read-Only Open-Source Auditability

All desktop hardware collectors, USB diagnostic queries, and release packaging scripts are designed to be strictly **read-only** against inspected devices:

- **Host & OS Inspection (`local_os.rs`, `hosts.rs`):** Reads standard OS telemetry files (`/sys/class/dmi`, `/sys/class/power_supply`, `/etc/hosts` / Windows `hosts`) and invokes read-only system query tools (`system_profiler`, `profiles status`, `csrutil status`, `diskutil info`, `lsblk`, `udisksctl info`, `Get-CimInstance`, `Get-PhysicalDisk`, `dsregcmd /status`). No files, system settings, registries, or boot configurations are modified.
- **Mobile USB Inspection (`mobile_usb.rs`):** Uses only read-only queries (`idevice_id -l`, `ideviceinfo`, `adb devices -l`, `adb shell getprop`, `cat /proc/meminfo`, `dumpsys battery`, `dpm list-owners`). No apps are installed, and no device state is altered.
- **No Telemetry / No Network Uploads from Rust:** The Tauri backend collects hardware data locally and returns it to the bundled frontend over Tauri IPC.

## Local Prerequisites

### 1. Rust Toolchain
```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
```

### 2. OS WebView / Build Dependencies
- **Ubuntu / Debian:**
  ```bash
  sudo apt-get update && sudo apt-get install -y \
    libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf zip
  ```
- **macOS:** Xcode Command Line Tools (`xcode-select --install`).
- **Windows:** Visual Studio C++ Build Tools + WebView2 (pre-installed on Windows 10/11).

### 3. Mobile USB Inspection Tools (Optional, for iOS / Android over USB-C / Lightning)
- **iOS:** `libimobiledevice` (`idevice_id`, `ideviceinfo`) + `usbmuxd` (tap **Trust This Computer** on iPhone/iPad).
- **Android:** `adb` (enable **USB Debugging** on Android device).

## Commands

```bash
cd client
npm install
npm run dev          # Launch Tauri v2 desktop app in dev mode (starts ../web automatically)
npm run build        # Build native OS bundles & package per-OS .zip + .sha256 in client/dist/
npm run package:zip  # Package already-built bundles into client/dist/*.zip + *.sha256
npm run check:rust   # Fast Rust compile check
npm run test:rust    # Run Rust unit tests (hosts audit, etc.)
npm test             # Run Node structural validation tests
```

## Release Bundling & Per-OS `.zip` Archives

Running `npm run build` invokes `scripts/build-release.mjs`:

- **Linux:** Builds `.deb` and `.AppImage` (`--bundles deb,appimage` with `NO_STRIP=true` and `APPIMAGE_EXTRACT_AND_RUN=1` defaults for compatibility on modern glibc/container environments), then packages them into `client/dist/2ndcheck.app-<version>-linux-<arch>.zip` + `.sha256`.
- **macOS:** Builds `.dmg` and `.app` (`--bundles dmg,app`) and packages them via `ditto` into `client/dist/2ndcheck.app-<version>-macos-<arch>.zip` + `.sha256`.
- **Windows:** Builds `.msi` and `.exe` (`--bundles msi,nsis`) and packages them via PowerShell `Compress-Archive` into `client/dist/2ndcheck.app-<version>-windows-<arch>.zip` + `.sha256`.

On `v*` git tags, `.github/workflows/build-desktop.yml` builds all three OS targets in parallel and uploads all per-OS `.zip` archives and `.sha256` checksums to **GitHub Releases**.
