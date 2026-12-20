import { useEffect, useRef, useState } from 'react';
import { Lock, Maximize2, Minimize2, Play, RotateCcw, Square, Unlock } from 'lucide-react';
import { formatText, useI18n } from '../i18n';

interface KeyboardTestProps {
  onMetric: (summary: string) => void;
}

interface NavigatorWithKeyboardLock extends Navigator {
  keyboard?: {
    lock?: (keyCodes?: string[]) => Promise<void>;
    unlock?: () => void;
  };
}

const DOUBLE_PRESS_MS = 80;

const MAC_ROWS: Array<Array<{ code: string; label: string; width?: string }>> = [
  [
    { code: 'Escape', label: 'esc', width: 'w-12' },
    { code: 'F1', label: 'F1' },
    { code: 'F2', label: 'F2' },
    { code: 'F3', label: 'F3' },
    { code: 'F4', label: 'F4' },
    { code: 'F5', label: 'F5' },
    { code: 'F6', label: 'F6' },
    { code: 'F7', label: 'F7' },
    { code: 'F8', label: 'F8' },
    { code: 'F9', label: 'F9' },
    { code: 'F10', label: 'F10' },
    { code: 'F11', label: 'F11' },
    { code: 'F12', label: 'F12' },
  ],
  [
    { code: 'Backquote', label: '`' },
    { code: 'Digit1', label: '1' },
    { code: 'Digit2', label: '2' },
    { code: 'Digit3', label: '3' },
    { code: 'Digit4', label: '4' },
    { code: 'Digit5', label: '5' },
    { code: 'Digit6', label: '6' },
    { code: 'Digit7', label: '7' },
    { code: 'Digit8', label: '8' },
    { code: 'Digit9', label: '9' },
    { code: 'Digit0', label: '0' },
    { code: 'Minus', label: '-' },
    { code: 'Equal', label: '=' },
    { code: 'Backspace', label: 'delete', width: 'w-16' },
  ],
  [
    { code: 'Tab', label: 'tab', width: 'w-14' },
    { code: 'KeyQ', label: 'Q' },
    { code: 'KeyW', label: 'W' },
    { code: 'KeyE', label: 'E' },
    { code: 'KeyR', label: 'R' },
    { code: 'KeyT', label: 'T' },
    { code: 'KeyY', label: 'Y' },
    { code: 'KeyU', label: 'U' },
    { code: 'KeyI', label: 'I' },
    { code: 'KeyO', label: 'O' },
    { code: 'KeyP', label: 'P' },
    { code: 'BracketLeft', label: '[' },
    { code: 'BracketRight', label: ']' },
    { code: 'Backslash', label: '\\' },
  ],
  [
    { code: 'CapsLock', label: 'caps', width: 'w-16' },
    { code: 'KeyA', label: 'A' },
    { code: 'KeyS', label: 'S' },
    { code: 'KeyD', label: 'D' },
    { code: 'KeyF', label: 'F' },
    { code: 'KeyG', label: 'G' },
    { code: 'KeyH', label: 'H' },
    { code: 'KeyJ', label: 'J' },
    { code: 'KeyK', label: 'K' },
    { code: 'KeyL', label: 'L' },
    { code: 'Semicolon', label: ';' },
    { code: 'Quote', label: "'" },
    { code: 'Enter', label: 'return', width: 'w-16' },
  ],
  [
    { code: 'ShiftLeft', label: 'shift', width: 'w-20' },
    { code: 'KeyZ', label: 'Z' },
    { code: 'KeyX', label: 'X' },
    { code: 'KeyC', label: 'C' },
    { code: 'KeyV', label: 'V' },
    { code: 'KeyB', label: 'B' },
    { code: 'KeyN', label: 'N' },
    { code: 'KeyM', label: 'M' },
    { code: 'Comma', label: ',' },
    { code: 'Period', label: '.' },
    { code: 'Slash', label: '/' },
    { code: 'ShiftRight', label: 'shift', width: 'w-20' },
  ],
  [
    { code: 'ControlLeft', label: 'ctrl', width: 'w-12' },
    { code: 'AltLeft', label: 'opt', width: 'w-12' },
    { code: 'MetaLeft', label: 'cmd', width: 'w-14' },
    { code: 'Space', label: 'space', width: 'w-44' },
    { code: 'MetaRight', label: 'cmd', width: 'w-14' },
    { code: 'AltRight', label: 'opt', width: 'w-12' },
    { code: 'ArrowLeft', label: '←' },
    { code: 'ArrowUp', label: '↑' },
    { code: 'ArrowDown', label: '↓' },
    { code: 'ArrowRight', label: '→' },
  ],
];

const TOTAL_KEYS = MAC_ROWS.reduce((acc, row) => acc + row.length, 0);

export function KeyboardTest({ onMetric }: KeyboardTestProps) {
  const { t } = useI18n();
  const kt = t.tools.keyboard;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [testing, setTesting] = useState(false);
  const [deepLocked, setDeepLocked] = useState(false);
  const [pressed, setPressed] = useState<Set<string>>(() => new Set());
  const [suspect, setSuspect] = useState<Set<string>>(() => new Set());
  const [activeKey, setActiveKey] = useState<string>('');
  const lastDownRef = useRef<Record<string, number>>({});

  const unlockKeyboardApi = () => {
    const nav = navigator as NavigatorWithKeyboardLock;
    try {
      nav.keyboard?.unlock?.();
    } catch {
      // Ignore if not supported
    }
    setDeepLocked(false);
  };

  const stopTest = async () => {
    setTesting(false);
    setActiveKey('');
    unlockKeyboardApi();
    if (document.fullscreenElement === containerRef.current) {
      await document.exitFullscreen().catch(() => {});
    }
  };

  const toggleTesting = () => {
    if (testing) {
      void stopTest();
      return;
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setTesting(true);
  };

  const toggleDeepLock = async () => {
    if (deepLocked || document.fullscreenElement === containerRef.current) {
      unlockKeyboardApi();
      if (document.fullscreenElement === containerRef.current) {
        await document.exitFullscreen().catch(() => {});
      }
      return;
    }

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setTesting(true);
    try {
      await containerRef.current?.requestFullscreen?.();
      const nav = navigator as NavigatorWithKeyboardLock;
      if (nav.keyboard?.lock) {
        await nav.keyboard.lock();
      }
      setDeepLocked(true);
    } catch {
      // Fallback to standard preventDefault capture mode
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        unlockKeyboardApi();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      unlockKeyboardApi();
    };
  }, []);

  useEffect(() => {
    if (!testing) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;

      const now = performance.now();
      const prev = lastDownRef.current[e.code];
      lastDownRef.current[e.code] = now;
      setActiveKey(e.code);

      let isDouble = false;
      if (prev && now - prev < DOUBLE_PRESS_MS) {
        isDouble = true;
      }

      setPressed((old) => {
        const next = new Set(old);
        next.add(e.code);
        setSuspect((oldSus) => {
          const nextSus = new Set(oldSus);
          if (isDouble) nextSus.add(e.code);
          onMetric(
            formatText(kt.metricSummary, {
              pressed: next.size,
              total: TOTAL_KEYS,
              suspect: nextSus.size,
            })
          );
          return nextSus;
        });
        return next;
      });
    };

    const onKeyUp = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setActiveKey('');
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('keyup', onKeyUp, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('keyup', onKeyUp, { capture: true });
    };
  }, [testing, onMetric, kt.metricSummary]);

  const reset = () => {
    setPressed(new Set());
    setSuspect(new Set());
    lastDownRef.current = {};
    onMetric(formatText(kt.metricReset, { total: TOTAL_KEYS }));
  };

  return (
    <div
      ref={containerRef}
      className={`space-y-3 ${
        deepLocked
          ? 'flex min-h-screen flex-col justify-center bg-slate-950 p-6'
          : ''
      }`}
    >
      {/* Prominent Testing State Banner + Toggle Controls */}
      <div
        data-testid="keyboard-test-status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs transition ${
          testing
            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
            : 'border-slate-800 bg-slate-900/70 text-slate-400'
        }`}
      >
        <div className="flex items-center gap-2 font-medium">
          {testing ? (
            <>
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </span>
              <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <span>{deepLocked ? kt.deepLockActive : kt.statusActive}</span>
            </>
          ) : (
            <>
              <Unlock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>{kt.statusIdle}</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={testing}
            data-testid="keyboard-test-toggle"
            onClick={toggleTesting}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              testing
                ? 'bg-rose-600 text-white hover:bg-rose-500'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {testing ? (
              <>
                <Square className="h-3.5 w-3.5" /> {kt.stopToggle}
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" /> {kt.startToggle}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void toggleDeepLock()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            {deepLocked ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" /> {kt.deepLockExit}
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" /> {kt.deepLockBtn}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Metrics + Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <span>
            {kt.pressedLabel}{' '}
            <strong className="text-emerald-400">
              {pressed.size}/{TOTAL_KEYS}
            </strong>
          </span>
          <span>
            {kt.doublePressLabel}{' '}
            <strong className={suspect.size > 0 ? 'text-amber-400' : 'text-slate-400'}>
              {suspect.size}
            </strong>
          </span>
          {activeKey && (
            <span className="text-sky-400">
              {kt.currentKeyLabel} {activeKey}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1 text-slate-300 hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" /> {t.tools.reset}
        </button>
      </div>

      {/* Keyboard Grid */}
      <div
        className={`overflow-x-auto rounded-xl border bg-slate-900/70 p-3 transition ${
          testing
            ? 'border-emerald-500/60 ring-2 ring-emerald-500/20'
            : 'border-slate-800 opacity-85'
        }`}
      >
        <div className="inline-flex flex-col gap-1.5">
          {MAC_ROWS.map((row, rIdx) => (
            <div key={rIdx} className="flex gap-1.5">
              {row.map((k) => {
                const isSus = suspect.has(k.code);
                const isOk = pressed.has(k.code);
                const isNow = activeKey === k.code;
                const cls = isNow
                  ? 'border-sky-400 bg-sky-500/30 text-white'
                  : isSus
                    ? 'border-amber-500 bg-amber-500/25 text-amber-200'
                    : isOk
                      ? 'border-emerald-500/70 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-700 bg-slate-800/80 text-slate-300';
                return (
                  <div
                    key={k.code}
                    className={`flex h-9 items-center justify-center rounded border text-xs font-medium select-none ${k.width ?? 'w-9'} ${cls}`}
                  >
                    {k.label}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
