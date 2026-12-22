# 2nd-checker — Project Checkpoint

**Updated:** 2026-12-21 22:22 (+07:00)  
**Workspace Root:** `/home/wxczxc/projects/2nd-checker`

---

## 1. Completed in Previous Sessions

1. **Workspace & Knowledge Base (`refs/`):**
   - Workspace root `/home/wxczxc/projects/2nd-checker`, all internal docs and AI project memory centralized in `refs/` (`MEMORY.md`, `ARCHITECTURE.md`, `ROADMAP_AND_IDEAS.md`, `MACLIFE_BENCHMARK.md`).
2. **Dynamic Tool Filtering, Dimmed Download Blocks & 4-Language i18n (`vi`, `en`, `ja`, `ko`):**
   - Filtered checklist/tools across all 8 valid `(Level 1, Level 2)` combinations with dimmed non-web groups, ready download links, and 3-step setup instructions (`HelperDownloadCard.tsx`).
   - Added 1-sentence verdicts across all components and localized all 7 interactive browser tools.
3. **Production Release Updates for `2ndcheck.app` (via Teamwork — Gate 1 `21/21` PASS, Gate 2 PASS):**
   - Fixed local HTTP script downloads in `web/vite.config.ts` (`downloadsDeliveryPlugin` with `HTTP 200`, `text/plain`, `Content-Disposition: attachment`, `404` on invalid paths) and standardized all 5 platform scripts (`macOS`, `Windows`, `Linux`, `iOS`, `Android`) across `web/public/downloads/` and `scripts/` to emit `InspectionPayload v1.0` JSON.
   - Updated homepage domain to `2ndcheck.app`, replaced slogan with multi-language `Công cụ hỗ trợ kiểm tra thiết bị cũ`, renamed reset button to `Dữ liệu mới` (+ Undo), and converted language switcher to a dropdown with inline SVG country flags.
   - Updated Results tab (`LiveReport.tsx`) to remove all price-negotiation wording, use objective verdicts (`Đạt | Không đạt | Chưa đủ thông tin kiểm chứng` and localized equivalents), and display a top Disclaimer panel.
4. **Linux Helper Script & Auto-Update Visual Fix:**
   - Updated `2nd-checker-linux.sh` (synced to `scripts/2nd-checker-linux.sh`) with non-root `udisksctl` SMART health fallback (SATA & NVMe) and Linux enterprise/MDM security block.
   - Updated `ChecklistWorkspace.tsx` so non-web cards un-dim (`opacity-100`, emerald/rose border) once updated from imported helper JSON (`21/21` tests passing).
5. **Phase 1 UX, Privilege Transparency, `/etc/hosts` MDM Sub-Checkpoint & Tab 3 Snapshot Lock (Requirements 1–7, all 4 languages `vi`, `en`, `ja`, `ko`):**
   - **Req 1 — Group Divider (`<hr>`) in Tab 2 (`ChecklistWorkspace.tsx`):** Added `data-testid="checklist-group-divider"` (`<hr>` separator + localized `groupDividerLabel`) between `web-runnable-group` and `web-unavailable-group`.
   - **Req 2 — Optional Interactive `sudo` & UI Privilege Notes:**
     - Updated `2nd-checker-macos.sh`, `scripts/macos-check.sh`, and `2nd-checker-linux.sh` with a TTY/`CHECKER_PROMPT_SUDO=1`-gated optional `sudo` prompt on `stderr` (never hangs on closed/non-interactive `stdin`), enabling elevated `smartctl`/`nvme`/`dmidecode`/`/etc/hosts` reads with graceful non-sudo fallback. Kept `2nd-checker-ios.sh` and `2nd-checker-android.sh` `sudo`-free.
     - Added localized `privilegeNote` (`data-testid="helper-privilege-note"`) in `HelperDownloadCard.tsx` for `mac`, `unix` (1-line `sudo` explanation), and `win` (Administrator notice + graceful non-elevated fallback), and updated `commandHint`/`plainReason` across `vi`, `en`, `ja`, `ko`.
   - **Req 3 — `/etc/hosts` & Windows `hosts` Suspicious Network Block Sub-Checkpoint:**
     - Updated `2nd-checker-macos.sh`, `2nd-checker-linux.sh`, and `2nd-checker-windows.ps1` (with `CHECKER_HOSTS_FILE` override for testing) to strip inline `#` comments, allowlist standard loopback and machine local hostnames, detect Apple/Microsoft/Linux MDM domain blocks and non-localhost sinkhole redirects (`0.0.0.0`, `127.0.0.1`, `::1`, `::`, `127.0.1.1`), and emit `hostsChecked`, `hostsStatus` (`clean` | `suspicious` | `unreadable`), `suspiciousHostsEntries`, `hostsAppleBlocked`, and `blockedDomains`.
     - Updated `payloadAnalyzer.ts` (`sec-hosts-bypass`, `sec-hosts-ok`, `sec-hosts-unreadable`) and `macChecklist.ts` (`deriveAutoStepVerdicts` gating + `resolveHostsSubcheck`), and rendered explicit sub-checkpoints (`data-testid="subcheck-mdm-hosts"` in `ChecklistWorkspace.tsx` and `data-testid="report-subcheck-mdm-hosts"` in `LiveReport.tsx`) across all 4 languages.
   - **Req 4 — Removed `Hoàn tác` (Undo) Button:** Removed `undo-btn`, `undoStack`, `UNDO` reducer action, and `app.undo` from `App.tsx`, `i18n/types.ts`, and `locales/{vi,en,ja,ko}.ts`, retaining `new-data-btn` (`Dữ liệu mới` / localized equivalents).
   - **Req 5 — Device-Type Visibility & Opt-In for Webcam & Trackpad (`desktop` vs `laptop` vs `phone`):**
     - `trackpad` (`['desktop', 'laptop']`) and `keyboard` (`['desktop', 'laptop']`) stay hidden on `phone`, and both `camera` and `trackpad` remain enabled by default on `laptop`.
     - On `desktop`, `camera` and `trackpad` render dimmed/disabled by default with localized note (`desktop-optional-note-*`), excluded badge/sentence, and verdict exclusion (`computeVerdict` + `getDisabledChecklistStepIds`), plus opt-in checkboxes (`enable-optional-camera`, `enable-optional-trackpad`) persisted in `SessionState.desktopOptionalEnabled` and rendered in Tab 2 and Tab 3.
   - **Req 6 — Tab 3 Snapshot Action (`Tổng hợp kết quả`) & Read-Only Lock:**
     - Tab 3 (`tab-report`) starts disabled until the user clicks `compile-report-btn` (`Tổng hợp kết quả` / `Compile Report` / `結果を集計する` / `결과 종합하기`) positioned between Tab 2 and Tab 3.
     - Clicking `compile-report-btn` captures a frozen `ReportSnapshot` (with `generatedAt` timestamp), switches to Tab 3, and locks Tab 1, Tab 2, and `TopLayerMenu` into read-only mode (suppressing interactive tools and showing `locked-readonly-banner`) while keeping the language dropdown active to translate the frozen report across `vi`, `en`, `ja`, `ko`.
     - Added `recheck-btn` (`Kiểm tra lại` / `Re-check` / `再検査する` / `다시 검사`) to unlock Tab 1 & Tab 2 and disable Tab 3 again, alongside `new-data-btn` (`Dữ liệu mới`) for full reset.
   - **Challenger Regression Fixes:**
     1. *macOS script locale & regex safety (`2nd-checker-macos.sh`, `scripts/macos-check.sh`):* Exported `LC_ALL=C` (and `LC_ALL=C awk`), stripped parenthesized/bracketed units before digit extraction, and used `^[0-9]+([.][0-9]+)?$` regex so comma-decimal host locales and leading-zero SMART `Percentage Used` (`05%` -> `5`, `tbwTb` `12.8`) parse reliably.
     2. *Linux `nvme`/`smartctl` leading-zero & parenthesized suffix parsing (`2nd-checker-linux.sh`):* Exported `LC_ALL=C` and stripped `[(` suffixes before numeric cleanup (`sub(/[\[(].*/, ""); ... printf "%d", $0 + 0`), preventing concatenation of parenthesized TBW values (`25,000,000 (12.8 TB)` -> `tbwTb: 12.8`, `05%` -> `percentageUsed: 5`).
     3. *`deepPayload` sanitization & non-string field guards (`web/src/lib/storage.ts`, `web/src/lib/payloadAnalyzer.ts`):* Added `sanitizeDeepPayload()` in `storage.ts` and defensive type checks in `payloadAnalyzer.ts` so malformed/non-string `deepPayload` fields (e.g., numeric `battery.condition` or `storage.smartStatus`) in `localStorage` or `reportSnapshot` never crash `analyzePayload`, `loadSession`, or `App` mounting.
   - **Req 7 — Verification Summary (verified 2026-12-20 11:36 +07:00):**
     - `cd web && npm run build` (`tsc -b && vite build`): exit `0`, `1651` modules transformed, built in `965ms` (`dist/index.html` `0.78 kB`, `dist/assets/index-B3JQQgz0.css` `39.22 kB`, `dist/assets/index-gnyRb0py.js` `444.03 kB`).
     - `cd web && npm test`: exit `0`, **`26/26` tests passing** (`0` failed):
       - `tests/build.test.mjs`: `1/1` pass
       - `tests/downloads-http.test.mjs`: `2/2` pass (`vite dev` & `vite preview`)
       - `tests/scripts.test.mjs`: `16/16` pass (sync, branding, syntax, `sudo` gating, `CHECKER_HOSTS_FILE`, macOS/iOS/Android/Windows execution & Challenger regression tests)
       - `tests/ui-and-objectivity.test.mjs`: `7/7` pass across 3 suites (metadata/objectivity/analyzer/sanitization `5/5`, 32-combination `4 langs x 8 device combos` render `1/1`, interactive `App` controls & snapshot lock `1/1`).
     - `diff -q` byte-identical script sync: exit `0` across all 5 scripts (`2nd-checker-macos.sh`, `2nd-checker-linux.sh`, `2nd-checker-windows.ps1`, `2nd-checker-ios.sh`, `2nd-checker-android.sh`) between `scripts/` and `web/public/downloads/`, plus `scripts/macos-check.sh` vs `scripts/2nd-checker-macos.sh` (`exit=0`).
6. **Production UI Polish, Google Tag, CI & `2ndcheck.app` Deployment:**
   - Moved PC (`desktop`) optional `trackpad` & `camera` steps to bottom of web-runnable group (above `<hr>` divider), prefixed compile button with `3.` (`3. Tổng hợp kết quả`) and removed `3.` from Report tab title (`Báo cáo kết quả`), moved `<nav>` inside `<main>`, and gated `<main>` behind initial device-selection prompt (`select-device-prompt`).
   - Added Google Tag (`GTM-NWKSJR3Z`) to `web/index.html`, fixed GitHub Actions `.github/workflows/deploy-static.yml` (installing `zsh`), and deployed production site to DigitalOcean App Platform (`2ndcheck.app` domain purchased & live).
7. **Tauri v2 Desktop Client (`client/`) & IPC Bridge (`web/`):**
   - Implemented cross-platform Tauri v2 desktop client in `client/` (`Cargo.toml`, `tauri.conf.json`, `capabilities/default.json`, icons) reusing `../web/` directly.
   - Built Rust backend collectors in `client/src-tauri/src/` (`schema.rs`, `collectors/hosts.rs`, `collectors/local_os.rs` for macOS/Windows/Linux, `collectors/mobile_usb.rs` for iOS Lightning/USB-C via `idevice_id`/`ideviceinfo` & Android USB-C via `adb`, `lib.rs` registering 4 IPC commands).
   - Added zero-dependency `web/src/lib/desktopBridge.ts` and Desktop Native Scanner panel in `web/src/components/DeepImportPanel.tsx` (desktop-only, zero visual change on web).
   - Added `.github/workflows/build-desktop.yml` for cross-platform builds and `client/tests/client-structure.test.mjs`.
   - Verified locally on Ubuntu 26.04 with `rustc 1.100.1` + `webkit2gtk-4.1`: `cargo test` (`2/2` PASS), `client` tests (`3/3` PASS), `web` build & tests (`26/26` PASS), and `npm run dev` launched desktop window cleanly.

---

## 2. Next Task Ready to Execute

> **Status:** Saved to checkpoint (do not execute until next prompt).

1. **Bug fix — Initial tab after selecting L1 / L2 device menu (`web/src/App.tsx`):**
   - **Issue:** On first-time device selection (choosing Level 1 device category & Level 2 OS), `<main>` automatically lands on **Tab 02 (Checklist)** instead of **Tab 01 (Kiểm tra nhanh & Nạp kết quả)**.
   - **Expected:** When the user selects a device for the first time (transitioning from `select-device-prompt` to showing `<main>`), default active tab must be **Tab 01** (`detect`).
2. **4-language i18n (`vi`, `en`, `ja`, `ko`) for Desktop Native Scanner (`web/src/components/DeepImportPanel.tsx`):**
   - Localize all strings in the Tauri v2 `desktop-native-scanner` panel (title, description, *Scan This Device*, *Detect USB (iOS / Android)*, *Scan USB*, *Scanning...*, and error/status labels) into `web/src/i18n/types.ts` and `locales/{vi,en,ja,ko}.ts`.
3. **Desktop Release Packaging, `.zip` per OS & GitHub Releases (`client/` + `.github/workflows/build-desktop.yml`):**
   - Test local release bundling (`cd client && npm run build` → `.deb`/`.AppImage`).
   - Package each OS release artifact as a **`.zip` archive per OS** (macOS / Windows / Linux) to minimize antivirus/browser false positives.
   - Publish release artifacts via **GitHub Releases** (automated in `.github/workflows/build-desktop.yml` on release tags).
   - **Open-source transparency goal:** Keep scripts, collectors, and build pipeline clean and auditable so when the repository is open-sourced in the future, end users can inspect the code/scripts themselves and verify they are read-only and safe for their devices.

---

## 3. Future Milestones (Phase 2)

- **Tier 2 Local Agent (Tauri / Rust):** Native desktop collector for macOS/Windows/Linux and USB mobile diagnostics (`libimobiledevice` / `adb`) communicating with `web/` over localhost.
- **Seller Pre-Check Export:** Export tamper-evident inspection reports with `ULID` + cryptographic signature (per `refs/ROADMAP_AND_IDEAS.md`).
