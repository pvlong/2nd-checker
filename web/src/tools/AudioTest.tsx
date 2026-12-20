import { useEffect, useRef, useState } from 'react';
import { Volume2, Square } from 'lucide-react';
import { formatText, useI18n } from '../i18n';

interface AudioTestProps {
  onMetric: (summary: string) => void;
}

export function AudioTest({ onMetric }: AudioTestProps) {
  const { t } = useI18n();
  const at = t.tools.audio;

  const ctxRef = useRef<AudioContext | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const testedRef = useRef<Set<string>>(new Set());

  const stopAudio = () => {
    if (ctxRef.current) {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
    setPlaying(null);
  };

  useEffect(() => stopAudio, []);

  const recordTested = (label: string) => {
    testedRef.current.add(label);
    onMetric(
      formatText(at.metricSummary, {
        channels: Array.from(testedRef.current).join(', '),
      })
    );
  };

  const playChannel = (pan: -1 | 0 | 1, label: string) => {
    stopAudio();
    const ctx = new AudioContext();
    ctxRef.current = ctx;
    setPlaying(label);
    recordTested(label);

    const notes = [261.63, 329.63, 392.0, 523.25];
    const now = ctx.currentTime;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    panner.connect(ctx.destination);

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + idx * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.25, now + idx * 0.35 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.35 + 0.32);
      osc.connect(gain).connect(panner);
      osc.start(now + idx * 0.35);
      osc.stop(now + idx * 0.35 + 0.34);
    });

    window.setTimeout(() => {
      if (ctxRef.current === ctx) stopAudio();
    }, notes.length * 360 + 150);
  };

  const playSweep = () => {
    stopAudio();
    const ctx = new AudioContext();
    ctxRef.current = ctx;
    setPlaying(at.sweepName);
    recordTested(at.sweepName);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(20, now);
    osc.frequency.exponentialRampToValueAtTime(15000, now + 10);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.linearRampToValueAtTime(0.001, now + 10);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 10.05);

    window.setTimeout(() => {
      if (ctxRef.current === ctx) stopAudio();
    }, 10150);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => playChannel(-1, at.leftName)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
        >
          <Volume2 className="h-3.5 w-3.5 text-sky-400" /> {at.leftBtn}
        </button>
        <button
          type="button"
          onClick={() => playChannel(1, at.rightName)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
        >
          <Volume2 className="h-3.5 w-3.5 text-sky-400" /> {at.rightBtn}
        </button>
        <button
          type="button"
          onClick={() => playChannel(0, at.bothName)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
        >
          <Volume2 className="h-3.5 w-3.5 text-emerald-400" /> {at.bothBtn}
        </button>
        <button
          type="button"
          onClick={playSweep}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500"
        >
          <Volume2 className="h-3.5 w-3.5" /> {at.sweepBtn}
        </button>
        {playing && (
          <button
            type="button"
            onClick={stopAudio}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-500"
          >
            <Square className="h-3.5 w-3.5" /> {formatText(at.stopBtn, { name: playing })}
          </button>
        )}
      </div>
    </div>
  );
}
