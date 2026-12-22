import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileBarChart2,
  Laptop,
  Lock,
  RotateCcw,
  Terminal,
  Unlock,
} from 'lucide-react';
import { getTranslations, I18nContext, SUPPORTED_LANGUAGES, type FlagCode } from './i18n';
import { getChecklistForDevice, getDisabledChecklistStepIds } from './data/macChecklist';
import { getLevel1 } from './data/deviceCatalog';
import { collectPassiveSignals } from './lib/passiveDetect';
import { analyzePayload, computeVerdict } from './lib/payloadAnalyzer';
import { createEmptySession, loadSession, saveSession } from './lib/storage';
import type {
  DeviceCategory,
  InspectionPayload,
  LanguageCode,
  OsPlatform,
  PassiveSignals,
  ReportSnapshot,
  SessionState,
  StepState,
  ToolId,
} from './types/inspection';
import { TopLayerMenu } from './components/TopLayerMenu';
import { DeepImportPanel } from './components/DeepImportPanel';
import { ChecklistWorkspace } from './components/ChecklistWorkspace';
import { LiveReport } from './components/LiveReport';

type TabId = 'detect' | 'checklist' | 'report';

type SessionAction =
  | { type: 'SET_LANGUAGE'; language: LanguageCode }
  | { type: 'SELECT_CATEGORY'; category: DeviceCategory }
  | { type: 'SELECT_PLATFORM'; platform: OsPlatform }
  | { type: 'IMPORT_PAYLOAD'; payload: InspectionPayload }
  | { type: 'CLEAR_PAYLOAD' }
  | { type: 'UPDATE_STEP'; stepId: string; patch: Partial<StepState> }
  | { type: 'SET_TOOL_METRIC'; toolId: ToolId; summary: string }
  | { type: 'TOGGLE_DESKTOP_OPTIONAL'; stepId: 'camera' | 'trackpad' }
  | { type: 'COMPILE_REPORT'; passive: PassiveSignals; generatedAt: string }
  | { type: 'UNLOCK_FOR_RECHECK' }
  | { type: 'RESET_ALL' };

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'SET_LANGUAGE': {
      if (state.language === action.language) return state;
      return { ...state, language: action.language };
    }

    case 'UNLOCK_FOR_RECHECK': {
      if (state.reportSnapshot === null) return state;
      return { ...state, reportSnapshot: null };
    }

    case 'RESET_ALL': {
      return createEmptySession(state.language);
    }

    case 'SELECT_CATEGORY': {
      if (state.reportSnapshot !== null) return state;
      const l1 = getLevel1(action.category);
      const nextPlatform =
        state.deviceSelected && l1.allowedOs.includes(state.osPlatform)
          ? state.osPlatform
          : l1.defaultOs;
      if (
        state.deviceSelected &&
        state.deviceCategory === action.category &&
        state.osPlatform === nextPlatform
      ) {
        return state;
      }
      return {
        ...state,
        deviceSelected: true,
        deviceCategory: action.category,
        osPlatform: nextPlatform,
      };
    }

    case 'SELECT_PLATFORM': {
      if (state.reportSnapshot !== null) return state;
      if (state.deviceSelected && state.osPlatform === action.platform) return state;
      return { ...state, deviceSelected: true, osPlatform: action.platform };
    }

    case 'IMPORT_PAYLOAD': {
      if (state.reportSnapshot !== null) return state;
      return { ...state, deepPayload: action.payload };
    }

    case 'CLEAR_PAYLOAD': {
      if (state.reportSnapshot !== null) return state;
      if (state.deepPayload === null) return state;
      return { ...state, deepPayload: null };
    }

    case 'UPDATE_STEP': {
      if (state.reportSnapshot !== null) return state;
      const current = state.steps[action.stepId] ?? { status: 'untested', note: '' };
      const next: StepState = { ...current, ...action.patch };
      if (next.status === current.status && next.note === current.note) {
        return state;
      }
      return {
        ...state,
        steps: {
          ...state.steps,
          [action.stepId]: next,
        },
      };
    }

    case 'SET_TOOL_METRIC': {
      if (state.reportSnapshot !== null) return state;
      return {
        ...state,
        toolMetrics: { ...state.toolMetrics, [action.toolId]: action.summary },
      };
    }

    case 'TOGGLE_DESKTOP_OPTIONAL': {
      if (state.reportSnapshot !== null) return state;
      const prevMap = state.desktopOptionalEnabled ?? {};
      const nextEnabled = !prevMap[action.stepId];
      return {
        ...state,
        desktopOptionalEnabled: {
          ...prevMap,
          [action.stepId]: nextEnabled,
        },
      };
    }

    case 'COMPILE_REPORT': {
      if (state.reportSnapshot !== null) return state;
      const snapshot: ReportSnapshot = {
        generatedAt: action.generatedAt,
        deviceCategory: state.deviceCategory,
        osPlatform: state.osPlatform,
        deepPayload: state.deepPayload ? deepClone(state.deepPayload) : null,
        steps: deepClone(state.steps),
        toolMetrics: deepClone(state.toolMetrics),
        desktopOptionalEnabled: deepClone(state.desktopOptionalEnabled ?? {}),
        passive: deepClone(action.passive),
      };
      return {
        ...state,
        reportSnapshot: snapshot,
      };
    }
  }
}

function CountryFlag({ code }: { code: FlagCode }) {
  const cls = 'h-3.5 w-5 shrink-0 rounded-[2px] border border-white/15';
  switch (code) {
    case 'VN':
      return (
        <svg viewBox="0 0 30 20" className={cls} aria-hidden="true">
          <rect width="30" height="20" fill="#DA251D" />
          <polygon
            points="15,4 16.76,9.42 22.46,9.42 17.85,12.77 19.61,18.19 15,14.84 10.39,18.19 12.15,12.77 7.54,9.42 13.24,9.42"
            fill="#FFFF00"
          />
        </svg>
      );
    case 'US':
      return (
        <svg viewBox="0 0 30 20" className={cls} aria-hidden="true">
          <rect width="30" height="20" fill="#FFFFFF" />
          <rect y="0" width="30" height="2.86" fill="#B22234" />
          <rect y="5.71" width="30" height="2.86" fill="#B22234" />
          <rect y="11.43" width="30" height="2.86" fill="#B22234" />
          <rect y="17.14" width="30" height="2.86" fill="#B22234" />
          <rect width="13" height="11.43" fill="#3C3B6E" />
          <circle cx="3.2" cy="2.8" r="0.8" fill="#FFFFFF" />
          <circle cx="6.5" cy="2.8" r="0.8" fill="#FFFFFF" />
          <circle cx="9.8" cy="2.8" r="0.8" fill="#FFFFFF" />
          <circle cx="4.8" cy="5.7" r="0.8" fill="#FFFFFF" />
          <circle cx="8.2" cy="5.7" r="0.8" fill="#FFFFFF" />
          <circle cx="3.2" cy="8.6" r="0.8" fill="#FFFFFF" />
          <circle cx="6.5" cy="8.6" r="0.8" fill="#FFFFFF" />
          <circle cx="9.8" cy="8.6" r="0.8" fill="#FFFFFF" />
        </svg>
      );
    case 'JP':
      return (
        <svg viewBox="0 0 30 20" className={cls} aria-hidden="true">
          <rect width="30" height="20" fill="#FFFFFF" />
          <circle cx="15" cy="10" r="5.5" fill="#BC002D" />
        </svg>
      );
    case 'KR':
      return (
        <svg viewBox="0 0 30 20" className={cls} aria-hidden="true">
          <rect width="30" height="20" fill="#FFFFFF" />
          <circle cx="15" cy="10" r="4.5" fill="#CD2E3A" />
          <path d="M10.5,10 A4.5,4.5 0 0,0 19.5,10 A2.25,2.25 0 0,0 15,10 A2.25,2.25 0 0,1 10.5,10 Z" fill="#0047A0" />
          <g stroke="#111827" strokeWidth="1.1">
            <line x1="5" y1="5.5" x2="8" y2="3.5" />
            <line x1="5.8" y1="6.8" x2="8.8" y2="4.8" />
            <line x1="22" y1="3.5" x2="25" y2="5.5" />
            <line x1="21.2" y1="4.8" x2="24.2" y2="6.8" />
            <line x1="5" y1="14.5" x2="8" y2="16.5" />
            <line x1="5.8" y1="13.2" x2="8.8" y2="15.2" />
            <line x1="22" y1="16.5" x2="25" y2="14.5" />
            <line x1="21.2" y1="15.2" x2="24.2" y2="13.2" />
          </g>
        </svg>
      );
  }
}

export default function App() {
  const [session, dispatch] = useReducer(sessionReducer, undefined, loadSession);
  const isLocked = session.reportSnapshot !== null;
  const [activeTab, setActiveTab] = useState<TabId>(() =>
    session.reportSnapshot !== null ? 'report' : 'detect'
  );
  const [langOpen, setLangOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement>(null);

  const passive = useMemo(() => collectPassiveSignals(), []);
  const t = useMemo(() => getTranslations(session.language), [session.language]);

  const activeLanguageMeta = useMemo(
    () => SUPPORTED_LANGUAGES.find((item) => item.code === session.language) ?? SUPPORTED_LANGUAGES[0],
    [session.language]
  );

  useEffect(() => {
    saveSession(session);
  }, [session]);

  useEffect(() => {
    document.documentElement.lang = session.language;
    document.title = `2ndcheck.app — ${t.app.brandSubtitle}`;
  }, [session.language, t.app.brandSubtitle]);

  useEffect(() => {
    if (!langOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(event.target as Node)) {
        setLangOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLangOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [langOpen]);

  const activeChecklist = useMemo(
    () => getChecklistForDevice(session.deviceCategory, session.osPlatform, t),
    [session.deviceCategory, session.osPlatform, t]
  );

  const findings = useMemo(
    () => analyzePayload(session.deepPayload, t),
    [session.deepPayload, t]
  );

  const snapshot = session.reportSnapshot;
  const reportCategory = snapshot ? snapshot.deviceCategory : session.deviceCategory;
  const reportPlatform = snapshot ? snapshot.osPlatform : session.osPlatform;
  const reportPassive = snapshot ? snapshot.passive : passive;
  const reportPayload = snapshot ? snapshot.deepPayload : session.deepPayload;
  const reportSteps = snapshot ? snapshot.steps : session.steps;
  const reportToolMetrics = snapshot ? snapshot.toolMetrics : session.toolMetrics;
  const reportDesktopOptional = snapshot
    ? snapshot.desktopOptionalEnabled
    : (session.desktopOptionalEnabled ?? {});

  const reportChecklist = useMemo(
    () => getChecklistForDevice(reportCategory, reportPlatform, t),
    [reportCategory, reportPlatform, t]
  );

  const reportFindings = useMemo(
    () => analyzePayload(reportPayload, t),
    [reportPayload, t]
  );

  const reportDisabledStepIds = useMemo(
    () => getDisabledChecklistStepIds(reportCategory, reportDesktopOptional),
    [reportCategory, reportDesktopOptional]
  );

  const reportVerdict = useMemo(
    () =>
      computeVerdict(
        reportChecklist,
        reportSteps,
        reportFindings,
        t,
        reportDisabledStepIds
      ),
    [reportChecklist, reportSteps, reportFindings, t, reportDisabledStepIds]
  );

  const handleSelectLanguage = (language: LanguageCode) => {
    dispatch({ type: 'SET_LANGUAGE', language });
  };

  const handleSelectCategory = (category: DeviceCategory) => {
    if (!session.deviceSelected) {
      setActiveTab('detect');
    }
    dispatch({ type: 'SELECT_CATEGORY', category });
  };

  const handleSelectPlatform = (platform: OsPlatform) => {
    if (!session.deviceSelected) {
      setActiveTab('detect');
    }
    dispatch({ type: 'SELECT_PLATFORM', platform });
  };

  const handleImportPayload = (payload: InspectionPayload) => {
    dispatch({ type: 'IMPORT_PAYLOAD', payload });
  };

  const handleClearPayload = () => {
    dispatch({ type: 'CLEAR_PAYLOAD' });
  };

  const handleUpdateStep = (stepId: string, patch: Partial<StepState>) => {
    dispatch({ type: 'UPDATE_STEP', stepId, patch });
  };

  const handleToolMetric = (toolId: ToolId, summary: string) => {
    dispatch({ type: 'SET_TOOL_METRIC', toolId, summary });
  };

  const handleToggleDesktopOptional = (stepId: 'camera' | 'trackpad') => {
    dispatch({ type: 'TOGGLE_DESKTOP_OPTIONAL', stepId });
  };

  const handleCompileReport = () => {
    if (isLocked) return;
    dispatch({
      type: 'COMPILE_REPORT',
      passive,
      generatedAt: new Date().toISOString(),
    });
    setActiveTab('report');
  };

  const handleRecheck = () => {
    dispatch({ type: 'UNLOCK_FOR_RECHECK' });
    setActiveTab('checklist');
  };

  const handleResetAll = () => {
    dispatch({ type: 'RESET_ALL' });
    setActiveTab('detect');
  };

  return (
    <I18nContext.Provider value={{ lang: session.language, t, setLang: handleSelectLanguage }}>
      <div className="min-h-screen bg-slate-950 text-slate-100">
        <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                <Laptop className="h-5 w-5" />
              </div>
              <div>
                <h1
                  data-testid="brand-domain"
                  className="text-base font-bold tracking-tight text-white"
                >
                  2ndcheck.app
                </h1>
                <p data-testid="brand-slogan" className="text-[11px] text-slate-400">
                  {t.app.brandSubtitle}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Language Dropdown with Country Flags */}
              <div ref={langMenuRef} data-testid="language-switcher" className="relative">
                <button
                  type="button"
                  data-testid="language-dropdown-trigger"
                  aria-haspopup="listbox"
                  aria-expanded={langOpen}
                  aria-label={t.app.languageLabel}
                  onClick={() => setLangOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-900"
                >
                  <CountryFlag code={activeLanguageMeta.flagCode} />
                  <span>{activeLanguageMeta.name}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                      langOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {langOpen && (
                  <div
                    role="listbox"
                    aria-label={t.app.languageLabel}
                    data-testid="language-dropdown-menu"
                    className="absolute right-0 z-50 mt-1.5 w-48 overflow-hidden rounded-xl border border-slate-800 bg-slate-900 p-1 shadow-xl"
                  >
                    {SUPPORTED_LANGUAGES.map((item) => {
                      const active = item.code === session.language;
                      return (
                        <button
                          key={item.code}
                          type="button"
                          role="option"
                          aria-selected={active}
                          data-testid={`lang-${item.code}`}
                          onClick={() => {
                            handleSelectLanguage(item.code);
                            setLangOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                            active
                              ? 'bg-sky-600 text-white'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <CountryFlag code={item.flagCode} />
                            <span>{item.name}</span>
                          </span>
                          <span
                            className={`text-[10px] ${
                              active ? 'text-sky-100' : 'text-slate-500'
                            }`}
                          >
                            {item.short}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {isLocked && (
                <button
                  type="button"
                  data-testid="recheck-btn"
                  onClick={handleRecheck}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/25"
                >
                  <Unlock className="h-3.5 w-3.5" /> {t.app.recheck}
                </button>
              )}

              <button
                type="button"
                data-testid="new-data-btn"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-xs text-slate-300 transition hover:bg-slate-900"
              >
                <RotateCcw className="h-3.5 w-3.5" /> {t.app.newSession}
              </button>
            </div>
          </div>

          <TopLayerMenu
            deviceSelected={session.deviceSelected}
            deviceCategory={session.deviceCategory}
            osPlatform={session.osPlatform}
            locked={isLocked}
            onSelectCategory={handleSelectCategory}
            onSelectPlatform={handleSelectPlatform}
          />
        </header>

        {!session.deviceSelected ? (
          <div className="mx-auto max-w-5xl px-4 py-12">
            <section
              data-testid="select-device-prompt"
              className="mx-auto max-w-xl rounded-2xl border border-sky-500/30 bg-slate-900/70 p-8 text-center shadow-lg"
            >
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
                <Laptop className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-white">
                {t.app.selectDevicePromptTitle}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                {t.app.selectDevicePromptBody}
              </p>
            </section>
          </div>
        ) : (
          <main className="mx-auto max-w-5xl px-4 py-6">
            <nav className="mb-6 flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-2">
              <button
                type="button"
                data-testid="tab-detect"
                onClick={() => setActiveTab('detect')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium ${
                  activeTab === 'detect'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                }`}
              >
                <Terminal className="h-3.5 w-3.5" /> {t.app.tabs.detect}
              </button>
              <button
                type="button"
                data-testid="tab-checklist"
                onClick={() => setActiveTab('checklist')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium ${
                  activeTab === 'checklist'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                }`}
              >
                <ClipboardCheck className="h-3.5 w-3.5" /> {t.app.tabs.checklist}
              </button>
              <button
                type="button"
                data-testid="compile-report-btn"
                disabled={isLocked}
                onClick={handleCompileReport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-emerald-600"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> {t.app.compileReport}
              </button>
              <button
                type="button"
                data-testid="tab-report"
                disabled={!isLocked}
                onClick={() => {
                  if (isLocked) setActiveTab('report');
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
                  activeTab === 'report'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                }`}
              >
                <FileBarChart2 className="h-3.5 w-3.5" /> {t.app.tabs.report}
              </button>
            </nav>

            {isLocked && (activeTab === 'detect' || activeTab === 'checklist') && (
              <div
                data-testid="locked-readonly-banner"
                className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
              >
                <div className="flex items-center gap-2 font-medium">
                  <Lock className="h-4 w-4 shrink-0 text-amber-300" />
                  <span>{t.app.lockedBanner}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('report')}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 font-medium text-sky-200 hover:bg-sky-500/25"
                  >
                    {t.app.lockedSwitchToReport}
                  </button>
                  <button
                    type="button"
                    onClick={handleRecheck}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/20 px-3 py-1.5 font-medium text-amber-200 hover:bg-amber-500/30"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    {t.app.recheck}
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'detect' && (
              <DeepImportPanel
                deviceCategory={session.deviceCategory}
                osPlatform={session.osPlatform}
                passive={passive}
                payload={session.deepPayload}
                findings={findings}
                locked={isLocked}
                onImport={handleImportPayload}
                onClearPayload={handleClearPayload}
              />
            )}

            {activeTab === 'checklist' && (
              <ChecklistWorkspace
                deviceCategory={session.deviceCategory}
                osPlatform={session.osPlatform}
                checklist={activeChecklist}
                steps={session.steps}
                findings={findings}
                payload={session.deepPayload}
                toolMetrics={session.toolMetrics}
                desktopOptionalEnabled={session.desktopOptionalEnabled ?? {}}
                locked={isLocked}
                onUpdateStep={handleUpdateStep}
                onToolMetric={handleToolMetric}
                onToggleDesktopOptional={handleToggleDesktopOptional}
                onGoToDetect={() => setActiveTab('detect')}
              />
            )}

            {activeTab === 'report' && (
              <LiveReport
                deviceCategory={reportCategory}
                osPlatform={reportPlatform}
                passive={reportPassive}
                payload={reportPayload}
                findings={reportFindings}
                checklist={reportChecklist}
                steps={reportSteps}
                toolMetrics={reportToolMetrics}
                disabledStepIds={reportDisabledStepIds}
                verdict={reportVerdict}
                generatedAt={snapshot?.generatedAt}
                onRecheck={snapshot ? handleRecheck : undefined}
              />
            )}
          </main>
        )}
      </div>
    </I18nContext.Provider>
  );
}
