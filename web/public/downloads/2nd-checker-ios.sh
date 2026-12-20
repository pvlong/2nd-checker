#!/usr/bin/env bash
# 2ndcheck.app — iOS / iPadOS Deep Check Script (via USB + libimobiledevice, Read-only)
# Homepage: https://2ndcheck.app
# macOS install: brew install libimobiledevice
# Ubuntu/Debian install: sudo apt install libimobiledevice-utils
# Usage: Connect iPhone/iPad via USB, tap "Trust", then run: bash 2nd-checker-ios.sh

export LC_ALL=C
set -u

trim_str() {
  local s="${1:-}"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

json_escape() {
  local s="${1:-}"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\r'/}"
  s="${s//$'\t'/\\t}"
  printf '%s' "$s"
}

if ! command -v idevice_id >/dev/null 2>&1 || ! command -v ideviceinfo >/dev/null 2>&1; then
  echo "[2ndcheck.app] libimobiledevice (idevice_id / ideviceinfo) is not installed on this computer." >&2
  echo "[2ndcheck.app] Install on macOS: brew install libimobiledevice" >&2
  echo "[2ndcheck.app] Install on Linux: sudo apt install libimobiledevice-utils" >&2
  exit 1
fi

UDID=$(idevice_id -l 2>/dev/null | head -n1 | tr -d '\r[:space:]')
if [ -z "$UDID" ]; then
  echo "[2ndcheck.app] No iOS device detected. Connect iPhone/iPad via USB and tap \"Trust\"." >&2
  exit 1
fi

if ! ideviceinfo -u "$UDID" >/dev/null 2>&1; then
  echo "[2ndcheck.app] Unable to read device info (device locked or not trusted). Unlock iPhone/iPad and tap \"Trust\"." >&2
  exit 1
fi

MODEL_ID=$(trim_str "$(ideviceinfo -u "$UDID" -k ProductType 2>/dev/null | tr -d '\r')")
DEVICE_NAME=$(trim_str "$(ideviceinfo -u "$UDID" -k DeviceName 2>/dev/null | tr -d '\r')")
SERIAL=$(trim_str "$(ideviceinfo -u "$UDID" -k SerialNumber 2>/dev/null | tr -d '\r')")
IOS_VER=$(trim_str "$(ideviceinfo -u "$UDID" -k ProductVersion 2>/dev/null | tr -d '\r')")
CPU_ARCH=$(trim_str "$(ideviceinfo -u "$UDID" -k CPUArchitecture 2>/dev/null | tr -d '\r')")

MODEL_NAME="${DEVICE_NAME:-${MODEL_ID:-iOS Device}}"

# Battery info via idevicediagnostics or ideviceinfo -q com.apple.mobile.battery
# Never substitute BatteryCurrentCapacity (current charge %) for maxCapacityPct!
CYCLE_COUNT=""
DESIGN_MAH=""
MAX_MAH=""
MAX_CAP_PCT=""
IS_CHARGING="false"

BAT_DOMAIN=$(ideviceinfo -u "$UDID" -q com.apple.mobile.battery 2>/dev/null | tr -d '\r' || true)
if [ -n "$BAT_DOMAIN" ]; then
  CHG_RAW=$(printf '%s\n' "$BAT_DOMAIN" | awk '/^BatteryIsCharging:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')
  [ "$CHG_RAW" = "true" ] && IS_CHARGING="true"
  CYCLE_RAW=$(printf '%s\n' "$BAT_DOMAIN" | awk '/^CycleCount:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}' | tr -dc '0-9')
  DESIGN_RAW=$(printf '%s\n' "$BAT_DOMAIN" | awk '/^DesignCapacity:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}' | tr -dc '0-9')
  NOM_RAW=$(printf '%s\n' "$BAT_DOMAIN" | awk '/^NominalChargeCapacity:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}' | tr -dc '0-9')
  [ -n "$CYCLE_RAW" ] && CYCLE_COUNT="$CYCLE_RAW"
  [ -n "$DESIGN_RAW" ] && DESIGN_MAH="$DESIGN_RAW"
  [ -n "$NOM_RAW" ] && MAX_MAH="$NOM_RAW"
fi

plist_int_val() {
  local xml="$1"
  local key="$2"
  printf '%s' "$xml" | tr '\n' ' ' | awk -v k="<key>${key}</key>" '
    {
      s = $0
      while ((idx = index(s, k)) > 0) {
        s = substr(s, idx + length(k))
        if (match(s, /^[[:space:]]*<integer>[0-9]+<\/integer>/)) {
          val = substr(s, RSTART, RLENGTH)
          gsub(/[^0-9]/, "", val)
          print val
          exit
        }
      }
    }
  '
}

if command -v idevicediagnostics >/dev/null 2>&1; then
  DIAG_BAT=$(idevicediagnostics -u "$UDID" ioregentry AppleSmartBattery 2>/dev/null | tr -d '\r' || true)
  if [ -n "$DIAG_BAT" ]; then
    if [ -z "$CYCLE_COUNT" ]; then
      CYCLE_COUNT=$(plist_int_val "$DIAG_BAT" "CycleCount")
    fi
    if [ -z "$DESIGN_MAH" ]; then
      DESIGN_MAH=$(plist_int_val "$DIAG_BAT" "DesignCapacity")
    fi
    if [ -z "$MAX_MAH" ]; then
      MAX_MAH=$(plist_int_val "$DIAG_BAT" "NominalChargeCapacity")
    fi
    if [ "$IS_CHARGING" != "true" ]; then
      if printf '%s' "$DIAG_BAT" | tr '\n' ' ' | grep -q '<key>IsCharging</key>[[:space:]]*<true/>'; then
        IS_CHARGING="true"
      fi
    fi
  fi
fi

if [ -n "$DESIGN_MAH" ] && [ -n "$MAX_MAH" ] && [ "$DESIGN_MAH" -gt 0 ] 2>/dev/null && [ "$MAX_MAH" -gt 0 ] 2>/dev/null; then
  MAX_CAP_PCT=$(( (MAX_MAH * 100 + DESIGN_MAH / 2) / DESIGN_MAH ))
fi

# Storage capacity via com.apple.disk_usage
DISK_CAP=""
DISK_DOMAIN=$(ideviceinfo -u "$UDID" -q com.apple.disk_usage 2>/dev/null | tr -d '\r' || true)
if [ -n "$DISK_DOMAIN" ]; then
  DISK_BYTES=$(printf '%s\n' "$DISK_DOMAIN" | awk '/^TotalDiskCapacity:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}' | tr -dc '0-9')
  if [ -n "$DISK_BYTES" ] && [ "$DISK_BYTES" -gt 0 ] 2>/dev/null; then
    DISK_CAP=$(awk -v b="$DISK_BYTES" 'BEGIN { if (b >= 1000000000000) printf "%.2f TB", b/1000000000000; else printf "%.0f GB", b/1000000000 }')
  fi
fi

NOW_ISO=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

JSON_OUTPUT=$(cat <<EOF
{
  "schemaVersion": "1.0",
  "source": "ios-script",
  "platform": "ios",
  "collectedAt": "$(json_escape "$NOW_ISO")",
  "device": {
    "modelName": "$(json_escape "$MODEL_NAME")",
    "modelIdentifier": "$(json_escape "$MODEL_ID")",
    "serialNumber": "$(json_escape "$SERIAL")",
    "chipOrCpu": "$(json_escape "$CPU_ARCH")",
    "osVersion": "$(json_escape "${IOS_VER:+iOS $IOS_VER}")"
  },
  "battery": {
    "cycleCount": ${CYCLE_COUNT:-null},
    "maxCapacityPct": ${MAX_CAP_PCT:-null},
    "designCapacityMah": ${DESIGN_MAH:-null},
    "maxCapacityMah": ${MAX_MAH:-null},
    "condition": "",
    "isCharging": $IS_CHARGING,
    "chargerWatts": null
  },
  "storage": {
    "mediaName": "Internal Flash",
    "capacityRaw": "$(json_escape "$DISK_CAP")",
    "smartStatus": ""
  }
}
EOF
)

printf '%s\n' "$JSON_OUTPUT"

if command -v pbcopy >/dev/null 2>&1; then
  printf '%s' "$JSON_OUTPUT" | pbcopy && echo "[2ndcheck.app] Copied JSON to clipboard. Paste it into the Web UI." >&2
elif [ -n "${WAYLAND_DISPLAY:-}" ] && command -v wl-copy >/dev/null 2>&1; then
  printf '%s' "$JSON_OUTPUT" | wl-copy >/dev/null 2>&1 && echo "[2ndcheck.app] Copied JSON to clipboard. Paste it into the Web UI." >&2
elif [ -n "${DISPLAY:-}" ] && command -v xclip >/dev/null 2>&1; then
  printf '%s' "$JSON_OUTPUT" | xclip -selection clipboard >/dev/null 2>&1 && echo "[2ndcheck.app] Copied JSON to clipboard. Paste it into the Web UI." >&2
elif [ -n "${DISPLAY:-}" ] && command -v xsel >/dev/null 2>&1; then
  printf '%s' "$JSON_OUTPUT" | xsel --clipboard --input >/dev/null 2>&1 && echo "[2ndcheck.app] Copied JSON to clipboard. Paste it into the Web UI." >&2
else
  echo "[2ndcheck.app] JSON printed above. Copy and paste it into the Web UI." >&2
fi
