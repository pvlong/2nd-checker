import { LEVEL1_OPTIONS } from '../data/deviceCatalog';
import type {
  CheckStatus,
  DeviceCategory,
  InspectionPayload,
  LanguageCode,
  OsPlatform,
  PassiveSignals,
  PayloadSource,
  PlatformType,
  ReportSnapshot,
  SessionState,
  StepState,
  ToolId,
} from '../types/inspection';

const STORAGE_KEY = '2nd-checker:v1';
const VALID_LANGS: LanguageCode[] = ['vi', 'en', 'ja', 'ko'];
const VALID_STEP_STATUSES: CheckStatus[] = ['untested', 'pass', 'warn', 'fail'];
const VALID_PLATFORMS: PlatformType[] = ['macos', 'windows', 'linux', 'android', 'ios'];
const VALID_SOURCES: PayloadSource[] = [
  'browser-passive',
  'macos-script',
  'windows-script',
  'linux-script',
  'ios-script',
  'android-script',
  'local-agent',
];
const OS_TO_PLATFORM: Record<OsPlatform, PlatformType> = {
  mac: 'macos',
  win: 'windows',
  unix: 'linux',
  ios: 'ios',
  android: 'android',
};
const VALID_TOOL_IDS: ToolId[] = [
  'screen',
  'keyboard',
  'trackpad',
  'audio',
  'mic',
  'camera',
  'stress',
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeFiniteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function sanitizeOpaqueRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (
      typeof val === 'string' ||
      typeof val === 'boolean' ||
      val === null ||
      (typeof val === 'number' && Number.isFinite(val))
    ) {
      result[key] = val;
    } else if (Array.isArray(val)) {
      result[key] = val.filter(
        (item) =>
          typeof item === 'string' ||
          typeof item === 'boolean' ||
          item === null ||
          (typeof item === 'number' && Number.isFinite(item))
      );
    } else if (isPlainObject(val)) {
      result[key] = sanitizeOpaqueRecord(val);
    }
  }
  return result;
}

function sanitizeDesktopOptionalEnabled(
  raw: unknown
): Partial<Record<'camera' | 'trackpad', boolean>> {
  if (!isPlainObject(raw)) return {};
  const result: Partial<Record<'camera' | 'trackpad', boolean>> = {};
  if (typeof raw.camera === 'boolean') result.camera = raw.camera;
  if (typeof raw.trackpad === 'boolean') result.trackpad = raw.trackpad;
  return result;
}

export function sanitizeDeepPayload(
  raw: unknown,
  fallbackPlatform: PlatformType = 'macos'
): InspectionPayload | null {
  if (!isPlainObject(raw) || !isPlainObject(raw.device)) {
    return null;
  }

  const platform: PlatformType =
    typeof raw.platform === 'string' && VALID_PLATFORMS.includes(raw.platform as PlatformType)
      ? (raw.platform as PlatformType)
      : fallbackPlatform;

  const source: PayloadSource =
    typeof raw.source === 'string' && VALID_SOURCES.includes(raw.source as PayloadSource)
      ? (raw.source as PayloadSource)
      : (`${platform}-script` as PayloadSource);

  const collectedAt =
    typeof raw.collectedAt === 'string' && raw.collectedAt.trim()
      ? raw.collectedAt
      : new Date().toISOString();

  const rawDevice = raw.device;
  const device: InspectionPayload['device'] = {};
  if (typeof rawDevice.modelName === 'string') device.modelName = rawDevice.modelName;
  if (typeof rawDevice.modelIdentifier === 'string') {
    device.modelIdentifier = rawDevice.modelIdentifier;
  }
  if (typeof rawDevice.serialNumber === 'string') device.serialNumber = rawDevice.serialNumber;
  if (typeof rawDevice.chipOrCpu === 'string') device.chipOrCpu = rawDevice.chipOrCpu;
  if (typeof rawDevice.ramRaw === 'string') device.ramRaw = rawDevice.ramRaw;
  if (typeof rawDevice.osVersion === 'string') device.osVersion = rawDevice.osVersion;
  if (typeof rawDevice.gpuRenderer === 'string') device.gpuRenderer = rawDevice.gpuRenderer;
  if (typeof rawDevice.screenPhysical === 'string') device.screenPhysical = rawDevice.screenPhysical;
  if (typeof rawDevice.logicalCores === 'number' && Number.isFinite(rawDevice.logicalCores)) {
    device.logicalCores = rawDevice.logicalCores;
  }

  const sanitized: InspectionPayload = {
    schemaVersion: '1.0',
    source,
    platform,
    collectedAt,
    device,
  };

  if (isPlainObject(raw.security)) {
    const s = raw.security;
    const security: NonNullable<InspectionPayload['security']> = {
      depEnrolled: typeof s.depEnrolled === 'boolean' ? s.depEnrolled : null,
      mdmEnrolled: typeof s.mdmEnrolled === 'boolean' ? s.mdmEnrolled : null,
      hostsAppleBlocked: typeof s.hostsAppleBlocked === 'boolean' ? s.hostsAppleBlocked : false,
      blockedDomains: Array.isArray(s.blockedDomains)
        ? s.blockedDomains.filter((item): item is string => typeof item === 'string')
        : [],
      sipEnabled: typeof s.sipEnabled === 'boolean' ? s.sipEnabled : null,
    };
    if (typeof s.hostsChecked === 'boolean') {
      security.hostsChecked = s.hostsChecked;
    }
    if (
      s.hostsStatus === 'clean' ||
      s.hostsStatus === 'suspicious' ||
      s.hostsStatus === 'unreadable'
    ) {
      security.hostsStatus = s.hostsStatus;
    }
    if (Array.isArray(s.suspiciousHostsEntries)) {
      security.suspiciousHostsEntries = s.suspiciousHostsEntries.filter(
        (item): item is string => typeof item === 'string'
      );
    }
    sanitized.security = security;
  }

  if (isPlainObject(raw.battery)) {
    const b = raw.battery;
    const battery: NonNullable<InspectionPayload['battery']> = {
      cycleCount: sanitizeFiniteNumberOrNull(b.cycleCount),
      maxCapacityPct: sanitizeFiniteNumberOrNull(b.maxCapacityPct),
      designCapacityMah: sanitizeFiniteNumberOrNull(b.designCapacityMah),
      maxCapacityMah: sanitizeFiniteNumberOrNull(b.maxCapacityMah),
      chargerWatts: sanitizeFiniteNumberOrNull(b.chargerWatts),
    };
    if (typeof b.condition === 'string') {
      battery.condition = b.condition;
    }
    if (typeof b.isCharging === 'boolean') {
      battery.isCharging = b.isCharging;
    }
    sanitized.battery = battery;
  }

  if (isPlainObject(raw.storage)) {
    const st = raw.storage;
    const storage: NonNullable<InspectionPayload['storage']> = {};
    if (typeof st.mediaName === 'string') storage.mediaName = st.mediaName;
    if (typeof st.capacityRaw === 'string') storage.capacityRaw = st.capacityRaw;
    if (typeof st.smartStatus === 'string') storage.smartStatus = st.smartStatus;
    if (st.percentageUsed === null) {
      storage.percentageUsed = null;
    } else if (typeof st.percentageUsed === 'number' && Number.isFinite(st.percentageUsed)) {
      storage.percentageUsed = st.percentageUsed;
    }
    if (st.tbwTb === null) {
      storage.tbwTb = null;
    } else if (typeof st.tbwTb === 'number' && Number.isFinite(st.tbwTb)) {
      storage.tbwTb = st.tbwTb;
    }
    sanitized.storage = storage;
  }

  if (isPlainObject(raw.verification)) {
    const v = raw.verification;
    const verification: NonNullable<InspectionPayload['verification']> = {};
    if (typeof v.ulid === 'string') verification.ulid = v.ulid;
    if (typeof v.signature === 'string') verification.signature = v.signature;
    if (typeof v.verified === 'boolean') verification.verified = v.verified;
    sanitized.verification = verification;
  }

  const extra = sanitized as unknown as Record<string, unknown>;
  if (typeof raw.generatedAt === 'string' && raw.generatedAt.trim()) {
    extra.generatedAt = raw.generatedAt;
  }
  if (isPlainObject(raw.sensors)) {
    extra.sensors = sanitizeOpaqueRecord(raw.sensors);
  }
  if (isPlainObject(raw.usbPd)) {
    extra.usbPd = sanitizeOpaqueRecord(raw.usbPd);
  }

  return sanitized;
}

function sanitizeSteps(raw: unknown): Record<string, StepState> {
  if (!isPlainObject(raw)) return {};
  const result: Record<string, StepState> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!isPlainObject(val)) continue;
    const status =
      typeof val.status === 'string' && VALID_STEP_STATUSES.includes(val.status as CheckStatus)
        ? (val.status as CheckStatus)
        : 'untested';
    const note = typeof val.note === 'string' ? val.note : '';
    result[key] = { status, note };
  }
  return result;
}

function sanitizeToolMetrics(raw: unknown): Partial<Record<ToolId, string>> {
  if (!isPlainObject(raw)) return {};
  const result: Partial<Record<ToolId, string>> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (VALID_TOOL_IDS.includes(key as ToolId) && typeof val === 'string') {
      result[key as ToolId] = val;
    }
  }
  return result;
}

function sanitizePassiveSignals(raw: unknown): PassiveSignals | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.gpuRenderer !== 'string' ||
    typeof raw.screenPhysical !== 'string' ||
    typeof raw.platform !== 'string' ||
    !VALID_PLATFORMS.includes(raw.platform as PlatformType) ||
    typeof raw.isMac !== 'boolean' ||
    typeof raw.isSafari !== 'boolean' ||
    typeof raw.dpr !== 'number' ||
    !Number.isFinite(raw.dpr) ||
    typeof raw.cores !== 'number' ||
    !Number.isFinite(raw.cores) ||
    typeof raw.coresCapped !== 'boolean' ||
    typeof raw.userAgent !== 'string'
  ) {
    return null;
  }
  if (raw.gpuMasked !== undefined && typeof raw.gpuMasked !== 'boolean') {
    return null;
  }
  return {
    isMac: raw.isMac,
    isSafari: raw.isSafari,
    platform: raw.platform as PlatformType,
    gpuRenderer: raw.gpuRenderer,
    gpuMasked: typeof raw.gpuMasked === 'boolean' ? raw.gpuMasked : false,
    screenPhysical: raw.screenPhysical,
    dpr: raw.dpr,
    cores: raw.cores,
    coresCapped: raw.coresCapped,
    userAgent: raw.userAgent,
  };
}

function sanitizeReportSnapshot(raw: unknown): ReportSnapshot | null {
  if (!isPlainObject(raw)) return null;

  if (typeof raw.generatedAt !== 'string' || !raw.generatedAt.trim()) {
    return null;
  }

  const matchedCategory = LEVEL1_OPTIONS.find((item) => item.id === raw.deviceCategory);
  if (!matchedCategory) {
    return null;
  }

  if (
    typeof raw.osPlatform !== 'string' ||
    !matchedCategory.allowedOs.includes(raw.osPlatform as OsPlatform)
  ) {
    return null;
  }

  let deepPayload: InspectionPayload | null = null;
  if (raw.deepPayload !== null) {
    deepPayload = sanitizeDeepPayload(
      raw.deepPayload,
      OS_TO_PLATFORM[raw.osPlatform as OsPlatform]
    );
    if (!deepPayload) {
      return null;
    }
  }

  const passive = sanitizePassiveSignals(raw.passive);
  if (!passive) {
    return null;
  }

  return {
    generatedAt: raw.generatedAt,
    deviceCategory: matchedCategory.id,
    osPlatform: raw.osPlatform as OsPlatform,
    deepPayload,
    steps: sanitizeSteps(raw.steps),
    toolMetrics: sanitizeToolMetrics(raw.toolMetrics),
    desktopOptionalEnabled: sanitizeDesktopOptionalEnabled(raw.desktopOptionalEnabled),
    passive,
  };
}

export function createEmptySession(language: LanguageCode = 'vi'): SessionState {
  return {
    schemaVersion: 1,
    language,
    deviceSelected: false,
    deviceCategory: 'laptop',
    osPlatform: 'mac',
    deepPayload: null,
    steps: {},
    toolMetrics: {},
    desktopOptionalEnabled: {},
    reportSnapshot: null,
    updatedAt: new Date().toISOString(),
  };
}

export function loadSession(): SessionState {
  const defaults = createEmptySession();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SessionState> | null;
    if (!isPlainObject(parsed) || parsed.schemaVersion !== 1) return defaults;

    const lang =
      typeof parsed.language === 'string' && VALID_LANGS.includes(parsed.language as LanguageCode)
        ? (parsed.language as LanguageCode)
        : defaults.language;

    const matchedCategory = LEVEL1_OPTIONS.find((item) => item.id === parsed.deviceCategory);
    const deviceCategory: DeviceCategory = matchedCategory
      ? matchedCategory.id
      : defaults.deviceCategory;

    const categoryMeta = LEVEL1_OPTIONS.find((item) => item.id === deviceCategory);
    const osPlatform: OsPlatform =
      typeof parsed.osPlatform === 'string' &&
      categoryMeta?.allowedOs.includes(parsed.osPlatform as OsPlatform)
        ? (parsed.osPlatform as OsPlatform)
        : (categoryMeta?.defaultOs ?? defaults.osPlatform);

    const deepPayload = sanitizeDeepPayload(parsed.deepPayload, OS_TO_PLATFORM[osPlatform]);
    const steps = sanitizeSteps(parsed.steps);
    const toolMetrics = sanitizeToolMetrics(parsed.toolMetrics);
    const desktopOptionalEnabled = sanitizeDesktopOptionalEnabled(parsed.desktopOptionalEnabled);
    const reportSnapshot = sanitizeReportSnapshot(parsed.reportSnapshot);

    const hasExistingData =
      reportSnapshot !== null || deepPayload !== null || Object.keys(steps).length > 0;
    const deviceSelected =
      typeof parsed.deviceSelected === 'boolean' ? parsed.deviceSelected : hasExistingData;

    const updatedAt =
      typeof parsed.updatedAt === 'string' && parsed.updatedAt
        ? parsed.updatedAt
        : defaults.updatedAt;

    return {
      schemaVersion: 1,
      language: lang,
      deviceSelected,
      deviceCategory,
      osPlatform,
      deepPayload,
      steps,
      toolMetrics,
      desktopOptionalEnabled,
      reportSnapshot,
      updatedAt,
    };
  } catch {
    return defaults;
  }
}

export function saveSession(state: SessionState): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...state, updatedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
