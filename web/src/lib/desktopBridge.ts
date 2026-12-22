import type { InspectionPayload } from '../types/inspection';

export interface DesktopRuntimeInfo {
  appVersion: string;
  os: string;
  arch: string;
  iosToolsAvailable: boolean;
  androidToolsAvailable: boolean;
}

export interface UsbDeviceSummary {
  id: string;
  platform: 'ios' | 'android';
  transport: string;
  name: string;
  state: 'ready' | 'unauthorized' | 'locked';
  detail?: string;
}

interface TauriInternals {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInternals(): TauriInternals | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { __TAURI_INTERNALS__?: TauriInternals };
  return typeof w.__TAURI_INTERNALS__?.invoke === 'function' ? w.__TAURI_INTERNALS__ : null;
}

export function isDesktopTauri(): boolean {
  return getTauriInternals() !== null;
}

export async function getDesktopRuntimeInfo(): Promise<DesktopRuntimeInfo> {
  const internals = getTauriInternals();
  if (!internals) {
    throw new Error('Desktop Tauri runtime is not available');
  }
  return internals.invoke<DesktopRuntimeInfo>('get_runtime_info');
}

export async function scanLocalMachineNative(): Promise<InspectionPayload> {
  const internals = getTauriInternals();
  if (!internals) {
    throw new Error('Desktop Tauri runtime is not available');
  }
  return internals.invoke<InspectionPayload>('scan_local_machine');
}

export async function listUsbDevicesNative(): Promise<UsbDeviceSummary[]> {
  const internals = getTauriInternals();
  if (!internals) {
    throw new Error('Desktop Tauri runtime is not available');
  }
  return internals.invoke<UsbDeviceSummary[]>('list_usb_devices');
}

export async function scanUsbDeviceNative(
  platform: 'ios' | 'android',
  deviceId: string,
): Promise<InspectionPayload> {
  const internals = getTauriInternals();
  if (!internals) {
    throw new Error('Desktop Tauri runtime is not available');
  }
  return internals.invoke<InspectionPayload>('scan_usb_device', {
    platform,
    deviceId,
  });
}
