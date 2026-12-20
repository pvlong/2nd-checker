import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  MinusCircle,
  ChevronDown,
  ChevronUp,
  Lock,
  Sparkles,
} from 'lucide-react';
import { formatText, useI18n } from '../i18n';
import {
  deriveAutoStepVerdicts,
  getDisabledChecklistStepIds,
  resolveHostsSubcheck,
  resolveStepVerdict,
} from '../data/macChecklist';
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
import { HelperDownloadCard } from './HelperDownloadCard';
import { ScreenTest } from '../tools/ScreenTest';
import { KeyboardTest } from '../tools/KeyboardTest';
import { TrackpadTest } from '../tools/TrackpadTest';
import { AudioTest } from '../tools/AudioTest';
import { MicTest } from '../tools/MicTest';
import { CameraTest } from '../tools/CameraTest';
import { StressTest } from '../tools/StressTest';

interface ChecklistWorkspaceProps {
  deviceCategory?: DeviceCategory;
  osPlatform: OsPlatform;
  checklist: ChecklistStepDef[];
  steps: Record<string, StepState>;
  findings: AutoFinding[];
  payload?: InspectionPayload | null;
  toolMetrics: Partial<Record<ToolId, string>>;
  desktopOptionalEnabled?: Partial<Record<'camera' | 'trackpad', boolean>>;
  locked?: boolean;
  onUpdateStep: (stepId: string, patch: Partial<StepState>) => void;
  onToolMetric: (toolId: ToolId, summary: string) => void;
  onToggleDesktopOptional?: (stepId: 'camera' | 'trackpad') => void;
  onGoToDetect: () => void;
}

function getVerdictBadgeStyle(tag: VerdictTag): string {
  if (tag === 'pass') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  if (tag === 'fail') return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

export function ChecklistWorkspace({
  deviceCategory = 'laptop',
  osPlatform,
  checklist,
  steps,
  findings,
  payload = null,
  toolMetrics,
  desktopOptionalEnabled = {},
  locked = false,
  onUpdateStep,
  onToolMetric,
  onToggleDesktopOptional,
  onGoToDetect,
}: ChecklistWorkspaceProps) {
  const { t } = useI18n();
  const rawWebSteps = checklist.filter((s) => s.webRunnable);
  const webSteps =
    deviceCategory === 'desktop'
      ? [
          ...rawWebSteps.filter((s) => s.id !== 'camera' && s.id !== 'trackpad'),
          ...rawWebSteps.filter((s) => s.id === 'camera' || s.id === 'trackpad'),
        ]
      : rawWebSteps;
  const unavailableSteps = checklist.filter((s) => !s.webRunnable);
  const autoVerdicts = deriveAutoStepVerdicts(findings);
  const disabledStepIds = getDisabledChecklistStepIds(deviceCategory, desktopOptionalEnabled);
  const showHostsSubcheck = osPlatform === 'mac' || osPlatform === 'win' || osPlatform === 'unix';
  const hostsSubcheck = showHostsSubcheck
    ? resolveHostsSubcheck(payload, findings, osPlatform, t)
    : null;

  const [openStepId, setOpenStepId] = useState<string>(
    webSteps.find((s) => !disabledStepIds.has(s.id))?.id ?? ''
  );

  useEffect(() => {
    const isCurrentValid =
      Boolean(openStepId) &&
      webSteps.some((s) => s.id === openStepId) &&
      !disabledStepIds.has(openStepId as ChecklistStepId);
    if (!isCurrentValid) {
      const nextOpen = webSteps.find((s) => !disabledStepIds.has(s.id))?.id ?? '';
      if (nextOpen !== openStepId) {
        setOpenStepId(nextOpen);
      }
    }
  }, [openStepId, webSteps, disabledStepIds]);

  const renderTool = (toolId: ToolId) => {
    const cb = (summary: string) => onToolMetric(toolId, summary);
    switch (toolId) {
      case 'screen':
        return <ScreenTest onMetric={cb} />;
      case 'keyboard':
        return <KeyboardTest onMetric={cb} />;
      case 'trackpad':
        return <TrackpadTest onMetric={cb} />;
      case 'audio':
        return <AudioTest onMetric={cb} />;
      case 'mic':
        return <MicTest onMetric={cb} />;
      case 'camera':
        return <CameraTest onMetric={cb} />;
      case 'stress':
        return <StressTest onMetric={cb} />;
    }
  };

  return (
    <div className="space-y-8">
      {/* Group 1: Web-runnable tools & checks */}
      <section data-testid="web-runnable-group" className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-white">
            {formatText(t.checklist.webToolsHeading, { count: webSteps.length })}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">{t.checklist.webToolsSubtitle}</p>
        </div>

        <div className="space-y-3">
          {webSteps.map((step, idx) => {
            const state: StepState = steps[step.id] ?? { status: 'untested', note: '' };
            const resolved = resolveStepVerdict(step, state, autoVerdicts[step.id], t);
            const isDesktopOptional =
              deviceCategory === 'desktop' && (step.id === 'camera' || step.id === 'trackpad');
            const isOptionalEnabled = isDesktopOptional
              ? Boolean(desktopOptionalEnabled?.[step.id as 'camera' | 'trackpad'])
              : true;
            const isDisabledOptional = isDesktopOptional && !isOptionalEnabled;
            const isOpen = !isDisabledOptional && openStepId === step.id;

            return (
              <div
                key={step.id}
                data-testid={`step-card-${step.id}`}
                className={`overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 transition ${
                  isDisabledOptional ? 'opacity-60' : 'opacity-100'
                }`}
              >
                <button
                  type="button"
                  disabled={isDisabledOptional}
                  aria-disabled={isDisabledOptional || undefined}
                  onClick={() => {
                    if (!isDisabledOptional) {
                      setOpenStepId(isOpen ? '' : step.id);
                    }
                  }}
                  className={`flex w-full items-center justify-between gap-3 px-5 py-4 text-left ${
                    isDisabledOptional ? 'cursor-not-allowed' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono text-slate-500">#{idx + 1}</span>
                      <span className="font-semibold text-slate-100">{step.title}</span>
                      {step.critical && (
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                          {t.checklist.importantBadge}
                        </span>
                      )}
                      {step.toolId && (
                        <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                          {t.checklist.webToolBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">{step.summary}</p>
                    <p
                      data-testid={`step-verdict-${step.id}`}
                      className={`text-xs font-medium ${
                        isDisabledOptional
                          ? 'text-slate-400'
                          : resolved.tag === 'pass'
                            ? 'text-emerald-300'
                            : resolved.tag === 'fail'
                              ? 'text-rose-300'
                              : 'text-slate-300'
                      }`}
                    >
                      {isDisabledOptional ? t.checklist.desktopOptional.excludedSentence : resolved.sentence}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        isDisabledOptional
                          ? 'border-slate-700 bg-slate-800 text-slate-400'
                          : getVerdictBadgeStyle(resolved.tag)
                      }`}
                    >
                      {isDisabledOptional ? t.checklist.desktopOptional.excludedBadge : resolved.label}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isDesktopOptional && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 bg-slate-950/50 px-5 py-2.5 text-xs">
                    <span
                      data-testid={`desktop-optional-note-${step.id}`}
                      className="text-slate-400"
                    >
                      {t.checklist.desktopOptional.note}
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-slate-200">
                      <input
                        type="checkbox"
                        data-testid={`enable-optional-${step.id}`}
                        checked={isOptionalEnabled}
                        disabled={locked}
                        onChange={() => {
                          if (!locked) {
                            onToggleDesktopOptional?.(step.id as 'camera' | 'trackpad');
                          }
                        }}
                        className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 accent-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
                      />
                      <span>{t.checklist.desktopOptional.enableLabel}</span>
                    </label>
                  </div>
                )}

                {isOpen && (
                  <div className="space-y-4 border-t border-slate-800 px-5 py-4">
                    <ul className="list-disc space-y-1 pl-5 text-xs text-slate-300">
                      {step.instructions.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>

                    {step.toolId && (
                      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                        {locked ? (
                          <div
                            data-testid={`readonly-tool-notice-${step.id}`}
                            className="flex items-center gap-2 text-xs text-amber-200/90"
                          >
                            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                            <span>{t.checklist.readOnlyToolNotice}</span>
                          </div>
                        ) : (
                          renderTool(step.toolId)
                        )}
                        {toolMetrics[step.toolId] && (
                          <div className="mt-3 border-t border-slate-800 pt-2 text-xs text-sky-300">
                            {t.checklist.toolRecordedLabel}: {toolMetrics[step.toolId]}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-400">
                        {t.checklist.resultLabel}:
                      </span>
                      <button
                        type="button"
                        data-testid={`mark-pass-${step.id}`}
                        disabled={locked || isDisabledOptional}
                        onClick={() => {
                          if (!locked && !isDisabledOptional) {
                            onUpdateStep(step.id, { status: 'pass' });
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                          resolved.tag === 'pass'
                            ? 'border-emerald-500 bg-emerald-600 text-white'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> {t.checklist.markPass}
                      </button>
                      <button
                        type="button"
                        data-testid={`mark-fail-${step.id}`}
                        disabled={locked || isDisabledOptional}
                        onClick={() => {
                          if (!locked && !isDisabledOptional) {
                            onUpdateStep(step.id, { status: 'fail' });
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                          resolved.tag === 'fail'
                            ? 'border-rose-500 bg-rose-600 text-white'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        <XCircle className="h-3.5 w-3.5" /> {t.checklist.markFail}
                      </button>
                      <button
                        type="button"
                        data-testid={`mark-na-${step.id}`}
                        disabled={locked || isDisabledOptional}
                        onClick={() => {
                          if (!locked && !isDisabledOptional) {
                            onUpdateStep(step.id, { status: 'untested' });
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                          resolved.tag === 'na'
                            ? 'border-slate-500 bg-slate-600 text-white'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        <MinusCircle className="h-3.5 w-3.5" /> {t.checklist.markNa}
                      </button>
                    </div>

                    <input
                      type="text"
                      value={state.note}
                      disabled={locked || isDisabledOptional}
                      onChange={(e) => {
                        if (!locked && !isDisabledOptional) {
                          onUpdateStep(step.id, { note: e.target.value });
                        }
                      }}
                      placeholder={t.checklist.notePlaceholder}
                      className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Horizontal divider between web-runnable and script-required groups */}
      <div
        data-testid="checklist-group-divider"
        role="separator"
        className="relative flex items-center py-1"
      >
        <hr className="flex-1 border-slate-800" />
        <span className="mx-3 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-[11px] font-medium text-slate-400">
          {t.checklist.groupDividerLabel}
        </span>
        <hr className="flex-1 border-slate-800" />
      </div>

      {/* Group 2: Unavailable in Web Browser — Dimmed & Disabled + Ready Download Link & Install Steps */}
      <section
        data-testid="web-unavailable-group"
        className="space-y-4 rounded-2xl border border-slate-800/90 bg-slate-900/40 p-5"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Lock className="h-4 w-4 text-amber-400" />
            <h2 className="text-base font-semibold text-slate-200">
              {formatText(t.checklist.unavailableHeading, { count: unavailableSteps.length })}
            </h2>
            <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-400">
              {t.checklist.unavailableBadge}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">{t.checklist.unavailableSubtitle}</p>
        </div>

        {/* Ready download link + simple 3-step install instructions directly at this location */}
        <HelperDownloadCard osPlatform={osPlatform} onGoToImport={onGoToDetect} />

        {/* Visibly dimmed & disabled unavailable tool cards */}
        <div className="space-y-2.5">
          {unavailableSteps.map((step) => {
            const state = steps[step.id];
            const resolved = resolveStepVerdict(step, state, autoVerdicts[step.id], t);
            return (
              <div
                key={step.id}
                data-testid={`dimmed-step-${step.id}`}
                aria-disabled="true"
                className={`flex flex-col gap-3 rounded-xl border px-4 py-3.5 transition ${
                  resolved.isAuto
                    ? resolved.tag === 'fail'
                      ? 'border-rose-500/40 bg-rose-950/20 opacity-100'
                      : 'border-emerald-500/40 bg-emerald-950/20 opacity-100'
                    : 'border-slate-800/70 bg-slate-950/60 opacity-65'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      <span className="text-sm font-medium text-slate-300">{step.title}</span>
                      {resolved.isAuto && (
                        <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                          <Sparkles className="h-2.5 w-2.5" />
                          {t.checklist.autoFilledFromHelper}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">{step.summary}</p>
                    <p
                      data-testid={`step-verdict-${step.id}`}
                      className={`text-xs font-medium ${
                        resolved.tag === 'pass'
                          ? 'text-emerald-300'
                          : resolved.tag === 'fail'
                            ? 'text-rose-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {resolved.sentence}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${getVerdictBadgeStyle(resolved.tag)}`}
                    >
                      {resolved.label}
                    </span>
                    <button
                      type="button"
                      disabled
                      className="cursor-not-allowed rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-slate-500"
                    >
                      {t.checklist.unavailableButtonLabel}
                    </button>
                  </div>
                </div>

                {step.id === 'mdm-security' && hostsSubcheck && (
                  <div
                    data-testid="subcheck-mdm-hosts"
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-800/80 bg-slate-900/70 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-medium text-slate-200">
                        {formatText(t.checklist.hostsSubcheck.title, {
                          path: hostsSubcheck.pathLabel,
                        })}
                      </div>
                      <div
                        className={`font-medium ${
                          hostsSubcheck.tag === 'pass'
                            ? 'text-emerald-300'
                            : hostsSubcheck.tag === 'fail'
                              ? 'text-rose-300'
                              : 'text-slate-400'
                        }`}
                      >
                        {hostsSubcheck.sentence}
                      </div>
                      {hostsSubcheck.domains.length > 0 && (
                        <div className="text-[11px] text-rose-200/90">
                          {t.checklist.hostsSubcheck.domainsLabel}: {hostsSubcheck.domains.join(', ')}
                        </div>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${getVerdictBadgeStyle(hostsSubcheck.tag)}`}
                    >
                      {t.verdictTags[hostsSubcheck.tag]}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
