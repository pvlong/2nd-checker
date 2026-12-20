import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { useI18n } from '../i18n';

interface MicTestProps {
  onMetric: (summary: string) => void;
}

export function MicTest({ onMetric }: MicTestProps) {
  const { t } = useI18n();
  const mt = t.tools.mic;

  const [active, setActive] = useState(false);
  const [recording, setRecording] = useState(false);
  const [level, setLevel] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const cleanup = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    recorderRef.current?.stop();
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    void ctxRef.current?.close();
    streamRef.current = null;
    ctxRef.current = null;
    setActive(false);
    setRecording(false);
    setLevel(0);
  };

  useEffect(() => cleanup, []);

  const startMic = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      setActive(true);
      onMetric(mt.metricConnected);

      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let maxDev = 0;
        for (let i = 0; i < data.length; i++) {
          const dev = Math.abs(data[i] - 128);
          if (dev > maxDev) maxDev = dev;
        }
        setLevel(Math.min(100, Math.round((maxDev / 128) * 180)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (err) {
      setError(`${mt.errorPrefix} ${err instanceof Error ? err.message : mt.permissionDenied}`);
    }
  };

  const recordSample = () => {
    if (!streamRef.current) return;
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(streamRef.current);
    recorderRef.current = rec;
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: 'audio/webm' });
      const url = URL.createObjectURL(blob);
      setAudioUrl(url);
      setRecording(false);
      onMetric(mt.metricRecorded);
    };
    setRecording(true);
    rec.start();
    window.setTimeout(() => {
      if (rec.state === 'recording') rec.stop();
    }, 5000);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!active ? (
          <button
            type="button"
            onClick={() => void startMic()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500"
          >
            <Mic className="h-3.5 w-3.5" /> {mt.startBtn}
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={recording}
              onClick={recordSample}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Mic className="h-3.5 w-3.5" /> {recording ? mt.recordingBtn : mt.recordBtn}
            </button>
            <button
              type="button"
              onClick={cleanup}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-500"
            >
              <Square className="h-3.5 w-3.5" /> {mt.stopBtn}
            </button>
          </>
        )}
      </div>

      {active && (
        <div className="space-y-1">
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 transition-all duration-75"
              style={{ width: `${level}%` }}
            />
          </div>
          <p className="text-xs text-slate-400">
            {mt.inputLevelLabel} {level}%
          </p>
        </div>
      )}

      {audioUrl && <audio controls src={audioUrl} className="h-9 w-full" />}
      {error && <p className="text-xs text-rose-400">{error}</p>}
    </div>
  );
}
