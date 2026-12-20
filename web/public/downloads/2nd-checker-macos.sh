#!/usr/bin/env zsh
# 2ndcheck.app — macOS Deep Check Script (Read-only, Optional sudo for deeper checks)
# Homepage: https://2ndcheck.app
# Outputs unified InspectionPayload v1.0 JSON and copies to clipboard via pbcopy (if available).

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

sanitize_health_str() {
  local val
  val=$(trim_str "${1:-}")
  local lower="${val:l}"
  case "$lower" in
    ""|"unknown"|"n/a"|"na"|"none"|"not supported"|"unsupported"|"not available"|"discharging"|"charging"|"null"|"-"|"--")
      printf ''
      ;;
    *)
      printf '%s' "$val"
      ;;
  esac
}

# Optional interactive sudo gate (never blocks when stdin is closed/piped/EOF)
USE_ELEVATED="false"
SUDO_PREFIX=""
if [ "${EUID:-$(id -u)}" -eq 0 ]; then
  USE_ELEVATED="true"
  SUDO_PREFIX=""
elif command -v sudo >/dev/null 2>&1 && { [ -t 0 ] || [ "${CHECKER_PROMPT_SUDO:-0}" = "1" ]; }; then
  printf '[2ndcheck.app] Run optional sudo for deeper SMART/NVMe/hardware/hosts checks? [y/N]: ' >&2
  SUDO_REPLY=""
  IFS= read -r SUDO_REPLY || SUDO_REPLY=""
  SUDO_REPLY=$(trim_str "$SUDO_REPLY")
  case "$SUDO_REPLY" in
    y|Y)
      if [ "${CHECKER_PROMPT_SUDO:-0}" = "1" ] || [ ! -r /dev/tty ]; then
        sudo -v >&2
      else
        sudo -v >&2 </dev/tty
      fi
      if [ $? -eq 0 ]; then
        USE_ELEVATED="true"
        SUDO_PREFIX="sudo -n"
      else
        printf '[2ndcheck.app] sudo skipped or failed; continuing in non-sudo mode.\n' >&2
        USE_ELEVATED="false"
        SUDO_PREFIX=""
      fi
      ;;
    *)
      printf '[2ndcheck.app] Continuing in non-sudo mode.\n' >&2
      USE_ELEVATED="false"
      SUDO_PREFIX=""
      ;;
  esac
else
  printf '[2ndcheck.app] Continuing in non-sudo mode.\n' >&2
  USE_ELEVATED="false"
  SUDO_PREFIX=""
fi

run_elevated() {
  if [ "$USE_ELEVATED" != "true" ]; then
    return 0
  fi
  if [ -n "$SUDO_PREFIX" ]; then
    sudo -n "$@" 2>/dev/null || true
  else
    "$@" 2>/dev/null || true
  fi
}

# 1. Hardware info (no sudo)
HW_INFO=$(system_profiler SPHardwareDataType 2>/dev/null || true)
MODEL_NAME=$(trim_str "$(printf '%s\n' "$HW_INFO" | awk '/Model Name:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
MODEL_ID=$(trim_str "$(printf '%s\n' "$HW_INFO" | awk '/Model Identifier:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
SERIAL=$(trim_str "$(printf '%s\n' "$HW_INFO" | awk '/Serial Number/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
CHIP=$(trim_str "$(printf '%s\n' "$HW_INFO" | awk '/Chip:|Processor Name:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
RAM_RAW=$(trim_str "$(printf '%s\n' "$HW_INFO" | awk '/Memory:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
OS_VER=$(trim_str "$(sw_vers -productVersion 2>/dev/null || printf '')")

# 2. MDM & DEP enrollment (no sudo)
MDM_OUT=$(profiles status -type enrollment 2>/dev/null || true)
DEP_ENROLLED="unknown"
MDM_ENROLLED="unknown"
if printf '%s\n' "$MDM_OUT" | grep -qi "Enrolled via DEP: Yes"; then DEP_ENROLLED="true"; fi
if printf '%s\n' "$MDM_OUT" | grep -qi "Enrolled via DEP: No"; then DEP_ENROLLED="false"; fi
if printf '%s\n' "$MDM_OUT" | grep -qi "MDM enrollment: Yes"; then MDM_ENROLLED="true"; fi
if printf '%s\n' "$MDM_OUT" | grep -qi "MDM enrollment: No"; then MDM_ENROLLED="false"; fi

# 3. Check /etc/hosts for MDM bypass & suspicious sinkhole redirects
HOSTS_FILE="${CHECKER_HOSTS_FILE:-/etc/hosts}"
HOSTS_READ="false"
HOSTS_CONTENT=""
if [[ -f "$HOSTS_FILE" && -r "$HOSTS_FILE" ]]; then
  if HOSTS_CONTENT=$(cat "$HOSTS_FILE" 2>/dev/null); then
    HOSTS_READ="true"
  fi
elif [[ "$USE_ELEVATED" == "true" ]]; then
  if [[ -n "$SUDO_PREFIX" ]]; then
    if HOSTS_CONTENT=$(sudo -n cat "$HOSTS_FILE" 2>/dev/null); then
      HOSTS_READ="true"
    else
      HOSTS_CONTENT=""
      HOSTS_READ="false"
    fi
  else
    if HOSTS_CONTENT=$(cat "$HOSTS_FILE" 2>/dev/null); then
      HOSTS_READ="true"
    else
      HOSTS_CONTENT=""
      HOSTS_READ="false"
    fi
  fi
fi

HOSTS_CHECKED="false"
HOSTS_STATUS="unreadable"
HOSTS_BLOCKED="false"
BLOCKED_JSON="[]"
SUSP_HOSTS_JSON="[]"

if [[ "$HOSTS_READ" == "true" ]]; then
  HOSTS_CHECKED="true"
  LOCAL_HOST_FULL=$(trim_str "$(hostname 2>/dev/null || uname -n 2>/dev/null || true)")
  LOCAL_HOST_SHORT=$(trim_str "$(hostname -s 2>/dev/null || printf '%s' "${LOCAL_HOST_FULL%%.*}")")

  HOSTS_PARSED=$(printf '%s\n' "$HOSTS_CONTENT" | awk -v local_short="$LOCAL_HOST_SHORT" -v local_full="$LOCAL_HOST_FULL" '
    BEGIN {
      allow["localhost"] = 1
      allow["localhost.localdomain"] = 1
      allow["localhost4"] = 1
      allow["localhost4.localdomain4"] = 1
      allow["localhost6"] = 1
      allow["localhost6.localdomain6"] = 1
      allow["broadcasthost"] = 1
      allow["ip6-localhost"] = 1
      allow["ip6-loopback"] = 1
      allow["ip6-localnet"] = 1
      allow["ip6-mcastprefix"] = 1
      allow["ip6-allnodes"] = 1
      allow["ip6-allrouters"] = 1
      allow["ip6-allhosts"] = 1

      ls = tolower(local_short)
      lf = tolower(local_full)
      if (ls != "") {
        local_allow[ls] = 1
        local_allow[ls ".localdomain"] = 1
      }
      if (lf != "") {
        local_allow[lf] = 1
        local_allow[lf ".localdomain"] = 1
      }

      apple_mdm["albert.apple.com"] = 1
      apple_mdm["iprofiles.apple.com"] = 1
      apple_mdm["mdmenrollment.apple.com"] = 1
      apple_mdm["deviceenrollment.apple.com"] = 1
      apple_mdm["gdmf.apple.com"] = 1
      apple_mdm["acmd.apple.com"] = 1
      apple_mdm["axm-app.apple.com"] = 1

      apple_blocked = 0
      nb = 0
      ns = 0
    }
    {
      gsub(/\r/, "")
      sub(/#.*/, "")
      gsub(/^[ \t]+|[ \t]+$/, "")
      if ($0 == "") next
      ip = $1
      is_sinkhole = (ip == "0.0.0.0" || ip == "127.0.0.1" || ip == "::1" || ip == "::" || ip == "127.0.1.1")
      is_local_ip = (ip == "127.0.1.1" || ip == "127.0.0.1" || ip == "::1")
      for (i = 2; i <= NF; i++) {
        h = tolower($i)
        if (h == "") continue
        if (h in apple_mdm) {
          apple_blocked = 1
          if (!(h in seen_blocked)) {
            seen_blocked[h] = 1
            blocked_order[++nb] = h
          }
        }
        if (is_sinkhole) {
          if (h in allow) continue
          if (is_local_ip && (h in local_allow)) continue
          if (!(h in seen_susp)) {
            seen_susp[h] = 1
            susp_order[++ns] = h
          }
        }
      }
    }
    END {
      printf "APPLE=%d\n", apple_blocked
      for (i = 1; i <= nb; i++) printf "BLOCKED:%s\n", blocked_order[i]
      for (i = 1; i <= ns; i++) printf "SUSP:%s\n", susp_order[i]
    }
  ')

  BLOCKED_ITEMS=""
  SUSP_ITEMS=""
  while IFS= read -r line; do
    case "$line" in
      APPLE=1) HOSTS_BLOCKED="true" ;;
      BLOCKED:*)
        dom="${line#BLOCKED:}"
        [[ -n "$dom" ]] && BLOCKED_ITEMS="${BLOCKED_ITEMS:+${BLOCKED_ITEMS}, }\"$(json_escape "$dom")\""
        ;;
      SUSP:*)
        dom="${line#SUSP:}"
        [[ -n "$dom" ]] && SUSP_ITEMS="${SUSP_ITEMS:+${SUSP_ITEMS}, }\"$(json_escape "$dom")\""
        ;;
    esac
  done <<< "$HOSTS_PARSED"

  BLOCKED_JSON="[${BLOCKED_ITEMS}]"
  SUSP_HOSTS_JSON="[${SUSP_ITEMS}]"
  if [[ -n "$SUSP_ITEMS" || -n "$BLOCKED_ITEMS" ]]; then
    HOSTS_STATUS="suspicious"
  else
    HOSTS_STATUS="clean"
  fi
fi

# 4. SIP status
SIP_OUT=$(csrutil status 2>/dev/null || true)
SIP_ENABLED="unknown"
if printf '%s\n' "$SIP_OUT" | grep -qi "enabled"; then SIP_ENABLED="true"; fi
if printf '%s\n' "$SIP_OUT" | grep -qi "disabled"; then SIP_ENABLED="false"; fi

# 5. Battery & USB-C PD Charger via ioreg + system_profiler
PWR_INFO=$(system_profiler SPPowerDataType 2>/dev/null || true)
CYCLE_COUNT=$(printf '%s\n' "$PWR_INFO" | awk '/Cycle Count:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}' | tr -dc '0-9')
BAT_COND=$(sanitize_health_str "$(printf '%s\n' "$PWR_INFO" | awk '/Condition:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
MAX_CAP_PCT=$(printf '%s\n' "$PWR_INFO" | awk '/Maximum Capacity:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}' | tr -dc '0-9')
CHARGER_WATTS=$(printf '%s\n' "$PWR_INFO" | awk '/Wattage \(W\):/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}' | tr -dc '0-9')

IOREG_BAT=$(ioreg -rw0 -c AppleSmartBattery 2>/dev/null || true)
DESIGN_MAH=$(printf '%s\n' "$IOREG_BAT" | awk '/"DesignCapacity" =/ {sub(/^[^=]*=[[:space:]]*/, ""); print; exit}' | tr -dc '0-9')
MAX_MAH=$(printf '%s\n' "$IOREG_BAT" | awk '/"AppleRawMaxCapacity" =/ {sub(/^[^=]*=[[:space:]]*/, ""); print; exit}' | tr -dc '0-9')
IS_CHARGING=$(trim_str "$(printf '%s\n' "$IOREG_BAT" | awk '/"IsCharging" =/ {sub(/^[^=]*=[[:space:]]*/, ""); print; exit}')")
[[ "$IS_CHARGING" == "Yes" ]] && IS_CHARGING="true" || IS_CHARGING="false"

if [[ -z "$MAX_CAP_PCT" && -n "$DESIGN_MAH" && -n "$MAX_MAH" ]] && (( DESIGN_MAH > 0 && MAX_MAH > 0 )); then
  MAX_CAP_PCT=$(( (MAX_MAH * 100 + DESIGN_MAH / 2) / DESIGN_MAH ))
fi

# 6. Storage SMART basic status (SPNVMeDataType with SPStorageDataType / diskutil fallback + optional elevated smartctl)
NVME_INFO=$(system_profiler SPNVMeDataType 2>/dev/null || true)
SMART_STATUS=$(trim_str "$(printf '%s\n' "$NVME_INFO" | awk '/S\.M\.A\.R\.T\. status:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
DISK_CAP=$(trim_str "$(printf '%s\n' "$NVME_INFO" | awk '/Capacity:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
DISK_NAME=$(trim_str "$(printf '%s\n' "$NVME_INFO" | awk '/Model:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")

if [[ -z "$SMART_STATUS" || -z "$DISK_CAP" || -z "$DISK_NAME" ]]; then
  STORAGE_INFO=$(system_profiler SPStorageDataType 2>/dev/null || true)
  if [[ -z "$SMART_STATUS" ]]; then
    SMART_STATUS=$(trim_str "$(printf '%s\n' "$STORAGE_INFO" | awk '/S\.M\.A\.R\.T\. Status:|SMART Status:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
  fi
  if [[ -z "$DISK_CAP" ]]; then
    DISK_CAP=$(trim_str "$(printf '%s\n' "$STORAGE_INFO" | awk '/Capacity:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
  fi
  if [[ -z "$DISK_NAME" ]]; then
    DISK_NAME=$(trim_str "$(printf '%s\n' "$STORAGE_INFO" | awk '/Device Name:|Media Name:|Volume Name:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
  fi
fi

if [[ -z "$SMART_STATUS" || -z "$DISK_CAP" || -z "$DISK_NAME" ]]; then
  DISKUTIL_INFO=$(diskutil info / 2>/dev/null || true)
  if [[ -z "$SMART_STATUS" ]]; then
    SMART_STATUS=$(trim_str "$(printf '%s\n' "$DISKUTIL_INFO" | awk '/SMART Status:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
  fi
  if [[ -z "$DISK_CAP" ]]; then
    DISK_CAP=$(trim_str "$(printf '%s\n' "$DISKUTIL_INFO" | awk '/Disk Size:|Container Total Space:/ {sub(/^[^:]*:[[:space:]]*/, ""); sub(/[[:space:]]*\(.*/, ""); print; exit}')")
  fi
  if [[ -z "$DISK_NAME" ]]; then
    DISK_NAME=$(trim_str "$(printf '%s\n' "$DISKUTIL_INFO" | awk '/Device \/ Media Name:|Volume Name:/ {sub(/^[^:]*:[[:space:]]*/, ""); print; exit}')")
  fi
fi

SMART_STATUS=$(sanitize_health_str "$SMART_STATUS")

PERCENTAGE_USED=""
TBW_TB=""
if [[ "$USE_ELEVATED" == "true" ]] && command -v smartctl >/dev/null 2>&1; then
  SMARTCTL_OUT=$(run_elevated smartctl -a /dev/disk0)
  if [[ -n "$SMARTCTL_OUT" ]]; then
    PCT_RAW=$(printf '%s\n' "$SMARTCTL_OUT" | LC_ALL=C awk '/[Pp]ercentage[[:space:]]+[Uu]sed:/ {sub(/^[^:]*:[[:space:]]*/, ""); sub(/[\[(].*/, ""); gsub(/[^0-9]/, ""); if ($0 != "") printf "%d", $0 + 0; exit}')
    if [[ "$PCT_RAW" =~ ^[0-9]+$ ]]; then
      PERCENTAGE_USED="$PCT_RAW"
    fi
    TBW_RAW=$(printf '%s\n' "$SMARTCTL_OUT" | LC_ALL=C awk '/[Dd]ata[[:space:]]+[Uu]nits[[:space:]]+[Ww]ritten:/ {sub(/^[^:]*:[[:space:]]*/, ""); sub(/[\[(].*/, ""); gsub(/[^0-9]/, ""); if ($0 != "") printf "%.1f", ($0 + 0) * 512000 / 1000000000000; exit}')
    if [[ "$TBW_RAW" =~ ^[0-9]+([.][0-9]+)?$ ]]; then
      TBW_TB="$TBW_RAW"
    fi
    if [[ -z "$SMART_STATUS" ]]; then
      if printf '%s\n' "$SMARTCTL_OUT" | grep -qi "overall-health self-assessment test result: PASSED"; then
        SMART_STATUS="Passed"
      elif printf '%s\n' "$SMARTCTL_OUT" | grep -qi "overall-health self-assessment test result: FAILED"; then
        SMART_STATUS="Failed"
      elif printf '%s\n' "$SMARTCTL_OUT" | grep -qi "SMART Health Status: OK"; then
        SMART_STATUS="Passed"
      fi
    fi
  fi
fi

NOW_ISO=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

BATTERY_BLOCK=""
if [[ -n "$IOREG_BAT" || -n "$CYCLE_COUNT" || -n "$MAX_CAP_PCT" || -n "$BAT_COND" ]]; then
  BATTERY_BLOCK=$(cat <<BATEOF
  "battery": {
    "cycleCount": ${CYCLE_COUNT:-null},
    "maxCapacityPct": ${MAX_CAP_PCT:-null},
    "designCapacityMah": ${DESIGN_MAH:-null},
    "maxCapacityMah": ${MAX_MAH:-null},
    "condition": "$(json_escape "$BAT_COND")",
    "isCharging": $IS_CHARGING,
    "chargerWatts": ${CHARGER_WATTS:-null}
  },
BATEOF
)
fi

PERCENTAGE_USED_FIELD=""
if [[ "$PERCENTAGE_USED" =~ ^[0-9]+$ ]]; then
  PERCENTAGE_USED_FIELD=",
    \"percentageUsed\": ${PERCENTAGE_USED}"
fi

TBW_TB_FIELD=""
if [[ "$TBW_TB" =~ ^[0-9]+([.][0-9]+)?$ ]]; then
  TBW_TB_FIELD=",
    \"tbwTb\": ${TBW_TB}"
fi

JSON_OUTPUT=$(cat <<EOF
{
  "schemaVersion": "1.0",
  "source": "macos-script",
  "platform": "macos",
  "collectedAt": "$(json_escape "$NOW_ISO")",
  "device": {
    "modelName": "$(json_escape "$MODEL_NAME")",
    "modelIdentifier": "$(json_escape "$MODEL_ID")",
    "serialNumber": "$(json_escape "$SERIAL")",
    "chipOrCpu": "$(json_escape "$CHIP")",
    "ramRaw": "$(json_escape "$RAM_RAW")",
    "osVersion": "$(json_escape "$OS_VER")"
  },
  "security": {
    "depEnrolled": $( [[ "$DEP_ENROLLED" == "true" || "$DEP_ENROLLED" == "false" ]] && printf '%s' "$DEP_ENROLLED" || printf 'null' ),
    "mdmEnrolled": $( [[ "$MDM_ENROLLED" == "true" || "$MDM_ENROLLED" == "false" ]] && printf '%s' "$MDM_ENROLLED" || printf 'null' ),
    "hostsAppleBlocked": $HOSTS_BLOCKED,
    "blockedDomains": $BLOCKED_JSON,
    "hostsChecked": $HOSTS_CHECKED,
    "hostsStatus": "$HOSTS_STATUS",
    "suspiciousHostsEntries": $SUSP_HOSTS_JSON,
    "sipEnabled": $( [[ "$SIP_ENABLED" == "true" || "$SIP_ENABLED" == "false" ]] && printf '%s' "$SIP_ENABLED" || printf 'null' )
  },
${BATTERY_BLOCK:+${BATTERY_BLOCK}
}  "storage": {
    "mediaName": "$(json_escape "$DISK_NAME")",
    "capacityRaw": "$(json_escape "$DISK_CAP")",
    "smartStatus": "$(json_escape "$SMART_STATUS")"${PERCENTAGE_USED_FIELD}${TBW_TB_FIELD}
  }
}
EOF
)

printf '%s\n' "$JSON_OUTPUT"
if command -v pbcopy >/dev/null 2>&1; then
  printf '%s' "$JSON_OUTPUT" | pbcopy
  printf '\n[2ndcheck.app] Copied JSON to clipboard. Paste it into the Web UI.\n' >&2
else
  printf '\n[2ndcheck.app] JSON printed above. Copy and paste it into the Web UI.\n' >&2
fi
