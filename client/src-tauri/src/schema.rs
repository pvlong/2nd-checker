use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectionPayload {
    pub schema_version: String,
    pub source: String,
    pub platform: String,
    pub collected_at: String,
    pub device: DeviceInfo,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub security: Option<SecurityInfo>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub battery: Option<BatteryInfo>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub storage: Option<StorageInfo>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model_identifier: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub serial_number: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chip_or_cpu: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ram_raw: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub os_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gpu_renderer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub screen_physical: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub logical_cores: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityInfo {
    pub dep_enrolled: Option<bool>,
    pub mdm_enrolled: Option<bool>,
    pub hosts_apple_blocked: bool,
    pub blocked_domains: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hosts_checked: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hosts_status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub suspicious_hosts_entries: Option<Vec<String>>,
    pub sip_enabled: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryInfo {
    pub cycle_count: Option<u32>,
    pub max_capacity_pct: Option<u32>,
    pub design_capacity_mah: Option<u32>,
    pub max_capacity_mah: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub condition: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_charging: Option<bool>,
    pub charger_watts: Option<u32>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub media_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub capacity_raw: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub smart_status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub percentage_used: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tbw_tb: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsbDeviceSummary {
    pub id: String,
    pub platform: String, // "ios" | "android"
    pub transport: String, // "USB-C / Lightning" | "USB-C (ADB)"
    pub name: String,
    pub state: String, // "ready" | "unauthorized" | "locked"
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeInfo {
    pub app_version: String,
    pub os: String,
    pub arch: String,
    pub ios_tools_available: bool,
    pub android_tools_available: bool,
}
