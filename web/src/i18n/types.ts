import type { ChecklistStepId, DeviceCategory, LanguageCode, OsPlatform } from '../types/inspection';

export interface StepTranslation {
  title: string;
  summary: string;
  instructions: string[];
  passSentence: string;
  failSentence: string;
  naSentence: string;
  naWebBlockedSentence: string;
}

export interface DownloadHelperTranslation {
  fileName: string;
  downloadUrl: string;
  buttonLabel: string;
  plainReason: string;
  privilegeNote?: string;
  installTitle: string;
  installSteps: string[];
}

export interface TranslationSchema {
  langCode: LanguageCode;
  langName: string;
  langShort: string;

  app: {
    brandSubtitle: string;
    newSession: string;
    compileReport: string;
    recheck: string;
    lockedBanner: string;
    lockedSwitchToReport: string;
    snapshotGeneratedAt: string;
    languageLabel: string;
    selectDevicePromptTitle: string;
    selectDevicePromptBody: string;
    tabs: {
      detect: string;
      checklist: string;
      report: string;
    };
  };

  menu: {
    level1Label: string;
    level2Label: string;
    notApplicableTooltip: string;
    readyBadge: string;
    helperBadge: string;
    categories: Record<DeviceCategory, { label: string; subtitle: string }>;
    platforms: Record<OsPlatform, { label: string; fullLabel: string; commandHint: string }>;
  };

  verdictTags: {
    pass: string;
    fail: string;
    na: string;
  };

  detect: {
    browserCardTitle: string;
    detectedMac: string;
    detectedOther: string;
    gpuLabel: string;
    screenLabel: string;
    cpuLabel: string;
    safariCapNote: string;
    browserLabel: string;
    browserSafari: string;
    browserOther: string;
    deepTitle: string;
    helperToolBadge: string;
    loadDemoButton: string;
    copyCommand: string;
    copied: string;
    pastePlaceholder: string;
    analyzeButton: string;
    clearButton: string;
    unknownError: string;
    autoResultsTitle: string;
    defaultDeviceName: string;
    downloadHelperNotice: string;
    desktopScanner: {
      title: string;
      description: string;
      scanDeviceBtn: string;
      scanningBtn: string;
      detectUsbBtn: string;
      scanUsbBtn: string;
      usbStateUnauthorized: string;
      usbStateLocked: string;
      noUsbDetected: string;
      errorPrefix: string;
      unknownError: string;
    };
  };

  checklist: {
    webToolsHeading: string;
    webToolsSubtitle: string;
    groupDividerLabel: string;
    unavailableHeading: string;
    unavailableSubtitle: string;
    unavailableBadge: string;
    unavailableButtonLabel: string;
    importantBadge: string;
    webToolBadge: string;
    toolRecordedLabel: string;
    readOnlyToolNotice: string;
    notePlaceholder: string;
    resultLabel: string;
    markPass: string;
    markFail: string;
    markNa: string;
    goToDeepCheckButton: string;
    autoFilledFromHelper: string;
    desktopOptional: {
      note: string;
      enableLabel: string;
      excludedBadge: string;
      excludedSentence: string;
      excludedReportNote: string;
    };
    hostsSubcheck: {
      title: string;
      cleanSentence: string;
      suspiciousSentence: string;
      unreadableSentence: string;
      pendingSentence: string;
      domainsLabel: string;
    };
    steps: Record<ChecklistStepId, StepTranslation>;
    osStepOverrides: Partial<Record<OsPlatform, Partial<Record<ChecklistStepId, Partial<StepTranslation>>>>>;
    downloadHelpers: Record<OsPlatform, DownloadHelperTranslation>;
  };

  tools: {
    reset: string;
    screen: {
      intro: string;
      startButton: string;
      progress: string;
      modeLabel: string;
      exitButton: string;
      nextHint: string;
      metricSummary: string;
      stages: Array<{ name: string; tip: string }>;
    };
    keyboard: {
      pressedLabel: string;
      doublePressLabel: string;
      currentKeyLabel: string;
      metricSummary: string;
      metricReset: string;
      startToggle: string;
      stopToggle: string;
      statusIdle: string;
      statusActive: string;
      deepLockBtn: string;
      deepLockActive: string;
      deepLockExit: string;
    };
    trackpad: {
      instruction: string;
      metricSummary: string;
      metricReset: string;
    };
    audio: {
      leftBtn: string;
      rightBtn: string;
      bothBtn: string;
      sweepBtn: string;
      stopBtn: string;
      leftName: string;
      rightName: string;
      bothName: string;
      sweepName: string;
      metricSummary: string;
    };
    mic: {
      startBtn: string;
      recordBtn: string;
      recordingBtn: string;
      stopBtn: string;
      inputLevelLabel: string;
      metricConnected: string;
      metricRecorded: string;
      errorPrefix: string;
      permissionDenied: string;
    };
    camera: {
      startBtn: string;
      stopBtn: string;
      hint: string;
      metricActive: string;
      errorPrefix: string;
      permissionDenied: string;
    };
    stress: {
      duration2m: string;
      duration3m: string;
      duration5m: string;
      startBtn: string;
      stopBtn: string;
      fpsLabel: string;
      fpsDropLabel: string;
      metricSummary: string;
      noWebGl: string;
      shaderError: string;
    };
  };

  analyzer: {
    emptyInput: string;
    invalidPayload: string;
    invalidJson: string;
    syntaxError: string;
    unrecognizedOutput: string;
    hwDetectedTitle: string;
    hwDetectedVerdict: string;
    mdmDetectedTitle: string;
    mdmDetectedDetail: string;
    mdmDetectedVerdict: string;
    mdmOkTitle: string;
    mdmOkDetail: string;
    mdmOkVerdict: string;
    hostsBlockedTitle: string;
    hostsBlockedDetail: string;
    hostsBlockedVerdict: string;
    hostsOkTitle: string;
    hostsOkDetail: string;
    hostsOkVerdict: string;
    hostsUnreadableTitle: string;
    hostsUnreadableDetail: string;
    hostsUnreadableVerdict: string;
    sipDisabledTitle: string;
    sipDisabledDetail: string;
    sipDisabledVerdict: string;
    batCondWarnTitle: string;
    batCondWarnDetail: string;
    batCondWarnVerdict: string;
    batCycleHighTitle: string;
    batCycleHighDetail: string;
    batCycleHighVerdict: string;
    batCycleOkTitle: string;
    batCycleOkDetailPct: string;
    batCycleOkDetailGeneric: string;
    batCycleOkVerdict: string;
    batCapLowTitle: string;
    batCapLowDetail: string;
    batCapLowVerdict: string;
    batChargerTitle: string;
    batChargerDetail: string;
    batChargerVerdict: string;
    ssdSmartFailTitle: string;
    ssdSmartFailDetail: string;
    ssdSmartFailVerdict: string;
    ssdSmartOkTitle: string;
    ssdSmartOkDetailCap: string;
    ssdSmartOkDetailGeneric: string;
    ssdSmartOkVerdict: string;
    ssdWearHighTitle: string;
    ssdWearHighDetail: string;
    ssdWearHighVerdict: string;
    verdictFailLabel: string;
    verdictFailReasonCritical: string;
    verdictFailReasonSteps: string;
    verdictInsufficientLabel: string;
    verdictInsufficientReason: string;
    verdictPassLabel: string;
    verdictPassReason: string;
  };

  report: {
    disclaimerTitle: string;
    disclaimerBody: string;
    bannerSubtitle: string;
    countPass: string;
    countFail: string;
    countNa: string;
    sectionHardware: string;
    modelLabel: string;
    serialLabel: string;
    chipRamOsLabel: string;
    batteryLabel: string;
    storageLabel: string;
    screenLabel: string;
    notImportedYet: string;
    notAvailable: string;
    cyclesUnit: string;
    chargerPrefix: string;
    sectionAutoFindings: string;
    sectionChecklist: string;
    notePrefix: string;
    roadmapTitle: string;
    roadmapBody: string;
  };
}
