/// <reference types="vite/client" />
import { Download, ArrowRight, ShieldAlert } from 'lucide-react';
import { useI18n } from '../i18n';
import type { OsPlatform } from '../types/inspection';

interface HelperDownloadCardProps {
  osPlatform: OsPlatform;
  onGoToImport?: () => void;
  compact?: boolean;
}

export function HelperDownloadCard({
  osPlatform,
  onGoToImport,
  compact = false,
}: HelperDownloadCardProps) {
  const { t } = useI18n();
  const helper = t.checklist.downloadHelpers[osPlatform];
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const resolvedUrl = `${base}${helper.downloadUrl.replace(/^\/+/, '')}`;

  return (
    <div
      data-testid="helper-download-card"
      className={`rounded-xl border border-amber-500/30 bg-amber-500/5 ${compact ? 'p-3.5' : 'p-4'} space-y-3`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-xs leading-relaxed text-amber-100/90">
          {helper.plainReason}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={resolvedUrl}
            download={helper.fileName}
            data-testid="helper-download-link"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            <Download className="h-3.5 w-3.5" />
            {helper.buttonLabel}
          </a>
          {onGoToImport && (
            <button
              type="button"
              onClick={onGoToImport}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-slate-900/80 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-slate-800"
            >
              {t.checklist.goToDeepCheckButton}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {helper.privilegeNote && (
        <div
          data-testid="helper-privilege-note"
          className="flex items-start gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200"
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
          <span>{helper.privilegeNote}</span>
        </div>
      )}

      <div className="rounded-lg border border-slate-800/80 bg-slate-950/70 p-3 text-xs text-slate-300">
        <div className="mb-1.5 font-semibold text-slate-100">{helper.installTitle}</div>
        <ol className="list-decimal space-y-1 pl-4 text-slate-300">
          {helper.installSteps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
