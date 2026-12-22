pub mod collectors;
pub mod schema;

use collectors::local_os::{collect_local_machine, current_platform_slug};
use collectors::mobile_usb::{
    has_android_tools, has_ios_tools, list_connected_usb_devices, scan_usb_device as run_usb_scan,
};
use schema::{InspectionPayload, RuntimeInfo, UsbDeviceSummary};

#[tauri::command]
fn get_runtime_info() -> RuntimeInfo {
    RuntimeInfo {
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        os: current_platform_slug().to_string(),
        arch: std::env::consts::ARCH.to_string(),
        ios_tools_available: has_ios_tools(),
        android_tools_available: has_android_tools(),
    }
}

#[tauri::command]
fn scan_local_machine() -> InspectionPayload {
    collect_local_machine()
}

#[tauri::command]
fn list_usb_devices() -> Vec<UsbDeviceSummary> {
    list_connected_usb_devices()
}

#[tauri::command]
fn scan_usb_device(platform: String, device_id: String) -> Result<InspectionPayload, String> {
    run_usb_scan(&platform, &device_id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            scan_local_machine,
            list_usb_devices,
            scan_usb_device
        ])
        .run(tauri::generate_context!())
        .expect("error while running 2ndcheck.app desktop application");
}
