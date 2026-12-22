#!/usr/bin/env bash
# 2ndcheck.app — Android Deep Check Script (via USB + ADB, Read-only)
# Homepage: https://2ndcheck.app
# Usage: Enable USB Debugging on Android, connect via USB, then run: bash 2nd-checker-android.sh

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

if ! command -v adb >/dev/null 2>&1; then
  echo "[2ndcheck.app] ADB is not installed. Download Android Platform Tools from developer.android.com." >&2
  exit 1
fi

ADB_STATE=$(adb get-state 2>/dev/null | tr -d '\r[:space:]' || true)
if [ "$ADB_STATE" != "device" ]; then
  echo "[2ndcheck.app] No authorized Android device connected (adb state: ${ADB_STATE:-none}). Enable USB Debugging and authorize this computer on the phone." >&2
  exit 1
fi

BRAND=$(trim_str "$(adb shell getprop ro.product.manufacturer 2>/dev/null | tr -d '\r')")
MODEL=$(trim_str "$(adb shell getprop ro.product.model 2>/dev/null | tr -d '\r')")
MODEL_ID=$(trim_str "$(adb shell getprop ro.product.device 2>/dev/null | tr -d '\r')")
SERIAL=$(trim_str "$(adb get-serialno 2>/dev/null | tr -d '\r')")
[ "$(printf '%s' "$SERIAL" | tr '[:upper:]' '[:lower:]')" = "unknown" ] && SERIAL=""

ANDROID_VER=$(trim_str "$(adb shell getprop ro.build.version.release 2>/dev/null | tr -d '\r')")
CHIP=$(trim_str "$(adb shell getprop ro.soc.model 2>/dev/null | tr -d '\r')")
if [ -z "$CHIP" ]; then
  CHIP=$(trim_str "$(adb shell getprop ro.board.platform 2>/dev/null | tr -d '\r')")
fi
if [ -z "$CHIP" ]; then
  CHIP=$(trim_str "$(adb shell getprop ro.hardware 2>/dev/null | tr -d '\r')")
fi

if [ -n "$BRAND" ] && [ -n "$MODEL" ]; then
  case "$MODEL" in
    "$BRAND"*) MODEL_NAME="$MODEL" ;;
    *) MODEL_NAME="$BRAND $MODEL" ;;
  esac
elif [ -n "$MODEL" ]; then
  MODEL_NAME="$MODEL"
elif [ -n "$BRAND" ]; then
  MODEL_NAME="$BRAND"
else
  MODEL_NAME="Android Device"
fi

RAM_RAW=$(trim_str "$(adb shell cat /proc/meminfo 2>/dev/null | tr -d '\r' | awk '/^MemTotal:/ {printf "%.1f GB", $2/1048576; exit}')")
CORES=$(adb shell nproc 2>/dev/null | tr -d '\r' | grep -E '^[0-9]+$' | head -n1 || true)

# Battery info via dumpsys battery (never substitute level: current charge % for maxCapacityPct!)
BAT_DUMP=$(adb shell dumpsys battery 2>/dev/null | tr -d '\r' || true)
IS_CHARGING="false"
BAT_COND=""
CYCLE_COUNT=""
MAX_CAP_PCT=""
DESIGN_MAH=""
MAX_MAH=""

if [ -n "$BAT_DUMP" ]; then
  BAT_STATUS=$(echo "$BAT_DUMP" | awk -F': ' '/^[[:space:]]*status:/ {print $2; exit}' | tr -dc '0-9')
  if [ "$BAT_STATUS" = "2" ]; then
    IS_CHARGING="true"
  fi

  BAT_HEALTH=$(echo "$BAT_DUMP" | awk -F': ' '/^[[:space:]]*health:/ {print $2; exit}' | tr -dc '0-9')
  case "$BAT_HEALTH" in
    2) BAT_COND="Good" ;;
    3) BAT_COND="Overheat" ;;
    4) BAT_COND="Dead" ;;
    5) BAT_COND="Over voltage" ;;
    6) BAT_COND="Unspecified failure" ;;
    7) BAT_COND="Cold" ;;
    *) BAT_COND="" ;;
  esac

  CYC_RAW=$(echo "$BAT_DUMP" | awk -F': ' '/^[[:space:]]*(Cycle count|cycle count):/ {print $2; exit}' | tr -dc '0-9')
  [ -n "$CYC_RAW" ] && CYCLE_COUNT="$CYC_RAW"

  ASOC_RAW=$(echo "$BAT_DUMP" | awk -F': ' '/^[[:space:]]*mSavedBatteryAsoc:/ {print $2; exit}' | tr -dc '0-9')
  if [ -n "$ASOC_RAW" ] && [ "$ASOC_RAW" -gt 0 ] 2>/dev/null && [ "$ASOC_RAW" -le 100 ] 2>/dev/null; then
    MAX_CAP_PCT="$ASOC_RAW"
  fi
fi

if [ -z "$CYCLE_COUNT" ]; then
  SYS_CYC=$(adb shell cat /sys/class/power_supply/battery/cycle_count 2>/dev/null | tr -d '\r' | grep -E '^[0-9]+$' | head -n1 || true)
  [ -n "$SYS_CYC" ] && CYCLE_COUNT="$SYS_CYC"
fi

# Storage info
DISK_CAP=$(trim_str "$(adb shell df -k /data 2>/dev/null | tr -d '\r' | awk 'NR==2 {gb=$2/1048576; if (gb > 0) printf "%.1f GB", gb}')")

NOW_ISO=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

CORES_FIELD=""
if [ -n "$CORES" ]; then
  CORES_FIELD="
    \"logicalCores\": ${CORES},"
fi

JSON_OUTPUT=$(cat <<EOF
{
  "schemaVersion": "1.0",
  "source": "android-script",
  "platform": "android",
  "collectedAt": "$(json_escape "$NOW_ISO")",
  "device": {
    "modelName": "$(json_escape "$MODEL_NAME")",
    "modelIdentifier": "$(json_escape "$MODEL_ID")",
    "serialNumber": "$(json_escape "$SERIAL")",
    "chipOrCpu": "$(json_escape "$CHIP")",
    "ramRaw": "$(json_escape "$RAM_RAW")",${CORES_FIELD}
    "osVersion": "$(json_escape "${ANDROID_VER:+Android $ANDROID_VER}")"
  },
  "battery": {
    "cycleCount": ${CYCLE_COUNT:-null},
    "maxCapacityPct": ${MAX_CAP_PCT:-null},
    "designCapacityMah": ${DESIGN_MAH:-null},
    "maxCapacityMah": ${MAX_MAH:-null},
    "condition": "$(json_escape "$BAT_COND")",
    "isCharging": $IS_CHARGING,
    "chargerWatts": null
  },
  "storage": {
    "mediaName": "Internal Storage",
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
