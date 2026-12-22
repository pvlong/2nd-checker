use std::process::Command;
use chrono::Utc;
use sysinfo::System;

use crate::collectors::hosts::inspect_system_hosts;
use crate::schema::{BatteryInfo, DeviceInfo, InspectionPayload, SecurityInfo, StorageInfo};

fn run_cmd(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).output().ok()?;
    if !output.status.success() && output.stdout.is_empty() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

pub fn current_platform_slug() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    }
}

pub fn collect_local_machine() -> InspectionPayload {
    let mut sys = System::new_all();
    sys.refresh_all();

    let cpu_brand = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty());
    let logical_cores = Some(sys.cpus().len() as u32);
    let total_ram_gb = (sys.total_memory() as f64) / (1024.0 * 1024.0 * 1024.0);
    let ram_raw = if total_ram_gb > 0.0 {
        Some(format!("{:.0} GB", total_ram_gb.round()))
    } else {
        None
    };
    let os_version = System::long_os_version().or_else(System::os_version);

    let mut device = DeviceInfo {
        model_name: System::host_name(),
        model_identifier: None,
        serial_number: None,
        chip_or_cpu: cpu_brand,
        ram_raw,
        os_version,
        gpu_renderer: None,
        screen_physical: None,
        logical_cores,
    };

    let hosts = inspect_system_hosts();
    let mut security = SecurityInfo {
        dep_enrolled: None,
        mdm_enrolled: None,
        hosts_apple_blocked: hosts.apple_blocked,
        blocked_domains: hosts.blocked_domains,
        hosts_checked: Some(hosts.checked),
        hosts_status: Some(hosts.status),
        suspicious_hosts_entries: if hosts.suspicious_entries.is_empty() {
            None
        } else {
            Some(hosts.suspicious_entries)
        },
        sip_enabled: None,
    };

    let mut battery: Option<BatteryInfo> = None;
    let mut storage: Option<StorageInfo> = None;

    #[cfg(target_os = "linux")]
    collect_linux_details(&mut device, &mut security, &mut battery, &mut storage);

    #[cfg(target_os = "macos")]
    collect_macos_details(&mut device, &mut security, &mut battery, &mut storage);

    #[cfg(target_os = "windows")]
    collect_windows_details(&mut device, &mut security, &mut battery, &mut storage);

    InspectionPayload {
        schema_version: "1.0".to_string(),
        source: "local-agent".to_string(),
        platform: current_platform_slug().to_string(),
        collected_at: Utc::now().to_rfc3339(),
        device,
        security: Some(security),
        battery,
        storage,
    }
}

#[cfg(target_os = "linux")]
fn collect_linux_details(
    device: &mut DeviceInfo,
    security: &mut SecurityInfo,
    battery: &mut Option<BatteryInfo>,
    storage: &mut Option<StorageInfo>,
) {
    use std::fs;
    use std::path::Path;

    let read_trim = |p: &str| -> Option<String> {
        fs::read_to_string(p)
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("to be filled by o.e.m."))
    };

    if let Some(prod) = read_trim("/sys/class/dmi/id/product_name") {
        let vendor = read_trim("/sys/class/dmi/id/sys_vendor").unwrap_or_default();
        device.model_name = Some(if vendor.is_empty() || prod.starts_with(&vendor) {
            prod
        } else {
            format!("{vendor} {prod}")
        });
    }
    if let Some(sku) = read_trim("/sys/class/dmi/id/product_version") {
        device.model_identifier = Some(sku);
    }
    if let Some(serial) = read_trim("/sys/class/dmi/id/product_serial") {
        device.serial_number = Some(serial);
    }

    // Battery from /sys/class/power_supply/BAT*
    if let Ok(entries) = fs::read_dir("/sys/class/power_supply") {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.starts_with("BAT") {
                continue;
            }
            let base = entry.path();
            let read_u32 = |file: &str| -> Option<u32> {
                fs::read_to_string(base.join(file))
                    .ok()?
                    .trim()
                    .parse::<u64>()
                    .ok()
                    .map(|v| v as u32)
            };
            let cycle_count = read_u32("cycle_count").filter(|&c| c > 0);
            let full = fs::read_to_string(base.join("energy_full"))
                .or_else(|_| fs::read_to_string(base.join("charge_full")))
                .ok()
                .and_then(|s| s.trim().parse::<f64>().ok());
            let design = fs::read_to_string(base.join("energy_full_design"))
                .or_else(|_| fs::read_to_string(base.join("charge_full_design")))
                .ok()
                .and_then(|s| s.trim().parse::<f64>().ok());

            let max_capacity_pct = match (full, design) {
                (Some(f), Some(d)) if d > 0.0 => Some(((f / d) * 100.0).round().clamp(0.0, 100.0) as u32),
                _ => read_u32("capacity"),
            };
            let status_str = fs::read_to_string(base.join("status"))
                .ok()
                .map(|s| s.trim().to_string());
            let is_charging = status_str
                .as_deref()
                .map(|s| s.eq_ignore_ascii_case("Charging"));

            *battery = Some(BatteryInfo {
                cycle_count,
                max_capacity_pct,
                design_capacity_mah: design.map(|v| (v / 1000.0) as u32),
                max_capacity_mah: full.map(|v| (v / 1000.0) as u32),
                condition: status_str,
                is_charging,
                charger_watts: None,
            });
            break;
        }
    }

    // Storage SMART via non-root udisksctl fallback or lsblk
    let mut smart_status: Option<String> = None;
    let mut media_name: Option<String> = None;
    let mut capacity_raw: Option<String> = None;

    if let Some(lsblk) = run_cmd("lsblk", &["-d", "-o", "NAME,MODEL,SIZE", "-n"]) {
        if let Some(line) = lsblk
            .lines()
            .find(|l| !l.trim().starts_with("loop") && !l.trim().starts_with("zram"))
        {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() >= 2 {
                let dev_name = parts[0];
                capacity_raw = parts.last().map(|s| s.to_string());
                if parts.len() >= 3 {
                    media_name = Some(parts[1..parts.len() - 1].join(" "));
                }
                if let Some(udisks) = run_cmd("udisksctl", &["info", "-b", &format!("/dev/{dev_name}")]) {
                    if udisks.contains("SmartFailing:               false")
                        || udisks.contains("SmartFailing: false")
                        || udisks.contains("SmartEnabled:               true")
                    {
                        smart_status = Some("Passed".to_string());
                    } else if udisks.contains("SmartFailing:               true")
                        || udisks.contains("SmartFailing: true")
                    {
                        smart_status = Some("Failing".to_string());
                    }
                }
            }
        }
    }

    if media_name.is_some() || capacity_raw.is_some() || smart_status.is_some() {
        *storage = Some(StorageInfo {
            media_name,
            capacity_raw,
            smart_status,
            percentage_used: None,
            tbw_tb: None,
        });
    }

    // Linux MDM heuristics (Jamf / Intune / Landscape / Fleet)
    let mdm_paths = [
        "/opt/microsoft/intune",
        "/var/lib/landscape",
        "/etc/fleetd",
        "/etc/jamf",
    ];
    let has_mdm = mdm_paths.iter().any(|p| Path::new(p).exists());
    security.mdm_enrolled = Some(has_mdm);
}

#[cfg(target_os = "macos")]
fn collect_macos_details(
    device: &mut DeviceInfo,
    security: &mut SecurityInfo,
    battery: &mut Option<BatteryInfo>,
    storage: &mut Option<StorageInfo>,
) {
    if let Some(hw) = run_cmd("system_profiler", &["SPHardwareDataType"]) {
        for line in hw.lines() {
            let trimmed = line.trim();
            if let Some(v) = trimmed.strip_prefix("Model Name:") {
                device.model_name = Some(v.trim().to_string());
            } else if let Some(v) = trimmed.strip_prefix("Model Identifier:") {
                device.model_identifier = Some(v.trim().to_string());
            } else if let Some(v) = trimmed.strip_prefix("Serial Number (system):") {
                device.serial_number = Some(v.trim().to_string());
            } else if let Some(v) = trimmed.strip_prefix("Chip:") {
                device.chip_or_cpu = Some(v.trim().to_string());
            } else if let Some(v) = trimmed.strip_prefix("Memory:") {
                device.ram_raw = Some(v.trim().to_string());
            }
        }
    }

    if let Some(profiles) = run_cmd("profiles", &["status", "-type", "enrollment"]) {
        let lower = profiles.to_lowercase();
        security.dep_enrolled = Some(lower.contains("enrolled via dep: yes"));
        security.mdm_enrolled = Some(lower.contains("mdm enrollment: yes"));
    }

    if let Some(sip) = run_cmd("csrutil", &["status"]) {
        let lower = sip.to_lowercase();
        if lower.contains("enabled") {
            security.sip_enabled = Some(true);
        } else if lower.contains("disabled") {
            security.sip_enabled = Some(false);
        }
    }

    if let Some(pwr) = run_cmd("system_profiler", &["SPPowerDataType"]) {
        let mut cycle_count = None;
        let mut max_capacity_pct = None;
        let mut condition = None;
        let mut charger_watts = None;
        for line in pwr.lines() {
            let t = line.trim();
            if let Some(v) = t.strip_prefix("Cycle Count:") {
                cycle_count = v.trim().parse::<u32>().ok();
            } else if let Some(v) = t.strip_prefix("Maximum Capacity:") {
                max_capacity_pct = v.trim().trim_end_matches('%').parse::<u32>().ok();
            } else if let Some(v) = t.strip_prefix("Condition:") {
                condition = Some(v.trim().to_string());
            } else if let Some(v) = t.strip_prefix("Wattage (W):") {
                charger_watts = v.trim().parse::<u32>().ok();
            }
        }
        if cycle_count.is_some() || max_capacity_pct.is_some() || condition.is_some() {
            *battery = Some(BatteryInfo {
                cycle_count,
                max_capacity_pct,
                design_capacity_mah: None,
                max_capacity_mah: None,
                condition,
                is_charging: None,
                charger_watts,
            });
        }
    }

    if let Some(disk) = run_cmd("diskutil", &["info", "disk0"]) {
        let mut media_name = None;
        let mut capacity_raw = None;
        let mut smart_status = None;
        for line in disk.lines() {
            let t = line.trim();
            if let Some(v) = t.strip_prefix("Device / Media Name:") {
                media_name = Some(v.trim().to_string());
            } else if let Some(v) = t.strip_prefix("Disk Size:") {
                capacity_raw = Some(v.trim().to_string());
            } else if let Some(v) = t.strip_prefix("SMART Status:") {
                smart_status = Some(v.trim().to_string());
            }
        }
        *storage = Some(StorageInfo {
            media_name,
            capacity_raw,
            smart_status,
            percentage_used: None,
            tbw_tb: None,
        });
    }
}

#[cfg(target_os = "windows")]
fn collect_windows_details(
    device: &mut DeviceInfo,
    security: &mut SecurityInfo,
    battery: &mut Option<BatteryInfo>,
    storage: &mut Option<StorageInfo>,
) {
    let ps = |script: &str| {
        run_cmd(
            "powershell",
            &["-NoProfile", "-NonInteractive", "-Command", script],
        )
    };

    if let Some(out) = ps(
        "$cs = Get-CimInstance Win32_ComputerSystem; $bios = Get-CimInstance Win32_BIOS; \"$($cs.Manufacturer) $($cs.Model)|$($bios.SerialNumber)\"",
    ) {
        let mut parts = out.splitn(2, '|');
        if let Some(model) = parts.next().map(str::trim).filter(|s| !s.is_empty()) {
            device.model_name = Some(model.to_string());
        }
        if let Some(serial) = parts.next().map(str::trim).filter(|s| !s.is_empty()) {
            device.serial_number = Some(serial.to_string());
        }
    }

    if let Some(out) = ps(
        "$d = Get-PhysicalDisk | Select-Object -First 1; if ($d) { \"$($d.FriendlyName)|$([math]::Round($d.Size/1GB,0)) GB|$($d.HealthStatus)\" }",
    ) {
        let parts: Vec<&str> = out.split('|').collect();
        if parts.len() == 3 {
            *storage = Some(StorageInfo {
                media_name: Some(parts[0].trim().to_string()),
                capacity_raw: Some(parts[1].trim().to_string()),
                smart_status: Some(parts[2].trim().to_string()),
                percentage_used: None,
                tbw_tb: None,
            });
        }
    }

    if let Some(out) = ps(
        "$b = Get-CimInstance Win32_Battery | Select-Object -First 1; if ($b) { \"$($b.EstimatedChargeRemaining)|$($b.Status)\" }",
    ) {
        let parts: Vec<&str> = out.split('|').collect();
        if !parts.is_empty() {
            *battery = Some(BatteryInfo {
                cycle_count: None,
                max_capacity_pct: parts[0].trim().parse::<u32>().ok(),
                design_capacity_mah: None,
                max_capacity_mah: None,
                condition: parts.get(1).map(|s| s.trim().to_string()),
                is_charging: None,
                charger_watts: None,
            });
        }
    }

    if let Some(dsreg) = run_cmd("dsregcmd", &["/status"]) {
        let lower = dsreg.to_lowercase();
        let mdm = lower.contains("mdmurl :") && !lower.contains("mdmurl : none");
        security.mdm_enrolled = Some(mdm);
    }
}
