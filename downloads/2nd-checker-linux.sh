#!/usr/bin/env bash
# 2ndcheck.app — Linux Deep Check Script (Read-only, Optional sudo for deeper checks)
# Homepage: https://2ndcheck.app
# Usage: bash 2nd-checker-linux.sh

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

sanitize_placeholder() {
  local val lower
  val=$(trim_str "${1:-}")
  lower=$(printf '%s' "$val" | tr '[:upper:]' '[:lower:]')
  case "$lower" in
    ""|"unknown"|"n/a"|"na"|"none"|"not supported"|"unsupported"|"not available"|"not specified"|"to be filled by o.e.m."|"default string"|"system serial number"|"system manufacturer"|"system product name"|"system version"|"discharging"|"charging"|"null"|"-"|"--")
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

# 1. Hardware info (sysfs + optional dmidecode fallback)
VENDOR=""
for f in /sys/class/dmi/id/sys_vendor /sys/class/dmi/id/board_vendor; do
  if [ -r "$f" ]; then
    VENDOR=$(sanitize_placeholder "$(cat "$f" 2>/dev/null || true)")
    [ -n "$VENDOR" ] && break
  fi
done

PRODUCT=""
for f in /sys/class/dmi/id/product_name /sys/class/dmi/id/board_name; do
  if [ -r "$f" ]; then
    PRODUCT=$(sanitize_placeholder "$(cat "$f" 2>/dev/null || true)")
    [ -n "$PRODUCT" ] && break
  fi
done

MODEL_ID=""
if [ -r /sys/class/dmi/id/product_version ]; then
  MODEL_ID=$(sanitize_placeholder "$(cat /sys/class/dmi/id/product_version 2>/dev/null || true)")
fi

SERIAL=""
if [ -r /sys/class/dmi/id/product_serial ]; then
  SERIAL=$(sanitize_placeholder "$(cat /sys/class/dmi/id/product_serial 2>/dev/null || true)")
fi

if [ "$USE_ELEVATED" = "true" ] && command -v dmidecode >/dev/null 2>&1; then
  if [ -z "$SERIAL" ]; then
    SERIAL=$(sanitize_placeholder "$(run_elevated dmidecode -s system-serial-number)")
  fi
  if [ -z "$VENDOR" ]; then
    VENDOR=$(sanitize_placeholder "$(run_elevated dmidecode -s system-manufacturer)")
  fi
  if [ -z "$PRODUCT" ]; then
    PRODUCT=$(sanitize_placeholder "$(run_elevated dmidecode -s system-product-name)")
  fi
fi

MODEL_NAME=""
if [ -n "$VENDOR" ] && [ -n "$PRODUCT" ]; then
  case "$PRODUCT" in
    "$VENDOR"*) MODEL_NAME="$PRODUCT" ;;
    *) MODEL_NAME="$VENDOR $PRODUCT" ;;
  esac
elif [ -n "$PRODUCT" ]; then
  MODEL_NAME="$PRODUCT"
elif [ -n "$VENDOR" ]; then
  MODEL_NAME="$VENDOR"
else
  MODEL_NAME="Linux Device"
fi

CPU=""
if command -v lscpu >/dev/null 2>&1; then
  CPU=$(trim_str "$(lscpu 2>/dev/null | awk -F: '/^Model name:/ {sub(/^[[:space:]]+/, "", $2); print $2; exit}')")
fi
if [ -z "$CPU" ] && [ -r /proc/cpuinfo ]; then
  CPU=$(trim_str "$(awk -F: '/^(model name|Hardware|Processor|cpu model)[[:space:]]*:/ {sub(/^[[:space:]]+/, "", $2); print $2; exit}' /proc/cpuinfo 2>/dev/null)")
fi

CORES=""
if command -v nproc >/dev/null 2>&1; then
  CORES=$(nproc 2>/dev/null | tr -dc '0-9')
fi
if [ -z "$CORES" ] && [ -r /proc/cpuinfo ]; then
  CORES=$(grep -c '^processor' /proc/cpuinfo 2>/dev/null | tr -dc '0-9')
fi

RAM_RAW=""
if command -v free >/dev/null 2>&1; then
  RAM_RAW=$(trim_str "$(free -h 2>/dev/null | awk '/^Mem:/ {print $2; exit}')")
fi
if [ -z "$RAM_RAW" ] && [ -r /proc/meminfo ]; then
  RAM_RAW=$(trim_str "$(awk '/^MemTotal:/ {printf "%.1f GB", $2/1048576; exit}' /proc/meminfo 2>/dev/null)")
fi

OS_VER=""
if [ -r /etc/os-release ]; then
  OS_VER=$(trim_str "$(awk -F= '/^PRETTY_NAME=/ {gsub(/^"|"$/, "", $2); print $2; exit}' /etc/os-release 2>/dev/null)")
fi
if [ -z "$OS_VER" ]; then
  OS_VER=$(trim_str "$(uname -sr 2>/dev/null || echo "Linux")")
fi

GPU=""
if command -v lspci >/dev/null 2>&1; then
  GPU=$(trim_str "$(lspci 2>/dev/null | awk -F': ' '/VGA compatible controller|3D controller|Display controller/ {print $2; exit}')")
fi

# 2. Battery info (sysfs + upower; never use current charge level as maxCapacityPct)
BAT_FOUND=""
CYCLE_COUNT=""
MAX_CAP_PCT=""
DESIGN_MAH=""
MAX_MAH=""
BAT_COND=""
IS_CHARGING="false"

for bat_dir in /sys/class/power_supply/BAT*; do
  if [ -d "$bat_dir" ]; then
    BAT_FOUND="1"
    if [ -r "$bat_dir/cycle_count" ]; then
      raw_cyc=$(tr -d '[:space:]' < "$bat_dir/cycle_count" 2>/dev/null || true)
      if [[ "$raw_cyc" =~ ^[0-9]+$ ]]; then
        CYCLE_COUNT="$raw_cyc"
      fi
    fi

    if [ -r "$bat_dir/charge_full_design" ] && [ -r "$bat_dir/charge_full" ]; then
      c_design=$(tr -dc '0-9' < "$bat_dir/charge_full_design" 2>/dev/null || true)
      c_full=$(tr -dc '0-9' < "$bat_dir/charge_full" 2>/dev/null || true)
      if [ -n "$c_design" ] && [ -n "$c_full" ] && [ "$c_design" -gt 0 ] 2>/dev/null; then
        DESIGN_MAH=$(( c_design / 1000 ))
        MAX_MAH=$(( c_full / 1000 ))
        MAX_CAP_PCT=$(( (c_full * 100 + c_design / 2) / c_design ))
      fi
    elif [ -r "$bat_dir/energy_full_design" ] && [ -r "$bat_dir/energy_full" ]; then
      e_design=$(tr -dc '0-9' < "$bat_dir/energy_full_design" 2>/dev/null || true)
      e_full=$(tr -dc '0-9' < "$bat_dir/energy_full" 2>/dev/null || true)
      if [ -n "$e_design" ] && [ -n "$e_full" ] && [ "$e_design" -gt 0 ] 2>/dev/null; then
        MAX_CAP_PCT=$(( (e_full * 100 + e_design / 2) / e_design ))
        volt_uv=""
        if [ -r "$bat_dir/voltage_min_design" ]; then
          volt_uv=$(tr -dc '0-9' < "$bat_dir/voltage_min_design" 2>/dev/null || true)
        elif [ -r "$bat_dir/voltage_now" ]; then
          volt_uv=$(tr -dc '0-9' < "$bat_dir/voltage_now" 2>/dev/null || true)
        fi
        if [ -n "$volt_uv" ] && [ "$volt_uv" -gt 0 ] 2>/dev/null; then
          DESIGN_MAH=$(( e_design * 1000 / volt_uv ))
          MAX_MAH=$(( e_full * 1000 / volt_uv ))
        fi
      fi
    fi

    if [ -r "$bat_dir/status" ]; then
      bat_status=$(trim_str "$(cat "$bat_dir/status" 2>/dev/null || true)")
      if [ "$bat_status" = "Charging" ]; then
        IS_CHARGING="true"
      fi
    fi

    if [ -r "$bat_dir/health" ]; then
      raw_health=$(sanitize_placeholder "$(cat "$bat_dir/health" 2>/dev/null || true)")
      case "$(printf '%s' "$raw_health" | tr '[:upper:]' '[:lower:]')" in
        good|normal|ok|overheat|dead|"over voltage"|cold|"unspecified failure")
          BAT_COND="$raw_health"
          ;;
        *)
          BAT_COND=""
          ;;
      esac
    fi
    break
  fi
done

if command -v upower >/dev/null 2>&1; then
  UPOWER_BAT=$(upower -e 2>/dev/null | grep -m1 '/battery_' || true)
  if [ -n "$UPOWER_BAT" ]; then
    BAT_FOUND="1"
    UPOWER_INFO=$(upower -i "$UPOWER_BAT" 2>/dev/null || true)
    if [ -z "$MAX_CAP_PCT" ]; then
      UP_CAP=$(echo "$UPOWER_INFO" | awk '/^[[:space:]]*capacity:/ {gsub(/%/, "", $2); if ($2+0 > 0) printf "%d", $2; exit}')
      [[ "$UP_CAP" =~ ^[0-9]+$ ]] && MAX_CAP_PCT="$UP_CAP"
    fi
    if [ -z "$CYCLE_COUNT" ]; then
      UP_CYC=$(echo "$UPOWER_INFO" | awk '/^[[:space:]]*charge-cycles:/ {print $2; exit}')
      [[ "$UP_CYC" =~ ^[0-9]+$ ]] && CYCLE_COUNT="$UP_CYC"
    fi
    if [ "$IS_CHARGING" != "true" ]; then
      UP_STATE=$(echo "$UPOWER_INFO" | awk '/^[[:space:]]*state:/ {print $2; exit}')
      [ "$UP_STATE" = "charging" ] && IS_CHARGING="true"
    fi
  fi
fi

# 3. Storage info (lsblk + smartctl/nvme when readable or elevated + udisksctl fallback)
DISK_DEV=""
DISK_NAME=""
DISK_CAP=""
SMART_STATUS=""
PERCENTAGE_USED=""
TBW_TB=""

if command -v lsblk >/dev/null 2>&1; then
  DISK_LINE=$(lsblk -d -b -n -o NAME,TYPE,SIZE,MODEL 2>/dev/null | awk '$2 == "disk" && $1 !~ /^(loop|ram|zram|sr)/ {print; exit}')
  if [ -n "$DISK_LINE" ]; then
    DISK_DEV=$(echo "$DISK_LINE" | awk '{print $1}')
    DISK_BYTES=$(echo "$DISK_LINE" | awk '{print $3}' | tr -dc '0-9')
    DISK_NAME=$(sanitize_placeholder "$(echo "$DISK_LINE" | awk '{$1=""; $2=""; $3=""; sub(/^[[:space:]]+/, ""); print}')")
    if [ -n "$DISK_BYTES" ] && [ "$DISK_BYTES" -gt 0 ] 2>/dev/null; then
      DISK_CAP=$(awk -v b="$DISK_BYTES" 'BEGIN { if (b >= 1000000000000) printf "%.2f TB", b/1000000000000; else printf "%.1f GB", b/1000000000 }')
    fi
  fi
fi

if [ -n "$DISK_DEV" ] && command -v smartctl >/dev/null 2>&1; then
  SMART_OUT=""
  if [ "$USE_ELEVATED" = "true" ]; then
    SMART_OUT=$(run_elevated smartctl -H -A "/dev/$DISK_DEV")
  elif [ -r "/dev/$DISK_DEV" ]; then
    SMART_OUT=$(smartctl -H -A "/dev/$DISK_DEV" 2>/dev/null || true)
  fi
  if [ -n "$SMART_OUT" ]; then
    if printf '%s\n' "$SMART_OUT" | grep -qi "overall-health self-assessment test result: PASSED"; then
      SMART_STATUS="Passed"
    elif printf '%s\n' "$SMART_OUT" | grep -qi "overall-health self-assessment test result: FAILED"; then
      SMART_STATUS="Failed"
    elif printf '%s\n' "$SMART_OUT" | grep -qi "SMART Health Status: OK"; then
      SMART_STATUS="Passed"
    fi
    PCT_RAW=$(printf '%s\n' "$SMART_OUT" | LC_ALL=C awk '/[Pp]ercentage[[:space:]]+[Uu]sed:/ {sub(/^[^:]*:[[:space:]]*/, ""); sub(/[\[(].*/, ""); gsub(/[^0-9]/, ""); if ($0 != "") printf "%d", $0 + 0; exit}')
    if [[ "$PCT_RAW" =~ ^[0-9]+$ ]]; then
      PERCENTAGE_USED="$PCT_RAW"
    fi
    TBW_RAW=$(printf '%s\n' "$SMART_OUT" | LC_ALL=C awk '/[Dd]ata[[:space:]]+[Uu]nits[[:space:]]+[Ww]ritten:/ {sub(/^[^:]*:[[:space:]]*/, ""); sub(/[\[(].*/, ""); gsub(/[^0-9]/, ""); if ($0 != "") printf "%.1f", ($0 + 0) * 512000 / 1000000000000; exit}')
    if [[ "$TBW_RAW" =~ ^[0-9]+([.][0-9]+)?$ ]]; then
      TBW_TB="$TBW_RAW"
    fi
  fi
fi

if [ -n "$DISK_DEV" ] && command -v nvme >/dev/null 2>&1; then
  IS_NVME_DEV="false"
  case "$DISK_DEV" in
    nvme*) IS_NVME_DEV="true" ;;
    *) [ -b "/dev/$DISK_DEV" ] && IS_NVME_DEV="true" ;;
  esac
  if [ "$IS_NVME_DEV" = "true" ]; then
    NVME_LOG=""
    if [ "$USE_ELEVATED" = "true" ]; then
      NVME_LOG=$(run_elevated nvme smart-log "/dev/$DISK_DEV")
    elif [ -r "/dev/$DISK_DEV" ]; then
      NVME_LOG=$(nvme smart-log "/dev/$DISK_DEV" 2>/dev/null || true)
    fi
    if [ -n "$NVME_LOG" ]; then
      CRIT_FLAG=$(printf '%s\n' "$NVME_LOG" | awk '/^[[:space:]]*critical_warning[[:space:]]*:/ {sub(/^[^:]*:[[:space:]]*/, ""); gsub(/[[:space:]]/, ""); val = tolower($0); if (val ~ /^(0|0x0+)$/) print "0"; else if (val != "") print "1"; exit}')
      if [ "$CRIT_FLAG" = "1" ]; then
        SMART_STATUS="Failed"
      elif [ "$CRIT_FLAG" = "0" ] && [ -z "$SMART_STATUS" ]; then
        SMART_STATUS="Passed"
      fi
      if [ -z "$PERCENTAGE_USED" ]; then
        NVME_PCT=$(printf '%s\n' "$NVME_LOG" | LC_ALL=C awk '/^[[:space:]]*percentage_used[[:space:]]*:/ {sub(/^[^:]*:[[:space:]]*/, ""); sub(/[\[(].*/, ""); gsub(/[^0-9]/, ""); if ($0 != "") printf "%d", $0 + 0; exit}')
        if [[ "$NVME_PCT" =~ ^[0-9]+$ ]]; then
          PERCENTAGE_USED="$NVME_PCT"
        fi
      fi
      if [ -z "$TBW_TB" ]; then
        NVME_TBW=$(printf '%s\n' "$NVME_LOG" | LC_ALL=C awk '/^[[:space:]]*data_units_written[[:space:]]*:/ {sub(/^[^:]*:[[:space:]]*/, ""); sub(/[\[(].*/, ""); gsub(/[^0-9]/, ""); if ($0 != "") printf "%.1f", ($0 + 0) * 512000 / 1000000000000; exit}')
        if [[ "$NVME_TBW" =~ ^[0-9]+([.][0-9]+)?$ ]]; then
          TBW_TB="$NVME_TBW"
        fi
      fi
    fi
  fi
fi

# Fallback: read SMART health via udisks2 without sudo (works for SATA & NVMe on desktop Linux)
if [ -z "$SMART_STATUS" ] && [ -n "$DISK_DEV" ] && command -v udisksctl >/dev/null 2>&1; then
  DRIVE_OBJ=$(udisksctl info -b "/dev/$DISK_DEV" 2>/dev/null | awk -F"'" '/Drive:/ {print $2; exit}')
  DRIVE_ID="${DRIVE_OBJ##*/}"
  if [ -n "$DRIVE_ID" ]; then
    UDISKS_DRV=$(udisksctl info -d "$DRIVE_ID" 2>/dev/null || true)
    ATA_FAILING=$(echo "$UDISKS_DRV" | awk '/SmartFailing:/ {print tolower($2); exit}')
    if [ "$ATA_FAILING" = "false" ]; then
      SMART_STATUS="Passed"
    elif [ "$ATA_FAILING" = "true" ]; then
      SMART_STATUS="Failed"
    else
      NVME_UPDATED=$(echo "$UDISKS_DRV" | awk '/SmartUpdated:/ {print $2; exit}')
      NVME_CRIT=$(echo "$UDISKS_DRV" | awk -F: '/SmartCriticalWarning:/ {sub(/^[[:space:]]+/, "", $2); print $2; exit}')
      if [ -n "$NVME_CRIT" ] && [ "$NVME_CRIT" != "0" ] && [ "$NVME_CRIT" != "none" ]; then
        SMART_STATUS="Failed"
      elif [ -n "$NVME_UPDATED" ] && [ "$NVME_UPDATED" != "0" ] 2>/dev/null; then
        SMART_STATUS="Passed"
      fi
    fi
  fi
fi

# 4. Security / Enterprise Enrollment & /etc/hosts inspection
MDM_ENROLLED="false"
if command -v realm >/dev/null 2>&1 && [ -n "$(realm list 2>/dev/null || true)" ]; then
  MDM_ENROLLED="true"
elif [ -f /etc/sssd/sssd.conf ]; then
  MDM_ENROLLED="true"
elif command -v systemctl >/dev/null 2>&1; then
  for svc in fleetd intune-daemon landscape-client jumpcloud-agent; do
    if systemctl is-active --quiet "$svc" 2>/dev/null; then
      MDM_ENROLLED="true"
      break
    fi
  done
fi

HOSTS_FILE="${CHECKER_HOSTS_FILE:-/etc/hosts}"
HOSTS_READ="false"
HOSTS_CONTENT=""
if [ -f "$HOSTS_FILE" ] && [ -r "$HOSTS_FILE" ]; then
  if HOSTS_CONTENT=$(cat "$HOSTS_FILE" 2>/dev/null); then
    HOSTS_READ="true"
  fi
elif [ "$USE_ELEVATED" = "true" ]; then
  if [ -n "$SUDO_PREFIX" ]; then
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
HOSTS_APPLE_BLOCKED="false"
BLOCKED_JSON="[]"
SUSP_HOSTS_JSON="[]"

if [ "$HOSTS_READ" = "true" ]; then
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

      platform_mdm["enrollment.manage.microsoft.com"] = 1
      platform_mdm["enterpriseregistration.windows.net"] = 1
      platform_mdm["landscape.canonical.com"] = 1
      platform_mdm["jumpcloud.com"] = 1
      platform_mdm["fleetdm.com"] = 1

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
        } else if (h in platform_mdm) {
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
      APPLE=1) HOSTS_APPLE_BLOCKED="true" ;;
      BLOCKED:*)
        dom="${line#BLOCKED:}"
        [ -n "$dom" ] && BLOCKED_ITEMS="${BLOCKED_ITEMS:+${BLOCKED_ITEMS}, }\"$(json_escape "$dom")\""
        ;;
      SUSP:*)
        dom="${line#SUSP:}"
        [ -n "$dom" ] && SUSP_ITEMS="${SUSP_ITEMS:+${SUSP_ITEMS}, }\"$(json_escape "$dom")\""
        ;;
    esac
  done <<< "$HOSTS_PARSED"

  BLOCKED_JSON="[${BLOCKED_ITEMS}]"
  SUSP_HOSTS_JSON="[${SUSP_ITEMS}]"
  if [ -n "$SUSP_ITEMS" ] || [ -n "$BLOCKED_ITEMS" ]; then
    HOSTS_STATUS="suspicious"
  else
    HOSTS_STATUS="clean"
  fi
fi

NOW_ISO=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

BATTERY_BLOCK=""
if [ -n "$BAT_FOUND" ]; then
  BATTERY_BLOCK="  \"battery\": {
    \"cycleCount\": ${CYCLE_COUNT:-null},
    \"maxCapacityPct\": ${MAX_CAP_PCT:-null},
    \"designCapacityMah\": ${DESIGN_MAH:-null},
    \"maxCapacityMah\": ${MAX_MAH:-null},
    \"condition\": \"$(json_escape "$BAT_COND")\",
    \"isCharging\": $IS_CHARGING,
    \"chargerWatts\": null
  },"
fi

GPU_FIELD=""
if [ -n "$GPU" ]; then
  GPU_FIELD="
    \"gpuRenderer\": \"$(json_escape "$GPU")\","
fi

CORES_FIELD=""
if [ -n "$CORES" ]; then
  CORES_FIELD="
    \"logicalCores\": ${CORES},"
fi

MODEL_ID_FIELD=""
if [ -n "$MODEL_ID" ]; then
  MODEL_ID_FIELD="
    \"modelIdentifier\": \"$(json_escape "$MODEL_ID")\","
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
  "source": "linux-script",
  "platform": "linux",
  "collectedAt": "$(json_escape "$NOW_ISO")",
  "device": {
    "modelName": "$(json_escape "$MODEL_NAME")",${MODEL_ID_FIELD}
    "serialNumber": "$(json_escape "$SERIAL")",
    "chipOrCpu": "$(json_escape "$CPU")",
    "ramRaw": "$(json_escape "$RAM_RAW")",${GPU_FIELD}${CORES_FIELD}
    "osVersion": "$(json_escape "$OS_VER")"
  },
  "security": {
    "depEnrolled": false,
    "mdmEnrolled": ${MDM_ENROLLED},
    "hostsAppleBlocked": ${HOSTS_APPLE_BLOCKED},
    "blockedDomains": ${BLOCKED_JSON},
    "hostsChecked": ${HOSTS_CHECKED},
    "hostsStatus": "${HOSTS_STATUS}",
    "suspiciousHostsEntries": ${SUSP_HOSTS_JSON},
    "sipEnabled": null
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

if [ -n "${WAYLAND_DISPLAY:-}" ] && command -v wl-copy >/dev/null 2>&1; then
  printf '%s' "$JSON_OUTPUT" | wl-copy >/dev/null 2>&1 && echo "[2ndcheck.app] Copied JSON to clipboard. Paste it into the Web UI." >&2
elif [ -n "${DISPLAY:-}" ] && command -v xclip >/dev/null 2>&1; then
  printf '%s' "$JSON_OUTPUT" | xclip -selection clipboard >/dev/null 2>&1 && echo "[2ndcheck.app] Copied JSON to clipboard. Paste it into the Web UI." >&2
elif [ -n "${DISPLAY:-}" ] && command -v xsel >/dev/null 2>&1; then
  printf '%s' "$JSON_OUTPUT" | xsel --clipboard --input >/dev/null 2>&1 && echo "[2ndcheck.app] Copied JSON to clipboard. Paste it into the Web UI." >&2
else
  echo "[2ndcheck.app] JSON printed above. Copy and paste it into the Web UI." >&2
fi
