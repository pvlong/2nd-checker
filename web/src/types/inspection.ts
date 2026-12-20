export type DeviceCategory = 'desktop' | 'laptop' | 'phone';
export type OsPlatform = 'mac' | 'win' | 'unix' | 'ios' | 'android';
export type LanguageCode = 'vi' | 'en' | 'ja' | 'ko';

export type PlatformType = 'macos' | 'windows' | 'linux' | 'android' | 'ios';
export type PayloadSource =
  | 'browser-passive'
  | 'macos-script'
  | 'windows-script'
  | 'linux-script'
  | 'ios-script'
  | 'android-script'
  | 'local-agent';
export type CheckStatus = 'untested' | 'pass' | 'warn' | 'fail';

export type VerdictTag = 'pass' | 'fail' | 'na';

export type ToolId =
  | 'screen'
  | 'keyboard'
  | 'trackpad'
  | 'audio'
  | 'mic'
  | 'camera'
  | 'stress';

export type ChecklistStepId =
  | 'mdm-security'
  | 'specs-refurb'
  | 'battery-power'
  | 'ssd-smart'
  | 'screen'
  | 'keyboard'
  | 'trackpad'
  | 'audio'
  | 'mic'
  | 'camera'
  | 'stress'
  | 'ports-diagnostics';

export interface PassiveSignals {
  isMac: boolean;
  isSafari: boolean;
  platform: PlatformType;
  gpuRenderer: string;
  gpuMasked: boolean;
  screenPhysical: string;
  dpr: number;
  cores: number;
  coresCapped: boolean;
  userAgent: string;
}

export interface InspectionPayload {
  schemaVersion: '1.0';
  source: PayloadSource;
  platform: PlatformType;
  collectedAt: string;
  device: {
    modelName?: string;
    modelIdentifier?: string;
    serialNumber?: string;
    chipOrCpu?: string;
    ramRaw?: string;
    osVersion?: string;
    gpuRenderer?: string;
    screenPhysical?: string;
    logicalCores?: number;
  };
  security?: {
    depEnrolled: boolean | null;
    mdmEnrolled: boolean | null;
    hostsAppleBlocked: boolean;
    blockedDomains: string[];
    hostsChecked?: boolean;
    hostsStatus?: 'clean' | 'suspicious' | 'unreadable';
    suspiciousHostsEntries?: string[];
    sipEnabled: boolean | null;
  };
  battery?: {
    cycleCount: number | null;
    maxCapacityPct: number | null;
    designCapacityMah: number | null;
    maxCapacityMah: number | null;
    condition?: string;
    isCharging?: boolean;
    chargerWatts: number | null;
  };
  storage?: {
    mediaName?: string;
    capacityRaw?: string;
    smartStatus?: string;
    percentageUsed?: number | null;
    tbwTb?: number | null;
  };
  /** Reserved for Phase 2 seller pre-check export anti-tampering */
  verification?: {
    ulid?: string;
    signature?: string;
    verified?: boolean;
  };
}

export interface AutoFinding {
  id: string;
  severity: 'critical' | 'warn' | 'ok' | 'info';
  verdictTag: VerdictTag;
  category: 'security' | 'hardware' | 'battery' | 'storage';
  title: string;
  detail: string;
  shortVerdict: string;
}

export interface ChecklistStepDef {
  id: ChecklistStepId;
  title: string;
  category: 'security' | 'hardware' | 'interactive' | 'diagnostics';
  critical: boolean;
  /** Whether this check/tool can be executed directly inside the web browser */
  webRunnable: boolean;
  toolId?: ToolId;
  summary: string;
  instructions: string[];
}

export interface StepState {
  status: CheckStatus;
  note: string;
}

export interface ReportSnapshot {
  generatedAt: string;
  deviceCategory: DeviceCategory;
  osPlatform: OsPlatform;
  deepPayload: InspectionPayload | null;
  steps: Record<string, StepState>;
  toolMetrics: Partial<Record<ToolId, string>>;
  desktopOptionalEnabled: Partial<Record<'camera' | 'trackpad', boolean>>;
  passive: PassiveSignals;
}

export interface SessionState {
  schemaVersion: 1;
  language: LanguageCode;
  deviceSelected: boolean;
  deviceCategory: DeviceCategory;
  osPlatform: OsPlatform;
  deepPayload: InspectionPayload | null;
  steps: Record<string, StepState>;
  toolMetrics: Partial<Record<ToolId, string>>;
  desktopOptionalEnabled?: Partial<Record<'camera' | 'trackpad', boolean>>;
  reportSnapshot: ReportSnapshot | null;
  updatedAt: string;
}

export interface VerdictResult {
  level: 'pass' | 'fail' | 'insufficient';
  label: string;
  reason: string;
  counts: {
    pass: number;
    warn: number;
    fail: number;
    untested: number;
    criticalFindings: number;
  };
}
