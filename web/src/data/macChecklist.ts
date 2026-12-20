import { formatText } from '../i18n';
import type { TranslationSchema } from '../i18n/types';
import type {
  AutoFinding,
  ChecklistStepDef,
  ChecklistStepId,
  DeviceCategory,
  InspectionPayload,
  OsPlatform,
  StepState,
  ToolId,
  VerdictTag,
} from '../types/inspection';

export const DESKTOP_OPTIONAL_STEP_IDS = ['camera', 'trackpad'] as const;
export type DesktopOptionalStepId = (typeof DESKTOP_OPTIONAL_STEP_IDS)[number];

interface StepMeta {
  id: ChecklistStepId;
  category: ChecklistStepDef['category'];
  critical: boolean;
  webRunnable: boolean;
  toolId?: ToolId;
  applicableCategories: DeviceCategory[];
}

const CHECKLIST_META: StepMeta[] = [
  {
    id: 'screen',
    category: 'interactive',
    critical: true,
    webRunnable: true,
    toolId: 'screen',
    applicableCategories: ['desktop', 'laptop', 'phone'],
  },
  {
    id: 'keyboard',
    category: 'interactive',
    critical: true,
    webRunnable: true,
    toolId: 'keyboard',
    applicableCategories: ['desktop', 'laptop'],
  },
  {
    id: 'trackpad',
    category: 'interactive',
    critical: true,
    webRunnable: true,
    toolId: 'trackpad',
    applicableCategories: ['desktop', 'laptop'],
  },
  {
    id: 'audio',
    category: 'interactive',
    critical: false,
    webRunnable: true,
    toolId: 'audio',
    applicableCategories: ['desktop', 'laptop', 'phone'],
  },
  {
    id: 'mic',
    category: 'interactive',
    critical: false,
    webRunnable: true,
    toolId: 'mic',
    applicableCategories: ['desktop', 'laptop', 'phone'],
  },
  {
    id: 'camera',
    category: 'interactive',
    critical: false,
    webRunnable: true,
    toolId: 'camera',
    applicableCategories: ['desktop', 'laptop', 'phone'],
  },
  {
    id: 'stress',
    category: 'interactive',
    critical: false,
    webRunnable: true,
    toolId: 'stress',
    applicableCategories: ['desktop', 'laptop', 'phone'],
  },
  {
    id: 'ports-diagnostics',
    category: 'diagnostics',
    critical: false,
    webRunnable: true,
    applicableCategories: ['desktop', 'laptop', 'phone'],
  },
  {
    id: 'mdm-security',
    category: 'security',
    critical: true,
    webRunnable: false,
    applicableCategories: ['desktop', 'laptop', 'phone'],
  },
  {
    id: 'specs-refurb',
    category: 'hardware',
    critical: true,
    webRunnable: false,
    applicableCategories: ['desktop', 'laptop', 'phone'],
  },
  {
    id: 'battery-power',
    category: 'hardware',
    critical: true,
    webRunnable: false,
    applicableCategories: ['laptop', 'phone'],
  },
  {
    id: 'ssd-smart',
    category: 'hardware',
    critical: true,
    webRunnable: false,
    applicableCategories: ['desktop', 'laptop', 'phone'],
  },
];

export function getChecklistForDevice(
  category: DeviceCategory,
  platform: OsPlatform,
  t: TranslationSchema
): ChecklistStepDef[] {
  const osOverrides = t.checklist.osStepOverrides[platform];

  return CHECKLIST_META.filter((meta) => meta.applicableCategories.includes(category)).map((meta) => {
    const baseText = t.checklist.steps[meta.id];
    const overrideText = osOverrides?.[meta.id];
    return {
      id: meta.id,
      category: meta.category,
      critical: meta.critical,
      webRunnable: meta.webRunnable,
      toolId: meta.toolId,
      title: overrideText?.title ?? baseText.title,
      summary: overrideText?.summary ?? baseText.summary,
      instructions: overrideText?.instructions ?? baseText.instructions,
    };
  });
}

export function getDisabledChecklistStepIds(
  category: DeviceCategory,
  desktopOptionalEnabled?: Partial<Record<'camera' | 'trackpad', boolean>>
): Set<ChecklistStepId> {
  const disabled = new Set<ChecklistStepId>();
  if (category !== 'desktop') return disabled;
  for (const id of DESKTOP_OPTIONAL_STEP_IDS) {
    if (!desktopOptionalEnabled?.[id]) {
      disabled.add(id);
    }
  }
  return disabled;
}

export function deriveAutoStepVerdicts(
  findings: AutoFinding[]
): Partial<Record<ChecklistStepId, VerdictTag>> {
  const result: Partial<Record<ChecklistStepId, VerdictTag>> = {};

  const secFindings = findings.filter((f) => f.category === 'security');
  if (secFindings.length > 0) {
    if (secFindings.some((f) => f.verdictTag === 'fail')) {
      result['mdm-security'] = 'fail';
    } else if (
      secFindings.some((f) => f.id === 'sec-mdm-ok') &&
      !secFindings.some((f) => f.id === 'sec-hosts-unreadable')
    ) {
      result['mdm-security'] = 'pass';
    }
  }

  const hwFindings = findings.filter((f) => f.category === 'hardware');
  if (hwFindings.length > 0) {
    if (hwFindings.some((f) => f.verdictTag === 'fail')) {
      result['specs-refurb'] = 'fail';
    } else if (
      hwFindings.some((f) => f.verdictTag === 'pass') &&
      !hwFindings.some((f) => f.verdictTag === 'na')
    ) {
      result['specs-refurb'] = 'pass';
    }
  }

  const batFindings = findings.filter((f) => f.category === 'battery');
  if (batFindings.length > 0) {
    if (batFindings.some((f) => f.verdictTag === 'fail')) {
      result['battery-power'] = 'fail';
    } else if (
      batFindings.some((f) => f.verdictTag === 'pass') &&
      !batFindings.some((f) => f.verdictTag === 'na')
    ) {
      result['battery-power'] = 'pass';
    }
  }

  const storageFindings = findings.filter((f) => f.category === 'storage');
  if (storageFindings.length > 0) {
    if (storageFindings.some((f) => f.verdictTag === 'fail')) {
      result['ssd-smart'] = 'fail';
    } else if (
      storageFindings.some((f) => f.verdictTag === 'pass') &&
      !storageFindings.some((f) => f.verdictTag === 'na')
    ) {
      result['ssd-smart'] = 'pass';
    }
  }

  return result;
}

export interface HostsSubcheckResult {
  tag: VerdictTag;
  pathLabel: string;
  sentence: string;
  domains: string[];
  status: 'clean' | 'suspicious' | 'unreadable' | 'pending';
}

export function resolveHostsSubcheck(
  payload: InspectionPayload | null,
  findings: AutoFinding[],
  osPlatform: OsPlatform,
  t: TranslationSchema
): HostsSubcheckResult {
  const pathLabel =
    osPlatform === 'win' ? 'C:\\Windows\\System32\\drivers\\etc\\hosts' : '/etc/hosts';

  const domains = Array.from(
    new Set([
      ...(Array.isArray(payload?.security?.blockedDomains)
        ? payload.security.blockedDomains
        : []),
      ...(Array.isArray(payload?.security?.suspiciousHostsEntries)
        ? payload.security.suspiciousHostsEntries
        : []),
    ])
  ).filter(Boolean);

  const hasBypass =
    findings.some((f) => f.id === 'sec-hosts-bypass') ||
    payload?.security?.hostsAppleBlocked === true ||
    payload?.security?.hostsStatus === 'suspicious' ||
    domains.length > 0;

  if (hasBypass) {
    return {
      tag: 'fail',
      pathLabel,
      sentence: formatText(t.checklist.hostsSubcheck.suspiciousSentence, {
        domains: domains.join(', ') || pathLabel,
      }),
      domains,
      status: 'suspicious',
    };
  }

  const hasUnreadable =
    findings.some((f) => f.id === 'sec-hosts-unreadable') ||
    payload?.security?.hostsStatus === 'unreadable';

  if (hasUnreadable) {
    return {
      tag: 'na',
      pathLabel,
      sentence: t.checklist.hostsSubcheck.unreadableSentence,
      domains: [],
      status: 'unreadable',
    };
  }

  const hasOk =
    findings.some((f) => f.id === 'sec-hosts-ok') ||
    payload?.security?.hostsStatus === 'clean' ||
    (payload?.security?.hostsChecked === true && domains.length === 0);

  if (hasOk) {
    return {
      tag: 'pass',
      pathLabel,
      sentence: t.checklist.hostsSubcheck.cleanSentence,
      domains: [],
      status: 'clean',
    };
  }

  return {
    tag: 'na',
    pathLabel,
    sentence: t.checklist.hostsSubcheck.pendingSentence,
    domains: [],
    status: 'pending',
  };
}

export function resolveStepVerdict(
  step: ChecklistStepDef,
  state: StepState | undefined,
  autoTag: VerdictTag | undefined,
  t: TranslationSchema
): { tag: VerdictTag; label: string; sentence: string; isAuto: boolean } {
  const text = t.checklist.steps[step.id];

  // Manual status takes priority if user explicitly marked it
  if (state?.status === 'pass') {
    return { tag: 'pass', label: t.verdictTags.pass, sentence: text.passSentence, isAuto: false };
  }
  if (state?.status === 'fail' || state?.status === 'warn') {
    return { tag: 'fail', label: t.verdictTags.fail, sentence: text.failSentence, isAuto: false };
  }

  // Otherwise use auto verdict from imported helper tool data (for non-web steps)
  if (autoTag === 'pass') {
    return { tag: 'pass', label: t.verdictTags.pass, sentence: text.passSentence, isAuto: true };
  }
  if (autoTag === 'fail') {
    return { tag: 'fail', label: t.verdictTags.fail, sentence: text.failSentence, isAuto: true };
  }

  return {
    tag: 'na',
    label: t.verdictTags.na,
    sentence: step.webRunnable ? text.naSentence : text.naWebBlockedSentence,
    isAuto: false,
  };
}
