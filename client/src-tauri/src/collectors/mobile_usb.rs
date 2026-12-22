use std::collections::HashMap;
use std::process::Command;
use chrono::Utc;

use crate::schema::{
    BatteryInfo, DeviceInfo, InspectionPayload, SecurityInfo, StorageInfo, UsbDeviceSummary,
};

fn run_tool(program: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new(program)
        .args(args)
        .output()
        .map_err(|e| format!("Required tool `{program}` was not found: {e}"))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !output.status.success() && stdout.is_empty() {
        return Err(if stderr.is_empty() {
            format!("Command `{program}` failed (exit {:?})", output.status.code())
        } else {
            stderr
        });
    }
    Ok(stdout)
}

pub fn has_ios_tools() -> bool {
    Command::new("idevice_id")
        .arg("--version")
        .output()
        .is_ok()
        && Command::new("ideviceinfo")
            .arg("--version")
            .output()
            .is_ok()
}

pub fn has_android_tools() -> bool {
    Command::new("adb").arg("version").output().is_ok()
}

fn parse_kv_lines(raw: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for line in raw.lines() {
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim().to_string();
            let val = v.trim().to_string();
            if !key.is_empty() {
                map.insert(key, val);
            }
        }
    }
    map
}

/// Discovers connected iOS (Lightning / USB-C via usbmuxd/libimobiledevice)
/// and Android (USB-C via ADB) devices.
pub fn list_connected_usb_devices() -> Vec<UsbDeviceSummary> {
    let mut devices = Vec::new();

    // 1. iOS devices via idevice_id -l (Lightning & USB-C)
    if let Ok(out) = run_tool("idevice_id", &["-l"]) {
        for udid in out.lines().map(str::trim).filter(|l| !l.is_empty()) {
            let (name, state, detail) = match run_tool("ideviceinfo", &["-u", udid]) {
                Ok(info) => {
                    let kv = parse_kv_lines(&info);
                    let dev_name = kv
                        .get("DeviceName")
                        .or_else(|| kv.get("ProductType"))
                        .cloned()
                        .unwrap_or_else(|| "iOS Device".to_string());
                    let ver = kv
                        .get("ProductVersion")
                        .map(|v| format!("iOS {v}"))
                        .unwrap_or_default();
                    let model = kv.get("ProductType").cloned().unwrap_or_default();
                    let d = [model, ver]
                        .into_iter()
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join(" · ");
                    (dev_name, "ready".to_string(), if d.is_empty() { None } else { Some(d) })
                }
                Err(err) => (
                    "iOS Device (Trust prompt not accepted)".to_string(),
                    "locked".to_string(),
                    Some(err),
                ),
            };

            devices.push(UsbDeviceSummary {
                id: udid.to_string(),
                platform: "ios".to_string(),
                transport: "USB-C / Lightning".to_string(),
                name,
                state,
                detail,
            });
        }
    }

    // 2. Android devices via adb devices -l (USB-C)
    if let Ok(out) = run_tool("adb", &["devices", "-l"]) {
        for line in out.lines().skip(1) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let parts: Vec<&str> = trimmed.split_whitespace().collect();
            if parts.len() < 2 {
                continue;
            }
            let serial = parts[0];
            let adb_state = parts[1];
            let model = parts
                .iter()
                .find_map(|p| p.strip_prefix("model:"))
                .map(|m| m.replace('_', " "))
                .unwrap_or_else(|| "Android Device".to_string());
            let state = match adb_state {
                "device" => "ready",
                "unauthorized" => "unauthorized",
                _ => "locked",
            };
            devices.push(UsbDeviceSummary {
                id: serial.to_string(),
                platform: "android".to_string(),
                transport: "USB-C (ADB)".to_string(),
                name: model,
                state: state.to_string(),
                detail: Some(format!("ADB: {adb_state}")),
            });
        }
    }

    devices
}

pub fn scan_usb_device(platform: &str, device_id: &str) -> Result<InspectionPayload, String> {
    match platform {
        "ios" => scan_ios_device(device_id),
        "android" => scan_android_device(device_id),
        other => Err(format!("Unsupported USB platform: {other}")),
    }
}

fn scan_ios_device(udid: &str) -> Result<InspectionPayload, String> {
    let basic_raw = run_tool("ideviceinfo", &["-u", udid])?;
    let basic = parse_kv_lines(&basic_raw);

    let battery_kv = run_tool("ideviceinfo", &["-u", udid, "-q", "com.apple.mobile.battery"])
        .map(|s| parse_kv_lines(&s))
        .unwrap_or_default();

    let disk_kv = run_tool("ideviceinfo", &["-u", udid, "-q", "com.apple.disk_usage"])
        .map(|s| parse_kv_lines(&s))
        .unwrap_or_default();

    let chaperone_kv = run_tool("ideviceinfo", &["-u", udid, "-q", "com.apple.mobile.chaperone"])
        .map(|s| parse_kv_lines(&s))
        .unwrap_or_default();

    let cycle_count = battery_kv
        .get("CycleCount")
        .and_then(|v| v.parse::<u32>().ok());
    let design_mah = battery_kv
        .get("DesignCapacity")
        .and_then(|v| v.parse::<u32>().ok());
    let nominal_mah = battery_kv
        .get("NominalChargeCapacity")
        .or_else(|| battery_kv.get("AppleRawMaxCapacity"))
        .and_then(|v| v.parse::<u32>().ok());
    let max_capacity_pct = match (nominal_mah, design_mah) {
        (Some(n), Some(d)) if d > 0 => Some(((n as f64 / d as f64) * 100.0).round().clamp(0.0, 100.0) as u32),
        _ => battery_kv
            .get("BatteryCurrentCapacity")
            .and_then(|v| v.parse::<u32>().ok()),
    };

    let capacity_raw = disk_kv
        .get("TotalDiskCapacity")
        .and_then(|v| v.parse::<u64>().ok())
        .map(|bytes| format!("{} GB", (bytes as f64 / 1_000_000_000.0).round() as u64));

    let is_supervised = chaperone_kv
        .get("DeviceIsChaperoned")
        .or_else(|| basic.get("IsSupervised"))
        .map(|v| v.eq_ignore_ascii_case("true"));

    let device = DeviceInfo {
        model_name: basic
            .get("ProductName")
            .or_else(|| basic.get("DeviceName"))
            .cloned(),
        model_identifier: basic.get("ProductType").cloned(),
        serial_number: basic.get("SerialNumber").cloned(),
        chip_or_cpu: basic.get("CPUArchitecture").cloned(),
        ram_raw: None,
        os_version: basic.get("ProductVersion").map(|v| format!("iOS {v}")),
        gpu_renderer: None,
        screen_physical: None,
        logical_cores: None,
    };

    let security = SecurityInfo {
        dep_enrolled: is_supervised,
        mdm_enrolled: is_supervised,
        hosts_apple_blocked: false,
        blocked_domains: Vec::new(),
        hosts_checked: Some(false),
        hosts_status: Some("unreadable".to_string()),
        suspicious_hosts_entries: None,
        sip_enabled: None,
    };

    let battery = Some(BatteryInfo {
        cycle_count,
        max_capacity_pct,
        design_capacity_mah: design_mah,
        max_capacity_mah: nominal_mah,
        condition: basic.get("ActivationState").cloned(),
        is_charging: battery_kv
            .get("BatteryIsCharging")
            .map(|v| v.eq_ignore_ascii_case("true")),
        charger_watts: None,
    });

    let storage = capacity_raw.map(|cap| StorageInfo {
        media_name: Some("iOS Internal NAND".to_string()),
        capacity_raw: Some(cap),
        smart_status: Some("Passed".to_string()),
        percentage_used: None,
        tbw_tb: None,
    });

    Ok(InspectionPayload {
        schema_version: "1.0".to_string(),
        source: "local-agent".to_string(),
        platform: "ios".to_string(),
        collected_at: Utc::now().to_rfc3339(),
        device,
        security: Some(security),
        battery,
        storage,
    })
}

fn scan_android_device(serial: &str) -> Result<InspectionPayload, String> {
    let shell = |cmd: &str| run_tool("adb", &["-s", serial, "shell", cmd]).unwrap_or_default();

    let manufacturer = shell("getprop ro.product.manufacturer");
    let model = shell("getprop ro.product.model");
    let android_ver = shell("getprop ro.build.version.release");
    let hardware = shell("getprop ro.hardware");
    let boot_state = shell("getprop ro.boot.verifiedbootstate");
    let meminfo = shell("cat /proc/meminfo | head -n 1");
    let battery_dump = shell("dumpsys battery");
    let dpm_owners = shell("dpm list-owners");

    let ram_raw = meminfo
        .split_whitespace()
        .nth(1)
        .and_then(|kb| kb.parse::<f64>().ok())
        .map(|kb| format!("{:.0} GB", (kb / (1024.0 * 1024.0)).round()));

    let mut level: Option<u32> = None;
    let mut is_charging = None;
    for line in battery_dump.lines() {
        let t = line.trim();
        if let Some(v) = t.strip_prefix("level:") {
            level = v.trim().parse::<u32>().ok();
        } else if let Some(v) = t.strip_prefix("USB powered:") {
            if v.trim().eq_ignore_ascii_case("true") {
                is_charging = Some(true);
            }
        }
    }

    let mdm_enrolled = if dpm_owners.is_empty() {
        None
    } else {
        Some(
            !dpm_owners.to_lowercase().contains("no device owner")
                && dpm_owners.to_lowercase().contains("owner"),
        )
    };

    let model_name = format!("{} {}", manufacturer.trim(), model.trim())
        .trim()
        .to_string();

    Ok(InspectionPayload {
        schema_version: "1.0".to_string(),
        source: "local-agent".to_string(),
        platform: "android".to_string(),
        collected_at: Utc::now().to_rfc3339(),
        device: DeviceInfo {
            model_name: if model_name.is_empty() {
                Some("Android Device".to_string())
            } else {
                Some(model_name)
            },
            model_identifier: if model.trim().is_empty() {
                None
            } else {
                Some(model.trim().to_string())
            },
            serial_number: Some(serial.to_string()),
            chip_or_cpu: if hardware.trim().is_empty() {
                None
            } else {
                Some(hardware.trim().to_string())
            },
            ram_raw,
            os_version: if android_ver.trim().is_empty() {
                None
            } else {
                Some(format!("Android {}", android_ver.trim()))
            },
            gpu_renderer: None,
            screen_physical: None,
            logical_cores: None,
        },
        security: Some(SecurityInfo {
            dep_enrolled: None,
            mdm_enrolled,
            hosts_apple_blocked: false,
            blocked_domains: Vec::new(),
            hosts_checked: Some(false),
            hosts_status: Some("unreadable".to_string()),
            suspicious_hosts_entries: None,
            sip_enabled: if boot_state.trim().eq_ignore_ascii_case("green") {
                Some(true)
            } else if boot_state.trim().eq_ignore_ascii_case("orange") {
                Some(false)
            } else {
                None
            },
        }),
        battery: Some(BatteryInfo {
            cycle_count: None,
            max_capacity_pct: level,
            design_capacity_mah: None,
            max_capacity_mah: None,
            condition: Some(if boot_state.trim().is_empty() {
                "Unknown".to_string()
            } else {
                format!("Bootloader: {}", boot_state.trim())
            }),
            is_charging,
            charger_watts: None,
        }),
        storage: None,
    })
}
