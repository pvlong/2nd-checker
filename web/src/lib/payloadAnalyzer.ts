import { formatText } from '../i18n';
import type { TranslationSchema } from '../i18n/types';
import { deriveAutoStepVerdicts, resolveStepVerdict } from '../data/macChecklist';
import { sanitizeDeepPayload } from './storage';
import type {
  AutoFinding,
  ChecklistStepDef,
  ChecklistStepId,
  InspectionPayload,
  OsPlatform,
  PlatformType,
  StepState,
  VerdictResult,
} from '../types/inspection';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const OS_TO_PLATFORM: Record<OsPlatform, PlatformType> = {
  mac: 'macos',
  win: 'windows',
  unix: 'linux',
  ios: 'ios',
  android: 'android',
};

function parsePlainTextOutput(raw: string, osPlatform: OsPlatform): InspectionPayload | null {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const platform = OS_TO_PLATFORM[osPlatform];
  let chipOrCpu: string | undefined;
  let ramRaw: string | undefined;
  let serialNumber: string | undefined;
  let osVersion: string | undefined;
  let maxCapacityPct: number | null = null;
  let cycleCount: number | null = null;
  let smartStatus: string | undefined;
  const plainLines: string[] = [];

  for (const line of lines) {
    const cpuMatch = line.match(/^(?:Model name|Processor Name|Chip)\s*:\s*(.+)$/i);
    if (cpuMatch) {
      chipOrCpu = cpuMatch[1].trim();
      continue;
    }
    const ramMatch = line.match(/^(?:RAM|Memory)\s*:\s*(.+)$/i);
    if (ramMatch) {
      ramRaw = ramMatch[1].trim();
      continue;
    }
    const serialMatch = line.match(/^(?:Serial Number|IdentifyingNumber)\s*:\s*(.+)$/i);
    if (serialMatch) {
      serialNumber = serialMatch[1].trim();
      continue;
    }
    const osMatch = line.match(/^(?:OS|Kernel|ProductVersion)\s*:\s*(.+)$/i);
    if (osMatch) {
      osVersion = osMatch[1].trim();
      continue;
    }
    const capMatch = line.match(/^(?:capacity|Maximum Capacity)\s*:\s*(\d+)/i);
    if (capMatch) {
      maxCapacityPct = Number(capMatch[1]);
      continue;
    }
    const cycleMatch = line.match(/^(?:charge-cycles|Cycle Count)\s*:\s*(\d+)/i);
    if (cycleMatch) {
      cycleCount = Number(cycleMatch[1]);
      continue;
    }
    const diskMatch = line.match(/^(?:Disk Health|SMART)\s*:\s*(.+)$/i);
    if (diskMatch) {
      smartStatus = diskMatch[1].trim();
      continue;
    }
    if (!line.includes(':') && !/^No battery detected$/i.test(line)) {
      plainLines.push(line);
    }
  }

  const modelName = plainLines.length > 0 ? plainLines.join(' · ') : undefined;
  if (!modelName && !chipOrCpu && !ramRaw && !serialNumber && maxCapacityPct === null && !smartStatus) {
    return null;
  }

  return {
    schemaVersion: '1.0',
    source: 'macos-script',
    platform,
    collectedAt: new Date().toISOString(),
    device: {
      modelName,
      chipOrCpu,
      ramRaw,
      serialNumber,
      osVersion,
    },
    ...(cycleCount !== null || maxCapacityPct !== null
      ? {
          battery: {
            cycleCount,
            maxCapacityPct,
            designCapacityMah: null,
            maxCapacityMah: null,
            chargerWatts: null,
          },
        }
      : {}),
    ...(smartStatus ? { storage: { smartStatus } } : {}),
  };
}

export function parseInspectionJson(
  raw: string,
  osPlatform: OsPlatform,
  t: TranslationSchema
): {
  payload?: InspectionPayload;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { error: t.analyzer.emptyInput };
  }

  if (trimmed.startsWith('{')) {
    try {
      const data: unknown = JSON.parse(trimmed);
      if (!isPlainObject(data) || !isPlainObject(data.device)) {
        return { error: t.analyzer.invalidPayload };
      }
      const normalized = sanitizeDeepPayload(data, OS_TO_PLATFORM[osPlatform]);
      if (!normalized) {
        return { error: t.analyzer.invalidPayload };
      }
      return { payload: normalized };
    } catch (err) {
      return {
        error: formatText(t.analyzer.invalidJson, {
          message: err instanceof Error ? err.message : t.analyzer.syntaxError,
        }),
      };
    }
  }

  const parsedText = parsePlainTextOutput(trimmed, osPlatform);
  if (parsedText) {
    return { payload: parsedText };
  }

  return {
    error: t.analyzer.unrecognizedOutput,
  };
}

export function analyzePayload(
  payload: InspectionPayload | null,
  t: TranslationSchema
): AutoFinding[] {
  if (!isPlainObject(payload)) return [];
  const findings: AutoFinding[] = [];
  const a = t.analyzer;

  if (isPlainObject(payload.device)) {
    const modelName =
      typeof payload.device.modelName === 'string' && payload.device.modelName.trim()
        ? payload.device.modelName
        : undefined;
    const chipOrCpu =
      typeof payload.device.chipOrCpu === 'string' && payload.device.chipOrCpu.trim()
        ? payload.device.chipOrCpu
        : undefined;
    const ramRaw =
      typeof payload.device.ramRaw === 'string' && payload.device.ramRaw.trim()
        ? payload.device.ramRaw
        : undefined;

    if (modelName || chipOrCpu || ramRaw) {
      findings.push({
        id: 'hw-parsed',
        severity: 'info',
        verdictTag: 'pass',
        category: 'hardware',
        title: formatText(a.hwDetectedTitle, {
          platform: typeof payload.platform === 'string' ? payload.platform : 'macos',
        }),
        detail: [modelName, chipOrCpu, ramRaw ? `RAM ${ramRaw}` : undefined]
          .filter(Boolean)
          .join(' · '),
        shortVerdict: a.hwDetectedVerdict,
      });
    }
  }

  if (isPlainObject(payload.security)) {
    const {
      depEnrolled,
      mdmEnrolled,
      hostsAppleBlocked,
      blockedDomains,
      hostsChecked,
      hostsStatus,
      suspiciousHostsEntries,
      sipEnabled,
    } = payload.security;

    if (depEnrolled === true || mdmEnrolled === true) {
      findings.push({
        id: 'sec-mdm',
        severity: 'critical',
        verdictTag: 'fail',
        category: 'security',
        title: a.mdmDetectedTitle,
        detail: formatText(a.mdmDetectedDetail, {
          dep: String(depEnrolled),
          mdm: String(mdmEnrolled),
        }),
        shortVerdict: a.mdmDetectedVerdict,
      });
    } else if (depEnrolled === false && mdmEnrolled === false) {
      findings.push({
        id: 'sec-mdm-ok',
        severity: 'ok',
        verdictTag: 'pass',
        category: 'security',
        title: a.mdmOkTitle,
        detail: a.mdmOkDetail,
        shortVerdict: a.mdmOkVerdict,
      });
    }

    const combinedDomains = Array.from(
      new Set([
        ...(Array.isArray(blockedDomains)
          ? blockedDomains.filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
          : []),
        ...(Array.isArray(suspiciousHostsEntries)
          ? suspiciousHostsEntries.filter(
              (d): d is string => typeof d === 'string' && d.trim().length > 0
            )
          : []),
      ])
    );

    if (hostsAppleBlocked === true || hostsStatus === 'suspicious' || combinedDomains.length > 0) {
      findings.push({
        id: 'sec-hosts-bypass',
        severity: 'critical',
        verdictTag: 'fail',
        category: 'security',
        title: a.hostsBlockedTitle,
        detail: formatText(a.hostsBlockedDetail, {
          domains: combinedDomains.join(', ') || '-',
        }),
        shortVerdict: a.hostsBlockedVerdict,
      });
    } else if (
      hostsStatus === 'clean' ||
      (hostsChecked === true && combinedDomains.length === 0) ||
      (payload.platform === 'macos' &&
        hostsStatus === undefined &&
        !hostsAppleBlocked &&
        combinedDomains.length === 0)
    ) {
      findings.push({
        id: 'sec-hosts-ok',
        severity: 'ok',
        verdictTag: 'pass',
        category: 'security',
        title: a.hostsOkTitle,
        detail: a.hostsOkDetail,
        shortVerdict: a.hostsOkVerdict,
      });
    } else if (hostsStatus === 'unreadable') {
      findings.push({
        id: 'sec-hosts-unreadable',
        severity: 'info',
        verdictTag: 'na',
        category: 'security',
        title: a.hostsUnreadableTitle,
        detail: a.hostsUnreadableDetail,
        shortVerdict: a.hostsUnreadableVerdict,
      });
    }

    if (sipEnabled === false) {
      findings.push({
        id: 'sec-sip',
        severity: 'warn',
        verdictTag: 'fail',
        category: 'security',
        title: a.sipDisabledTitle,
        detail: a.sipDisabledDetail,
        shortVerdict: a.sipDisabledVerdict,
      });
    }
  }

  if (isPlainObject(payload.battery)) {
    const { cycleCount, maxCapacityPct, condition, chargerWatts } = payload.battery;
    if (typeof condition === 'string' && condition.trim()) {
      const isBatteryCondOk =
        /\b(normal|good|ok)\b/i.test(condition) &&
        !/\b(not\s+good|not\s+normal|not\s+ok|abnormal|poor|bad|fair|replace|service|weak|degraded)\b/i.test(
          condition
        );
      if (!isBatteryCondOk) {
        findings.push({
          id: 'bat-cond',
          severity: 'warn',
          verdictTag: 'fail',
          category: 'battery',
          title: formatText(a.batCondWarnTitle, { condition }),
          detail: a.batCondWarnDetail,
          shortVerdict: formatText(a.batCondWarnVerdict, { condition }),
        });
      }
    }
    if (typeof cycleCount === 'number' && Number.isFinite(cycleCount)) {
      if (cycleCount > 800) {
        findings.push({
          id: 'bat-cycle-high',
          severity: 'warn',
          verdictTag: 'fail',
          category: 'battery',
          title: formatText(a.batCycleHighTitle, { cycles: cycleCount }),
          detail: a.batCycleHighDetail,
          shortVerdict: formatText(a.batCycleHighVerdict, { cycles: cycleCount }),
        });
      } else {
        findings.push({
          id: 'bat-cycle-ok',
          severity: 'ok',
          verdictTag: 'pass',
          category: 'battery',
          title: formatText(a.batCycleOkTitle, { cycles: cycleCount }),
          detail:
            typeof maxCapacityPct === 'number' && Number.isFinite(maxCapacityPct)
              ? formatText(a.batCycleOkDetailPct, { pct: maxCapacityPct })
              : a.batCycleOkDetailGeneric,
          shortVerdict: formatText(a.batCycleOkVerdict, { cycles: cycleCount }),
        });
      }
    }
    if (
      typeof maxCapacityPct === 'number' &&
      Number.isFinite(maxCapacityPct) &&
      maxCapacityPct < 80
    ) {
      findings.push({
        id: 'bat-cap-low',
        severity: 'warn',
        verdictTag: 'fail',
        category: 'battery',
        title: formatText(a.batCapLowTitle, { pct: maxCapacityPct }),
        detail: a.batCapLowDetail,
        shortVerdict: formatText(a.batCapLowVerdict, { pct: maxCapacityPct }),
      });
    }
    if (typeof chargerWatts === 'number' && Number.isFinite(chargerWatts) && chargerWatts > 0) {
      findings.push({
        id: 'bat-charger',
        severity: 'info',
        verdictTag: 'pass',
        category: 'battery',
        title: formatText(a.batChargerTitle, { watts: chargerWatts }),
        detail: a.batChargerDetail,
        shortVerdict: formatText(a.batChargerVerdict, { watts: chargerWatts }),
      });
    }
  }

  if (isPlainObject(payload.storage)) {
    const { smartStatus, percentageUsed, capacityRaw } = payload.storage;
    if (typeof smartStatus === 'string' && smartStatus.trim()) {
      const isSmartHealthy =
        /\b(verified|healthy|ok|passed)\b/i.test(smartStatus) &&
        !/\b(unhealthy|not\s+verified|not\s+passed|not\s+ok|fail|failed|failing|error|errors|bad|critical|warning|warnings|degraded)\b/i.test(
          smartStatus
        );
      if (!isSmartHealthy) {
        findings.push({
          id: 'ssd-smart-fail',
          severity: 'critical',
          verdictTag: 'fail',
          category: 'storage',
          title: formatText(a.ssdSmartFailTitle, { status: smartStatus }),
          detail: a.ssdSmartFailDetail,
          shortVerdict: formatText(a.ssdSmartFailVerdict, { status: smartStatus }),
        });
      } else {
        findings.push({
          id: 'ssd-smart-ok',
          severity: 'ok',
          verdictTag: 'pass',
          category: 'storage',
          title: formatText(a.ssdSmartOkTitle, { status: smartStatus }),
          detail:
            typeof capacityRaw === 'string' && capacityRaw.trim()
              ? formatText(a.ssdSmartOkDetailCap, { capacity: capacityRaw })
              : a.ssdSmartOkDetailGeneric,
          shortVerdict: formatText(a.ssdSmartOkVerdict, { status: smartStatus }),
        });
      }
    }
    if (typeof percentageUsed === 'number' && Number.isFinite(percentageUsed) && percentageUsed >= 80) {
      findings.push({
        id: 'ssd-wear',
        severity: 'warn',
        verdictTag: 'fail',
        category: 'storage',
        title: formatText(a.ssdWearHighTitle, { pct: percentageUsed }),
        detail: a.ssdWearHighDetail,
        shortVerdict: formatText(a.ssdWearHighVerdict, { pct: percentageUsed }),
      });
    }
  }

  return findings;
}

export function computeVerdict(
  checklist: ChecklistStepDef[],
  steps: Record<string, StepState>,
  findings: AutoFinding[],
  t: TranslationSchema,
  disabledStepIds?: ReadonlySet<ChecklistStepId>
): VerdictResult {
  const activeChecklist = disabledStepIds
    ? checklist.filter((def) => !disabledStepIds.has(def.id))
    : checklist;
  let pass = 0;
  let warn = 0;
  let fail = 0;
  let untested = 0;
  let criticalStepFailed = false;
  const autoMap = deriveAutoStepVerdicts(findings);

  for (const def of activeChecklist) {
    const resolved = resolveStepVerdict(def, steps[def.id], autoMap[def.id], t);
    if (resolved.tag === 'pass') pass += 1;
    else if (resolved.tag === 'fail') {
      fail += 1;
      if (def.critical) criticalStepFailed = true;
    } else {
      untested += 1;
    }
  }

  const criticalFindings = findings.filter((f) => f.severity === 'critical').length;

  if (criticalFindings > 0 || criticalStepFailed || fail > 0) {
    return {
      level: 'fail',
      label: t.analyzer.verdictFailLabel,
      reason:
        criticalFindings > 0
          ? t.analyzer.verdictFailReasonCritical
          : t.analyzer.verdictFailReasonSteps,
      counts: { pass, warn, fail, untested, criticalFindings },
    };
  }

  if (activeChecklist.length === 0 || untested > 0) {
    return {
      level: 'insufficient',
      label: t.analyzer.verdictInsufficientLabel,
      reason: formatText(t.analyzer.verdictInsufficientReason, {
        untested,
        total: activeChecklist.length,
      }),
      counts: { pass, warn, fail, untested, criticalFindings },
    };
  }

  return {
    level: 'pass',
    label: t.analyzer.verdictPassLabel,
    reason: t.analyzer.verdictPassReason,
    counts: { pass, warn, fail, untested, criticalFindings },
  };
}

export const DEMO_MACOS_PAYLOAD: InspectionPayload = {
  schemaVersion: '1.0',
  source: 'macos-script',
  platform: 'macos',
  collectedAt: new Date().toISOString(),
  device: {
    modelName: 'MacBook Pro',
    modelIdentifier: 'Mac14,9',
    serialNumber: 'X9K2M4P7Q1',
    chipOrCpu: 'Apple M2 Pro',
    ramRaw: '16 GB',
    osVersion: '15.3.1',
  },
  security: {
    depEnrolled: false,
    mdmEnrolled: false,
    hostsAppleBlocked: true,
    blockedDomains: ['mdmenrollment.apple.com', 'albert.apple.com'],
    sipEnabled: true,
  },
  battery: {
    cycleCount: 142,
    maxCapacityPct: 93,
    designCapacityMah: 6075,
    maxCapacityMah: 5650,
    condition: 'Normal',
    isCharging: true,
    chargerWatts: 67,
  },
  storage: {
    mediaName: 'APPLE SSD AP0512Z',
    capacityRaw: '500.28 GB',
    smartStatus: 'Verified',
  },
};
