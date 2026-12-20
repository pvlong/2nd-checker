import { ChevronRight, Laptop, Monitor, Smartphone } from 'lucide-react';
import { formatText, useI18n } from '../i18n';
import type { DeviceCategory, OsPlatform } from '../types/inspection';
import { getLevel1, LEVEL1_OPTIONS, LEVEL2_OPTIONS } from '../data/deviceCatalog';

interface TopLayerMenuProps {
  deviceSelected?: boolean;
  deviceCategory: DeviceCategory;
  osPlatform: OsPlatform;
  locked?: boolean;
  onSelectCategory: (category: DeviceCategory) => void;
  onSelectPlatform: (platform: OsPlatform) => void;
}

const CATEGORY_ICON: Record<DeviceCategory, typeof Laptop> = {
  desktop: Monitor,
  laptop: Laptop,
  phone: Smartphone,
};

export function TopLayerMenu({
  deviceSelected = true,
  deviceCategory,
  osPlatform,
  locked = false,
  onSelectCategory,
  onSelectPlatform,
}: TopLayerMenuProps) {
  const { t } = useI18n();
  const currentL1 = getLevel1(deviceCategory);
  const currentL1Label = t.menu.categories[deviceCategory].label;

  return (
    <div className="border-t border-slate-800/80 bg-slate-900/50">
      <div className="mx-auto flex max-w-5xl flex-col gap-2.5 px-4 py-3">
        {/* Level 1: Desktop | Laptop | Phone */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t.menu.level1Label}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {LEVEL1_OPTIONS.map((opt) => {
              const Icon = CATEGORY_ICON[opt.id];
              const active = deviceSelected && opt.id === deviceCategory;
              const catText = t.menu.categories[opt.id];
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`l1-${opt.id}`}
                  disabled={locked}
                  onClick={() => {
                    if (!locked) onSelectCategory(opt.id);
                  }}
                  title={catText.subtitle}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    active
                      ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {catText.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Level 2: Mac | Win | Unix | iOS | Android */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex w-24 shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <ChevronRight className="h-3 w-3 text-sky-400" />
            {t.menu.level2Label}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {LEVEL2_OPTIONS.map((opt) => {
              const allowed = deviceSelected && currentL1.allowedOs.includes(opt.id);
              const active = deviceSelected && opt.id === osPlatform;
              const platText = t.menu.platforms[opt.id];
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`l2-${opt.id}`}
                  disabled={!allowed || locked}
                  onClick={() => {
                    if (!locked && allowed) onSelectPlatform(opt.id);
                  }}
                  title={
                    allowed
                      ? platText.fullLabel
                      : formatText(t.menu.notApplicableTooltip, { category: currentL1Label })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    active
                      ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                      : allowed
                        ? 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:text-white'
                        : 'cursor-not-allowed border-slate-900 bg-slate-950/30 text-slate-600 opacity-50'
                  }`}
                >
                  <span>{platText.label}</span>
                  {allowed && (
                    <span
                      className={`rounded px-1 py-0.2 text-[9px] ${
                        opt.mvpReady
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {opt.mvpReady ? t.menu.readyBadge : t.menu.helperBadge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
