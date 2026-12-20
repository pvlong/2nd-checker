import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { formatText, useI18n } from '../i18n';

interface TrackpadTestProps {
  onMetric: (summary: string) => void;
}

const COLS = 28;
const ROWS = 14;
const TOTAL_CELLS = COLS * ROWS;

export function TrackpadTest({ onMetric }: TrackpadTestProps) {
  const { t } = useI18n();
  const tt = t.tools.trackpad;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visitedRef = useRef<Set<number>>(new Set());
  const [coveragePct, setCoveragePct] = useState(0);

  const drawGrid = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cw = w / COLS;
    const ch = h / ROWS;

    ctx.clearRect(0, 0, w, h);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        ctx.fillStyle = visitedRef.current.has(idx) ? '#10b981' : '#1e293b';
        ctx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
      }
    }
  };

  useEffect(() => {
    drawGrid();
  }, []);

  const markPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const c = Math.min(COLS - 1, Math.max(0, Math.floor((x / rect.width) * COLS)));
    const r = Math.min(ROWS - 1, Math.max(0, Math.floor((y / rect.height) * ROWS)));
    const idx = r * COLS + c;

    if (!visitedRef.current.has(idx)) {
      visitedRef.current.add(idx);
      const pct = Math.round((visitedRef.current.size / TOTAL_CELLS) * 100);
      setCoveragePct(pct);
      onMetric(
        formatText(tt.metricSummary, {
          pct,
          cells: visitedRef.current.size,
          total: TOTAL_CELLS,
        })
      );
      drawGrid();
    }
  };

  const reset = () => {
    visitedRef.current = new Set();
    setCoveragePct(0);
    onMetric(tt.metricReset);
    drawGrid();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-300">
        <span>
          {tt.instruction} <strong className="text-emerald-400">{coveragePct}%</strong>
        </span>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1 hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" /> {t.tools.reset}
        </button>
      </div>

      <canvas
        ref={canvasRef}
        width={560}
        height={280}
        onPointerMove={markPointer}
        onPointerDown={markPointer}
        className="w-full cursor-crosshair rounded-xl border border-slate-800 bg-slate-950 touch-none"
      />
    </div>
  );
}
