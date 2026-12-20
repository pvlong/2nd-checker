import { ShieldCheck, AlertTriangle, Ban, Lock, Info, RotateCcw } from 'lucide-react';
import { formatText, useI18n } from '../i18n';
import {
  deriveAutoStepVerdicts,
  resolveHostsSubcheck,
  resolveStepVerdict,
} from '../data/macChecklist';
import type {
  AutoFinding,
  ChecklistStepDef,
  ChecklistStepId,
  DeviceCategory,
  InspectionPayload,
  LanguageCode,
  OsPlatform,
  PassiveSignals,
  StepState,
  ToolId,
  VerdictResult,
} from '../types/inspection';

interface LiveReportProps {
  deviceCategory: DeviceCategory;
  osPlatform: OsPlatform;
  passive: PassiveSignals;
  payload: InspectionPayload | null;
  findings: AutoFinding[];
  checklist: ChecklistStepDef[];
  steps: Record<string, StepState>;
  toolMetrics: Partial<Record<ToolId, string>>;
  disabledStepIds?: ReadonlySet<ChecklistStepId>;
  verdict: VerdictResult;
  generatedAt?: string;
  onRecheck?: () => void;
}

function formatSnapshotTime(iso: string, lang: LanguageCode): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(lang, {
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(date);
  } catch {
    return iso;
  }
}

export function LiveReport({
  deviceCategory,
  osPlatform,
  passive,
  payload,
  findings,
  checklist,
  steps,
  toolMetrics,
  disabledStepIds,
  verdict,
  generatedAt,
  onRecheck,
}: LiveReportProps) {
  const { lang, t } = useI18n();
  const level1Label = t.menu.categories[deviceCategory].label;
  const level2Label = t.menu.platforms[osPlatform].label;
  const autoVerdicts = deriveAutoStepVerdicts(findings);
  const showHostsSubcheck = osPlatform === 'mac' || osPlatform === 'win' || osPlatform === 'unix';
  const hostsSubcheck = showHostsSubcheck
    ? resolveHostsSubcheck(payload, findings, osPlatform, t)
    : null;

  const verdictStyle =
    verdict.level === 'pass'
      ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
      : verdict.level === 'insufficient'
        ? 'border-amber-500/50 bg-amber-500/10 text-amber-200'
        : 'border-rose-500/60 bg-rose-500/15 text-rose-200';

  const VerdictIcon =
    verdict.level === 'pass'
      ? ShieldCheck
      : verdict.level === 'insufficient'
        ? AlertTriangle
        : Ban;

  return (
    <div className="space-y-6">
      {/* Results Disclaimer */}
      <section
        data-testid="report-disclaimer"
        className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100"
      >
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div className="min-w-0 space-y-1">
            <h2 className="font-semibold text-amber-200">{t.report.disclaimerTitle}</h2>
            <p className="leading-relaxed text-amber-100/90">{t.report.disclaimerBody}</p>
          </div>
        </div>
      </section>

      {/* Verdict Banner */}
      <section className={`rounded-2xl border p-6 ${verdictStyle}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <VerdictIcon className="mt-0.5 h-7 w-7 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wider opacity-80">
                {formatText(t.report.bannerSubtitle, {
                  category: level1Label,
                  platform: level2Label,
                })}
              </div>
              <h2 className="mt-1 text-xl font-bold">{verdict.label}</h2>
              <p className="mt-1 text-sm opacity-90">{verdict.reason}</p>
              {generatedAt && (
                <div
                  data-testid="report-snapshot-timestamp"
                  className="mt-2 text-xs font-medium opacity-80"
                >
                  {formatText(t.app.snapshotGeneratedAt, {
                    time: formatSnapshotTime(generatedAt, lang),
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-2.5">
            <div className="grid w-full grid-cols-1 gap-2 text-center text-xs sm:w-auto sm:grid-cols-3">
              <div className="min-w-0 rounded-xl bg-black/25 px-3 py-2">
                <div className="text-base font-bold text-emerald-300">{verdict.counts.pass}</div>
                <div className="break-words opacity-75">{t.report.countPass}</div>
              </div>
              <div className="min-w-0 rounded-xl bg-black/25 px-3 py-2">
                <div className="text-base font-bold text-rose-300">{verdict.counts.fail}</div>
                <div className="break-words opacity-75">{t.report.countFail}</div>
              </div>
              <div className="min-w-0 rounded-xl bg-black/25 px-3 py-2">
                <div className="text-base font-bold text-slate-300">{verdict.counts.untested}</div>
                <div className="break-words opacity-75">{t.report.countNa}</div>
              </div>
            </div>
            {onRecheck && (
              <button
                type="button"
                data-testid="report-recheck-btn"
                onClick={onRecheck}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/25 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-black/40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.app.recheck}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Device Summary */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">{t.report.sectionHardware}</h3>
        <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.report.modelLabel}</div>
            <div className="mt-1 font-medium text-slate-100">
              {payload?.device.modelName || t.report.notImportedYet}{' '}
              {payload?.device.modelIdentifier ? `(${payload.device.modelIdentifier})` : ''}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.report.serialLabel}</div>
            <div className="mt-1 font-mono font-medium text-slate-100">
              {payload?.device.serialNumber || t.report.notAvailable}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.report.chipRamOsLabel}</div>
            <div className="mt-1 font-medium text-slate-100">
              {[payload?.device.chipOrCpu, payload?.device.ramRaw, payload?.device.osVersion]
                .filter(Boolean)
                .join(' · ') || passive.gpuRenderer}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.report.batteryLabel}</div>
            <div className="mt-1 font-medium text-slate-100">
              {payload?.battery
                ? `${payload.battery.cycleCount ?? '?'} ${t.report.cyclesUnit} · ${payload.battery.maxCapacityPct ?? '?'}% · ${payload.battery.condition || t.report.notAvailable}${payload.battery.chargerWatts ? ` · ${t.report.chargerPrefix} ${payload.battery.chargerWatts}W` : ''}`
                : t.report.notImportedYet}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.report.storageLabel}</div>
            <div className="mt-1 font-medium text-slate-100">
              {payload?.storage
                ? `${payload.storage.capacityRaw || t.report.notAvailable} · ${payload.storage.smartStatus || t.report.notAvailable}`
                : t.report.notImportedYet}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.report.screenLabel}</div>
            <div className="mt-1 font-medium text-slate-100">{passive.screenPhysical}</div>
          </div>
        </div>
      </section>

      {/* Auto Security & Hardware Findings */}
      {findings.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">{t.report.sectionAutoFindings}</h3>
          <div className="space-y-2">
            {findings.map((f) => (
              <div
                key={f.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-100">{f.shortVerdict}</div>
                  <div className="mt-0.5 text-slate-400">{f.detail}</div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 font-medium ${
                    f.verdictTag === 'fail'
                      ? 'bg-rose-500/20 text-rose-300'
                      : f.verdictTag === 'pass'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {t.verdictTags[f.verdictTag]}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Checklist Breakdown — 1-sentence verdict for every single check */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">{t.report.sectionChecklist}</h3>
        <div className="divide-y divide-slate-800/80 text-xs">
          {checklist.map((step, idx) => {
            const st = steps[step.id];
            const isExcluded = Boolean(disabledStepIds?.has(step.id));
            const resolved = resolveStepVerdict(step, st, autoVerdicts[step.id], t);
            const metric = step.toolId ? toolMetrics[step.toolId] : undefined;
            return (
              <div
                key={step.id}
                data-testid={`report-row-${step.id}`}
                className={`flex flex-col gap-2 py-3 ${isExcluded ? 'opacity-60' : ''}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-medium text-slate-200">
                      {idx + 1}. {step.title}
                    </div>
                    <div
                      className={`font-medium ${
                        isExcluded
                          ? 'text-slate-400'
                          : resolved.tag === 'pass'
                            ? 'text-emerald-300'
                            : resolved.tag === 'fail'
                              ? 'text-rose-300'
                              : 'text-slate-400'
                      }`}
                    >
                      {isExcluded ? t.checklist.desktopOptional.excludedReportNote : resolved.sentence}
                    </div>
                    {!isExcluded && metric && <div className="text-sky-400">{metric}</div>}
                    {!isExcluded && st?.note && (
                      <div className="text-slate-400">
                        {t.report.notePrefix}: {st.note}
                      </div>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 font-medium ${
                      isExcluded
                        ? 'bg-slate-800 text-slate-400'
                        : resolved.tag === 'pass'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : resolved.tag === 'fail'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {isExcluded ? t.checklist.desktopOptional.excludedBadge : resolved.label}
                  </span>
                </div>

                {step.id === 'mdm-security' && hostsSubcheck && (
                  <div
                    data-testid="report-subcheck-mdm-hosts"
                    className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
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
                      className={`shrink-0 rounded-full px-2.5 py-0.5 font-medium ${
                        hostsSubcheck.tag === 'pass'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : hostsSubcheck.tag === 'fail'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-slate-800 text-slate-300'
                      }`}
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

      {/* Roadmap Note */}
      <div className="flex items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-900/40 px-4 py-3 text-xs text-slate-400">
        <Lock className="h-4 w-4 shrink-0 text-slate-500" />
        <span>
          <strong>{t.report.roadmapTitle}</strong> {t.report.roadmapBody}
        </span>
      </div>
    </div>
  );
}
