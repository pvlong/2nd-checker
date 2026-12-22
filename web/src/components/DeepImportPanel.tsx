import { useState } from 'react';
import { Check, Copy, Cpu, ShieldAlert, Terminal, Sparkles, Usb, RefreshCw } from 'lucide-react';
import { formatText, useI18n } from '../i18n';
import type {
  AutoFinding,
  DeviceCategory,
  InspectionPayload,
  OsPlatform,
} from '../types/inspection';
import type { PassiveSignals } from '../lib/passiveDetect';
import { getLevel2, getQuickCommand } from '../data/deviceCatalog';
import { DEMO_MACOS_PAYLOAD, parseInspectionJson } from '../lib/payloadAnalyzer';
import {
  isDesktopTauri,
  listUsbDevicesNative,
  scanLocalMachineNative,
  scanUsbDeviceNative,
  type UsbDeviceSummary,
} from '../lib/desktopBridge';
import { HelperDownloadCard } from './HelperDownloadCard';

interface DeepImportPanelProps {
  deviceCategory: DeviceCategory;
  osPlatform: OsPlatform;
  passive: PassiveSignals;
  payload: InspectionPayload | null;
  findings: AutoFinding[];
  locked?: boolean;
  onImport: (payload: InspectionPayload) => void;
  onClearPayload: () => void;
}

export function DeepImportPanel({
  deviceCategory,
  osPlatform,
  passive,
  payload,
  findings,
  locked = false,
  onImport,
  onClearPayload,
}: DeepImportPanelProps) {
  const { t } = useI18n();
  const level1Label = t.menu.categories[deviceCategory].label;
  const level2Meta = getLevel2(osPlatform);
  const level2Text = t.menu.platforms[osPlatform];
  const quickCommand = getQuickCommand(deviceCategory, osPlatform);

  const [rawJson, setRawJson] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const desktopMode = isDesktopTauri();
  const [desktopBusy, setDesktopBusy] = useState(false);
  const [desktopError, setDesktopError] = useState<string | null>(null);
  const [usbDevices, setUsbDevices] = useState<UsbDeviceSummary[]>([]);
  const [usbChecked, setUsbChecked] = useState(false);

  const extractDesktopError = (err: unknown): string => {
    if (err instanceof Error) {
      return err.message.trim();
    }
    if (typeof err === 'string') {
      return err.trim();
    }
    return '';
  };

  const handleDesktopLocalScan = async () => {
    if (locked || desktopBusy) return;
    setDesktopBusy(true);
    setDesktopError(null);
    try {
      const nativePayload = await scanLocalMachineNative();
      setRawJson(JSON.stringify(nativePayload, null, 2));
      onImport(nativePayload);
    } catch (err) {
      setDesktopError(extractDesktopError(err));
    } finally {
      setDesktopBusy(false);
    }
  };

  const handleRefreshUsb = async () => {
    if (locked || desktopBusy) return;
    setDesktopBusy(true);
    setDesktopError(null);
    try {
      const list = await listUsbDevicesNative();
      setUsbDevices(list);
      setUsbChecked(true);
    } catch (err) {
      setDesktopError(extractDesktopError(err));
    } finally {
      setDesktopBusy(false);
    }
  };

  const handleScanUsbDevice = async (dev: UsbDeviceSummary) => {
    if (locked || desktopBusy) return;
    setDesktopBusy(true);
    setDesktopError(null);
    try {
      const nativePayload = await scanUsbDeviceNative(dev.platform, dev.id);
      setRawJson(JSON.stringify(nativePayload, null, 2));
      onImport(nativePayload);
    } catch (err) {
      setDesktopError(extractDesktopError(err));
    } finally {
      setDesktopBusy(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(quickCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleParse = () => {
    if (locked) return;
    const res = parseInspectionJson(rawJson, osPlatform, t);
    if (res.error || !res.payload) {
      setError(res.error ?? t.detect.unknownError);
      return;
    }
    setError(null);
    onImport(res.payload);
  };

  const handleLoadDemo = () => {
    if (locked) return;
    const demoStr = JSON.stringify(DEMO_MACOS_PAYLOAD, null, 2);
    setRawJson(demoStr);
    setError(null);
    onImport(DEMO_MACOS_PAYLOAD);
  };

  return (
    <div className="space-y-6">
      {/* Automatic Browser Detection */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Cpu className="h-4 w-4 text-sky-400" />
            {t.detect.browserCardTitle}
          </h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              passive.isMac
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {passive.isMac
              ? t.detect.detectedMac
              : formatText(t.detect.detectedOther, { platform: passive.platform })}
          </span>
        </div>

        <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.detect.gpuLabel}</div>
            <div className="mt-1 break-words font-medium text-slate-100">{passive.gpuRenderer}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.detect.screenLabel}</div>
            <div className="mt-1 font-medium text-slate-100">{passive.screenPhysical}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.detect.cpuLabel}</div>
            <div className="mt-1 font-medium text-slate-100">
              {passive.cores || 'N/A'} {passive.coresCapped ? t.detect.safariCapNote : ''}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-slate-400">{t.detect.browserLabel}</div>
            <div className="mt-1 font-medium text-slate-100">
              {passive.isSafari ? t.detect.browserSafari : t.detect.browserOther}
            </div>
          </div>
        </div>
      </section>

      {/* Native Tauri v2 Desktop & USB-C / Lightning Scanner (Desktop App Only) */}
      {desktopMode && (
        <section
          data-testid="desktop-native-scanner"
          className="space-y-3 rounded-2xl border border-emerald-500/35 bg-emerald-500/5 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-emerald-200">
                <Usb className="h-4 w-4 text-emerald-400" />
                {t.detect.desktopScanner.title}
              </h2>
              <p className="mt-1 text-xs text-slate-300">
                {t.detect.desktopScanner.description}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="desktop-scan-local-btn"
                disabled={locked || desktopBusy}
                onClick={() => void handleDesktopLocalScan()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Cpu className="h-3.5 w-3.5" />
                {desktopBusy ? t.detect.desktopScanner.scanningBtn : t.detect.desktopScanner.scanDeviceBtn}
              </button>
              <button
                type="button"
                data-testid="desktop-list-usb-btn"
                disabled={locked || desktopBusy}
                onClick={() => void handleRefreshUsb()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t.detect.desktopScanner.detectUsbBtn}
              </button>
            </div>
          </div>

          {desktopError !== null && (
            <p data-testid="desktop-scanner-error" className="text-xs text-rose-400">
              {t.detect.desktopScanner.errorPrefix}:{' '}
              {desktopError || t.detect.desktopScanner.unknownError}
            </p>
          )}

          {usbChecked && !desktopBusy && desktopError === null && usbDevices.length === 0 && (
            <p data-testid="desktop-usb-empty" className="text-xs text-slate-400">
              {t.detect.desktopScanner.noUsbDetected}
            </p>
          )}

          {usbDevices.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {usbDevices.map((dev) => (
                <div
                  key={`${dev.platform}-${dev.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-white">{dev.name}</div>
                    <div className="text-slate-400">
                      {dev.platform.toUpperCase()} · {dev.transport}
                      {dev.detail ? ` · ${dev.detail}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={locked || desktopBusy || dev.state !== 'ready'}
                    onClick={() => void handleScanUsbDevice(dev)}
                    className="shrink-0 rounded-lg bg-sky-600 px-2.5 py-1.5 font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {dev.state === 'ready'
                      ? t.detect.desktopScanner.scanUsbBtn
                      : dev.state === 'unauthorized'
                        ? t.detect.desktopScanner.usbStateUnauthorized
                        : t.detect.desktopScanner.usbStateLocked}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Helper Tool Download & Result Import */}
      <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-white">
              <Terminal className="h-4 w-4 text-emerald-400" />
              {formatText(t.detect.deepTitle, {
                category: level1Label,
                platform: level2Text.label,
              })}
              {!level2Meta.mvpReady && (
                <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  {t.detect.helperToolBadge}
                </span>
              )}
            </h2>
            <p className="mt-1 text-xs text-slate-400">{level2Text.commandHint}</p>
          </div>
          <button
            type="button"
            data-testid="load-demo-btn"
            disabled={locked}
            onClick={handleLoadDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" /> {t.detect.loadDemoButton}
          </button>
        </div>

        <HelperDownloadCard osPlatform={osPlatform} compact />

        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-emerald-300">
          <code className="overflow-x-auto">{quickCommand}</code>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? t.detect.copied : t.detect.copyCommand}
          </button>
        </div>

        <div className="space-y-2">
          <textarea
            rows={5}
            value={rawJson}
            disabled={locked}
            onChange={(e) => {
              if (!locked) setRawJson(e.target.value);
            }}
            placeholder={t.detect.pastePlaceholder}
            className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={locked}
              onClick={handleParse}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t.detect.analyzeButton}
            </button>
            {payload && (
              <button
                type="button"
                disabled={locked}
                onClick={() => {
                  if (locked) return;
                  setRawJson('');
                  onClearPayload();
                }}
                className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t.detect.clearButton}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Automated Findings Preview with 1-sentence verdicts */}
      {payload && (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            {formatText(t.detect.autoResultsTitle, {
              device: `${payload.device.modelName || t.detect.defaultDeviceName}${
                payload.device.modelIdentifier ? ` · ${payload.device.modelIdentifier}` : ''
              }`,
            })}
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {findings.map((f) => {
              const style =
                f.verdictTag === 'fail'
                  ? 'border-rose-500/50 bg-rose-500/10 text-rose-200'
                  : f.verdictTag === 'pass'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-slate-700 bg-slate-800/60 text-slate-200';
              return (
                <div key={f.id} className={`rounded-xl border p-3 text-xs ${style}`}>
                  <div className="font-semibold">{f.shortVerdict}</div>
                  <div className="mt-1 opacity-85">{f.detail}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
