import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { formatText, useI18n } from '../i18n';

interface ScreenTestProps {
  onMetric: (summary: string) => void;
}

const STAGE_STYLES = [
  { bg: '#ff0000', text: '#ffffff' },
  { bg: '#00ff00', text: '#000000' },
  { bg: '#0000ff', text: '#ffffff' },
  { bg: '#ffffff', text: '#111111' },
  { bg: '#f8fafc', text: '#111111' },
  { bg: '#000000', text: '#e2e8f0' },
  { bg: 'linear-gradient(90deg, #000000, #ffffff)', text: '#ffffff' },
];

export function ScreenTest({ onMetric }: ScreenTestProps) {
  const { t } = useI18n();
  const st = t.tools.screen;
  const totalStages = STAGE_STYLES.length;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(() => new Set([0]));

  const advance = (delta: number) => {
    setStageIdx((prev) => {
      const next = (prev + delta + totalStages) % totalStages;
      setVisited((old) => {
        const updated = new Set(old);
        updated.add(next);
        onMetric(
          formatText(st.metricSummary, { visited: updated.size, total: totalStages })
        );
        return updated;
      });
      return next;
    });
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setActive(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!active) return;
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        advance(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        advance(-1);
      } else if (e.key === 'Escape') {
        setActive(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKey);
    };
  }, [active, st.metricSummary]);

  const startFullscreen = async () => {
    setActive(true);
    setStageIdx(0);
    setVisited(new Set([0]));
    onMetric(formatText(st.metricSummary, { visited: 1, total: totalStages }));
    try {
      await containerRef.current?.requestFullscreen?.();
    } catch {
      // Fallback to fixed overlay if fullscreen is blocked
    }
  };

  const stopFullscreen = async () => {
    setActive(false);
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
  };

  const stageStyle = STAGE_STYLES[stageIdx];
  const stageText = st.stages[stageIdx] ?? st.stages[0];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-300">
          {formatText(st.intro, { total: totalStages })}
        </p>
        <button
          type="button"
          onClick={startFullscreen}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
        >
          <Maximize2 className="h-4 w-4" />
          {st.startButton}
        </button>
      </div>

      <div className="text-xs text-slate-400">
        {formatText(st.progress, { visited: visited.size, total: totalStages })}
      </div>

      <div
        ref={containerRef}
        onClick={() => active && advance(1)}
        style={{ background: stageStyle.bg, color: stageStyle.text }}
        className={
          active
            ? 'fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-between p-6 select-none'
            : 'hidden'
        }
      >
        <div className="flex w-full items-center justify-between rounded-xl bg-black/50 px-4 py-2 text-xs text-white backdrop-blur">
          <span>
            {formatText(st.modeLabel, { current: stageIdx + 1, total: totalStages })}{' '}
            <strong>{stageText.name}</strong>
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void stopFullscreen();
            }}
            className="inline-flex items-center gap-1 rounded bg-white/15 px-2.5 py-1 hover:bg-white/25"
          >
            <Minimize2 className="h-3.5 w-3.5" /> {st.exitButton}
          </button>
        </div>

        <div className="rounded-xl bg-black/55 px-5 py-3 text-center text-sm text-white backdrop-blur">
          <p>{stageText.tip}</p>
          <p className="mt-1 text-xs text-slate-300">{st.nextHint}</p>
        </div>
      </div>
    </div>
  );
}
